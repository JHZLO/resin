import { expect, test, type Page } from "@playwright/test";
import { encode, type SharedState } from "../../playground/share.ts";
import { readFileSync } from "node:fs";
import { compile } from "../../src/index.ts";

let pageErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  // Fonts are not part of the application contract and should not make offline QA flaky.
  await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
});
test.afterEach(() => expect(pageErrors).toEqual([]));

const schema = `table users "People" {
  id int pk
  name varchar
}
table orders {
  id int pk
  user_id int -> users index
}
table lines {
  id int pk
  order_id int -> orders index
}
table unrelated {
  id int pk
}`;

const shared = (code = schema, overrides: Partial<SharedState> = {}): SharedState => ({
  code, columns: "all", audit: "collapse", edges: "angular", related: null, base: null, ...overrides,
});
async function open(page: Page, overrides: Partial<SharedState> = {}) {
  await page.goto(`/playground/${await encode(shared(schema, overrides))}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#content .rz-t")).toHaveCount(4);
}

test("applies a link whose document is unchanged but whose view changed", async ({ page }) => {
  await open(page);
  const hash = await encode(shared(schema, { columns: "none", related: { table: "users", steps: 1 } }));
  await page.evaluate((next) => { location.hash = next; }, hash);
  await expect(page.locator('[data-columns="none"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
});

test("moves a card by its header and draws its connectors to it, while its body pans", async ({ page }) => {
  await open(page);
  const card = page.locator('#content .rz-t[data-t="orders"]');
  const line = page.locator('#content .rz-r[data-b="orders"] > path').first();
  const [placed, routed] = [await card.getAttribute("transform"), await line.getAttribute("d")];
  const drag = async (from: { x: number; y: number }, by: number) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + by / 2, from.y + by, { steps: 4 });
    await page.mouse.move(from.x + by, from.y + by * 2, { steps: 4 });
    await page.mouse.up();
  };
  const head = (await card.locator(".rz-head").boundingBox())!;
  const pan = await page.locator("#content").evaluate((el) => el.style.transform);
  await drag({ x: head.x + 24, y: head.y + head.height / 2 }, 60);
  await expect(card).not.toHaveAttribute("transform", placed!);
  await expect(line).not.toHaveAttribute("d", routed!);
  expect(await page.locator("#content").evaluate((el) => el.style.transform)).toBe(pan);
  await expect(page.locator("#inspector")).toBeHidden();
  const moved = await card.getAttribute("transform");
  const row = (await card.locator(".rz-c").first().boundingBox())!;
  await drag({ x: row.x + 24, y: row.y + row.height / 2 }, 40);
  await expect(card).toHaveAttribute("transform", moved!);
  expect(await page.locator("#content").evaluate((el) => el.style.transform)).not.toBe(pan);
});

test("compares a new document against an empty base", async ({ page }) => {
  await open(page, { base: "" });
  await expect(page.locator("#compare-bar")).toBeVisible();
  await expect(page.locator("#compare-text")).toContainText("4 tables added");
  await page.locator("#compare-stop").click();
  await expect(page.locator("#compare-bar")).toBeHidden();
});

test("recovers from valid JSON with invalid saved document fields", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("resin.playground", '{"code":42,"columns":"invalid"}'));
  await page.goto("/playground/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#content .rz-t").first()).toBeVisible();
  await expect(page.locator(".cm-content")).toContainText("table");
});

async function edit(page: Page, text: string) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+A");
  if (text) await page.keyboard.insertText(text);
  else await page.keyboard.press("Backspace");
}

async function paste(page: Page, text: string) {
  await page.locator(".cm-content").focus();
  await page.locator(".cm-content").evaluate((editor, source) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", source);
    const event = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
    // Firefox strips data from synthetic clipboard events; keep this DOM-event test deterministic.
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
    editor.dispatchEvent(event);
  }, text);
}

for (const dialect of ["mysql", "postgres", "sqlite", "sqlserver", "oracle"]) {
  test(`pastes the ${dialect} DDL fixture and restores the raw SQL with Undo`, async ({ page }) => {
    const sql = readFileSync(new URL(`../../examples/sql/${dialect}.sql`, import.meta.url), "utf8");
    const expected = compile(readFileSync(new URL(`../../examples/sql/${dialect}.erd`, import.meta.url), "utf8")).model!;
    await page.goto(`/playground/${await encode(shared(""))}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#empty")).toBeVisible();
    await paste(page, sql);
    await expect(page.locator("#sql-text")).toContainText("Converted");
    await expect(page.locator("#content .rz-t")).toHaveCount(expected.tables.filter((t) => t.origin !== "audit").length);
    await expect(page.locator("#problem-count")).not.toHaveAttribute("data-state", "error");
    await page.locator("#sql-undo").click();
    await expect(page.locator(".cm-content")).toContainText("CREATE");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator("#empty")).toBeVisible();
  });
}

test("appends SQL without losing existing work and shows conversion notes", async ({ page }) => {
  await open(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await paste(page, "CREATE TABLE notes (id INT PRIMARY KEY, user_id INT REFERENCES users(id), label TEXT); CREATE INDEX ix_label ON notes (lower(label));");
  await expect(page.locator("#content .rz-t")).toHaveCount(5);
  await expect(page.locator("#sql-notes")).toContainText("1 note");
  await expect(page.locator(".cm-content")).toContainText("Not converted");
  await page.locator("#sql-undo").click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("#content .rz-t")).toHaveCount(4);
});

test("recovers from syntax errors and clears an empty diagram", async ({ page }) => {
  await open(page);
  await edit(page, "table broken { id");
  await expect(page.locator("#stale")).toBeVisible();
  await expect(page.locator("#content .rz-t")).toHaveCount(4);
  await edit(page, "table fixed { id int pk }");
  await expect(page.locator('#content .rz-t[data-t="fixed"]')).toBeVisible();
  await expect(page.locator("#stale")).toBeHidden();
  await edit(page, "");
  await expect(page.locator("#content .rz-t")).toHaveCount(0);
  await expect(page.locator("#empty")).toBeVisible();
});

test("folds services into cards, opens a service, and shows one service with its neighbors", async ({ page }) => {
  const services = `service accounts "Accounts service" {
  table users {
    id  int  pk
  }
}
service ordering "Order service" {
  table orders {
    id       int  pk
    user_id  int  ~> users  index
  }

  table lines {
    id        int  pk
    order_id  int  -> orders  index
  }
}
table shipments {
  id        int  pk
  order_id  int  -> orders  index
}`;
  await page.goto(`/playground/${await encode(shared(schema))}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#columns-services")).toBeHidden();
  await page.goto(`/playground/${await encode(shared(services, { columns: "services" }))}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#columns-services")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#content .rz-t")).toHaveCount(3);
  await expect(page.locator("#stats")).toHaveText("2 services, 4 tables");
  // A card's header is its service; a row is a table
  await page.locator('.rz-t[data-svc="ordering"] .rz-head').click();
  await expect(page.locator("#inspector-label")).toHaveText("Service");
  await expect(page.locator("#inspector-body .d-facts")).toContainText("Depends onaccounts");
  await expect(page.locator("#inspector-body .s-refs").first()).toContainText("orders.user_id~>users.id");
  await page.locator('.rz-t[data-svc="ordering"] .rz-c[data-c="lines"]').click();
  await expect(page.locator("#inspector-title")).toHaveText("ordering.lines");
  await page.locator("#inspector-body .d-meta .d-link").click();
  await expect(page.locator("#inspector-title")).toHaveText("ordering");
  // One service: its tables in full, the services it links to folded
  await page.locator("#inspector-related").click();
  await expect(page.locator("#related-pill")).toContainText("ordering and its neighbors");
  await expect(page.locator("#stats")).toHaveText("3 of 4 tables, 3 relations");
  await expect(page.locator('#content .rz-t[data-t="ordering.orders"]')).toBeVisible();
  await expect(page.locator('#content .rz-t[data-svc="accounts"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#inspector")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.locator("#related-pill")).toBeHidden();
  await expect(page.locator("#content .rz-t")).toHaveCount(3);
  // Explore's views replace one service's view
  await page.locator('.rz-t[data-svc="ordering"] .rz-head').click();
  await page.locator("#inspector-related").click();
  await expect(page.locator("#related-pill")).toBeVisible();
  await page.locator("#explore-open").click();
  await page.getByRole("button", { name: "Show all", exact: true }).last().click();
  await expect(page.locator("#related-pill")).toBeHidden();
  await expect(page.locator("#content .rz-t")).toHaveCount(3);
  // A column of a table folded around one service's view: the view opens up to show it
  await page.locator("#inspector-close").click();
  await page.locator('.rz-t[data-svc="ordering"] .rz-head').click();
  await page.locator("#inspector-related").click();
  await page.locator('.rz-t[data-svc="accounts"] .rz-c[data-c="users"]').click();
  await expect(page.locator("#inspector-title")).toHaveText("accounts.users");
  await page.locator('#inspector-body tr[data-c="id"]').click();
  await expect(page.locator("#related-pill")).toBeHidden();
  await expect(page.locator("#inspector-body .c-facts")).toBeVisible();
});

test("keeps a busy table's neighbors readable and opens them by name", async ({ page }) => {
  const children = Array.from({ length: 10 }, (_, i) => `order_fulfillment_history_region_${i}`);
  const code = [schema, ...children.map(name => `table ${name} {\n id int pk\n order_id int -> orders index\n}`)].join("\n");
  await page.goto(`/playground/${await encode(shared(code))}`, { waitUntil: "domcontentloaded" });
  await page.locator('.rz-t[data-t="orders"] .rz-head').click();
  const map = page.locator("#inspector-body .d-map");
  const names = map.locator(".m-entry");
  await expect(map.locator(".m-root")).toHaveText("orders");
  await expect(names.locator(".m-inspect > span:first-child")).toHaveText(["lines", ...children, "users"]);
  await expect(names.first().locator(".m-fields")).toHaveText("order_id");
  await expect(names.last().locator(".m-fields")).toHaveText("id");
  await expect(map.locator(".m-arcs .m-line:visible").first()).toBeVisible();
  await map.locator(".m-only").click();
  await expect(page.locator("#content .rz-t")).toHaveCount(13);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 850 });
    await expect(names).toHaveCount(12);
    expect(await names.evaluateAll(nodes => {
      const boxes = nodes.map(node => node.getBoundingClientRect());
      return nodes.every((node, i) => {
        const a = boxes[i];
        const fits = node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight;
        return fits && boxes.slice(i + 1).every(b => b.left >= a.right || b.right <= a.left || b.top >= a.bottom || b.bottom <= a.top);
      });
    })).toBe(true);
  }
  const root = map.locator(".m-root");
  const before = await root.boundingBox();
  await map.locator(".m-list").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect.poll(() => root.boundingBox()).toEqual(before);
  await expect(map.locator(".m-arcs g").last()).toBeVisible();
  await expect(map.locator(".m-entry.is-on")).toBeInViewport();
  await map.getByRole("button", { name: `Show ${children.at(-1)}` }).press("Enter");
  await expect(page.locator("#inspector-title")).toHaveText(children.at(-1)!);
  await expect(map.locator(".m-svg")).toBeVisible();
});

test("filters and pins a neighbor with multiple keys and both reference directions", async ({ page }) => {
  const code = [schema.replace("user_id int", "current_line_id int -> lines index\n  user_id int")
    .replace("order_id int", "draft_id int ~> orders\n  order_id int"),
    ...Array.from({ length: 6 }, (_, i) => `table events_${i} {\n id int pk\n owner_id int ~> orders\n}`)].join("\n");
  await page.goto(`/playground/${await encode(shared(code))}`, { waitUntil: "domcontentloaded" });
  await page.locator('.rz-t[data-t="orders"] .rz-head').click();
  const map = page.locator("#inspector-body .d-map");
  const search = map.getByRole("searchbox");
  await expect(map.locator(".m-entry")).toHaveCount(8);
  await expect(map.locator(".m-line.is-logical")).toHaveCount(6);
  await search.fill("DRAFT_ID");
  await expect(map.locator(".m-entry:visible")).toHaveCount(1);
  await expect(map.locator(".m-pair")).toHaveCount(3);
  await expect(map.locator(".m-detail")).toContainText("current_line_id");
  await expect(map.locator(".m-detail")).toContainText("draft_id");
  await expect(map.locator(".m-arcs .is-on .m-arrow")).toHaveAttribute("d", /M.*M/);
  await search.fill("absent_table");
  await expect(map.locator(".m-empty")).toBeVisible();
  await search.press("Escape");
  await expect(map.locator(".m-entry:visible")).toHaveCount(8);
  const row = map.locator(".m-inspect").filter({ hasText: "lines" });
  await row.click();
  await map.locator(".m-inspect").first().hover();
  await expect(row).toHaveAttribute("aria-pressed", "true");
  await expect(map.locator(".m-pair")).toHaveCount(3);
  await map.getByRole("button", { name: "Show lines" }).click();
  await expect(page.locator("#inspector-title")).toHaveText("lines");
});

test("follows key references and switches the related neighborhood", async ({ page }) => {
  await open(page);
  await page.locator('.rz-t[data-t="users"] .rz-head').click();
  await page.locator("#inspector-body .m-only").click();
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
  await page.locator('[data-steps="2"]').click();
  await expect(page.locator("#content .rz-t")).toHaveCount(3);
  await page.locator("#related-all").click();
  await expect(page.locator("#content .rz-t")).toHaveCount(4);
  await page.locator("#inspector-close").click();
  await page.locator('.rz-t[data-t="orders"] .rz-c[data-c="user_id"]').click();
  await expect(page.locator("#pop")).toBeVisible();
  await expect(page.locator("#content svg")).toHaveClass(/is-focus/);
  await expect(page.locator('#content .rz-t[data-t="unrelated"]')).not.toHaveClass(/is-on/);
  await expect(page.locator('#content .rz-t[data-t="users"]')).toHaveClass(/is-on/);
});

for (const table of ["users", "customer_accounts_with_a_very_long_service_qualified_table_name".repeat(3)]) {
  test(`keeps related controls separate and reachable with ${table === "users" ? "short" : "long"} names`, async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 850 });
    const code = schema.replaceAll("users", table);
    await page.goto(`/playground/${await encode(shared(code, { related: { table, steps: 1 }, reading: true }))}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#content .rz-t")).toHaveCount(2);

    for (const width of [1000, 1440, 375]) {
      await page.setViewportSize({ width, height: 850 });
      await expect.poll(() => page.evaluate(() => {
        const related = document.querySelector("#related-pill")!.getBoundingClientRect();
        const viewport = document.querySelector("#viewport")!.getBoundingClientRect();
        // The pill sits clear of the corners at the top
        const separate = [...document.querySelectorAll(".corner")].every(c => {
          const box = c.getBoundingClientRect();
          return related.top >= box.bottom + 4 || related.left >= box.right + 8 || related.right <= box.left - 8;
        });
        const contained = related.left >= viewport.left + 12 && related.right <= viewport.right - 12;
        const reachable = [...document.querySelectorAll("#related-pill button")].every(button => {
          const box = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        });
        return separate && contained && reachable;
      })).toBe(true);
      await page.locator('[data-steps="2"]').click();
      await expect(page.locator("#content .rz-t")).toHaveCount(3);
      await page.locator('[data-steps="1"]').click();
      await expect(page.locator("#content .rz-t")).toHaveCount(2);
    }

    await page.locator("#related-all").click();
    await expect(page.locator("#related-pill")).toBeHidden();
    await expect(page.locator("#content .rz-t")).toHaveCount(4);
  });
}

test("reveals a folded column selected from the table panel", async ({ page }) => {
  await open(page);
  await page.locator('.rz-t[data-t="users"] .rz-head').click();
  await page.locator("#view-open").click();
  await page.locator('[data-columns="none"]').click();
  await page.locator('#inspector-body tr[data-c="name"] .d-col-name').click();
  await expect(page.locator('[data-columns="all"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#inspector-body .c-facts")).toBeVisible();
});

test("retains a document after reload and ignores a damaged share link", async ({ page }) => {
  await open(page);
  await page.goto("/playground/#erd:broken", { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#content .rz-t")).toHaveCount(4);
  await expect(page.locator("#problem-count")).not.toHaveAttribute("data-state", "error");
});

test("downloads the current document even before the canvas catches up", async ({ page }) => {
  await open(page);
  await edit(page, "table exported { id int pk }");
  await page.locator("#download").click();
  const downloading = page.waitForEvent("download");
  await page.locator('[data-variant="plain"]').click();
  const download = await downloading;
  const text = readFileSync((await download.path())!, "utf8");
  expect(text).toContain('data-t="exported"');
  expect(text).not.toContain('data-t="users"');
});

test("renders a diagram and does not execute descriptions", async ({ page }) => {
  const code = 'table safe "<img src=x onerror=alert(1)>" { id int pk }';
  await page.goto(`/playground/${await encode(shared(code))}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#content .rz-t")).toHaveCount(1);
  await page.locator(".rz-head").click();
  await expect(page.locator("#inspector")).toContainText("<img src=x onerror=alert(1)>");
  await expect(page.locator("#content img, #inspector img")).toHaveCount(0);
});

test("keeps a narrow layout usable with the panel open", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await page.locator("#find").click();
  await page.locator("#palette-input").fill("users");
  await page.locator("#palette-input").press("Enter");
  await expect(page.locator("#inspector")).toBeVisible();
  const bounds = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth,
    overflowing: [...document.querySelectorAll("body *")].filter(el => el.getBoundingClientRect().right > innerWidth).map(el => ({ tag: el.tagName, id: el.id, right: el.getBoundingClientRect().right })).slice(0, 12) }));
  expect(bounds.width, JSON.stringify(bounds)).toBeLessThanOrEqual(bounds.viewport);
  for (const button of await page.locator(".corner-right button:visible, #inspector-close").all()) {
    const box = await button.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(bounds.viewport);
  }
  await page.locator("#inspector-close").click();
  await expect(page.locator("#find")).toBeVisible();
  // The view popover stays on the screen, its last row included
  await page.locator("#view-open").click();
  const grid = await page.locator('#view-pop [data-part="descriptions"]').boundingBox();
  expect(grid!.x + grid!.width).toBeLessThanOrEqual(bounds.viewport);
  expect(grid!.y).toBeGreaterThanOrEqual(0);
});

for (const size of [10, 100, 500]) {
  test(`fits and explores ${size} tables`, async ({ page }, info) => {
    test.skip(info.project.name !== "chromium", "The load profile is measured once; workflow compatibility runs on all engines");
    test.setTimeout(60_000);
    const code = Array.from({ length: size }, (_, i) => `table t${i} {\n id int pk\n${i ? ` previous_id int -> t${i - 1} index\n` : ""}}`).join("\n");
    const start = Date.now();
    await page.goto(`/playground/${await encode(shared(code, { columns: "none" }))}`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#content .rz-t")).toHaveCount(size, { timeout: 45_000 });
    await info.attach("render-time", { body: `${size} tables: ${Date.now() - start} ms`, contentType: "text/plain" });
    const boxes = await page.locator("#content svg").boundingBox();
    const viewport = await page.locator("#viewport").boundingBox();
    expect(boxes!.width).toBeLessThanOrEqual(viewport!.width + 1);
    expect(boxes!.height).toBeLessThanOrEqual(viewport!.height + 1);
    await page.locator("#find").click();
    await page.locator("#palette-input").fill(`t${size - 1}`);
    await page.locator("#palette-input").press("Shift+Enter");
    await expect(page.locator("#content .rz-t")).toHaveCount(2);
  });
}

test("keeps a table panel open on a second header click", async ({ page }) => {
  await open(page);
  const header = page.locator('.rz-t[data-t="users"] .rz-head');
  await header.click();
  await expect(page.locator("#inspector")).toBeVisible();
  await header.click();
  await expect(page.locator("#inspector")).toBeVisible();
});

test("cancels a large layout and switches documents without applying stale work", async ({ page }) => {
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: unknown[]) {
      if ((message as { cmd?: string })?.cmd === "layout") {
        document.documentElement.dataset.layoutStarted = "true";
        // Hold the first layout so it cannot finish before Cancel is pressed
        if (!document.documentElement.dataset.layoutHeld) { document.documentElement.dataset.layoutHeld = "true"; return; }
      }
      return Reflect.apply(post, this, [message, ...rest]);
    } as typeof post;
  });
  const code = Array.from({ length: 500 }, (_, i) => `table pending_${i} {\n id int pk\n${i ? ` previous_id int -> pending_${i - 1} index\n` : ""}${Array.from({ length: 10 }, (_, c) => ` value_${c} varchar`).join("\n")}\n}`).join("\n");
  await page.goto(`/playground/${await encode(shared(code))}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Layout cancelled");
  await expect(page.locator("#content .rz-t")).toHaveCount(0);
  await page.evaluate(() => { delete document.documentElement.dataset.layoutStarted; });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => page.locator("html").getAttribute("data-layout-started")).toBe("true");
  await page.getByRole("combobox", { name: "Example", exact: true }).selectOption({ label: "blank.erd" });
  await expect.poll(() => page.locator("#content .rz-t").count()).toBe(1);
  await expect(page.locator('#content .rz-t[data-t="things"]')).toBeVisible();
  await expect(page.locator("#content .rz-t")).toHaveCount(1);
  await expect(page.getByRole("status")).toBeHidden();
  await page.getByRole("button", { name: "Documents", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Documents" }).getByRole("button", { name: "New document" })).toBeVisible();
});

test("moves keyboard focus out of search and back when the panel closes", async ({ page }) => {
  await open(page);
  await page.locator("#find").click();
  await page.locator("#palette-input").fill("users");
  await page.locator("#palette-input").press("Enter");
  await expect(page.locator("#inspector-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#find")).toBeFocused();
});

test("shows the document as SQL in the side panel, follows the database and closes back to Export", async ({ page }) => {
  await open(page);
  await page.locator("#download").click();
  await page.getByRole("menuitem", { name: /SQL DDL/ }).click();
  const panel = page.getByRole("complementary", { name: "SQL" });
  await expect(panel.locator(".sql-code")).toContainText("ALTER TABLE orders ADD FOREIGN KEY (user_id) REFERENCES users (id);");
  await expect(page.locator("#inspector-related")).toBeHidden();
  // From the keyboard, the view is rebuilt with the focus still on the database switch
  await panel.getByRole("button", { name: "MySQL" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel.locator(".sql-code")).toContainText("-- Generated by resin for MySQL");
  await expect(page.locator("#inspector-title")).toHaveText(/\.mysql\.sql$/);
  await expect(panel.getByRole("button", { name: "MySQL" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#inspector")).toBeHidden();
  await expect(page.locator("#download")).toBeFocused();
});
