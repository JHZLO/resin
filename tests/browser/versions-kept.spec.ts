import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const flow = 'step pay "Pay"\n';
const plan = '%% Payment\nservice `Web shop` { start cart }\n- step pay "Cash"\n+ step pay "Card"\ncart -> pay\n';
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const versions = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("resin.flow.history." + localStorage.getItem("resin.flow.active")) ?? "[]") as { source: string }[]);
const cards = (page: Page) => page.locator("#files-menu .card[data-file]");
const menu = (page: Page) => page.locator("#files-menu");

test.beforeEach(async ({ context }) => {
  await context.route(/^https:/, route => route.abort());
});

async function open(page: Page, source = flow) {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
}
async function history(page: Page) {
  await page.locator("#workspace-open").click();
  await menu(page).getByRole("button", { name: "Earlier versions" }).click();
}
async function replace(page: Page, source: string) {
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(source);
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
}

test("keeps the drawing from before an edit across a reload, and restores it with one Undo", async ({ page }) => {
  await open(page, plan);
  await page.locator('[data-view="both"]').click();
  await page.locator("#direction").click();
  await replace(page, flow);
  await page.locator("#plan").click();
  await page.locator("#direction").click();
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.locator("#undo")).toBeDisabled();
  await history(page);
  await expect(menu(page)).toHaveAccessibleName("Earlier versions of Orders");
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).locator(".sk-shape")).toHaveCount(4);
  await expect(cards(page).locator(".card-acts")).toHaveCount(0);
  await expect(page.locator("#say")).toContainText("Press a card to restore");
  await cards(page).locator(".card-open").press("Enter");
  await expect(menu(page)).toBeHidden();
  await expect.poll(() => code(page)).toBe(plan);
  await expect(page.locator("#direction")).toHaveAttribute("data-direction", "down");
  await expect(page.locator('[data-view="both"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".fl-node")).toHaveCount(4);
  await expect(page.locator("#say")).toContainText("Restored");
  expect((await versions(page)).map(v => v.source)).toEqual([flow, plan]);
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#undo")).toBeDisabled();
  await expect(page.locator("#views")).toBeHidden();
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(0);
  await expect(page.locator("#direction")).toHaveAttribute("data-direction", "right");
  await expect.poll(() => code(page)).toBe(flow);
  await page.locator("#redo").click();
  await expect.poll(() => code(page)).toBe(plan);
  await page.locator(".cm-content").press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(flow);
  await expect(page.locator(".fl-node")).toHaveCount(1);
  await expect(page.locator("#views")).toBeHidden();
});

test("uses the same cards on a phone, newest first, with a way back and the gallery keys", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.clock.setFixedTime(new Date("2026-04-03T16:30:00"));
  await open(page);
  await page.evaluate(() => {
    const snapshots = [[1, 8, 9], [3, 14, 5], [2, 18, 20]].map(([d, h, m]) => ({
      source: Array.from({ length: d }, (_, i) => `step n${i}`).join("\n"), at: new Date(2026, 3, d, h, m).getTime(), direction: "right",
    }));
    localStorage.setItem("resin.flow.history." + localStorage.getItem("resin.flow.active"), JSON.stringify(snapshots));
  });
  await page.locator("#workspace-open").press("Enter");
  await page.locator("#open-history").press("Enter");
  await expect(cards(page).locator(".card-name")).toHaveText(["Today 14:05", "Yesterday 18:20", "Apr 1 08:09"]);
  await expect(cards(page).locator(".card-sub")).toHaveText(["3 shapes", "2 shapes", "1 shape"]);
  await expect(cards(page).first().locator(".card-open")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(cards(page).last().locator(".card-open")).toBeFocused();
  expect(await menu(page).evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(375);
  await page.keyboard.press("Escape");
  await expect(page.locator("#workspace-open")).toBeFocused();
  await history(page);
  await page.getByRole("button", { name: "Back to files" }).click();
  await expect(menu(page).getByRole("button", { name: "Orders" })).toBeFocused();
  await page.locator("#open-history").click();
  await cards(page).nth(1).locator(".card-open").click();
  await expect(page.locator(".fl-node")).toHaveCount(2);
  await page.locator("#undo").click();
  await expect(page.locator(".fl-node")).toHaveCount(1);
});

test("starts a copy empty and brings history back with the deleted file", async ({ page }) => {
  await open(page);
  await replace(page, "end done");
  await page.locator("#workspace-open").click();
  const original = cards(page).filter({ has: page.getByRole("button", { name: "Orders", exact: true }) });
  await original.hover();
  await original.getByRole("button", { name: "Duplicate" }).click();
  await original.hover();
  await original.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator("#document-name")).toHaveText("Orders copy");
  await page.locator("#open-history").click();
  await expect(menu(page)).toContainText("Earlier versions will appear here as you edit.");
  await expect(page.locator("#back-to-files")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await page.locator("#open-history").click();
  await expect(cards(page)).toHaveCount(1);
  await cards(page).locator(".card-open").click();
  await expect.poll(() => code(page)).toBe(flow);
});

test("waits for a drag or a new shape's label to finish and keeps the start of the edit", async ({ page }) => {
  await open(page);
  const pay = page.locator('.fl-node[data-name="pay"]');
  const box = (await pay.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x, box.y + 140, { steps: 6 });
  await expect.poll(() => code(page)).toContain("layout {");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  expect(await versions(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect.poll(() => code(page)).toBe(flow);
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  expect(await versions(page)).toEqual([]);
  await pay.click();
  await page.keyboard.press("Tab");
  await page.keyboard.insertText("Ship");
  await expect(page.locator(".fl-write textarea")).toHaveValue("Ship");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  expect(await versions(page)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await versions(page)).map(v => v.source)).toEqual([flow]);
});

test("restores only the view when the text is the same and offers no Undo for a no-op", async ({ page }) => {
  await open(page, plan);
  await page.locator('[data-view="as-is"]').click();
  await page.locator("#workspace-open").click();
  await page.locator("#new-file").click();
  await page.locator("#workspace-open").click();
  await menu(page).getByRole("button", { name: "Orders" }).click();
  await page.locator('[data-view="to-be"]').click();
  await history(page);
  await cards(page).locator(".card-open").click();
  await expect(page.locator('[data-view="as-is"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('.fl-node[data-name="pay"]')).toHaveText("Cash");
  await page.locator("#undo").click();
  await expect(page.locator('[data-view="to-be"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('.fl-node[data-name="pay"]')).toHaveText("Card");
  await history(page);
  await cards(page).first().locator(".card-open").click();
  await expect(page.locator("#toast")).toHaveText("This version is already open");
  await expect(page.locator("#redo")).toBeEnabled();
});

test("keeps a plan just before finishing it, even within the first 30 seconds", async ({ page }) => {
  await open(page);
  await replace(page, plan);
  await page.locator("#plan-more").click();
  await page.locator('[data-plan="to-be"]').click();
  await expect.poll(() => code(page)).not.toContain("Cash");
  await history(page);
  await expect(cards(page)).toHaveCount(2);
  expect((await versions(page)).map(v => v.source)).toEqual([plan, flow]);
  await cards(page).first().locator(".card-open").click();
  await expect.poll(() => code(page)).toBe(plan);
  await expect(page.locator('[data-view="changes"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#undo").click();
  await expect(page.locator("#views")).toBeHidden();
});

test("reads checkpoints made in either tab without losing the other tab's versions", async ({ page, context }) => {
  await open(page);
  await replace(page, "step paid");
  const other = await context.newPage();
  await other.goto("/playground/flow/");
  await expect(other.locator("#document-name")).toHaveText("Orders");
  await history(other);
  await cards(other).locator(".card-open").click();
  await expect.poll(() => code(page)).toBe(flow);
  await replace(page, "step shipped");
  await history(page);
  await cards(page).first().locator(".card-open").click();
  await expect.poll(() => code(other)).toBe("step paid");
  expect((await versions(other)).map(v => v.source)).toEqual(["step shipped", "step paid", flow]);
});

test("keeps what a full paste and a fresh layout replace, and retires restore Undo on the next edit", async ({ page }) => {
  await open(page);
  const placed = flow + "layout {\n  pay 0,0\n}\n";
  await replace(page, placed);
  await page.locator("#tidy").click();
  await expect.poll(async () => (await versions(page))[0]?.source).toBe(placed);
  await replace(page, "step ship");
  await page.locator(".cm-content").press("ControlOrMeta+a");
  await page.locator(".cm-content").evaluate(editor => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "end done");
    const event = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
    editor.dispatchEvent(event);
  });
  await expect.poll(() => code(page)).toBe("end done");
  await history(page);
  expect((await versions(page)).map(v => v.source)).toEqual(["step ship", placed, flow]);
  await cards(page).first().locator(".card-open").click();
  await expect.poll(() => code(page)).toBe("step ship");
  await expect(page.locator("#toast button")).toBeVisible();
  await replace(page, "step shipped");
  await expect(page.locator("#toast")).toBeHidden({ timeout: 1000 });
});
