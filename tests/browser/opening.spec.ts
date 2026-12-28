import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route(/https:\/\/(fonts\.(googleapis|gstatic)|api\.github)\.com\//, route => route.abort());
});
const name = (page: Page) => page.locator("#document-name");
const menu = (page: Page) => page.locator("#files-menu");

async function drop(page: Page, target: string, files: [string, string, string?][]) {
  const dataTransfer = await page.evaluateHandle(files => {
    const data = new DataTransfer();
    for (const [name, text, type] of files) data.items.add(new File([text], name, { type }));
    return data;
  }, files);
  await page.locator(target).dispatchEvent("dragover", { dataTransfer });
  await expect(page.locator(target)).toHaveClass(/is-over/);
  await page.locator(target).dispatchEvent("drop", { dataTransfer });
  await expect(page.locator(target)).not.toHaveClass(/is-over/);
}

test("opens each chosen flowchart as a new file and shows the last, even with errors", async ({ page }) => {
  await page.goto("/playground/flow/");
  await name(page).click();
  const chooser = page.waitForEvent("filechooser");
  await menu(page).getByRole("button", { name: "Open a file" }).click();
  await (await chooser).setFiles([
    { name: "Orders.txt", mimeType: "text/plain", buffer: Buffer.from('step pay "Pay"') },
    { name: "Returns.flow", mimeType: "", buffer: Buffer.from("ask -> missing") },
  ]);
  await expect(name(page)).toHaveText("Returns");
  await expect(menu(page)).toBeHidden();
  await expect(page.locator("#problem-count")).toHaveAttribute("data-state", "error");
  await expect(page.locator(".cm-content")).toHaveText("ask -> missing");
  await page.reload();
  await expect(name(page)).toHaveText("Returns");
  await name(page).click();
  await menu(page).getByRole("button", { name: "Orders", exact: true }).click();
  await expect(page.locator('.fl-node[data-name="pay"]')).toBeVisible();
});

test("drops files on the board and on the cards without replacing the open flowchart", async ({ page }) => {
  await page.goto("/playground/flow/");
  await expect(name(page)).toHaveText("Checkout");
  await drop(page, "#viewport", [["Orders.flow", 'step pay "Pay"'], ["Receipt.flow", 'end done "Done"']]);
  await expect(name(page)).toHaveText("Receipt");
  await expect(page.locator('.fl-node[data-name="done"]')).toBeVisible();
  await name(page).click();
  await drop(page, "#files-menu", [["Orders.flow", 'step ship "Ship"']]);
  await expect(page.locator('.fl-node[data-name="ship"]')).toBeVisible();
  await name(page).click();
  await expect(menu(page).locator(".card[data-file]")).toHaveCount(4);
  await menu(page).getByRole("button", { name: "Orders", exact: true }).click();
  await expect(page.locator('.fl-node[data-name="pay"]')).toBeVisible();
});

test("refuses other diagrams, images and oversized files and leaves the board alone", async ({ page }) => {
  await page.goto("/playground/flow/");
  await name(page).click();
  await drop(page, "#files-menu", [["Orders.erd", "table orders {}", "text/plain"]]);
  await expect(page.locator("#toast")).toContainText(".flow");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#file-pick").setInputFiles({ name: "Huge.flow", mimeType: "text/plain", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.locator("#toast")).toContainText("10 MB");
  await drop(page, "#viewport", [["Orders.png", "image", "image/png"]]);
  await expect(page.locator("#toast")).toContainText(".flow");
  await expect(name(page)).toHaveText("Checkout");
  await name(page).click();
  await expect(menu(page).locator(".card[data-file]")).toHaveCount(1);
});

for (const [kind, path] of [["ERD", "/playground/"], ["flowchart", "/playground/flow/"]]) {
  test(`renames the open ${kind} in the header without delaying a single click`, async ({ page }) => {
    await page.goto(path);
    const button = page.locator("#workspace-open");
    const field = page.locator(".corner-file").getByRole("textbox", { name: "Name" });
    await name(page).click();
    expect(await button.getAttribute("aria-expanded")).toBe("true");
    await page.keyboard.press("Escape");
    await name(page).dblclick({ delay: 70 });
    await expect(field).toBeFocused();
    await expect(menu(page)).toBeHidden();
    await page.keyboard.insertText("주문 처리");
    await field.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    await field.dispatchEvent("keydown", { key: "Enter", keyCode: 229 });
    await expect(field).toBeFocused();
    await expect(name(page)).toHaveText("주문 처리");
    await field.press("Enter");
    await expect(button).toBeFocused();
    await button.press("F2");
    await field.fill("Refunds");
    await field.press("Escape");
    await expect(name(page)).toHaveText("주문 처리");
    await button.press("F2");
    await field.fill("  ");
    await field.press("Enter");
    await expect(name(page)).toHaveText("주문 처리");
    await button.press("F2");
    const long = "Orders".repeat(20);
    await field.fill(long);
    await page.locator("#theme").focus();
    await expect(field).toBeHidden();
    await expect(name(page)).toHaveText(long);
    await expect(page.locator("#save-status")).toHaveText("Saved locally");
    await page.reload();
    await expect(name(page)).toHaveText(long);
    await button.click();
    await expect(menu(page).locator('[aria-current] ~ .card-name')).toHaveText(long);
  });
}

const shortcuts = (page: Page) => page.getByRole("region", { name: "Keyboard shortcuts" });
const help = (page: Page) => page.getByRole("button", { name: "Keyboard shortcuts" });

test("shows the board keys, closes before clearing the selection and leaves question marks in text", async ({ page }) => {
  await page.goto("/playground/flow/");
  await expect(page.locator(".fl-node").first()).toBeVisible();
  await page.locator("#viewport").press("ArrowRight");
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(1);
  await page.keyboard.press("?");
  await expect(shortcuts(page)).toBeVisible();
  const mod = await page.evaluate(() => /Mac|iP(hone|ad|od)/.test(navigator.platform) ? "Cmd" : "Ctrl");
  await expect(shortcuts(page)).toContainText(mod + " + A");
  await expect(help(page)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(shortcuts(page)).toBeHidden();
  await expect(page.locator(".fl-node.is-selected")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await page.keyboard.press("?");
  await expect(page.locator(".fl-write textarea")).toHaveValue("?");
  await expect(shortcuts(page)).toBeHidden();
  await page.keyboard.press("Enter");
  await page.locator(".cm-content").click();
  await page.keyboard.press("?");
  await expect(shortcuts(page)).toBeHidden();
  await page.locator("#workspace-open").press("F2");
  await page.keyboard.press("?");
  await expect(page.locator(".corner-file input")).toHaveValue("?");
  await expect(shortcuts(page)).toBeHidden();
});

test("keeps shortcuts on a narrow board and off a phone", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 520 });
  await page.goto("/playground/flow/");
  await expect(help(page)).toBeVisible();
  await help(page).click();
  const panel = (await shortcuts(page).boundingBox())!;
  const board = (await page.locator("#viewport").boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(board.x);
  expect(panel.x + panel.width).toBeLessThanOrEqual(board.x + board.width);
  expect(panel.y).toBeGreaterThan(52);
  expect(panel.y + panel.height).toBeLessThan((await help(page).boundingBox())!.y);
  await page.locator("#viewport").click({ position: { x: 40, y: 100 } });
  await expect(shortcuts(page)).toBeHidden();
  await page.keyboard.press("?");
  await expect(shortcuts(page)).toBeFocused();
  await page.keyboard.press("End");
  await expect.poll(() => shortcuts(page).evaluate(panel => panel.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press("?");
  await expect(shortcuts(page)).toBeHidden();
  await help(page).click();
  await page.setViewportSize({ width: 375, height: 740 });
  await expect(help(page)).toBeHidden();
  await page.keyboard.press("?");
  await expect(shortcuts(page)).toBeHidden();
  await page.setViewportSize({ width: 820, height: 740 });
  await expect(help(page)).toHaveAttribute("aria-expanded", "false");

  // The extra button should not wrap the docks before the tools get narrower.
  await page.locator("#editor-hide").click();
  for (const width of [878, 828]) {
    await page.setViewportSize({ width, height: 740 });
    expect((await help(page).boundingBox())!.y).toBe((await page.locator("#tools button").first().boundingBox())!.y);
  }
});
