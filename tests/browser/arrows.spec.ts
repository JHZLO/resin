import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

async function open(page: Page, source: string) {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
}

test("keeps the words beside a short arrow on the board", async ({ page }) => {
  await open(page, 'step check "Check"\nstep send "Send"\ncheck -> send "approved"\nlayout {\n  check 0,0\n  send 156,0\n}');
  await expect(page.locator(".fl-label")).toHaveText("approved");
  // Playwright misplaces SVG text in WebKit, so the page measures it
  const label = await page.locator(".fl-label").evaluate(el => el.getBoundingClientRect().toJSON());
  for (const part of await page.locator(".fl-shape, .fl-head").all()) {
    const box = (await part.boundingBox())!;
    expect(label.y + label.height <= box.y || label.y >= box.y + box.height).toBe(true);
  }
  expect(await page.locator(".fl-stroke").getAttribute("d")).toBeTruthy();
});

test("wraps only the drawing of a long label and leaves the words between the steps", async ({ page }) => {
  const text = "accepted for manual processing unless an earlier reply has already been sent to the customer";
  await open(page, `step check "Check"\nstep send "Send"\ncheck -> send "${text}"\n`);
  const label = page.locator(".fl-label");
  await expect(label.locator("tspan").first()).toBeVisible();
  expect((await label.locator("tspan").allTextContents()).join(" ")).toBe(text);
  const [check, send] = await page.locator(".fl-shape").evaluateAll(shapes => shapes.map(s => s.getBoundingClientRect().toJSON()));
  const box = await label.evaluate(el => el.getBoundingClientRect().toJSON());
  expect(box.x).toBeGreaterThan(check.right);
  expect(box.x + box.width).toBeLessThan(send.left);
  await expect(page.locator(".cm-line", { hasText: text })).toHaveCount(1);
});
