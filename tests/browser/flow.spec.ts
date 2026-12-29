import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { pack } from "../../playground/share.ts";

const flow = 'start cart "Cart is ready"\nstep pay "Pay"\nend done "Receipt"\n\ncart -> pay\npay -> done\n';

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
async function open(page: Page, source = flow, view?: string) {
  await page.goto(`/playground/flow/#flow:${await pack({ v: 1, title: "Orders", source, direction: "right", view })}`);
  await expect(page.locator("#document-name")).toHaveText("Orders");
}
const shape = (page: Page, name: string) => page.locator(`.fl-node[data-name="${name}"] .fl-shape`);
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map(line => line.textContent).join("\n"));
async function middle(page: Page, name: string) {
  const box = (await shape(page, name).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height };
}
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}
/** Pull a connector out of the dot on the right side of a shape */
async function pull(page: Page, name: string, to: { x: number; y: number }) {
  const from = await middle(page, name);
  await page.mouse.move(from.x, from.y);
  await expect(page.locator(`.fl-dots.is-on[data-name="${name}"]`)).toBeVisible();
  const dot = (await page.locator('.fl-dot[data-side="0"]').boundingBox())!;
  const at = { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 };
  // WebKit finds what has just appeared under the pointer one frame later
  await expect.poll(() => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".fl-dot") !== null, at)).toBe(true);
  await drag(page, at, to);
}

test("switches from the ERD page and draws the example without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/playground/");
  await page.getByRole("navigation", { name: "Kind of diagram" }).getByRole("link", { name: "Flowchart" }).click();
  await expect(page.locator(".fl-node")).toHaveCount(8);
  await expect(page.locator(".fl-line")).toHaveCount(8);
  await page.getByRole("navigation", { name: "Kind of diagram" }).getByRole("link", { name: "ERD" }).click();
  await expect(page.locator("#content .rz-t")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("draws what is typed, holds the last drawing on an error, and goes on once it is fixed", async ({ page }) => {
  await open(page);
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("done -> nowhere");
  await expect(page.locator("#isle")).toHaveAttribute("data-state", "error");
  await expect(page.locator(".fl-node")).toHaveCount(3);
  await page.keyboard.press("Shift+Home");
  await page.keyboard.type('step nowhere "Archive"');
  await expect(page.locator("#isle")).toHaveAttribute("data-state", "ok");
  await expect(page.locator('.fl-node[data-name="nowhere"]')).toContainText("Archive");
});

test("moves a shape into the layout block, undoes it, and lays the flow out again", async ({ page }) => {
  await open(page);
  const from = await middle(page, "pay");
  await drag(page, from, { x: from.x, y: from.y + 120 });
  await expect.poll(() => code(page)).toContain("layout {");
  await expect.poll(async () => (await middle(page, "pay")).y).toBeGreaterThan(from.y + 80);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => code(page)).not.toContain("layout {");
  await page.getByRole("button", { name: /^Redo/ }).click();
  await expect.poll(() => code(page)).toContain("layout {");
  await page.locator("#tidy").click();
  await expect.poll(() => code(page)).not.toContain("layout {");
});

test("keeps connectors on a shape and the shape in its service while it is dragged", async ({ page }) => {
  await open(page, 'service shop {\n  start cart "Cart"\n  choice paid "Paid?"\n  step retry "Try again"\n}\nend done "Done"\n\ncart -> paid\npaid -> done "yes"\npaid -> retry "no"\nretry -> paid\n');
  const from = await middle(page, "paid");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.evaluate(() => {
    const state = window as unknown as { off: number; crooked: number };
    [state.off, state.crooked] = [0, 0];
    const look = () => {
      const box = document.querySelector('.fl-node[data-name="paid"] .fl-shape')!.getBoundingClientRect();
      const area = document.querySelector(".fl-area")!.getBoundingClientRect();
      state.off = Math.max(state.off, area.left - box.left, box.right - area.right, area.top - box.top, box.bottom - area.bottom);
      for (const line of document.querySelectorAll<SVGGElement>(".fl-line")) {
        const path = line.querySelector<SVGPathElement>(".fl-hit")!;
        const [a] = JSON.parse(line.dataset.key!.replace(/\d+$/, ""));
        const p = path.getPointAtLength(a === "paid" ? 0 : path.getTotalLength()).matrixTransform(path.getScreenCTM()!);
        state.off = Math.max(state.off, box.left - p.x, p.x - box.right, box.top - p.y, p.y - box.bottom);
        // A stretch that is neither along nor across
        for (const [, x, y] of path.getAttribute("d")!.matchAll(/L([-\d.]+) ([-\d.]+)$/g)) {
          const end = path.getPointAtLength(path.getTotalLength() - 1);
          state.crooked = Math.max(state.crooked, Math.min(Math.abs(Number(x) - end.x), Math.abs(Number(y) - end.y)));
        }
      }
      requestAnimationFrame(look);
    };
    look();
  });
  for (let i = 1; i <= 40; i++) await page.mouse.move(from.x + i, from.y + Math.sin(i / 6) * 100);
  const seen = await page.evaluate(() => { const { off, crooked } = window as unknown as { off: number; crooked: number }; return { off, crooked }; });
  await page.mouse.up();
  expect(seen.off).toBeLessThan(1);
  expect(seen.crooked).toBeLessThan(0.1);
});

test("does not let a key change the text under a drag", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await open(page);
  const from = await middle(page, "pay");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 80, { steps: 4 });
  await page.keyboard.press("Backspace");
  await page.keyboard.press("ControlOrMeta+z");
  await page.mouse.move(from.x + 90, from.y + 130, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".fl-node")).toHaveCount(3);
  await expect(page.locator("#ctx")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  expect(await code(page)).toBe(flow);
  expect(errors).toEqual([]);
});

test("draws shapes that touch, and goes on from them", async ({ page }) => {
  await open(page, "step a\nstep b\n\na -> b\n\nlayout {\n  a 0,0\n  b 120,0\n}\n");
  await expect(page.locator(".fl-line")).toHaveCount(1);
  const from = await middle(page, "b");
  await page.mouse.click(from.x, from.y);
  await page.keyboard.press("Tab");
  await page.keyboard.type("Pack");
  await page.keyboard.press("Enter");
  await expect(page.locator('.fl-node[data-name="pack"]')).toContainText("Pack");
});

test("holds an arrow key to choose a shape without moving it", async ({ page }) => {
  await open(page);
  await expect(page.locator(".fl-node")).toHaveCount(3);
  await page.locator("#viewport").focus();
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("ArrowRight");
  await page.keyboard.up("ArrowRight");
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(1);
  expect(await code(page)).toBe(flow);
});

test("keeps a flowchart from a link, once", async ({ page }) => {
  await open(page);
  await page.reload();
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator(".fl-node")).toHaveCount(3);
  await open(page);
  await page.locator("#workspace-open").click();
  await expect(page.locator("#files-menu [data-file]")).toHaveCount(1);
});

/** Orders is open, Refund and a flowchart with an error are the other two */
async function openThree(page: Page) {
  await page.addInitScript(flow => {
    if (localStorage.length) return;
    [["Orders", flow], ["Refund", 'step ask "Ask"\n'], ["Draft", "ask -> \n"]].forEach(([title, source], i) =>
      localStorage.setItem(`resin.flow.file.${title}`, JSON.stringify({ id: title, title, source, direction: "right", at: Date.now() - i * 60_000 })));
    localStorage.setItem("resin.flow.active", "Orders");
  }, flow);
  await page.goto("/playground/flow/");
  await expect(page.locator("#document-name")).toHaveText("Orders");
}
const cards = (page: Page) => page.locator("#files-menu span.card-name");
const card = (page: Page, title: string) => page.locator("#files-menu .card").filter({ has: page.getByRole("button", { name: title, exact: true }) });

test("shows every flowchart as a card with its drawing, and opens one", async ({ page }) => {
  await openThree(page);
  await page.locator("#workspace-open").click();
  await expect(cards(page)).toHaveText(["New flowchart", "Orders", "Refund", "Draft"]);
  await expect(page.locator("#files-menu .card-sub")).toHaveText(["Just now, 3 shapes", "1 min ago, 1 shape", "2 min ago, has an error"]);
  await expect(card(page, "Orders").locator(".sk-shape")).toHaveCount(3);
  await expect(card(page, "Draft").locator("svg.sketch")).toHaveCount(0);
  await expect(page.locator(".examples .sketch")).toHaveCount(2);
  await expect(card(page, "Orders").locator(".card-open")).toHaveAttribute("aria-current", "true");
  await card(page, "Refund").locator(".card-open").click();
  await expect(page.locator("#files-menu")).toBeHidden();
  await expect(page.locator("#document-name")).toHaveText("Refund");
  await expect(page.locator(".fl-node")).toHaveCount(1);
});

test("renames a flowchart on its card, the open one and another", async ({ page }) => {
  await openThree(page);
  await page.locator("#workspace-open").click();
  const field = page.getByRole("textbox", { name: "Name", exact: true });
  await card(page, "Orders").hover();
  await card(page, "Orders").getByRole("button", { name: "Rename" }).click();
  await field.fill("Order flow");
  await expect(page.locator("#document-name")).toHaveText("Order flow");
  await field.press("Escape");
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator("#files-menu")).toBeVisible();
  await card(page, "Refund").hover();
  await card(page, "Refund").getByRole("button", { name: "Rename" }).click();
  await field.fill("Returns");
  await field.press("Enter");
  await expect(cards(page)).toHaveText(["New flowchart", "Orders", "Returns", "Draft"]);
  await expect(card(page, "Returns").locator(".card-open")).toBeFocused();
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await page.reload();
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await page.locator("#workspace-open").click();
  await expect(cards(page)).toHaveText(["New flowchart", "Orders", "Returns", "Draft"]);
});

test("duplicates a flowchart, and brings a deleted one back, also the open one", async ({ page }) => {
  await openThree(page);
  await page.locator("#workspace-open").click();
  const press = async (title: string, what: string) => {
    await card(page, title).hover();
    await card(page, title).getByRole("button", { name: what }).click();
  };
  await press("Refund", "Duplicate");
  await expect(cards(page)).toHaveText(["New flowchart", "Refund copy", "Orders", "Refund", "Draft"]);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  // Three cards and two examples are drawn. They do not fade in again when another card goes
  await expect(page.locator("#files-menu .sketch")).toHaveCount(5);
  await press("Draft", "Delete");
  await expect(page.locator("#files-menu .sketch.is-new")).toHaveCount(0);
  await expect(page.locator("#files-menu .sketch")).toHaveCount(5);
  await press("Orders", "Delete");
  await expect(cards(page)).toHaveText(["New flowchart", "Refund copy", "Refund"]);
  await expect(page.locator("#document-name")).toHaveText("Refund copy");
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(cards(page)).toHaveText(["New flowchart", "Refund copy", "Orders", "Refund"]);
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect(page.locator(".fl-node:not(.is-leaving)")).toHaveCount(3);
  await expect(card(page, "Orders").locator(".card-open")).toBeFocused();
});

test("keeps the keys from the board while the cards lie over it", async ({ page }) => {
  await openThree(page);
  await page.locator('.fl-node[data-name="pay"]').click();
  await expect(page.locator("#ctx")).toBeVisible();
  await page.locator("#workspace-open").click();
  await expect(cards(page)).toHaveCount(4);
  for (const key of ["Delete", "Backspace", "ArrowDown", "ControlOrMeta+\\"]) await page.keyboard.press(key);
  await expect(page.locator("#files-menu")).toBeVisible();
  await expect(page.locator(".work")).not.toHaveClass(/is-folded/);
  expect(await code(page)).toBe(flow);
  await page.keyboard.press("Escape");
  await expect(page.locator("#files-menu")).toBeHidden();
  await expect(page.locator(".fl-node")).toHaveCount(3);
});

test("deletes a card and brings it back with the keyboard", async ({ page }) => {
  await openThree(page);
  await page.locator("#workspace-open").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await card(page, "Refund").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(cards(page)).toHaveText(["New flowchart", "Orders", "Draft"]);
  await expect(card(page, "Draft").locator(".card-open")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cards(page)).toHaveText(["New flowchart", "Orders", "Refund", "Draft"]);
  await expect(card(page, "Refund").locator(".card-open")).toBeFocused();
  expect(await code(page)).toBe(flow);
});

test("opens what another tab has made of a flowchart by now", async ({ page }) => {
  await openThree(page);
  await page.locator("#workspace-open").click();
  await expect(cards(page)).toHaveCount(4);
  await page.evaluate(() => {
    const key = "resin.flow.file.Refund";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), source: "step ask\nstep pay\n" }));
  });
  await card(page, "Refund").locator(".card-open").click();
  await expect(page.locator(".fl-node:not(.is-leaving)")).toHaveCount(2);
});

test("goes through the cards with the keyboard", async ({ page }) => {
  await openThree(page);
  await page.locator("#workspace-open").focus();
  await page.keyboard.press("Enter");
  await expect(card(page, "Orders").locator(".card-open")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "Refund").locator(".card-open")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "Refund").locator(".card-open")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(card(page, "Refund").locator(".card-open")).not.toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await expect(page.locator("#files-menu")).toBeHidden();
  await expect(page.locator("#workspace-open")).toBeFocused();
});

test("gives a move up with Escape", async ({ page }) => {
  await open(page);
  const [before, from] = [await code(page), await middle(page, "pay")];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 90, from.y + 120, { steps: 6 });
  await expect.poll(() => code(page)).toContain("layout {");
  await page.keyboard.press("Escape");
  expect(await code(page)).toBe(before);
  await expect.poll(async () => { const at = await middle(page, "pay"); return Math.hypot(at.x - from.x, at.y - from.y); }).toBeLessThan(1);
  await page.mouse.move(from.x + 140, from.y + 60);
  await page.mouse.up();
  expect(await code(page)).toBe(before);
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(1);
});

test("takes a shape out of its service, and undoes that in one step", async ({ page }) => {
  await open(page, 'service shop {\n  start cart "Cart"\n  step pay "Pay"\n}\n\ncart -> pay\n');
  const from = await middle(page, "pay");
  await drag(page, from, { x: from.x, y: from.y + 330 });
  await expect.poll(() => code(page)).toMatch(/\}\s+step +pay +"Pay"/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toMatch(/cart +"Cart"\n +step +pay +"Pay"\n\}/);
  expect(await code(page)).not.toContain("layout");
});

test("takes a change of direction back with undo", async ({ page }) => {
  await open(page);
  const direction = page.locator("#direction");
  await expect(direction).toHaveAttribute("data-direction", "right");
  await direction.click();
  await expect(direction).toHaveAttribute("data-direction", "down");
  await expect.poll(async () => (await middle(page, "pay")).y - (await middle(page, "cart")).y).toBeGreaterThan(40);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(direction).toHaveAttribute("data-direction", "right");
  await expect.poll(async () => Math.abs((await middle(page, "pay")).y - (await middle(page, "cart")).y)).toBeLessThan(1);
});

test("leaves the view alone while the hand draws", async ({ page }) => {
  await open(page);
  const view = () => page.locator("#content").evaluate(el => (el as HTMLElement).style.transform);
  const from = await middle(page, "pay");
  const before = await view();
  await page.mouse.dblclick(from.x, from.y + 150);
  await page.locator(".fl-write textarea").fill("Call the bank");
  await page.keyboard.press("Enter");
  await expect(page.locator(".fl-node")).toHaveCount(4);
  await page.waitForTimeout(300);
  expect(await view()).toBe(before);
});

test("starts a new line in a shape with Shift and Enter", async ({ page }) => {
  await open(page);
  const lines = page.locator('.fl-node[data-name="pay"] .fl-text text');
  const pay = await middle(page, "pay");
  await page.mouse.dblclick(pay.x, pay.y);
  await page.keyboard.type("Take the money");
  await page.keyboard.press("Shift+Enter");
  // The shape grows with the empty line, before there is anything on it
  await expect.poll(async () => (await middle(page, "pay")).height).toBeGreaterThan(pay.height + 10);
  await page.keyboard.type("by card");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toContain('step pay "Take the money\\nby card"');
  await expect(lines).toHaveText(["Take the money", "by card"]);
  await page.keyboard.press("Enter");
  await expect(page.locator(".fl-write textarea")).toHaveValue("Take the money\nby card");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.press("Enter");
  await expect(lines).toHaveCount(2);
  expect(await code(page)).toContain('step pay "Take the money\\nby card"');
});

test("keeps the label of a connection on one line", async ({ page }) => {
  await open(page);
  const [cart, pay] = [await middle(page, "cart"), await middle(page, "pay")];
  await page.mouse.click((cart.x + cart.width / 2 + pay.x - pay.width / 2) / 2, cart.y);
  await expect(page.locator(".fl-line.is-selected")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await page.keyboard.type("when paid");
  await page.keyboard.press("Shift+Enter");
  await expect(page.locator(".fl-write")).toBeHidden();
  await expect.poll(() => code(page)).toContain('cart -> pay "when paid"');
});

test("connects shapes by hand, and makes the next step where there is none", async ({ page }) => {
  await open(page, 'start cart "Cart is ready"\nstep pay "Pay"\n');
  await pull(page, "cart", await middle(page, "pay"));
  await expect.poll(() => code(page)).toContain("cart -> pay");
  const pay = await middle(page, "pay");
  await pull(page, "pay", { x: pay.x + 40, y: pay.y + 220 });
  await page.keyboard.type("Send the parcel");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toContain('"Send the parcel"');
  await expect.poll(() => code(page)).toMatch(/pay\s+-> send_parcel/);
  await page.keyboard.press("Delete");
  await expect(page.locator(".fl-node")).toHaveCount(2);
  await expect.poll(() => code(page)).not.toContain("send_parcel");
});

const three = 'start cart "Cart"\nstep pay "Pay"\nend done "Done"\n\ncart -> pay\n\nlayout {\n  cart  0,0\n  pay   0,192\n  done  264,192\n}\n';
/** Where the arrow from one shape arrives at another, `out` pixels outside of it */
async function tip(page: Page, out = 0) {
  const [x, y] = await page.locator(".fl-line:not(.is-leaving) .fl-hit").evaluate((path: SVGPathElement) => {
    const { x, y } = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM()!);
    return [x, y];
  });
  return { x, y: y - out };
}

test("leads the arrow to another shape when its end is dragged, selected or not", async ({ page }) => {
  await open(page, three);
  const [pay, done] = [await middle(page, "pay"), await middle(page, "done")];
  // The arrowhead, and then the line a little way before it
  for (const out of [4, 28]) {
    const at = await tip(page, out);
    await page.mouse.move(at.x, at.y - 60);
    await page.mouse.move(at.x, at.y, { steps: 4 });
    await expect(page.locator(".fl-end.is-on")).toHaveCount(1);
    await drag(page, at, done);
    await expect.poll(() => code(page)).toContain("cart -> done");
    await expect(page.locator(".fl-line")).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => code(page)).toContain("cart -> pay");
  }
  // Selected, its end comes before the dot and the shape it lies on
  const line = await tip(page, 80);
  await page.mouse.click(line.x, line.y);
  await expect(page.locator(".fl-end.is-on")).toHaveCount(2);
  await page.mouse.move(pay.x, pay.y, { steps: 4 });
  await expect(page.locator('.fl-dots.is-on[data-name="pay"]')).toBeVisible();
  await expect(page.locator(".fl-dot.is-off")).toHaveCount(1);
  await drag(page, await tip(page, -6), done);
  await expect.poll(() => code(page)).toContain("cart -> done");
  await expect(page.locator(".fl-line")).toHaveCount(1);
  expect(await code(page)).toMatch(/pay +0,192/);
});

test("takes the arrowhead, not the dot of the shape before it, where the two are close", async ({ page }) => {
  await open(page, three.replace("pay   0,192", "pay   0,72"));
  const [cart, done] = [await middle(page, "cart"), await middle(page, "done")];
  await page.mouse.move(cart.x, cart.y);
  await expect(page.locator('.fl-dots.is-on[data-name="cart"]')).toBeVisible();
  await drag(page, await tip(page, 6), done);
  await expect.poll(() => code(page)).toContain("cart -> done");
  await expect(page.locator(".fl-line")).toHaveCount(1);
});

test("takes the selected arrow where several run together into one shape", async ({ page }) => {
  await open(page, 'step a\nstep b\nstep both\nend done\n\na -> both\nb -> both\n\nlayout {\n  a     0,0\n  b     240,0\n  both  120,216\n  done  360,216\n}\n');
  const [a, both, done] = [await middle(page, "a"), await middle(page, "both"), await middle(page, "done")];
  await page.mouse.click(a.x + a.width / 2 + 14, a.y);
  // It comes to lie over the other one
  await expect(page.locator(".fl-line.is-selected:last-child")).toHaveCount(1);
  await drag(page, { x: both.x, y: both.y - both.height / 2 - 26 }, done);
  await expect.poll(() => code(page)).toMatch(/a +-> done\nb +-> both/);
  await expect(page.locator(".fl-line:not(.is-leaving)")).toHaveCount(2);
});

test("leaves small shapes and short arrows to the hand that means them", async ({ page }) => {
  await open(page, 'start cart "Cart"\nstep pay "Pay"\nend done "Done"\n\ncart -> pay\npay -> done\n\nlayout {\n  cart  0,0\n  pay   0,120\n  done  0,240\n}\n');
  const [before, { x, y }] = [await code(page), await middle(page, "pay")];
  await page.mouse.move(x, y);
  while (Number.parseInt(await page.locator("#zoom-level").innerText()) > 50) await page.mouse.wheel(0, 60);
  const cart = await middle(page, "cart");
  // Beside the start of an arrow nothing is led back into the shape it comes from
  await drag(page, { x: cart.x, y: cart.y + cart.height / 2 + 6 }, { x: cart.x + 7, y: cart.y + cart.height / 2 + 6 });
  expect(await code(page)).toBe(before);
  // That moved the view
  const pay = await middle(page, "pay");
  // Down the arrow into the shape: its middle is the shape
  await page.mouse.move(pay.x, pay.y - pay.height / 2 - 12);
  await page.mouse.move(pay.x, pay.y - pay.height / 2 - 4, { steps: 3 });
  await expect(page.locator(".fl-end.is-hint.is-on")).toHaveCount(1);
  await page.mouse.click(pay.x, pay.y - pay.height / 2 - 4);
  await expect(page.locator(".fl-line.is-selected")).toHaveCount(1);
  await page.mouse.click(pay.x, pay.y);
  await expect(page.locator('.fl-node.is-selected[data-name="pay"]')).toHaveCount(1);
});

test("keeps a dot to go on from where arrows arrive on every side", async ({ page }) => {
  await open(page, 'step hub\nstep a\nstep b\nstep c\nstep d\nend done\n\na -> hub\nb -> hub\nc -> hub\nd -> hub\n\nlayout {\n  hub   0,0\n  a     -240,0\n  b     240,0\n  c     0,-168\n  d     0,168\n  done  240,168\n}\n');
  await pull(page, "hub", await middle(page, "done"));
  await expect.poll(() => code(page)).toContain("hub -> done");
  await expect(page.locator(".fl-line")).toHaveCount(5);
});

test("puts the end of an arrow back that is given up, or dropped on the ground", async ({ page }) => {
  await open(page, three);
  const [before, pay, at] = [await code(page), await middle(page, "pay"), await tip(page, 4)];
  for (const giveUp of [true, false]) {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(pay.x + 200, pay.y, { steps: 5 });
    await expect(page.locator(".fl-line.is-lifted")).toHaveCount(1);
    if (giveUp) await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(page.locator(".fl-line.is-selected:not(.is-lifted)")).toHaveCount(1);
    expect(await tip(page, 4)).toEqual(at);
    expect(await code(page)).toBe(before);
  }
  await expect(page.locator(".fl-node")).toHaveCount(3);
});

test("places a shape from the dock by a click and by a drag", async ({ page }) => {
  await open(page);
  const pay = await middle(page, "pay");
  const tools = page.getByRole("toolbar", { name: "Shapes" });
  await tools.getByRole("button", { name: "Choice" }).click();
  await page.mouse.move(pay.x, pay.y + 160, { steps: 4 });
  await page.mouse.click(pay.x, pay.y + 160);
  await page.keyboard.type("In stock?");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/choice\s+stock\s+"In stock\?"/);
  const store = (await tools.getByRole("button", { name: "Store" }).boundingBox())!;
  await drag(page, { x: store.x + store.width / 2, y: store.y + store.height / 2 }, { x: pay.x + 240, y: pay.y + 200 });
  await page.keyboard.type("Stock");
  // Leaving the text with Escape keeps it
  await page.keyboard.press("Escape");
  await expect.poll(() => code(page)).toMatch(/store\s+stock2\s+"Stock"/);
});

test("writes a flow from the keyboard alone", async ({ page }) => {
  await open(page, "");
  await page.locator("#viewport").focus();
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Cart");
  for (const text of ["Pay", "Ship"]) {
    await page.keyboard.press("Tab");
    await page.keyboard.type(text);
  }
  await page.keyboard.press("Enter");
  await expect(page.locator(".fl-node")).toHaveCount(3);
  await expect.poll(() => code(page)).toMatch(/cart -> pay\npay\s+-> ship/);
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(page.locator('.fl-node.is-selected[data-name="pay"]')).toBeVisible();
});

test("changes a shape and a connection from the bar", async ({ page }) => {
  await open(page);
  await page.locator('.fl-node[data-name="pay"]').click();
  const bar = page.locator("#ctx");
  await bar.getByRole("button", { name: "Choice" }).click();
  await expect.poll(() => code(page)).toMatch(/choice pay\s+"Pay"/);
  await bar.getByRole("button", { name: /service/i }).click();
  await page.getByRole("menuitem", { name: /^New service/ }).click();
  await page.keyboard.type("payments");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/service payments \{\n {2}choice pay/);
});

test("colors a connection by what its answer means, and takes the color off again", async ({ page }) => {
  await open(page, 'choice ok "In stock?"\nstep ship "Ship it"\nend sorry "Refund"\n\nok -> ship "plenty"\nok -> sorry "sold out"\n');
  // WebKit does not click text inside a drawing that is moved, so the pointer goes to where it is
  const label = page.locator(".fl-label", { hasText: "plenty" });
  const at = await label.evaluate(el => { const box = el.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; });
  await page.mouse.click(at.x, at.y);
  /** The colors of the two connectors, line and label: the one that is selected, then the other */
  const paint = () => page.evaluate(() => ["plenty", "sold out"].map(said => {
    const label = [...document.querySelectorAll(".fl-label")].find(el => el.textContent === said)!;
    return [getComputedStyle(label.parentElement!.querySelector(".fl-stroke")!).stroke, getComputedStyle(label).fill];
  }));
  const [, plain] = await paint();
  const good = page.locator("#ctx").getByRole("button", { name: "Good answer" });
  const bad = page.locator("#ctx").getByRole("button", { name: "Bad answer" });
  await good.click();
  await expect.poll(() => code(page)).toContain('ok -> ship pass "plenty"\nok -> sorry "sold out"');
  await expect(good).toHaveAttribute("aria-pressed", "true");
  await expect.poll(paint).toEqual([["rgb(26, 127, 55)", "rgb(26, 127, 55)"], plain]);
  await bad.click();
  await expect.poll(() => code(page)).toContain('ok -> ship fail "plenty"');
  await expect(good).toHaveAttribute("aria-pressed", "false");
  await expect.poll(paint).toEqual([["rgb(180, 35, 24)", "rgb(180, 35, 24)"], plain]);
  await bad.click();
  await expect.poll(() => code(page)).toContain('ok -> ship "plenty"');
  await expect(bad).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await paint())[0]).toEqual(plain);
});

test("colors an answer that says yes or no by itself", async ({ page }) => {
  await open(page, 'choice ok "In stock?"\nstep ship "Ship it"\nend sorry "Refund"\n\nok -> ship "예"\nok -> sorry "아니오"\n');
  const label = page.locator(".fl-label", { hasText: "아니오" });
  const strokes = () => page.evaluate(() => [...document.querySelectorAll(".fl-stroke")].map(el => getComputedStyle(el).stroke));
  await expect.poll(strokes).toEqual(["rgb(26, 127, 55)", "rgb(180, 35, 24)"]);
  const at = await label.evaluate(el => { const box = el.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; });
  await page.mouse.click(at.x, at.y);
  await expect(page.locator("#ctx").getByRole("button", { name: "Bad answer" })).toHaveAttribute("aria-pressed", "true");
  await page.locator("#ctx").getByRole("button", { name: "Good answer" }).click();
  await expect.poll(() => code(page)).toContain('ok -> sorry pass "아니오"');
  await page.keyboard.press("Escape");
  await expect.poll(strokes).toEqual(["rgb(26, 127, 55)", "rgb(26, 127, 55)"]);
});

test("shows what a plan changes with a band, and leaves green and red to the answers", async ({ page }) => {
  await open(page, 'choice ok "In stock?"\nstep ship "Ship it"\n+ end sorry "Refund"\n- step ask "Ask"\n\nok -> ship "yes"\n+ ok -> sorry "no"\n- ok -> ask\n');
  const paint = (key: string) => page.locator(`.fl-line[data-key*='"${key}"']`).evaluate(el => [getComputedStyle(el.querySelector(".fl-stroke")!).stroke, getComputedStyle(el.querySelector(".fl-label")!).fill]);
  const [pass, fail] = ["rgb(26, 127, 55)", "rgb(180, 35, 24)"];
  await expect.poll(() => paint("ship")).toEqual([pass, pass]);
  expect(await paint("sorry")).toEqual([fail, fail]);
  await expect(page.locator(`.fl-line[data-key*='"ask"'] .fl-badge circle`)).toHaveCount(1);
  await expect(page.locator(".fl-line .fl-badge circle")).toHaveCount(1);
  /** What each band goes around, and its color */
  const bands = () => page.locator(".fl-diff").evaluateAll(els => els.filter(el => el.getAttribute("d")).map(el => {
    const b = (el as SVGPathElement).getBBox();
    return { stroke: getComputedStyle(el).stroke, x: b.x, y: b.y, w: b.width, h: b.height };
  }));
  const around = async () => {
    const [band] = await bands();
    const s = await page.locator('.fl-node[data-name="sorry"]').evaluate(el => {
      const [x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(el.getAttribute("transform")!)!.slice(1).map(Number);
      const b = (el.querySelector(".fl-shape") as SVGPathElement).getBBox();
      return { right: x + b.width / 2, bottom: y + b.height / 2 };
    });
    return Math.max(Math.abs(band.x + band.w - s.right), Math.abs(band.y + band.h - s.bottom));
  };
  expect((await bands()).map(b => b.stroke)).toEqual(["rgb(37, 99, 235)"]);
  // The band goes along with the shape, also while it is in the hand
  const box = (await page.locator('.fl-node[data-name="sorry"]').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 130, box.y + box.height / 2 + 170, { steps: 8 });
  await expect.poll(around).toBeLessThan(1);
  await page.mouse.up();
  await expect.poll(around).toBeLessThan(1);
  await page.locator('[data-view="to-be"]').click();
  await expect.poll(bands).toEqual([]);
  await expect.poll(() => paint("sorry")).toEqual([fail, fail]);
  // Next to each other what is removed has a band as well, also on the card of the file
  await page.locator('[data-view="both"]').click();
  await expect.poll(async () => (await bands()).map(b => b.stroke)).toEqual(["rgb(124, 124, 128)", "rgb(37, 99, 235)"]);
  await page.locator("#workspace-open").click();
  await expect.poll(() => page.locator(".card .sk-diff").evaluateAll(els => els.filter(el => el.getAttribute("d")).map(el => getComputedStyle(el).stroke))).toEqual(["rgb(142, 142, 147)", "rgb(37, 99, 235)"]);
});

const planned = 'start cart "Cart is ready"\n- step pay "Pay by invoice"\n+ step pay "Pay by card"\n- step wait "Wait for the money"\nend done "Receipt"\n\ncart -> pay\npay -> wait\nwait -> done\n+ pay -> done\n';
const marks = async (page: Page) => (await code(page)).split("\n").filter(line => /^\s*[-+] /.test(line)).map(line => line.trim().replace(/\s+/g, " "));
const seen = (page: Page) => page.evaluate(() => [...document.querySelectorAll<SVGElement>(".fl-node:not(.is-leaving)")].map(node => node.dataset.name).sort());

test("marks what is edited in a plan and keeps the flow as it is", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Plan a change: as is and to be" }).click();
  await expect(page.locator('[data-view="changes"]')).toHaveAttribute("aria-pressed", "true");
  const pay = await middle(page, "pay");
  await page.mouse.dblclick(pay.x, pay.y);
  await page.keyboard.type("Pay by card");
  await page.keyboard.press("Enter");
  await expect.poll(() => marks(page)).toEqual(['- step pay "Pay"', '+ step pay "Pay by card"']);
  await page.keyboard.press("Tab");
  await page.keyboard.type("Ship");
  await page.keyboard.press("Enter");
  await expect.poll(() => marks(page)).toContain('+ step ship "Ship"');
  await page.locator('.fl-node[data-name="done"]').click();
  await page.keyboard.press("Delete");
  await expect.poll(() => marks(page)).toContain('- end done "Receipt"');
  await expect(page.locator('.fl-node[data-name="done"]')).toHaveAttribute("data-change", "removed");
  const views = page.getByRole("toolbar", { name: "Versions" });
  await views.getByRole("button", { name: "As is" }).click();
  await expect.poll(() => seen(page)).toEqual(["cart", "done", "pay"]);
  await expect(page.locator('.fl-node[data-name="pay"]')).toHaveText("Pay");
  await views.getByRole("button", { name: "To be" }).click();
  await expect.poll(() => seen(page)).toEqual(["cart", "pay", "ship"]);
  await expect(page.locator('.fl-node[data-name="pay"]')).toHaveText("Pay by card");
});

/** The shape as it is, in the drawing that shows both versions, for a selector */
const asIs = (name: string) => `${name}\\a as-is`;

test("shows the two versions next to each other, and edits each as the version it is", async ({ page }) => {
  await open(page, planned, "both");
  await expect(page.locator('[data-view="both"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".fl-node")).toHaveCount(7);
  await expect(page.locator("#content")).toContainText("As is");
  await expect(page.locator("#content")).toContainText("To be");
  const before = await marks(page);
  const write = async (name: string, text: string) => {
    const at = await middle(page, name);
    await page.mouse.dblclick(at.x, at.y);
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
  };
  // To be, it is part of the plan
  await write("cart", "Paid at once");
  await expect.poll(() => marks(page)).toEqual(['- start cart "Cart is ready"', '+ start cart "Paid at once"', ...before]);
  await expect(page.locator(`.fl-node[data-name="${asIs("cart")}"]`)).toHaveText("Cart is ready");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Ship");
  await page.keyboard.press("Enter");
  await expect.poll(() => marks(page)).toContain('+ step ship "Ship"');
  await expect(page.locator(`.fl-node[data-name="${asIs("ship")}"]`)).toHaveCount(0);
  // As is, it is in both wherever the two are the same
  await write(asIs("done"), "Bill");
  await expect.poll(() => code(page)).toContain('\nend done "Bill"');
  await expect(page.locator('.fl-node[data-name="done"]')).toHaveText("Bill");
  await page.keyboard.press("Delete");
  await expect(page.locator('.fl-node[data-name^="done"]')).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator('.fl-node[data-name^="done"]')).toHaveCount(2);
  await expect(page.locator(`.fl-node.is-selected[data-name="${asIs("done")}"]`)).toBeVisible();
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.locator('[data-view="both"]')).toHaveAttribute("aria-pressed", "true");
});

test("moves a shape in both versions, and leaves the one under the hand where it is", async ({ page }) => {
  await open(page, planned, "both");
  for (const [here, there] of [["cart", asIs("cart")], [asIs("cart"), "cart"]]) {
    const [from, other, end] = [await middle(page, here), await middle(page, there), await middle(page, here.replace("cart", "done"))];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 50, { steps: 8 });
    // On the grid, and so not quite as far
    await expect.poll(async () => Math.abs((await middle(page, there)).y - other.y - 50)).toBeLessThan(12);
    const held = await middle(page, here);
    expect(Math.hypot(held.x - from.x - 20, held.y - from.y - 50)).toBeLessThan(2);
    await page.mouse.up();
    const rest = await middle(page, here.replace("cart", "done"));
    expect([rest.x, rest.y].map(Math.round)).toEqual([end.x, end.y].map(Math.round));
  }
  expect(await marks(page)).toEqual(planned.split("\n").filter(line => /^[-+]/.test(line)));
});

test("keeps connections, selections and new shapes in one of two versions", async ({ page }) => {
  await open(page, flow, "both");
  const before = await code(page);
  await pull(page, asIs("cart"), await middle(page, "done"));
  await expect(page.locator("#toast")).toHaveText("A connection joins two shapes of one version");
  expect(await code(page)).toBe(before);
  await page.locator(`.fl-node[data-name="${asIs("cart")}"]`).click();
  const selected = () => page.evaluate(() => [...document.querySelectorAll<SVGElement>(".fl-node.is-selected")].map(node => node.dataset.name!.replace("\nas-is", " as is")).sort());
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(selected).toEqual(["cart as is", "done as is", "pay as is"]);
  await page.locator('.fl-node[data-name="pay"]').click({ modifiers: ["Shift"] });
  await expect.poll(selected).toEqual(["pay"]);
  await page.keyboard.press("Escape");
  // Right under the upper one it belongs to that, also where the lower one is close
  for (const [name, text] of [[asIs("pay"), "Pack"], ["cart", "Send"]]) {
    const at = await middle(page, name);
    await page.mouse.dblclick(at.x, at.y + at.height / 2 + 45);
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
    await expect.poll(() => code(page)).toContain(`"${text}"`);
    await page.keyboard.press("Escape");
  }
  expect(await marks(page)).toEqual(['+ step send "Send"']);
  await expect(page.locator('.fl-node[data-name^="pack"]')).toHaveCount(2);
});

test("gives each of two versions its own advice, and brings them together again with Fit", async ({ page }) => {
  await open(page, `${flow.replace("pay -> done", "- pay -> done")}+ cart -> done\n`, "both");
  // Advice waits until the drawing rests. As is, Pay leads to the receipt
  await expect(page.locator('.fl-node[data-name="pay"] .fl-flag')).toHaveCount(1);
  await expect(page.locator(`.fl-node[data-name="${asIs("pay")}"] .fl-flag`)).toHaveCount(0);
  const note = page.locator("#ctx .ctx-note");
  await page.locator('.fl-node[data-name="pay"]').click();
  await expect(note).toHaveText("Connect it to the next shape, or make it an end");
  await page.locator(`.fl-node[data-name="${asIs("pay")}"]`).click();
  await expect(note).toBeHidden();
  const apart = async () => {
    const [one, two] = [await middle(page, asIs("cart")), await middle(page, "cart")];
    return Math.round(((two.y - one.y) / one.width) * 100);
  };
  const before = await apart();
  const done = await middle(page, asIs("done"));
  await drag(page, done, { x: done.x, y: done.y + 200 });
  await expect.poll(apart).toBeGreaterThan(before + 50);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => code(page)).not.toContain("layout {");
  await page.locator("#zoom-fit").click();
  await expect.poll(apart).toBe(before);
});

test("keeps two versions in view as the hand adds to them", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, flow, "both");
  const { y } = await middle(page, "cart");
  for (const [down, text] of [[0, "Pack"], [130, "Ship"]] as const) {
    await page.mouse.dblclick(1390, y + down);
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
    await expect.poll(() => code(page)).toContain(`"${text}"`);
    // The view goes to its new place in 280 ms
    await page.waitForTimeout(400);
  }
  // The view keeps 44 px free on both sides; the box of the selected shape counts its outline too
  await expect.poll(async () => {
    const board = (await page.locator("#viewport").boundingBox())!;
    const boxes = await Promise.all((await page.locator(".fl-node .fl-shape").all()).map(async node => (await node.boundingBox())!));
    return Math.min(...boxes.map(box => Math.min(box.x - board.x, board.x + board.width - box.x - box.width)));
  }).toBeGreaterThan(30);
});

test("takes a change back, finishes the plan and undoes that", async ({ page }) => {
  await open(page, planned);
  await page.locator('.fl-node[data-name="pay"]').click();
  await page.locator("#ctx").getByRole("button", { name: "Back to as is" }).click();
  await expect.poll(() => marks(page)).toEqual(['- step wait "Wait for the money"', "+ pay -> done"]);
  const plan = await code(page);
  await page.getByRole("button", { name: "Finish the plan" }).click();
  await page.getByRole("menuitem", { name: /^To be becomes the flow/ }).click();
  await expect.poll(() => marks(page)).toEqual([]);
  expect(await code(page)).not.toContain("wait");
  await expect(page.locator("#views")).toBeHidden();
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => code(page)).toBe(plan);
  await expect(page.locator("#views")).toBeVisible();
});

test("does not finish a plan while the text has an error, and knows a plan that opens with one", async ({ page }) => {
  await open(page, `${planned}pay -> nowhere\n`);
  await expect(page.locator("#views")).toBeVisible();
  await expect(page.getByRole("button", { name: "Finish the plan" })).toBeDisabled();
  await page.locator("#plan").click();
  await expect(page.locator("#plan-menu")).toBeHidden();
});

test("lets go of a connection when the view changes, for another one has its place there", async ({ page }) => {
  await open(page, 'start a\nend b\n- a -> b "old"\na -> b "kept"\n', "changes");
  const before = await code(page);
  // Playwright's own click misses text in a moved SVG in WebKit
  const at = await page.locator(".fl-label", { hasText: "old" }).evaluate(label => { const r = label.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(at.x, at.y);
  await expect(page.locator(".fl-line.is-selected")).toHaveCount(1);
  await page.locator('[data-view="to-be"]').click();
  await expect(page.locator(".fl-line")).toHaveCount(1);
  await page.keyboard.press("Delete");
  expect(await code(page)).toBe(before);
});

test("keeps the name of a shape that is there as is", async ({ page }) => {
  await open(page, "step step1\n", "changes");
  const step = await middle(page, "step1");
  await page.mouse.dblclick(step.x, step.y);
  await page.keyboard.type("Pay by card");
  await page.keyboard.press("Enter");
  await expect.poll(() => marks(page)).toEqual(["- step step1", '+ step step1 "Pay by card"']);
});

test("says when nothing is in the version that is shown", async ({ page }) => {
  await open(page, "+ step a\n", "as-is");
  await expect(page.locator("#empty-view")).toBeVisible();
});

/** A service with a size of its own, larger than its two shapes need, and a shape next to it */
const sized = 'service shop {\n  start cart "Cart"\n  step pay "Pay"\n}\nend done "Done"\n\ncart -> pay\npay -> done\n\nlayout {\n  service shop  -66,-90 360,240\n  cart  0,0\n  pay   180,0\n  done  420,0\n}\n';
/** The edges of a service's area, and a place on it without a shape */
async function area(page: Page, name = "shop") {
  // Without the stroke, which is wider on what is selected
  const [l, t, r, b] = await page.locator(`.fl-service[data-service="${name}"] .fl-area`).evaluate((el: SVGRectElement) => {
    const { a, d, e, f } = el.getScreenCTM()!;
    return [e, f, e + el.width.baseVal.value * a, f + el.height.baseVal.value * d].map(Math.round);
  });
  return { l, t, r, b, x: l + (r - l) * 0.8, y: b - 10 };
}

test("moves the area of a service with its shapes, by the mouse and by the keys", async ({ page }) => {
  await open(page, sized.replace("  service shop  -66,-90 360,240\n", ""));
  const at = await area(page);
  await drag(page, { x: at.r - 8, y: at.t + 8 }, { x: at.r - 8, y: at.t + 128 });
  await expect(page.locator('.fl-service.is-selected[data-service="shop"]')).toBeVisible();
  const places = async () => [...(await code(page)).matchAll(/(cart|pay|done) +(-?\d+),(-?\d+)/g)].map(m => [m[1], Number(m[2]), Number(m[3])]);
  await expect.poll(async () => (await places())[0][2]).toBeGreaterThan(80);
  const [cart, pay, done] = await places();
  expect([cart[1], pay[1], pay[2], done]).toEqual([0, 180, cart[2], ["done", 420, 0]]);
  // It is still close around its shapes
  expect(await code(page)).not.toContain("service shop  ");
  await page.keyboard.press("ArrowRight");
  await expect.poll(places).toEqual([["cart", 12, cart[2]], ["pay", 192, cart[2]], done]);
});

test("resizes an area by its corner: no smaller than its shapes, and what it covers comes in", async ({ page }) => {
  await open(page, sized);
  let at = await area(page);
  await page.mouse.click(at.x, at.y);
  await expect(page.locator(".fl-sizer.is-on")).toBeVisible();
  // Under the hand the corner is where the hand is
  await page.mouse.move(at.r, at.b);
  await page.mouse.down();
  await page.mouse.move(at.r + 37, at.b + 23, { steps: 5 });
  await expect.poll(async () => { const now = await area(page); return [now.l, now.t, now.r - at.r, now.b - at.b]; }).toEqual([at.l, at.t, 37, 23]);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect.poll(() => code(page)).toContain("service shop  -66,-90 360,240");
  await expect.poll(() => area(page)).toEqual(at);
  await drag(page, { x: at.r, y: at.b }, { x: at.l, y: at.t });
  await expect.poll(() => code(page)).toContain("service shop  -66,-90 324,132");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toContain("service shop  -66,-90 360,240");
  // Past the shape next to it
  const done = await middle(page, "done");
  at = await area(page);
  await drag(page, { x: at.r, y: (at.t + at.b) / 2 }, { x: done.x + done.width, y: at.b });
  await expect.poll(() => code(page)).toMatch(/end +done +"Done"\n\}/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => code(page)).toBe(sized);
});

test("takes hold of the edge of a selected area, not of the dots of the shape beside it", async ({ page }) => {
  await open(page, sized.replace("  service shop  -66,-90 360,240\n", ""));
  const [at, pay] = [await area(page), await middle(page, "pay")];
  await page.mouse.click(at.r - 8, at.t + 8);
  await expect(page.locator(".fl-sizer.is-on")).toBeVisible();
  await page.mouse.move(pay.x, pay.y, { steps: 3 });
  await drag(page, { x: at.r, y: pay.y }, { x: at.r + 60, y: pay.y });
  await expect.poll(() => code(page)).toMatch(/service shop +-66,/);
  await expect(page.locator(".fl-node")).toHaveCount(3);
});

test("reaches an area that lies on a larger one, and keeps a shape in it until it is taken off it", async ({ page }) => {
  await open(page, 'service small {\n  step a "One"\n}\nservice large {\n  step b "Two"\n}\n\nlayout {\n  service large  -198,-150 720,420\n  a  0,0\n  b  360,0\n}\n');
  const small = await area(page, "small");
  await page.mouse.click(small.r - 8, small.t + 8);
  await expect(page.locator('.fl-service.is-selected[data-service="small"]')).toBeVisible();
  const a = await middle(page, "a");
  await drag(page, a, { x: a.x + 16, y: a.y + 14 });
  await expect.poll(() => code(page)).toMatch(/ a +12,12\n/);
  expect(await code(page)).toMatch(/service small \{\n +step a "One"\n\}/);
  await drag(page, await middle(page, "a"), { x: a.x + 40, y: small.b + 60 });
  await expect.poll(() => code(page)).toMatch(/service small \{\n\}\nservice large \{\n +step b "Two"\n +step a "One"\n\}/);
});

test("deletes a service in a plan once, and brings it back", async ({ page }) => {
  await open(page, sized, "changes");
  const at = await area(page);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press("Delete");
  await expect.poll(async () => (await marks(page)).slice(0, 2)).toEqual(['- start cart "Cart"', '- step pay "Pay"']);
  const plan = await code(page);
  const gone = await area(page);
  await page.mouse.click(gone.r - 8, gone.t + 8);
  await page.keyboard.press("Delete");
  expect(await code(page)).toBe(plan);
  await page.locator("#ctx").getByRole("button", { name: "Back to as is" }).click();
  await expect.poll(() => marks(page)).toEqual([]);
});

test("keeps the size of an area while shapes move in it, leave it and come back", async ({ page }) => {
  await open(page, sized);
  const at = await area(page);
  const out = { x: at.l + 60, y: at.b + 40 };
  await drag(page, await middle(page, "pay"), { x: at.x - 40, y: at.b - 60 });
  await expect.poll(() => area(page)).toEqual(at);
  // Close to it, but not on it
  for (const name of ["pay", "cart"]) await drag(page, await middle(page, name), out);
  await expect.poll(() => code(page)).toContain("service shop {\n}\n");
  await expect.poll(() => area(page)).toEqual(at);
  await drag(page, await middle(page, "cart"), { x: at.x, y: at.y - 40 });
  await expect.poll(() => code(page)).toMatch(/service shop \{\n +start +cart +"Cart"\n\}/);
});

test("renames, fits and removes an area from its bar, and deletes it with its shapes", async ({ page }) => {
  await open(page, sized);
  const at = await area(page);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press("Enter");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("store");
  await page.keyboard.press("Enter");
  await expect.poll(() => code(page)).toMatch(/^service store \{[^]*service store +-66,-90 360,240/);
  const bar = page.locator("#ctx");
  await bar.getByRole("button", { name: "Fit to its shapes" }).click();
  await expect.poll(() => code(page)).not.toContain("360,240");
  await expect(bar.getByRole("button", { name: "Fit to its shapes" })).toBeHidden();
  await bar.getByRole("button", { name: "Remove the area, keep its shapes" }).click();
  await expect(page.locator(".fl-service")).toHaveCount(0);
  await expect(page.locator(".fl-node")).toHaveCount(3);
  expect(await code(page)).not.toContain("service");
  await page.keyboard.press("ControlOrMeta+z");
  const back = await area(page, "store");
  await page.mouse.click(back.l + 30, back.t + 6);
  await page.keyboard.press("Backspace");
  await expect(page.locator(".fl-node")).toHaveCount(1);
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".fl-node")).toHaveCount(3);
  await expect(page.locator(".fl-service")).toHaveCount(1);
});

test("keeps the flowchart after a reload and exports it", async ({ page }) => {
  await open(page);
  const pay = await middle(page, "pay");
  await drag(page, pay, { x: pay.x, y: pay.y + 120 });
  await expect.poll(() => code(page)).toContain("layout {");
  await expect(page.locator("#save-status")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.locator("#document-name")).toHaveText("Orders");
  await expect.poll(() => code(page)).toContain("layout {");
  await page.locator("#download").click();
  const svg = page.waitForEvent("download");
  await page.locator('[data-export="plain"]').click();
  expect(readFileSync((await (await svg).path())!, "utf8")).toContain("Cart is ready");
  await page.locator("#download").click();
  const png = page.waitForEvent("download");
  await page.locator('[data-export="png"]').click();
  expect((await png).suggestedFilename()).toBe("Orders.png");
});

test("keeps every control on a 375px screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, 'service payments_and_refunds {\n- step pay "Pay"\n+ step pay "Pay by card"\n}\nend done "Receipt"\n\npay -> done\n');
  await page.locator('.fl-node[data-name="pay"]').click();
  await expect(page.locator("#ctx")).toBeVisible();
  const outside = await page.evaluate(() => [...document.querySelectorAll("header button, header a, .views button, .docks button, #ctx button")]
    .filter(el => el.getClientRects().length).filter(el => { const r = el.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; }).map(el => el.id || el.textContent));
  expect(outside).toEqual([]);
  await page.locator("#workspace-open").click();
  await expect.poll(async () => { const box = (await page.locator(".hub-box").boundingBox())!; return [box.x, Math.round(box.x + box.width)]; }).toEqual([10, 365]);
  await card(page, "Orders").hover();
  await card(page, "Orders").getByRole("button", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Orders and refunds ".repeat(6));
  await page.keyboard.press("Enter");
  await page.locator('#files-menu [data-file] [data-do="remove"]').click();
  const undo = (await page.locator("#toast button").boundingBox())!;
  expect(undo.x + undo.width).toBeLessThan(365);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
