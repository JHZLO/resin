// The flowchart page: a text on the left, a board on the right, and one flowchart in both. The text is
// what is kept. Whatever the hand does on the board becomes an edit of the text (src/flow/edit.ts),
// and whatever changes the text, typing included, draws the board anew. So undo is one list, and a
// flow can be read, shared and compared as text however it was made.

import { invertedEffects, isolateHistory, redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import checkout from "../../examples/checkout.flow";
import type { Diagnostic } from "../../src/diagnostics.ts";
import { addShape, changesBetween, clearLayout, connect, freeServiceName, moveToService, nameFrom, place, reconnect, remove, renameService, renameShape, setAsync, setConnectionLabel, setKind, setLabel } from "../../src/flow/edit.ts";
import { STEP, beside, layoutFlow, placeFlow } from "../../src/flow/geometry.ts";
import { type CompileFlowResult, type Direction, type FlowModel, type FlowPoint, NODE_KINDS, type NodeKind, compileFlow, lintFlow } from "../../src/flow/index.ts";
import { type FlowScene, flowScene, lineKeys } from "../../src/flow/scene.ts";
import { sceneSvg } from "../../src/flow/svg.ts";
import type { SvgLook } from "../../src/svg.ts";
import { createEditor } from "../editor.ts";
import { fileName, saveFile, svgToPng } from "../files.ts";
import { RenderClient } from "../render-client.ts";
import { pack, unpack } from "../share.ts";
import { showStars } from "../stars.ts";
import { isDark, themeButton } from "../theme.ts";
import { Bar, KIND_NAMES, walk } from "./bar.ts";
import { Board, type Part, type Selection, type ShowOptions, type Side } from "./canvas.ts";
import { type FlowFile, FlowFiles } from "./documents.ts";
import { KIND_ICONS } from "./icons.ts";
import { FLOW, type Marks, mark } from "./language.ts";
import { Pill } from "./pill.ts";
import { type Ending, Writer } from "./writer.ts";

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform);
const phone = matchMedia("(max-width: 700px)");

// ---- the file that is open ----

const files = new FlowFiles((() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})());
const newFile = (title: string, source: string, direction: Direction = "right"): FlowFile => ({ id: crypto.randomUUID(), title: files.free(title), source, direction, at: Date.now() });
let file: FlowFile = files.active() ?? files.list()[0] ?? newFile("Checkout", checkout);
/** A flowchart nobody has chosen a direction for yet: it takes the one that shows it larger */
let undecided = !files.list().length;

let saveTimer = 0;
/** Kept a moment after the last change, and at once when the page goes away */
function save(): void {
  clearTimeout(saveTimer);
  file.at = Date.now();
  saveTimer = window.setTimeout(saveNow, 250);
}
function saveNow(): void {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  const kept = files.save(file);
  byId("save-status").textContent = kept ? "Saved locally" : "Not saved";
  byId("workspace-open").classList.toggle("is-unsaved", !kept);
}
window.addEventListener("pagehide", saveNow);

// ---- telling ----

let toastTimer = 0;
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
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), action ? 6000 : 2200);
}
/** For a screen reader: what the hand sees happen on the board */
const say = (message: string): void => void (byId("say").textContent = message);

// ---- from the text to the board ----

interface Draw extends ShowOptions {
  /** Bring the flowchart into view: whatever the view was, or when text that was typed has laid it out
   *  anew and nobody has moved the view. What the hand draws stays under the hand */
  fit?: "always" | "typed";
  /** Once it is on the board */
  then?: () => void;
}

const client = new RenderClient();
let compiled: CompileFlowResult = compileFlow("");
let findings: Diagnostic[] = [];
/** The findings that are told: they wait until the drawing rests */
let told: Diagnostic[] = [];
/** Where every shape is, as the board shows it */
let at = new Map<string, FlowPoint>();
let turn = 0;
let running: Promise<unknown> | null = null;

/** The automatic layout, one at a time: while one is under way only the newest request waits */
async function layout(model: FlowModel): Promise<Map<string, FlowPoint> | null> {
  const mine = ++turn;
  while (running) await running.catch(() => {});
  if (mine !== turn) return null;
  const work = client.run(async (elk) => {
    if (!undecided) return { direction: file.direction, at: await layoutFlow(model, elk, file.direction) };
    const [right, down] = [await layoutFlow(model, elk, "right"), await layoutFlow(model, elk, "down")];
    const size = (positions: Map<string, FlowPoint>, direction: Direction) => {
      const { w, h } = flowScene(model, positions, direction).bounds;
      return board.view.scaleFor(w, h);
    };
    return size(down, "down") > size(right, "right") ? { direction: "down" as const, at: down } : { direction: "right" as const, at: right };
  });
  running = work;
  try {
    const next = await work;
    if (mine !== turn) return null;
    // One or two shapes say nothing yet about how the flow will run
    if (model.shapes.length > 2) undecided = false;
    if (file.direction !== next.direction) {
      file.direction = next.direction;
      syncHistory();
    }
    return next.at;
  } finally {
    running = null;
  }
}

function draw(options: Draw = {}): void {
  const { model } = compiled;
  if (!model) return;
  const show = (positions: Map<string, FlowPoint>) => {
    at = positions;
    const refit = options.fit === "always" || (options.fit === "typed" && (first || (!model.placed && board.view.fitted)));
    board.show(sceneOf(model), file.direction, options);
    if (refit && model.shapes.length) board.overview(options.animate !== false && !first);
    else if (refit) board.view.actualSize(false);
    first &&= !model.shapes.length;
    byId("empty").hidden = model.shapes.length > 0;
    const mine = turn;
    options.then?.();
    if (mine === turn) writer.rest();
    if (!board.busy) point({ on: selectedLines(board.selection) });
    syncBar();
  };
  if (model.placed || !model.shapes.length) {
    turn++;
    return show(placeFlow(model, file.direction));
  }
  layout(model).then((positions) => positions && show(positions), () => {
    writer.rest();
    toast("Could not lay the flowchart out. Change it to try again.");
  });
}
/** The shapes under the hand */
let held: ReadonlySet<string> | null = null;
/** How long it took to lead every connector, in milliseconds */
let effort = 0;
/** In a large flowchart that takes longer than a frame has: while shapes are moved only their own
 *  connectors are led anew, and the others make way once the shapes are let go */
const spared = (): boolean => held !== null && effort > 8;
function sceneOf(model: FlowModel): FlowScene {
  if (spared()) return flowScene(model, at, file.direction, new Map(board.scene.lines.flatMap((l) => (held!.has(l.from) || held!.has(l.to) ? [] : [[l.key, l.points] as const]))));
  const start = performance.now();
  const scene = flowScene(model, at, file.direction);
  effort = performance.now() - start;
  return scene;
}
/** No shape of this file has been shown yet */
let first = true;

/** What the next change of the text is, when it comes from the board */
let edit: Draw | null = null;
let typing = 0;

/** `typed`: someone is writing. A line is wrong until it is finished, so an error is told only after a
 *  pause; editing on the board is off at once, and on again at once */
function read(text: string, typed = false): void {
  compiled = compileFlow(text);
  findings = compiled.model ? lintFlow(compiled.doc) : [];
  waitToTell();
  const locked = !compiled.model;
  if (locked && !board.locked) setTool(null, false);
  board.locked = locked;
  const tellLock = () => {
    document.body.classList.toggle("is-locked", locked);
    syncStatus();
  };
  clearTimeout(lockTimer);
  if (locked && typed && !document.body.classList.contains("is-locked")) lockTimer = window.setTimeout(tellLock, 800);
  else tellLock();
  syncHistory();
}
let lockTimer = 0;

function onText(text: string): void {
  const how = edit;
  edit = null;
  file.source = text;
  save();
  clearTimeout(typing);
  if (how) {
    read(text);
    return draw(how);
  }
  // While someone types the board waits for a short pause: half a word is not a shape
  typing = window.setTimeout(() => {
    read(text, true);
    draw({ fit: "typed" });
  }, 120);
}

/** Change the text from the board. `join`: one step to undo, together with the change before it.
 *  `turn`: the direction it is read in from now on */
function apply(next: string, how: Draw & { join?: boolean; quiet?: boolean; turn?: Direction } = {}): void {
  const { join, quiet, turn = file.direction, ...options } = how;
  const before = editor.getText();
  const changes = changesBetween(before, next);
  const effects = turn === file.direction ? [] : [turning.of({ from: file.direction, to: turn })];
  if (!changes.length && !effects.length) return draw(options);
  edit = options;
  const { view } = editor;
  view.dispatch(join ? { changes, userEvent: "input.type.compose" } : { changes, effects, userEvent: "input.board", annotations: isolateHistory.of("before") });
  if (quiet) return;
  point({ flash: linesOf(editor.getText(), before) });
}

/** The direction is not part of the text, but undo takes it back together with the text */
const turning = StateEffect.define<{ from: Direction; to: Direction }>();
const directions = [
  invertedEffects.of((tr) => tr.effects.flatMap((e) => (e.is(turning) ? [turning.of({ from: e.value.to, to: e.value.from })] : []))),
  EditorView.updateListener.of((u) => {
    for (const e of u.transactions.flatMap((tr) => tr.effects)) {
      if (!e.is(turning)) continue;
      file.direction = e.value.to;
      undecided = false;
      edit = { ...edit, fit: "always" };
    }
    // With a change of the text the drawing comes from there
    if (!edit || u.docChanged || !u.transactions.some((tr) => tr.effects.some((e) => e.is(turning)))) return;
    const how = edit;
    edit = null;
    save();
    syncHistory();
    draw(how);
  }),
];

/** The lines of a text that are not in the text before it */
function linesOf(after: string, before: string): number[] {
  const out: number[] = [];
  let line = 1;
  let from = 0;
  const lines = after.split("\n");
  for (const c of changesBetween(after, before)) {
    // From the new text back to the old one: what would have to go is what is new
    while (line <= lines.length && from + lines[line - 1].length < c.from) from += lines[line++ - 1].length + 1;
    for (let l = line, start = from; l <= lines.length && start < c.to; start += lines[l++ - 1].length + 1) if (lines[l - 1].trim()) out.push(l);
  }
  return out;
}

const source = (): string => editor.getText();
const shapeOf = (name: string) => compiled.model?.shapes.find((s) => s.name === name);
const nodeOf = (name: string) => compiled.doc.nodes.find((n) => n.name.text === name);
const positionOf = (name: string) => compiled.doc.layout?.positions.find((p) => p.name.text === name);
/** What the connections of the document are called on the board, in their order. The board itself may
 *  still show the text before this one */
const keys = (): string[] => lineKeys(compiled.doc.connections.map((c) => ({ from: c.from.text, to: c.to.text })));
const indexOf = (key: string): number => keys().indexOf(key);

/** The text with every shape where it is now, and some of them elsewhere */
function placed(text: string, positions: Iterable<[string, FlowPoint]>): string {
  return place(text, new Map([...(compiled.model?.placed ? [] : at), ...positions]));
}

/** What a connection out of a shape says before anyone has said it: the answers of a choice */
function answer(from: string): string | null {
  if (shapeOf(from)?.kind !== "choice") return null;
  const said = new Set(compiled.model!.connections.filter((c) => c.from === from).map((c) => c.label));
  return said.size === 0 ? "yes" : said.size === 1 && said.has("yes") ? "no" : null;
}

// ---- the board ----

const FORWARD: Record<Direction, Side> = { right: 0, down: 1 };
const SIDES = ["right", "down", "left", "up"] as const;

const board = new Board(byId("viewport"), byId("content"), {
  select(selection) {
    if (!drawing) syncSelection(selection);
  },
  move(positions, begins) {
    held = new Set(positions.keys());
    drawing = true;
    apply(placed(source(), positions), { join: !begins, quiet: true });
    drawing = false;
  },
  leave(names) {
    drawing = true;
    apply(moveToService(source(), names, null), { join: true, quiet: true });
    drawing = false;
  },
  moved(names, into) {
    const rest = spared();
    held = null;
    if (into !== null) apply(moveToService(source(), names, into), { join: true, animate: true });
    else if (rest) draw();
    if (into === null) point({ on: selectedLines(board.selection), flash: names.flatMap((n) => positionOf(n)?.span.line ?? []) });
    say(into !== null ? `Moved into ${into}` : "Moved");
  },
  unmove() {
    held = null;
    step(true, true);
  },
  connect(from, to) {
    apply(connect(source(), { from, to, label: answer(from) }), { then: () => selectLine(from, to) });
    say(`Connected ${labelOf(from)} to ${labelOf(to)}`);
  },
  extend(from, spot) {
    follow(from, "step", board.serviceAt(spot, from), () => spot);
  },
  next: (from, side) => next(from, side, true),
  reconnect(key, end, name) {
    const index = indexOf(key);
    if (index < 0) return draw();
    apply(reconnect(source(), index, end, name), { then: () => board.select({ shapes: new Set(), line: board.scene.lines[index]?.key ?? null }) });
  },
  place(kind, spot, service) {
    const added = addShape(source(), kind, { service });
    setTool(null);
    apply(placed(added.source, [[added.name, spot]]), { then: () => writeNew(added.name) });
    say(`${KIND_NAMES[kind]} added`);
  },
  rename: (part) => write(part),
  frame: (animate) => {
    bar.place(animate);
    byId("zoom-level").textContent = `${Math.round(board.view.scale * 100)}%`;
  },
});
/** The board is being drawn from inside one of its own gestures */
let drawing = false;

const labelOf = (name: string): string => shapeOf(name)?.label ?? name;
const only = (selection: Selection = board.selection): string | null => (selection.shapes.size === 1 ? [...selection.shapes][0] : null);

function selectLine(from: string, to: string): void {
  const line = board.scene.lines.filter((l) => l.from === from && l.to === to).pop();
  if (line) board.select({ shapes: new Set(), line: line.key });
}

/** A new shape that follows another one */
function follow(from: string, kind: NodeKind, service: string | null, where: ((name: string) => FlowPoint) | null, animate = true): void {
  const added = addShape(source(), kind, { service });
  const text = where ? placed(added.source, [[added.name, where(added.name)]]) : added.source;
  const joined = connect(text, { from, to: added.name, label: answer(from) });
  writer.ready();
  apply(joined, { animate, then: () => writeNew(added.name) });
  say(`${KIND_NAMES[kind]} added after ${labelOf(from)}`);
}

/** The next step on one side of a shape. Forward, a flow laid out for you stays laid out for you */
function next(from: string, side: Side, animate: boolean): void {
  const model = compiled.model;
  const shape = shapeOf(from);
  if (!model || !shape) return;
  const auto = !model.placed && side === FORWARD[file.direction];
  follow(from, "step", shape.service, auto ? null : () => beside(model, at, { kind: "step", label: "" }, shape, SIDES[side]), animate);
}

// ---- writing on the board ----

let writing: (Part & { fresh?: boolean }) | null = null;

const writer = new Writer(
  byId("content"),
  (text) => {
    const model = compiled.model;
    if (!writing || !model || "service" in writing) return;
    // The shape grows with its text, where it stands: the text of the document waits for the end
    const part = writing;
    const line = "line" in part ? indexOf(part.line) : -1;
    const shown: FlowModel = {
      ...model,
      shapes: model.shapes.map((s) => ("shape" in part && s.name === part.shape ? { ...s, label: text || " " } : s)),
      connections: model.connections.map((c, i) => (i === line ? { ...c, label: text || null } : c)),
    };
    board.show(flowScene(shown, at, file.direction), file.direction);
  },
  (text, how) => finish(text, how),
);

const WRAP: Record<NodeKind, number> = { start: 172, step: 172, choice: 116, store: 148, end: 172 };

function write(part: Part, fresh = false): void {
  if (board.locked) return;
  writing = { ...part, fresh };
  if ("shape" in part) {
    const s = board.scene.shapes.find((shape) => shape.name === part.shape);
    if (!s) return;
    const label = nodeOf(s.name)?.label?.text ?? "";
    board.reveal(s.name);
    // A little room to spare, but not in a choice: there the text would reach its edges
    writer.start({ at: { x: s.x, y: s.y + (s.kind === "store" ? 7 : 0) }, width: WRAP[s.kind] + (s.kind === "choice" ? 0 : 8), text: label, hint: KIND_NAMES[s.kind], label: `Text of the ${s.kind} shape`, look: s.kind === "start" ? "solid" : "shape" });
  } else if ("line" in part) {
    const l = board.scene.lines.find((line) => line.key === part.line);
    if (!l) return;
    writer.start({ at: l.at, width: 160, text: l.label ?? "", hint: "Label", label: "Label of the connection", look: "line" });
  } else {
    const a = board.scene.areas.find((area) => area.name === part.service);
    if (!a) return;
    writer.start({ at: { x: a.x + 16, y: a.y + 23 }, width: Math.max(120, a.w - 32), text: a.name, hint: "Service", label: "Name of the service", look: "service", align: "left" });
  }
  board.hideText(part);
  syncBar();
}

function writeNew(name: string): void {
  board.select({ shapes: new Set([name]), line: null });
  write({ shape: name }, true);
}

function finish(text: string, how: Ending): void {
  const part = writing;
  writing = null;
  board.hideText(null);
  if (!part) return;
  if (how === "tab" && "shape" in part) writer.ready();
  else if (how !== "blur") byId("viewport").focus({ preventScroll: true });
  const animate = how === "blur";
  if ("shape" in part) {
    const { shape: name, fresh } = part;
    const then = () => {
      const own = renamed ?? name;
      if (how === "tab") next(own, FORWARD[file.direction], false);
      else if (how !== "blur") board.reveal(own);
    };
    let out = source();
    let renamed: string | undefined;
    if (text !== (nodeOf(name)?.label?.text ?? "")) {
      out = setLabel(out, name, text);
      // A shape that has only a number is called what it says from now on
      const given = /^(?:start|step|choice|store|end)\d+$/.test(name) ? nameFrom(text, new Set(compiled.doc.nodes.map((n) => n.name.text).filter((n) => n !== name))) : null;
      if (given && given !== name) {
        out = renameShape(out, name, given);
        renamed = given;
      }
    }
    apply(out, { join: fresh, animate, then, ...(renamed ? { renamed: { from: name, to: renamed } } : {}) });
  } else if ("line" in part) {
    apply(setConnectionLabel(source(), indexOf(part.line), text), { animate });
  } else {
    const taken = text !== part.service && compiled.doc.services.some((s) => s.name.text === text);
    if (taken) toast(`There is already a service called ${text}`);
    apply(!taken ? renameService(source(), part.service, text) : source(), { join: part.fresh, animate });
  }
}

// ---- the bar over the selection ----

const bar = new Bar(byId("ctx"), board, {
  kind(kind) {
    const name = only();
    if (name) apply(setKind(source(), name, kind));
  },
  async(async) {
    const { line } = board.selection;
    if (line) apply(setAsync(source(), indexOf(line), async));
  },
  write: () => writeSelected(),
  service(choice) {
    const names = [...board.selection.shapes];
    const name = choice === "" ? freeServiceName(compiled.doc) : choice;
    // A new service gets its name right away, as a new shape gets its text
    if (choice === "") writer.ready();
    apply(moveToService(source(), names, name), { then: choice === "" ? () => write({ service: name! }, true) : undefined });
  },
  remove: () => removeSelected(true),
});
bar.quiet = () => board.busy || writer.open || tool !== null || board.locked;

function writeSelected(): void {
  const name = only();
  if (name) write({ shape: name });
  else if (board.selection.line) write({ line: board.selection.line });
}

function removeSelected(animate: boolean): void {
  const { shapes, line } = board.selection;
  if (!shapes.size && !line) return;
  // At once: until the drawing follows, the same key pressed again must not find it a second time
  board.select({ shapes: new Set(), line: null });
  apply(remove(source(), { shapes, connections: line ? [indexOf(line)] : [] }), { animate });
  say(line ? "Connection deleted" : shapes.size === 1 ? "Shape deleted" : `${shapes.size} shapes deleted`);
}

const plain = (message: string): string => message.replace(/`/g, "");

function syncBar(): void {
  const { shapes, line } = board.selection;
  const picked = [...shapes].flatMap((n) => shapeOf(n) ?? []);
  if (line) {
    const l = board.scene.lines.find((x) => x.key === line);
    return bar.show(l ? { is: "line", async: l.async, label: l.label !== null } : null);
  }
  if (!picked.length) return bar.show(null);
  const services = new Set(picked.map((s) => s.service));
  const own = picked.length === 1 ? nodeOf(picked[0].name) : undefined;
  const note = own && told.find((d) => d.span.line === own.name.span.line);
  bar.show({
    is: "shapes",
    count: picked.length,
    kind: picked.length === 1 ? picked[0].kind : null,
    service: services.size === 1 ? picked[0].service : undefined,
    services: compiled.model?.services ?? [],
    note: note?.hint ? plain(note.hint.replace(/^./, (c) => c.toUpperCase())) : null,
  });
}

/** The lines that write what is selected */
function selectedLines(selection: Selection): number[] {
  const lines = [...selection.shapes].flatMap((n) => [nodeOf(n)?.span.line ?? 0, positionOf(n)?.span.line ?? 0]);
  const connection = selection.line ? compiled.doc.connections[indexOf(selection.line)] : undefined;
  return connection ? [...lines, connection.span.line] : lines;
}

/** What is selected on the board is marked in the text, and brought into view there */
function syncSelection(selection: Selection): void {
  const lines = selectedLines(selection);
  const inText = byId("editor").contains(document.activeElement);
  point({ on: lines, ...(inText ? {} : { reveal: lines[0] }) });
  syncBar();
}

const point = (marks: Marks & { reveal?: number }): void => mark(editor.view, marks);

// ---- what the checks have to say ----

let restTimer = 0;
/** Advice waits until the drawing rests: a shape that has just been made is not wrong yet. What is no
 *  longer true goes at once */
function waitToTell(): void {
  clearTimeout(restTimer);
  tell(findings.filter((d) => told.some((t) => t.message === d.message)));
  restTimer = window.setTimeout(() => {
    if (board.busy || writer.open) return waitToTell();
    tell(findings);
    syncStatus();
    syncBar();
  }, 1600);
}
function tell(next: Diagnostic[]): void {
  told = next;
  editor.showDiagnostics([...compiled.diagnostics, ...told]);
  board.flag(new Set(told.flatMap((d) => (d.rule === "choice-label" ? [] : (compiled.doc.nodes.find((n) => n.name.span.line === d.span.line)?.name.text ?? [])))));
}

function syncStatus(): void {
  const errors = compiled.diagnostics.filter((d) => d.severity === "error");
  const problems = errors.length ? errors : [...compiled.diagnostics, ...told];
  const many = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
  const count = byId("problem-count");
  count.dataset.state = errors.length ? "error" : problems.length ? "warning" : "ok";
  count.textContent = errors.length ? many(errors.length, "error") : problems.length ? many(problems.length, "note") : "No problems";
  const isle = byId("isle");
  isle.dataset.state = errors.length ? "error" : "ok";
  if (errors.length) isle.querySelector("b")!.textContent = `${many(errors.length, "error")} in the text`;
  isle.toggleAttribute("inert", !errors.length);
  const { nodes, connections } = compiled.doc;
  byId("stats").textContent = nodes.length ? `${many(nodes.length, "shape")}, ${many(connections.length, "connection")}` : "";
  if (!problems.length) openProblems = false;
  const list = byId("problems");
  list.hidden = !(errors.length || openProblems);
  count.setAttribute("aria-expanded", String(!list.hidden));
  list.replaceChildren(...problems.map((d) => {
    const item = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = `problem is-${d.severity}`;
    const [where, what, hint] = ["problem-where", "problem-what", "problem-hint"].map((c) => {
      const s = document.createElement("span");
      s.className = c;
      return s;
    });
    where.textContent = `${d.span.line}:${d.span.col}`;
    what.textContent = plain(d.message);
    hint.textContent = plain(d.hint ?? "");
    b.append(where, what, ...(d.hint ? [hint] : []));
    b.addEventListener("click", () => editor.focusAt(d.span.line, d.span.col));
    item.append(b);
    return item;
  }));
}
let openProblems = false;
byId("problem-count").addEventListener("click", () => {
  if (byId("problem-count").dataset.state === "error") return goToProblem();
  openProblems = !openProblems;
  syncStatus();
});
function goToProblem(): void {
  const d = compiled.diagnostics.find((x) => x.severity === "error");
  if (!d) return;
  if (folded()) fold(false);
  editor.focusAt(d.span.line, d.span.col);
}
byId("isle").addEventListener("click", goToProblem);

// ---- the editor ----

const editor = createEditor(byId("editor"), file.source, onText, (line, col) => {
  byId("cursor-pos").textContent = `Ln ${line}, Col ${col}`;
  if (byId("editor").contains(document.activeElement)) cue(line);
}, undefined, { ...FLOW, language: [FLOW.language, directions] });

/** Point at what the cursor is on */
function cue(line: number | null): void {
  const node = compiled.doc.nodes.find((n) => n.span.line === line);
  const position = compiled.doc.layout?.positions.find((p) => p.span.line === line);
  const connection = compiled.doc.connections.findIndex((c) => c.span.line === line);
  board.cue(new Set([node?.name.text ?? position?.name.text ?? []].flat()), keys()[connection] ?? null);
}
byId("editor").addEventListener("focusout", () => cue(null));
byId("editor").addEventListener("focusin", () => {
  if (board.selection.shapes.size || board.selection.line) board.select({ shapes: new Set(), line: null });
});

function step(back: boolean, animate: boolean): void {
  if (!(back ? undoDepth : redoDepth)(editor.view.state)) return;
  const had = new Set(compiled.model?.shapes.map((s) => s.name));
  edit = {
    animate,
    // What comes back is what the eye and the keys go to
    then() {
      const again = board.scene.shapes.map((s) => s.name).filter((n) => !had.has(n));
      if (!again.length) return;
      board.select({ shapes: new Set(again), line: null });
      board.reveal(again[0], animate);
    },
  };
  (back ? undo : redo)(editor.view);
  edit = null;
}
function syncHistory(): void {
  byId<HTMLButtonElement>("undo").disabled = !undoDepth(editor.view.state);
  byId<HTMLButtonElement>("redo").disabled = !redoDepth(editor.view.state);
  byId<HTMLButtonElement>("tidy").disabled = !compiled.model?.placed;
  const down = file.direction === "down";
  const turnButton = byId("direction");
  turnButton.dataset.direction = file.direction;
  turnButton.title = down ? "Read to the right" : "Read downward";
  turnButton.setAttribute("aria-label", turnButton.title);
}
byId("undo").addEventListener("click", () => step(true, true));
byId("redo").addEventListener("click", () => step(false, true));

/** Give the shapes back to the automatic layout, in one direction */
function tidy(direction: Direction): void {
  const was = compiled.model?.placed;
  apply(clearLayout(source()), { turn: direction, fit: "always" });
  if (was) toast("Laid out again", { label: "Undo", run: () => step(true, true) });
}
byId("tidy").addEventListener("click", () => tidy(file.direction));
byId("direction").addEventListener("click", () => tidy(file.direction === "down" ? "right" : "down"));

// ---- the tools ----

let tool: NodeKind | null = null;
const tools = byId("tools");
const toolPill = new Pill(tools);
const toolButton = (kind: NodeKind | null) => tools.querySelector<HTMLElement>(kind ? `[data-tool="${kind}"]` : '[data-tool=""]')!;
for (const [i, kind] of NODE_KINDS.entries()) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.tool = kind;
  b.title = `${KIND_NAMES[kind]}: click, then place it, or drag it onto the board (${i + 1})`;
  b.innerHTML = `${KIND_ICONS[kind]}<span>${KIND_NAMES[kind]}</span>`;
  tools.append(b);
}

function setTool(kind: NodeKind | null, animate = true): void {
  if (kind && board.locked) return;
  tool = kind;
  board.setTool(kind);
  if (kind) board.select({ shapes: new Set(), line: null });
  for (const b of tools.querySelectorAll<HTMLElement>("[data-tool]")) b.setAttribute("aria-pressed", String(b.dataset.tool === (kind ?? "")));
  toolPill.to(toolButton(kind), animate);
  bar.place();
}

// A press on a tool takes it in hand; a drag carries it to the board in one go
tools.addEventListener("pointerdown", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("[data-tool]");
  if (!b || e.button !== 0) return;
  const kind = (b.dataset.tool || null) as NodeKind | null;
  const from = { x: e.clientX, y: e.clientY };
  let dragged = false;
  b.setPointerCapture(e.pointerId);
  const move = (m: PointerEvent) => {
    if (!dragged && (!kind || board.locked || Math.hypot(m.clientX - from.x, m.clientY - from.y) < 5)) return;
    if (!dragged) setTool(kind);
    dragged = true;
    board.carry(m.clientX, m.clientY);
  };
  const up = (u: PointerEvent) => {
    b.removeEventListener("pointermove", move);
    b.removeEventListener("pointerup", up);
    b.removeEventListener("pointercancel", up);
    if (!dragged) return;
    // The click that follows the drag is not a press of the button
    b.addEventListener("click", (c) => c.stopImmediatePropagation(), { once: true, capture: true });
    window.setTimeout(() => b.dispatchEvent(new MouseEvent("click")), 0);
    const over = document.elementFromPoint(u.clientX, u.clientY);
    const spot = u.type === "pointerup" && over && byId("viewport").contains(over) ? board.boardPoint(u.clientX, u.clientY) : null;
    if (spot) board.placeTool(spot);
    else setTool(null);
  };
  b.addEventListener("pointermove", move);
  b.addEventListener("pointerup", up);
  b.addEventListener("pointercancel", up);
});
tools.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("[data-tool]");
  if (!b) return;
  const kind = (b.dataset.tool || null) as NodeKind | null;
  // From the keyboard there is no pointer to place it with: it goes to the middle
  if (kind && e.detail === 0 && e.isTrusted) return placeInMiddle(kind);
  setTool(kind === tool ? null : kind);
});

function placeInMiddle(kind: NodeKind): void {
  const model = compiled.model;
  if (!model || board.locked) return;
  const spot = model.shapes.length ? beside(model, at, { kind, label: "" }, null, file.direction) : board.center();
  const added = addShape(source(), kind);
  setTool(null, false);
  apply(placed(added.source, [[added.name, spot]]), { animate: false, then: () => writeNew(added.name) });
}

// ---- the keyboard ----

const viewport = byId("viewport");
let touching = false;
viewport.addEventListener("pointerdown", (e) => {
  touching = e.pointerType === "touch";
  if (touching && writer.open && !(e.target as Element).closest(".fl-write")) viewport.focus({ preventScroll: true });
});
viewport.addEventListener("pointerup", () => {
  if (!writer.open) viewport.focus({ preventScroll: true });
});
// After a tap the browser presses a mouse button as well: it must not take the focus from the text
// the tap has just opened
viewport.addEventListener("mousedown", (e) => {
  if (touching && writer.open && !(e.target as Element).closest(".fl-write")) e.preventDefault();
});

const ARROWS: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowUp: [0, -1] };

/** The arrow key that is down has moved something */
let nudging = false;
/** Move what is selected by the grid; with Alt go to the shape in that direction instead */
function arrow(dx: number, dy: number, e: KeyboardEvent): void {
  const { shapes } = board.scene;
  if (!shapes.length || board.selection.line) return;
  const from = only();
  if (!board.selection.shapes.size || (e.altKey && from)) {
    nudging = false;
    const own = shapes.find((s) => s.name === from);
    const far = (s: { x: number; y: number }) => {
      const [along, across] = dx ? [(s.x - own!.x) * dx, Math.abs(s.y - own!.y)] : [(s.y - own!.y) * dy, Math.abs(s.x - own!.x)];
      return along <= 0 ? Infinity : along + across * 2;
    };
    const best = own ? shapes.reduce<{ name: string | null; d: number }>((m, s) => (s !== own && far(s) < m.d ? { name: s.name, d: far(s) } : m), { name: null, d: Infinity }).name : shapes[0].name;
    if (!best) return;
    board.select({ shapes: new Set([best]), line: null });
    board.reveal(best, false);
    return say(labelOf(best));
  }
  // Held down after it has chosen a shape, the key does not go on to move it
  if (e.repeat && !nudging) return;
  nudging = true;
  const by = STEP * (e.shiftKey ? 4 : 1);
  const names = [...board.selection.shapes];
  apply(placed(source(), names.map((n) => [n, { x: at.get(n)!.x + dx * by, y: at.get(n)!.y + dy * by }])), { animate: false, join: e.repeat });
  if (!e.repeat) say(`Moved ${dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : "up"}`);
  if (names.length === 1) board.reveal(names[0], false);
}

document.addEventListener("keydown", (e) => {
  const target = e.target as HTMLElement;
  const command = MAC ? e.metaKey : e.ctrlKey;
  if (e.key === "\\" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    fold(!folded(), false);
    if (!folded()) editor.view.focus();
    return;
  }
  if (e.isComposing || target.closest("input, textarea, select, .cm-editor, .menu")) return;
  if (e.key === "Escape") {
    if (board.cancel()) return;
    if (tool) return setTool(null, false);
    return board.select({ shapes: new Set(), line: null });
  }
  // To some browsers this key means the page before this one
  if (e.key === "Backspace") e.preventDefault();
  // The hand has something: the text must not change under it
  if (board.busy) return;
  if (command && e.key.toLowerCase() === "z") {
    e.preventDefault();
    return step(!e.shiftKey, false);
  }
  if (command && e.key.toLowerCase() === "y") {
    e.preventDefault();
    return step(false, false);
  }
  if (board.locked) return;
  if (command && e.key.toLowerCase() === "a") {
    e.preventDefault();
    return board.select({ shapes: new Set(board.scene.shapes.map((s) => s.name)), line: null });
  }
  if (e.metaKey || e.ctrlKey) return;
  // On a button these keys press it, and Tab goes on to the next one
  const free = target === document.body || target === viewport;
  if (free && e.key === "Enter" && tool) {
    e.preventDefault();
    return placeInMiddle(tool);
  }
  if (free && e.key === "Enter" && (only() || board.selection.line)) {
    e.preventDefault();
    return writeSelected();
  }
  if (free && e.key === "Tab" && !e.shiftKey && only()) {
    e.preventDefault();
    return next(only()!, FORWARD[file.direction], false);
  }
  if (free && ARROWS[e.key]) {
    e.preventDefault();
    return arrow(...ARROWS[e.key], e);
  }
  if (e.key === "Backspace" || e.key === "Delete") return removeSelected(false);
  if (e.altKey) return;
  if (e.key.toLowerCase() === "v") return setTool(null, false);
  const kind = NODE_KINDS[Number(e.key) - 1];
  if (kind) setTool(kind, false);
});

// ---- the view ----

function syncInset(): void {
  board.view.inset = phone.matches ? { top: 72, right: 20, bottom: 144, left: 20 } : { top: 76, right: 44, bottom: 96, left: 44 };
}
phone.addEventListener("change", () => {
  syncInset();
  if (board.view.fitted) board.view.fit();
});
syncInset();
byId("zoom-in").addEventListener("click", () => board.view.zoomBy(1.25, undefined, undefined, true));
byId("zoom-out").addEventListener("click", () => board.view.zoomBy(0.8, undefined, undefined, true));
byId("zoom-level").addEventListener("click", () => board.view.actualSize());
byId("zoom-fit").addEventListener("click", () => board.view.fit(true));

const work = byId("work");
const EDITOR_STORE = "resin.flow.editor";
const folded = (): boolean => work.classList.contains("is-folded");
function fold(hide: boolean, animate = true): void {
  work.classList.toggle("is-moving", animate);
  window.setTimeout(() => work.classList.remove("is-moving"), 650);
  const had = byId("source").contains(document.activeElement);
  work.classList.toggle("is-folded", hide);
  byId("source").toggleAttribute("inert", hide);
  byId("editor-show").hidden = !hide;
  if (hide && had) byId("editor-show").focus();
  try {
    localStorage.setItem(EDITOR_STORE, hide ? "hidden" : "shown");
  } catch {
    /* the choice lasts for this visit */
  }
}
byId("editor-hide").addEventListener("click", () => fold(true));
byId("editor-show").addEventListener("click", () => {
  fold(false);
  editor.view.focus();
});
{
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(EDITOR_STORE);
  } catch {
    /* start as the screen allows */
  }
  // On a phone the board comes first: there is no room for both
  if (saved === "hidden" || (phone.matches && saved !== "shown")) fold(true, false);
}

// ---- menus ----

function menu(button: HTMLElement, panel: HTMLElement, fill?: () => void): (open: boolean) => void {
  const set = (open: boolean, focus = false) => {
    if (open) fill?.();
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (focus) (open ? panel.querySelector<HTMLElement>("button") : button)?.focus();
  };
  button.addEventListener("click", (e) => set(panel.hidden === true, e.detail === 0));
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") set(false, true);
    else if (!walk([...panel.querySelectorAll<HTMLElement>("button, input")], e)) return;
    e.preventDefault();
    e.stopPropagation();
  });
  document.addEventListener("pointerdown", (e) => {
    if (!panel.hidden && !panel.contains(e.target as Node) && !button.contains(e.target as Node)) set(false);
  }, true);
  return set;
}

/** Open a file: the board starts over with it */
function open(next: FlowFile, choose = false): void {
  saveNow();
  file = next;
  undecided = choose;
  files.open(file);
  board.select({ shapes: new Set(), line: null });
  setTool(null, false);
  editor.resetText(file.source);
  first = true;
  read(file.source);
  // What was on the board belongs to the other file, also when this one cannot be drawn
  if (!compiled.model) {
    turn++;
    board.show(flowScene(compileFlow("").model!, new Map(), file.direction), file.direction, { animate: false });
    byId("empty").hidden = true;
  }
  draw({ animate: false, fit: "typed" });
  syncTitle();
}
function syncTitle(): void {
  byId("document-name").textContent = file.title;
  byId("file-name").textContent = `${fileName(file.title)}.flow`;
  document.title = `${file.title}, resin flowchart`;
}

const title = byId<HTMLInputElement>("title");
title.addEventListener("input", () => {
  file.title = title.value.trim() || "Untitled";
  syncTitle();
  save();
});
title.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) setFiles(false, true);
});
const setFiles: (open: boolean, focus?: boolean) => void = menu(byId("workspace-open"), byId("files-menu"), () => {
  saveNow();
  title.value = file.title;
  byId("files").replaceChildren(...files.list().filter((f) => f.id !== file.id).map((f) => {
    const row = document.createElement("div");
    row.className = "file-row";
    const go = document.createElement("button");
    go.type = "button";
    go.className = "file-open";
    go.innerHTML = '<span class="menu-title"></span><span class="menu-sub"></span>';
    go.firstElementChild!.textContent = f.title;
    const shapes = compileFlow(f.source).doc.nodes.length;
    go.lastElementChild!.textContent = `${shapes} ${shapes === 1 ? "shape" : "shapes"}, ${new Date(f.at).toLocaleDateString("en", { month: "short", day: "numeric" })}`;
    go.addEventListener("click", () => {
      setFiles(false);
      open(f);
    });
    const drop = document.createElement("button");
    drop.type = "button";
    drop.className = "file-drop";
    drop.title = `Delete ${f.title}`;
    drop.setAttribute("aria-label", drop.title);
    drop.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
    drop.addEventListener("click", () => {
      files.remove(f.id);
      row.remove();
      toast(`Deleted ${f.title}`, { label: "Undo", run: () => {
        const own = file;
        files.save(f);
        files.open(own);
      } });
    });
    row.append(go, drop);
    return row;
  }));
});
byId("new-file").addEventListener("click", () => {
  setFiles(false);
  open(newFile("Untitled", ""), true);
});
byId("new-example").addEventListener("click", () => {
  setFiles(false);
  open(newFile("Checkout", checkout), true);
});
byId("empty-example").addEventListener("click", () => {
  undecided = true;
  editor.setText(checkout);
});

const setExport = menu(byId("download"), byId("download-menu"));
/** What is on the board, as a drawing of its own */
function drawingFor(look: SvgLook): string | null {
  if (!board.scene.shapes.length) {
    toast("There is nothing to export yet");
    return null;
  }
  return sceneSvg(board.scene, { look, standalone: true }).svg;
}
async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast("This browser did not allow copying");
  }
}
byId("download-menu").addEventListener("click", (e) => {
  const what = (e.target as Element).closest<HTMLElement>("[data-export]")?.dataset.export;
  if (!what) return;
  setExport(false);
  const name = fileName(file.title);
  if (what === "source") return saveFile(source(), `${name}.flow`);
  const look: SvgLook = what === "light" || what === "dark" ? what : what === "png" ? (isDark() ? "dark" : "light") : "graphite";
  const svg = drawingFor(look);
  if (!svg) return;
  if (what === "copy") void copy(svg, "SVG copied");
  else if (what === "png") svgToPng(svg).then((png) => saveFile(png, `${name}.png`, "image/png"), () => toast("Could not create the PNG. Try SVG instead."));
  else saveFile(svg, `${name}${what === "plain" ? "" : `-${what}`}.svg`, "image/svg+xml");
});
byId("copy-source").addEventListener("click", () => void copy(source(), "Source copied"));

// ---- links ----

const LINK = "#flow:";
byId("share").addEventListener("click", async () => {
  const link = `${location.origin}${location.pathname}${LINK}${await pack({ v: 1, title: file.title, source: source(), direction: file.direction })}`;
  await copy(link, "Link copied");
});
/** Open the flowchart a link carries. It becomes a file of this browser; the same link again opens that */
async function openLink(): Promise<boolean> {
  if (!location.hash.startsWith(LINK)) return false;
  try {
    const shared = (await unpack(location.hash.slice(LINK.length))) as { title?: unknown; source?: unknown; direction?: unknown } | null;
    if (typeof shared?.source !== "string") throw new Error("no source");
    const name = typeof shared.title === "string" ? shared.title.slice(0, 120) : "Shared flowchart";
    const direction = shared.direction === "down" ? "down" : "right";
    const had = files.list().find((f) => f.title === name && f.source === shared.source && f.direction === direction);
    open(had ?? newFile(name, shared.source, direction));
    save();
    history.replaceState(null, "", location.pathname);
    return true;
  } catch {
    toast("This link is incomplete");
    return false;
  }
}
window.addEventListener("hashchange", () => void openLink());

// The same file in another tab: the one that is not in use follows
window.addEventListener("storage", (e) => {
  if (e.key !== FlowFiles.key(file) || !e.newValue || document.hasFocus()) return;
  const other = files.list().find((f) => f.id === file.id);
  if (other && (other.source !== source() || other.title !== file.title || other.direction !== file.direction)) open(other);
});

// ---- start ----

themeButton(byId("theme"));
void showStars();
setTool(null, false);
syncTitle();
void openLink().then((linked) => {
  if (linked) return;
  read(file.source);
  draw({ fit: "typed" });
});
