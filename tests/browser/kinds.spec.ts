import { expect, test, type Page } from "@playwright/test";

const board = { columns: "all", audit: "collapse", edges: "angular", related: null };
const now = Date.now();

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
/** Two documents and two flowcharts, the first of each open */
async function seed(page: Page) {
  await page.addInitScript(({ board, now }) => {
    if (localStorage.length) return;
    const documents = [["Orders", "table orders {\n id bigint pk\n}\ntable users {\n id bigint pk\n}"], ["Accounts", "table accounts {\n id bigint pk\n}"]].map(([title, code], i) => ({
      id: title, title, updated: now - i * 60_000, state: { ...board, code }, views: [], imported: null, revisions: [],
    }));
    localStorage.setItem("resin.documents.v1", JSON.stringify({ version: 1, active: "Orders", documents }));
    [["Checkout", "step pay \"Pay\"\nend done \"Receipt\"\n\npay -> done\n"], ["Returns", "step ask \"Ask\"\n"]].forEach(([title, source], i) =>
      localStorage.setItem(`resin.flow.file.${title}`, JSON.stringify({ id: title, title, source, direction: "right", at: now - i * 60_000 })));
    localStorage.setItem("resin.flow.active", "Checkout");
  }, { board, now });
}
const kind = (page: Page, name: string) => page.getByRole("navigation", { name: "Kind of diagram" }).getByRole("link", { name });
const own = (page: Page) => page.locator("#files-menu");
const other = (page: Page) => page.locator("#other-files");
const names = (files: ReturnType<typeof own>) => files.locator("span.card-name");
const title = (page: Page) => page.locator("#document-name");
/** Where the pill lies: over which kind, and at rest */
const pill = (page: Page) => page.evaluate(() => {
  const { style } = document.querySelector<HTMLElement>(".hub")!;
  const [left, right] = ["--l", "--r"].map(name => Math.round(parseFloat(style.getPropertyValue(name))));
  return [...document.querySelectorAll<HTMLElement>(".kinds > a")].find(a => Math.abs(a.offsetLeft - left) < 2 && Math.abs(a.offsetLeft + a.offsetWidth - right) < 2)?.getAttribute("aria-label") ?? "on its way";
});

test("has the same header on both pages", async ({ page }) => {
  await seed(page);
  for (const width of [1280, 900, 375]) {
    await page.setViewportSize({ width, height: 720 });
    const headers = [];
    for (const path of ["/playground/", "/playground/flow/"]) {
      await page.goto(path);
      await expect(title(page)).not.toHaveText("Untitled");
      await expect(page.locator("#save-status")).toHaveText("Saved locally");
      headers.push(await page.evaluate(() => {
        document.querySelector("#document-name")!.textContent = "Orders";
        document.querySelector<HTMLElement>("#editor-show")!.hidden = false;
        // A phone names only the kind that is open, so what follows it lies elsewhere on the two pages
        const phone = innerWidth <= 700;
        return [...document.querySelectorAll<HTMLElement>(".bar .corner, .bar .btn, .hub")].filter(el => el.offsetWidth).map(el => {
          const { x, y, width, height } = el.getBoundingClientRect();
          const { backgroundColor, boxShadow, borderRadius, fontSize, fontWeight } = getComputedStyle(el);
          return [el.id || el.className, ...(phone ? [y, height] : [x, y, width, height]).map(Math.round), backgroundColor, boxShadow, borderRadius, fontSize, fontWeight];
        });
      }));
    }
    expect(headers[1]).toEqual(headers[0]);
  }
});

test("opens the files of a kind on its tab, and looks through the other kind from the same page", async ({ page }) => {
  await seed(page);
  await page.goto("/playground/");
  await expect(title(page)).toHaveText("Orders");
  await kind(page, "ERD").click();
  await expect(names(own(page))).toHaveText(["New document", "Orders", "Accounts"]);
  await kind(page, "Flowchart").click();
  await expect(own(page)).toBeHidden();
  await expect(names(other(page))).toHaveText(["New flowchart", "Checkout", "Returns"]);
  await expect(other(page).locator(".card-sub")).toHaveText([/, 2 shapes$/, /, 1 shape$/]);
  await expect(other(page).locator(".examples .sketch")).toHaveCount(2);
  await expect.poll(() => pill(page)).toBe("Flowchart");
  await page.keyboard.press("Escape");
  await expect(other(page)).toBeHidden();
  await expect(kind(page, "ERD")).toBeFocused();
  await expect.poll(() => pill(page)).toBe("ERD");
  await expect(title(page)).toHaveText("Orders");

  await page.locator("#workspace-open").click();
  await kind(page, "Flowchart").click();
  await other(page).getByRole("link", { name: "Returns" }).click();
  await expect(page).toHaveURL(/\/playground\/flow\/$/);
  await expect(title(page)).toHaveText("Returns");
  await expect(page.locator(".fl-node")).toHaveCount(1);
  await expect.poll(() => pill(page)).toBe("Flowchart");
  await expect(own(page)).toBeHidden();
});

test("opens a document from the page for flowcharts, and starts there from an example", async ({ page }) => {
  await seed(page);
  // The page for ERDs moves its documents to IndexedDB
  await page.goto("/playground/");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.goto("/playground/flow/");
  await expect(title(page)).toHaveText("Checkout");
  await kind(page, "Flowchart").click();
  await kind(page, "ERD").click();
  await expect(names(other(page))).toHaveText(["New document", "Orders", "Accounts"]);
  await expect(other(page).locator(".card-sub")).toHaveText([/, 2 tables$/, /, 1 table$/]);
  await other(page).getByRole("link", { name: "Accounts" }).click();
  await expect(title(page)).toHaveText("Accounts");
  await expect(page.locator("#content .rz-t")).toHaveCount(1);
  await expect(page).not.toHaveURL(/#open/);

  await kind(page, "ERD").click();
  await kind(page, "Flowchart").click();
  await other(page).getByRole("link", { name: /^Refund/ }).click();
  await expect(title(page)).toHaveText("Refund");
  await expect(page).toHaveURL(/\/playground\/flow\/$/);
  await kind(page, "Flowchart").click();
  await kind(page, "ERD").click();
  await other(page).getByRole("link", { name: "New document" }).click();
  await expect(title(page)).toHaveText("Untitled");
  await expect(page.locator("#empty")).toBeVisible();
});

test("shows no documents of the other page before there are any", async ({ page }) => {
  await page.goto("/playground/flow/");
  await expect(page.locator(".fl-node")).toHaveCount(8);
  await kind(page, "Flowchart").click();
  await kind(page, "ERD").click();
  await expect(other(page).locator(".examples .sketch")).toHaveCount(2);
  await expect(names(other(page))).toHaveText(["New document"]);
});

test("goes to the kind the pill is dragged to, and nowhere when it is let go where it was", async ({ page }) => {
  await seed(page);
  await page.goto("/playground/");
  await expect(title(page)).toHaveText("Orders");
  const [from, to] = [(await kind(page, "ERD").boundingBox())!, (await kind(page, "Flowchart").boundingBox())!];
  const y = from.y + from.height / 2;
  const drag = async (x: number) => {
    await page.mouse.move(from.x + from.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 });
    await page.mouse.up();
  };
  await drag(from.x - 40);
  await expect.poll(() => pill(page)).toBe("ERD");
  await expect(own(page)).toBeHidden();
  // Let go below the switch: from there on the pointer only passes over it
  await page.mouse.move(from.x + from.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, y + 200);
  await page.mouse.up();
  await page.mouse.move(from.x, y);
  await page.mouse.move(to.x + to.width / 2, y, { steps: 8 });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await pill(page)).toBe("ERD");
  await drag(to.x + to.width / 2);
  await expect(page).toHaveURL(/\/playground\/flow\/$/);
  await expect(title(page)).toHaveText("Checkout");
  await expect.poll(() => pill(page)).toBe("Flowchart");
});

test("comes to rest on the other page when it moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await seed(page);
  await page.goto("/playground/");
  await expect(title(page)).toHaveText("Orders");
  await kind(page, "Flowchart").click();
  await expect(page).toHaveURL(/\/playground\/flow\/$/);
  await expect.poll(() => pill(page)).toBe("Flowchart");
  await kind(page, "Flowchart").click();
  await expect(names(own(page))).toHaveText(["New flowchart", "Checkout", "Returns"]);
  await kind(page, "ERD").click();
  await other(page).getByRole("link", { name: "Accounts" }).click();
  await expect(title(page)).toHaveText("Accounts");
  await expect.poll(() => pill(page)).toBe("ERD");
  await expect.poll(async () => Math.round((await page.locator(".hub-box").boundingBox())!.height)).toBe(38);
});

test("goes back to the document that was open, and starts nothing for an address it does not know", async ({ page }) => {
  await seed(page);
  await page.goto("/playground/");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await kind(page, "Flowchart").click();
  await expect(title(page)).toHaveText("Checkout");
  await kind(page, "Flowchart").click();
  await kind(page, "ERD").click();
  await other(page).getByRole("link", { name: "Accounts" }).click();
  await expect(title(page)).toHaveText("Accounts");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.goBack();
  await expect(title(page)).toHaveText("Checkout");
  await page.goBack();
  await expect(title(page)).toHaveText("Orders");
  await kind(page, "ERD").click();
  await expect(names(own(page))).toHaveText(["New document", "Orders", "Accounts"]);

  await page.goto("about:blank");
  await page.goto("/playground/#start:new-erd");
  await expect(title(page)).toHaveText("Orders");
  await expect(page.locator("#content .rz-t")).toHaveCount(2);
});

test("opens and goes with the keyboard", async ({ page }) => {
  await seed(page);
  await page.goto("/playground/flow/");
  await expect(title(page)).toHaveText("Checkout");
  await kind(page, "Flowchart").focus();
  await page.keyboard.press("Enter");
  await expect(own(page).getByRole("button", { name: "Checkout", exact: true })).toBeFocused();
  await kind(page, "ERD").focus();
  await page.keyboard.press("Enter");
  await expect(names(other(page))).toHaveText(["New document", "Orders", "Accounts"]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(other(page).locator(".cards").getByRole("link", { name: "Orders" })).toBeFocused();
  // Past the files the box closes
  await page.locator("#workspace-open").focus();
  await expect(other(page)).toBeHidden();
  await expect.poll(() => pill(page)).toBe("Flowchart");
  await kind(page, "ERD").focus();
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("Orders");
});
