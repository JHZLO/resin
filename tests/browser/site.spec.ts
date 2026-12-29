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

test("has a sitemap of the pages, and gives a page its own address except in the playground", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const pages = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, address]) => address);
  for (const path of ["", "docs/sql/", "ko/", "ja/docs/", "playground/", "playground/flow/"]) expect(pages).toContain(`https://jhzlo.github.io/resin/${path}`);
  for (const address of pages) {
    const page = await (await request.get(address.replace("https://jhzlo.github.io/resin", ""))).text();
    // Safari shares the canonical address: in the playground it would lose the document after the #
    if (address.includes("/resin/playground/")) expect(page, address).not.toContain('rel="canonical"');
    else expect(page, address).toContain(`<link rel="canonical" href="${address}">`);
  }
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

test("demonstrates a flowchart on the landing and leaves the visitor's own alone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("tab", { name: "Flowchart" }).click();
  const stage = page.frameLocator("#pg");
  await expect(stage.locator(".cm-content")).toContainText('+ step    retry   "Offer a bank transfer"', { timeout: 20_000 });
  await expect(page.locator("#chip-t")).toHaveText("As is, to be, changes");

  await page.getByRole("button", { name: "Try it yourself" }).click();
  await expect(stage.locator(".cm-content")).toContainText("Offer a bank transfer");
  await stage.getByRole("link", { name: "ERD" }).dispatchEvent("click");
  await expect(stage.locator(".rz-t").first()).toBeVisible();
  await stage.getByRole("link", { name: "Flowchart" }).dispatchEvent("click");
  await expect(stage.locator(".fl-node").first()).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test("keeps a demo on the landing when the page of the one before arrives late", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let release = () => {};
  const late = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/playground/flow/", async (route) => {
    await late;
    await route.continue();
  });
  await page.goto("/");
  const asked = page.waitForRequest("**/playground/flow/");
  await page.getByRole("tab", { name: "Flowchart" }).click();
  await asked;
  await page.getByRole("tab", { name: "Import DDL" }).click();
  release();
  await expect(page.locator("#chip-t")).toHaveText("A diagram from your DDL", { timeout: 20_000 });
  await expect(page.frameLocator("#pg").getByText("invoices").first()).toBeVisible();
});
