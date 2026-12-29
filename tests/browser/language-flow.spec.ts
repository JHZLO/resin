import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { english } from "./english.ts";
import { pack } from "../../playground/share.ts";
import { COMMON } from "../../playground/words/common.ts";
import { FLOWCHART } from "../../playground/words/flow.ts";
import type { Words } from "../../src/language.ts";

const example = (path: string) => readFileSync(new URL(`../../examples/${path}.flow`, import.meta.url), "utf8");
const words: Words = { ...COMMON, ...FLOWCHART };
const shape = (page: Page, name: string) => page.locator(`.fl-node:not(.is-leaving)[data-name="${name}"]`);
const code = async (page: Page) => (await page.locator(".cm-line").allTextContents()).join("\n");
const title = (page: Page) => page.locator("#document-name");

test.beforeEach(async ({ context }) => {
  await context.route(/^https:/, (route) => route.abort());
});

for (const [locale, checkout, refund, step] of [["ko-KR", "결제", "환불", "단계"], ["ja-JP", "購入", "返金", "手順"]]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("says everything in the language of the browser", async ({ page }) => {
      await page.goto("/playground/flow/");
      await expect(page.locator("html")).toHaveAttribute("lang", locale.slice(0, 2));
      await expect(title(page)).toHaveText(checkout);
      await expect(page.locator('[data-tool="step"]')).toHaveText(step);
      await shape(page, "charge").click();
      await page.locator('[data-do="color"]').click();
      await page.locator('[data-color="teal"]').click();
      expect(await english(page, words, ".cm-editor")).toEqual([]);
      await page.locator('[data-do="service"]').click();
      expect(await english(page, words, ".cm-editor")).toEqual([]);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Delete");
      await page.locator("#fold").click();
      await page.keyboard.press("3");
      expect(await english(page, words, ".cm-editor")).toEqual([]);

      // A plan, with what is said about a change
      await page.locator("#workspace-open").click();
      await page.locator("#new-plan").click();
      await expect(title(page)).toHaveText(refund);
      await page.locator('[data-view="both"]').click();
      for (let i = 0; i < 6; i++) {
        await page.locator('[data-step="1"]').click();
        expect(await english(page, words, ".cm-editor")).toEqual([]);
      }

      // What is wrong in the source
      await page.locator("#workspace-open").click();
      await page.locator("#new-file").click();
      await page.locator(".cm-content").fill("start a\nstep b\na -> c");
      await expect(page.locator("#isle")).toHaveAttribute("data-state", "error");
      expect(await english(page, words, ".cm-editor")).toEqual([]);
      expect(await page.locator(".problem-what").first().textContent()).toMatch(/[^\x00-\x7f]/);
    });
  });
}

test("changes the language in the menu, and with it an example nobody has changed", async ({ page }) => {
  await page.goto("/playground/flow/");
  await page.locator("#workspace-open").click();
  await page.locator("#new-plan").click();
  // Another view of it is enough for the file to be kept
  await page.locator('[data-view="both"]').click();
  await page.locator("#workspace-open").click();
  await page.locator("#new-example").click();
  await shape(page, "place").dblclick();
  await page.keyboard.type("My own words");
  // The language is chosen while this is still being written
  await page.locator("#language").click();
  await page.getByRole("menuitemradio", { name: "한국어" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(title(page)).toHaveText("Checkout");
  await expect.poll(() => code(page)).toBe(example("checkout").replace("Place the order", "My own words"));

  // The other file is still the example, so it is the one in Korean by now
  await page.locator("#workspace-open").click();
  await page.locator("#files-menu [data-file]").filter({ hasText: "환불" }).locator(".card-open").click();
  await expect(title(page)).toHaveText("환불");
  await expect.poll(() => code(page)).toBe(example("ko/refund"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await expect(title(page)).toHaveText("환불");

  await page.locator("#language").click();
  await page.getByRole("menuitemradio", { name: "日本語" }).click();
  await expect(title(page)).toHaveText("返金");
  await expect.poll(() => code(page)).toBe(example("ja/refund"));
  await page.locator("#language").click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(title(page)).toHaveText("Refund");
  await expect.poll(() => code(page)).toBe(example("refund"));
});

test.describe("a link for reading", () => {
  test.use({ locale: "ja-JP" });

  test("opens in the language of the reader and leaves the flowchart as it was written", async ({ page }) => {
    const source = 'start a "Begin here"\nend b "Done"\na -> b';
    await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Untitled 2", source, direction: "right", reading: true })}`);
    await expect(page.locator("#edit-copy")).toHaveText("コピーを編集");
    await expect(shape(page, "a")).toHaveText("Begin here");
    await expect(title(page)).toHaveText("Untitled 2");
    await page.locator("#language").click();
    await page.getByRole("menuitemradio", { name: "한국어" }).click();
    await expect(page.locator("#edit-copy")).toHaveText("사본 편집");
    await expect(shape(page, "a")).toHaveText("Begin here");
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("resin.flow.file.")).length)).toBe(1);
  });
});
