import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const shapes = 'start cart "Cart is ready"\nstep pay "Pay"\nend done "Receipt"\n\ncart -> pay\npay -> done\n';
const flow = `${shapes}\ncolors {\n  pay   blue\n  done  red\n}\n`;

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
async function open(page: Page, source = flow, title = "Orders") {
  await page.goto("about:blank");
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title, source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText(title);
  await expect(node(page, "pay").first()).toBeVisible();
}
const node = (page: Page, name: string) => page.locator(`.fl-node[data-name="${name}"]`);
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const legend = (page: Page) => page.locator("#content .fl-legend .fl-meaning");
const top = async (page: Page) => (await page.locator("#content .fl-legend").boundingBox())!.y;
const menu = (page: Page) => page.getByRole("menu", { name: "Color" });
const color = (page: Page, name: string) => menu(page).getByRole("menuitemradio", { name });
const field = (page: Page, name = "blue") => page.getByRole("textbox", { name: `What ${name} means` });
async function colors(page: Page, name: string) {
  await node(page, name).click();
  await page.locator("#ctx").getByRole("button", { name: "Color" }).click();
}

test("writes what a color means under its swatch, and takes it back in one step", async ({ page }) => {
  await open(page);
  await expect(legend(page)).toHaveCount(0);
  await colors(page, "pay");
  await field(page).fill(" A person  does this ");
  await field(page).press("Enter");
  const said = flow.replace("  pay ", '  blue  "A person does this"\n  pay ');
  await expect.poll(() => code(page)).toBe(said);
  await expect(legend(page)).toHaveText(["A person does this"]);
  // The menu is still there, and says it where the color is chosen
  await expect(color(page, "Blue: A person does this")).toBeFocused();
  await expect(color(page, "Blue")).toHaveAttribute("title", "Blue: A person does this");
  await expect(field(page)).toHaveValue("A person does this");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(flow);
  await expect(legend(page)).toHaveCount(0);
  await expect(field(page)).toHaveValue("");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => code(page)).toBe(said);

  // Emptied, it is gone. Without a color there is nothing to say
  await field(page).fill("");
  await field(page).press("Enter");
  await expect.poll(() => code(page)).toBe(flow);
  await color(page, "No color").click();
  await expect(field(page, "a color")).toBeDisabled();
});

test("keeps what was written when the hand goes elsewhere, for the color it was about", async ({ page }) => {
  await open(page);
  await colors(page, "pay");
  await field(page).fill("By hand");
  await color(page, "Teal").click();
  await expect.poll(() => code(page)).toContain('  blue  "By hand"\n  pay   teal\n');
  await expect(field(page, "teal")).toHaveValue("");
  await field(page, "teal").fill("By a job");
  await node(page, "done").click();
  await expect.poll(() => code(page)).toContain('  blue  "By hand"\n  teal  "By a job"\n  pay   teal\n  done  red\n');
  // Only a color that a shape has is explained
  await expect(legend(page)).toHaveText(["By a job"]);
  await expect(menu(page)).toBeHidden();
});

test("goes from the colors to their meaning and back with the keys alone", async ({ page }) => {
  await open(page);
  await node(page, "pay").click();
  await page.locator("#ctx").getByRole("button", { name: "Color" }).press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(color(page, "Purple")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Tab");
  await expect(field(page, "purple")).toBeFocused();
  // The keys of the board are letters here
  await page.keyboard.type("not v, n or x");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Escape");
  await expect(color(page, "Purple: not v, n or")).toBeFocused();
  await expect.poll(() => code(page)).toContain('  purple "not v, n or"\n  pay   purple\n');
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(page.locator("#ctx").getByRole("button", { name: "Color" })).toBeFocused();
});

test("leaves the Enter that ends a Korean syllable to the input method", async ({ browserName, page }) => {
  test.skip(browserName !== "chromium", "Driving the IME requires the Chrome DevTools Protocol.");
  await open(page);
  await colors(page, "pay");
  await field(page).focus();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.imeSetComposition", { text: "사람", selectionStart: 2, selectionEnd: 2 });
  await client.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 229 });
  await expect(field(page)).toBeFocused();
  expect(await code(page)).toBe(flow);
  await client.send("Input.insertText", { text: "사람" });
  await field(page).press("Enter");
  await expect.poll(() => code(page)).toContain('  blue  "사람"\n');
  await expect(legend(page)).toHaveText(["사람"]);
});

test("stays put while a shape is dragged, and then settles under the flowchart", async ({ page }) => {
  await open(page, flow.replace("  pay ", '  blue "By hand"\n  pay '));
  const before = await top(page);
  const box = (await node(page, "pay").boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 90, { steps: 6 });
  await page.mouse.move(from.x, from.y + 180, { steps: 6 });
  await expect.poll(async () => (await node(page, "pay").boundingBox())!.y).toBeGreaterThan(box.y + 150);
  expect(await top(page)).toBeCloseTo(before, 0);
  await page.mouse.up();
  const clear = async () => (await top(page)) - (await node(page, "pay").boundingBox())!.y - box.height;
  await expect.poll(clear).toBeGreaterThan(20);
  // It is no shape: a press on it is one on the board
  await expect(page.locator("#ctx")).toBeVisible();
  const row = (await page.locator("#content .fl-swatch").boundingBox())!;
  await page.mouse.click(row.x + 5, row.y + 5);
  await expect(page.locator("#ctx")).toBeHidden();
});

test("makes way for a service that is placed under the flowchart", async ({ page }) => {
  const area = async (title: string, source: string) => {
    await open(page, source, title);
    await page.locator("#tools").getByRole("button", { name: "Service" }).press("Enter");
    await expect(page.locator(".fl-service")).toBeVisible();
    return /service service1 +(\S+ \S+)/.exec(await code(page))?.[1];
  };
  const alone = await area("Alone", flow);
  expect(alone).toBeTruthy();
  expect(await area("Explained", flow.replace("  pay ", '  blue "By hand"\n  pay '))).toBe(alone);
  const { y, height } = (await page.locator(".fl-service").boundingBox())!;
  await expect.poll(() => top(page)).toBeGreaterThan(y + height);
});

test("lists what the shapes of a view need, once for both versions", async ({ page }) => {
  const plan = `${shapes.replace("step pay", "- step fax\n+ step pay")}\ncolors {\n  red "Late"\n  blue "By hand"\n  pay blue\n  fax red\n}\n`.replace("cart -> pay", "cart -> fax\ncart -> pay");
  await open(page, plan);
  for (const [view, texts] of [["Changes", ["Late", "By hand"]], ["Both", ["Late", "By hand"]], ["As is", ["Late"]], ["To be", ["By hand"]]] as const) {
    await page.locator("#view-row").getByRole("button", { name: view }).click();
    await expect(legend(page)).toHaveText([...texts]);
  }
});

test("fits the field on a phone, and the legend with the flowchart", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page, flow.replace("  pay ", '  blue "Somebody at the front desk looks at it first"\n  pay '));
  await colors(page, "pay");
  const inside = async (part: ReturnType<Page["locator"]>) => {
    const { x, width } = (await part.boundingBox())!;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(390);
  };
  await inside(field(page));
  await inside(menu(page));
  await field(page).fill("By hand");
  await field(page).press("Enter");
  await expect(legend(page)).toHaveText(["By hand"]);
  await inside(page.locator("#content .fl-legend"));
});
