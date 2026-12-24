import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const flow = 'start cart "Cart is ready"\nstep pay "Pay"\nend done "Receipt"\n\ncart -> pay\npay -> done\n';

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
async function open(page: Page, source = flow) {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
}
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const tool = (page: Page) => page.locator("#tools").getByRole("button", { name: "Service" });
const box = async (page: Page, name: string) => (await page.locator(`.fl-node[data-name="${name}"] .fl-shape`).boundingBox())!;
const area = (page: Page, name: string) => page.locator(`.fl-service[data-service="${name}"]`);
const target = (page: Page) => page.locator(".fl-node.is-target").evaluateAll(els => els.map(el => (el as SVGElement).dataset.name));

test("draws the area of a new service around shapes, which come into it", async ({ page }) => {
  await open(page);
  const [cart, pay] = [await box(page, "cart"), await box(page, "pay")];
  await tool(page).click();
  await page.mouse.move(cart.x - 40, cart.y - 70);
  await page.mouse.down();
  await page.mouse.move(pay.x + pay.width + 30, pay.y + pay.height + 60, { steps: 8 });
  // They light up before the hand lets go
  await expect.poll(() => target(page)).toEqual(["cart", "pay"]);
  await page.mouse.up();
  await expect.poll(() => target(page)).toEqual([]);

  // It asks for the name right away
  await page.keyboard.type("Web shop");
  await page.keyboard.press("Enter");
  await expect(area(page, "Web shop")).toBeVisible();
  const text = await code(page);
  expect(text).toMatch(/service `Web shop` \{\n {2}start +cart +"Cart is ready"\n {2}step +pay +"Pay"\n\}/);
  expect(text).toMatch(/\n {2}service `Web shop` +-?\d+,-?\d+ \d+,\d+/);
  const drawn = (await area(page, "Web shop").locator("rect").first().boundingBox())!;
  expect(Math.abs(drawn.x - (cart.x - 40))).toBeLessThan(10);
  // The tool is put away
  await expect(page.locator('#tools [data-tool=""]')).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(flow);
});

test("puts an empty service down with one press, and shapes go into it", async ({ page }) => {
  await open(page);
  const done = await box(page, "done");
  await page.keyboard.press("6");
  await expect(tool(page)).toHaveAttribute("aria-pressed", "true");
  await page.mouse.click(done.x, done.y + 260);
  await page.keyboard.type("Mail");
  await page.keyboard.press("Enter");
  await expect(area(page, "Mail")).toBeVisible();
  await expect.poll(() => code(page)).toContain("service Mail {\n}");
  await page.keyboard.press("2");
  await page.mouse.click(done.x, done.y + 260);
  await page.keyboard.type("Write it");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/service Mail \{\n {2}step +write +"Write it"\n\}/);
});

test("takes a service out of the dock, and draws one toward the top left", async ({ page }) => {
  await open(page);
  const [done, from] = [await box(page, "done"), (await tool(page).boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(done.x - 200, done.y + 240, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.type("Mail");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/\n {2}service Mail +-?\d+,-?\d+ 288,168/);

  await tool(page).click();
  await page.mouse.move(done.x + done.width + 40, done.y + done.height + 40);
  await page.mouse.down();
  await page.mouse.move(done.x - 30, done.y - 50, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.type("Paper");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/service Paper \{\n {2}end +done +"Receipt"\n\}/);
});

test("adds a service with the keyboard, under the flow and in view", async ({ page }) => {
  await open(page);
  // Closer by, with the flow low on the screen: what is under it is out of view
  await page.mouse.move(1000, 120);
  await page.mouse.wheel(0, -500);
  await tool(page).press("Enter");
  await page.keyboard.type("Mail");
  await page.keyboard.press("Enter");
  await expect(area(page, "Mail")).toBeVisible();
  const drawn = (await area(page, "Mail").locator("rect").first().boundingBox())!;
  expect(drawn.y + drawn.height).toBeLessThan((await page.locator("#tools").boundingBox())!.y);
  for (const name of ["cart", "pay", "done"]) {
    const shape = await box(page, name);
    expect(shape.y + shape.height).toBeLessThan(drawn.y);
  }
});

test("shows the name to write when the area starts outside of what is in view", async ({ page }) => {
  await open(page);
  const pane = (await page.locator("#source").boundingBox())!;
  await tool(page).click();
  // The pointer is in the middle of the area, and its corner under the editor
  await page.mouse.click(pane.x + pane.width + 40, 400);
  await expect(area(page, "service1")).toBeVisible();
  await expect.poll(async () => (await page.locator(".fl-write").boundingBox())!.x).toBeGreaterThan(pane.x + pane.width);
  await page.keyboard.type("Mail");
  await page.keyboard.press("Enter");
  await expect(area(page, "Mail")).toBeVisible();
});

test("keeps the board still when an area is drawn from edge to edge", async ({ page }) => {
  await open(page);
  const cart = await box(page, "cart");
  const pane = (await page.locator("#source").boundingBox())!;
  await tool(page).click();
  await page.mouse.move(pane.x + pane.width + 16, 80);
  await page.mouse.down();
  await page.mouse.move(1425, 900, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.type("Shop");
  await page.keyboard.press("Enter");
  await expect(area(page, "Shop")).toBeVisible();
  expect(await box(page, "cart")).toEqual(cart);
});

test("puts a service in the middle of an empty board", async ({ page }) => {
  await open(page, "");
  await tool(page).press("Enter");
  await page.keyboard.type("Mail");
  await page.keyboard.press("Enter");
  const drawn = (await area(page, "Mail").locator("rect").first().boundingBox())!;
  const pane = (await page.locator("#source").boundingBox())!;
  const { width } = page.viewportSize()!;
  expect(Math.abs(drawn.x + drawn.width / 2 - (pane.x + pane.width + width) / 2)).toBeLessThan(40);
});

test("leaves shapes in the service they are in, and gives up with Escape", async ({ page }) => {
  await open(page, 'service shop {\n  step pay "Pay"\n}\nend done "Receipt"\n\npay -> done\n');
  const [pay, done] = [await box(page, "pay"), await box(page, "done")];
  const before = await code(page);
  await tool(page).click();
  await page.mouse.move(pay.x - 60, pay.y - 90);
  await page.mouse.down();
  await page.mouse.move(done.x + done.width + 40, done.y + done.height + 80, { steps: 8 });
  await expect.poll(() => target(page)).toEqual(["done"]);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await expect.poll(() => target(page)).toEqual([]);
  await expect(page.locator(".fl-ghost.is-on")).toHaveCount(0);
  // It fades out as an area, not as a shape
  await expect(page.locator(".fl-ghost.is-area")).toHaveCount(1);
  expect(await code(page)).toBe(before);
});

test("keeps the flow as it is when a plan gets a new service", async ({ page }) => {
  await open(page);
  await page.locator("#plan").click();
  const pay = await box(page, "pay");
  await tool(page).click();
  await page.mouse.move(pay.x - 30, pay.y - 60);
  await page.mouse.down();
  await page.mouse.move(pay.x + pay.width + 30, pay.y + pay.height + 50, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.type("Payments");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/- step +pay +"Pay"/);
  expect(await code(page)).toMatch(/service Payments \{\n\+ +step +pay +"Pay"\n\}|service Payments \{\n {0,2}\+ step +pay +"Pay"\n\}/);
});

test("fits the tools on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await open(page);
  const { x, width } = (await page.locator("#tools").boundingBox())!;
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(360);
});
