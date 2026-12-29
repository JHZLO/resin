import { compile, diff, fromSql, looksLikeSql, type Model } from "../src/index.ts";
import { currentLanguage } from "../src/language.ts";
import { sayChange } from "../src/words.ts";
import { filled } from "../viewer/words.ts";
import { readFile } from "./files.ts";
import { Documents, type ImportRecord, type LocalDocument } from "./documents.ts";
import type { SharedState } from "./share.ts";
import { addLogicalReferences, assignService, mergeImport, referenceCandidates, relatedModel, relationPath, removeLogicalReference, type Candidate, type Direction } from "./schema-tools.ts";
import { plural, t as tr } from "./words/erd.ts";
import { local } from "./words/messages.ts";

interface Host {
  documents: Documents;
  state(): SharedState;
  model(): Model | null;
  open(document: LocalDocument): void;
  edit(source: string): void;
  view(state: Partial<SharedState>): void;
  notify(message: string): void;
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = ""): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag); node.textContent = text; node.className = className; return node;
};
/** The English wording of something this says */
type Said = Parameters<typeof tr>[0];
const TABS = ["Import", "Explore", "Relations", "Compare", "History"] as const;
type Tab = (typeof TABS)[number];
const noteText = (n: ImportRecord["notes"][number]) => `SQL ${n.line}:${n.col} - ${local(n.message)}`;

/** The existing palette surface, with the same controls and table styling as the inspector. */
export function createWorkspace(host: Host): { show(tab?: Tab): void; refresh(): void } {
  // The one action each section exists for wears the amber fill
  const PRIMARY = new Set<Said>(["Show related", "Show path", "Apply service filter", "Save current view", "Apply import", "Add selected relations", "Save logical relation", "Compare versions"]);
  const dialog = el("dialog", "", "palette workspace");
  dialog.id = "workspace";
  dialog.setAttribute("aria-label", tr("Schema workspace"));
  const header = el("div", "", "ins-bar");
  const title = el("strong", tr("Workspace"), "ins-title");
  const close = button("Close", () => dialog.close(), "btn ghost");
  header.append(title, close);
  const nav = el("div", "", "workspace-actions workspace-tabs");
  nav.setAttribute("role", "tablist"); nav.setAttribute("aria-label", tr("Workspace tools"));
  const body = el("div", "", "ins-body workspace-body");
  body.id = "workspace-body"; body.setAttribute("role", "tabpanel");
  const status = el("p", "", "workspace-message");
  status.setAttribute("role", "status");
  let tab: Tab = "Explore";
  let returned: HTMLElement | null = null;
  let generation = 0;
  for (const name of TABS) {
    const b = button(name, () => showTab(name));
    b.setAttribute("role", "tab"); b.setAttribute("aria-controls", body.id); b.id = `workspace-tab-${name.toLowerCase()}`;
    b.addEventListener("keydown", e => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const i = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (TABS.indexOf(name) + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
      showTab(TABS[i]); (nav.children[i] as HTMLElement).focus();
    });
    nav.append(b);
  }
  dialog.append(header, nav, body, status);
  document.body.append(dialog);
  dialog.addEventListener("keydown", e => { if (e.key === "Escape") e.stopPropagation(); });
  dialog.addEventListener("close", () => { generation++; returned?.focus(); });
  function message(text: string): void { status.textContent = text; }
  function button(label: Said, action: () => void | Promise<void>, cls = "btn"): HTMLButtonElement {
    const b = el("button", tr(label), PRIMARY.has(label) ? `${cls} primary` : cls); b.type = "button";
    b.addEventListener("click", () => { Promise.resolve().then(action).catch(e => message(e instanceof Error ? e.message : String(e))); });
    return b;
  }
  function field(label: Said, input: HTMLElement): HTMLLabelElement {
    (input.querySelector("input") ?? input).setAttribute("aria-label", tr(label));
    const wrapper = el("label", "", "workspace-field"); wrapper.append(el("span", tr(label)), input); return wrapper;
  }
  function input(value = "", placeholder = ""): HTMLInputElement { const i = el("input"); i.type = "text"; i.value = value; i.placeholder = placeholder; return i; }
  function select(values: [string, string][], value?: string): HTMLSelectElement {
    const s = el("select"); for (const [key, label] of values) { const o = el("option", label); o.value = key; s.append(o); } if (value !== undefined) s.value = value; return s;
  }
  function actions(...items: HTMLElement[]): HTMLDivElement { const row = el("div", "", "workspace-actions"); row.append(...items); return row; }
  function section(label: Said): void { body.append(el("h3", tr(label))); }
  function file(accept: string, action: (name: string, source: string) => void): HTMLElement {
    const picker = el("input"); picker.type = "file"; picker.accept = accept;
    const label = el("span", tr("No file chosen"), "ws-drop-name");
    const read = async (picked: File | undefined) => {
      if (!picked) return;
      const current = generation;
      label.textContent = picked.name;
      try { const source = await readFile(picked); if (current === generation && dialog.open) action(picked.name, source); }
      catch (e) { message(e instanceof Error ? e.message : String(e)); }
    };
    picker.addEventListener("change", () => read(picker.files?.[0]));
    const zone = el("label", "", "ws-drop");
    const text = el("span", "", "ws-drop-text"); text.innerHTML = tr("<b>Choose a file</b> or drop it here");
    zone.append(picker, text, el("span", accept.split(",").filter(a => a.startsWith(".")).join("  "), "ws-drop-kind"), label);
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("is-over"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
    zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("is-over"); void read(e.dataTransfer?.files[0]); });
    return zone;
  }
  function showTab(name: Tab): void {
    const editing: Tab[] = ["Import", "Relations", "History"];
    if (host.state().reading && editing.includes(name)) name = "Explore";
    tab = name; generation++;
    body.replaceChildren(); message(host.documents.error ?? "");
    for (const [i, b] of nav.querySelectorAll("button").entries()) { b.hidden = host.state().reading === true && editing.includes(TABS[i]); const on = TABS[i] === name; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; }
    body.setAttribute("aria-labelledby", `workspace-tab-${name.toLowerCase()}`);
    if (name === "Import") imports();
    else if (name === "Explore") explore();
    else if (name === "Relations") relations();
    else if (name === "Compare") compare();
    else history();
  }
  function history(): void {
    const docs = host.documents;
    const { revisions } = docs.active;
    section("Earlier versions");
    if (!revisions.length) body.append(el("p", tr("Snapshots appear as you edit or replace the source."), "workspace-hint"));
    for (const revision of revisions.reverse()) body.append(actions(
      el("span", `${new Date(revision.at).toLocaleString(currentLanguage())} - ${tr(revision.reason as Said)}`, "workspace-grow"),
      button("Restore", () => { const d = docs.restore(revision.at); if (d) { host.open(d); dialog.close(); } }),
    ));
  }

  function imports(): void {
    const previous = host.documents.active.imported;
    const sql = el("textarea"); sql.rows = 9; sql.spellcheck = false; sql.value = previous?.sql ?? "";
    sql.placeholder = tr("Paste CREATE TABLE SQL from DataGrip or another database tool");
    const previousDoc = previous ? compile(previous.source).doc : null;
    const assigned = previousDoc?.services.length === 1 && !compile(fromSql(previous!.sql).source).doc.services.length ? previousDoc.services[0].name.text : "";
    const service = input(assigned, tr("Keep SQL schema services"));
    const mode = select([["new", tr("Open as a new document")], ["add", tr("Add to this document")], ["refresh", tr("Update the last imported tables")]], previous ? "refresh" : "new");
    const preview = el("textarea"); preview.rows = 10; preview.spellcheck = false;
    const resultArea = el("div");
    const apply = button("Apply import", () => {
      if (!pending) return;
      const checked = compile(preview.value);
      if (!checked.model) throw new Error(checked.diagnostics.filter(d => d.severity === "error").map(d => `${d.span.line}:${d.span.col} ${local(d.message)}`).join("\n"));
      if (pending.mode === "new") {
        host.open(host.documents.create(tr("Imported schema"), { ...host.state(), code: preview.value, base: null, related: null, view: {}, reading: false }));
      } else { host.documents.checkpoint("Before SQL import"); host.edit(preview.value); }
      host.documents.imported(pending.record);
      host.notify(tr("SQL imported. Review logical relation candidates in Relations.")); dialog.close();
    });
    apply.disabled = true;
    let pending: { record: ImportRecord; mode: string } | null = null;
    for (const control of [sql, service, mode]) control.addEventListener("input", () => { pending = null; apply.disabled = true; message(tr("Preview the changed SQL before applying it.")); });
    body.append(field("SQL source", sql), field("Import .sql file", file(".sql,text/plain", (_name, source) => { sql.value = source; pending = null; apply.disabled = true; })), field("Destination", mode), field("Service for this import (optional)", service));
    body.append(actions(button("Preview import", () => {
      if (mode.value === "refresh" && !previous) throw new Error(tr("There is no previous import for this document. Choose a new document or add tables."));
      const result = fromSql(sql.value);
      resultArea.replaceChildren();
      const notes = result.notes.map(noteText);
      if (!result.tables) { message(notes.join("\n") || tr("No CREATE TABLE statements found.")); return; }
      const incoming = assignService(result.source, service.value);
      let source = incoming;
      let changes = 0;
      if (mode.value !== "new") {
        if (mode.value === "add") {
          const before = compile(host.state().code).model;
          const after = compile(incoming).model;
          const duplicates = after?.tables.filter(t => t.origin === "table" && before?.tables.some(o => o.origin === "table" && o.name === t.name));
          if (duplicates?.length) throw new Error(tr("Tables already exist: {tables}. Use update or assign a different service.", { tables: duplicates.map(t => t.name).join(", ") }));
        }
        const merged = mergeImport(host.state().code, incoming, mode.value === "refresh" ? previous!.source : null);
        source = merged.source; changes = merged.changes.length; notes.push(...merged.notes);
      }
      preview.value = source;
      pending = { record: { sql: sql.value, source: incoming, notes: result.notes }, mode: mode.value };
      apply.disabled = false;
      resultArea.append(el("p", [tr("{n} imported tables", { n: result.tables }), plural(notes.length, "note"), ...(mode.value === "new" ? [] : [tr("{n} changes", { n: changes })])].join(tr(", "))));
      for (const note of notes) resultArea.append(el("p", note, "workspace-hint"));
      message(tr("Review the notes and source before applying. Existing comments are kept above merged source."));
      // The result sits below the form; bring it up where the eye is
      resultArea.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      preview.focus({ preventScroll: true });
    }), apply));
    body.append(resultArea, field("Resin preview (editable)", preview));
    if (previous) {
      section("Last import notes");
      body.append(el("p", tr("{n} notes. The SQL source above is the original import.", { n: previous.notes.length }), "workspace-hint"));
      for (const note of previous.notes) body.append(el("p", noteText(note), "workspace-hint"));
    }
  }

  /** A card with a small heading; the tab's controls go inside it */
  function card(label: Said, into: HTMLElement = body): HTMLElement {
    const c = el("section", "", "ws-card"); c.append(el("h3", tr(label))); into.append(c); return c;
  }

  // Explore starts from what you want to see: one task card chosen, only its options below
  let task: "related" | "path" | "services" | null = null;
  function explore(): void {
    const state = host.state();
    const model = compile(state.code).model;
    if (!model) { body.append(el("p", tr("Fix the source errors before exploring relations."))); return; }
    const all = model.tables.filter(t => t.origin !== "audit");
    const tables = all.map(t => [t.name, t.name] as [string, string]);
    const count = (names: Iterable<string>) => { const keep = new Set(names); return all.filter(t => keep.has(t.name)).length; };
    task ??= state.view?.path ? "path" : state.view?.services ? "services" : "related";
    if (task === "services" && !model.services.length) task = "related";
    body.append(el("h2", tr("Explore: narrow the board to what you care about, then save it as a view"), "ws-headline"));
    body.append(el("p", tr("The full diagram has {tables}. Pick what to look at; the board narrows to it, and nothing in your source changes.", { tables: plural(all.length, "table") }), "workspace-hint ws-lead"));
    const choices = el("div", "", "ws-tasks");
    choices.setAttribute("role", "group"); choices.setAttribute("aria-label", tr("What to look at"));
    const TASKS = [
      ["related", "Focus on a table", "See one table and the tables it links to, 1 or 2 steps away."],
      ["path", "Connect two tables", "See the shortest chain of references between two tables."],
      ["services", "Filter services", model.services.length ? "Hide whole services you are not working on." : "This document has no services to filter."],
    ] as const;
    for (const [key, label, outcome] of TASKS) {
      const b = el("button", "", "ws-task"); b.type = "button";
      b.setAttribute("aria-pressed", String(task === key));
      b.disabled = key === "services" && !model.services.length;
      const board = el("span", "", "ws-board"); board.setAttribute("aria-hidden", "true"); board.innerHTML = miniBoard(key);
      b.append(board, el("span", tr(label), "ws-task-title"), el("span", tr(outcome), "ws-task-text"));
      b.addEventListener("click", () => { task = key; showTab("Explore"); (choices.children[TASKS.findIndex(t => t[0] === key)] as HTMLElement | undefined)?.focus(); });
      choices.append(b);
    }
    body.append(choices);
    const detail = el("div", "", "ws-detail");
    body.append(detail);
    const options = card(TASKS.find(t => t[0] === task)![1], detail);
    options.classList.add("ws-options");
    const result = el("p", "", "ws-result"); result.setAttribute("aria-live", "polite");
    // What the board will show, its first part standing out, and how much of the diagram that is
    const say = (text: Said, values: Record<string, string>, shown?: number) => {
      const [lead] = Object.keys(values);
      const note = shown === undefined ? [] : [" ", el("span", tr("({n} of {all} tables)", { n: shown, all: all.length }), "ws-result-note")];
      result.replaceChildren(...filled<Node | string>(tr(text), { ...values, [lead]: el("b", values[lead]) }), ...note);
    };
    const step = (n: number, label: Said, control: HTMLElement, name = label) => {
      control.setAttribute("aria-label", tr(name));
      const row = el("label", "", "ws-step"); row.append(el("span", String(n), "ws-num"), el("span", tr(label), "ws-step-label"), control); options.append(row);
    };
    if (task === "related") {
      const start = select(tables, state.related?.table);
      const direction = select([["both", tr("Both ways")], ["outgoing", tr("What it references")], ["incoming", tr("What references it")]], state.view?.direction ?? "both");
      const steps = select([["1", plural(1, "step")], ["2", plural(2, "step")]], String(state.related?.steps ?? 1));
      step(1, "Table", start); step(2, "Follow", direction, "Reference direction"); step(3, "Reach", steps, "Reference distance");
      const update = () => {
        const kept = relatedModel(model, start.value, steps.value === "2" ? 2 : 1, direction.value as Direction).tables.map(t => t.name).filter(n => n !== start.value);
        if (kept.length) say("Result: {table} + {others}", { table: start.value, others: kept.join(", ") }, count([start.value, ...kept]));
        else say("Result: {table} alone; no references in this direction", { table: start.value }, 1);
      };
      for (const c of [start, direction, steps]) c.addEventListener("change", update);
      update();
      options.append(result, actions(button("Show related", () => { host.view({ related: { table: start.value, steps: steps.value === "2" ? 2 : 1 }, view: { ...state.view, direction: direction.value as Direction, path: undefined } }); dialog.close(); }), button("Show all", () => { host.view({ related: null, view: {} }); dialog.close(); })));
    } else if (task === "path") {
      const from = select(tables, state.view?.path?.[0]); const to = select(tables, state.view?.path?.[1] ?? tables[1]?.[0]);
      step(1, "From", from, "From table"); step(2, "To", to, "To table");
      const update = () => {
        const path = relationPath(model, from.value, to.value);
        if (!path) say("Result: {none} of references connects these tables", { none: tr("no chain") });
        else say("Result: {path}", { path: path.join(" → ") }, path.length);
      };
      for (const c of [from, to]) c.addEventListener("change", update);
      update();
      options.append(result, actions(button("Show path", () => {
        const path = relationPath(model, from.value, to.value); if (!path) { message(tr("No relationship path connects these tables.")); return; }
        host.view({ related: null, view: { path: [from.value, to.value] } }); dialog.close(); host.notify(path.join(" → "));
      }), button("Show all", () => { host.view({ related: null, view: {} }); dialog.close(); })));
    } else {
      const chosen = new Set(state.view?.services ?? model.services.map(s => s.name));
      const list = el("div", "", "ws-checks");
      const update = () => {
        const shown = count(all.filter(t => !t.service || chosen.has(t.service)).map(t => t.name));
        const names = model.services.map(s => s.name).filter(s => chosen.has(s));
        if (names.length) say("Result: {services} shown", { services: names.join(", ") }, shown);
        else say("Result: {none}; only tables outside every service stay", { none: tr("no services") }, shown);
      };
      for (const service of model.services) {
        const check = el("input"); check.type = "checkbox"; check.checked = chosen.has(service.name);
        check.addEventListener("change", () => { if (check.checked) chosen.add(service.name); else chosen.delete(service.name); update(); });
        const label = el("label", "", "workspace-choice"); label.append(check, service.name); list.append(label);
      }
      const row = el("div", "", "ws-step ws-step-top"); row.append(el("span", "1", "ws-num"), el("span", tr("Services to show"), "ws-step-label"), list); options.append(row);
      update();
      options.append(el("p", tr("Tables outside every service stay visible."), "workspace-hint"), result, actions(button("Apply service filter", () => { host.view({ view: { ...state.view, services: [...chosen] } }); dialog.close(); }), button("Show all", () => { host.view({ related: null, view: {} }); dialog.close(); })));
    }
    const saved = card("Saved views", detail);
    saved.classList.add("ws-saved");
    saved.append(el("p", tr("A view remembers what you narrowed to, so you can come back to it."), "workspace-hint"));
    for (const view of host.documents.active.views) {
      const row = actions(el("span", view.name, "workspace-grow"), el("small", describeView(view.state), "ws-view-what"), button("Load view", () => { host.view({ ...view.state, reading: false }); dialog.close(); }));
      row.classList.add("ws-view"); saved.append(row);
    }
    const name = input("", tr("Name this view")); name.setAttribute("aria-label", tr("View name"));
    saved.append(actions(name, button("Save current view", () => { host.documents.saveView(name.value, state); showTab(tab); })));
  }
  function describeView(v: Pick<SharedState, "related" | "view">): string {
    if (v.view?.path) return tr("{from} to {to}", { from: v.view.path[0], to: v.view.path[1] });
    if (v.related) return [v.related.table, plural(v.related.steps, "step")].join(tr(", "));
    if (v.view?.services) return v.view.services.join(", ") || tr("No services");
    return tr(v.view?.changesOnly ? "Changed tables" : "Whole diagram");
  }

  // Relations: logical references (~>) the database never declared, found, added and edited here
  function relations(): void {
    const state = host.state();
    const model = compile(state.code).model;
    if (!model) { body.append(el("p", tr("Fix the source errors before editing relations."))); return; }
    const tables = model.tables.filter(t => t.origin !== "audit").map(t => [t.name, t.name] as [string, string]);
    const found = card("Logical relation candidates");
    const candidates = referenceCandidates(model);
    const selected = new Map<string, Candidate>();
    found.append(el("p", tr("These are name and type matches, not database constraints. Select the relations to add as logical references (~>)."), "workspace-hint"));
    if (!candidates.length) found.append(el("p", tr("No unlinked *_id columns have a matching primary key."), "workspace-hint"));
    for (const c of candidates) {
      const check = el("input"); check.type = "checkbox";
      const key = `${c.child}\0${c.column}`;
      check.addEventListener("change", () => {
        if (check.checked && selected.has(key)) { check.checked = false; message(tr("Choose only one target per source column.")); return; }
        if (check.checked) selected.set(key, c); else selected.delete(key);
      });
      const label = el("label", "", "workspace-choice"); label.append(check, `${c.child}.${c.column} → ${c.parent}.${c.target}`, el("small", c.reason)); found.append(label);
    }
    if (candidates.length) found.append(actions(button("Add selected relations", () => { if (!selected.size) { message(tr("Select at least one candidate.")); return; } host.documents.checkpoint("Before adding logical references"); host.edit(addLogicalReferences(state.code, [...selected.values()])); showTab(tab); })));
    const existing = card("Existing logical relations");
    const logical = model.relations.filter(r => r.kind === "logical" && !r.childColumns && r.origin !== "audit");
    if (!logical.length) existing.append(el("p", tr("No logical references yet."), "workspace-hint"));
    for (const r of logical) existing.append(actions(
      el("span", `${r.child}.${r.childColumn} → ${r.parent}.${r.parentColumn}`, "workspace-grow"),
      button("Remove", () => { host.documents.checkpoint("Before removing a logical reference"); host.edit(removeLogicalReference(state.code, r.child, r.childColumn)); showTab(tab); }),
    ));
    const edit = card("Add or edit a logical relation");
    const child = select(tables); const parent = select(tables);
    const childCol = select([]); const parentCol = select([]);
    const columns = (table: HTMLSelectElement, column: HTMLSelectElement) => {
      column.replaceChildren(...(model.tables.find(t => t.name === table.value)?.columns ?? []).map(c => { const o = el("option", c.name); o.value = c.name; return o; }));
    };
    child.addEventListener("change", () => columns(child, childCol)); parent.addEventListener("change", () => columns(parent, parentCol)); columns(child, childCol); columns(parent, parentCol);
    const sourceRow = el("div", "", "ws-row"); sourceRow.append(field("Source table", child), field("Source column", childCol));
    const targetRow = el("div", "", "ws-row"); targetRow.append(field("Target table", parent), field("Target column", parentCol));
    edit.append(sourceRow, targetRow, actions(button("Save logical relation", () => {
      host.documents.checkpoint("Before adding a logical reference");
      host.edit(addLogicalReferences(state.code, [{ child: child.value, column: childCol.value, parent: parent.value, target: parentCol.value, reason: "Manual" }], true)); showTab(tab);
    })));
  }

  function compare(): void {
    const base = el("textarea"); base.rows = 10; base.spellcheck = false; base.value = host.state().base ?? "";
    const running = host.state().base;
    const now = running ? compile(running).model : null, current = running ? host.model() : null;
    if (now && current) {
      const changes = diff(now, current).changes;
      const card = el("div", "", "ws-diff");
      card.append(el("p", changes.length ? tr("{n} changes from the older version", { n: changes.length }) : tr("No changes from the older version"), "ws-diff-head"));
      for (const c of changes) {
        const row = el("p", "", "ws-diff-row");
        row.append(el("span", tr(c.kind), `ws-diff-kind is-${c.kind}`), el("code", `${c.table}${c.column ? `.${c.column}` : ""}`), el("small", c.details.map(sayChange).join(tr(", "))));
        card.append(row);
      }
      body.append(card);
    }
    body.append(el("p", tr("Compare an older .erd or .sql file with the current document. The current source remains editable."), "workspace-hint"));
    body.append(field("Older version", base), field("Open baseline file", file(".erd,.sql,text/plain", (_name, source) => {
      const converted = looksLikeSql(source) ? fromSql(source) : null; base.value = converted?.source ?? source;
      message(converted ? converted.notes.map(noteText).join("\n") : tr("Baseline loaded."));
    })));
    const changed = el("input"); changed.type = "checkbox"; changed.checked = host.state().view?.changesOnly ?? false;
    const label = el("label", "", "workspace-choice"); label.append(changed, tr("Show changed tables and their neighbors only")); body.append(label);
    body.append(actions(button("Compare versions", () => {
      const before = compile(base.value); const after = compile(host.state().code);
      if (!before.model || !after.model) throw new Error(tr("Both versions must compile. Check the baseline and current source."));
      const count = diff(before.model, after.model).changes.length;
      host.view({ base: base.value, related: null, view: { changesOnly: changed.checked } });
      // The board is where the changes show, so the panel gets out of the way
      dialog.close();
      host.notify(count ? tr("{n} changes marked on the board", { n: count }) : tr("No changes from the older version"));
    }), ...(host.state().base ? [button("Stop comparing", () => { host.view({ base: null, view: {} }); dialog.close(); })] : [])));
  }
  return {
    show(name = tab) { returned = document.activeElement as HTMLElement; showTab(name); if (!dialog.open) dialog.showModal(); close.focus(); },
    refresh() { if (dialog.open) showTab(tab); },
  };
}

/** A tiny still board for each Explore task: four tables and a service area, the part the task keeps
 *  drawn in full and the rest faded, in the board's own colors */
const MINI_TABLES: [string, number, number, string[]][] = [
  ["users", 40, 70, ["id"]],
  ["orders", 300, 40, ["id", "user_id", "status"]],
  ["order_items", 560, 40, ["id", "order_id", "quantity"]],
  ["payments", 300, 240, ["id", "order_id", "payer_id"]],
];
const MINI_LINKS: [string, string][] = [
  ["users-orders", "M300 97 C255 97 255 108 210 108"],
  ["orders-order_items", "M560 97 C515 97 515 78 470 78"],
  ["orders-payments", "M470 297 C385 297 385 78 300 78"],
  ["users-payments", "M300 316 C255 316 255 108 210 108"],
];
export function miniBoard(task: "related" | "path" | "services"): string {
  const lit = task === "related" ? ["orders"] : task === "path" ? ["users", "orders", "order_items"] : [];
  const litLinks = task === "path" ? ["users-orders", "orders-order_items"] : [];
  const dim = task === "path" ? ["payments", "orders-payments", "users-payments"] : task === "services" ? ["accounts", "users", "users-orders", "users-payments"] : [];
  const cls = (name: string, base: string) => `${base}${lit.includes(name) || litLinks.includes(name) ? " on" : ""}${dim.includes(name) ? " dim" : ""}`;
  const s = [`<svg viewBox="0 0 760 360" xmlns="http://www.w3.org/2000/svg">`];
  s.push(`<g class="${cls("accounts", "mb-area")}"><rect x="24" y="30" width="202" height="121" rx="12"/><text x="36" y="52">accounts</text></g>`);
  for (const [name, d] of MINI_LINKS) s.push(`<path class="${cls(name, "mb-line")}" d="${d}"/>`);
  for (const [name, x, y, cols] of MINI_TABLES) {
    const h = 32 + cols.length * 19;
    s.push(`<g class="${cls(name, "mb-t")}"><rect x="${x}" y="${y}" width="170" height="${h}" rx="8"/><text class="mb-name" x="${x + 12}" y="${y + 18}">${name}</text><line x1="${x}" x2="${x + 170}" y1="${y + 26}" y2="${y + 26}"/>`);
    cols.forEach((c, i) => s.push(`<text class="${i ? "mb-col" : "mb-pk"}" x="${x + 12}" y="${y + 43 + i * 19}">${c}</text>`));
    s.push(`</g>`);
  }
  s.push(`</svg>`);
  return s.join("");
}
