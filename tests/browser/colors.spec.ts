import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const flow = 'start cart "Cart is ready"\nstep pay "Pay"\nend done "Receipt"\n\ncart -> pay\npay -> done\n';

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
async function open(page: Page, source = flow) {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(node(page, "pay")).toBeVisible();
}
const node = (page: Page, name: string) => page.locator(`.fl-node[data-name="${name}"]`);
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
/** The color of a shape's edge, by the name of the one it has in the text */
const edge = (page: Page, name: string) => node(page, name).locator(".fl-shape").evaluate(el => {
  const probe = document.body.appendChild(document.createElement("i"));
  const colors = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"];
  const drawn = getComputedStyle(el).stroke;
  const found = colors.find(color => {
    probe.style.color = `var(--shape-${color})`;
    return getComputedStyle(probe).color === drawn;
  });
  probe.remove();
  return found ?? null;
});
const button = (page: Page) => page.locator("#ctx").getByRole("button", { name: "Color" });
const menu = (page: Page) => page.getByRole("menu", { name: "Color" });
const color = (page: Page, name: string) => menu(page).getByRole("menuitemradio", { name });

test("colors the edge of a shape, one color after the other", async ({ page }) => {
  await open(page);
  await node(page, "pay").click();
  await button(page).click();
  await expect(color(page, "No color")).toHaveAttribute("aria-checked", "true");
  await color(page, "Blue").click();
  await expect.poll(() => code(page)).toBe(`${flow}\ncolors {\n  pay   blue\n}\n`);
  // The shape is still selected, and shows the color it has just been given
  await expect.poll(() => edge(page, "pay")).toBe("blue");
  await expect(color(page, "Blue")).toHaveAttribute("aria-checked", "true");
  await color(page, "Red").click();
  await expect.poll(() => edge(page, "pay")).toBe("red");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => edge(page, "pay")).toBe("blue");
  await expect(color(page, "Blue")).toHaveAttribute("aria-checked", "true");

  // The arrow keys walk through the menu, and do not move the shape
  await page.keyboard.press("ArrowRight");
  await expect(color(page, "Purple")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(color(page, "Pink")).toBeFocused();
  expect(await code(page)).toBe(`${flow}\ncolors {\n  pay   blue\n}\n`);

  // Escape closes the menu first, and then lets go of the shape
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(page.locator("#ctx")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#ctx")).toBeHidden();
  expect(await edge(page, "pay")).toBe("blue");

  // Two presses on a shape in a row are for its text
  await page.waitForTimeout(400);
  await node(page, "pay").click();
  await button(page).click();
  await color(page, "No color").click();
  await expect.poll(() => code(page)).toBe(flow);
  await expect.poll(() => edge(page, "pay")).toBeNull();
});

test("colors several shapes at once", async ({ page }) => {
  await open(page, `${flow}\ncolors {\n  pay   blue\n}\n`);
  await node(page, "pay").click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(button(page)).toHaveAccessibleName("Color: several");
  await button(page).click();
  await expect(menu(page).locator('[aria-checked="true"]')).toHaveCount(0);
  await color(page, "Green").click();
  await expect.poll(() => code(page)).toBe(`${flow}\ncolors {\n  pay   green\n  cart  green\n  done  green\n}\n`);
  for (const name of ["cart", "pay", "done"]) await expect.poll(() => edge(page, name)).toBe("green");
  await expect(button(page)).toHaveAccessibleName("Color: green");

  // Another button of the bar closes the menu
  await page.locator('#ctx [data-do="service"]').click();
  await expect(menu(page)).toBeHidden();
  await expect(page.getByRole("menu", { name: "Service" })).toBeVisible();
});

test("picks a color with the keyboard", async ({ page }) => {
  await open(page);
  await node(page, "pay").click();
  await button(page).press("Enter");
  await expect(color(page, "No color")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect.poll(() => edge(page, "pay")).toBe("orange");
  await expect(color(page, "Orange")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => edge(page, "pay")).toBeNull();
  await page.keyboard.press("Escape");
  await expect(button(page)).toBeFocused();
});

test("keeps the colors when the flow is laid out again, and in a plan", async ({ page }) => {
  await open(page, `${flow}\ncolors {\n  pay  blue\n}\n\nlayout {\n  cart  0,0\n  pay   0,300\n  done  300,300\n}\n`);
  await page.locator("#tidy").click();
  await expect.poll(() => code(page)).toBe(`${flow}\ncolors {\n  pay  blue\n}\n`);
  // The bar moves along with its shape when the layout lands
  await expect(node(page, "pay")).not.toHaveAttribute("transform", "translate(0 300)");

  await page.locator("#plan").click();
  await node(page, "pay").click();
  await page.locator('#ctx [data-kind="choice"]').click();
  await button(page).click();
  await color(page, "Purple").click();
  // The text says how the shape changes, and its color once
  await expect.poll(() => code(page)).toContain('- step pay "Pay"\n+ choice pay "Pay"');
  await expect.poll(() => code(page)).toContain("colors {\n  pay  purple\n}");
  await expect.poll(() => edge(page, "pay")).toBe("purple");
  await expect(node(page, "pay").locator(".fl-badge")).toBeVisible();
});

test("puts the menu away when a shape is written", async ({ page }) => {
  await open(page);
  await node(page, "pay").click();
  await button(page).click();
  await color(page, "Blue").click();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Ship it");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toContain('"Ship it"');
  await expect(button(page)).toBeVisible();
  await expect(menu(page)).toBeHidden();
});

test("fits the colors on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await open(page);
  await node(page, "pay").click();
  // For one shape, and for several, whose bar is narrower than the menu
  for (const name of ["Pink", "Red"]) {
    await button(page).click();
    for (const part of [page.locator("#ctx"), menu(page)]) {
      const { x, width } = (await part.boundingBox())!;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(375);
    }
    await color(page, name).click();
    await expect.poll(() => edge(page, "pay")).toBe(name.toLowerCase());
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+a");
  }
});
