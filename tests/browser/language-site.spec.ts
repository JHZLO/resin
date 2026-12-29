import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
});

const stored = (page: Page) => page.evaluate(() => localStorage.getItem("resin.language"));

test.describe("a visitor whose browser prefers Korean", () => {
  test.use({ locale: "ko-KR" });

  test("gets the same page in Korean, until another language is chosen", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/ko\/$/);
    await page.goto("/docs/tables/?from=a-link#comments");
    await expect(page).toHaveURL(/\/ko\/docs\/tables\/\?from=a-link#comments$/);
    await expect(page.locator("h1")).toHaveText("테이블");
    expect(await stored(page)).toBeNull();

    await page.getByRole("button", { name: "언어" }).click();
    await expect(page.getByRole("menuitemradio", { name: "한국어" })).toBeChecked();
    await page.getByRole("menuitemradio", { name: "English" }).click();
    await expect(page).toHaveURL(/\/docs\/tables\/#comments$/);
    await expect(page.locator("h1")).toHaveText("Tables");
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("ERDs and flowcharts, written as text");
    await expect(page).toHaveURL(/:\d+\/$/);
  });

  test("still opens an old link to a document in the playground", async ({ page }) => {
    await page.goto("/#erd:none");
    await expect(page).toHaveURL(/:\d+\/playground\//);
  });
});

test("leaves an English visitor of a Japanese page there, with nothing stored", async ({ page }) => {
  await page.goto("/ja/docs/keys/");
  await expect(page.locator("h1")).toHaveText("キー");
  await expect(page).toHaveURL(/\/ja\/docs\/keys\/$/);
  expect(await stored(page)).toBeNull();
});

test("walks through the menu with the keyboard and closes it on Escape or a press outside", async ({ page }) => {
  for (const address of ["/ko/", "/ko/docs/"]) {
    await page.goto(address);
    const button = page.locator("#language");
    const menu = page.getByRole("menu", { name: "언어" });
    await button.press("Enter");
    await expect(page.getByRole("menuitemradio", { name: "한국어" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitemradio", { name: "日本語" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await expect(menu).toBeVisible();
    await page.locator("h1").click();
    await expect(menu).toBeHidden();
  }
  await page.locator("#language").press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/ja\/docs\/$/);
  expect(await stored(page)).toBe("ja");
});

for (const { language, title, group, heading, asked, found } of [
  { language: "ko", title: "플로우차트", group: "언어", heading: "외부 테이블", asked: "외부테이블", found: "/ko/docs/external-tables/" },
  { language: "ja", title: "フローチャート", group: "言語", heading: "外部テーブル", asked: "部テーブ", found: "/ja/docs/external-tables/" },
]) {
  test.describe(language, () => {
    test("has the ids and the figures of the English docs under translated headings", async ({ page }) => {
      const parts = () =>
        page.evaluate(() => ({
          ids: [...document.querySelectorAll(".article :is(h2, h3)")].map((el) => el.id),
          figures: [...document.querySelectorAll<HTMLImageElement>(".article .fig")].map((el) => new URL(el.src).pathname),
          headings: [...document.querySelectorAll(".article :is(h2, h3)")].map((el) => el.textContent),
        }));
      await page.goto("/docs/flowcharts/");
      const english = await parts();
      await page.goto(`/${language}/docs/flowcharts/`);
      const own = await parts();
      expect(own.ids).toEqual(english.ids);
      expect(own.figures).toEqual(english.figures);
      expect(own.headings).not.toEqual(english.headings);

      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(title);
      await expect(page.locator(".crumbs")).toHaveText(group + title);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://jhzlo.github.io/resin/${language}/docs/flowcharts/`);
      await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute("href", "https://jhzlo.github.io/resin/docs/flowcharts/");
      await expect(page.locator('.page-meta a')).toHaveAttribute("href", new RegExp(`/docs/guide/${language}/flowcharts\\.md$`));
      await expect.poll(() => page.locator(".example .fig.on-light").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    });

    test("finds a page by a part of a word, whatever the spaces", async ({ page }) => {
      await page.goto(`/${language}/docs/`);
      await page.locator(".search input").fill(asked);
      await expect(page.locator(".search-results a").first()).toHaveText(heading);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`${found}$`));
    });
  });
}

for (const { language, schema, demo, end, typed } of [
  { language: "ko", schema: 'table orders "고객 주문"', demo: "플로우차트", end: "현재, 변경 후, 변경점", typed: '+ step    retry   "계좌 이체 안내"' },
  { language: "ja", schema: 'table orders "お客さまの注文"', demo: "フローチャート", end: "現状、変更後、変更点", typed: '+ step    retry   "銀行振込を案内"' },
]) {
  test(`runs the demos of the landing page in its language: ${language}`, async ({ page }) => {
    await page.goto(`/${language}/`);
    const stage = page.frameLocator("#pg");
    await expect(stage.locator(".cm-content")).toContainText(schema);
    await page.getByRole("tab", { name: demo }).click();
    await expect(page.locator("#chip-t")).toHaveText(end, { timeout: 20_000 });
    await expect(stage.locator(".cm-content")).toContainText(typed);
    await expect(stage.locator("html")).toHaveAttribute("lang", language);
    await expect(stage.locator("#language")).toBeHidden();
    expect(await stored(page)).toBeNull();
  });
}
