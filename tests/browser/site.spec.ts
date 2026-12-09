import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
});

test("opens the landing and the docs without errors and keeps the docs theme choice", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("iframe")).toHaveCount(1);
  await page.goto("/docs/");
  await page.locator("#theme").click();
  const mode = await page.locator("#theme").getAttribute("data-mode");
  await page.reload();
  await expect(page.locator("#theme")).toHaveAttribute("data-mode", mode!);
  expect(errors).toEqual([]);
});
