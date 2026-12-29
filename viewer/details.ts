// What the playground says about a table or a service (the side panel) and about a column (the small
// popover). All are built from the model, so they state exactly what the diagram means, and all are
// plain HTML, so their text can be selected and copied.
//
// The panel is a set of tables in one style: columns, indexes, references. Every column has the same
// cells (key, name, type, NULL or NOT NULL, description), so the eye runs straight down them; facts
// that belong to one column only (its enum values, that it is encrypted) sit under its description.

import { type Model, type ModelColumn, type ModelTable, type Relation, type SqlDdl, type SqlDialect, SQL_DIALECTS, toSql } from "../src/index.ts";
import { sayChange } from "../src/words.ts";
import { VIEWER, filled, t as tr } from "./words.ts";

type Child = Node | string | null | false | undefined;
type Text = keyof typeof VIEWER;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  for (const c of children) if (c !== null && c !== false && c !== undefined) el.append(c);
  return el;
}

/** Following a table name: the page decides what that does (open it in the panel, show it) */
export type OpenTable = (name: string, animate?: boolean) => void;
/** Following a service name: the page opens the service in the panel */
export type OpenService = (name: string, animate?: boolean) => void;
/** Picking a column from the panel */
export type PickColumn = (table: string, column: string, animate?: boolean) => void;

type Key = "PK" | "UK" | "FK" | "IX";
/** A column's strongest role: primary key, unique, reference, or just indexed */
const keyOf = (c: ModelColumn, refs: Relation[], table: ModelTable): Key | null =>
  c.pk ? "PK" : c.uk ? "UK" : c.ref || refs.length || table.foreignKeys?.some((fk) => fk.columns.includes(c.name)) ? "FK" : c.index ? "IX" : null;
const kindOf = (r: Relation) => (r.kind === "physical" ? "foreign key" : "logical");
const columnsOf = (r: Relation, side: "parent" | "child"): string[] => r[`${side}Columns`] ?? [r[`${side}Column`]];
const columnSuffix = (columns: string[]): string => columns.length === 1 ? `.${columns[0]}` : ` (${columns.join(", ")})`;

function link(name: string, open: OpenTable | OpenService): HTMLButtonElement {
  const b = h("button", "d-link", name);
  b.type = "button";
  b.title = tr("Show {name}", { name });
  b.addEventListener("click", (event) => open(name, event.detail !== 0));
  return b;
}

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const COPY_ICON = `${ICON}<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;
const DONE_ICON = `${ICON}<path d="M20 6 9 17l-5-5"/></svg>`;

/** Copies a column's or table's name, to paste into a query, and shows a check for a moment. In a row it
 *  copies without picking the column */
function copyButton(text: string, title = tr("Copy column name")): HTMLButtonElement {
  const b = h("button", "d-copy");
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", b.title);
  b.innerHTML = COPY_ICON;
  let reset: ReturnType<typeof setTimeout> | undefined;
  const say = (done: boolean, label: string) => {
    b.innerHTML = done ? DONE_ICON : COPY_ICON;
    b.classList.toggle("is-done", done);
    b.setAttribute("aria-label", label);
  };
  b.addEventListener("click", (event) => {
    event.stopPropagation();
    navigator.clipboard?.writeText(text).then(
      () => say(true, tr("Copied")),
      () => say(false, tr("Copying is blocked in this browser")),
    ).finally(() => {
      clearTimeout(reset);
      reset = setTimeout(() => say(false, b.title), 1200);
    });
  });
  return b;
}

const key = (k: Key | null): Child => h("span", k ? `d-key k-${k.toLowerCase()}` : "d-key", k ?? "");

/** A row pressed as a whole (its name is a button, for the keyboard). Selecting text in it does not press it */
function pressable(row: HTMLTableRowElement, act: (animate: boolean) => void): HTMLTableRowElement {
  row.addEventListener("click", (event) => {
    const selection = getSelection();
    if (event.detail !== 0 && selection && !selection.isCollapsed && selection.containsNode(row, true)) return;
    act(event.detail !== 0);
  });
  return row;
}
const code = (text: string): HTMLElement => h("code", null, text);
/** NULL stands out (in the same amber the diagram uses); NOT NULL, the usual case, stays quiet */
const nullity = (c: ModelColumn): HTMLElement => h("span", c.nullable ? "t-null is-null" : "t-null", c.nullable ? "NULL" : "NOT NULL");
const slashed = (values: string[]): Child[] => values.flatMap((v, i) => (i ? [h("i", null, "/"), v] : [v]));

function list(title: string, ...items: Child[]): HTMLElement {
  return h("section", "d-section", h("h3", null, title), h("ul", null, ...items));
}

/** One of the panel's tables. Narrow panels scroll it sideways rather than squeeze it */
function table(title: string, cls: string, heads: [string, string | null][], rows: HTMLTableRowElement[]): HTMLElement {
  const head = h("tr", null, ...heads.map(([label, c]) => {
    const cell = h("th", c, label);
    cell.scope = "col";
    return cell;
  }));
  return h(
    "section",
    "d-section",
    h("h3", null, title),
    h("div", "t-wrap", h("table", `t-table ${cls}`, h("thead", null, head), h("tbody", null, ...rows))),
  );
}

/** Every index of a table: its primary key, then unique keys, then indexes, single or composite */
function indexesOf(t: ModelTable): { kind: Key; name: string | null; columns: string[] }[] {
  const out: { kind: Key; name: string | null; columns: string[] }[] = [];
  const pk = t.columns.filter((c) => c.pk).map((c) => c.name);
  if (pk.length) out.push({ kind: "PK", name: null, columns: pk });
  for (const c of t.columns) if (c.uk) out.push({ kind: "UK", name: c.ukName, columns: [c.name] });
  for (const k of t.constraints) if (k.kind === "unique") out.push({ kind: "UK", name: k.name, columns: k.columns });
  for (const c of t.columns) if (c.index) out.push({ kind: "IX", name: c.index.name, columns: [c.name] });
  for (const k of t.constraints) if (k.kind === "index") out.push({ kind: "IX", name: k.name, columns: k.columns });
  return out;
}

/** What a page may add to the table panel: following "Show only these" on the relation map, and the
 *  database the DDL tab is written for */
export interface TableDetailsOptions {
  related?: (name: string) => void;
  dialect?: SqlDialect;
}

type Tab = "columns" | "indexes" | "relations" | "ddl";
/** The tab and the column page stay while the same table is shown again (the page redraws the panel
 *  on every edit), and start over for another table */
const memory: { table: string | null; tab: Tab; column: string | null } = { table: null, tab: "columns", column: null };

const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.append(text);
  return el;
}

/** Keep the current table still while its neighbors scroll. Only the arc between the two columns
 *  needs coordinates. HTML handles wrapping, focus and scrolling even for very long identifiers. */
function neighborList(name: string, refs: Relation[], open: OpenTable, only: HTMLButtonElement | null): HTMLElement {
  const byTable = new Map<string, Relation[]>();
  for (const r of refs) {
    const other = r.child === name ? r.parent : r.child;
    const links = byTable.get(other) ?? [];
    links.push(r);
    byTable.set(other, links);
  }

  const wrap = (text: string) => h("span", null, ...text.split(/(?<=_)/).flatMap(part => [part, h("wbr", null)]));
  const search = h("input", "m-search");
  search.type = "search";
  search.placeholder = tr("Find a table or column");
  search.setAttribute("aria-label", tr("Find a related table or column"));
  const count = h("span", "m-count");
  count.setAttribute("role", "status");
  const root = h("div", "m-root", wrap(name));
  const arcs = svgEl("svg", { class: "m-arcs", "aria-hidden": "true" });
  const list = h("div", "m-list");
  const graph = h("div", "m-graph", root, arcs, list);
  const details = h("div", "m-detail");
  const empty = h("span", "m-empty", tr("No matching tables or columns"));
  const rows = [...byTable.keys()].sort().map(other => {
    const links = byTable.get(other)!;
    const first = links[0];
    const fields = columnsOf(first, first.child === name ? "parent" : "child");
    const more = links.length > 1 ? h("small", null, `×${links.length}`) : null;
    const inspect = h("button", "m-inspect", wrap(other), h("span", "m-fields", wrap(fields.join(", "))), more);
    inspect.type = "button";
    inspect.title = tr("Pin or unpin this connection");
    inspect.setAttribute("aria-pressed", "false");
    const go = link(other, open);
    go.classList.add("m-open");
    go.setAttribute("aria-label", go.title);
    go.innerHTML = `${ICON}<path d="m9 6 6 6-6 6"/></svg>`;
    const row = h("div", "m-entry", inspect, go);
    const terms = [other, ...links.flatMap(r => [...columnsOf(r, "child"), ...columnsOf(r, "parent")])];
    const incoming = links.some(r => r.parent === name), outgoing = links.some(r => r.child === name);
    const arc = svgEl("g", {});
    const line = svgEl("path", { class: links.every(r => r.kind === "logical") ? "m-line is-logical" : "m-line" });
    const arrows = svgEl("path", { class: "m-arrow" });
    arc.append(line, arrows);
    arcs.append(arc);
    list.append(row);
    return { row, inspect, links, terms: terms.map(t => t.toLowerCase()), incoming, outgoing, arc, line, arrows };
  });
  type Neighbor = typeof rows[number];
  let visible = rows;
  let pinned: Neighbor | undefined;
  let active: Neighbor | undefined;
  function highlight(next: Neighbor | undefined) {
    if (active === next) return;
    active?.row.classList.remove("is-on");
    active?.arc.classList.remove("is-on");
    active = next;
    next?.row.classList.add("is-on");
    next?.arc.classList.add("is-on");
    details.replaceChildren();
    for (const r of next?.links ?? []) {
      const side = (table: string, cols: string[]) => h("span", table === name ? "is-root" : null, wrap(table), h("span", "m-fields", wrap(cols.join(", "))));
      details.append(h("div", "m-pair", side(r.child, columnsOf(r, "child")),
        h("span", "m-kind", r.kind === "physical" ? "FK" : tr("Logical"), h("span", null, "⟶")),
        side(r.parent, columnsOf(r, "parent"))));
    }
    details.scrollTop = 0;
  }
  function pin(next: Neighbor | undefined) {
    pinned?.inspect.setAttribute("aria-pressed", "false");
    pinned = next;
    pinned?.inspect.setAttribute("aria-pressed", "true");
    highlight(pinned ?? visible[0]);
  }
  for (const item of rows) {
    item.row.addEventListener("pointerenter", e => { if (!pinned && e.pointerType === "mouse") highlight(item); });
    item.row.addEventListener("focusin", () => { if (!pinned) highlight(item); });
    item.inspect.addEventListener("click", () => pin(pinned === item ? undefined : item));
  }

  function draw() {
    const box = arcs.getBoundingClientRect();
    if (!box.height) return;
    const anchor = root.getBoundingClientRect();
    const x = 4, right = box.width - 4, bend = box.width * 0.32;
    const viewport = list.getBoundingClientRect();
    const centers = visible.map(item => {
      const rect = item.row.getBoundingClientRect();
      return rect.top + rect.height / 2;
    });
    let first: Neighbor | undefined;
    let activeInView = false;
    for (const [i, item] of visible.entries()) {
      if (centers[i] < viewport.top || centers[i] > viewport.bottom) {
        item.arc.style.display = "none";
        continue;
      }
      first ??= item;
      if (item === active) activeInView = true;
      const y = centers[i] - box.top;
      item.arc.style.display = "";
      const start = box.height / 2 + (y / box.height - 0.5) * (anchor.height - 12);
      item.line.setAttribute("d", `M${x} ${start} C${x + bend} ${start} ${right - bend} ${y} ${right} ${y}`);
      item.arrows.setAttribute("d", (item.incoming ? `M${x + 5} ${start - 3}l-5 3 5 3` : "") +
        (item.outgoing ? `M${right - 5} ${y - 3}l5 3-5 3` : ""));
    }
    if (!pinned && !activeInView && first) highlight(first);
  }
  function filter() {
    const term = search.value.trim().toLowerCase();
    visible = rows.filter(item => {
      const match = item.terms.some(t => t.includes(term));
      item.row.hidden = !match;
      if (!match) item.arc.style.display = "none";
      return match;
    });
    count.textContent = term ? `${visible.length} / ${rows.length}` : tr("{n} tables", { n: rows.length });
    graph.hidden = details.hidden = !visible.length;
    empty.hidden = !!visible.length;
    list.scrollTop = 0;
    pin(undefined);
    draw();
  }
  search.addEventListener("input", filter);
  search.addEventListener("keydown", e => {
    if (e.key === "Escape" && search.value) {
      e.preventDefault();
      e.stopPropagation();
      search.value = "";
      filter();
    }
    if (e.key === "Enter" && !e.isComposing) visible[0]?.inspect.focus();
  });
  list.addEventListener("scroll", draw);
  const observer = new ResizeObserver(draw);
  observer.observe(graph);
  observer.observe(root);
  observer.observe(list);
  filter();
  const legend = refs.some(r => r.kind === "logical") ? tr("Dashed lines show logical references") : tr("Arrows point to the referenced table");
  return h("div", "d-map m-branch", h("div", "m-tools", count, search), graph, empty,
    h("div", "m-labels", h("span", null, legend), only), details);
}

function relationMap(name: string, refs: Relation[], open: OpenTable, related?: (name: string) => void): HTMLElement | null {
  const outgoing = [...new Set(refs.filter(r => r.child === name).map(r => r.parent))];
  const incoming = [...new Set(refs.filter(r => r.parent === name).map(r => r.child))];
  if (!outgoing.length && !incoming.length) return null;
  let only: HTMLButtonElement | null = null;
  if (related) {
    only = h("button", "d-link m-only", tr("Show only these on the board"));
    only.type = "button";
    only.addEventListener("click", () => related(name));
  }

  // Beyond six neighbors the labels at the poles of the ellipse run into each other.
  if (outgoing.length + incoming.length > 6) return neighborList(name, refs, open, only);

  // Neighbors sit on an ellipse around the table; the arrow points at the referenced side
  const all = [...outgoing.map((n) => ({ n, out: true })), ...incoming.map((n) => ({ n, out: false }))];
  const label = (n: string) => (n.length > 18 ? `${n.slice(0, 17)}…` : n);
  const width = (n: string) => Math.max(64, label(n).length * 7.2 + 26);
  const H_NODE = 28;
  const self = { w: width(name) + 16, h: 34 };
  // Wide enough that a long neighbor beside a long table still leaves room for its arrow
  const widest = Math.max(...all.map(({ n }) => width(n)));
  const rx = Math.max(170, self.w / 2 + widest / 2 + 48), ry = all.length === 1 ? 40 : 78;
  const W = Math.max(520, Math.ceil(rx * 2 + widest + 16));
  const H = ry * 2 + H_NODE + 16;
  const cx = W / 2, cy = H / 2;
  const svg = svgEl("svg", { class: "m-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": tr("{name} and the tables it is joined to", { name }) });
  const defs = svgEl("defs", {});
  const arrow = svgEl("marker", { id: "rz-m-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
  arrow.append(svgEl("path", { class: "m-arrow", d: "M1 1 9 5 1 9" }));
  defs.append(arrow);
  svg.append(defs);
  const edge = (x: number, y: number, hw: number, hh: number, dx: number, dy: number) => {
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [x + dx * t, y + dy * t];
  };
  const step = (Math.PI * 2) / all.length;
  const start = all.length === 1 ? 0 : -Math.PI / 2;
  const lines = svgEl("g", {});
  const nodes = svgEl("g", {});
  all.forEach(({ n, out }, k) => {
    const a = start + k * step;
    const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
    const w = width(n);
    const dx = x - cx, dy = y - cy, len = Math.hypot(dx, dy) || 1;
    const [x1, y1] = edge(cx, cy, self.w / 2 + 3, self.h / 2 + 3, dx / len, dy / len);
    const [x2, y2] = edge(x, y, w / 2 + 3, H_NODE / 2 + 3, -dx / len, -dy / len);
    lines.append(svgEl("path", { class: "m-line", d: `M${x1} ${y1}L${x2} ${y2}`, [out ? "marker-end" : "marker-start"]: "url(#rz-m-arrow)" }));
    const g = svgEl("g", { class: "m-node", tabindex: 0, role: "button", "aria-label": tr("Show {name}", { name: n }) });
    g.append(svgEl("rect", { x: x - w / 2, y: y - H_NODE / 2, width: w, height: H_NODE, rx: 8 }), svgEl("text", { x, y: y + 4.5 }, label(n)));
    const go = (animate: boolean) => open(n, animate);
    g.addEventListener("click", (e) => go(e.detail !== 0));
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(false); } });
    nodes.append(g);
  });
  svg.append(lines, nodes, svgEl("rect", { class: "m-self", x: cx - self.w / 2, y: cy - self.h / 2, width: self.w, height: self.h, rx: 10 }), svgEl("text", { class: "m-self-name", x: cx, y: cy + 5 }, label(name)));
  return h("div", "d-map", svg, h("div", "m-labels", h("span", null, tr("Arrows point to the referenced table")), only));
}

/** One relation as a card: the two tables and their columns, the line between them with its marks,
 *  and the constraint under it */
function relationCard(r: Relation, open: OpenTable): HTMLElement {
  const side = (table: string, columns: string[]) => {
    const b = h("button", "r-table", h("b", null, table), h("span", null, columns.join(", ")));
    b.type = "button";
    b.title = tr("Show {name}", { name: table });
    b.addEventListener("click", (e) => open(table, e.detail !== 0));
    return b;
  };
  const mark = (many: boolean) => {
    const s = svgEl("svg", { viewBox: "0 0 16 24", "aria-hidden": "true" });
    s.append(many ? svgEl("path", { d: "M0 12H16M2 12 16 4M2 12 16 20" }) : svgEl("path", { d: "M0 12H16M8 5V19" }));
    return s;
  };
  const line = h("span", r.kind === "physical" ? "r-line" : "r-line is-logical");
  line.append(mark(false), h("i", null), mark(!r.one));
  return h(
    "div",
    "r-card",
    h("div", "r-row", side(r.parent, columnsOf(r, "parent")), line, side(r.child, columnsOf(r, "child"))),
    h(
      "div",
      "r-foot",
      h("span", "r-card-kind", r.one ? "1 : 1" : "1 : N"),
      h("span", null, tr(r.optional ? `${kindOf(r)}, optional` : kindOf(r))),
      r.constraint ? h("span", "r-name", r.constraint) : null,
    ),
  );
}

/** The statements of one table out of the document's DDL */
function tableDdl(model: Model, name: string, dialect: SqlDialect): string | null {
  let sql: string;
  try {
    sql = toSql(model, { dialect }).sql;
  } catch {
    return null;
  }
  const quoted = `["\`\\[]?${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["\`\\]]?`;
  const mine = new RegExp(`^(CREATE TABLE|ALTER TABLE|COMMENT ON TABLE|CREATE TYPE)\\s+(\\S+\\.)?${quoted}(\\s|\\(|$)|^CREATE (UNIQUE )?INDEX .* ON (\\S+\\.)?${quoted}(\\s|\\(|$)|^COMMENT ON COLUMN (\\S+\\.)?${quoted}\\.`, "i");
  const statements = sql.split(/\n\s*\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("--") && mine.test(s));
  return statements.length ? statements.join("\n\n") : null;
}

/** DDL in a code block: a header with its language and a copy button, numbered lines */
function codeBlock(sql: string, label: string): HTMLElement {
  const copy = h("button", "c-copy");
  copy.type = "button";
  copy.innerHTML = `${COPY_ICON}<span>${tr("Copy")}</span>`;
  let reset: ReturnType<typeof setTimeout> | undefined;
  copy.addEventListener("click", () => {
    navigator.clipboard?.writeText(sql).then(
      () => { copy.classList.add("is-done"); copy.innerHTML = `${DONE_ICON}<span>${tr("Copied")}</span>`; },
      () => { copy.innerHTML = `${COPY_ICON}<span>${tr("Blocked")}</span>`; },
    ).finally(() => {
      clearTimeout(reset);
      reset = setTimeout(() => { copy.classList.remove("is-done"); copy.innerHTML = `${COPY_ICON}<span>${tr("Copy")}</span>`; }, 1400);
    });
  });
  const pre = h("pre", "c-code");
  sql.split("\n").forEach((line, i) => {
    const row = h("span", "c-line");
    row.append(sqlCode(line).firstChild!);
    pre.append(row, i < sql.split("\n").length - 1 ? "\n" : "");
  });
  return h("div", "d-code", h("div", "c-head", h("span", "c-lang", label), copy), pre);
}

/** The side panel: everything about one table. A map of its neighbors, then tabs: its columns (each
 *  opens a page of its own), its indexes, its relations, and its DDL */
export function tableDetails(model: Model, name: string, open: OpenTable, pick: PickColumn, openService: OpenService, options: TableDetailsOptions = {}): HTMLElement | null {
  const t = model.tables.find((x) => x.name === name);
  if (!t) return null;
  if (memory.table !== name) Object.assign(memory, { table: name, tab: "columns", column: null });
  const outgoing = model.relations.filter((r) => r.child === name);
  const incoming = model.relations.filter((r) => r.parent === name);
  const changed = { added: "NEW", removed: "REMOVED", changed: "CHANGED" } as const;
  const tags = [t.change && tr(changed[t.change.kind]), t.origin === "external" && "EXTERNAL", t.origin === "audit" && "GENERATED", t.audit && t.audit.method.toUpperCase()].filter(
    (x): x is string => typeof x === "string",
  );
  const indexes = indexesOf(t);
  const about = model.services.find((s) => s.name === t.service)?.description;
  const keyFor = (c: ModelColumn) => keyOf(c, outgoing.filter((r) => columnsOf(r, "child").includes(c.name)), t);
  const unique = (c: ModelColumn) => indexes.some((ix) => ix.kind === "UK" && ix.columns.includes(c.name));
  const keys = (c: ModelColumn): Child[] => {
    const k = keyFor(c);
    if (k === "PK") return [key("PK")];
    const out: Child[] = [];
    if (k === "FK") out.push(key("FK"));
    if (unique(c)) out.push(key("UK"));
    if (!out.length && k === "IX") out.push(key("IX"));
    return out;
  };

  const audit: Child[] = [];
  if (t.audit) {
    audit.push(
      h("li", "d-note", ...filled<Child>(tr("Audited with {method} on {columns}."), { method: t.audit.method, columns: t.audit.columns.flatMap((c, i) => [i ? ", " : "", code(c)]) })),
      h("li", "d-note", ...filled<Child>(tr("Generated tables: {tables}"), { tables: [link("revinfo", open), ", ", link(model.tables.find(x => x.origin === "audit" && x.service === t.service && (x.label ?? x.name) === `${t.label ?? t.name}_aud`)?.name ?? `${t.name}_aud`, open)] })),
    );
  } else if (t.origin === "audit") {
    const label = t.label ?? t.name;
    const base = label.endsWith("_aud") ? model.tables.find(x => x.audit && x.service === t.service && (x.label ?? x.name) === label.slice(0, -4))?.name ?? null : null;
    audit.push(
      base
        ? h("li", "d-note", ...filled<Child>(tr("Generated by the audit of {table}: one row per revision of each change."), { table: link(base, open) }))
        : h("li", "d-note", tr("One row per revision, shared by every audited table.")),
    );
  }

  const body = h("div", "d-page");
  const tabs: [Tab, string, number | null][] = [
    ["columns", tr("Columns"), t.columns.length],
    ["indexes", tr("Indexes"), indexes.length],
    ["relations", tr("Relations"), outgoing.length + incoming.length],
    ["ddl", "DDL", null],
  ];
  const ink = h("span", "d-ink");
  const tabButtons = tabs.map(([id, label, n]) => {
    const b = h("button", null, label, n === null ? null : h("em", null, String(n)));
    b.type = "button";
    b.dataset.tab = id;
    b.setAttribute("role", "tab");
    b.addEventListener("click", () => { memory.tab = id; memory.column = null; show(0); });
    return b;
  });
  const bar = h("div", "d-tabs", ...tabButtons, ink);
  bar.setAttribute("role", "tablist");

  const columnsPage = () => {
    const rows = t.columns.map((c) => {
      const ref = outgoing.find((r) => columnsOf(r, "child").includes(c.name));
      const nameButton = h("button", "d-col-name", c.name);
      nameButton.type = "button";
      nameButton.title = tr("Open this column");
      const row = h(
        "tr",
        null,
        h("td", "t-key", ...keys(c)),
        h("td", "t-name", nameButton, c.nullable ? h("span", "t-q", "?") : null),
        h("td", "t-type", c.type),
        h("td", "t-desc", c.description ? c.description : ref ? h("span", "t-ref", `→ ${ref.parent}${columnSuffix(columnsOf(ref, "parent"))}`) : h("span", "t-none", tr("no description"))),
        h("td", "t-go", "›"),
      );
      row.dataset.c = c.name;
      return pressable(row, (animate) => {
        pick(t.name, c.name, animate);
        memory.column = c.name;
        show(1);
      });
    });
    const head = h("tr", null, ...([["Key", "t-key"], ["Name", null], ["Type", null], ["Description", null], ["", "t-go"]] as const).map(([l, c]) => h("th", c, l && tr(l))));
    return [
      h("table", "t-table t-cols t-fixed", h("thead", null, head), h("tbody", null, ...rows)),
      t.columns.some((c) => c.nullable) ? h("p", "t-hint", tr("? = nullable")) : null,
    ];
  };

  const columnPage = (c: ModelColumn) => {
    const back = h("button", "d-back", tr("‹ Columns"));
    back.type = "button";
    back.addEventListener("click", () => { memory.column = null; show(-1); });
    const out = outgoing.filter((r) => columnsOf(r, "child").includes(c.name));
    const inc = incoming.filter((r) => columnsOf(r, "parent").includes(c.name));
    const mine = indexes.filter((ix) => ix.columns.includes(c.name));
    const k = keyFor(c);
    const facts: [Text, Child[]][] = [["Null", [c.nullable ? "NULL" : "NOT NULL"]]];
    facts.push(["Key", k === "PK" ? [h("span", "d-key k-pk", "PRIMARY")] : k === "FK" ? [h("span", "d-key k-fk", "FOREIGN")] : [h("span", "t-none", tr("none"))]]);
    if (c.enumValues) facts.push(["Values", slashed(c.enumValues)]);
    if (c.enc) facts.push(["Stored", [tr("encrypted")]]);
    if (c.change) facts.push(["Change", [c.change.details.length ? tr("{kind}: {details}", { kind: tr(c.change.kind), details: c.change.details.map(sayChange).join("; ") }) : tr(c.change.kind)]]);
    for (const r of out) facts.push(["References", [link(r.parent, open), `${columnSuffix(columnsOf(r, "parent"))}`, h("span", "f-sub", tr(kindOf(r)))]]);
    if (inc.length) facts.push(["Referenced by", inc.flatMap((r, i) => [i ? ", " : "", link(r.child, open), columnSuffix(columnsOf(r, "child"))])]);
    facts.push(["Indexes", mine.length ? mine.map((ix) => h("span", "f-ix", ix.name ?? tr(ix.kind === "PK" ? "primary key" : "unnamed"), ix.columns.length > 1 ? h("span", "f-sub", tr(ix.kind === "UK" ? "{n} of {all}, unique" : "{n} of {all}", { n: ix.columns.indexOf(c.name) + 1, all: ix.columns.length })) : ix.kind === "UK" ? h("span", "f-sub", tr("unique")) : null)) : [h("span", "t-none", tr("none"))]]);
    return [
      back,
      h("div", "c-title", h("span", "c-name", c.name), h("span", "d-type", c.type), copyButton(c.name)),
      h("p", c.description ? "c-desc" : "c-desc t-none", c.description ?? tr("no description")),
      h("dl", "c-facts", ...facts.flatMap(([label, v]) => [h("dt", null, tr(label)), h("dd", v.length > 1 && label === "Indexes" ? "is-list" : null, ...v)])),
    ];
  };

  const indexesPage = () => indexes.length
    ? [h("table", "t-table t-fixed t-ix", h("thead", null, h("tr", null, h("th", null, tr("Name")), h("th", null, tr("Columns")), h("th", "t-kind", ""))), h("tbody", null, ...indexes.map((ix) =>
        h("tr", null,
          h("td", ix.name ? "t-name" : "t-name t-none", ix.name ?? tr(ix.kind === "PK" ? "primary key" : "unnamed")),
          h("td", "t-type", ix.columns.join(", ")),
          h("td", "t-kind", ix.kind === "IX" ? null : h("span", `d-key k-${ix.kind.toLowerCase()}`, ix.kind === "PK" ? "PRIMARY" : "UNIQUE"))))))]
    : [h("p", "d-note t-none", tr("No indexes"))];

  const relationsPage = () => [
    outgoing.length ? h("section", "d-section", h("h3", null, ...filled<Child>(tr("Refers to {n}"), { n: h("em", null, String(outgoing.length)) })), ...outgoing.map((r) => relationCard(r, open))) : null,
    incoming.length ? h("section", "d-section", h("h3", null, ...filled<Child>(tr("Used by {n}"), { n: h("em", null, String(incoming.length)) })), ...incoming.map((r) => relationCard(r, open))) : null,
    !outgoing.length && !incoming.length ? h("p", "d-note t-none", tr("Joined to no other table")) : null,
    audit.length ? list(tr("Audit"), ...audit) : null,
  ];

  const ddlPage = () => {
    const dialect = options.dialect ?? "mysql";
    const sql = tableDdl(model, name, dialect);
    return [sql ? codeBlock(sql, DIALECT_NAMES[dialect]) : h("p", "d-note t-none", tr(t.origin === "external" ? "An external table: the DDL leaves it out" : "No DDL for this table"))];
  };

  function show(dir: number): void {
    for (const b of tabButtons) {
      const on = b.dataset.tab === memory.tab;
      b.classList.toggle("is-on", on);
      b.setAttribute("aria-selected", String(on));
    }
    const c = memory.tab === "columns" && memory.column ? t!.columns.find((x) => x.name === memory.column) : undefined;
    const parts = c ? columnPage(c) : memory.tab === "columns" ? columnsPage() : memory.tab === "indexes" ? indexesPage() : memory.tab === "relations" ? relationsPage() : ddlPage();
    body.className = `d-page${dir > 0 ? " is-forward" : dir < 0 ? " is-back" : ""}`;
    body.replaceChildren(...parts.filter((p): p is HTMLElement => p !== null));
    // The underline slides to the tab once the panel is laid out
    if (typeof requestAnimationFrame === "function")
      requestAnimationFrame(() => {
        const on = tabButtons.find((b) => b.dataset.tab === memory.tab);
        if (on) { ink.style.left = `${on.offsetLeft}px`; ink.style.width = `${on.offsetWidth}px`; }
      });
  }
  show(0);

  return h(
    "div",
    "d-table",
    h(
      "header",
      "d-head",
      h("h2", "d-name", t.name, copyButton(t.name, tr("Copy table name"))),
      tags.length ? h("span", "d-tags", ...tags.map((x) => h("span", "d-chip", x))) : null,
      t.description ? h("p", "d-desc", t.description) : null,
      t.service ? h("p", "d-meta", ...filled<Child>(tr(about ? "In service {service}, {description}" : "In service {service}"), { service: link(t.service, openService), description: about })) : null,
    ),
    relationMap(name, [...outgoing, ...incoming].filter(r => r.child !== r.parent), open, options.related),
    bar,
    body,
  );
}

/** The service panel answers three questions: what the service owns, what it depends on and what
 *  uses it. The header answers them in names; the tables below list the references that cross the
 *  service's edge, under a row for each service on the other side. References inside the service are
 *  in the panels of its tables. Rows are pressed as a whole: a table opens it, a reference shows it */
export function serviceDetails(model: Model, name: string, open: OpenTable, pick: PickColumn, openService: OpenService): HTMLElement | null {
  const sv = model.services.find((s) => s.name === name);
  if (!sv) return null;
  const tables = model.tables.filter((t) => t.service === name && t.origin !== "audit");
  const byName = new Map(model.tables.map((t) => [t.name, t]));
  const serviceOf = (table: string) => byName.get(table)?.service ?? null;
  const labelOf = (table: string) => byName.get(table)?.label ?? table;
  const cross = model.relations.filter((r) => r.origin === "table" && serviceOf(r.parent) !== serviceOf(r.child));
  const out = cross.filter((r) => serviceOf(r.child) === name);
  const inc = cross.filter((r) => serviceOf(r.parent) === name);

  const button = (text: string, title: string) => {
    const b = h("button", "d-col-name", text);
    b.type = "button";
    b.title = title;
    return b;
  };

  const owned = tables.map((t) => {
    const tags = [t.origin === "external" && "EXTERNAL", t.audit && t.audit.method.toUpperCase()].filter((x): x is string => typeof x === "string");
    return pressable(
      h(
        "tr",
        null,
        h("td", "t-name", button(labelOf(t.name), tr("Open {name}", { name: t.name })), ...tags.map((x) => h("span", "d-chip", x))),
        h("td", "t-type t-num", String(t.columns.length)),
        h("td", "t-desc", t.description ?? ""),
      ),
      (animate) => open(t.name, animate),
    );
  });

  /** The services on the other side, in the order they are declared; tables outside every service last */
  const groups = (rels: Relation[], side: "parent" | "child") => {
    const keys = [...new Set(rels.map((r) => serviceOf(r[side])))];
    const at = (key: string | null) => (key === null ? Infinity : model.services.findIndex((s) => s.name === key));
    return keys.sort((a, b) => at(a) - at(b)).map((key) => {
      const rs = rels.filter((r) => serviceOf(r[side]) === key);
      const other = model.services.find((s) => s.name === key);
      const head = h(
        "th",
        null,
        other ? link(other.name, openService) : h("span", "t-none", tr("No service")),
        other?.description ? h("span", "s-desc", other.description) : null,
        h("span", "s-count", tr(rs.length === 1 ? "{n} reference" : "{n} references", { n: rs.length })),
      );
      head.colSpan = 4;
      head.scope = "rowgroup";
      const rows = rs.map((r) => {
        const crossing = r.kind === "physical" && serviceOf(r.parent) !== null && serviceOf(r.child) !== null;
        const arrow = h("td", crossing ? "t-arrow is-warn" : "t-arrow", r.kind === "physical" ? "->" : "~>");
        arrow.title = tr(crossing ? "A foreign key across services: write ~> for a logical reference" : r.kind === "physical" ? "Foreign key" : "Logical reference");
        const from = `${labelOf(r.child)}${columnSuffix(columnsOf(r, "child"))}`;
        const to = `${labelOf(r.parent)}${columnSuffix(columnsOf(r, "parent"))}`;
        const cardinality = r.one ? "one-to-one" : side === "parent" ? "many-to-one" : "one-to-many";
        return pressable(
          h(
            "tr",
            null,
            h("td", "t-name", button(from, tr("Show this reference on the diagram"))),
            arrow,
            h("td", "t-name", to),
            h("td", "t-rel", tr(r.optional && cardinality !== "one-to-many" && side === "parent" ? `${cardinality}, optional` : cardinality)),
          ),
          (animate) => pick(r.child, columnsOf(r, "child")[0], animate),
        );
      });
      return h("tbody", null, h("tr", "s-group", head), ...rows);
    });
  };
  const refs = (title: Text, heads: (Text | "")[], body: HTMLElement[]) => {
    const cols = h("colgroup", null, ...["c-from", "c-arrow", null, "c-rel"].map((c) => h("col", c)));
    const head = h("tr", null, ...heads.map((label) => {
      const cell = h("th", null, label && tr(label));
      cell.scope = "col";
      return cell;
    }));
    return h("section", "d-section", h("h3", null, tr(title)), h("div", "t-wrap", h("table", "t-table s-refs", cols, h("thead", null, head), ...body)));
  };
  /** The names on the other side, for the header: services, and tables outside every service */
  const names = (rels: Relation[], side: "parent" | "child"): Child[] => {
    const seen = new Map<string, Child>();
    for (const r of rels) {
      const s = serviceOf(r[side]);
      if (s) seen.set(`s:${s}`, link(s, openService));
      else seen.set(`t:${r[side]}`, h("span", null, link(r[side], open), " ", h("span", "t-lab", tr("(no service)"))));
    }
    return seen.size ? [...seen.values()].flatMap((x, i) => (i ? [", ", x] : [x])) : [h("span", "t-lab", tr("nothing"))];
  };
  const fact = (term: Text, ...value: Child[]): Child[] => [h("dt", null, tr(term)), h("dd", null, ...value)];

  return h(
    "div",
    "d-table",
    h(
      "header",
      "d-head",
      h("h2", "d-name", name),
      sv.description ? h("p", "d-desc", sv.description) : null,
      h("dl", "d-facts", ...fact("Tables", String(tables.length)), ...fact("Depends on", ...names(out, "parent")), ...fact("Used by", ...names(inc, "child"))),
    ),
    table(tr("Tables"), "t-svc", [[tr("Table"), null], [tr("Columns"), "t-num"], [tr("Description"), null]], owned),
    out.length ? refs("Depends on", ["Column", "", "References", "Relation"], groups(out, "parent")) : null,
    inc.length ? refs("Used by", ["From", "", "Column", "Relation"], groups(inc, "child")) : null,
  );
}

/** The popover: one column, in a few lines */
export function columnDetails(model: Model, table: string, column: string, open: OpenTable): HTMLElement | null {
  const t = model.tables.find((x) => x.name === table);
  const c = t?.columns.find((x) => x.name === column);
  if (!t || !c) return null;
  const outgoing = model.relations.filter((r) => r.child === table && columnsOf(r, "child").includes(column));
  const incoming = model.relations.filter((r) => r.parent === table && columnsOf(r, "parent").includes(column));
  const facts: [Text, Child[]][] = [["Table", [link(t.name, open)]], ["Null", [nullity(c)]]];
  if (c.enumValues) facts.push(["Values", [c.enumValues.join(", ")]]);
  if (c.enc) facts.push(["Stored", [tr("encrypted")]]);
  if (c.index) facts.push(["Index", [c.index.name ?? tr("unnamed")]]);
  if (c.uk) facts.push(["Unique", [c.ukName ?? tr("unnamed")]]);
  for (const r of outgoing) facts.push(["References", [link(r.parent, open), `${columnSuffix(columnsOf(r, "parent"))}, ${tr(kindOf(r))}`]]);
  if (incoming.length)
    facts.push(["Referenced by", incoming.flatMap((r, i) => [i ? ", " : "", link(r.child, open), columnSuffix(columnsOf(r, "child"))])]);
  return h(
    "div",
    "d-pop",
    h("div", "d-pop-head", key(keyOf(c, outgoing, t)), h("span", "d-pop-name", c.name), h("span", "d-type", c.type), copyButton(c.name)),
    c.description ? h("p", "d-desc", c.description) : null,
    h("dl", "d-facts", ...facts.flatMap(([k, v]) => [h("dt", null, tr(k)), h("dd", null, ...v)])),
  );
}

const DIALECT_NAMES: Record<SqlDialect, string> = { mysql: "MySQL", postgres: "PostgreSQL", sqlite: "SQLite", sqlserver: "SQL Server", oracle: "Oracle" };
const SQL_WORDS = /^(CREATE|TABLE|SCHEMA|TYPE|AS|ENUM|INDEX|ON|NOT|NULL|PRIMARY|KEY|UNIQUE|CONSTRAINT|FOREIGN|REFERENCES|ALTER|ADD|CHECK|IN|COMMENT|IS|EXEC)$/;

/** SQL with the editor's colors: keywords, strings and comments */
function sqlCode(sql: string): HTMLElement {
  const code = h("code", null);
  for (const part of sql.split(/(--[^\n]*|N?'(?:[^']|'')*'|\b[A-Z]+\b)/)) {
    if (!part) continue;
    if (part.startsWith("--")) code.append(h("span", "sql-cm", part));
    else if (part.endsWith("'")) code.append(h("span", "sql-str", part));
    else if (SQL_WORDS.test(part)) code.append(h("span", "sql-kw", part));
    else code.append(part);
  }
  return h("pre", "sql-code", code);
}

/** The side panel's SQL: which database and which service, the DDL, and its notes. `ddl` is null
 *  when the document has errors */
export function sqlDetails(
  model: Model | null,
  ddl: SqlDdl | null,
  dialect: SqlDialect,
  service: string | null,
  setDialect: (d: SqlDialect) => void,
  setService: (s: string | null) => void,
): HTMLElement {
  const dialects = h(
    "span",
    "seg sql-dialects",
    ...SQL_DIALECTS.map((d) => {
      const b = h("button", null, DIALECT_NAMES[d]);
      b.type = "button";
      b.dataset.dialect = d;
      b.setAttribute("aria-pressed", String(d === dialect));
      b.addEventListener("click", () => setDialect(d));
      return b;
    }),
  );
  dialects.setAttribute("role", "group");
  dialects.setAttribute("aria-label", tr("Database"));
  let picker: HTMLElement | null = null;
  if (model?.services.length) {
    const select = h("select", null, h("option", null, tr("All services")), ...model.services.map((s) => h("option", null, s.name)));
    select.setAttribute("aria-label", tr("Service"));
    (select.options[0] as HTMLOptionElement).value = "";
    for (const o of [...select.options].slice(1)) o.value = o.textContent!;
    select.value = service ?? "";
    select.addEventListener("change", () => setService(select.value || null));
    picker = h("label", "picker sql-service", select);
    picker.insertAdjacentHTML("beforeend", '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');
  }
  // What SQL cannot hold, said where it happens rather than in the docs only
  const lossy = model?.tables.some((t) => t.columns.some((c) => c.enc || c.ref?.kind === "logical") || t.foreignKeys?.some((fk) => fk.kind === "logical"));
  const notes = [...(ddl?.notes ?? []), ...(ddl && lossy ? [tr("Logical references (~>) and enc are written as SQL comments: importing does not bring them back")] : [])];
  return h(
    "div",
    "sql-view",
    h("div", "sql-controls", dialects, picker),
    ddl ? sqlCode(ddl.sql) : h("p", "d-note", tr("Fix the errors first: SQL is written from a document without errors.")),
    notes.length ? h("section", "d-section", h("h3", null, tr("Notes")), h("ul", "sql-notes", ...notes.map((n) => h("li", "d-note", n)))) : null,
  );
}

