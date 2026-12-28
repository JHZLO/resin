import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

async function open(page: Page, source: string) {
  await page.route(/^https:/, route => route.abort());
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
}

test("keeps overlapping services' headings apart as an area shrinks", async ({ page }) => {
  const name = "WWW".repeat(8);
  await open(page, `service shop "Handles orders and refunds" {\n}\nservice ${name} {\n}\nlayout {\n  service shop 0,0 480,192\n  service ${name} 0,0 144,96\n}`);
  const areas = page.locator(".fl-service");
  await expect(areas).toHaveCount(2);
  const shop = areas.first();
  const top = areas.last();
  const fits = () => areas.evaluateAll(groups => {
    const [large, small] = groups.map(g => g.querySelector("rect")!.getBoundingClientRect());
    const [a, b] = groups.map(g => g.querySelector("text")!.getBoundingClientRect());
    return b.left >= small.left && b.right <= small.right && a.left > small.right && a.right <= large.right;
  });
  await expect.poll(fits).toBe(true);
  await expect(top.locator("text")).toHaveText(/…$/);
  await expect(top.locator("title")).toHaveText(name);
  const box = (await shop.locator("rect").boundingBox())!;
  const x = box.x + box.width, y = box.y + box.height / 2;
  await page.mouse.click(x - 20, y);
  await expect(page.locator(".fl-sizer.is-on")).toBeVisible();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - box.width / 3, y, { steps: 5 });
  await expect(shop.locator("text")).toHaveText(/…$/);
  await expect.poll(fits).toBe(true);
  await page.mouse.up();
  await expect.poll(fits).toBe(true);
  // The heading is drawn anew while the area settles
  const heading = await shop.evaluate(g => {
    const text = g.querySelector("text")!;
    return text.getStartPositionOfChar(0).matrixTransform(text.getScreenCTM()!).x;
  });
  await page.keyboard.press("Enter");
  const field = page.getByRole("textbox", { name: "Name of the service" });
  await expect(field).toHaveValue("shop");
  expect(Math.abs((await field.boundingBox())!.x - heading)).toBeLessThan(2);
});

test("shows a reversal in Both without adding words to the editable label", async ({ page }) => {
  await open(page, "start a\nend b\n- a -> b pass\n+ a -> b fail\n");
  await page.locator('[data-view="both"]').click();
  const labels = page.locator(".fl-line .fl-label");
  await expect(labels).toHaveText(["pass", "fail"]);
  const last = await labels.last().evaluate(el => el.getBoundingClientRect().toJSON());
  await page.mouse.dblclick(last.x + last.width / 2, last.y + last.height / 2);
  await expect(page.getByRole("textbox", { name: "Label of the connection" })).toHaveValue("");
  await page.keyboard.press("Enter");
  await page.locator('[data-view="changes"]').click();
  await expect(labels.locator("tspan")).toHaveText(["pass", "fail"]);
});

test("names both services when selecting either copy of a moved shape", async ({ page }) => {
  await open(page, "service desk {\n  start a\n- step b\n}\nservice team {\n+ step b\n  end c\n}\na -> b\nb -> c\nlayout {\n  service desk -84,-84 348,168\n  service team 90,-84 588,186\n  a 0,0\n  b 168,0\n  c 552,0\n}");
  await page.locator('[data-view="both"]').click();
  const moved = page.locator('.fl-node[data-name^="b"]');
  await expect(moved).toHaveCount(2);
  for (const [shape, service] of [[moved.first(), "desk"], [moved.last(), "team"]] as const) {
    await shape.click();
    await expect(page.locator("#ctx .ctx-note")).toHaveText("Moved from service desk to team");
    await expect(page.locator("#ctx .ctx-service")).toHaveText(service);
    await expect(shape.locator(".fl-move")).toHaveText(`In ${service}`);
    await page.keyboard.press("Escape");
  }
});

test("keeps the full move in the selection bar on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const team = "InternationalOrdersAndRefunds".repeat(3);
  await open(page, `service desk {\n- step b\n}\nservice ${team} {\n+ step b\n}\n`);
  await page.locator('[data-view="both"]').click();
  await page.locator('.fl-node[data-name="b"]').click();
  const note = page.locator("#ctx .ctx-note");
  await expect(note).toContainText(`Moved from service desk to ${team}`);
  expect(await note.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
