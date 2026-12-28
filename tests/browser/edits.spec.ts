import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
async function open(page: Page, source: string, view?: string) {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right", view })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
}
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));

test("explains why an arrow cannot be dragged onto an identical connection", async ({ page }) => {
  const source = "start cart\nstep pay\nend done\ncart -> pay\ncart -> done\nlayout {\n  cart 0,0\n  pay 0,192\n  done 264,0\n}\n";
  await open(page, source);
  const tip = await page.locator('.fl-line[data-key*="pay"] .fl-hit').evaluate((path: SVGPathElement) => {
    const { x, y } = path.getPointAtLength(path.getTotalLength() - 4).matrixTransform(path.getScreenCTM()!);
    return { x, y };
  });
  const done = (await page.locator('.fl-node[data-name="done"] .fl-shape').boundingBox())!;
  await page.mouse.move(tip.x, tip.y);
  await page.mouse.down();
  await page.mouse.move(done.x + done.width / 2, done.y + done.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator("#toast")).toContainText("That connection already exists");
  expect(await code(page)).toBe(source);
  await expect(page.locator(".fl-line.is-lifted")).toHaveCount(0);
});

test("locks both layout buttons until the layout has its closing brace", async ({ page }) => {
  const source = "start a\nstep b\na -> b\nlayout {\n  a 0,0\n  b 200,0";
  await open(page, source);
  const direction = page.locator("#direction");
  const tidy = page.locator("#tidy");
  await expect(tidy).toBeDisabled();
  await expect(direction).toBeDisabled();
  expect(await code(page)).toBe(source);
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText("\n}");
  await expect(direction).toBeEnabled();
  await expect(tidy).toBeEnabled();
  await direction.click();
  await expect.poll(() => code(page)).toBe("start a\nstep b\na -> b\n");
  await expect(direction).toHaveAttribute("data-direction", "down");
});

for (const path of ["/playground/", "/playground/flow/"]) {
  test(`describes the system theme used by the plain SVG on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(".fl-node, .rz-t").first()).toBeVisible();
    await page.locator("#download").click();
    const plain = page.locator('[data-export="plain"], [data-variant="plain"]');
    const description = await plain.locator(".menu-sub").innerText();
    const downloading = page.waitForEvent("download");
    await plain.click();
    const svg = readFileSync((await (await downloading).path())!, "utf8");
    expect(svg).toContain("prefers-color-scheme:dark");
    expect(description).toContain("system theme");
  });
}

test("edits the As is copy of two identical arrows in Both", async ({ page }) => {
  const source = 'start a\nend b\n- a -> b "Check"\n+ a -> b "Check"\n';
  await open(page, source, "both");
  const asIs = page.locator('.fl-line[data-key$="as-is"] .fl-label');
  const toBe = page.locator('.fl-line:not([data-key$="as-is"]) .fl-label');
  const first = await asIs.evaluate(el => el.getBoundingClientRect().toJSON());
  await page.mouse.dblclick(first.x + first.width / 2, first.y + first.height / 2);
  await page.locator(".fl-write textarea").fill("Review");
  await expect(asIs).toHaveText("Review");
  await expect(toBe).toHaveText("Check");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toBe(source.replace('"Check"', '"Review"'));
});
