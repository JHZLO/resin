import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
const PAGES = [["ERD", "/playground/", ".pane-diagram"], ["flowchart", "/playground/flow/", ".pane-board"]] as const;
const edge = (page: Page) => page.getByRole("separator", { name: "Resize the editor" });
const width = (page: Page) => page.locator("#source").evaluate(el => el.getBoundingClientRect().width);
async function drag(page: Page, to: number): Promise<void> {
  const box = (await edge(page).boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(to, box.y + 80, { steps: 5 });
  await page.mouse.up();
}

for (const [name, path, board] of PAGES) {
  test(`resizes the editor by its edge on the ${name} page`, async ({ page }) => {
    await page.goto(path);
    const usual = await width(page);
    const { x } = (await edge(page).boundingBox())!;
    await drag(page, x + 6 + 200);
    expect(await width(page)).toBeCloseTo(usual + 200, 0);
    // The board begins where the editor ends
    const pane = (await page.locator("#source").boundingBox())!;
    expect((await page.locator(board).boundingBox())!.x).toBeCloseTo(pane.x + pane.width, 0);
    await edge(page).press("ArrowLeft");
    expect(await width(page)).toBeCloseTo(usual + 176, 0);

    // The width stays, on the other page too
    for (const [, other] of PAGES) {
      await page.goto(other);
      expect(await width(page)).toBeCloseTo(usual + 176, 0);
    }
    await page.goto(path);
    await edge(page).dblclick();
    expect(await width(page)).toBe(usual);
    await page.reload();
    expect(await width(page)).toBe(usual);
  });

  test(`leaves room for the board and its controls on the ${name} page`, async ({ page }) => {
    await page.goto(path);
    for (const [screen, to] of [[1440, 1430], [1440, 800], [1000, 990], [1000, 20], [720, 710]]) {
      await page.setViewportSize({ width: screen, height: 800 });
      await drag(page, to);
      const [left, ...docks] = await page.evaluate(selector => [document.querySelector(selector)!, ...document.querySelectorAll(".docks .dock")]
        .flatMap(el => { const r = el.getBoundingClientRect(); return el.matches(".dock") ? [r.left, r.right] : [r.left]; }), board);
      expect(await width(page)).toBeGreaterThanOrEqual(320);
      // 380 less the margin at the left of the editor
      expect(screen - left).toBeGreaterThanOrEqual(366);
      expect(Math.min(...docks)).toBeGreaterThanOrEqual(left);
      expect(Math.max(...docks)).toBeLessThanOrEqual(screen);
    }
    // A width kept from a larger screen does not hold on a phone
    await page.setViewportSize({ width: 375, height: 800 });
    await expect(edge(page)).toBeHidden();
    if (await page.locator("#editor-show").isVisible()) await page.locator("#editor-show").click();
    const pane = (await page.locator("#source").boundingBox())!;
    expect(pane.x + pane.width).toBeLessThanOrEqual(375);
  });
}

test("keeps the minimap and the controls clear of each other and of the editor", async ({ page }) => {
  await page.goto("/playground/");
  const minimap = page.locator("#minimap");
  await page.locator("#minimap-toggle").click();
  await expect(minimap).toBeVisible();
  await drag(page, 1000);
  // Covered by the minimap, the button would not take the click
  await page.locator("#minimap-toggle").click();
  await expect(minimap).toBeHidden();
  // The SQL sheet stands above both rows
  await page.locator("#dock-sql").click();
  const sheet = (await page.locator("#inspector").boundingBox())!;
  for (const dock of await page.locator(".docks .dock").all()) expect((await dock.boundingBox())!.y).toBeGreaterThanOrEqual(sheet.y + sheet.height);
  await page.locator("#inspector-close").click();

  await drag(page, 800);
  await page.locator('.rz-t[data-t="accounts.users"] .rz-head').click();
  await expect(page.locator("#inspector")).toBeVisible();
  const pane = (await page.locator("#source").boundingBox())!;
  for (const dock of await page.locator(".docks .dock").all()) expect((await dock.boundingBox())!.x).toBeGreaterThanOrEqual(pane.x + pane.width);
});

test("resizes the side panel by its edge", async ({ page }) => {
  await page.goto("/playground/");
  await page.locator('.rz-t[data-t="accounts.users"] .rz-head').click();
  const panel = page.locator("#inspector");
  await expect(panel).toBeVisible();
  const usual = (await panel.boundingBox())!;
  await page.mouse.move(usual.x + 3, usual.y + 200);
  await page.mouse.down();
  await page.mouse.move(usual.x + 103, usual.y + 200, { steps: 5 });
  await page.mouse.up();
  expect((await panel.boundingBox())!.width).toBeCloseTo(usual.width - 100, 0);
  await page.getByRole("separator", { name: "Resize the panel" }).dblclick();
  expect((await panel.boundingBox())!.width).toBeCloseTo(usual.width, 0);
});

for (const [name, path] of PAGES) {
  test(`hands the focus on when the editor closes from its edge on the ${name} page`, async ({ page }) => {
    await page.goto(path);
    await edge(page).focus();
    await page.keyboard.press("ControlOrMeta+\\");
    await expect(page.locator("#editor-show")).toBeFocused();
  });
}
