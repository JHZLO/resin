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

test("copies the prompt for an AI chat, the one that llms.txt holds", async ({ page, request }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text; } } }));
  const copied = () => page.evaluate(() => (window as unknown as { copied: string }).copied);
  const prompt = await (await request.get("/llms.txt")).text();
  expect(prompt).toContain("table orders");
  expect(prompt).toContain("choice  recent");

  await page.goto("/");
  await page.getByRole("button", { name: "Copy a prompt for your AI" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await copied()).toBe(prompt);

  await page.goto("/docs/agent-skills/");
  await page.locator(".prompt").getByRole("button", { name: "Copy" }).click();
  expect(await copied()).toBe(prompt);
});

test("shows the prompt when the clipboard is blocked", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Copy a prompt for your AI" }).click();
  await expect(page).toHaveURL(/\/llms\.txt$/);
});
