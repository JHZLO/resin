import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { encode, pack } from "../../playground/share.ts";

const flow = 'step pay "Pay"\n';
const link = async (title = "Orders", source = flow) => `/playground/flow/#flow:${await pack({ v: 1, title, source, direction: "right" })}`;
// The drawing of the file before fades out beside the new one for a moment.
const shape = (page: Page, name = "pay") => page.locator(`.fl-node:not(.is-leaving)[data-name="${name}"]`);
const card = (page: Page, title: string) => page.locator("#files-menu .card").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const stored = (page: Page) => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("resin.flow.file.")).map(([, v]) => JSON.parse(v) as { title: string; source: string }));

test.beforeEach(async ({ context }) => {
  await context.route(/^https:/, route => route.abort());
});
async function open(page: Page, title = "Orders", source = flow) {
  await page.goto(await link(title, source));
  await expect(page.locator("#document-name")).toHaveText(title);
}
async function type(page: Page, text: string) {
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(text);
}

/** As a large flowchart or a busy computer does */
const slowLayouts = (page: Page) => page.evaluate(() => {
  const send = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (...args: unknown[]) { setTimeout(() => Reflect.apply(send, this, args), 400); };
});

test("keeps the direction a flowchart was given, and the selection, when the window comes back", async ({ page }) => {
  await open(page);
  await slowLayouts(page);
  const source = Array.from({ length: 12 }, (_, i) => `step n${i}\n${i ? `n${i - 1} -> n${i}\n` : ""}`).join("");
  await page.locator("#document-name").click();
  await page.locator("#file-pick").setInputFiles({ name: "Long.flow", mimeType: "", buffer: Buffer.from(source) });
  await shape(page, "n0").click();
  await expect(page.locator("#direction")).toHaveAttribute("aria-label", "Read to the right");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(shape(page, "n0")).toHaveClass(/is-selected/);
  await expect(page.locator("#direction")).toHaveAttribute("aria-label", "Read to the right");
});

test("retires a service deletion's Undo when another shape changes", async ({ page }) => {
  await open(page, "Orders", 'service shop {\n  step cart "Cart"\n}\n' + flow);
  await page.locator(".fl-area").click({ position: { x: 12, y: 10 } });
  await page.keyboard.press("Delete");
  await expect(page.locator("#toast button")).toBeVisible();
  await shape(page).dblclick();
  await page.keyboard.insertText("Paid");
  await expect(page.locator("#toast")).toBeHidden({ timeout: 1000 });
  await page.keyboard.press("Enter");
  expect(await code(page)).toContain("Paid");
});

test("retires layout Undo on a history step, a turn or a change of file", async ({ page }) => {
  const placed = flow + "layout {\n  pay 0,0\n}\n";
  await open(page, "Orders", placed);
  await page.locator("#tidy").click();
  await expect(page.locator("#toast button")).toBeVisible();
  await page.locator("#undo").click();
  await expect(page.locator("#toast")).toBeHidden({ timeout: 1000 });
  await page.locator("#tidy").click();
  await page.locator("#direction").click();
  await expect(page.locator("#toast")).toBeHidden({ timeout: 1000 });
  await page.locator("#undo").click();
  await page.locator("#undo").click();
  await page.locator("#tidy").click();
  await expect(page.locator("#toast button")).toBeVisible();
  await open(page, "Refund", "step refund");
  await expect(page.locator("#toast")).toBeHidden({ timeout: 1000 });
});

test("keeps a shape's unfinished text on reload, even during composition", async ({ page, browserName }) => {
  await open(page);
  await shape(page).dblclick();
  await page.keyboard.insertText("결제 ");
  if (browserName === "chromium") {
    const session = await page.context().newCDPSession(page);
    await session.send("Input.imeSetComposition", { text: "승인", selectionStart: 2, selectionEnd: 2 });
  } else await page.keyboard.insertText("승인");
  await expect(page.locator(".fl-write textarea")).toHaveValue("결제 승인");
  await page.reload();
  await expect(shape(page)).toHaveText("결제 승인");
});

test("keeps a shape label when the tab is closed before Enter", async ({ page, context }) => {
  await open(page);
  await shape(page).dblclick();
  await page.keyboard.insertText("Approved");
  const again = await context.newPage();
  await page.close();
  // Another tab may see what this one stored a moment later
  await expect(async () => {
    await again.goto("/playground/flow/");
    await expect(shape(again)).toHaveText("Approved", { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
});

test("keeps the label even if closing stops before the editor can finish", async ({ page }) => {
  await open(page);
  await shape(page).dblclick();
  await page.keyboard.insertText("Approved");
  await page.evaluate(() => {
    window.addEventListener("pagehide", e => e.stopImmediatePropagation(), { capture: true, once: true });
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
  });
  await expect(page.locator(".fl-write textarea")).toHaveValue("Approved");
  expect(await stored(page)).toEqual([expect.objectContaining({ source: 'step pay "Approved"\n' })]);
});

test("finishes a shape in the old file before a link opens its namesake", async ({ page }) => {
  await open(page);
  await shape(page).dblclick();
  await page.keyboard.insertText("Paid");
  await open(page, "Refund", 'step pay "Return"');
  await expect(page.locator(".fl-write")).toBeHidden();
  await expect(shape(page)).toHaveText("Return");
  await expect.poll(async () => (await stored(page)).find(f => f.title === "Orders")?.source).toContain('"Paid"');
  await page.reload();
  await expect(shape(page)).toHaveText("Return");
});

async function holdNextLayout(page: Page) {
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = () => { Worker.prototype.postMessage = send; };
  });
}

test("keeps text typed before a new shape has a place on the board", async ({ page }) => {
  await open(page);
  await shape(page).click();
  await holdNextLayout(page);
  await page.keyboard.press("Tab");
  await page.keyboard.insertText("Ship");
  await expect(page.locator(".fl-write.is-early textarea")).toHaveValue("Ship");
  await page.reload();
  await expect(shape(page, "ship")).toHaveText("Ship");
});

test("drops the old file's pending keystrokes and exports the new drawing", async ({ page }) => {
  await open(page);
  await shape(page).waitFor();
  const shipping = await link("Shipping", 'step ship "Deliver"');
  await type(page, 'step pending "Typing"');
  await page.goto(shipping);
  await expect(page.locator("#document-name")).toHaveText("Shipping");
  await expect.poll(async () => (await stored(page)).map(f => f.source).sort()).toEqual(['step pending "Typing"', 'step ship "Deliver"']);
  await expect(shape(page, "ship")).toHaveText("Deliver");
  await expect(page.locator("#stats")).toContainText("1 shape");
  await page.locator("#download").click();
  const svg = page.waitForEvent("download");
  await page.locator('[data-export="plain"]').click();
  expect(readFileSync(await (await svg).path(), "utf8")).toContain("Deliver");
});

test("opens a new drawing without waiting for the previous file's layout", async ({ page }) => {
  await open(page);
  await shape(page).waitFor();
  await holdNextLayout(page);
  await type(page, "step a\nstep b\na -> b");
  await expect(page.locator("#stats")).toContainText("2 shapes");
  await open(page, "Shipping", 'step ship "Deliver"');
  await expect(shape(page, "ship")).toHaveText("Deliver");
  await expect(page.locator("#toast")).toBeHidden();
});

test("blocks drawing exports on errors but still copies and downloads the source", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async (text: string) => { document.body.dataset.copied = text; } },
  }));
  await open(page);
  await shape(page).waitFor();
  const downloads: string[] = [];
  page.on("download", d => downloads.push(d.suggestedFilename()));
  const broken = "pay -> nowhere";
  await type(page, broken);
  // Ask before the board has had time to read the text, then with the error showing.
  await page.locator('[data-export="plain"]').evaluate((b: HTMLButtonElement) => b.click());
  await expect(page.locator("#toast")).toHaveText("Fix the errors before exporting the diagram");
  await expect(page.locator("#problem-count")).toHaveAttribute("data-state", "error");
  for (const what of ["image", "png", "dark", "light", "copy"]) {
    await page.locator("#download").click();
    await page.locator(`[data-export="${what}"]`).click();
    await expect(page.locator("#toast")).toHaveText("Fix the errors before exporting the diagram");
  }
  await page.locator("#download").click();
  await page.locator('[data-export="reading"]').click();
  await expect(page.locator("#toast")).toHaveText("Fix the errors before sharing it for reading");
  await page.locator("#copy-source").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", broken);
  await page.locator("#download").click();
  const source = page.waitForEvent("download");
  await page.locator('[data-export="source"]').click();
  expect(readFileSync(await (await source).path(), "utf8")).toBe(broken);
  expect(downloads).toEqual(["Orders.flow"]);
});

async function secondTab(page: Page) {
  await open(page);
  await expect.poll(async () => (await stored(page)).length).toBe(1);
  const other = await page.context().newPage();
  await other.goto("/playground/flow/");
  await expect(shape(other)).toHaveText("Pay");
  return other;
}

test("follows a save even if the other tab already has focus", async ({ page }) => {
  const other = await secondTab(page);
  await page.bringToFront();
  await type(page, 'step pay "Paid"');
  await other.bringToFront();
  await expect(shape(other)).toHaveText("Paid");
  await other.locator("#direction").click();
  await other.reload();
  await expect(shape(other)).toHaveText("Paid");
  await expect(other.locator("#direction")).toHaveAttribute("data-direction", "down");
  expect(await stored(page)).toHaveLength(1);
});

test("catches up on focus and visibility even when storage events were missed", async ({ page }) => {
  const other = await secondTab(page);
  await other.evaluate(() => window.addEventListener("storage", e => e.stopImmediatePropagation(), true));
  for (const event of ["focus", "visibilitychange"]) {
    const source = `step pay "${event}"`;
    await type(page, source);
    await expect.poll(async () => (await stored(page))[0].source).toBe(source);
    await other.evaluate(event => (event === "focus" ? window : document).dispatchEvent(new Event(event)), event);
    await expect(shape(other)).toHaveText(event);
  }
});

test("keeps both edits when two tabs write before they hear from each other", async ({ page }) => {
  const other = await secondTab(page);
  await other.evaluate(() => window.addEventListener("storage", e => e.stopImmediatePropagation(), true));
  await type(page, "step paid");
  await type(other, "step returned");
  await expect.poll(async () => (await stored(page)).map(f => f.source).sort()).toEqual(["step paid", "step returned"]);
  await expect(other.locator("#toast")).toContainText("copy");
  await other.reload();
  await expect.poll(() => code(other)).toBe("step returned");
});

test("keeps a deleted file's Undo through edits here and preserves edits from its other tab", async ({ page }) => {
  const other = await secondTab(page);
  await page.locator("#workspace-open").click();
  await card(page, "Orders").hover();
  await card(page, "Orders").getByRole("button", { name: "Delete" }).click();
  await page.keyboard.press("Escape");
  await type(page, "step refund");
  await type(other, "step returned");
  await expect.poll(async () => (await stored(page)).map(f => f.source)).toContain("step returned");
  await page.locator("#toast button").click();
  await expect.poll(async () => (await stored(page)).map(f => f.source).sort()).toEqual([flow, "step refund", "step returned"]);
});

test("does not replace an unfinished shape label when another tab saves", async ({ page }) => {
  const other = await secondTab(page);
  await shape(other).dblclick();
  await other.keyboard.insertText("Reserved");
  await type(page, "step paid");
  await expect.poll(async () => (await stored(page))[0].source).toBe("step paid");
  await other.bringToFront();
  await other.keyboard.press("Enter");
  await expect.poll(async () => (await stored(page)).map(f => f.source).sort()).toEqual(['step pay "Reserved"\n', "step paid"].sort());
});

async function denyOrders(page: Page) {
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("resin.flow.file.") && JSON.parse(value).title === "Orders") throw new DOMException("Full", "QuotaExceededError");
      set.call(this, key, value);
    };
  });
}

test("shows the save result of each file when switching back and forth", async ({ page }) => {
  await open(page, "Refund", "step refund");
  await open(page);
  await denyOrders(page);
  await type(page, "step pending");
  const status = page.locator("#save-status");
  await expect(status).toHaveText("Not saved");
  await page.locator("#workspace-open").click();
  await card(page, "Refund").locator(".card-open").click();
  await expect(status).toHaveText("Saved locally");
  await type(page, "step refunded");
  await expect.poll(async () => (await stored(page)).find(f => f.title === "Refund")?.source).toBe("step refunded");
  await page.locator("#workspace-open").click();
  await card(page, "Orders").locator(".card-open").click();
  await expect(status).toHaveText("Not saved");
  expect(await code(page)).toBe("step pending");
  await page.locator("#workspace-open").click();
  await page.locator("#new-file").click();
  await expect(status).toBeHidden();
  await type(page, "step ready");
  await expect(status).toBeVisible();
  await expect(status).toHaveText("Saved locally");
});

for (const kind of ["flow", "erd"]) test(`shows Not saved on a phone without losing a header control (${kind})`, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  if (kind === "flow") {
    await open(page);
    await denyOrders(page);
    await page.locator("#direction").click();
  } else {
    await page.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", { get() { throw new DOMException("Blocked"); } });
      Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Blocked"); } });
    });
    await page.goto("/playground/");
  }
  const status = page.locator("#save-status");
  await expect(status).toHaveText("Not saved");
  await expect(status).toBeVisible();
  const outside = await page.evaluate(() => [...document.querySelectorAll("header button, header a, #save-status")]
    .filter(el => el.getClientRects().length).filter(el => { const r = el.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map(el => el.id));
  expect(outside).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test("a flowchart comes into view when another view is chosen before it is drawn", async ({ page }) => {
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args: unknown[]) { setTimeout(() => Reflect.apply(send, this, args), 400); };
  });
  await open(page);
  await page.evaluate(() => { for (const button of ["#plan", '[data-view="to-be"]']) document.querySelector<HTMLElement>(button)!.click(); });
  await expect(shape(page)).toBeVisible();
  const [board, pay] = [(await page.locator("#viewport").boundingBox())!, (await shape(page).boundingBox())!];
  expect(Math.abs(pay.y + pay.height / 2 - board.y - board.height / 2)).toBeLessThan(100);
});

test("a layout under way does not move the view under the hand", async ({ page }) => {
  await open(page);
  await expect(shape(page)).toBeVisible();
  await slowLayouts(page);
  const view = () => page.locator("#content").evaluate(el => el.style.transform);
  const [before, pay] = [await view(), (await shape(page).boundingBox())!];
  const [x, y] = [pay.x + pay.width / 2, pay.y + pay.height / 2];
  await page.mouse.move(x, y);
  await page.locator("#direction").evaluate((button: HTMLElement) => button.click());
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 80, { steps: 4 });
  await page.mouse.up();
  expect(await code(page)).toContain("layout");
  expect(await view()).toBe(before);
});

test("undo and redo bring back the plan view even past the last mark", async ({ page }) => {
  await open(page);
  await page.locator("#plan").click();
  const toBe = page.locator('[data-view="to-be"]');
  await toBe.click();
  await shape(page).dblclick();
  await page.keyboard.insertText("Card");
  await page.keyboard.press("Enter");
  const marked = await code(page);
  expect(marked).toContain("+ step");
  await page.locator("#plan-more").click();
  await page.locator('[data-plan="to-be"]').click();
  await expect(page.locator("#views")).toBeHidden();
  await page.locator("#undo").click();
  await expect(page.locator("#toast")).toBeHidden({ timeout: 1000 });
  expect(await code(page)).toBe(marked);
  await expect(toBe).toHaveAttribute("aria-pressed", "true");
  await page.locator("#redo").click();
  await expect(page.locator("#views")).toBeHidden();
  await page.locator("#undo").click();
  await page.locator("#undo").click();
  expect(await code(page)).toBe(flow);
  await expect(toBe).toHaveAttribute("aria-pressed", "true");
  await shape(page).dblclick();
  await page.keyboard.insertText("Transfer");
  await page.keyboard.press("Enter");
  expect(await code(page)).toMatch(/- step +pay +"Pay"\n\+ step +pay +"Transfer"/);
});

test("reuses the unchanged file from a link after its original has been edited", async ({ page }) => {
  await open(page);
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  const orders = await link();
  await type(page, "step edited");
  await page.goto(orders);
  await expect(page.locator("#document-name")).toHaveText("Orders 2");
  await expect(shape(page)).toHaveText("Pay");
  await open(page, "Refund", "step refund");
  await page.goto(orders);
  await expect(page.locator("#document-name")).toHaveText("Orders 2");
  await page.locator("#workspace-open").click();
  await expect(page.locator("#files-menu [data-file]")).toHaveCount(3);
  await card(page, "Orders").locator(".card-open").click();
  expect(await code(page)).toBe("step edited");
});

test("reopens the existing schema when returning to a shared ERD link", async ({ page }) => {
  const schema = async (name: string) => `/playground/${await encode({ code: `table ${name} {\n id bigint pk\n}`, columns: "all", audit: "collapse", edges: "angular", related: null })}`;
  for (const name of ["orders", "refunds", "orders"]) {
    await page.goto(await schema(name));
    await expect(page.locator(`#content .rz-t[data-t="${name}"]`)).toBeVisible();
    await expect(page.locator("#save-status")).toHaveText("Saved locally");
  }
  await page.locator("#workspace-open").click();
  await expect(page.locator("#files-menu span.card-name")).toHaveText(["New document", "Shared schema", "Shared schema", "Untitled"]);
});
