import { expect, test, type Page } from "@playwright/test";
import { pack, unpack } from "../../playground/share.ts";

const flow = `service shop {
  start cart "Cart"
  step save "Save the order"
  end done "Receipt"
}
service bank {
  step pay "Charge the card"
  choice paid "Paid?"
}
service mail {
  step write "Write the mail"
}

cart -> save
save -> pay
pay -> paid
paid -> write "yes"
paid -> done "no"
`;

async function open(page: Page, source = flow, more: Record<string, unknown> = {}) {
  await page.route(/^https:/, route => route.abort());
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "down", ...more })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator(".fl-node").first()).toBeVisible();
}
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const lanes = (page: Page) => page.locator("#lanes");
/** Every service: its left end, top, width and height on the board */
const areas = (page: Page) => page.locator(".fl-service").evaluateAll(els => Object.fromEntries(els.map(el => {
  const rect = el.querySelector("rect")!;
  return [(el as SVGElement).dataset.service!, [...el.getAttribute("transform")!.match(/-?[\d.]+/g)!, rect.getAttribute("width")!, rect.getAttribute("height")!].map(Number)];
})) as Record<string, number[]>);
const spots = (page: Page) => page.locator(".fl-node").evaluateAll(els => Object.fromEntries(els.map(el => [(el as SVGElement).dataset.name!, el.getAttribute("transform")!])));
const lengths = async (page: Page) => new Set(Object.values(await areas(page)).map(([, y, , h]) => `${y} ${h}`)).size;
const middle = async (page: Page, name: string) => {
  const box = (await page.locator(`.fl-node[data-name="${name}"] .fl-shape`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, w: box.width };
};

test("gives every service a lane, takes it back with undo, and keeps it in the file and the link", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => void Object.assign(window, { copied: text }) } }));
  await open(page);
  await expect(lanes(page)).toHaveAttribute("aria-pressed", "false");
  expect(await lengths(page)).toBeGreaterThan(1);
  const before = await areas(page);
  await lanes(page).click();
  await expect(lanes(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lengths(page)).toBe(1);
  const inOrder = Object.entries(await areas(page)).sort(([, a], [, b]) => a[0] - b[0]).map(([name]) => name);
  expect(inOrder).toEqual(["shop", "bank", "mail"]);
  expect(await code(page)).toBe(flow);

  await page.locator("#undo").click();
  await expect(lanes(page)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => areas(page)).toEqual(before);
  await page.locator("#redo").click();
  await expect.poll(() => lengths(page)).toBe(1);

  await page.locator("#share").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { copied?: string }).copied)).toContain("#flow:");
  const link = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(await unpack(link.split("#flow:")[1])).toMatchObject({ source: flow, lanes: true });
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(lanes(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lengths(page)).toBe(1);
});

for (const direction of ["down", "right"]) {
  test(`begins at the names of the lanes on a phone, read ${direction}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await open(page, flow, { lanes: true, direction });
    const head = (await page.locator(".bar").boundingBox())!;
    for (const name of direction === "down" ? ["shop"] : ["shop", "bank", "mail"]) {
      const box = (await page.locator(`.fl-service[data-service="${name}"] .fl-area-name`).boundingBox())!;
      expect(box.x).toBeGreaterThan(0);
      expect(box.y).toBeGreaterThan(head.y + head.height);
    }
  });
}

test("has no lanes to give without a service, and says so", async ({ page }) => {
  await open(page, 'start cart\nend done\ncart -> done\n', { lanes: "yes" });
  await expect(lanes(page)).toBeDisabled();
  await expect(lanes(page)).toHaveAttribute("aria-pressed", "false");
  await expect(lanes(page)).toHaveAttribute("title", /no shape in a service/);
});

test("a drag writes the lanes down and moves nothing else, and they can be laid out again", async ({ page }) => {
  await open(page, flow, { lanes: true });
  const [was, at] = [await areas(page), await spots(page)];
  const [write, pay] = [await middle(page, "write"), await middle(page, "pay")];
  await page.mouse.move(write.x, write.y);
  await page.mouse.down();
  await page.mouse.move(write.x, write.y + 40, { steps: 4 });
  await expect.poll(() => code(page)).toContain("layout {");
  const { write: moved, ...others } = await spots(page);
  expect(moved).not.toBe(at.write);
  expect({ ...others, write: at.write }).toEqual(at);
  expect(await areas(page)).toEqual(was);
  // Into the next lane, which takes it in without growing
  await page.mouse.move(pay.x + 20, write.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => code(page)).toMatch(/service bank \{[^}]*step +write[^}]*\}/);
  const { mail, ...rest } = was;
  expect(await areas(page)).toMatchObject({ shop: rest.shop, bank: [rest.bank[0], rest.bank[1], expect.any(Number), rest.bank[3]] });
  expect(await code(page)).toMatch(new RegExp(`service mail +${mail[0]},${mail[1]} ${mail[2]},${mail[3]}`));

  await page.locator("#tidy").click();
  await expect.poll(() => code(page)).not.toContain("layout {");
  expect(Object.keys(await areas(page)).sort()).toEqual(["bank", "shop"]);
  expect(await lengths(page)).toBe(1);
  await page.locator("#toast button").click();
  await expect.poll(() => code(page)).toContain("layout {");
  // The button gives the shapes back to the automatic layout as well
  await lanes(page).click();
  await expect.poll(() => code(page)).not.toContain("layout {");
  await expect(lanes(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#toast")).toContainText("Laid out again");
});

test("a new step stays in the lanes: from the dot beside a shape, and in an arrow between two of them", async ({ page }) => {
  await open(page, flow, { lanes: true });
  const save = await middle(page, "save");
  await page.mouse.click(save.x, save.y);
  const dot = (await page.locator('.fl-dots.is-on .fl-dot[data-side="0"] .fl-dot-ring').boundingBox())!;
  await page.mouse.click(dot.x + dot.width / 2, dot.y + dot.height / 2);
  await page.keyboard.type("Log it");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/service bank \{[^}]*step +log +"Log it"[^}]*\}/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(flow);

  await expect(page.locator(".fl-line")).toHaveCount(5);
  const spot = await page.locator(".fl-line .fl-hit").nth(1).evaluate((line: SVGPathElement) => {
    const p = line.getPointAtLength(line.getTotalLength() - 30).matrixTransform(line.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.keyboard.press("2");
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.type("Check the limit");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/service bank \{[^}]*step +check_limit +"Check the limit"[^}]*\}/);
  expect(await code(page)).not.toContain("layout {");
  expect(await lengths(page)).toBe(1);
});
