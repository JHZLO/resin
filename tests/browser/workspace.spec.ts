import { expect, test, type Page } from "@playwright/test";
import { encode, type SharedState } from "../../playground/share.ts";

const source = "table users {\n id bigint pk\n}\ntable orders {\n id bigint pk\n user_id bigint\n}";
const state: SharedState = { code: source, columns: "all", audit: "collapse", edges: "angular", related: null };
async function open(page: Page) {
  await page.goto(`/playground/${await encode(state)}`);
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
}
async function workspace(page: Page, tab: string) {
  await page.locator("#explore-open").click();
  if (tab !== "Explore") await page.getByRole("tab", { name: tab, exact: true }).click();
}
const documents = (page: Page) => page.getByRole("button", { name: "Documents", exact: true });
const cards = (page: Page) => page.locator("#files-menu span.card-name");
const card = (page: Page, title: string) => page.locator("#files-menu .card").filter({ has: page.getByRole("button", { name: title, exact: true }) });
async function press(page: Page, title: string, what: string) {
  await card(page, title).hover();
  await card(page, title).getByRole("button", { name: what }).click();
}
/** Three documents, Orders open: Accounts has one table, Draft an error. Orders has an earlier version */
async function openThree(page: Page) {
  await page.addInitScript(({ state, now }) => {
    if (localStorage.length) return;
    const documents = [["Orders", state.code], ["Accounts", "table accounts {\n id bigint pk\n}"], ["Draft", "table draft {\n"]].map(([title, code], i) => ({
      id: title, title, updated: now - i * 60_000, state: { ...state, code }, views: [], imported: null,
      revisions: i ? [] : [{ at: now - 60_000, code: "table before {\n id bigint pk\n}", reason: "Before edit" }],
    }));
    localStorage.setItem("resin.documents.v1", JSON.stringify({ version: 1, active: "Orders", documents }));
  }, { state, now: Date.now() });
  await page.goto("/playground/");
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
}
test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
});

test("keeps named documents across examples and reloads without undoing into an example", async ({ page }) => {
  await open(page); await documents(page).click();
  await press(page, "Shared schema", "Rename");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Billing");
  await page.keyboard.press("Enter"); await page.keyboard.press("Escape");
  await expect(page.locator("#document-name")).toHaveText("Billing");
  await page.locator("#example").selectOption("shop");
  await expect(page.locator("#document-name")).toHaveText("shop.erd");
  await expect(page.locator("#layout-status")).toBeHidden();
  await expect(page.locator("#content .rz-t")).toHaveCount(13);
  await documents(page).click();
  await card(page, "Billing").locator(".card-open").click();
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
  await expect(page.locator("#document-name")).toHaveText("Billing");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
  await page.locator(".cm-content").click(); await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".cm-content")).toContainText("user_id bigint");
  await expect(page.locator(".cm-content")).not.toContainText("coupons");
});

test("shows every document as a card with its drawing, and opens one", async ({ page }) => {
  await openThree(page);
  await documents(page).click();
  await expect(cards(page)).toHaveText(["New document", "Orders", "Accounts", "Draft"]);
  await expect(page.locator("#files-menu .card-sub")).toHaveText(["Just now, 2 tables", "1 min ago, 1 table", "2 min ago, has an error"]);
  await expect(card(page, "Orders").locator(".sk-table")).toHaveCount(2);
  await expect(card(page, "Draft").locator("svg.sketch")).toHaveCount(0);
  await expect(page.locator(".examples .sketch")).toHaveCount(2);
  await expect(card(page, "Orders").locator(".card-open")).toHaveAttribute("aria-current", "true");
  await card(page, "Accounts").locator(".card-open").click();
  await expect(page.locator("#files-menu")).toBeHidden();
  await expect(page.locator("#document-name")).toHaveText("Accounts");
  await expect(page.locator("#content .rz-t")).toHaveCount(1);
  // To open one does not change it
  await documents(page).click();
  await expect(cards(page)).toHaveText(["New document", "Orders", "Accounts", "Draft"]);
});

test("duplicates a document, and brings a deleted one back, also the open one", async ({ page }) => {
  await openThree(page);
  await documents(page).click();
  await press(page, "Accounts", "Duplicate");
  await expect(cards(page)).toHaveText(["New document", "Accounts copy", "Orders", "Accounts", "Draft"]);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await press(page, "Draft", "Delete");
  await press(page, "Orders", "Delete");
  await expect(cards(page)).toHaveText(["New document", "Accounts copy", "Accounts"]);
  await expect(page.locator("#document-name")).toHaveText("Accounts copy");
  await expect.poll(async () => (await records(page, ["document:Draft", "document:Orders", "history:Orders", "import:Orders", "document:Accounts"])).map(Boolean)).toEqual([false, false, false, false, true]);
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(cards(page)).toHaveText(["New document", "Accounts copy", "Orders", "Accounts"]);
  await expect(card(page, "Orders").locator(".card-open")).toBeFocused();
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
  await expect.poll(async () => (await records(page, ["document:Orders", "history:Orders"])).map(Boolean)).toEqual([true, true]);
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await documents(page).click();
  await expect(cards(page)).toHaveText(["New document", "Accounts copy", "Orders", "Accounts"]);
});

test("puts an empty document in the place of the last one, and takes it away again with Undo", async ({ page }) => {
  await open(page);
  await documents(page).click();
  await expect(cards(page)).toHaveText(["New document", "Shared schema", "Untitled"]);
  await press(page, "Untitled", "Delete");
  await press(page, "Shared schema", "Delete");
  await expect(cards(page)).toHaveText(["New document", "Untitled"]);
  await expect(page.locator("#empty")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cards(page)).toHaveText(["New document", "Shared schema"]);
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
});

test("does not open a document that is only for reading in the place of a deleted one", async ({ page }) => {
  await page.goto(`/playground/${await encode({ ...state, reading: true })}`);
  await page.getByRole("button", { name: "Edit a copy", exact: true }).click();
  await documents(page).click();
  await press(page, "Untitled", "Delete");
  await press(page, "Shared schema copy", "Delete");
  await expect(cards(page)).toHaveText(["New document", "Untitled", "Shared schema"]);
  await expect(page.locator("#document-name")).toHaveText("Untitled");
  await expect(documents(page)).toBeVisible();
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(cards(page)).toHaveText(["New document", "Shared schema copy", "Shared schema"]);
  await expect(page.locator("#document-name")).toHaveText("Shared schema copy");
  await expect(page.locator("#source")).not.toHaveAttribute("inert", "");
});

test("goes through the documents with the keyboard, and keeps the keys from the page behind them", async ({ page }) => {
  await openThree(page);
  await documents(page).focus();
  await page.keyboard.press("Enter");
  await expect(card(page, "Orders").locator(".card-open")).toBeFocused();
  for (const key of ["ControlOrMeta+k", "ControlOrMeta+\\", "Shift+Alt+F"]) await page.keyboard.press(key);
  await expect(page.getByRole("dialog", { name: "Documents" })).toBeVisible();
  await expect(page.locator("#palette")).toBeHidden();
  await expect(page.locator(".work")).not.toHaveClass(/is-folded/);
  await expect(page.locator("#toast")).toBeHidden();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "Accounts").locator(".card-open")).toBeFocused();
  await card(page, "Accounts").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(card(page, "Draft").locator(".card-open")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(card(page, "Accounts").locator(".card-open")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#files-menu")).toBeHidden();
  await expect(documents(page)).toBeFocused();
});

test("opens an .erd file as a document, and an .sql file with its import", async ({ page }) => {
  await openThree(page);
  const pick = async (name: string, text: string) => {
    await documents(page).click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Open a file", exact: true }).click();
    await (await chooser).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  };
  await pick("notes.sql", "CREATE TABLE totals AS SELECT 1;");
  await expect(page.locator("#toast")).toContainText("totals");
  await expect(page.locator("#files-menu")).toBeVisible();
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await page.keyboard.press("Escape");
  await pick("billing.erd", "table invoices {\n id bigint pk\n}");
  await expect(page.locator("#document-name")).toHaveText("billing");
  await expect(page.locator('#content .rz-t[data-t="invoices"]')).toHaveCount(1);
  await documents(page).click();
  const dropped = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["%% create table old (id int)\ntable refunds {\n id bigint pk\n}"], "refunds.erd"));
    return data;
  });
  await page.locator("#files-menu").dispatchEvent("drop", { dataTransfer: dropped });
  await expect(page.locator("#document-name")).toHaveText("refunds");
  await expect(page.locator('#content .rz-t[data-t="refunds"]')).toHaveCount(1);
  await pick("legacy.sql", "CREATE TABLE users (id bigint PRIMARY KEY);");
  await expect(page.locator("#document-name")).toHaveText("legacy");
  await expect(page.getByLabel("SQL source", { exact: true })).toHaveValue("CREATE TABLE users (id bigint PRIMARY KEY);");
});

test("copies a link for reading from the Export menu", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test read the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.locator("#download").click();
  await page.getByRole("menuitem", { name: /Copy reading link/ }).click();
  await expect(page.locator("#toast")).toHaveText("Reading link copied");
  await page.goto("about:blank");
  await page.goto(await context.newPage().then(async (other) => { await other.goto("/playground/"); return other.evaluate(() => navigator.clipboard.readText()); }));
  await expect(page.getByRole("button", { name: "Edit a copy", exact: true })).toBeVisible();
});

test("reviews skipped SQL, adds a logical relation, and preserves its service on update", async ({ page }) => {
  await open(page); await workspace(page, "Import");
  const sql = "CREATE TABLE users (id bigint PRIMARY KEY);\nCREATE TABLE orders (id bigint PRIMARY KEY, user_id bigint);\nCREATE TABLE skipped AS SELECT * FROM users;";
  await page.getByLabel("SQL source", { exact: true }).fill(sql);
  await page.getByLabel("Service for this import (optional)", { exact: true }).fill("billing");
  await page.getByRole("button", { name: "Preview import", exact: true }).click();
  await expect(page.getByText(/SQL 3:1 - skipped table/)).toBeVisible();
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.locator('.rz-t[data-t="billing.orders"]')).toBeVisible();
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await page.getByRole("tab", { name: "Relations", exact: true }).click();
  await page.getByRole("checkbox", { name: /billing.orders.user_id/ }).check();
  await page.getByRole("button", { name: "Add selected relations", exact: true }).click();
  await page.getByRole("tab", { name: "Import", exact: true }).click();
  await expect(page.getByLabel("Service for this import (optional)")).toHaveValue("billing");
  await page.getByLabel("SQL source", { exact: true }).fill(sql.replace("user_id bigint)", "user_id bigint, total int)"));
  await page.getByRole("button", { name: "Preview import", exact: true }).click();
  await expect(page.getByLabel("Resin preview (editable)")).toHaveValue(/~> billing\.users\.id/);
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.locator('[data-t="billing.orders"] [data-c="total"]')).toBeVisible();
  await expect(page.locator("#content .rz-r")).toHaveCount(1);
});

test("reports storage failure and keeps source export available", async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException("blocked", "SecurityError"); }; Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await open(page);
  await expect(page.locator("#save-error")).toContainText("Download the .erd file");
  const downloaded = page.waitForEvent("download");
  await page.locator("#download").click();
  await page.getByRole("menuitem", { name: /resin source/ }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.erd$/);
});

test("shares a reading view and makes an independent editable copy", async ({ page }) => {
  await page.goto(`/playground/${await encode({ ...state, reading: true })}`);
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Edit a copy", exact: true })).toBeVisible();
  await expect(page.locator("#source")).toHaveAttribute("inert", "");
  await page.getByRole("button", { name: "Edit a copy", exact: true }).click();
  await expect(page.locator("#source")).not.toHaveAttribute("inert", "");
  await expect(page.getByRole("button", { name: "Documents", exact: true })).toBeVisible();
});

test("keeps workspace controls within a 375px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page); await workspace(page, "Import");
  const inside = async (name: string) => {
    const box = (await page.getByRole("dialog", { name }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(812);
  };
  await inside("Schema workspace");
  // Every tab in one row
  expect(new Set(await page.getByRole("tab").evaluateAll(tabs => tabs.map(tab => tab.getBoundingClientRect().y))).size).toBe(1);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await documents(page).click();
  await inside("Documents");
  await press(page, "Shared schema", "Rename");
  const long = "mobile_document_with_a_long_name_and_no_spaces_in_it";
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(long);
  await page.keyboard.press("Enter");
  await expect(card(page, long).locator(".card-open")).toBeFocused();
  await press(page, long, "Delete");
  const undo = (await page.locator("#toast").getByRole("button", { name: "Undo" }).boundingBox())!;
  expect(undo.x + undo.width).toBeLessThanOrEqual(375);
});

test("saves and restores a relationship view without replacing source", async ({ page }) => {
  await open(page); await workspace(page, "Relations");
  await page.getByRole("checkbox", { name: /orders.user_id/ }).check();
  await page.getByRole("button", { name: "Add selected relations", exact: true }).click();
  await expect(page.getByText("orders.user_id → users.id")).toBeVisible();
  await page.getByRole("tab", { name: "Explore", exact: true }).click();
  await page.getByLabel("Table", { exact: true }).selectOption("orders");
  await page.getByLabel("Reference direction", { exact: true }).selectOption("outgoing");
  await page.getByRole("button", { name: "Show related", exact: true }).click();
  await expect(page.locator("#view-summary")).toContainText("outgoing");
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await page.getByLabel("View name", { exact: true }).fill("Orders and parents");
  await page.getByRole("button", { name: "Save current view", exact: true }).click();
  await page.getByRole("dialog", { name: "Schema workspace" }).getByRole("button", { name: "Show all", exact: true }).click();
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await page.getByRole("button", { name: "Load view", exact: true }).click();
  await expect(page.locator("#view-summary")).toContainText("outgoing");
  await expect(page.locator(".cm-content")).toContainText("~> users.id");
});

test("starts Explore from a task and keeps logical relations in their own tab", async ({ page }) => {
  await open(page); await workspace(page, "Explore");
  const sheet = page.getByRole("dialog", { name: "Schema workspace" });
  await expect(sheet.getByRole("tab")).toHaveText(["Import", "Explore", "Relations", "Compare", "History"]);
  await expect(sheet.getByText("Logical relation candidates")).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: /Focus on a table/ })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByRole("button", { name: /Filter services/ })).toBeDisabled();
  await page.getByLabel("Table", { exact: true }).selectOption("users");
  await expect(sheet.locator(".ws-result")).toHaveText("Result: users alone; no references in this direction (1 of 2 tables)");
  await sheet.getByRole("button", { name: /Connect two tables/ }).click();
  await expect(page.getByLabel("Table", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("From table", { exact: true })).toBeVisible();
  await expect(sheet.locator(".ws-result")).toContainText("no chain");
  await sheet.getByRole("tab", { name: "Relations", exact: true }).click();
  await expect(sheet.getByText("Logical relation candidates")).toBeVisible();
  await sheet.getByRole("checkbox", { name: /orders.user_id/ }).check();
  await sheet.getByRole("button", { name: "Add selected relations", exact: true }).click();
  await sheet.getByRole("tab", { name: "Explore", exact: true }).click();
  await expect(sheet.locator(".ws-result")).toHaveText("Result: users → orders (2 of 2 tables)");
});

test("fits the Explore task cards in a 375px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page); await workspace(page, "Explore");
  for (const card of await page.locator(".ws-task").all()) {
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  }
});

async function records(page: Page, keys: string[]): Promise<unknown[]> {
  return page.evaluate(keys => new Promise<unknown[]>((resolve, reject) => {
    const request = indexedDB.open("resin.documents", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction("records", "readonly");
      const requests = keys.map(key => transaction.objectStore("records").get(key));
      transaction.oncomplete = () => { db.close(); resolve(requests.map(request => request.result)); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  }), keys);
}
async function appendComment(page: Page, text: string): Promise<void> {
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(`\n%% ${text}`);
}

test("migrates recovery history and writes only changed records while typing", async ({ page }) => {
  const backup = JSON.stringify({ version: 1, active: "migrated", documents: [{ id: "migrated", title: "Migrated schema", state,
    updated: 1, revisions: [{ at: Date.now(), code: "table before { id bigint pk }", reason: "Before edit" }], views: [], imported: null }] });
  await page.addInitScript(raw => {
    localStorage.setItem("resin.documents.v1", raw);
    const writes: string[] = [];
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) { writes.push(String(key)); return put.call(this, value, key!); };
    Object.assign(window, { recordWrites: writes });
  }, backup);
  await page.goto("/playground/");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await expect(page.locator("#document-name")).toHaveText("Migrated schema");
  expect(await page.evaluate(() => localStorage.getItem("resin.documents.v1"))).toBe(backup);
  await page.evaluate(() => { (window as unknown as { recordWrites: string[] }).recordWrites.length = 0; });
  await appendComment(page, "current edit");
  await expect.poll(async () => ((await records(page, ["document:migrated"]))[0] as { state: SharedState }).state.code).toContain("current edit");
  const writes = await page.evaluate(() => (window as unknown as { recordWrites: string[] }).recordWrites);
  expect(writes).toContain("document:migrated");
  expect(writes).not.toContain("history:migrated");
  expect(writes).not.toContain("import:migrated");
  await expect(page.locator('#content .rz-t[data-t="orders"]')).toHaveCount(1);
  await expect(page.locator("#layout-status")).toBeHidden();
  await page.reload();
  await expect(page.locator(".cm-content")).toContainText("current edit");
  await documents(page).click();
  await page.getByRole("button", { name: "Earlier versions", exact: true }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).first().click();
  await expect(page.locator(".cm-content")).toContainText("table before");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  // Verify the recovered drawing too; persistence can finish before its layout worker starts.
  await expect(page.locator('#content .rz-t[data-t="before"]')).toHaveCount(1);
  await expect(page.locator("#layout-status")).toBeHidden();
  await page.reload();
  await expect(page.locator(".cm-content")).toContainText("table before");
});

test("rejects a stale tab without overwriting the committed document", async ({ page, context }) => {
  await open(page);
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  const other = await context.newPage();
  await other.goto("/playground/");
  await expect(other.locator(".cm-content")).toContainText("user_id");
  await expect(other.locator("#save-status")).toHaveText("Saved locally");
  await appendComment(page, "first tab");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await appendComment(other, "stale tab");
  await expect(other.locator("#save-error")).toContainText("Another tab changed");
  await expect(other.locator(".cm-content")).toContainText("stale tab");
  await other.reload();
  await expect(other.locator(".cm-content")).toContainText("first tab");
  await expect(other.locator(".cm-content")).not.toContainText("stale tab");
  await other.close();
});

test("rolls back an interrupted IndexedDB write and preserves the last saved revision", async ({ page }) => {
  await open(page);
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      if (String(key).startsWith("document:")) { this.transaction.abort(); throw new DOMException("full", "QuotaExceededError"); }
      return put.call(this, value, key!);
    };
  });
  await appendComment(page, "unsaved edit");
  await expect(page.locator("#save-error")).toContainText("Download the .erd file");
  await expect(page.locator(".cm-content")).toContainText("unsaved edit");
  await page.reload();
  await expect(page.locator(".cm-content")).toContainText("user_id bigint");
  await expect(page.locator(".cm-content")).not.toContainText("unsaved edit");
});

test("does not silently reopen a stale backup when migrated storage is blocked", async ({ page, context }) => {
  await open(page);
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException("blocked", "SecurityError"); }; });
  await page.reload();
  await expect(page.locator("#save-error")).toContainText("Saved documents are unavailable");
  const recovered = await context.newPage();
  await recovered.goto("/playground/");
  await expect(recovered.locator(".cm-content")).toContainText("user_id bigint");
  await expect(recovered.locator("#save-status")).toHaveText("Saved locally");
  await recovered.close();
});

test("opens the same select list without the system menu and drives it from the keyboard", async ({ page }) => {
  await open(page); await workspace(page, "Explore");
  const table = page.getByLabel("Table", { exact: true });
  const custom = await page.evaluate(() => CSS.supports("appearance", "base-select"));
  test.skip(custom, "This browser draws the list itself");
  await table.click();
  const list = page.getByRole("listbox");
  await expect(list.getByRole("option")).toHaveText(["users", "orders"]);
  await expect(list.getByRole("option", { selected: true })).toHaveText("users");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(list).toHaveCount(0);
  await expect(table).toHaveValue("orders");
  await expect(page.locator(".ws-result")).toContainText("Result: orders");
  await page.keyboard.press(" ");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Schema workspace" })).toBeVisible();
  await table.click();
  await page.getByRole("listbox").getByRole("option", { name: "users" }).click();
  await expect(table).toHaveValue("users");
});

test("lays the diagram out top to bottom from a link and from the view options", async ({ page }) => {
  const linked = { ...state, code: "table users {\n id bigint pk\n}\ntable orders {\n id bigint pk\n user_id bigint -> users\n}" };
  const place = async () => page.evaluate(() => [...document.querySelectorAll<SVGGElement>("#content .rz-t")].map(t => { const r = t.getBoundingClientRect(); return { x: r.x, y: r.y }; }));
  await page.goto(`/playground/${await encode({ ...linked, layout: "down" })}`);
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
  let [a, b] = await place();
  expect(Math.abs(a.y - b.y)).toBeGreaterThan(Math.abs(a.x - b.x));
  await page.locator("#view-open, [aria-controls='view-pop']").first().click();
  await expect(page.locator('[data-layout="down"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-layout="right"]').click();
  await expect(page.locator('[data-layout="right"]')).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => { [a, b] = await place(); return Math.abs(a.x - b.x) > Math.abs(a.y - b.y); }).toBe(true);
});
