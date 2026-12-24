// The playground app: an editor on the left, the diagram on the right, both kept in sync.
// Every change recompiles; errors show up as lint marks and in the problems list, and the diagram
// keeps the last valid drawing (dimmed) until the source compiles again.

import orderExample from "../examples/order.erd";
import shopExample from "../examples/shop.erd";
import { type CardPart, type Diagnostic, type Model, type SqlDdl, type SqlDialect, type SvgLook, type SvgResult, CARD_PARTS, SQL_DIALECTS, compile, diff, format, fromSql, looksLikeSql, parse, toSql } from "../src/index.ts";
import { Documents, type LocalDocument } from "./documents.ts";
import { AnalysisClient } from "./analysis-client.ts";
import { RenderClient } from "./render-client.ts";
import { fileName, readFile, saveFile, svgToPng } from "./files.ts";
import { Gallery, type Item } from "./gallery.ts";
import { Kinds } from "./kinds.ts";
import { asked, flowcharts } from "./others.ts";
import { key, picture } from "./picture.ts";
import { isDark, themeButton } from "./theme.ts";
import { createWorkspace } from "./workspace.ts";
import { drawing, relatedModel, relationPath, serviceModel, subset } from "./schema-tools.ts";
import { columnDetails, serviceDetails, sqlDetails, tableDetails } from "../viewer/details.ts";
import { type PasteConverter, createEditor } from "./editor.ts";
import { type SharedState, decode, encode } from "./share.ts";
import { showStars } from "./stars.ts";
import { installSelectList } from "./select-list.ts";

installSelectList();
import { Canvas, type MountedDrawing } from "../viewer/canvas.ts";
import { MOVE_MS } from "../viewer/view.ts";

const EXAMPLES: Record<string, string> = {
  order: orderExample,
  shop: shopExample,
  blank: 'table things "Start here" {\n  id    bigint       pk\n  name  varchar(100)\n}\n',
};
const PANEL_STORE = "resin.panel";

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const state: SharedState & { grid: boolean } = { code: EXAMPLES.order, columns: "all", audit: "collapse", edges: "angular", related: null, service: null, base: null, grid: true };
let storage: Pick<Storage, "getItem" | "setItem">;
try { storage = localStorage; } catch { storage = { getItem: () => null, setItem: () => { throw new Error("Storage unavailable"); } }; }
const documents = new Documents(storage, state);
const analyzer = new AnalysisClient();
const renderer = new RenderClient();
let mountedKey = "";
let currentDiagram: MountedDrawing | null = null;
let mountedModelKey = 0;
const mountedViews = new Map<string, MountedDrawing>();
function rememberView(key: string, value: MountedDrawing): void {
  if (value.nodes > 100_000) return;
  mountedViews.delete(key); mountedViews.set(key, value);
  let nodes = [...mountedViews.values()].reduce((sum, entry) => sum + entry.nodes, 0);
  while (nodes > 100_000 || mountedViews.size > 4) {
    const first = mountedViews.keys().next().value!;
    nodes -= mountedViews.get(first)!.nodes; mountedViews.delete(first);
  }
}
const exporter = new RenderClient();

/** The whole model, which the side panel and the column card describe */
let lastModel: Model | null = null;
/** What the canvas draws: the whole model, or a table and its neighbors */
let drawnModel: Model | null = null;
let popFrame = 0;
let renderSeq = 0;
let fitNext = true;

// ---- persistence ----

function save(): void {
  documents.update(state);
  const active = documents.activeInfo;
  // A reload must not reopen an older hash while compression is still debounced.
  if (history.state?.resinDocument !== active.id) history.replaceState({ resinDocument: active.id }, "");
  byId("document-name").textContent = active.title;
  showSaveStatus();
}
function showSaveStatus(): void {
  byId("save-status").textContent = documents.error ? "Not saved" : documents.pending ? "Saving…" : "Saved locally";
  byId("workspace-open").classList.toggle("is-unsaved", documents.error !== null);
  byId("save-error").textContent = documents.error ?? "";
  byId("save-error").hidden = documents.error === null;
}

documents.onChange = showSaveStatus;

let hashTimer = 0;
let hashGeneration = 0;
function scheduleHash(): void {
  hashGeneration++;
  clearTimeout(hashTimer);
  hashTimer = window.setTimeout(() => void writeHash(), 400);
}
async function writeHash(): Promise<boolean> {
  const generation = ++hashGeneration;
  clearTimeout(hashTimer);
  try {
    const hash = await encode({ code: state.code, columns: state.columns, audit: state.audit, edges: state.edges, ...(state.room ? { room: state.room } : {}), ...(state.layout ? { layout: state.layout } : {}), ...(state.hide?.length ? { hide: state.hide } : {}), related: state.related, service: state.service ?? null, base: state.base ?? null, view: state.view, reading: state.reading });
    if (generation !== hashGeneration) return false;
    if (location.hash !== hash) history.replaceState({ resinDocument: documents.activeInfo.id }, "", hash);
    return true;
  } catch {
    return false;
  }
}

// ---- toast ----

let toastTimer = 0;
// Below any pill floating under the header, so the message never covers it. A view change shows its
// pill after the toast went up, so the pills are watched while it is visible
function placeToast(): void {
  const el = byId("toast");
  const pills = [...document.querySelectorAll<HTMLElement>("#view-summary:not([hidden]), .float.related:not([hidden])")];
  el.style.top = pills.length ? `${Math.max(...pills.map((p) => p.getBoundingClientRect().bottom)) + 8}px` : "";
}
const pillWatch = new MutationObserver(() => { if (!byId("toast").hidden) placeToast(); });
queueMicrotask(() => { for (const p of document.querySelectorAll("#view-summary, .float.related")) pillWatch.observe(p, { attributes: true, attributeFilter: ["hidden"] }); });
function toast(message: string, action?: { label: string; run: () => void }): void {
  const el = byId("toast");
  el.textContent = message;
  if (action) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = action.label;
    b.addEventListener("click", () => {
      el.hidden = true;
      action.run();
    });
    el.append(b);
  }
  // Centered over the board, so an open editor does not sit under it
  const board = document.querySelector(".viewport")?.getBoundingClientRect();
  el.style.left = board && board.width ? `${board.left + board.width / 2}px` : "";
  placeToast();
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.hidden = true;
  }, action ? 6000 : Math.max(1800, 60 * message.length)); // a reason takes longer to read than "Link copied"
}

async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast("Copying is blocked in this browser");
  }
}

// ---- problems ----

let problems: Diagnostic[] = [];

// Lint findings are advice, so they wait behind a count in the status bar; the compiler's own
// problems open the list by themselves. Whether the findings are listed is remembered
const LINT_STORE = "resin.lint";
let lintFindings: Diagnostic[] = [];
let lintOpen = false;
try {
  lintOpen = localStorage.getItem(LINT_STORE) === "open";
} catch {
  /* start closed */
}

/** `name` in a message, set in code type */
function richText(el: HTMLElement, text: string): void {
  el.replaceChildren(
    ...text.split(/(`[^`]+`)/).map((part) => {
      if (!/^`[^`]+`$/.test(part)) return document.createTextNode(part);
      const c = document.createElement("code");
      c.textContent = part.slice(1, -1);
      return c;
    }),
  );
}

function showProblems(ds: Diagnostic[], findings: Diagnostic[] = []): void {
  problems = ds;
  lintFindings = findings;
  const errors = ds.filter((d) => d.severity === "error").length;
  const warnings = ds.length - errors;
  const count = byId("problem-count");
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  count.textContent = ds.length === 0 ? "No problems" : [errors && plural(errors, "error"), warnings && plural(warnings, "warning")].filter(Boolean).join(", ");
  count.dataset.state = errors ? "error" : warnings ? "warning" : "ok";
  // The island at the top of the canvas says the same, so problems show while the editor is folded
  const isle = byId("isle-problems");
  isle.textContent = count.textContent;
  isle.dataset.state = count.dataset.state;
  const lintCount = byId("lint-count");
  lintCount.textContent = plural(findings.length, "lint finding");
  lintCount.hidden = findings.length === 0;
  lintCount.setAttribute("aria-expanded", String(lintOpen));
  lintCount.classList.toggle("is-open", lintOpen);

  const shown = lintOpen ? [...ds, ...findings].sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col) : ds;
  const list = byId("problems");
  list.replaceChildren(
    ...shown.map((d) => {
      const li = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = `problem is-${d.rule ? "lint" : d.severity}`;
      const where = document.createElement("span");
      where.className = "problem-where";
      where.textContent = `${d.span.line}:${d.span.col}`;
      const text = document.createElement("span");
      text.className = "problem-text";
      richText(text, d.message);
      if (d.rule) {
        const rule = document.createElement("span");
        rule.className = "problem-rule";
        rule.textContent = d.rule;
        text.append(rule);
      }
      button.append(where, text);
      if (d.hint) {
        const hint = document.createElement("span");
        hint.className = "problem-hint";
        richText(hint, d.hint);
        button.append(hint);
      }
      button.addEventListener("click", () => editor.focusAt(d.span.line, d.span.col));
      li.append(button);
      return li;
    }),
  );
  list.hidden = shown.length === 0;
}

byId("lint-count").addEventListener("click", () => {
  lintOpen = !lintOpen;
  try {
    if (lintOpen) localStorage.setItem(LINT_STORE, "open");
    else localStorage.removeItem(LINT_STORE);
  } catch {
    /* the choice lasts for this visit */
  }
  showProblems(problems, lintFindings);
});

// ---- rendering ----

const viewport = byId("viewport");
const zoomLevel = byId("zoom-level");

// The canvas: the whiteboard under the SVG (its color and dot grid, light or dark with the page), pan
// and zoom, and focus. A press goes to the panel or the popover
const canvas = new Canvas(viewport, {
  onView: (animate) => {
    zoomLevel.textContent = `${Math.round(canvas.view.scale * 100)}%`;
    queueMicrotask(() => placeMinimapView());
    // The popover rides along with its row; after an animated move, place it again once settled
    if (!popFrame) popFrame = requestAnimationFrame(() => { popFrame = 0; placePop(); });
    if (animate) window.setTimeout(placePop, MOVE_MS + 20);
  },
  onTap: (hit) => {
    // A folded service's card: its header is the service, its rows are tables. An area's label is the service too
    if (hit.service && hit.rowTable) pickTable(hit.rowTable);
    else if (hit.service && hit.header) pickService(hit.service);
    else if (hit.table && hit.column) pickColumn(hit.table, hit.column);
    else if (hit.table && hit.header) pickTable(hit.table);
    else if (hit.table) {
      closePop();
      canvas.focus?.table(hit.table);
    } else {
      closePop();
      settleFocus();
    }
  },
});

// ---- details: the table panel and the column popover ----

const diagramPanel = byId("panel-diagram");
const inspector = byId("inspector");
const inspectorBody = byId("inspector-body");
const pop = byId("pop");
/** The table (or the service) in the side panel, and the column in the popover */
let inspected: string | null = null;
let inspectedService: string | null = null;
let popped: { table: string; column: string } | null = null;
let inspectorReturn: HTMLElement | null = null;
let navigationSeq = 0;

const rowEl = (table: string, column: string): SVGGElement | null => canvas.row(table, column);
/** What the side panel covers of the canvas */
const covered = (): number => (inspector.hidden ? 0 : inspector.offsetWidth);

/** With nothing picked, the table or service in the side panel keeps the focus; otherwise the focus clears */
function settleFocus(): void {
  if (inspected && !inspector.hidden) canvas.focusTable(inspected);
  else if (inspectedService && !inspector.hidden) canvas.focusService(inspectedService);
  else canvas.focus?.clear();
}

/** Bring a table (or the card its service is folded into) to the middle of what the side panel leaves visible */
function reveal(name: string, onlyIfCovered = false, animate = true): void {
  canvas.reveal(name, covered(), onlyIfCovered, animate);
}

/** Open a table in the side panel, focus it, and bring it into view */
async function openTable(name: string, animate = true): Promise<void> {
  const seq = ++navigationSeq;
  const table = lastModel?.tables.find((t) => t.name === name);
  if (!table) return;
  if (table.origin === "audit" && state.audit === "collapse") await setView({ audit: "expand" });
  // A table the related view leaves out: the view moves to it, so following references walks the schema
  if (state.related && drawnModel && !drawnModel.tables.some((t) => t.name === name)) {
    await setRelated({ table: name, steps: state.related.steps });
  }
  if (!state.related && drawnModel && !drawnModel.tables.some(t => t.name === name)) {
    state.view = {}; state.service = null; fitNext = true; save(); scheduleHash(); await render();
  }
  if (seq !== navigationSeq) return;
  closePop();
  showInspector(name);
  canvas.focusTable(name);
  reveal(name, false, animate);
  if (!animate) byId("inspector-close").focus();
}

/** Repeated header clicks keep the panel open; only its close button and Escape dismiss it. */
function pickTable(name: string): void {
  closePop();
  showInspector(name);
  canvas.focusTable(name);
  // The panel opens over the canvas: keep the table that was clicked in view
  reveal(name, true);
}

/** Where a service is drawn: its folded card, or its area's label */
const serviceEl = (name: string): Element | null => canvas.serviceElement(name);

/** A service's card header or area label on the diagram: the service panel */
function pickService(name: string): void {
  closePop();
  showService(name);
  canvas.focusService(name);
  revealEl(serviceEl(name));
}

/** Open a service in the side panel from a link, and bring it into view */
function openService(name: string, animate = true): void {
  ++navigationSeq;
  closePop();
  showService(name);
  canvas.focusService(name);
  revealEl(serviceEl(name), animate);
  if (!animate) byId("inspector-close").focus();
}

/** A reference picked in the service panel: its column where the drawing has it, otherwise the row of
 *  the folded service its table is in */
function pickReference(table: string, column: string, animate = true): void {
  const folded = rowEl(table, column) ? null : canvas.foldedRow(table);
  if (!folded) return void pickColumn(table, column, animate);
  ++navigationSeq;
  closePop();
  canvas.focus?.row(folded.card, folded.row);
  revealEl(rowEl(folded.card, folded.row), animate);
}

/** A column on the diagram (or in the panel): shows its popover, or closes it when it is already open */
async function pickColumn(table: string, column: string, animate = true): Promise<void> {
  const seq = ++navigationSeq;
  if (popped && popped.table === table && popped.column === column && !pop.hidden) {
    closePop();
    settleFocus();
    return;
  }
  // The panel always lists every column. Selecting a folded row first makes it visible, and a table
  // folded into a service around one service's view leaves that view
  if (!rowEl(table, column) && lastModel?.tables.find((t) => t.name === table)?.columns.some((c) => c.name === column)) {
    if (state.service && canvas.foldedRow(table)) state.service = null;
    await setView({ columns: "all" });
    if (seq !== navigationSeq) return;
  }
  canvas.focus?.row(table, column);
  showPop(table, column);
  if (!pop.hidden) revealRow(table, column, animate);
}

/** A column picked in the table panel: the panel opens its page, the diagram shows its row */
async function focusColumn(table: string, column: string, animate = true): Promise<void> {
  closePop();
  if (!rowEl(table, column) && lastModel?.tables.find((t) => t.name === table)?.columns.some((c) => c.name === column)) {
    if (state.service && canvas.foldedRow(table)) state.service = null;
    await setView({ columns: "all" });
  }
  canvas.focus?.row(table, column);
  revealRow(table, column, animate);
}

/** Where focus goes back to when the panel closes: what opened it */
function rememberReturn(): void {
  if (!inspector.hidden) return;
  const active = document.activeElement as HTMLElement | null;
  inspectorReturn = active?.closest("#palette") ? byId("find") : active;
}

function showInspector(name: string): void {
  const view = lastModel
    ? tableDetails(lastModel, name, openTable, focusColumn, openService, {
        related: (table) => void setRelated(state.related?.table === table ? null : { table, steps: state.related?.steps ?? 1 }),
        dialect: sqlDialect,
      })
    : null;
  if (!view) return closeInspector();
  rememberReturn();
  const activeColumn = inspectorBody.contains(document.activeElement) ? (document.activeElement as HTMLElement).closest<HTMLElement>("tr[data-c]")?.dataset.c : null;
  inspected = name;
  inspectedService = null;
  sqlOpen = false;
  setInspectorMode("table");
  inspectorBody.replaceChildren(view);
  byId("inspector-title").textContent = name;
  byId("inspector-related").setAttribute("aria-pressed", String(state.related?.table === name));
  inspector.hidden = false;
  diagramPanel.classList.add("has-inspector");
  markPicked();
  fitFloats();
  if (activeColumn) inspectorBody.querySelector<HTMLButtonElement>(`tr[data-c="${CSS.escape(activeColumn)}"] button`)?.focus();
}

function showService(name: string): void {
  const view = lastModel ? serviceDetails(lastModel, name, openTable, pickReference, openService) : null;
  if (!view) return closeInspector();
  rememberReturn();
  inspected = null;
  inspectedService = name;
  sqlOpen = false;
  setInspectorMode("service");
  inspectorBody.replaceChildren(view);
  byId("inspector-title").textContent = name;
  byId("inspector-related").setAttribute("aria-pressed", String(state.service === name));
  inspector.hidden = false;
  diagramPanel.classList.add("has-inspector");
  markPicked();
  fitFloats();
}

function closeInspector(): void {
  const restoreFocus = inspector.contains(document.activeElement);
  inspected = null;
  inspectedService = null;
  sqlOpen = false;
  inspector.hidden = true;
  diagramPanel.classList.remove("has-inspector");
  fitFloats();
  if (restoreFocus) {
    const target = inspectorReturn?.isConnected && inspectorReturn.getClientRects().length ? inspectorReturn : byId("find");
    target.focus();
  }
}

/** The panel shows a table, a service or the SQL: its label, its name and its buttons follow */
const sqlCopyHome = byId("sql-copy").parentElement!;
function setInspectorMode(mode: "table" | "service" | "sql"): void {
  byId("inspector-label").textContent = { table: "Table", service: "Service", sql: "SQL" }[mode];
  inspector.setAttribute("aria-label", { table: "Table details", service: "Service details", sql: "SQL" }[mode]);
  const related = byId("inspector-related");
  // A table says "show only these" on its relation map
  related.hidden = mode !== "service";
  byId("inspector-related-label").textContent = mode === "service" ? "Service only" : "Related only";
  related.title = mode === "service" ? "Show this service's tables, with the services they link to folded" : "Show this table and the tables it is joined to";
  byId("service-sql").hidden = mode !== "service";
  byId("sql-copy").hidden = mode !== "sql";
  // Back to the bar before the body is rebuilt, so the button outlives each SQL view
  sqlCopyHome.append(byId("sql-copy"));
  inspector.classList.toggle("is-sql", mode === "sql");
}

// ---- SQL in the side panel ----

const SQL_STORE = "resin.sql";
let sqlOpen = false;
let sqlDialect: SqlDialect = "postgres";
try {
  const saved = localStorage.getItem(SQL_STORE);
  if (saved && (SQL_DIALECTS as readonly string[]).includes(saved)) sqlDialect = saved as SqlDialect;
} catch {
  /* PostgreSQL */
}
let sqlService: string | null = null;

/** The DDL of the document as it is now, or null while it has errors */
function currentSql(): { model: Model | null; ddl: SqlDdl | null } {
  const model = compile(state.code).model;
  if (!model) return { model: null, ddl: null };
  if (sqlService && !model.services.some((s) => s.name === sqlService)) sqlService = null;
  return { model, ddl: toSql(model, { dialect: sqlDialect, service: sqlService ?? undefined }) };
}
const sqlFileName = () => `${fileName(documents.activeInfo.title)}${sqlService ? `.${sqlService}` : ""}.${sqlDialect}.sql`;

function showSql(): void {
  const { model, ddl } = currentSql();
  // Rebuilding the view keeps the keyboard where it was: on the database switch or the service
  const active = document.activeElement as HTMLElement | null;
  const refocus = inspectorBody.contains(active) ? (active?.tagName === "SELECT" ? "select" : active?.dataset.dialect ? `[data-dialect="${sqlDialect}"]` : null) : null;
  inspected = null;
  inspectedService = null;
  sqlOpen = true;
  setInspectorMode("sql");
  inspectorBody.replaceChildren(sqlDetails(model, ddl, sqlDialect, sqlService, (d) => {
    sqlDialect = d;
    try {
      localStorage.setItem(SQL_STORE, d);
    } catch {
      /* the choice lasts for this visit */
    }
    showSql();
  }, (s) => {
    sqlService = s;
    showSql();
  }));
  // Copy sits in the code block's top right corner
  const pre = inspectorBody.querySelector("pre");
  if (pre) pre.before(Object.assign(document.createElement("div"), { className: "sql-box" }));
  const box = inspectorBody.querySelector(".sql-box");
  if (box && pre) box.append(pre, byId("sql-copy"));
  byId("inspector-title").textContent = sqlFileName();
  inspector.hidden = false;
  diagramPanel.classList.add("has-inspector");
  markPicked();
  fitFloats();
  if (refocus) inspectorBody.querySelector<HTMLElement>(refocus)?.focus();
}

byId("sql-copy").addEventListener("click", () => {
  const { ddl } = currentSql();
  if (ddl) copy(ddl.sql, "SQL copied");
  else toast("Fix the errors first: SQL is written from a document without errors");
});

function showPop(table: string, column: string): void {
  const view = lastModel ? columnDetails(lastModel, table, column, openTable) : null;
  if (!view || !rowEl(table, column)) return closePop();
  popped = { table, column };
  pop.replaceChildren(view);
  pop.hidden = false;
  placePop();
  markPicked();
}

function closePop(): void {
  popped = null;
  pop.hidden = true;
  markPicked();
}

/** The column in the popover, marked in the panel's table too */
function markPicked(): void {
  for (const row of inspectorBody.querySelectorAll("tr.is-on")) row.classList.remove("is-on");
  if (popped && popped.table === inspected) inspectorBody.querySelector(`tr[data-c="${CSS.escape(popped.column)}"]`)?.classList.add("is-on");
}

/** Center a row in what the side panel leaves visible, unless it is already in plain view */
function revealRow(table: string, column: string, animate = true): void {
  revealEl(rowEl(table, column), animate);
}

/** Center a part of the drawing in what the side panel leaves visible, unless it is already in plain view */
function revealEl(row: Element | null, animate = true): void {
  canvas.revealElement(row, covered(), animate);
}

// ---- the side panel's width, and the canvas it leaves ----

const zoomFloat = viewport.querySelector<HTMLElement>(".float.zoom")!;
const viewFloat = viewport.querySelector<HTMLElement>(".float.view")!;
const relatedFloat = byId("related-pill");
const resizer = byId("inspector-resize");
const PANEL_MIN = 360;
let panelWidth = 560;
try {
  const saved = Number(localStorage.getItem(PANEL_STORE));
  if (saved >= PANEL_MIN) panelWidth = saved;
} catch {
  /* keep the default */
}

const panelMax = (): number => Math.max(PANEL_MIN, diagramPanel.clientWidth - 120);

/** The width goes on the two elements that use it, not on the panel: a variable on the panel would
 *  restyle the whole drawing on every move of a drag. CSS caps it at the canvas's own width */
function applyPanelWidth(): void {
  for (const el of [inspector, zoomFloat]) el.style.setProperty("--ins-w", `${panelWidth}px`);
  resizer.setAttribute("aria-valuenow", String(panelWidth));
  resizer.setAttribute("aria-valuemin", String(PANEL_MIN));
  resizer.setAttribute("aria-valuemax", String(Math.round(panelMax())));
  fitFloats();
  placePop();
}

/** Wide enough for its tables by default; at most what leaves a little canvas beside it */
function setPanelWidth(width: number, keep = false): void {
  panelWidth = Math.round(Math.min(panelMax(), Math.max(PANEL_MIN, width)));
  applyPanelWidth();
  if (!keep) return;
  try {
    localStorage.setItem(PANEL_STORE, String(panelWidth));
  } catch {
    /* the width lasts for this visit */
  }
}

/** With little canvas left beside the panel, the floating controls drop their labels */
function fitFloats(): void {
  const free = viewport.clientWidth - (inspector.hidden ? 0 : inspector.offsetWidth);
  const room = free < 350 ? "tight" : free < 520 ? "snug" : "";
  if ((diagramPanel.dataset.room ?? "") !== room) diagramPanel.dataset.room = room;
  // Names and loaded fonts change control widths even when the canvas stays the same size.
}

// The panel's left edge: drag it, or use the arrow keys when it has focus
resizer.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  resizer.setPointerCapture(e.pointerId);
  resizer.classList.add("is-dragging");
  document.body.classList.add("is-resizing");
  const startX = e.clientX;
  const startWidth = inspector.offsetWidth;
  const move = (m: PointerEvent) => setPanelWidth(startWidth + (startX - m.clientX));
  const up = () => {
    resizer.removeEventListener("pointermove", move);
    resizer.removeEventListener("pointerup", up);
    resizer.removeEventListener("pointercancel", up);
    resizer.classList.remove("is-dragging");
    document.body.classList.remove("is-resizing");
    setPanelWidth(panelWidth, true);
  };
  resizer.addEventListener("pointermove", move);
  resizer.addEventListener("pointerup", up);
  resizer.addEventListener("pointercancel", up);
});
resizer.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  setPanelWidth(panelWidth + (e.key === "ArrowLeft" ? 24 : -24), true);
});
// A double-click on the edge goes back to the default width
resizer.addEventListener("dblclick", () => setPanelWidth(560, true));
// A resized canvas changes what the panel covers: re-check the floating controls and the popover
new ResizeObserver(() => {
  fitFloats();
  placePop();
}).observe(viewport);
const controlResize = new ResizeObserver(fitFloats);
controlResize.observe(viewFloat);
controlResize.observe(relatedFloat);
applyPanelWidth();

/** Under its row, or above it when there is no room below; hidden while the row is out of view.
 *  It is placed with `translate`, so its entrance can grow it from the corner nearest the row */
function placePop(): void {
  if (!popped || pop.hidden) return;
  const row = rowEl(popped.table, popped.column);
  if (!row) return closePop();
  const area = diagramPanel.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  const right = area.width - (inspector.hidden ? 0 : inspector.offsetWidth) - 8;
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const left = Math.max(8, Math.min(r.left - area.left + 12, right - w));
  let top = r.bottom - area.top + 6;
  const above = top + h > area.height - 8 && r.top - area.top - h - 6 > 8;
  if (above) top = r.top - area.top - h - 6;
  const seen = r.bottom > area.top && r.top < area.bottom && r.right > area.left && r.left - area.left < right;
  pop.style.visibility = seen ? "" : "hidden";
  pop.style.transformOrigin = above ? "bottom left" : "top left";
  top = Math.max(8, Math.min(top, area.height - h - 8));
  pop.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
}

byId("inspector-close").addEventListener("click", () => {
  closeInspector();
  canvas.focus?.clear();
});

/** The canvas is light or dark with the page */
const canvasLook = (): SvgLook => (isDark() ? "dark" : "light");

function setStale(stale: boolean): void {
  byId("stale").hidden = !stale || !lastModel;
  viewport.classList.toggle("is-stale", stale && lastModel !== null);
}

function layoutStatus(message: string, busy = false): void {
  byId("layout-status").hidden = !message;
  byId("layout-message").textContent = message;
  byId("layout-cancel").hidden = !busy;
  byId("layout-retry").hidden = busy;
  viewport.setAttribute("aria-busy", String(busy));
}
byId("layout-cancel").addEventListener("click", () => { renderSeq++; analyzer.cancel(); renderer.cancel(); layoutStatus("Layout cancelled. Retry when ready."); setStale(true); });
byId("layout-retry").addEventListener("click", () => void render());
function modelForView(model: Model, current: SharedState): Model {
  let shown = model;
  if (current.related) shown = relatedModel(model, current.related.table, current.related.steps, current.view?.direction ?? "both");
  else if (current.service) shown = serviceModel(model, current.service);
  if (current.view?.path) {
    const path = relationPath(model, ...current.view.path);
    if (path) shown = subset(shown, new Set(path));
  }
  if (current.view?.services) shown = subset(shown, new Set(shown.tables.filter(t => !t.service || current.view!.services!.includes(t.service)).map(t => t.name)));
  if (current.view?.changesOnly && current.base != null) {
    const keep = new Set(model.tables.filter(t => t.change || t.columns.some(c => c.change)).map(t => t.name));
    for (const r of model.relations) if (r.change) { keep.add(r.parent); keep.add(r.child); }
    const changed = new Set(keep);
    for (const r of model.relations) if (changed.has(r.parent) || changed.has(r.child)) { keep.add(r.parent); keep.add(r.child); }
    shown = subset(shown, keep);
  }
  return shown;
}

async function render(): Promise<void> {
  const seq = ++renderSeq;
  renderer.cancel();
  layoutStatus("");
  try {
    layoutStatus("Reading the schema…", true);
    const result = await analyzer.analyze(state.code, state.base ?? null);
    if (seq !== renderSeq) return;
    editor.showDiagnostics([...result.diagnostics, ...result.findings]);
    showProblems(result.diagnostics, result.findings);
    if (!result.model) { layoutStatus(""); setStale(true); return; }
    canvas.setLook(isDark());
    const ink = canvas.drawOptions();
    const full = result.model;
    showCompare(result.changes);
    // The related view needs its table; when the table is renamed or removed, every table comes back
    if (state.related && !full.tables.some(t => t.name === state.related!.table)) {
      const legacy = full.tables.filter(t => t.label === state.related!.table);
      if (legacy.length === 1) state.related = { ...state.related, table: legacy[0].name };
    }
    if (state.related && !full.tables.some((t) => t.name === state.related!.table && (state.audit === "expand" || t.origin !== "audit"))) {
      state.related = null;
      save();
      scheduleHash();
    }
    // So does one service's view; and the Services level needs a service, or it is the names level
    if (state.service && !full.services.some((s) => s.name === state.service)) {
      state.service = null;
      save();
      scheduleHash();
    }
    byId("columns-services").hidden = full.services.length === 0;
    if (state.columns === "services" && full.services.length === 0) {
      state.columns = "none";
      syncControls();
      save();
      scheduleHash();
    }
    const key = JSON.stringify([result.modelKey, state.columns, state.audit, state.edges, state.room, state.layout, state.hide, state.related, state.service, state.view, ink.look, ink.stage]);
    if (key === mountedKey) {
      layoutStatus(""); setStale(false);
      if (fitNext) { canvas.view.fit(); fitNext = false; }
      return;
    }
    layoutStatus("Laying out the diagram…", true);
    const shown = modelForView(full, state);
    if (mountedModelKey !== result.modelKey) mountedViews.clear();
    const restored = mountedViews.get(key);
    const rendered = restored ?? await renderer.render(shown, {
      ...drawing(full, state),
      audit: state.audit,
      ...ink,
      edges: state.edges,
      room: state.room,
      direction: state.layout ?? "right",
      hide: state.hide,
      idPrefix: "pg-",
    });
    if (seq !== renderSeq) return; // a newer render has started
    layoutStatus("");
    lastModel = full;
    drawnModel = shown;
    const empty = shown.tables.length === 0;
    byId("empty").hidden = !empty;
    byId("empty").textContent = full.tables.length ? "No tables match this view. Use Reset view to see all tables." : "Add a table, or paste SQL, to see it here.";
    mountedViews.delete(key);
    if (currentDiagram && mountedModelKey === result.modelKey) rememberView(mountedKey, currentDiagram);
    currentDiagram = canvas.show(restored ?? (empty ? { ...(rendered as SvgResult), svg: "" } : rendered), fitNext);
    fitNext = false;
    mountedKey = key;
    mountedModelKey = result.modelKey;
    // Keep what was open, as long as it still exists
    if (inspected) showInspector(inspected);
    else if (inspectedService) showService(inspectedService);
    else if (sqlOpen) showSql();
    if (popped) showPop(popped.table, popped.column);
    if (popped) canvas.focus?.row(popped.table, popped.column);
    else settleFocus();
    // One service's view counts the tables it draws in full, not the ones folded around it
    const inFull = (t: Model["tables"][number]) => !state.service || !t.service || t.service === state.service;
    const counted = (m: Model) => m.tables.filter((t) => (state.audit === "expand" || t.origin !== "audit") && (m === full || inFull(t))).length;
    const tables = counted(full);
    const drawnInFull = new Set(shown.tables.filter(inFull).map((t) => t.name));
    const relations = shown.relations.filter((r) => (state.audit === "expand" || r.origin !== "audit") && (drawnInFull.has(r.parent) || drawnInFull.has(r.child))).length;
    const tablesText = counted(shown) !== tables ? `${counted(shown)} of ${tables} tables` : `${tables} ${tables === 1 ? "table" : "tables"}`;
    const services = full.services.length;
    byId("stats").textContent = empty ? "" : drawing(full, state).fold && !state.service ? `${services} ${services === 1 ? "service" : "services"}, ${tablesText}` : `${tablesText}, ${relations} ${relations === 1 ? "relation" : "relations"}`;
    const filters = [state.view?.path && `Path: ${state.view.path.join(" → ")}`, state.view?.services && "Service filter", state.view?.changesOnly && "Changed tables and neighbors", state.related && state.view?.direction && state.view.direction !== "both" && `${state.view.direction} references`].filter(Boolean);
    byId("view-summary").hidden = filters.length === 0;
    byId("view-summary-text").textContent = filters.join(" / ");
    showRelated(Math.max(0, counted(shown) - 1), shown.tables.some((t) => !inFull(t) || (t.service === null && (state.audit === "expand" || t.origin !== "audit"))));
    setStale(false);
  } catch (e) {
    if (seq !== renderSeq) return;
    if (e instanceof DOMException && e.name === "AbortError") return;
    layoutStatus(e instanceof Error ? e.message : "Layout failed. Please retry.");
    setStale(true);
  }
}

let renderTimer = 0;
function scheduleRender(): void {
  renderSeq++; // Invalidate pending work as soon as the document changes.
  analyzer.cancel();
  renderer.cancel();
  clearTimeout(renderTimer);
  renderTimer = window.setTimeout(render, 120);
}

// ---- controls ----

function syncControls(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-columns]")) b.setAttribute("aria-pressed", String(b.dataset.columns === state.columns));
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-steps]")) b.setAttribute("aria-pressed", String(Number(b.dataset.steps) === state.related?.steps));
  byId("inspector-related").setAttribute("aria-pressed", String(inspectedService ? state.service === inspectedService : state.related !== null && state.related.table === inspected));
  byId("grid-toggle").setAttribute("aria-pressed", String(state.grid));
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-edges]")) b.setAttribute("aria-pressed", String(b.dataset.edges === state.edges));
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-layout]")) b.setAttribute("aria-pressed", String(b.dataset.layout === (state.layout ?? "right")));
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-room]")) b.setAttribute("aria-pressed", String(b.dataset.room === (state.room ?? "comfy")));
  const hidden = new Set(state.hide ?? []);
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-part]")) b.setAttribute("aria-pressed", String(!hidden.has(b.dataset.part as CardPart)));
  canvas.setGrid(state.grid);
  const select = byId<HTMLSelectElement>("example");
  const match = Object.entries(EXAMPLES).find(([, text]) => text === state.code);
  select.value = match ? match[0] : "";
  // A document that is not an example shows its own name
  select.querySelector<HTMLOptionElement>('option[value=""]')!.textContent = `${fileName(documents.activeInfo.title)}.erd`;
}

function setView(change: Partial<Pick<typeof state, "columns" | "audit">>): Promise<void> {
  Object.assign(state, change);
  fitNext = true;
  syncControls();
  save();
  scheduleHash();
  return render();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-columns]"))
  b.addEventListener("click", () => {
    // Services is the whole schema by service: it leaves a view of a part
    if (b.dataset.columns === "services") Object.assign(state, { related: null, service: null });
    void setView({ columns: b.dataset.columns === "keys" || b.dataset.columns === "none" || b.dataset.columns === "services" ? b.dataset.columns : "all" });
  });

// ---- comparing with a base version ----

/** The line under the editor's header while a link compares this document with an older version */
function showCompare(changes: ReturnType<typeof diff>["changes"] | null): void {
  const bar = byId("compare-bar");
  bar.hidden = changes === null;
  if (!changes) return;
  const tables = changes.filter((c) => c.column === null);
  const count = (kind: string) => tables.filter((c) => c.kind === kind).length;
  // Short enough for the editor's width: only the kinds that happened, the noun once
  const parts = (["added", "changed", "removed"] as const).filter((k) => count(k)).map((k, i) => `${count(k)}${i ? "" : ` ${count(k) === 1 ? "table" : "tables"}`} ${k}`);
  const text = byId("compare-text");
  text.textContent = tables.length ? parts.join(", ") : "No changes since the base version";
  text.title = tables.length ? `Compared with the base version: ${parts.join(", ")}` : "";
}

byId("compare-stop").addEventListener("click", () => {
  state.base = null;
  fitNext = true;
  save();
  scheduleHash();
  void render();
});

// ---- related tables only ----

/** Draw only a table and its neighbors, or every table again. The layout changes, so the view fits */
function setRelated(related: SharedState["related"]): Promise<void> {
  state.related = related;
  if (related) state.service = null;
  fitNext = true;
  syncControls();
  save();
  scheduleHash();
  return render();
}

/** Draw only a service, with the services it links to folded, or every table again */
function setServiceOnly(service: string | null): Promise<void> {
  state.service = service;
  if (service) state.related = null;
  fitNext = true;
  syncControls();
  save();
  scheduleHash();
  return render();
}

/** The pill at the top of the canvas: what is shown, and the way back. `linked`: one service's view
 *  draws more than the service */
function showRelated(others: number, linked: boolean): void {
  const pill = byId("related-pill");
  const shown = state.related?.table ?? state.service ?? null;
  pill.hidden = shown === null;
  if (shown === null) return;
  // One service has no steps: it reaches as far as its references cross
  pill.querySelector<HTMLElement>(".seg")!.hidden = state.related === null;
  pill.setAttribute("aria-label", state.related ? "Related tables" : "One service");
  const name = document.createElement("b");
  name.textContent = shown;
  const long = document.createElement("span");
  long.className = "label-long";
  long.textContent = state.related
    ? others === 0 ? " joins no other table" : ` and ${others} related ${others === 1 ? "table" : "tables"}`
    : linked ? " and its neighbors" : " links to no other service";
  const short = document.createElement("span");
  short.className = "label-short";
  short.textContent = state.related ? ` +${others}` : "";
  byId("related-text").replaceChildren(name, long, short);
  fitFloats();
}

byId("inspector-related").addEventListener("click", () => {
  if (inspectedService) return void setServiceOnly(state.service === inspectedService ? null : inspectedService);
  if (!inspected) return;
  void setRelated(state.related?.table === inspected ? null : { table: inspected, steps: state.related?.steps ?? 1 });
});
byId("service-sql").addEventListener("click", () => {
  if (!inspectedService) return;
  sqlService = inspectedService;
  closePop();
  canvas.focus?.clear();
  showSql();
  inspectorBody.querySelector<HTMLElement>(`[data-dialect="${sqlDialect}"]`)?.focus();
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-steps]"))
  b.addEventListener("click", () => {
    if (state.related) void setRelated({ table: state.related.table, steps: b.dataset.steps === "2" ? 2 : 1 });
  });
byId("related-all").addEventListener("click", () => void (state.service ? setServiceOnly(null) : setRelated(null)));

// ---- find a table ----

// The palette searches table names first, then descriptions, then column names, and lists at most
// eight tables. Enter goes to the table as a click on its name does; Shift Enter shows it with its
// neighbors. Opened from the keyboard (Ctrl or Cmd + K) it lands at once; from the button it grows
const palette = byId("palette");
const paletteInput = byId<HTMLInputElement>("palette-input");
const paletteList = byId("palette-list");
const findButton = byId("find");
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);

interface Hit {
  table: string;
  description: string | null;
  /** Where the query matched, for the accent: in the name, or in a column named in `meta` */
  name: [number, number] | null;
  meta: string;
  column: [number, number] | null;
}
let hits: Hit[] = [];
let active = 0;
let paletteReturn: HTMLElement | null = null;

function search(query: string): Hit[] {
  if (!lastModel) return [];
  const q = query.trim().toLowerCase();
  const tables = lastModel.tables.filter((t) => state.audit === "expand" || t.origin !== "audit");
  const scored: { hit: Hit; score: number; order: number }[] = [];
  tables.forEach((t, order) => {
    const columns = `${t.columns.length} ${t.columns.length === 1 ? "column" : "columns"}`;
    if (!q) return scored.push({ hit: { table: t.name, description: t.description, name: null, meta: columns, column: null }, score: 0, order });
    const at = t.name.toLowerCase().indexOf(q);
    if (at >= 0) return scored.push({ hit: { table: t.name, description: t.description, name: [at, q.length], meta: columns, column: null }, score: at === 0 ? 0 : 1, order });
    if (t.description?.toLowerCase().includes(q)) return scored.push({ hit: { table: t.name, description: t.description, name: null, meta: columns, column: null }, score: 2, order });
    const c = t.columns.find((x) => x.name.toLowerCase().includes(q));
    if (c) {
      const meta = `column ${c.name}`;
      scored.push({ hit: { table: t.name, description: t.description, name: null, meta, column: [7 + c.name.toLowerCase().indexOf(q), q.length] }, score: 3, order });
    }
  });
  return scored.sort((a, b) => a.score - b.score || a.order - b.order).slice(0, 8).map((s) => s.hit);
}

/** Text with one stretch set in the accent */
function marked(text: string, at: [number, number] | null): Node[] {
  if (!at) return [document.createTextNode(text)];
  const b = document.createElement("b");
  b.textContent = text.slice(at[0], at[0] + at[1]);
  return [document.createTextNode(text.slice(0, at[0])), b, document.createTextNode(text.slice(at[0] + at[1]))];
}

function showHits(): void {
  hits = search(paletteInput.value);
  active = Math.min(active, Math.max(0, hits.length - 1));
  paletteList.replaceChildren(
    ...hits.map((h, i) => {
      const li = document.createElement("li");
      const row = document.createElement("button");
      row.type = "button";
      row.className = "pal-row";
      row.id = `pal-${i}`;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(i === active));
      row.tabIndex = -1;
      const name = document.createElement("span");
      name.className = "pal-name";
      name.append(...marked(h.table, h.name));
      const desc = document.createElement("span");
      desc.className = "pal-desc";
      desc.textContent = h.description ?? "";
      const meta = document.createElement("span");
      meta.className = "pal-meta";
      meta.append(...marked(h.meta, h.column));
      row.append(name, desc, meta);
      // A press, not the hover, picks: the hover only lights the row
      row.addEventListener("click", (e) => void choose(h.table, e.shiftKey, e.detail !== 0));
      li.append(row);
      return li;
    }),
  );
  byId("palette-empty").hidden = hits.length > 0;
  paletteInput.setAttribute("aria-activedescendant", hits.length ? `pal-${active}` : "");
}

function openPalette(animate: boolean): void {
  if (!palette.hidden) return paletteInput.focus();
  const activeElement = document.activeElement;
  // Safari does not focus buttons on pointer clicks.
  paletteReturn = activeElement instanceof HTMLElement && activeElement !== document.body ? activeElement : findButton;
  palette.classList.toggle("is-instant", !animate);
  palette.hidden = false;
  findButton.setAttribute("aria-expanded", "true");
  paletteInput.value = "";
  active = 0;
  showHits();
  paletteInput.focus();
}

function closePalette(returnFocus: boolean): void {
  if (palette.hidden) return;
  palette.hidden = true;
  findButton.setAttribute("aria-expanded", "false");
  if (returnFocus) paletteReturn?.focus();
}

async function choose(table: string, related: boolean, animate = false): Promise<void> {
  const returnTo = paletteReturn;
  closePalette(false);
  if (related) {
    await setRelated({ table, steps: state.related?.steps ?? 1 });
    showInspector(table);
    canvas.focusTable(table);
  } else await openTable(table, animate);
  inspectorReturn = returnTo;
  byId("inspector-close").focus();
}

findButton.addEventListener("click", () => (palette.hidden ? openPalette(true) : closePalette(true)));
paletteInput.addEventListener("input", () => {
  active = 0;
  showHits();
});
paletteInput.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!hits.length) return;
    active = (active + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length;
    for (const row of paletteList.querySelectorAll(".pal-row")) row.setAttribute("aria-selected", String(row.id === `pal-${active}`));
    paletteInput.setAttribute("aria-activedescendant", `pal-${active}`);
    byId(`pal-${active}`).scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (hits[active]) void choose(hits[active].table, e.shiftKey);
  } else if (e.key === "Escape") {
    // The palette is the innermost thing open: only it closes
    e.stopPropagation();
    closePalette(true);
  } else if (e.key === "Tab") closePalette(false);
});
// Like the download menu: nothing to lose, so a press anywhere else closes it
document.addEventListener("pointerdown", (e) => {
  if (!palette.hidden && !palette.contains(e.target as Node) && !findButton.contains(e.target as Node)) closePalette(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "k" || !(MAC ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
  e.preventDefault();
  openPalette(false);
});
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-edges]"))
  b.addEventListener("click", () => {
    // The layout stays the same, so the view does not move
    state.edges = b.dataset.edges === "curved" ? "curved" : "angular";
    syncControls();
    save();
    scheduleHash();
    render();
  });
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-layout]"))
  b.addEventListener("click", () => {
    // The cards move to new places, so the view fits them again
    state.layout = b.dataset.layout === "down" ? "down" : undefined;
    fitNext = true;
    syncControls();
    save();
    scheduleHash();
    render();
  });
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-room]"))
  b.addEventListener("click", () => {
    const room = b.dataset.room;
    state.room = room === "snug" || room === "tight" ? room : undefined;
    syncControls();
    save();
    scheduleHash();
    render();
  });
for (const b of document.querySelectorAll<HTMLButtonElement>("#view-pop [data-part]"))
  b.addEventListener("click", () => togglePart(b.dataset.part as CardPart));

// ---- the parts of a row ----

// A part left out of the cards narrows them, so the drawing is laid out again; the view stays where it is
function togglePart(part: CardPart): void {
  const hidden = new Set(state.hide ?? []);
  if (!hidden.delete(part)) hidden.add(part);
  // In the order of a row, so the link and the saved document do not depend on the order of the clicks
  state.hide = CARD_PARTS.filter((p) => hidden.has(p));
  syncControls();
  save();
  scheduleHash();
  render();
}
byId<HTMLSelectElement>("example").addEventListener("change", (e) => {
  const key = (e.target as HTMLSelectElement).value;
  if (!EXAMPLES[key]) return;
  startDocument(`${key}.erd`, EXAMPLES[key]);
});

byId("grid-toggle").addEventListener("click", () => {
  state.grid = !state.grid;
  syncControls();
  save();
});

byId("zoom-in").addEventListener("click", (e) => canvas.view.zoomBy(1.25, undefined, undefined, e.detail !== 0));
byId("zoom-out").addEventListener("click", (e) => canvas.view.zoomBy(0.8, undefined, undefined, e.detail !== 0));
byId("zoom-level").addEventListener("click", (e) => canvas.view.actualSize(e.detail !== 0));
byId("zoom-fit").addEventListener("click", (e) => canvas.view.fit(e.detail !== 0));

// ---- minimap: the cards in small, the visible part in amber; press or drag in it to move there ----
const minimap = byId("minimap");
const minimapCanvas = byId<HTMLCanvasElement>("minimap-canvas");
const minimapView = byId("minimap-view");
let minimapFit = { k: 1, ox: 0, oy: 0, x0: 0, y0: 0 };
// The cards in drawing coordinates, measured once per drawing; each move only redraws them
let minimapDragging = false;
let minimapCards: { x: number; y: number; w: number; h: number }[] = [];
function measureMinimap(): void {
  if (minimap.hidden) return;
  // The same drawing coordinates as the view's own x and y, so centering lands where the map points
  const vp = viewport.getBoundingClientRect();
  const { scale: s, x: vx, y: vy } = canvas.view;
  minimapCards = [...viewport.querySelectorAll<SVGGElement>("#content .rz-t, #content .rz-svc-head")].map((card) => {
    const r = card.getBoundingClientRect();
    return { x: (r.left - vp.left - vx) / s, y: (r.top - vp.top - vy) / s, w: r.width / s, h: r.height / s };
  });
  drawMinimap();
}
// The map frames the cards and the visible part together, so the amber frame stays inside it when
// the board is zoomed far out or panned away
function drawMinimap(): void {
  if (minimap.hidden) return;
  const dpr = devicePixelRatio || 1;
  const W = minimap.clientWidth, H = minimap.clientHeight;
  if (minimapCanvas.width !== W * dpr) { minimapCanvas.width = W * dpr; minimapCanvas.height = H * dpr; }
  const g = minimapCanvas.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const s = canvas.view.scale;
  const view = { x: -canvas.view.x / s, y: -canvas.view.y / s, w: viewport.clientWidth / s, h: viewport.clientHeight / s };
  // While dragging the frame holds still, or the map would chase the view it moves
  if (!minimapDragging) {
    const all = [...minimapCards, view];
    const x0 = Math.min(...all.map((b) => b.x)), y0 = Math.min(...all.map((b) => b.y));
    const x1 = Math.max(...all.map((b) => b.x + b.w)), y1 = Math.max(...all.map((b) => b.y + b.h));
    const pad = 10;
    const k = Math.min((W - pad * 2) / (x1 - x0 || 1), (H - pad * 2) / (y1 - y0 || 1));
    minimapFit = { k, ox: (W - (x1 - x0) * k) / 2, oy: (H - (y1 - y0) * k) / 2, x0, y0 };
  }
  const { k, x0, y0 } = minimapFit;
  g.fillStyle = getComputedStyle(minimap).getPropertyValue("--g-hair2").trim() || "rgba(128,128,128,.3)";
  for (const b of minimapCards) g.fillRect(minimapFit.ox + (b.x - x0) * k, minimapFit.oy + (b.y - y0) * k, Math.max(2, b.w * k), Math.max(2, b.h * k));
  Object.assign(minimapView.style, { left: `${minimapFit.ox + (view.x - x0) * k}px`, top: `${minimapFit.oy + (view.y - y0) * k}px`, width: `${view.w * k}px`, height: `${view.h * k}px` });
}
const placeMinimapView = drawMinimap;
function minimapGo(e: PointerEvent): void {
  const r = minimap.getBoundingClientRect();
  const { k, ox, oy } = minimapFit;
  canvas.view.centerOn(minimapFit.x0 + (e.clientX - r.left - ox) / k, minimapFit.y0 + (e.clientY - r.top - oy) / k, 0, false);
}
minimap.addEventListener("pointerdown", (e) => { e.stopPropagation(); minimapDragging = true; minimap.setPointerCapture(e.pointerId); minimapGo(e); });
minimap.addEventListener("lostpointercapture", () => { minimapDragging = false; drawMinimap(); });
minimap.addEventListener("pointermove", (e) => { if (minimapDragging) { e.stopPropagation(); minimapGo(e); } });
minimap.addEventListener("pointerup", () => { minimapDragging = false; drawMinimap(); });
byId("minimap-toggle").addEventListener("click", () => {
  minimap.hidden = !minimap.hidden;
  byId("minimap-toggle").setAttribute("aria-pressed", String(!minimap.hidden));
  measureMinimap();
});
new MutationObserver(() => requestAnimationFrame(measureMinimap)).observe(viewport, { childList: true, subtree: true });
byId("full-toggle").addEventListener("click", () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
});
document.addEventListener("fullscreenchange", () => {
  const on = Boolean(document.fullscreenElement), btn = byId("full-toggle"), label = on ? "Exit full screen" : "Full screen";
  btn.setAttribute("aria-pressed", String(on));
  btn.setAttribute("aria-label", label);
  btn.title = label;
  // arrows out to enter, arrows in to leave
  btn.querySelector("path")?.setAttribute("d", on ? "M4 14h6v6M20 10h-6V4M10 14l-6.5 6.5M14 10l6.5-6.5" : "M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5");
});
/** Keyboard actions never animate: the change lands at once */
function instantly(change: () => void): void {
  diagramPanel.classList.add("is-instant");
  change();
  void diagramPanel.offsetWidth; // apply the change while transitions are off
  diagramPanel.classList.remove("is-instant");
}

// Escape closes the innermost thing that is open: the popover, then the side panel
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  instantly(() => {
    if (!pop.hidden) closePop();
    else if (!inspector.hidden) closeInspector();
    else if (state.related) void setRelated(null);
    else if (state.service) void setServiceOnly(null);
    settleFocus();
  });
});

byId("share").addEventListener("click", async () => {
  if (!(await writeHash())) return toast("Could not create a link. Please try again");
  await copy(location.href, "Link copied");
});

/** Files are plain (graphite) by default: no background, so they sit on any page. Light and dark carry
 *  the whiteboard with them, the stage and its dot grid drawn into the file */
async function exportSvg(look: SvgLook): Promise<string | null> {
  // Export one snapshot of the current document and options, even while the canvas is laying out.
  const snapshot = { ...state, related: state.related ? { ...state.related } : null };
  const model = compile(snapshot.code).model;
  if (!model) {
    toast("Fix the errors before exporting the diagram");
    return null;
  }
  const base = snapshot.base !== null && snapshot.base !== undefined ? compile(snapshot.base).model : null;
  const full = base ? diff(base, model).model : model;
  const shown = modelForView(full, snapshot);
  try {
    const { svg } = await exporter.render(shown, { ...drawing(full, snapshot), audit: snapshot.audit, edges: snapshot.edges, room: snapshot.room, direction: snapshot.layout ?? "right", hide: snapshot.hide, look, standalone: true });
    return svg + "\n";
  } catch {
    toast("Could not export the diagram. Please try again");
    return null;
  }
}

byId("copy-svg").addEventListener("click", async () => {
  const svg = await exportSvg("graphite");
  if (svg) await copy(svg, "SVG copied");
});

async function download(look: SvgLook): Promise<void> {
  const svg = await exportSvg(look);
  if (!svg) return;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = look === "graphite" ? "schema.svg" : `schema.${look}.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Download menu: plain, or the whiteboard in its dark or light version
const downloadButton = byId("download");
const downloadMenu = byId("download-menu");
const variantItems = [...downloadMenu.querySelectorAll<HTMLButtonElement>("[data-variant]")];
/** Every item, for the arrow keys */
const menuItems = [...downloadMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
const lookOf = (variant: string): SvgLook => (variant === "plain" ? "graphite" : (variant as "dark" | "light"));
function setMenu(open: boolean, returnFocus = false): void {
  downloadMenu.hidden = !open;
  downloadButton.setAttribute("aria-expanded", String(open));
  if (open) menuItems[0].focus();
  else if (returnFocus) downloadButton.focus();
}
downloadButton.addEventListener("click", () => setMenu(Boolean(downloadMenu.hidden)));
for (const item of variantItems)
  item.addEventListener("click", () => {
    setMenu(false, true);
    download(lookOf(item.dataset.variant!));
  });
byId("download-sql").addEventListener("click", () => {
  setMenu(false);
  closePop();
  canvas.focus?.clear();
  if (inspector.hidden) inspectorReturn = downloadButton;
  showSql();
  inspectorBody.querySelector<HTMLElement>(`[data-dialect="${sqlDialect}"]`)?.focus();
});
downloadMenu.addEventListener("keydown", (e) => {
  const i = menuItems.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const next = e.key === "ArrowDown" ? i + 1 : Math.max(i, 0) - 1;
    menuItems[(next + menuItems.length) % menuItems.length].focus();
  } else if (e.key === "Escape") {
    e.stopPropagation();
    setMenu(false, true);
  } else if (e.key === "Tab") setMenu(false);
});
// A small menu with nothing to lose: a press anywhere else closes it
document.addEventListener("pointerdown", (e) => {
  if (!downloadMenu.hidden && !downloadButton.parentElement!.contains(e.target as Node)) setMenu(false);
});

// The canvas follows the theme
themeButton(byId("theme"), () => render());

// Splitter between the panes
const work = byId("work");
const splitter = byId("splitter");
splitter.addEventListener("pointerdown", (e) => {
  splitter.setPointerCapture(e.pointerId);
  const onMove = (m: PointerEvent) => {
    const r = work.getBoundingClientRect();
    const pct = Math.min(75, Math.max(20, ((m.clientX - r.left) / r.width) * 100));
    work.style.setProperty("--split", `${pct}%`);
  };
  const onUp = () => {
    splitter.removeEventListener("pointermove", onMove);
    splitter.removeEventListener("pointerup", onUp);
  };
  splitter.addEventListener("pointermove", onMove);
  splitter.addEventListener("pointerup", onUp);
});
splitter.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const current = parseFloat(getComputedStyle(work).getPropertyValue("--split")) || 42;
  const next = Math.min(75, Math.max(20, current + (e.key === "ArrowLeft" ? -2 : 2)));
  work.style.setProperty("--split", `${next}%`);
});

// Folding the source pane away, for a wide diagram. Remembered between visits
const EDITOR_STORE = "resin.editor";
const folded = () => work.classList.contains("is-folded");
function fold(hide: boolean, animate = true): void {
  if (state.reading && !hide) return;
  if (animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    work.classList.add("is-moving");
    window.setTimeout(() => work.classList.remove("is-moving"), 650);
  }
  // Focus inside the pane would be lost when it goes inert: hand it to the button that brings it back
  const hadFocus = byId("source").contains(document.activeElement);
  work.classList.toggle("is-folded", hide);
  byId("source").toggleAttribute("inert", hide);
  byId("editor-show").hidden = !hide || state.reading === true;
  if (hide && hadFocus) byId("editor-show").focus();
  // It is closed for a document that is only for reading, not by choice
  if (state.reading) return;
  try {
    if (hide) localStorage.setItem(EDITOR_STORE, "hidden");
    else localStorage.removeItem(EDITOR_STORE);
  } catch {
    /* the choice lasts for this visit */
  }
}
byId("editor-hide").addEventListener("click", () => fold(true));
byId("editor-show").addEventListener("click", () => {
  fold(false);
  editor.view.focus();
});
// From the keyboard the fold is instant: it is done often, and keyboard actions never animate
document.addEventListener("keydown", (e) => {
  if (e.key !== "\\" || !(e.metaKey || e.ctrlKey)) return;
  e.preventDefault();
  fold(!folded(), false);
  if (!folded()) editor.view.focus();
});
try {
  if (localStorage.getItem(EDITOR_STORE) === "hidden") fold(true, false);
} catch {
  /* start open */
}

byId("copy-source").addEventListener("click", () => copy(state.code, "Source copied"));

// ---- formatting ----

/** Lay the document out as `resin fmt` does: one step to undo, the cursor where it was */
function formatSource(): void {
  if (state.reading) return;
  let result;
  try {
    result = format(editor.getText());
  } catch {
    toast("Could not format this document");
    return;
  }
  if (result.text === null) toast("Fix the errors first: only a document that parses can be formatted");
  else if (result.text === editor.getText()) toast("Already formatted");
  else editor.reformat(result.text);
}
byId("format-source").addEventListener("click", () => {
  formatSource();
  editor.view.focus();
});
// Shift + Alt + F, as in most editors. `code`, not `key`: on a Mac, Option turns F into another letter
document.addEventListener("keydown", (e) => {
  if (e.code !== "KeyF" || !e.shiftKey || !e.altKey || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  formatSource();
});
// The status names the problems; clicking it goes to the first one
byId("isle-problems").addEventListener("click", () => {
  if (folded()) fold(false);
  byId("problem-count").click();
});
// The view options open from the dock, above it
const viewOpen = byId("view-open");
function setViewPop(open: boolean): void {
  viewFloat.hidden = !open;
  viewOpen.setAttribute("aria-expanded", String(open));
  if (open) {
    // Centered on the View button, kept inside the window
    const panel = viewFloat.offsetParent?.getBoundingClientRect(), b = viewOpen.getBoundingClientRect();
    if (panel) {
      const w = viewFloat.offsetWidth;
      const left = Math.max(12, Math.min(b.left + b.width / 2 - w / 2, innerWidth - w - 12)) - panel.left;
      // Fixed, so the diagram pane's clipping does not cut it where it overhangs the editor
      Object.assign(viewFloat.style, { position: "fixed", left: `${left + panel.left}px`, translate: "none", bottom: `${innerHeight - b.top + 10}px` });
    }
  }
}
viewOpen.addEventListener("click", () => setViewPop(Boolean(viewFloat.hidden)));
// Each segment in the View popover slides one pill under its pressed button
for (const seg of viewFloat.querySelectorAll<HTMLElement>(".seg")) {
  const ind = document.createElement("span");
  ind.className = "seg-ind";
  seg.prepend(ind);
  const place = () => {
    const on = seg.querySelector<HTMLElement>('button[aria-pressed="true"]:not([hidden])');
    if (ind.hidden !== !on) ind.hidden = !on;
    if (on) { ind.style.left = `${on.offsetLeft}px`; ind.style.width = `${on.offsetWidth}px`; }
  };
  for (const b of seg.querySelectorAll("button")) new MutationObserver(place).observe(b, { attributes: true, attributeFilter: ["aria-pressed", "hidden"] });
  new ResizeObserver(place).observe(seg);
}
document.addEventListener("pointerdown", (e) => {
  const t = e.target as Element;
  if (!viewFloat.hidden && !t.closest("#view-pop, #view-open")) setViewPop(false);
});
byId("dock-sql").addEventListener("click", () => byId("download-sql").click());
// The details panel sits at the right, or in the middle of the window. Remembered between visits
const PLACE_STORE = "resin.panel-place";
const placeButton = byId("inspector-place");
function place(centered: boolean): void {
  inspector.classList.toggle("is-centered", centered);
  placeButton.setAttribute("aria-pressed", String(centered));
  placeButton.title = centered ? "Dock the panel at the right" : "Center the panel";
  placeButton.setAttribute("aria-label", placeButton.title);
}
try { place(localStorage.getItem(PLACE_STORE) === "center"); } catch { /* the default place */ }
placeButton.addEventListener("click", () => {
  const centered = !inspector.classList.contains("is-centered");
  place(centered);
  try { localStorage.setItem(PLACE_STORE, centered ? "center" : "right"); } catch { /* lasts for this visit */ }
});
byId("problem-count").addEventListener("click", () => {
  if (problems.length) editor.focusAt(problems[0].span.line, problems[0].span.col);
});

// ---- pasting SQL ----

// The SQL line under the editor's header. Until the first conversion it says that pasting SQL
// converts it; after a paste it says what the paste became: how many tables, how many notes (the
// `%%` comments the conversion left, which it steps through) and Undo. Closing the hint, or using
// it once, keeps it closed on later visits
const SQL_HINT_STORE = "resin.sqlhint";
const sqlBar = byId("sql-bar");
const sqlText = byId("sql-text");
const sqlNotes = byId("sql-notes");
const sqlUndo = byId("sql-undo");
byId("sql-key").textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? "Cmd V" : "Ctrl V";

/** The last conversion: the document a plain paste would have left, the one it became, and its notes */
let conversion: { raw: string; converted: string; notes: string[] } | null = null;
let hintSeen = false;
try {
  hintSeen = localStorage.getItem(SQL_HINT_STORE) === "seen";
} catch {
  /* show the hint */
}
function rememberHint(): void {
  hintSeen = true;
  try {
    localStorage.setItem(SQL_HINT_STORE, "seen");
  } catch {
    /* the hint stays closed for this visit */
  }
}
sqlBar.hidden = hintSeen;

function closeSqlBar(): void {
  conversion = null;
  sqlBar.hidden = true;
}

function showConverted(tables: number, raw: string, converted: string, sql: string, result: ReturnType<typeof fromSql>): void {
  rememberHint();
  const notes = result.notes.map(n => `SQL ${n.line}:${n.col} - ${n.message}`);
  documents.imported({ sql, source: result.source, notes: result.notes });
  conversion = { raw, converted, notes };
  const count = document.createElement("b");
  count.textContent = `${tables} ${tables === 1 ? "table" : "tables"}`;
  sqlText.replaceChildren("Converted ", count, " from SQL");
  sqlNotes.textContent = `${notes.length} ${notes.length === 1 ? "note" : "notes"}`;
  sqlNotes.hidden = false;
  sqlNotes.textContent = notes.length ? `${notes.length} notes / Review` : "Review import";
  sqlNotes.title = "Review the original SQL and all conversion notes";
  sqlUndo.hidden = false;
  sqlBar.dataset.state = "done";
  sqlBar.hidden = false;
}

/** After the conversion, an undo back to the plain paste closes the line. Any other edit drops Undo,
 *  which would no longer undo the conversion, and the line stays while a note is left to go to */
function followSqlBar(text: string): void {
  if (!conversion || text === conversion.converted) return;
  if (text === conversion.raw) closeSqlBar();
  else sqlUndo.hidden = true;
}

sqlUndo.addEventListener("click", () => {
  editor.undo();
  editor.view.focus();
});
sqlNotes.addEventListener("click", () => workspace.show("Import"));
byId("sql-close").addEventListener("click", () => {
  rememberHint();
  closeSqlBar();
});

/** SQL DDL pasted into the editor comes in as resin. An empty editor or an example nobody has
 *  edited is a starting point, not work, so the SQL takes its place; into a document of one's own it
 *  goes where it was pasted, and references to tables already there point at them. One undo brings
 *  back the SQL as it was pasted */
function convertSql(pasted: string, doc: string, rest: string): ReturnType<PasteConverter> {
  if (!looksLikeSql(pasted)) return null;
  const whole = doc.trim() === "" || Object.values(EXAMPLES).includes(doc);
  const converted = fromSql(pasted, { known: whole ? [] : parse(rest).doc.tables.map((t) => t.name.text) });
  if (converted.tables === 0) {
    toast(converted.notes[0]?.message ?? "No tables found in this SQL");
    documents.imported({ sql: pasted, source: converted.source, notes: converted.notes });
    return null;
  }
  documents.checkpoint("Before SQL paste");
  const applied = (raw: string, after: string) => showConverted(converted.tables, raw, after, pasted, converted);
  if (whole || rest.trim() === "") {
    fitNext = true;
    return { text: converted.source, whole, applied };
  }
  // Into a document that has tables already: keep a blank line on either side
  return { text: `\n${converted.source}\n`, whole: false, applied };
}

// ---- boot ----

void showStars();

const cursorPos = byId("cursor-pos");
const editor = createEditor(
  byId("editor"),
  state.code,
  (text) => {
    state.code = text;
    // The file name follows the text: an edited example is untitled
    const match = Object.entries(EXAMPLES).find(([, example]) => example === text);
    byId<HTMLSelectElement>("example").value = match ? match[0] : "";
    followSqlBar(text);
    save();
    scheduleHash();
    scheduleRender();
  },
  (line, col) => {
    cursorPos.textContent = `Ln ${line}, Col ${col}`;
  },
  convertSql,
);

/** `service` was `group` for a day: rewrite that keyword in a saved document or an old link, at the
 *  places the parser points at, so a table or column called `group` stays as it is */
function upgrade(code: string): string {
  const spans = parse(code)
    .diagnostics.filter((d) => d.message === "`group` is now `service`")
    .map((d) => d.span);
  if (!spans.length) return code;
  const lines = code.split("\n");
  for (const { line, col, len } of spans) {
    const text = lines[line - 1];
    lines[line - 1] = text.slice(0, col - 1) + "service" + text.slice(col - 1 + len);
  }
  return lines.join("\n");
}

function upgraded(shared: Partial<typeof state> | null): Partial<typeof state> | null {
  if (!shared) return null;
  return { ...shared, ...(shared.code ? { code: upgrade(shared.code) } : {}), ...(shared.base ? { base: upgrade(shared.base) } : {}) };
}

const workspace = createWorkspace({
  documents, state: () => state, model: () => lastModel,
  open: openDocument,
  edit: source => { editor.setText(source); fitNext = true; },
  // A view from Explore or Compare replaces one service's view unless it brings its own; a rename keeps it
  view: next => { Object.assign(state, "view" in next || "related" in next ? { service: null } : {}, next); fitNext = true; syncControls(); save(); scheduleHash(); void render(); },
  notify: toast,
});
byId("view-reset").addEventListener("click", () => { state.view = {}; state.related = null; state.service = null; fitNext = true; save(); scheduleHash(); syncControls(); void render(); });
byId("explore-open").addEventListener("click", () => workspace.show("Explore"));
byId("edit-copy").addEventListener("click", () => {
  openDocument(documents.create(`${documents.activeInfo.title} copy`, { ...state, reading: false }));
});
byId("share-reading").addEventListener("click", async () => {
  const hash = await encode({ ...state, reading: true });
  await copy(`${location.href.split("#")[0]}${hash}`, "Reading link copied");
});
byId("download-source").addEventListener("click", () => saveFile(state.code, `${fileName(documents.activeInfo.title)}.erd`));
byId("download-png").addEventListener("click", async () => {
  const svg = await exportSvg(canvasLook());
  if (!svg) return;
  try {
    saveFile(await svgToPng(svg), `${fileName(documents.activeInfo.title)}.png`, "image/png");
  } catch { toast("Could not create the PNG. Try SVG instead."); }
});
function syncReading(): void {
  byId("edit-copy").hidden = !state.reading;
  byId("workspace-open").hidden = state.reading === true;
  if (state.reading) fold(true, false);
  byId("editor-show").hidden = !folded() || state.reading === true;
}
function openDocument(document: LocalDocument): void {
  const { reading } = state;
  Object.assign(state, { base: null, related: null, service: null, view: {}, reading: false, hide: [] }, upgraded(document.state));
  editor.resetText(state.code);
  closeSqlBar(); closeInspector(); closePop(); fitNext = true;
  syncControls(); syncReading(); save(); scheduleHash(); void render();
  if (reading && !state.reading) fold(false, false);
}
/** A document of its own, drawn the way the open one is */
function startDocument(title: string, code: string): void {
  openDocument(documents.create(title, { ...state, code, related: null, service: null, base: null, view: {}, reading: false }));
}

// ---- the documents of this browser ----

const gallery = new Gallery<{ state: SharedState }, Item & { state: SharedState }>(byId("files-menu"), [EXAMPLES.order, EXAMPLES.shop].map((code) => ({ state: { ...state, code } })), {
  list: () => documents.list().map(({ id, title, updated, state }) => ({ id, title, at: updated, state })),
  current: () => documents.activeInfo.id,
  key: ({ state }) => key(state),
  picture: ({ state }) => picture(state),
  open(f) {
    kinds.close();
    if (f.id !== documents.activeInfo.id) openDocument(documents.open(f.id)!);
  },
  rename(f, title) {
    documents.rename(f.id, title);
    save();
    syncControls();
  },
  copy: (f) => documents.copy(f.id),
  remove(f) {
    const wasOpen = f.id === documents.activeInfo.id;
    // Not one that is only for reading: its editor is closed
    const next = documents.list().find((d) => d.id !== f.id && !d.state.reading);
    if (!next) startDocument("Untitled", "");
    else if (wasOpen) openDocument(documents.open(next.id)!);
    const gone = documents.remove(f.id)!;
    const then = documents.activeInfo.id;
    toast(`Deleted ${f.title}`, { label: "Undo", run: () => {
      documents.putBack(gone);
      if (wasOpen && documents.activeInfo.id === then) {
        openDocument(documents.open(gone.id)!);
        // Nothing was made of the one that took its place
        if (!next && documents.list().find((d) => d.id === then)?.state.code === "") documents.remove(then);
      }
      gallery.show(gone.id);
    } });
  },
});
const kinds = new Kinds([gallery, flowcharts()]);
byId("new-file").addEventListener("click", () => {
  kinds.close();
  startDocument("Untitled", "");
});
byId("new-orders").addEventListener("click", () => {
  kinds.close();
  startDocument("Orders", EXAMPLES.order);
});
byId("new-shop").addEventListener("click", () => {
  kinds.close();
  startDocument("Shop", EXAMPLES.shop);
});
byId("open-history").addEventListener("click", () => {
  kinds.close({ focus: true });
  workspace.show("History");
});

/** An .erd or .sql file becomes a document. After SQL, the import shows what was converted */
async function openFile(file: File | undefined): Promise<void> {
  if (!file) return;
  let source;
  try {
    source = await readFile(file);
  } catch (e) {
    return toast((e as Error).message);
  }
  const kind = /\.(erd|sql)$/i.exec(file.name)?.[1].toLowerCase();
  const sql = kind === "sql" || (!kind && looksLikeSql(source)) ? fromSql(source) : null;
  if (sql && !sql.tables) return toast(sql.notes[0]?.message ?? "No tables found in this SQL");
  kinds.close({ focus: true });
  startDocument(file.name.replace(/\.[^.]+$/, ""), sql?.source ?? source);
  if (!sql) return;
  documents.imported({ sql: source, source: sql.source, notes: sql.notes });
  workspace.show("Import");
}
const filePick = byId<HTMLInputElement>("file-pick");
byId("open-file").addEventListener("click", () => filePick.click());
filePick.addEventListener("change", () => {
  void openFile(filePick.files?.[0]);
  filePick.value = "";
});
const filesMenu = byId("files-menu");
filesMenu.addEventListener("dragover", (e) => {
  e.preventDefault();
  filesMenu.classList.add("is-over");
});
filesMenu.addEventListener("dragleave", () => filesMenu.classList.remove("is-over"));
filesMenu.addEventListener("drop", (e) => {
  e.preventDefault();
  filesMenu.classList.remove("is-over");
  void openFile(e.dataTransfer?.files[0]);
});

async function adopt(shared: Partial<typeof state> | null): Promise<void> {
  if (typeof shared?.code !== "string") return;
  // A link without one service's view shows the whole schema, whatever was open before
  const next = { ...state, service: null, hide: [], ...shared };
  const active = documents.active;
  if (active.state.code !== next.code || state.reading !== next.reading) {
    documents.create("Shared schema", next);
  }
  Object.assign(state, next); editor.resetText(state.code); fitNext = true;
  syncControls(); syncReading(); save(); await render();
}
window.addEventListener("hashchange", async () => {
  const start = asked("start");
  if (start) return byId(start).click();
  clearTimeout(hashTimer);
  const generation = ++hashGeneration;
  const shared = upgraded(await decode(location.hash));
  if (generation === hashGeneration && shared) await adopt(shared);
});
(async () => {
  document.body.inert = true;
  try {
  try { await documents.connect(indexedDB); } catch { /* Local storage remains available when IndexedDB is blocked. */ }
  // Back from another page: the document that was open here
  const [wanted, start] = [asked("open") ?? history.state?.resinDocument, asked("start")];
  if (wanted && wanted !== documents.activeInfo.id) documents.open(wanted);
  Object.assign(state, upgraded(documents.active.state));
  const localVisit = history.state?.resinDocument === documents.activeInfo.id;
  const shared = localVisit ? null : upgraded(await decode(location.hash));
  document.body.inert = false;
  if (start) byId(start).click();
  else if (shared) await adopt(shared);
  else { editor.resetText(state.code); syncControls(); syncReading(); save(); await render(); }
  } finally { document.body.inert = false; }
})();
