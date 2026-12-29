import { expect, test, type Page } from "@playwright/test";
import { pack, unpack } from "../../playground/share.ts";

const flow = `start visit "Opens the shop"
service orders "Order service" {
  step cart "Fill the cart"
  choice stock "In stock?"
}
service payments {
  step pay "Take the money"
  store ledger
}

visit -> cart
cart -> stock
stock -> pay "yes"
pay -> ledger
`;
const layout = `
layout {
  visit   0,0
  cart    300,0
  stock   300,240
  pay     780,0
  ledger  780,240
}
`;

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
  // Only Chromium lets a test read the clipboard
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void Object.assign(window, { copied: text }) } }));
});
async function open(page: Page, source = flow, more = {}) {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right", ...more })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator(".fl-node").first()).toBeVisible();
}
const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied: string }).copied);
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const fold = (page: Page) => page.locator("#fold");
const card = (page: Page, service: string) => page.locator(`.fl-node.is-card[data-name="service \`${service}\`"]`);
const cards = (page: Page) => page.locator(".fl-node.is-card");
const area = (page: Page, service: string) => page.locator(`.fl-service[data-service="${service}"]`);
/** Where every shape stands, on the board and not on the screen */
const places = (page: Page) => page.locator(".fl-node:not(.is-leaving)").evaluateAll(els => els.map(el => `${(el as SVGElement).dataset.name} ${el.getAttribute("transform")}`).sort());
const toast = (page: Page) => page.locator("#toast");

test("folds every service to one box, and opens them one by one or all at once", async ({ page }) => {
  await open(page);
  await expect(fold(page)).toHaveAttribute("aria-pressed", "false");
  await fold(page).click();
  await expect(fold(page)).toHaveAttribute("aria-pressed", "true");
  await expect(cards(page)).toHaveCount(2);
  await expect(card(page, "orders")).toContainText("Order service");
  await expect(card(page, "orders")).toContainText("2 shapes");
  await expect(page.locator(".fl-node:not(.is-leaving)")).toHaveCount(3);
  await expect(page.locator(".fl-line:not(.is-leaving)")).toHaveCount(2);

  await card(page, "orders").click();
  await expect(area(page, "orders")).toHaveClass(/is-selected/);
  await expect(page.locator('.fl-node[data-name="cart"]')).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  // The bar of the open one folds it again, and Enter opens the card that is then selected
  await page.locator("#ctx").getByRole("button", { name: "Fold to one box" }).click();
  await expect(card(page, "orders")).toHaveClass(/is-selected/);
  await page.locator("#viewport").focus();
  await page.keyboard.press("Enter");
  await expect(card(page, "orders")).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);

  await fold(page).click();
  await expect(cards(page)).toHaveCount(0);
  await expect(fold(page)).toHaveAttribute("aria-pressed", "false");
  expect(await code(page)).toBe(flow);
  await expect(page.locator("#undo")).toBeDisabled();
});

test("does not let the hand draw while a service is folded, and says why", async ({ page }) => {
  await open(page, flow, { fold: ["payments"] });
  await expect(cards(page)).toHaveCount(1);
  const says = async () => {
    await expect(toast(page)).toContainText("Open the services to draw");
    await page.evaluate(() => { document.querySelector("#toast")!.textContent = ""; });
  };
  const cart = (await page.locator('.fl-node[data-name="cart"] .fl-shape').boundingBox())!;
  const drag = async () => {
    await page.mouse.move(cart.x + 20, cart.y + 10);
    await page.mouse.down();
    await page.mouse.move(cart.x + 60, cart.y + 90, { steps: 5 });
    await page.mouse.up();
  };
  await drag();
  await says();
  await page.locator('.fl-node[data-name="cart"]').click();
  for (const key of ["Backspace", "ArrowDown", "Enter", "2"]) {
    await page.keyboard.press(key);
    await says();
  }
  await page.locator("#tools").getByRole("button", { name: "Step" }).click();
  await says();
  expect(await code(page)).toBe(flow);

  await page.keyboard.press("Backspace");
  await toast(page).getByRole("button", { name: "Open all" }).click();
  await expect(cards(page)).toHaveCount(0);
  await page.locator('.fl-node[data-name="visit"]').click();
  await page.keyboard.press("Backspace");
  await expect.poll(() => code(page)).not.toContain("start visit");
});

test("keeps what is folded with the file and in its link", async ({ page }) => {
  await open(page);
  await fold(page).click();
  await card(page, "orders").click();
  await expect(cards(page)).toHaveCount(1);
  await page.reload();
  await expect(card(page, "payments")).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await page.locator("#share").click();
  await expect(toast(page)).toContainText("Link copied");
  const link = await copied(page);
  await page.evaluate(() => localStorage.clear());
  await page.goto("about:blank");
  await page.goto(link);
  await expect(card(page, "payments")).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
});

test("shares only the folded services that the text has", async ({ page }) => {
  await open(page, flow, { fold: ["gone", "payments"] });
  await page.locator("#share").click();
  await expect(toast(page)).toContainText("Link copied");
  const link = await copied(page);
  expect(await unpack(link.split("#flow:")[1])).toMatchObject({ fold: ["payments"] });
  // It opens the file it came from, which may still have the name
  await page.evaluate(() => { for (const [k, v] of Object.entries(localStorage)) if (k.startsWith("resin.flow.file.")) localStorage.setItem(k, JSON.stringify({ ...JSON.parse(v), fold: ["gone", "payments"] })); });
  await page.goto("about:blank");
  await page.goto(link);
  await expect(card(page, "payments")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("resin.flow.file.")).length)).toBe(1);
});

test("follows the text while a service is folded", async ({ page }) => {
  await open(page, flow, { fold: ["payments"] });
  await expect(card(page, "payments")).toContainText("2 shapes");
  const replace = async (line: string, text: string) => {
    await page.locator(".cm-line", { hasText: line }).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    // Firefox cannot insert an empty text
    await (text ? page.keyboard.insertText(text) : page.keyboard.press("Delete"));
  };
  await replace("store ledger", "store ledger\n  step bill");
  await expect(card(page, "payments")).toContainText("3 shapes");
  await replace("service payments", "service tills {");
  await expect(card(page, "tills")).toContainText("3 shapes");
  await expect(cards(page)).toHaveCount(1);
  // Without the folded service the board is the whole flow again, and the hand can draw
  await replace("service tills", "service orders2 {");
  await expect(card(page, "orders2")).toBeVisible();
  for (const line of ["service orders2", "step pay", "store ledger", "step bill", "stock -> pay", "pay -> ledger"]) await replace(line, "");
  await page.locator(".cm-line", { hasText: /^}$/ }).last().click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+End");
  await page.keyboard.press("Delete");
  await expect(cards(page)).toHaveCount(0);
  await expect(fold(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("body")).not.toHaveClass(/is-resting|is-locked/);
});

test("gives the layout of the document back as it was", async ({ page }) => {
  await open(page, flow + layout);
  const before = await places(page);
  await fold(page).click();
  await expect(cards(page)).toHaveCount(2);
  // Both would lay the whole flow out again
  await expect(page.locator("#tidy")).toBeDisabled();
  await expect(page.locator("#direction")).toBeDisabled();
  await fold(page).click();
  await expect(cards(page)).toHaveCount(0);
  await expect.poll(() => places(page)).toEqual(before);
  expect(await code(page)).toBe(flow + layout);
  await expect(page.locator("#tidy")).toBeEnabled();
});

test("goes through the folded services that differ, and the ways between them", async ({ page }) => {
  const plan = flow.replace('  step pay "Take the money"', '- step pay "Take the money"\n+ step pay "Charge the card"\n+ step bill').replace("store ledger", "store ledger\n+ step mail").replace("visit -> cart", "- visit -> cart\n+ visit ~> cart");
  await open(page, plan, { view: "changes", fold: ["orders", "payments"] });
  await expect(card(page, "payments")).toContainText("2 → 4 shapes");
  await expect(card(page, "payments")).toHaveAttribute("data-change", "changed");
  await expect(card(page, "orders")).not.toHaveAttribute("data-change", /./);
  await expect(page.locator("#change-count")).toHaveText("2");
  await page.locator("#viewport").focus();
  await page.keyboard.press("n");
  await expect(page.locator(".fl-line.is-selected")).toHaveAttribute("data-key", /visit.*service `orders`/);
  await expect(page.locator("#ctx")).toContainText(/now does not wait/i);
  await page.keyboard.press("n");
  await expect(card(page, "payments")).toHaveClass(/is-selected/);
  await expect(page.locator("#ctx")).toContainText("2 shapes added, 1 shape changed");
  await page.keyboard.press("Enter");
  await expect(page.locator('.fl-node[data-name="bill"]')).toHaveAttribute("data-change", "added");
  await expect(page.locator("#change-count")).toHaveText("4");
});

test("goes in Both to each change of an arrow that stands for several", async ({ page }) => {
  const plan = "service shop {\n  start order\n  step paid\n}\nservice bank {\n  step charge\n  - step refund\n}\norder -> charge\n+ paid -> charge\n- paid -> refund\n";
  await open(page, plan, { view: "both", fold: ["shop", "bank"] });
  const count = page.locator("#change-count");
  await expect(count).toHaveText("2");
  await page.locator("#viewport").focus();
  await page.keyboard.press("n");
  await expect(count).toHaveText("1 of 2");
  await expect(page.locator(".fl-line.is-selected")).toHaveCount(1);
  await expect(page.locator("#ctx")).toContainText("1 connection added, 1 connection removed");
  await page.keyboard.press("n");
  await expect(count).toHaveText("2 of 2");
  await expect(card(page, "bank").and(page.locator(".is-selected"))).toHaveCount(1);
  await page.keyboard.press("n");
  await expect(count).toHaveText("1 of 2");
});

test("has nothing to fold in a flow without services", async ({ page }) => {
  await open(page, "step a\nstep b\na -> b\n", { fold: ["gone", 7] });
  await expect(fold(page)).toBeDisabled();
  await expect(fold(page)).toHaveAttribute("title", "There is no service to fold");
  await page.locator('.fl-node[data-name="a"]').click();
  await page.keyboard.press("Backspace");
  await expect.poll(() => code(page)).not.toContain("step a");
});

test("brings an opened service into view on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await open(page, flow, { fold: ["orders", "payments"] });
  await expect(cards(page)).toHaveCount(2);
  await page.locator("#zoom-fit").click();
  await card(page, "payments").click();
  await expect(area(page, "payments")).toHaveClass(/is-selected/);
  const { x, width } = (await area(page, "payments").locator(".fl-area").boundingBox())!;
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(375);
});
