import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const flow = "start cart\nchoice paid\nstep pay\nstep `주문 접수`\nend done\n";
const list = (page: Page) => page.locator(".cm-tooltip-autocomplete");
const labels = (page: Page) => list(page).locator(".cm-completionLabel");
const line = (page: Page) => page.locator(".cm-line").last();

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});

async function open(page: Page, source = flow) {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  if (await page.locator("#editor-show").isVisible()) await page.locator("#editor-show").click();
  await line(page).click();
  await page.keyboard.press("End");
}

test("offers statements and names while typing, or on demand on a blank line", async ({ page }) => {
  await open(page);
  await expect(list(page)).toBeHidden();
  await page.keyboard.press("Control+Space");
  await expect(labels(page)).toHaveCount(13);
  expect(await labels(page).allTextContents()).toEqual(expect.arrayContaining(["start", "step", "choice", "store", "end", "service", "colors", "layout", "cart", "pay", "paid", "done", "주문 접수"]));
  await page.keyboard.press("Escape");
  await expect(list(page)).toBeHidden();
  await page.keyboard.type("ch");
  await expect(labels(page)).toHaveText(["choice"]);
  await page.keyboard.type("o");
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("choice");
  await page.keyboard.type(" pack");
  await page.keyboard.press("Enter");
  await page.keyboard.type("pac");
  await expect(labels(page)).toHaveText(["pack"]);
  await page.keyboard.press("Tab");
  await expect(line(page)).toHaveText("pack");
});

test("completes both arrows and their outcomes, including a marked line", async ({ page }) => {
  await open(page);
  await page.keyboard.type("+ cart ~> pa");
  await expect(labels(page)).toHaveText(["paid", "pay"]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  await expect(line(page)).toHaveText("+ cart ~> pay");
  await page.keyboard.type(" f");
  await expect(labels(page)).toHaveText(["fail"]);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("+ cart ~> pay fail");
  await page.keyboard.press("Enter");
  await page.keyboard.type("cart -> d");
  await expect(labels(page)).toHaveText(["done"]);
  await page.keyboard.press("Enter");
  await page.keyboard.type(" ");
  await page.keyboard.press("Control+Space");
  await expect(labels(page)).toHaveText(["fail", "pass"]);
});

test("Enter after a complete target or outcome always starts a new line", async ({ page }) => {
  await open(page, "start a\nstep b\nend box\n");
  await page.keyboard.type("a -> b");
  // Pause long enough for a suggestion to take Enter if it were going to.
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await page.keyboard.type("b -> box p");
  await expect(labels(page)).toHaveText(["pass"]);
  await page.keyboard.type("ass");
  await expect(list(page)).toBeHidden();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cm-line")).toHaveText(["start a", "step b", "end box", "a -> b", "b -> box pass", ""]);
});

test("offers only shapes in a service, names in layout and all eight colors after a name", async ({ page }) => {
  await open(page, flow + "service orders {\n");
  await page.keyboard.press("Control+Space");
  await expect(labels(page)).toHaveText(["choice", "end", "start", "step", "store"]);
  await page.keyboard.press("Escape");
  await page.keyboard.type("}");
  await page.keyboard.press("Enter");
  await page.keyboard.type("layout { ca");
  await expect(labels(page)).toHaveText(["cart"]);
  await page.keyboard.press("Tab");
  await page.keyboard.type(" 1,2 }");
  await page.keyboard.press("Enter");
  await page.keyboard.type("colors {");
  await page.keyboard.press("Enter");
  // A line here is about a shape, or says what a color means
  await page.keyboard.type("bl");
  await expect(labels(page)).toHaveText(["blue"]);
  await page.keyboard.press("Tab");
  await page.keyboard.type(' "By hand"');
  await page.keyboard.press("Enter");
  await page.keyboard.type("p");
  await expect(labels(page)).toHaveText(["paid", "pay", "pink", "purple"]);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("bl");
  await page.waitForTimeout(300);
  await expect(list(page)).toBeHidden();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("do");
  await expect(labels(page)).toHaveText(["done"]);
  await page.keyboard.press("Tab");
  await page.keyboard.type(" ");
  await page.keyboard.press("Control+Space");
  await expect(labels(page)).toHaveText(["blue", "green", "orange", "pink", "purple", "red", "teal", "yellow"]);
  await page.keyboard.type("pur");
  await expect(labels(page)).toHaveText(["purple"]);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("done purple");
});

test("takes names from the current draft, with or without a typed backtick", async ({ page }) => {
  await open(page, "step\n" + flow + "cart -> ");
  await page.keyboard.insertText("주문");
  await expect(labels(page)).toHaveText(["주문 접수"]);
  await page.keyboard.press("Tab");
  await expect(line(page)).toHaveText("cart -> `주문 접수`");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("`주");
  await expect(labels(page)).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("`주문 접수`");
});

test("waits for Korean composition to finish before suggesting a name", async ({ browserName, page }) => {
  test.skip(browserName !== "chromium", "Driving the IME requires the Chrome DevTools Protocol.");
  await open(page, flow + "cart -> ");
  const client = await page.context().newCDPSession(page);
  await client.send("Input.imeSetComposition", { text: "주", selectionStart: 1, selectionEnd: 1 });
  await page.waitForTimeout(300);
  await expect(list(page)).toBeHidden();
  await client.send("Input.insertText", { text: "주" });
  await expect(labels(page)).toHaveText(["주문 접수"]);
  await page.keyboard.press("Tab");
  await expect(line(page)).toHaveText("cart -> `주문 접수`");
});

test("keeps quiet in labels and comments, and keeps Escape in the editor", async ({ page }) => {
  await open(page);
  await page.evaluate(() => document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.body.dataset.escaped = "true";
  }));
  await page.keyboard.type("se");
  await expect(labels(page)).toHaveText(["service"]);
  await page.keyboard.press("Escape");
  await expect(list(page)).toBeHidden();
  await expect(page.locator("body")).not.toHaveAttribute("data-escaped", "true");
  await page.keyboard.type('rvice shop "pay \\"cart -> pa');
  await page.keyboard.press("Control+Space");
  await page.waitForTimeout(250);
  await expect(list(page)).toBeHidden();
  await page.keyboard.press("Enter");
  await page.keyboard.type("%% cart -> pa");
  await page.keyboard.press("Control+Space");
  await page.waitForTimeout(250);
  await expect(list(page)).toBeHidden();
});

test("keeps the menu inside a phone screen near the right edge", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await open(page, flow + "cart                     -> ");
  await page.keyboard.type("pa");
  await expect(labels(page)).toHaveText(["paid", "pay"]);
  const menu = (await list(page).boundingBox())!;
  const pane = (await page.locator("#source").boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(pane.x);
  expect(menu.x + menu.width).toBeLessThanOrEqual(pane.x + pane.width);
  await labels(page).last().click();
  await expect(line(page)).toHaveText("cart -> pay");
});
