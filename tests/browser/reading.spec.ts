import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { encode, pack } from "../../playground/share.ts";

const refund = readFileSync(new URL("../../examples/refund.flow", import.meta.url), "utf8");
const order = readFileSync(new URL("../../examples/order.erd", import.meta.url), "utf8");
const link = async (more: Record<string, unknown> = {}) => `/playground/flow/#flow:${await pack({ v: 1, title: "Refund", source: refund, direction: "right", ...more })}`;
// The drawing of the view before fades out beside the new one for a moment
const shape = (page: Page, name: string) => page.locator(`.fl-node:not(.is-leaving)[data-name="${name}"]`);
const code = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".cm-line")].map((line) => line.textContent).join("\n"));
const stored = (page: Page) => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("resin.flow.")).sort());
const titles = async (page: Page) => (await stored(page)).filter(([k]) => k.startsWith("resin.flow.file.")).map(([, v]) => (JSON.parse(v) as { title: string }).title).sort();
const editCopy = (page: Page) => page.getByRole("button", { name: "Edit a copy", exact: true });

test.beforeEach(async ({ context }) => {
  await context.route(/^https:/, (route) => route.abort());
});
/** Open a flowchart that is only for reading, in a frame of a document */
async function read(page: Page, more: Record<string, unknown> = {}) {
  await page.setViewportSize({ width: 710, height: 480 });
  await page.goto(await link({ reading: true, ...more }));
  await expect(editCopy(page)).toBeVisible();
  await expect(shape(page, "asked")).toBeVisible();
}

test("shows all of a flowchart for reading, between its views and the zoom", async ({ page }) => {
  await read(page);
  for (const gone of [".pane-source", "#editor-show", "#workspace-open", ".tools", "#direction", "#plan-more", "#keys"]) await expect(page.locator(gone)).toBeHidden();
  const edge = async (selector: string) => (await page.locator(selector).boundingBox())!;
  for (const view of ["both", "changes", "to-be", "as-is"]) {
    await page.locator(`[data-view="${view}"]`).click();
    const [views, docks, board] = [await edge(".views"), await edge(".zoom"), await edge("#viewport")];
    await expect.poll(async () => {
      const drawn = await page.locator(".fl-node:not(.is-leaving), .fl-service:not(.is-leaving)").evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
      return drawn.every(([l, t, r, b]) => l >= board.x && t >= views.y + views.height && r <= board.x + board.width && b <= docks.y);
    }, view).toBe(true);
  }
});

test("steps through the changes of a flowchart for reading, and changes nothing", async ({ page }) => {
  await read(page);
  const [text, before] = [await code(page), await stored(page)];
  const place = () => shape(page, "check").getAttribute("style");
  const at = await place();
  await page.keyboard.press("n");
  await expect(page.locator("#change-count")).toHaveText("1 of 13");
  await page.getByRole("button", { name: "Next change" }).click();
  await expect(page.locator("#change-count")).toHaveText("2 of 13");
  await page.keyboard.press("Shift+N");
  await expect(page.locator("#change-count")).toHaveText("1 of 13");

  // A click selects a shape, and a drag of it moves the board
  await shape(page, "check").click();
  await expect(shape(page, "check")).toHaveClass(/is-selected/);
  await expect(page.locator(".ctx-note")).toHaveText("Was Look the order up");
  await expect(page.locator(".ctx-row")).toBeHidden();
  const [from, other] = [(await shape(page, "check").boundingBox())!, (await shape(page, "pay").boundingBox())!];
  await page.mouse.move(from.x + 10, from.y + 5);
  await page.mouse.down();
  await page.mouse.move(from.x + 50, from.y + 45, { steps: 4 });
  await page.mouse.up();
  const moved = (await shape(page, "pay").boundingBox())!;
  expect([Math.round(moved.x - other.x), Math.round(moved.y - other.y)]).toEqual([40, 40]);
  expect(await place()).toBe(at);

  await shape(page, "check").dblclick();
  await page.locator("#viewport").dblclick({ position: { x: 60, y: 380 } });
  await expect(page.locator(".writer:visible")).toHaveCount(0);
  await shape(page, "check").click();
  for (const key of ["Delete", "Backspace", "Enter", "Tab", "3", "ArrowRight", "ControlOrMeta+d", "ControlOrMeta+z", "ControlOrMeta+a", "ControlOrMeta+\\", "?"]) {
    await page.locator("#viewport").focus();
    await page.keyboard.press(key);
  }
  await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", 'step more "More"');
    const event = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: clipboardData });
    document.dispatchEvent(event);
  });
  await page.locator('[data-view="both"]').click();
  await expect(shape(page, "asked")).toBeVisible();
  await expect(page.locator(".pane-source")).toBeHidden();
  await expect(page.locator("#shortcuts")).toBeHidden();
  expect(await code(page)).toBe(text);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await stored(page)).toEqual(before);
});

test("folds and opens the services of a flowchart for reading, and keeps nothing of it", async ({ page }) => {
  await read(page, { lanes: true, source: "service shop {\n  start asked\n  step ship\n}\nservice bank {\n  step pay\n}\nasked -> pay\npay -> ship\n" });
  const before = await stored(page);
  const card = (service: string) => page.locator(`.fl-node.is-card:not(.is-leaving)[data-name="service \`${service}\`"]`);
  await expect(page.locator("#lanes")).toBeHidden();
  await page.locator("#fold").click();
  await expect(card("shop")).toBeVisible();
  await expect(card("bank")).toBeVisible();
  // A press opens one, and the bar has only what folds it again
  await card("shop").click();
  await expect(shape(page, "ship")).toBeVisible();
  await expect(page.locator("#ctx button:visible")).toHaveText("Fold");
  await page.locator("#ctx button:visible").click();
  await page.locator("#viewport").focus();
  await page.keyboard.press("Enter");
  await expect(shape(page, "ship")).toBeVisible();
  await shape(page, "ship").dblclick();
  await expect(page.locator(".writer:visible")).toHaveCount(0);
  await expect(page.locator("#toast")).not.toContainText("to draw");
  await page.locator("#fold").click();
  await expect(card("bank")).toHaveCount(0);
  await shape(page, "ship").click();
  await expect(page.locator("#ctx")).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await stored(page)).toEqual(before);

  // Neither when it gets another name
  await page.locator("#fold").click();
  await page.locator(".kinds a[aria-current]").click();
  const mine = page.locator("#files-menu .card").filter({ has: page.getByRole("button", { name: "Refund", exact: true }) });
  await mine.hover();
  await mine.getByRole("button", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Money back");
  await page.keyboard.press("Enter");
  await expect.poll(() => titles(page)).toEqual(["Money back"]);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const settings = (all: [string, string][]) => all.filter(([k]) => k.startsWith("resin.flow.file.")).map(([, v]) => ({ ...JSON.parse(v), title: "" }));
  expect(settings(await stored(page))).toEqual(settings(before));
});

test("keeps a flowchart for reading apart from the files of one's own", async ({ page }) => {
  await page.goto(await link());
  await expect(page.locator("#document-name")).toHaveText("Refund");
  await expect(editCopy(page)).toBeHidden();
  await page.goto("about:blank");
  await read(page);
  expect(await titles(page)).toEqual(["Refund", "Refund 2"]);
  // Again, and once more: its address goes on being the link
  await page.reload();
  await expect(editCopy(page)).toBeVisible();
  await page.goto("about:blank");
  await read(page);
  expect(await titles(page)).toEqual(["Refund", "Refund 2"]);
  // The link that is not for reading opens the file that can be edited
  await page.goto("about:blank");
  await page.goto(await link());
  await expect(page.locator("#document-name")).toBeVisible();
  await expect(editCopy(page)).toBeHidden();
  expect(await titles(page)).toEqual(["Refund", "Refund 2"]);
});

test("makes a file of one's own from a flowchart for reading", async ({ page }) => {
  await read(page, { view: "both" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await editCopy(page).click();
  await expect(editCopy(page)).toBeHidden();
  await expect(page.locator("#document-name")).toHaveText("Refund copy");
  await expect(page.locator(".pane-source")).toBeVisible();
  await expect(page.locator('[data-view="both"]')).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).hash).toBe("");
  await page.locator('[data-view="changes"]').click();
  await shape(page, "asked").click();
  await page.keyboard.press("Delete");
  await expect.poll(() => code(page)).toContain("- start  asked");
  await expect.poll(() => titles(page)).toEqual(["Refund", "Refund copy"]);
  await page.goto("about:blank");
  await read(page, { view: "both" });
  expect(await code(page)).not.toContain("- start");
});

test("copies a link for reading a flowchart from the Export menu", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test read the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(await link({ view: "as-is" }));
  await expect(shape(page, "asked")).toBeVisible();
  await page.locator("#download").click();
  await page.getByRole("menuitem", { name: /Copy reading link/ }).click();
  await expect(page.locator("#toast")).toHaveText("Reading link copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  await page.goto("about:blank");
  await page.goto(copied);
  await expect(editCopy(page)).toBeVisible();
  await expect(page.locator('[data-view="as-is"]')).toHaveAttribute("aria-pressed", "true");
});

const pages = [
  { name: "an ERD", address: async () => `/playground/${await encode({ code: order, columns: "all", audit: "collapse", edges: "angular", related: null })}`, drawn: "#content .rz-t", dark: '[data-variant="dark"]' },
  { name: "a flowchart", address: link, drawn: ".fl-node", dark: '[data-export="dark"]' },
];
for (const { name, address, drawn, dark } of pages) {
  test(`copies ${name} as an image`, async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium lets a test read the clipboard");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(await address());
    await expect(page.locator(drawn).first()).toBeVisible();
    await page.locator("#download").click();
    await page.getByRole("menuitem").first().click();
    await expect(page.locator("#toast")).toHaveText("Image copied");
    await expect(page.locator("#download-menu")).toBeHidden();
    // The size and the color of the corner, of what was copied and of the drawing in the theme of the page
    const corner = (source: string) => page.evaluate(async (source) => {
      const blob = source ? new Blob([source], { type: "image/svg+xml" }) : await (await navigator.clipboard.read())[0].getType("image/png");
      const image = new Image();
      image.src = URL.createObjectURL(blob);
      await image.decode();
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return { width: image.width, height: image.height, color: [...context.getImageData(2, 2, 1, 1).data] };
    }, source);
    const image = await corner("");
    const download = page.waitForEvent("download");
    await page.locator("#download").click();
    await page.locator(dark).click();
    const svg = await corner(readFileSync(await (await download).path(), "utf8"));
    expect(image).toEqual({ width: Math.round(svg.width * 2), height: Math.round(svg.height * 2), color: svg.color });
    expect(image.color[3]).toBe(255);
  });

  test(`says where to go when the browser does not copy ${name} as an image`, async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { write: () => Promise.reject(new DOMException("blocked", "NotAllowedError")) } }));
    await page.goto(await address());
    await expect(page.locator(drawn).first()).toBeVisible();
    await page.locator("#download").click();
    await page.getByRole("menuitem", { name: /Copy image/ }).click();
    await expect(page.locator("#toast")).toHaveText("This browser did not allow copying the image. Use PNG image instead.");
  });
}
