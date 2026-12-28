import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const flow = 'start cart "Cart is ready"\nstep pay "Pay"\nend done "Receipt"\n\ncart -> pay\npay -> done\n';

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
async function open(page: Page, source = flow, title = "Orders") {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title, source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText(title);
  await expect(page.locator(".fl-node").first()).toBeVisible();
}
const shape = (page: Page, name: string) => page.locator(`.fl-node[data-name="${name}"]`);
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));

test("Escape restores the selection before a Shift drag", async ({ page }) => {
  await open(page);
  await shape(page, "cart").click();
  const pay = (await shape(page, "pay").boundingBox())!;
  const done = (await shape(page, "done").boundingBox())!;
  await page.keyboard.down("Shift");
  await page.mouse.move(pay.x - 24, pay.y - 90);
  await page.mouse.down();
  await page.mouse.move(done.x + done.width, done.y + done.height, { steps: 8 });
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(1);
  await page.keyboard.press("Backspace");
  await expect(shape(page, "cart")).toHaveCount(0);
  await expect(page.locator(".fl-node")).toHaveCount(2);
});

for (const [first, next] of [["예", "아니오"], ["네", "아니오"], ["아니요", "예"], ["아니오", "예"], ["YES", "no"], ["no", "yes"], ["No, declined", "yes"]]) {
  test(`suggests the opposite of ${first} on the next way out`, async ({ page }) => {
    await open(page, `choice ok "승인?"\nstep pay\nok -> pay "${first}"\n`);
    await shape(page, "ok").click();
    await page.keyboard.press("Tab");
    await expect.poll(() => code(page)).toMatch(new RegExp(`ok -> \\w+ "${next}"`));
  });
}

for (const [where, source] of [["a shape", 'choice ok "결제 승인?"\n'], ["an arrow", 'start cart\nchoice ok\ncart -> ok "결제"\n']]) {
  test(`uses Korean for the first answer when ${where} has Korean text`, async ({ page }) => {
    await open(page, source);
    await shape(page, "ok").click();
    await page.keyboard.press("Tab");
    await expect.poll(() => code(page)).toMatch(/ok\s+-> \w+ "예"/);
  });
}

test("late advice leaves the button under the pointer", async ({ page }) => {
  await open(page, 'start cart\nstep pay\ncart -> pay\n');
  await shape(page, "pay").click();
  const write = page.locator('#ctx [data-do="write"]');
  await write.hover();
  const before = await write.boundingBox();
  await expect(page.locator(".ctx-note")).toBeHidden();
  await expect(page.locator(".ctx-note")).toBeVisible();
  expect(await write.boundingBox()).toEqual(before);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".fl-write textarea")).toBeFocused();
});

test("writing brings an offscreen arrow label into view", async ({ page }) => {
  await open(page, 'start cart\nend done\ncart -> done "Paid"\n');
  const label = page.locator(".fl-label");
  const box = (await label.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".fl-line.is-selected")).toHaveCount(1);
  await page.mouse.move(1200, 800);
  await page.mouse.down();
  await page.mouse.move(1200, 80, { steps: 8 });
  await page.mouse.up();
  await expect(label).not.toBeInViewport();
  await page.keyboard.press("Enter");
  const field = page.locator(".fl-write textarea");
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  await page.keyboard.type("Refunded");
  await page.keyboard.press("Enter");
  await expect(label).toHaveText("Refunded");
});

for (const [name, text] of [
  ["Korean with a hard break", "카드 결제 취소가 실패한 주문은\n수동으로 환불하고 담당자에게 알림"],
  ["English", "Approve the refund for this order and notify the buyer"],
  ["narrow and wide words", "If a payment is pending, let the buyer know how to apply for a refund by email. Confirm delivery."],
  ["a long order number", "OrderNumber123456789012345678901234567890"],
]) {
  test(`wraps the same lines while writing and after Enter for ${name}`, async ({ page }) => {
    await open(page);
    const pay = shape(page, "pay");
    await pay.dblclick();
    const field = page.locator(".fl-write textarea");
    await page.keyboard.insertText(text);
    const rows = page.locator(".fl-write .fl-rows");
    await expect(rows).toBeVisible();
    const visible = (await rows.textContent())!.split("\n");
    const font = await rows.evaluate(el => getComputedStyle(el).fontFamily);
    await page.keyboard.press("Enter");
    const lines = pay.locator(".fl-text text");
    await expect(lines).toHaveText(visible);
    expect(await lines.first().evaluate(el => getComputedStyle(el).fontFamily)).toBe(font);
    await page.keyboard.press("Enter");
    await expect(field).toHaveValue(text);
    await expect.poll(() => rows.locator("span").textContent()).toBe(visible.join("\n"));
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("!");
    await page.keyboard.press("Enter");
    await expect(lines.last()).toContainText("!");
  });
}

test("clicking a wrapped word edits that word", async ({ page }) => {
  await open(page);
  await shape(page, "pay").dblclick();
  const text = "If a payment is pending, let the buyer know how to apply for a refund by email. Confirm delivery.";
  await page.keyboard.insertText(text);
  const rows = page.locator(".fl-write .fl-rows");
  const point = await rows.evaluate(el => {
    const node = el.firstChild as Text;
    const range = document.createRange();
    const at = node.data.indexOf("email");
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    const b = range.getBoundingClientRect();
    return { x: b.left + 1, y: b.top + b.height / 2 };
  });
  await page.mouse.click(point.x, point.y);
  await page.keyboard.type("work ");
  await expect(page.locator(".fl-write textarea")).toHaveValue(text.replace("email", "work email"));
});

test("a wide word inside the drawing's limit stays on one line", async ({ page }) => {
  await open(page);
  await shape(page, "pay").dblclick();
  await page.keyboard.insertText("WWW.WWW.WWW.WWW.WWW");
  const field = page.locator(".fl-write textarea");
  const rows = await field.evaluate(el => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)));
  await page.keyboard.press("Enter");
  await expect(shape(page, "pay").locator(".fl-text text")).toHaveCount(rows);
});

const placed = 'start cart\nend done\ncart -> done\nlayout {\n  cart 0,0\n  done 240,0\n}\n';

test("brings a pasted layout into view only when all its shapes are outside", async ({ page }) => {
  await open(page);
  const view = () => page.locator("#content").evaluate(el => (el as HTMLElement).style.transform);
  const before = await view();
  const editor = page.locator(".cm-content");
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(placed.replace("240,0", "2400,0"));
  await expect(shape(page, "pay")).toHaveCount(0);
  await expect(shape(page, "cart")).toBeInViewport();
  expect(await view()).toBe(before);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(placed.replace("cart 0,0", "cart 1200,900").replace("done 240,0", "done 1440,900"));
  await expect(shape(page, "done")).toBeInViewport();
  await expect(shape(page, "cart")).toBeInViewport();
});

test("keeps backticks in spelling advice and shows code in the selection bar", async ({ page }) => {
  await open(page, "start cart\n");
  await shape(page, "cart").click();
  await expect(page.locator(".ctx-note code")).toHaveText("end");
  await page.locator("#problem-count").click();
  await expect(page.locator(".problem-what code")).toHaveText("cart");
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("start 주문");
  await expect(page.locator(".problem-hint").filter({ hasText: "write it as" })).toHaveText("write it as `주문`");
});

test("the cue follows the current line after an editor change", async ({ page }) => {
  await open(page, placed);
  await page.locator(".cm-line").first().click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(page.locator("#cursor-pos")).toHaveText("Ln 2, Col 1");
  await expect(page.locator(".fl-node.is-cued")).toHaveAttribute("data-name", "cart");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("step pay");
  await expect(page.locator(".fl-node.is-cued")).toHaveAttribute("data-name", "pay");
});

test("Shift+Tab reaches the selection bar and Escape goes back to the shape", async ({ page }) => {
  await open(page);
  const board = page.locator("#viewport");
  await board.focus();
  await page.keyboard.press("ArrowRight");
  await expect(shape(page, "cart")).toHaveClass(/is-selected/);
  await page.keyboard.press("Shift+Tab");
  const start = page.locator('#ctx [data-kind="start"]');
  await expect(start).toBeFocused();
  await expect(start).toHaveAttribute("title", /Shift.*Tab/);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/step +cart/);
  await page.keyboard.press("Escape");
  await expect(board).toBeFocused();
  await expect(shape(page, "cart")).toHaveClass(/is-selected/);
  await page.keyboard.press("Tab");
  await expect(page.locator(".fl-write textarea")).toBeFocused();
  await expect(page.locator(".fl-node")).toHaveCount(4);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("the editor blocks board keys even when its text loses focus", async ({ page }) => {
    await open(page);
    await page.locator("#editor-show").tap();
    await page.locator("#editor-hide").focus();
    await page.keyboard.press("2");
    await expect(page.locator('#tools [data-tool="step"]')).toHaveAttribute("aria-pressed", "false");
    await page.locator("#editor-hide").evaluate(el => (el as HTMLElement).blur());
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".fl-node.is-selected")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.locator("#editor-hide").tap();
    await expect(page.locator("#viewport")).toBeVisible();
    await expect(page.locator(".fl-node")).toHaveCount(3);
    expect(await code(page)).toBe(flow);
  });

  test("narrowing the window protects a selection from Delete", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 812 });
    await open(page);
    await shape(page, "pay").tap();
    await expect(shape(page, "pay")).toHaveClass(/is-selected/);
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.locator("#editor-hide")).toBeInViewport();
    await page.keyboard.press("Delete");
    expect(await code(page)).toBe(flow);
    await page.locator("#editor-hide").tap();
    await page.keyboard.press("Delete");
    await expect(shape(page, "pay")).toHaveCount(0);
  });

  test("a long unbroken file name leaves room for the close button", async ({ page }) => {
    await open(page, flow, "OrderPaymentAndRefundReview".repeat(4));
    await page.locator("#editor-show").tap();
    const hide = page.locator("#editor-hide");
    await expect(hide).toBeInViewport({ ratio: 1 });
    await hide.tap();
    await expect(page.locator("#editor-show")).toBeVisible();
  });
});
