import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";
import { compileFlow } from "../../src/flow/index.ts";

const flow = 'start cart "Cart"\nstep pay "Pay" %% id 42\nend done "Receipt"\ncart ~> pay pass "ready"\npay -> done\ncolors { pay blue }\nlayout {\n  cart -216,0\n  pay 0,0\n  done 216,0\n}\n';

async function open(page: Page, source = flow) {
  await page.route(/^https:/, route => route.abort());
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right" })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator(".fl-node").first()).toBeVisible();
}
const shape = (page: Page, name: string) => page.locator(`.fl-node[data-name="${name}"]`);
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
const model = async (page: Page) => compileFlow(await code(page)).model!;
const selected = (page: Page) => page.locator(".fl-node.is-selected").evaluateAll(els => els.map(el => el.getAttribute("data-name")));

// Exercise the page's native event handlers without permission to read the system clipboard.
function clipboard(page: Page, type: "copy" | "cut" | "paste", text = "") {
  return page.evaluate(({ type, text }) => {
    const clipboardData = new DataTransfer();
    if (type === "paste") clipboardData.setData("text/plain", text);
    const event = new ClipboardEvent(type, { cancelable: true, bubbles: true, clipboardData });
    // Firefox clears the data of a synthetic clipboard event.
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
    document.dispatchEvent(event);
    return { handled: event.defaultPrevented, text: clipboardData.getData("text/plain") };
  }, { type, text });
}

test("duplicates the selection and its own arrows, then continues from the copies, one Undo at a time", async ({ page }) => {
  await open(page);
  await shape(page, "cart").click();
  await shape(page, "pay").click({ modifiers: ["Shift"] });
  await page.keyboard.press("ControlOrMeta+d");
  await expect.poll(() => selected(page)).toEqual(["cart2", "pay2"]);
  await expect(page.locator("#say")).toHaveText("Duplicated 2 shapes");
  const once = await code(page);
  const copy = compileFlow(once).model!;
  expect(copy.shapes.slice(-2)).toMatchObject([{ name: "cart2", at: { x: -168, y: 48 } }, { name: "pay2", label: "Pay", color: "blue", at: { x: 48, y: 48 } }]);
  expect(copy.connections).toHaveLength(3);
  expect(copy.connections[2]).toMatchObject({ from: "cart2", to: "pay2", async: true, outcome: "pass", label: "ready" });
  expect(once.match(/%% id 42/g)).toHaveLength(1);
  await page.keyboard.press("ControlOrMeta+d");
  await expect.poll(() => selected(page)).toEqual(["cart3", "pay3"]);
  expect((await model(page)).shapes.at(-1)?.at).toEqual({ x: 96, y: 96 });
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(once);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(flow);
});

test("keeps an original without a position still in a partial layout", async ({ page }) => {
  await open(page, "step a\nstep b\na -> b\nlayout { a 0,0 }\n");
  await shape(page, "b").click();
  const before = await shape(page, "b").getAttribute("transform");
  await page.keyboard.press("ControlOrMeta+d");
  await expect(shape(page, "b2")).toHaveClass(/is-selected/);
  expect(await shape(page, "b").getAttribute("transform")).toBe(before);
  const copy = await model(page);
  expect(copy.shapes[1].at).not.toBeNull();
  expect(copy.shapes[2].at!.y - copy.shapes[1].at!.y).toBe(48);
});

test("keeps automatic layout for Duplicate and puts the drawn positions on the clipboard", async ({ page }) => {
  await open(page, 'start cart\nstep pay "Pay"\ncart -> pay\n');
  await shape(page, "pay").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect(shape(page, "pay2")).toHaveClass(/is-selected/);
  expect(await code(page)).not.toContain("layout");
  const copy = await clipboard(page, "copy");
  expect(copy.handled).toBe(true);
  expect(compileFlow(copy.text).model!.shapes).toMatchObject([{ name: "pay2", label: "Pay", at: { x: expect.any(Number), y: expect.any(Number) } }]);
  await page.keyboard.press("ArrowRight");
  expect(await code(page)).toContain("layout");
});

test("copies plain text and steps each paste farther", async ({ page }) => {
  await open(page);
  await shape(page, "pay").click();
  const copy = await clipboard(page, "copy");
  expect(copy.text).not.toMatch(/%%|cart|done/);
  expect(compileFlow(copy.text).model!.shapes).toMatchObject([{ name: "pay", at: { x: 0, y: 0 }, color: "blue" }]);
  await expect(page.locator("#say")).toHaveText("Copied 1 shape");
  await clipboard(page, "paste", copy.text);
  await expect(page.locator("#say")).toHaveText("Pasted 1 shape");
  await clipboard(page, "paste", copy.text);
  expect((await model(page)).shapes.slice(-2).map(s => s.at)).toEqual([{ x: 48, y: 48 }, { x: 96, y: 96 }]);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await selected(page)).not.toContain("pay3");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(flow);
});

test("undoes a cut with its outside links", async ({ page }) => {
  await open(page);
  await shape(page, "pay").click();
  const cut = await clipboard(page, "cut");
  expect(compileFlow(cut.text).model!.shapes.map(s => s.name)).toEqual(["pay"]);
  await expect(page.locator("#say")).toHaveText("Cut 1 shape");
  expect((await model(page)).connections).toHaveLength(0);
  await expect(shape(page, "pay")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(flow);
});

test("keeps a shape in its service but gives a selected service its own area and name", async ({ page }) => {
  await open(page, 'service shop { step pay "Pay" }\nlayout {\n  service shop -156,-96 312,192\n  pay 0,0\n}\n');
  await shape(page, "pay").click();
  await page.keyboard.press("ControlOrMeta+d");
  expect((await model(page)).shapes.map(s => s.service)).toEqual(["shop", "shop"]);
  await page.keyboard.press("ControlOrMeta+z");
  const box = (await page.locator(".fl-service rect").first().boundingBox())!;
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await expect(page.locator(".fl-service.is-selected")).toHaveCount(1);
  const copy = await clipboard(page, "copy");
  await clipboard(page, "paste", copy.text);
  await expect(page.locator(".fl-service.is-selected")).toHaveAttribute("data-service", "shop2");
  const after = await model(page);
  expect(after.services[1]).toMatchObject({ name: "shop2", area: { x: -108, y: -48, w: 312, h: 192 } });
  expect(after.shapes[1]).toMatchObject({ name: "pay2", service: "shop2", at: { x: 48, y: 48 } });
});

test("copies a removed shape as a new one and uses the selected half of Both", async ({ page }) => {
  await open(page, '- step old "Refund"\n- step pay "Review"\n+ step pay "Pay"\nlayout {\n  old -216,0\n  pay 0,0\n}\n');
  await shape(page, "old").click();
  await page.keyboard.press("ControlOrMeta+d");
  expect(await code(page)).toMatch(/\+ step +old2 "Refund"/);
  await page.keyboard.press("ControlOrMeta+z");
  await page.locator('[data-view="both"]').click();
  const pair = page.locator('.fl-node[data-name^="pay"]');
  await expect(pair).toHaveCount(2);
  await pair.first().click();
  const old = await clipboard(page, "copy");
  expect(old.text).toContain('"Review"');
  expect(old.text).not.toMatch(/^\s*[+-]/m);
  await page.keyboard.press("ControlOrMeta+d");
  expect(await selected(page)).toEqual(["pay2\nas-is"]);
  expect(await code(page)).toMatch(/^step +pay2 "Review"/m);
  await shape(page, "pay").click();
  const current = await clipboard(page, "copy");
  expect(current.text).toContain('"Pay"');
  await clipboard(page, "paste", old.text);
  expect(await selected(page)).toEqual(["pay3"]);
  expect(await code(page)).toMatch(/^\+ step +pay3 "Review"/m);
});

for (const version of ["as-is", "to-be"]) {
  test(`duplicates the text shown in ${version} with the right mark`, async ({ page }) => {
    await open(page, '- step pay "Review"\n+ step pay "Pay"\nlayout { pay 0,0 }\n');
    await page.locator(`[data-view="${version}"]`).click();
    await shape(page, "pay").click();
    await page.keyboard.press("ControlOrMeta+d");
    await expect(shape(page, "pay2")).toHaveClass(/is-selected/);
    expect(await code(page)).toMatch(version === "as-is" ? /^step +pay2 "Review"/m : /^\+ step +pay2 "Pay"/m);
  });
}

test("pastes the same text onto the board of a new file", async ({ page }) => {
  await open(page);
  await shape(page, "cart").click();
  const copy = await clipboard(page, "copy");
  await page.locator("#workspace-open").click();
  await page.locator("#new-file").click();
  await expect(page.locator("#empty")).toBeVisible();
  await page.locator("#viewport").focus();
  await clipboard(page, "paste", copy.text);
  await expect(shape(page, "cart")).toHaveClass(/is-selected/);
  const board = (await page.locator("#viewport").boundingBox())!;
  const box = (await shape(page, "cart").boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - board.x - board.width / 2)).toBeLessThan(24);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("#empty")).toBeVisible();
});

test("centers an outside flow, even without positions, and rejects invalid text", async ({ page }) => {
  await open(page);
  await shape(page, "cart").click();
  await clipboard(page, "paste", "step a\na -> missing");
  await expect(page.locator("#toast")).toContainText(".flow");
  expect(await code(page)).toBe(flow);
  expect(await selected(page)).toEqual(["cart"]);
  await clipboard(page, "paste", 'step send "Send"\nend sent\nsend -> sent\nlayout {\n  send 10000,10000\n  sent 10240,10000\n}');
  const [send, sent] = (await model(page)).shapes.slice(-2);
  expect(sent.at!.x - send.at!.x).toBe(240);
  expect(Math.abs(send.at!.x + 120)).toBeLessThan(24);
  expect(Math.abs(send.at!.y)).toBeLessThan(24);
  await clipboard(page, "paste", "start request\nend refund\nrequest -> refund");
  await expect(shape(page, "refund")).toBeInViewport();
  expect(await selected(page)).toEqual(["request", "refund"]);
});

test("brings a copy back to the middle when its original is out of sight", async ({ page }) => {
  await open(page);
  await shape(page, "cart").click();
  const copy = await clipboard(page, "copy");
  const board = (await page.locator("#viewport").boundingBox())!;
  await page.mouse.move(board.x + board.width - 80, board.y + 200);
  await page.mouse.down();
  await page.mouse.move(board.x + 80, board.y + 200, { steps: 6 });
  await page.mouse.up();
  expect((await shape(page, "cart").boundingBox())!.x).toBeLessThan(board.x);
  await clipboard(page, "paste", copy.text);
  const added = (await shape(page, "cart2").boundingBox())!;
  expect(Math.abs(added.x + added.width / 2 - board.x - board.width / 2)).toBeLessThan(24);
});

test("cuts and pastes in the As is half even after Cut clears the selection", async ({ page }) => {
  await open(page, '- step old "Refund"\n+ step pay "Pay"\nlayout {\n  old -216,0\n  pay 0,0\n}\n');
  await page.locator('[data-view="both"]').click();
  await page.locator('.fl-node[data-name^="old"][data-name$="as-is"]').click();
  const cut = await clipboard(page, "cut");
  expect(await selected(page)).toEqual([]);
  await clipboard(page, "paste", cut.text);
  expect(await selected(page)).toEqual(["old\nas-is"]);
  expect(await code(page)).toMatch(/^step +old "Refund"/m);
});

test("copies, pastes and duplicates after a click on a button, and puts a tool in hand away", async ({ page }) => {
  await open(page);
  await shape(page, "pay").click();
  // Safari leaves the focus where it was
  await page.locator("#zoom-in").click();
  await page.keyboard.press("ControlOrMeta+d");
  await expect.poll(() => selected(page)).toEqual(["pay2"]);
  await page.locator("#undo").click();
  await shape(page, "cart").click();
  const copy = await clipboard(page, "copy");
  await page.locator('[data-tool="step"]').click();
  await clipboard(page, "paste", copy.text);
  await expect(page.locator('[data-tool=""]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#ctx")).toBeVisible();
  // The board is behind the files
  await page.locator("#document-name").click();
  await page.locator('.kinds [aria-current="page"]').focus();
  expect((await clipboard(page, "cut")).handled).toBe(false);
});

test("leaves page text, fields, the editor and the browser's unclaimed shortcut alone", async ({ page }) => {
  await open(page);
  const duplicate = () => page.evaluate(() => !document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "d", metaKey: true, ctrlKey: true })));
  await page.locator("#viewport").focus();
  expect(await duplicate()).toBe(false);
  expect((await clipboard(page, "copy")).handled).toBe(false);
  await shape(page, "pay").click();
  await page.locator("#document-name").evaluate(el => window.getSelection()!.selectAllChildren(el));
  expect((await clipboard(page, "cut")).handled).toBe(false);
  expect(await duplicate()).toBe(false);
  await page.evaluate(() => window.getSelection()!.removeAllRanges());
  await page.keyboard.press("Enter");
  await expect(page.locator(".fl-write textarea")).toBeFocused();
  expect((await clipboard(page, "cut")).handled).toBe(false);
  expect((await clipboard(page, "paste", "step field")).handled).toBe(false);
  expect(await duplicate()).toBe(false);
  await page.keyboard.press("Enter");
  await page.locator(".cm-content").focus();
  expect((await clipboard(page, "paste", "step editor")).handled).toBe(false);
  expect(await code(page)).toBe(flow);
});
