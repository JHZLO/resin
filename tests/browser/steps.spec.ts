import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

async function open(page: Page, source: string, view?: string) {
  await page.route(/^https:/, route => route.abort());
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right", view })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator(".fl-node").first()).toBeVisible();
}
const next = (page: Page) => page.getByRole("button", { name: "Next change" });
const previous = (page: Page) => page.getByRole("button", { name: "Previous change" });
const inBoard = (target: Locator) => target.evaluate(el => {
  const board = document.getElementById("viewport")!.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  return box.left >= board.left && box.right <= board.right && box.top >= board.top && box.bottom <= board.bottom;
});
const plan = `start cart "Cart"
- end done "Sent"
+ end done "Delivered"
+ step card "Card"
- step pay "Pay"
cart -> pay
pay -> done
cart -> card
card -> done
layout {
  cart 0,0
  pay 180,0
  card 444,144
  done 624,0
}`;

test("walks the board in both directions and continues from a hand selection", async ({ page }) => {
  await open(page, plan);
  const count = page.locator("#change-count");
  const note = page.locator("#ctx .ctx-note");
  await expect(count).toHaveText("7");
  await expect(next(page)).toHaveAttribute("title", /Next change/);
  await expect(previous(page)).toHaveAttribute("title", /Previous change/);
  await next(page).click();
  await expect(count).toHaveText("1 of 7");
  await expect(note).toHaveText("Removed arrow from Cart to Pay");
  await expect(page.locator(".cm-is-on")).toHaveText("cart -> pay");
  await page.keyboard.press("n");
  await expect(page.locator("#say")).toHaveText("2 of 7: Pay, removed");
  await expect(page.locator(".fl-node.is-selected")).toHaveAttribute("data-name", "pay");
  await expect(page.locator(".ctx-count")).toHaveText("Only as is");
  await next(page).click();
  await expect(note).toHaveText("Added arrow from Cart to Card");
  await page.locator('.fl-node[data-name="card"]').click();
  await expect(count).toHaveText("5 of 7");
  await expect(note).toHaveText("Added");
  await next(page).click();
  await expect(count).toHaveText("6 of 7");
  await next(page).click();
  await expect(note).toHaveText("Was Sent");
  await next(page).click();
  await expect(count).toHaveText("1 of 7");
  await page.keyboard.press("Shift+n");
  await expect(count).toHaveText("7 of 7");
  await page.locator('.fl-node[data-name="cart"]').click();
  await expect(count).toHaveText("7");
  await previous(page).click();
  await expect(count).toHaveText("7 of 7");
  await page.keyboard.press("Escape");
  await expect(count).toHaveText("7");
  await expect(page.locator("#undo")).toBeDisabled();
});

test("visits one copy in Both and recognizes a hand selection in either half", async ({ page }) => {
  await open(page, plan, "both");
  const count = page.locator("#change-count");
  await page.locator('.fl-node[data-name^="done"]').first().click();
  await expect(page.locator(".ctx-note")).toHaveText("Now Delivered");
  await expect(count).toHaveText("7 of 7");
  await next(page).click();
  await expect(page.locator(".fl-line.is-selected")).toHaveAttribute("data-key", /\nas-is$/);
  await next(page).click();
  await expect(page.locator(".fl-node.is-selected")).toHaveAttribute("data-name", "pay\nas-is");
  await expect(page.locator(".ctx-note")).toHaveText("Removed");
  await next(page).click();
  await expect(page.locator(".fl-line.is-selected")).toHaveAttribute("data-key", /\]0$/);
  await page.locator('.fl-node[data-name="done"]').click();
  await expect(count).toHaveText("7 of 7");
  await previous(page).click();
  await expect(count).toHaveText("6 of 7");
  await next(page).click();
  await expect(page.locator(".fl-node.is-selected")).toHaveAttribute("data-name", "done");
});

test("follows a changed answer among parallel arrows in Both", async ({ page }) => {
  await open(page, '- step pay\n+ choice pay\nend done\n- pay -> done pass "ok"\npay -> done "later"\n+ pay -> done fail "ok"\n', "both");
  await next(page).click();
  await expect(page.locator(".ctx-note")).toContainText("Step → choice");
  await next(page).click();
  await expect(page.locator("#change-count")).toHaveText("2 of 2");
  await expect(page.locator(".ctx-note")).toHaveText("Outcome pass → fail");
  await expect(page.locator(".fl-line.is-selected .fl-label")).toContainText("fail");
  await page.keyboard.press("Escape");
  const old = await page.locator(".fl-label", { hasText: "pass" }).evaluate(el => el.getBoundingClientRect().toJSON());
  await page.mouse.click(old.x + old.width / 2, old.y + old.height / 2);
  await expect(page.locator("#change-count")).toHaveText("2 of 2");
  await next(page).click();
  await expect(page.locator("#change-count")).toHaveText("1 of 2");
});

test("reveals distant labels and shapes at once with the keys and keeps the zoom", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, 'start cart\n- end done "Sent"\n+ end done "Delivered"\n- cart -> done "old"\n+ cart -> done "new"\nlayout {\n  cart 0,0\n  done 3600,0\n}');
  const label = page.locator(".fl-label");
  const end = page.locator('.fl-node[data-name="done"]');
  await expect(label).not.toBeInViewport();
  const zoom = await page.locator("#zoom-level").textContent();
  await page.locator("#viewport").focus();
  for (const target of [label, end]) {
    await page.keyboard.press("n");
    expect(await page.locator("#content").evaluate(el => getComputedStyle(el).transitionDuration)).toBe("0s");
    expect(await page.locator(".ctx-in").evaluate(el => getComputedStyle(el).transitionDuration)).toBe("0s");
    expect(await inBoard(target)).toBe(true);
    await expect(page.locator("#zoom-level")).toHaveText(zoom!);
  }
  await expect(page.locator(".fl-node.is-selected")).toHaveAttribute("data-name", "done");
});

test("a key finishes a button pan even when the next change is beside the last", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "start cart\n+ step pack\n+ end done\nlayout {\n  cart 0,0\n  pack 3360,0\n  done 3600,0\n}");
  await previous(page).click();
  await page.keyboard.press("Shift+n");
  const pack = page.locator('.fl-node.is-selected[data-name="pack"]');
  expect(await page.locator("#content").evaluate(el => getComputedStyle(el).transitionDuration)).toBe("0s");
  expect(await inBoard(pack)).toBe(true);
});

test("only zooms out for a change too large for the board", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '+ step pay "Approve the refund of this order"\n');
  await page.mouse.move(185, 400);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -600);
  const pay = page.locator(".fl-shape");
  await expect.poll(() => inBoard(pay)).toBe(false);
  await next(page).click();
  expect(await inBoard(pay)).toBe(true);
});

test("keeps both arrows still through two digits on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, readFileSync("examples/refund.flow", "utf8"));
  const row = page.locator("#view-row");
  const positions = () => row.locator("button").evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().toJSON()));
  const before = await positions();
  expect(before).toHaveLength(7);
  expect(before.every(b => b.left >= 0 && b.right <= 375 && b.top === before[0].top && b.width > 0)).toBe(true);
  await previous(page).click();
  await expect(page.locator("#change-count")).toHaveText("13 of 13");
  expect(await inBoard(page.locator(".fl-node.is-selected"))).toBe(true);
  expect(await positions()).toEqual(before);
  for (let i = 1; i <= 13; i++) {
    await next(page).click();
    await expect(page.locator("#change-count")).toHaveText(`${i} of 13`);
    expect(await positions()).toEqual(before);
  }
});

test("only steps when changes are shown and the board has the keys", async ({ page }) => {
  await open(page, 'start cart\n+ end done\n');
  for (const view of ["as-is", "to-be"]) {
    await page.locator(`[data-view="${view}"]`).click();
    await expect(next(page)).toBeHidden();
    await page.keyboard.press("n");
    await expect(page.locator(".fl-node.is-selected")).toHaveCount(0);
  }
  await page.locator('[data-view="changes"]').click();
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("n");
  await expect(page.locator(".cm-line").last()).toHaveText("n");
  await expect(next(page)).toBeDisabled();
  await page.locator("#viewport").focus();
  await page.keyboard.press("n");
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(next(page)).toBeEnabled();
  await next(page).click();
  await expect(page.locator("#change-count")).toHaveText("1 of 1");
  await page.keyboard.press("Enter");
  await page.keyboard.press("n");
  await expect(page.locator(".fl-write textarea")).toHaveValue("n");
});

test("a single flow and a plan with no changes have no arrows", async ({ page }) => {
  await open(page, "start cart\n");
  await expect(page.locator("#views")).toBeHidden();
  await page.locator("#plan").click();
  await expect(page.locator("#views")).toBeVisible();
  await expect(next(page)).toBeHidden();
  await expect(previous(page)).toBeHidden();
  await page.keyboard.press("n");
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(0);
});
