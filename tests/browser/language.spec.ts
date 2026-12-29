import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { english } from "./english.ts";
import { encode, readState } from "../../playground/share.ts";
import { COMMON } from "../../playground/words/common.ts";
import { ERD } from "../../playground/words/erd.ts";
import type { Words } from "../../src/language.ts";
import { VIEWER } from "../../viewer/words.ts";

const example = (path: string) => readFileSync(new URL(`../../examples/${path}.erd`, import.meta.url), "utf8");
const words: Words = { ...COMMON, ...ERD, ...VIEWER };
const title = (page: Page) => page.locator("#document-name");
const language = (page: Page) => page.locator("html");
const card = (page: Page, name: string) => page.locator(`#content [data-t="${name}"]`).first();
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map((line) => line.textContent).join("\n"));
const link = async (source: string, more: object = {}) => `/playground/${await encode({ ...readState({ code: source })!, ...more })}`;
async function choose(page: Page, name: string) {
  await page.locator("#language").click();
  await page.getByRole("menuitemradio", { name }).click();
}
async function openTable(page: Page, name: string) {
  await page.locator("#find").click();
  await page.locator("#palette-input").fill(name);
  await page.keyboard.press("Enter");
  await expect(page.locator("#inspector-body h2")).toContainText(name);
}

test.beforeEach(async ({ context }) => {
  await context.route(/^https:/, (route) => route.abort());
});

for (const [locale, untitled, view, preview] of [["ko-KR", "제목 없음", "보기", "가져오기 미리 보기"], ["ja-JP", "無題", "表示", "取り込みのプレビュー"]]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("says everything in the language of the browser", async ({ page }) => {
      const own = locale.slice(0, 2);
      await page.goto("/playground/");
      await expect(language(page)).toHaveAttribute("lang", own);
      await expect(title(page)).toHaveText(untitled);
      await expect(page.locator("#view-open")).toHaveText(view);
      await expect.poll(() => code(page)).toBe(example(`${own}/order`));
      await expect(card(page, "orders")).toBeVisible();
      expect(await english(page, words, ".cm-content, #content")).toEqual([]);

      await openTable(page, "orders");
      for (const tab of await page.locator('#inspector-body [role="tab"]').all()) {
        await tab.click();
        expect(await english(page, words, ".cm-content, #content")).toEqual([]);
      }
      await page.locator('#inspector-body [role="tab"]').first().click();
      await page.locator('#inspector-body tr[data-c="status"]').click();
      expect(await english(page, words, ".cm-content, #content")).toEqual([]);
      await page.locator("#inspector-close").click();

      await page.locator("#explore-open").click();
      for (const tab of await page.locator('#workspace [role="tab"]').all()) {
        await tab.click();
        expect(await english(page, words, ".cm-content, #content")).toEqual([]);
      }
      // What an import could not take, which comes in English from the compiler
      await page.locator("#workspace-tab-import").click();
      await page.locator("#workspace textarea").first().fill("CREATE TABLE a (id INT PRIMARY KEY); CREATE INDEX b ON a (lower(id));");
      await page.getByRole("button", { name: preview, exact: true }).click();
      await expect(page.locator("#workspace")).toContainText(/SQL 1:\d+ - .*[^\x00-\x7f]/);
      expect(await english(page, words, ".cm-content, #content")).toEqual([]);
      await page.keyboard.press("Escape");

      // What is wrong in the source
      await page.locator(".cm-content").fill("table a {\n  id bigint pk\n  b_id bigint -> b\n}\n");
      await expect(page.locator("#problem-count")).toHaveAttribute("data-state", "error");
      expect(await english(page, words, ".cm-content, #content")).toEqual([]);
      expect(await page.locator(".problem-text").first().textContent()).toMatch(/[^\x00-\x7f]/);
    });
  });
}

test("changes the language in the menu and remembers it, with the mouse and with the keyboard", async ({ page }) => {
  await page.goto("/playground/");
  await expect(language(page)).toHaveAttribute("lang", "en");
  const button = page.locator("#language");
  const menu = page.locator("#language-menu");
  await expect(menu.getByRole("menuitemradio", { includeHidden: true })).toHaveText(["English", "한국어", "日本語"]);
  await button.click();
  await expect(menu.getByRole("menuitemradio", { checked: true })).toHaveText("English");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(button).toBeFocused();
  await choose(page, "한국어");
  await expect(language(page)).toHaveAttribute("lang", "ko");
  await expect(button).toHaveAttribute("aria-label", "언어");

  await button.press("Enter");
  await expect(menu.getByRole("menuitemradio", { checked: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();
  await button.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(language(page)).toHaveAttribute("lang", "ja");

  // The other page and the next visit are in it too
  await page.goto("/playground/flow/");
  await expect(language(page)).toHaveAttribute("lang", "ja");
  await page.goto("/playground/");
  await expect(button).toHaveAttribute("aria-label", "言語");
});

test("takes along an edit made just before, and translates only an example nobody has changed", async ({ page }) => {
  await page.goto("/playground/#start:new-shop");
  await expect(title(page)).toHaveText("Shop");
  await expect(card(page, "shipments")).toBeVisible();
  await page.locator("#workspace-open").click();
  await page.locator("#new-orders").click();
  await expect(title(page)).toHaveText("Orders");
  const edited = example("order").replace("Customer orders", "My own words");
  await page.locator(".cm-content").fill(edited);
  await choose(page, "한국어");
  await expect(language(page)).toHaveAttribute("lang", "ko");
  await expect(title(page)).toHaveText("Orders");
  await expect.poll(() => code(page)).toBe(edited);

  await page.locator("#workspace-open").click();
  await page.locator("#files-menu .card").filter({ hasText: "쇼핑몰" }).locator(".card-open").click();
  await expect(title(page)).toHaveText("쇼핑몰");
  await expect(card(page, "shipments")).toContainText("배송");
  await choose(page, "日本語");
  await expect(title(page)).toHaveText("ショップ");
  await expect(card(page, "shipments")).toContainText("配送");
});

test.describe("a link", () => {
  test.use({ locale: "ja-JP" });
  const source = 'table a "First words" {\n  id  int  pk\n}\n';

  test("opens in the language of the reader, and the diagram stays as it was written", async ({ page }) => {
    await page.goto(await link(source, { reading: true }));
    await expect(page.locator("#edit-copy")).toHaveText("コピーを編集");
    await expect(card(page, "a")).toContainText("First words");
    await choose(page, "한국어");
    await expect(page.locator("#edit-copy")).toHaveText("사본 편집");
    await expect(card(page, "a")).toContainText("First words");
  });

  test("to a comparison is still one after the language has changed", async ({ page }) => {
    await page.goto(await link(source.replace("}", "  b  int\n}"), { base: source }));
    await expect(card(page, "a")).toContainText("変更");
    await choose(page, "한국어");
    await expect(card(page, "a")).toContainText("변경");
  });
});

test("stays in the language of the browser where nothing can be kept", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } }));
  await page.goto("/playground/");
  await expect(card(page, "orders")).toBeVisible();
  await expect(page.locator("#theme")).toBeVisible();
  await expect(page.locator("#language")).toBeHidden();
});
