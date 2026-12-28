import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const flow = 'start cart "Cart"\nend done "Receipt"\ncart -> done\n';
const layout = "layout {\n  cart 0,0\n  done 480,0\n}\n";
const loose = 'step pay "Charge"\n' + flow;
const placed = loose + layout.replace("}", "  pay 240,168\n}");

async function open(page: Page, source: string, view?: string) {
  await page.route(/^https:/, route => route.abort());
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right", view })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator(".fl-hit").first()).toBeAttached();
}

const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const shape = (page: Page, name: string) => page.locator(`.fl-node[data-name="${name}"]`);
const target = (page: Page) => page.locator(".fl-line.is-target");
const middle = (page: Page, index = 0) => page.locator(".fl-line:not(.is-leaving) .fl-hit").nth(index).evaluate((line: SVGPathElement) => {
  const p = line.getPointAtLength(line.getTotalLength() / 2).matrixTransform(line.getScreenCTM()!);
  return { x: p.x, y: p.y };
});

async function drag(page: Page, name: string) {
  const { x, y } = await middle(page);
  const box = (await shape(page, name).locator(".fl-shape").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 6 });
}

test("a click on the arrow adds a step in its service and takes text before layout finishes", async ({ page }) => {
  const source = 'service shop {\n  start cart "Cart"\n  end done "Receipt"\n}\ncart ~> done fail "late" %% order\n';
  await open(page, source);
  const { x, y } = await middle(page);
  await page.keyboard.press("2");
  await page.mouse.move(x, y + 6);
  await expect(target(page)).toHaveCount(1);
  const ghost = (await page.locator(".fl-ghost.is-on").boundingBox())!;
  expect(Math.abs(ghost.y + ghost.height / 2 - (y + 6))).toBeLessThan(2);
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args: unknown[]) { setTimeout(() => Reflect.apply(send, this, args), 300); };
  });
  await page.mouse.click(x, y + 6);
  await page.keyboard.insertText("Check");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/  step +check +"Check"\n}\ncart ~> check fail "late" %% order\ncheck ~> done\n$/);
  await expect(page.locator("#say")).toHaveText("Step inserted between Cart and Receipt");
  await expect(target(page)).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(source);
});

test("the label beside a short arrow selects and splits the same arrow", async ({ page }) => {
  const source = flow.replace("cart -> done", '+ cart -> done "approved"') + layout.replace("480", "156");
  await open(page, source);
  const label = await page.locator(".fl-label").evaluate(el => el.getBoundingClientRect().toJSON());
  const [x, y] = [label.x + label.width / 2, label.y + label.height / 2];
  await page.mouse.click(x, y);
  await expect(page.locator(".fl-line.is-selected")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.locator('[data-tool="step"]').click();
  await page.mouse.move(x, y);
  await expect(target(page)).toHaveCount(1);
  await shape(page, "cart").hover();
  await expect(target(page)).toHaveCount(0);
  await page.mouse.click(x, y);
  await expect.poll(() => code(page)).toContain('+ cart -> step1 "approved"\n+ step1 -> done\n');
  expect(await code(page)).not.toContain("cart -> done");
});

test("a shape dragged from the dock lands on the grid in the service under the pointer", async ({ page }) => {
  const source = 'service shop { start cart }\nend done\ncart -> done\n' + layout.replace("  cart", "  service shop -84,-84 432,168\n  cart");
  await open(page, source);
  const { x, y } = await middle(page);
  const dock = (await page.locator('[data-tool="store"]').boundingBox())!;
  await page.mouse.move(dock.x + dock.width / 2, dock.y + 15);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 6 });
  await expect(target(page)).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator(".fl-write textarea")).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await code(page)).toMatch(/service shop \{ start cart\n  store +store1\n}\nend done\ncart -> store1\nstore1 -> done/);
  expect(await code(page)).toMatch(/store1 +240,0/);
});

test("a loose shape can be held over a line, cancelled, then dropped and undone as one edit", async ({ page }) => {
  await open(page, placed);
  await drag(page, "pay");
  await expect(target(page)).toHaveCount(1);
  expect(await code(page)).toContain("cart -> done");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(target(page)).toHaveCount(0);
  expect(await code(page)).toBe(placed);
  await drag(page, "pay");
  await expect(target(page)).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => code(page)).toBe(placed.replace("cart -> done", "cart -> pay\npay  -> done").replace("240,168", "240,0"));
  await expect(page.locator("#say")).toHaveText("Charge inserted between Cart and Receipt");
  await expect(page.locator(".fl-write")).toBeHidden();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(placed);
});

test("dropping a loose choice in a plan keeps the layout automatic and suggests an answer", async ({ page }) => {
  const source = loose.replace('step pay "Charge"', 'choice pay "결제?"');
  await open(page, source, "changes");
  await drag(page, "pay");
  await expect(target(page)).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => code(page)).toBe(source.replace("cart -> done", '- cart -> done\n+ cart -> pay\n+ pay  -> done "예"'));
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(source);
});

test("dropping a loose shape between services in a plan leaves its old service as is", async ({ page }) => {
  const source = 'service desk { step pay "Charge" }\nservice shop { start cart }\nend done\ncart -> done\n';
  await open(page, source, "changes");
  await drag(page, "pay");
  await expect(target(page)).toHaveCount(1);
  await page.mouse.up();
  const text = await code(page);
  expect(text).toContain('service desk {\n- step pay "Charge"\n}');
  expect(text).toMatch(/end done\n\+ step +pay +"Charge"\n- cart -> done\n\+ cart -> pay\n\+ pay +-> done\n$/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(source);
});

for (const several of [false, true]) {
  test(`moving ${several ? "several shapes" : "a connected shape"} leaves arrows alone`, async ({ page }) => {
    const source = 'step send\n' + placed.replace("}", "  send 480,168\n}").replace("layout", several ? "layout" : "send -> pay\nlayout");
    await open(page, source);
    if (several) {
      await shape(page, "send").click();
      await shape(page, "pay").click({ modifiers: ["Shift"] });
    }
    await drag(page, "pay");
    await expect.poll(() => code(page)).toContain("pay 240,0");
    await expect(target(page)).toHaveCount(0);
    await page.mouse.up();
    expect(await code(page)).toContain("cart -> done");
  });
}

for (const [view, index, tracked] of [["changes", 0, true], ["to-be", 0, true], ["as-is", 0, false], ["both", 0, false], ["both", 1, true]] as const) {
  test(`Enter inserts into the selected arrow in ${view}${view === "both" ? (tracked ? " under To be" : " under As is") : ""}`, async ({ page }) => {
    await open(page, flow + layout, view);
    if (view === "both") await expect(page.locator(".fl-hit")).toHaveCount(2);
    const { x, y } = await middle(page, index);
    await page.mouse.click(x, y);
    await expect(page.locator(".fl-line.is-selected")).toHaveCount(1);
    await page.keyboard.press("3");
    await expect(page.locator('[data-tool="choice"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    await expect(page.locator(".fl-write textarea")).toBeFocused();
    await page.keyboard.press("Enter");
    const text = await code(page);
    expect(text).toMatch(tracked ? /\n\+ choice +choice1\n- cart -> done\n\+ cart -> choice1\n\+ choice1 -> done "yes"/ : /\nchoice +choice1\ncart -> choice1\nchoice1 -> done "yes"/);
    expect(text).toMatch(/choice1 +240,0/);
  });
}

test("a loose shape cannot split an arrow in the other half of Both", async ({ page }) => {
  await open(page, placed, "both");
  const { x, y } = await middle(page, 1);
  const box = (await page.locator('.fl-node[data-name^="pay"][data-name$="as-is"] .fl-shape').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 6 });
  await expect.poll(() => code(page)).not.toBe(placed);
  await expect(target(page)).toHaveCount(0);
  await page.mouse.up();
  expect(await code(page)).toContain("cart -> done");
});

test("the removed arrow in Changes is never a target, and Enter puts the shape beside the flow", async ({ page }) => {
  const source = flow.replace("cart -> done", "- cart -> done") + layout;
  await open(page, source);
  const { x, y } = await middle(page);
  await page.mouse.click(x, y);
  await page.keyboard.press("2");
  await expect(page.locator(".fl-ghost.is-on")).toHaveCount(1);
  await expect(target(page)).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.locator(".fl-write textarea")).toBeFocused();
  await page.keyboard.press("Enter");
  const after = await code(page);
  expect(after).toContain("+ step step1\n");
  expect(after.match(/.*->.*/g)).toEqual(["- cart -> done"]);
});
