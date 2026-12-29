// The flowchart page: a text on the left, a board on the right, and one flowchart in both. The text is
// what is kept. Whatever the hand does on the board becomes an edit of the text (src/flow/edit.ts),
// and whatever changes the text, typing included, draws the board anew. So undo is one list, and a
// flow can be read, shared and compared as text however it was made.

import { invertedEffects, isolateHistory, redo, redoDepth, undo, undoDepth } from "@codemirror/commands";
import { StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { Diagnostic } from "../../src/diagnostics.ts";
import { addService, addShape, changesBetween, clearLayout, connect, copyFlow, freeServiceName, keepVersion, moveToService, nameFrom, pasteFlow, place, reconnect, remove, removeService, renameService, renameShape, restore, setAsync, setColor, setConnectionLabel, setKind, setLabel, setMeaning, setOutcome, splitConnection } from "../../src/flow/edit.ts";
import { oneLine } from "../../src/flow/diff.ts";
import { LABEL_WIDTH, STEP, beside, layoutFlow, placeFlow, snap, snapEdge, suggestedAnswer, wrapWidth } from "../../src/flow/geometry.ts";
import { type CompileFlowResult, type Direction, type FlowChange, type FlowLink, type FlowModel, type FlowNode, type FlowPoint, type FlowRect, type FlowShape, type FlowVersion, type FlowView, NODE_KINDS, type NodeKind, compileFlow, diffFlowMarkdown, flowVersion, foldFlow, lintFlow } from "../../src/flow/index.ts";
import { hasLanes, inLanes, layoutLanes } from "../../src/flow/lanes.ts";
import { AS_IS, type FlowScene, LEGEND, changeOrder, flowScene, halfOf, headingRoom, labelBox, lineKeys, ownName, sayWhere, shifted, standOf, viewScene } from "../../src/flow/scene.ts";
import { sceneSvg } from "../../src/flow/svg.ts";
import { hasMarks, isIn } from "../../src/flow/versions.ts";
import { currentLanguage } from "../../src/language.ts";
import { type SvgLook, serviceCardId } from "../../src/svg.ts";
import { sayChange } from "../../src/words.ts";
import { countUse } from "../count.ts";
import { editorEdge } from "../edge.ts";
import { createEditor } from "../editor.ts";
import { checkout, refund } from "../examples.ts";
import { copyPng, fileName, pickFiles, readFile, saveFile, svgToPng } from "../files.ts";
import { Gallery, versionTime } from "../gallery.ts";
import { Kinds } from "../kinds.ts";
import { languageButton, translatePage } from "../language.ts";
import { menu } from "../menu.ts";
import { asked, documents } from "../others.ts";
import { RenderClient } from "../render-client.ts";
import { pack, unpack } from "../share.ts";
import { showStars } from "../stars.ts";
import { isDark, themeButton } from "../theme.ts";
import { COMMON } from "../words/common.ts";
import { FLOWCHART, t } from "../words/flow.ts";
import { local } from "../words/messages.ts";
import { type Back, Bar, KIND_NAMES, adviceMarkup, shapeCount } from "./bar.ts";
import { Board, PLOT, type Part, type Selection, type ShowOptions, type Side, type Tool } from "./canvas.ts";
import { completions } from "./completion.ts";
import { type FlowFile, FlowFiles, type Snapshot, foldOf, isOn, matches, readLink, sameFold, viewOf } from "./documents.ts";
import { exampleHere } from "./example.ts";
import { ICONS, KIND_ICONS } from "./icons.ts";
import { FLOW, type Marks, mark } from "./language.ts";
import { type Drawn, key, picture } from "./picture.ts";
import { Pill } from "./pill.ts";
import { type Ending, Writer } from "./writer.ts";

translatePage({ ...COMMON, ...FLOWCHART });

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
})(), exampleHere);
const newFile = (title: string, source: string, direction: Direction = "right"): FlowFile => ({ id: crypto.randomUUID(), title: files.free(title), source, direction, at: Date.now() });
let file: FlowFile = files.active() ?? files.list()[0] ?? newFile(t("Checkout"), checkout);
/** A flowchart nobody has chosen a direction for yet: it takes the one that shows it larger */
let undecided = !files.list().length;

let saved = { ...file };
let saveTimer = 0;
// A drag or a new shape's label can outlast the save timer. Keep the start of the edit until it ends.
let beforeEdit: FlowFile | null = null;
function checkpointEdit(): void {
  if (!beforeEdit || board.busy || writer.open) return;
  if (beforeEdit.source !== file.source) files.checkpoint(beforeEdit, true);
  beforeEdit = null;
}

/** Kept a moment after the last change, and at once when the page goes away */
function save(): void {
  clearTimeout(saveTimer);
  file.at = Date.now();
  saveTimer = window.setTimeout(saveNow, 250);
  showSaveStatus();
}
function saveNow(): void {
  checkpointEdit();
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  const next = files.update(file, saved);
  if (next !== file) {
    beforeEdit = null;
    file = next;
    syncTitle();
    toast(t("Another tab changed this file. Your edits are in a copy."));
  }
  if (!files.unsaved(file)) saved = { ...file };
  showSaveStatus();
}
function showSaveStatus(fresh = false): void {
  const failed = files.unsaved(file);
  const status = byId("save-status");
  status.parentElement!.hidden = fresh;
  status.textContent = fresh ? "" : t(failed ? "Not saved" : saveTimer ? "Saving…" : "Saved locally");
  byId("workspace-open").classList.toggle("is-unsaved", failed);
}
function flush(): void {
  writer.commit();
  bar.keep();
  saveNow();
}
// Firefox can interrupt pagehide during the editor update, after the field has closed.
// Save first, leaving the field intact for the usual flush if this listener is interrupted.
window.addEventListener("pagehide", (event) => {
  if (event.persisted || !writer.open || !writing || !("shape" in writing)) return;
  const { out } = shapeEdit(writing.shape, writer.text.trim());
  if (out === file.source) return;
  beforeEdit ??= { ...file };
  file.source = out;
  save();
  saveNow();
}, true);
window.addEventListener("pagehide", flush);

// ---- telling ----

let toastTimer = 0;
const undoEdit = { label: t("Undo"), run: () => step(true, true) };
let offersEditUndo = false;
function dismissEditUndo(): void {
  if (offersEditUndo) byId("toast").hidden = true;
}
function toast(message: string, action?: { label: string; run: () => void }): void {
  const el = byId("toast");
  offersEditUndo = action === undoEdit;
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
  toastTimer = window.setTimeout(() => (el.hidden = true), action ? 6000 : Math.max(2200, (currentLanguage() === "en" ? 60 : 120) * message.length));
}
/** For a screen reader: what the hand sees happen on the board */
const say = (message: string): void => void (byId("say").textContent = message);

// ---- from the text to the board ----

interface Draw extends ShowOptions {
  /** Bring the flowchart into view: whatever the view was, or when text that was typed has laid it out
   *  anew and nobody has moved the view. What the hand draws stays under the hand */
  fit?: "always" | "typed";
  /** The half of `both` this happens in, when it is not the one with the selection: it stays where it is */
  half?: string;
  /** Once it is on the board */
  then?: () => void;
}

const client = new RenderClient();
/** Its model holds both versions of a flow with marks */
let compiled: CompileFlowResult = compileFlow("");
/** What the board draws of it: the same model, or one with a card for every folded service */
let flow: FlowModel | null = null;
let flowOf: { model: FlowModel | null; fold?: string[] } = { model: null };
/** While a service is folded the board is for looking: it does not show all that an edit would change */
const resting = (): boolean => flow !== compiled.model;
/** True while the hand cannot draw. When that is for a folded service it says so */
function refuses(): boolean {
  if (resting() && !file.reading) toast(t("Open the services to draw"), { label: t("Open all"), run: () => foldServices([]) });
  return board.locked;
}
/** The model as the board shows it: one version, or both over each other. In `both` there is one for each
 *  half, by the end of the names in it */
let shown: ReadonlyMap<string, FlowModel> = new Map();
/** The text has marks, or had them before the error in it */
let marked = false;
/** What is shown of a flow as is and to be; null when the file is one flow */
const view = (): FlowView | null => file.view ?? (marked ? "changes" : null);
/** The half of `both` that has the selection */
const hand = ({ shapes, line, service }: Selection = board.selection): string => halfOf([...shapes][0] ?? line ?? service ?? "");
/** Edits on the board are of what is to be, and leave the flow as it is. In `both` each half is edited as
 *  the version it shows */
const tracked = (half = hand()): boolean => (view() === "both" ? !half : view() === "to-be" || view() === "changes");
let findings: Diagnostic[] = [];
/** The findings that are told: they wait until the drawing rests */
let told: Diagnostic[] = [];
/** Where every shape is, as the board shows it, and what that was laid out for */
let at = new Map<string, FlowPoint>();
let laid: { model: FlowModel; direction: Direction; lanes?: true } | null = null;
const isLaid = (): boolean => laid?.model === flow && laid?.direction === file.direction && laid.lanes === file.lanes;
/** The lanes the services stand in, without those of a layout by hand; null when the drawing has none */
let lanes: ReadonlyMap<string, FlowRect> | null = null;
const inTheirs = (model: FlowModel): FlowModel => (lanes ? inLanes(model, lanes) : model);
let turn = 0;
let running: Promise<unknown> | null = null;
let drawingReady: Promise<void> | undefined;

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
      // A large flowchart may be kept before its direction is decided
      if (files.changed(file)) save();
    }
    return next.at;
  } catch (error) {
    if (mine !== turn) return null;
    throw error;
  } finally {
    running = null;
  }
}

/** The fit that a layout under way still owes. The layout that takes its place owes it too, but shapes
 *  that have their places do not: they may be under the hand */
let due: Draw["fit"];
function draw(options: Draw = {}): void {
  const model = flow;
  if (!model) return;
  if (model.placed) due = undefined;
  if (due !== "always") due = options.fit ?? due;
  const fit = due;
  const show = (positions: Map<string, FlowPoint>, areas: typeof lanes = null) => {
    due = undefined;
    at = positions;
    lanes = areas;
    laid = { model, direction: file.direction, lanes: file.lanes };
    if (changes.length) changes = changeOrder(changes, at, file.direction);
    const refit = fit === "always" || (fit === "typed" && (first || (!model.placed && board.view.fitted)));
    board.show(sceneOf(model, refit, options.half), file.direction, options);
    const drawn = board.scene.shapes.length + board.scene.areas.length;
    const outside = fit === "typed" && model.placed && board.scene.shapes.length > 0 && !board.hasShapeInView();
    if ((refit || outside) && drawn) board.overview(options.animate !== false && !first, file.reading);
    else if (refit) board.view.actualSize(false);
    else if (!held) board.keepBoth(options.animate !== false, file.reading);
    first &&= !model.shapes.length;
    byId("empty").hidden = drawn > 0 || model.shapes.length > 0;
    byId("empty-view").hidden = drawn > 0 || !model.shapes.length;
    byId("empty-view").textContent = t(view() === "as-is" ? "Every shape here is new: nothing is there as is." : "Every shape here is removed: nothing is left to be.");
    const mine = turn;
    options.then?.();
    if (mine === turn) writer.rest();
    // What someone is writing on was opened while the layout was under way
    const place = writing && writer.open && placeOf(writing);
    if (writing && place) {
      writing.at = place.at;
      writer.move(place);
      preview(writer.text);
    }
    if (!board.busy) point({ on: selectedLines(board.selection) });
    if (!typing && editor.view.hasFocus) {
      const { doc, selection } = editor.view.state;
      cue(doc.lineAt(selection.main.head).number);
    }
    syncBar();
  };
  // Another view of the same flow, or the same one again
  if (isLaid() && !running) return show(at, lanes);
  if (file.lanes && hasLanes(model)) {
    turn++;
    const next = layoutLanes(model, file.direction);
    return show(next.at, next.areas);
  }
  if (model.placed || !model.shapes.length) {
    turn++;
    return show(placeFlow(model, file.direction));
  }
  drawingReady = layout(model).then((positions) => {
    if (positions) show(positions);
  }, () => {
    writer.rest();
    toast(t("Could not lay the flowchart out. Change it to try again."));
  });
}
/** The shapes under the hand, by their names in the text. A drag writes positions right away: `auto` says
 *  whether it started in an automatic layout */
let held: { names: ReadonlySet<string>; auto: boolean } | null = null;
/** How long it took to lead every connector, in milliseconds */
let effort = 0;
/** In a large flowchart that takes longer than a frame has: while shapes are moved only their own
 *  connectors are led anew, and the others make way once the shapes are let go */
const spared = (): boolean => held !== null && (effort > 8 || board.looseShape !== null);
function sceneOf(model: FlowModel, fresh = false, half = hand()): FlowScene {
  const what = view() ?? "changes";
  model = inTheirs(model);
  // Under the hand nothing else moves; then the other half makes room
  const hold = fresh ? undefined : { halves: board.scene.halves, half: held ? null : half };
  if (spared()) return viewScene(model, at, file.direction, what, new Map(board.scene.lines.flatMap((l) => ([l.from, l.to].some((n) => held!.names.has(ownName(n))) ? [] : [[l.key, l.points] as const]))), hold);
  const start = performance.now();
  const scene = viewScene(model, at, file.direction, what, undefined, hold);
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
  clearTimeout(typing);
  typing = 0;
  compiled = compileFlow(text);
  if (compiled.model || first) marked = hasMarks(compiled.doc);
  findings = compiled.model && !file.reading ? lintFlow(compiled.doc) : [];
  waitToTell();
  const locked = !compiled.model;
  followNames();
  look();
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

/** What the services were called when the text was last without errors */
let called: string[] = [];
/** A folded service that gets another name in the text stays folded, and an open one stays open */
function followNames(): void {
  if (!compiled.model) return;
  const names = compiled.model.services.map((s) => s.name);
  const other = names.length === called.length ? names.flatMap((name, i) => (name === called[i] ? [] : [i])) : [];
  if (other.length === 1) {
    const [was, now] = [called[other[0]], names[other[0]]];
    file.fold = foldOf(file.fold?.flatMap((name) => (name === was ? [now] : name === now ? [] : [name])));
  }
  called = names;
}

/** The view that is chosen, on what the text says now */
function look(): void {
  if (flowOf.model !== compiled.model || flowOf.fold !== file.fold) {
    flowOf = { model: compiled.model, fold: file.fold };
    flow = compiled.model && foldFlow(compiled.model, file.fold ?? []);
  }
  const model = flow;
  const what = view();
  if (!model) shown = new Map();
  else if (what === "both") shown = new Map([[AS_IS, flowVersion(model, "as-is")], ["", flowVersion(model, "to-be")]]);
  else shown = new Map([["", what === "as-is" || what === "to-be" ? flowVersion(model, what) : model]]);
  const locked = !model || file.reading === true || resting();
  if (locked && !board.locked) setTool(null, false);
  board.locked = locked;
  // With an error in the text the last drawing stays, folded as it was
  if (compiled.model) document.body.classList.toggle("is-resting", resting());
  byId<HTMLButtonElement>("plan-more").disabled = !model;
  syncViews();
}

function onText(text: string): void {
  dismissEditUndo();
  const how = edit;
  edit = null;
  file.source = text;
  save();
  if (how) {
    read(text);
    return draw(how);
  }
  // While someone types the board waits for a short pause: half a word is not a shape
  const { x, y, scale } = board.view;
  clearTimeout(typing);
  typing = window.setTimeout(() => readTyped(board.busy || x !== board.view.x || y !== board.view.y || scale !== board.view.scale), 120);
}
/** `moved`: the view is where someone has just put it */
function readTyped(moved = false): void {
  read(file.source, true);
  draw({ fit: moved ? undefined : "typed" });
}

/** Change the text from the board. `join`: one step to undo, together with the change before it.
 *  `turn`: the direction it is read in from now on, and `lanes`: whether every service has one */
function apply(next: string, how: Draw & { join?: boolean; quiet?: boolean; turn?: Direction; lanes?: boolean; endPlan?: boolean; version?: Snapshot } = {}): void {
  const { join, quiet, version, turn = version?.direction ?? file.direction, lanes: parted = (version ?? file).lanes, endPlan, ...options } = how;
  const before = editor.getText();
  const changes = version && before !== next ? [{ from: 0, to: before.length, insert: next }] : changesBetween(before, next);
  const effects = turn === file.direction ? [] : [turning.of({ from: { direction: file.direction }, to: { direction: turn } })];
  if (isOn(parted) !== file.lanes) effects.push(turning.of({ from: { lanes: file.lanes }, to: { lanes: isOn(parted) } }));
  if (endPlan) effects.push(turning.of({ from: { view: view()! }, to: { view: undefined } }));
  if (version && file.view !== version.view) effects.push(turning.of({ from: { view: file.view }, to: { view: version.view } }));
  if (!changes.length && !effects.length) return draw(options);
  edit = options;
  editor.view.dispatch(join ? { changes, userEvent: "input.type.compose" } : { changes, effects, userEvent: "input.board", annotations: isolateHistory.of(version ? "full" : "before") });
  if (quiet) return;
  point({ flash: linesOf(editor.getText(), before) });
}

/** Undo takes back the direction, the lanes or the plan view with the edit that changed it. */
type Setting = { direction: Direction } | { lanes: true | undefined } | { view: FlowView | undefined };
const turning = StateEffect.define<{ from: Setting; to: Setting }>();
const settings = [
  invertedEffects.of((tr) => tr.effects.flatMap((e) => (e.is(turning) ? [turning.of({ from: e.value.to, to: e.value.from })] : []))),
  EditorView.updateListener.of((u) => {
    if (u.docChanged) {
      const { from, to } = u.startState.selection.main;
      if (to && !from && to === u.startState.doc.length && u.transactions.some(tr => tr.isUserEvent("input.paste"))) files.checkpoint(file);
      beforeEdit ??= { ...file };
    }
    for (const e of u.transactions.flatMap((tr) => tr.effects)) {
      if (!e.is(turning)) continue;
      dismissEditUndo();
      Object.assign(file, e.value.to);
      if (!("view" in e.value.to)) undecided = false;
      edit = { ...edit, fit: "always" };
    }
    // With a change of the text the drawing comes from there
    if (!edit || u.docChanged || !u.transactions.some((tr) => tr.effects.some((e) => e.is(turning)))) return;
    const how = edit;
    edit = null;
    save();
    look();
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
const shapeOf = (name: string) => shown.get(halfOf(name))?.shapes.find((s) => s.name === ownName(name));
/** The lines of a shape, the one that is shown first */
function nodesOf(name: string): FlowNode[] {
  const version: FlowVersion = view() === "as-is" || name.endsWith(AS_IS) ? "as-is" : "to-be";
  return compiled.doc.nodes.filter((n) => n.name.text === ownName(name)).sort((a, b) => Number(isIn(b.mark, version)) - Number(isIn(a.mark, version)));
}
const nodeOf = (name: string): FlowNode | undefined => nodesOf(name)[0];
const positionOf = (name: string) => compiled.doc.layout?.positions.find((p) => p.name.text === ownName(name));
const colorOf = (name: string) => compiled.doc.colors?.entries.find((e) => e.name.text === ownName(name));
const areaOf = (service: string) => compiled.doc.layout?.areas.find((a) => a.name.text === ownName(service));
/** What an area holds, as the board shows it */
const shapesIn = (service: string): string[] => board.scene.shapes.filter((s) => s.service === service).map((s) => s.name);
/** What the connections are called on the board. The board itself may still show the text before this one */
const links = (): { key: string; link: FlowLink }[] => [...shown].flatMap(([half, { connections }]) => lineKeys(connections).map((key, i) => ({ key: key + half, link: connections[i] })));
const linkOf = (key: string): FlowLink | undefined => links().find((l) => l.key === key)?.link;
const indexOf = (key: string): number => linkOf(key)?.index ?? -1;
/** The same connection in the model of both versions */
function wholeOf(key: string): FlowLink | undefined {
  const index = indexOf(key);
  return compiled.model?.connections.find((c) => c.index === index || c.asIsIndex === index || c.change?.was?.index === index);
}
/** The connections of the text that a connector stands for: several, between folded services */
const indexesOf = (link: FlowLink | undefined): number[] => (link ? [link.index, ...(link.asIsIndex === undefined ? [] : [link.asIsIndex]), ...indexesOf(link.change?.was), ...(link.parts ?? []).flatMap(indexesOf)] : []);

/** The text with every shape where it is now, and some of them elsewhere */
function placed(text: string, positions: Iterable<[string, FlowPoint]>, areas?: ReadonlyMap<string, FlowRect>): string {
  if (compiled.model?.placed) return place(text, new Map(positions), areas);
  return place(text, new Map([...at, ...positions]), new Map([...(lanes ?? []), ...(areas ?? [])]));
}

/** A place on the board as the text has it: in `both` each half stands somewhere else */
const inText = <T extends FlowPoint>(p: T, half: string): T => shifted(p, standOf(board.scene, half), -1);

/** What a connection out of a shape says before anyone has said it: the answers of a choice */
function answer(from: string, kind = shapeOf(from)?.kind): string | null {
  if (kind !== "choice") return null;
  const exits = shown.get(halfOf(from))!.connections.filter((c) => c.from === ownName(from) && c.change?.kind !== "removed");
  if (exits.length > 1 || exits[0]?.label === null) return null;
  return suggestedAnswer(compiled.doc, exits[0]?.label ?? null);
}

// ---- the board ----

const FORWARD: Record<Direction, Side> = { right: 0, down: 1 };
const SIDES = ["right", "down", "left", "up"] as const;

const board = new Board(byId("viewport"), byId("content"), {
  select(selection, animate) {
    if (!drawing) syncSelection(selection, animate);
  },
  move(positions, areas, begins) {
    const own = <T extends FlowPoint>(places: Map<string, T>) => new Map([...places].map(([name, p]) => [ownName(name), inText(p, halfOf(name))]));
    if (begins) held = { names: new Set([...positions.keys()].map(ownName)), auto: !compiled.model?.placed };
    drawing = true;
    apply(placed(source(), own(positions), own(areas)), { join: !begins, quiet: true });
    drawing = false;
  },
  leave(names) {
    drawing = true;
    apply(moveToService(source(), names.map(ownName), null, tracked()), { join: true, quiet: true });
    drawing = false;
  },
  moved(names, into, line) {
    const link = line && linkOf(line);
    if (link) {
      const [name] = names;
      const half = halfOf(name);
      const auto = held?.auto;
      held = null;
      const text = splitConnection(auto ? clearLayout(source()) : source(), link.index, ownName(name), answer(name), tracked(half));
      const own = shapeOf(name)?.service ?? null;
      const service = auto ? serviceOn(link, half, into ?? board.serviceAt(board.scene.shapes.find((s) => s.name === name)!, name)) : into ? ownName(into) : own;
      const next = service === own ? text : moveToService(text, [ownName(name)], service, tracked(half));
      apply(next, { half, join: true });
      return say(t("{shape} inserted between {from} and {to}", { shape: labelOf(name), from: labelOf(link.from + half), to: labelOf(link.to + half) }));
    }
    putDown(names, into);
    say(into !== null ? t("Moved into {service}", { service: ownName(into) }) : t("Moved"));
  },
  resized(service, names) {
    putDown(names, names.length ? service : null);
    say(names.length ? t("Resized, and {shapes} moved into {service}", { shapes: shapeCount(names.length), service: ownName(service) }) : t("Resized"));
  },
  unmove() {
    held = null;
    step(true, true);
  },
  connect(from, to) {
    const half = halfOf(from);
    apply(connect(source(), { from: ownName(from), to: ownName(to), label: answer(from) }, tracked(half)), { half, then: () => selectLine(from, to) });
    say(t("Connected {from} to {to}", { from: labelOf(from), to: labelOf(to) }));
  },
  extend(from, spot) {
    follow(from, "step", board.serviceAt(spot, from), () => inText(spot, halfOf(from)));
  },
  next: (from, side) => next(from, side, true),
  reconnect(key, end, name) {
    const link = linkOf(key);
    if (!link) return draw();
    const half = halfOf(key);
    const [from, to] = end === "from" ? [name, link.to + half] : [link.from + half, name];
    const before = source();
    const next = reconnect(before, link.index, end, ownName(name), tracked(half));
    if (next === before) {
      if (link[end] !== ownName(name)) toast(t("That connection already exists"));
      return draw({ half });
    }
    apply(next, { half, then: () => selectLine(from, to, link.index) });
  },
  across: () => toast(t("A connection joins two shapes of one version")),
  place(kind, spot, service, half, line, animate) {
    const link = line && linkOf(line);
    const auto = link && !compiled.model?.placed;
    const added = addShape(source(), kind, { service: auto ? serviceOn(link, half, service) : service && ownName(service), tracked: tracked(half) });
    const name = added.name + half;
    const text = link ? splitConnection(added.source, link.index, added.name, answer(name, kind), tracked(half)) : added.source;
    setTool(null, animate);
    if (auto) {
      writing = { shape: name, fresh: true };
      writer.ready();
    }
    apply(auto ? text : placed(text, [[added.name, inText(spot, half)]]), { animate, half, then: () => writeNew(name) });
    say(link ? t("{shape} inserted between {from} and {to}", { shape: KIND_NAMES[kind], from: labelOf(link.from + half), to: labelOf(link.to + half) }) : t("{shape} added", { shape: KIND_NAMES[kind] }));
  },
  enclose: (area, names, half) => enclose(inText(area, half), names, half),
  rename: (part) => write(part),
  open: (card) => openService(card),
  refused: () => void refuses(),
  frame: (animate) => {
    bar.place(animate);
    byId("zoom-level").textContent = `${Math.round(board.view.scale * 100)}%`;
  },
});
/** The board is being drawn from inside one of its own gestures */
let drawing = false;

/** The service of a shape put into an arrow while the flow is laid out for you: the one of both its ends.
 *  Between two lanes it is the one it was let go `over`, so that the flow stays in the lanes */
function serviceOn(link: FlowLink, half: string, over: string | null): string | null {
  const [from, to] = [link.from, link.to].map((n) => shapeOf(n + half)?.service ?? null);
  if (from === to) return from;
  return lanes && ((over && ownName(over)) ?? from ?? to);
}

/** The end of a gesture that has moved or resized something. The shapes come into a service, or stay in theirs */
function putDown(names: string[], into: string | null): void {
  // In `both` the other half has waited to make room
  const rest = spared() || view() === "both";
  held = null;
  if (!saveTimer) checkpointEdit();
  if (into !== null) return apply(moveToService(source(), names.map(ownName), ownName(into), tracked()), { join: true, animate: true });
  if (rest) draw();
  const { service } = board.selection;
  const lines = [...names.map((n) => positionOf(n)?.span.line), service && areaOf(service)?.span.line];
  point({ on: selectedLines(board.selection), flash: lines.flatMap((line) => line || []) });
}

const labelOf = (name: string): string => shapeOf(name)?.label ?? ownName(name);
const only = (selection: Selection = board.selection): string | null => (selection.shapes.size === 1 ? [...selection.shapes][0] : null);

/** Select the connection between two shapes, the last one or the one closest to a line of the text */
function selectLine(from: string, to: string, near = Infinity): void {
  const far = (key: string) => Math.abs(Math.min(near, compiled.doc.connections.length) - indexOf(key));
  const line = board.scene.lines.filter((l) => l.from === from && l.to === to && !l.gone).sort((a, b) => far(a.key) - far(b.key))[0];
  if (line) board.select({ shapes: new Set(), line: line.key });
}

const selectService = (service: string): void => board.select({ shapes: new Set(), line: null, service });

/** A new shape that follows another one */
function follow(from: string, kind: NodeKind, service: string | null, where: ((name: string) => FlowPoint) | null, animate = true): void {
  const half = halfOf(from);
  const added = addShape(source(), kind, { service: service && ownName(service), tracked: tracked(half) });
  const text = where ? placed(added.source, [[added.name, where(added.name)]]) : added.source;
  const joined = connect(text, { from: ownName(from), to: added.name, label: answer(from) }, tracked(half));
  writing = { shape: added.name + half, fresh: true };
  writer.ready();
  apply(joined, { animate, half, then: () => writeNew(added.name + half) });
  say(t("{shape} added after {from}", { shape: KIND_NAMES[kind], from: labelOf(from) }));
}

/** The next step on one side of a shape. Forward, a flow laid out for you stays laid out for you, and in
 *  lanes also to the side: there it is a step of the next lane */
function next(from: string, side: Side, animate: boolean): void {
  const model = compiled.model;
  const shape = shapeOf(from);
  if (!model || !shape || shape.change?.kind === "removed") return;
  const half = halfOf(from);
  const aside = lanes !== null && side % 2 !== FORWARD[file.direction] % 2;
  const auto = !model.placed && (side === FORWARD[file.direction] || aside);
  const beyond = auto && aside ? [...lanes!.keys()].filter((name) => board.scene.areas.some((a) => a.name === name + half)) : [];
  const own = beyond.indexOf(shape.service ?? "");
  const service = own < 0 ? shape.service : (beyond[own + (side < 2 ? 1 : -1)] ?? shape.service);
  follow(from, "step", service, auto ? null : () => beside(model, at, { kind: "step", label: "" }, shape, SIDES[side]), animate);
}

// ---- writing on the board ----

/** `at`: where the field is */
let writing: (Part & { fresh?: boolean; at?: FlowPoint }) | null = null;

const writer = new Writer(
  byId("content"),
  (text) => {
    dismissEditUndo();
    preview(text);
  },
  (text, how) => {
    finish(text, how);
    if (!saveTimer) checkpointEdit();
  },
);

/** The shape grows with its text, where it stands: the text of the document waits for the end. What the
 *  shape said before is back once this is written */
function preview(text: string): void {
  const both = view() === "both";
  const model = both ? compiled.model : shown.get("");
  // While a layout is under way there is no place yet for what is new in the text
  if (!writing || !model || "service" in writing || laid?.model !== compiled.model) return;
  const part = writing;
  const line = "shape" in part ? undefined : both ? wholeOf(part.line) : linkOf(part.line);
  const half = halfOf("shape" in part ? part.shape : part.line);
  const written = <T extends { label: string | null; change?: FlowChange<T> }>(item: T, label: T["label"]): T => {
    const { change } = item;
    if (!both) return { ...item, label, change: change && { kind: change.kind, details: [] } };
    // As is, what the two versions share changes in both halves. To be, the other one keeps what it says
    if (half) return change?.was ? { ...item, change: { ...change, was: { ...change.was, label } } } : { ...item, label };
    return { ...item, label, change: change ?? (label === item.label ? undefined : { kind: "changed", details: [], was: item }) };
  };
  const next = {
    ...model,
    shapes: model.shapes.map((s) => ("shape" in part && s.name === ownName(part.shape) ? written(s, text || " ") : s)),
    connections: model.connections.map((c) => {
      if (c !== line) return c;
      if (half && c.asIsIndex !== undefined) return { ...c, change: { kind: "changed" as const, details: [], was: { ...c, label: text || null } } };
      return written(c, text || null);
    }),
  };
  const scene = both ? sceneOf(next) : flowScene(inTheirs(next), at, file.direction, undefined, sayWhere(inTheirs(flow!), view() ?? "changes"));
  // The line makes room where the field is, not where the words go once they are written
  const own = "line" in part && scene.lines.find((l) => l.key === part.line);
  if (own) own.at = { ...own.at, ...part.at };
  board.show(scene, file.direction);
}

/** Where the text of a part stands on the board, and how wide it can be; null for what is not there */
function placeOf(part: Part): { at: FlowPoint; width: number } | null {
  const { shapes, lines, areas } = board.scene;
  if ("shape" in part) {
    const s = shapes.find((shape) => shape.name === part.shape);
    return s && !s.gone ? { at: { x: s.x, y: s.y + (s.kind === "store" ? 7 : 0) }, width: wrapWidth(s.kind) } : null;
  }
  if ("line" in part) {
    const l = lines.find((line) => line.key === part.line);
    return l && !l.gone ? { at: l.at, width: LABEL_WIDTH } : null;
  }
  const a = areas.find((area) => area.name === part.service);
  if (!a) return null;
  const room = headingRoom(a, areas);
  return { at: { x: a.x + room.x, y: a.y + 23 }, width: Math.max(120, room.w) };
}

function write(part: Part, fresh = false): void {
  if (refuses()) return;
  const place = placeOf(part);
  writing = { ...part, fresh, at: place?.at };
  if (!place) return;
  if ("shape" in part) {
    const s = board.scene.shapes.find((shape) => shape.name === part.shape)!;
    board.reveal(s.name);
    writer.start({ ...place, text: nodeOf(s.name)?.label?.text ?? "", hint: KIND_NAMES[s.kind], label: t("Text of the {kind} shape", { kind: KIND_NAMES[s.kind].toLowerCase() }), look: s.kind === "start" ? "solid" : "shape" });
  } else if ("line" in part) {
    board.revealLabel({ ...place.at, w: place.width, h: 20 });
    writer.start({ ...place, text: linkOf(part.line)?.label ?? "", hint: t("Label"), label: t("Label of the connection"), look: "line" });
  } else {
    board.revealName(place.at);
    writer.start({ ...place, text: ownName(part.service), hint: t("Service"), label: t("Name of the service"), look: "service", align: "left" });
  }
  board.hideText(part);
  if ("shape" in part && shapeOf(part.shape)?.change?.was) preview(nodeOf(part.shape)?.label?.text ?? ownName(part.shape));
  syncBar();
}

function writeNewService(service: string): void {
  selectService(service);
  write({ service }, true);
}

function writeNew(name: string): void {
  board.select({ shapes: new Set([name]), line: null });
  write({ shape: name }, true);
}

function shapeEdit(shape: string, text: string) {
  const [name, half] = [ownName(shape), halfOf(shape)];
  let out = source();
  let renamed: string | undefined;
  if (text !== (nodeOf(shape)?.label?.text ?? "")) {
    out = setLabel(out, name, text, tracked(half));
    // A shape that has only a number is called what it says from now on, unless it is there as is
    const free = !tracked(half) || nodesOf(name).every((n) => n.mark?.version === "to-be");
    const given = free && /^(?:start|step|choice|store|end)\d+$/.test(name) ? nameFrom(text, new Set(compiled.doc.nodes.map((n) => n.name.text).filter((n) => n !== name))) : null;
    if (given && given !== name) {
      out = renameShape(out, name, given);
      renamed = given;
    }
  }
  return { out, name, half, renamed };
}

function finish(text: string, how: Ending): void {
  const part = writing;
  writing = null;
  board.hideText(null);
  if (!part) return;
  if (how !== "blur" && !(how === "tab" && "shape" in part)) byId("viewport").focus({ preventScroll: true });
  const animate = how === "blur";
  if ("shape" in part) {
    const { shape, fresh } = part;
    const { out, name, half, renamed } = shapeEdit(shape, text);
    const own = (renamed ?? name) + half;
    const then = how === "enter" || how === "escape" ? () => board.reveal(own) : undefined;
    apply(out, { join: fresh, animate, half, then, ...(renamed ? { renamed: { from: name, to: renamed } } : {}) });
    // Give the next field its shape before a layout can delay it.
    if (how === "tab") next(own, FORWARD[file.direction], false);
  } else if ("line" in part) {
    const half = halfOf(part.line);
    apply(setConnectionLabel(source(), indexOf(part.line), text, tracked(half)), { animate, half });
  } else {
    const [name, half] = [ownName(part.service), halfOf(part.service)];
    const taken = text !== name && compiled.doc.services.some((s) => s.name.text === text);
    // Under its new name it is still what is selected
    const nth = compiled.doc.services.findIndex((s) => s.name.text === name);
    const then = board.selection.service === part.service ? () => selectService(compiled.doc.services[nth].name.text + half) : undefined;
    if (taken) toast(t("There is already a service called {service}", { service: text }));
    else if (tracked(half) && !part.fresh && text && text !== name) toast(t("Renamed as is and to be: a service has one name"));
    apply(!taken ? renameService(source(), name, text) : source(), { join: part.fresh, animate, half, then });
  }
}

// ---- the bar over the selection ----

const bar = new Bar(byId("ctx"), board, {
  kind(kind) {
    const name = only();
    if (name && kind !== shapeOf(name)?.kind) apply(setKind(source(), ownName(name), kind, tracked()));
  },
  async(async) {
    const { line } = board.selection;
    if (line) apply(setAsync(source(), indexOf(line), async, tracked()));
  },
  outcome(outcome) {
    const { line } = board.selection;
    if (line) apply(setOutcome(source(), indexOf(line), outcome, tracked()));
  },
  write: () => writeSelected(),
  color(color) {
    apply(setColor(source(), [...board.selection.shapes].map(ownName), color));
    say(color ? t("Color {color}", { color: t(color) }) : t("No color"));
  },
  meaning(color, text) {
    if (board.locked) return;
    apply(setMeaning(source(), color, text));
    say(text.trim() ? t("Color {color}: {meaning}", { color: t(color), meaning: text.trim() }) : t("Color {color} has no meaning", { color: t(color) }));
  },
  service(choice) {
    const names = [...board.selection.shapes].map(ownName);
    const name = choice === "" ? freeServiceName(compiled.doc) : choice;
    const half = hand();
    // A new service gets its name right away, as a new shape gets its text
    if (choice === "") {
      writing = { service: name! + half, fresh: true };
      writer.ready();
    }
    apply(moveToService(source(), names, name, tracked()), { then: choice === "" ? () => writeNewService(name! + half) : undefined });
  },
  fit() {
    const { service } = board.selection;
    if (service) apply(place(source(), new Map(), new Map([[ownName(service), null]])));
  },
  fold(folded) {
    const { service } = board.selection;
    const pressed = only();
    if (!folded && pressed) openService(pressed);
    if (!folded || !service) return;
    const card = serviceCardId(ownName(service)) + halfOf(service);
    foldServices([...(file.fold ?? []), ownName(service)], {
      then() {
        board.select({ shapes: new Set([card]), line: null });
        board.reveal(card);
      },
    });
  },
  dissolve() {
    const { service } = board.selection;
    if (!service) return;
    const half = hand();
    board.select({ shapes: new Set(thereIn(service)), line: null });
    apply(removeService(source(), ownName(service), "stay", tracked(half)), { half });
    say(t("Removed {service}, its shapes stay", { service: ownName(service) }));
  },
  restore() {
    const { shapes, line, service } = board.selection;
    apply(restore(source(), { shapes: [...(service ? shapesIn(service) : shapes)].map(ownName), connection: line ? wholeOf(line) : undefined }));
    say(t("Back to as is"));
  },
  remove: () => removeSelected(true),
});
bar.quiet = () => board.busy || writer.open || tool !== null || !flow;

function writeSelected(): void {
  const name = only();
  if (name) write({ shape: name });
  else if (board.selection.line) write({ line: board.selection.line });
  else if (board.selection.service) write({ service: board.selection.service });
}

/** The shapes in an area that a deletion takes: what is gone already stays where it is */
const isThere = (name: string): boolean => shapeOf(name)?.change?.kind !== "removed";
const thereIn = (service: string): string[] => shapesIn(service).filter(isThere);

function removeSelected(animate: boolean): void {
  if (refuses()) return;
  const { shapes, line, service } = board.selection;
  const half = hand();
  if (service) {
    const own = thereIn(service);
    // In a plan it may be gone already
    if (!own.length && shapesIn(service).length) return;
    board.select({ shapes: new Set(), line: null });
    apply(removeService(source(), ownName(service), "go", tracked(half)), { animate, half });
    return toast(t(own.length ? "Deleted {service} with {shapes}" : "Deleted {service}", { service: ownName(service), shapes: shapeCount(own.length) }), undoEdit);
  }
  const there = [...shapes].filter(isThere);
  if (line ? linkOf(line)?.change?.kind === "removed" : !there.length) return;
  // At once: until the drawing follows, the same key pressed again must not find it a second time
  board.select({ shapes: new Set(), line: null });
  apply(remove(source(), { shapes: there.map(ownName), connections: line ? [indexOf(line)] : [] }, tracked(half)), { animate, half });
  say(line ? t("Connection deleted") : there.length === 1 ? t("Shape deleted") : t("{shapes} deleted", { shapes: shapeCount(there.length) }));
}

function syncBar(animate = true): void {
  const { shapes, line, service } = board.selection;
  // The bar then has what folds and opens a service, and what it says of a change
  const looking = resting() || file.reading === true;
  const index = changeIndex();
  if (!changeSteps.hidden) syncCount(index);
  const part = changes[index];
  const picked = [...shapes].flatMap((n) => shapeOf(n) ?? []);
  if (line) {
    const l = board.scene.lines.find((x) => x.key === line);
    const change = part?.change;
    const note = l && change ? change.details.map(sayChange).join(", ") || t(`${change.kind} arrow from {from} to {to}`, { from: labelOf(l.from), to: labelOf(l.to) }) : "";
    if (looking) return bar.show(note ? { is: "note", note } : null, animate);
    return bar.show(l ? { is: "line", async: l.async, outcome: l.outcome, note, back: backOf([l]) } : null, animate);
  }
  if (service) {
    const [all, there] = [shapesIn(service), thereIn(service)];
    if (looking && !all.length) return bar.show(null);
    return bar.show({ is: "service", count: there.length, sized: Boolean(areaOf(service)), rests: looking, back: all.length && !there.length ? "gone" : null });
  }
  if (!picked.length) return bar.show(null);
  const services = new Set(picked.map((s) => s.service));
  const name = only();
  const own = name === null ? undefined : nodeOf(name);
  const advice = own && inView(findings, hand()).find((d) => d.span.line === own.name.span.line);
  // In Both only the whole model knows what the other half says.
  let note = "";
  if (part && "name" in part && part.change) {
    const { kind, details, was } = part.change;
    if (was) {
      note = details.filter((d) => !d.startsWith("text ")).map(sayChange).join(", ");
      if (!note) note = hand() ? t("Now {label}", { label: oneLine(part.label) }) : t("Was {label}", { label: oneLine(was.label) });
    } else if (kind !== "removed" || view() === "both") note = t(kind);
  }
  if (looking) return bar.show(name && picked[0].card?.count ? { is: "card", note } : note ? { is: "note", note } : null, animate);
  bar.show({
    is: "shapes",
    count: picked.length,
    kind: picked.length === 1 ? picked[0].kind : null,
    service: services.size === 1 ? picked[0].service : undefined,
    color: picked.every((s) => s.color === picked[0].color) ? picked[0].color : undefined,
    legend: compiled.model?.legend ?? [],
    services: compiled.model?.services ?? [],
    note,
    advice: advice?.hint && local(advice.hint),
    pending: !!advice && !told.includes(advice),
    back: backOf(board.scene.shapes.filter((s) => shapes.has(s.name))),
  }, animate);
}
/** What there is to take back in a selection */
const backOf = (parts: readonly Pick<FlowScene["shapes"][number], "change" | "gone">[]): Back => (parts.every((p) => p.gone) ? "gone" : parts.some((p) => p.change === "removed" || p.change === "changed") ? "changed" : null);

/** The lines that write what is selected */
function selectedLines(selection: Selection): number[] {
  const both = view() === "changes";
  const lines = [...selection.shapes].flatMap((n) => [...(both ? nodesOf(n) : [nodeOf(n)]).map((node) => node?.span.line ?? 0), colorOf(n)?.span.line ?? 0, positionOf(n)?.span.line ?? 0, headOf(shapeOf(n)?.card?.service)]);
  const link = selection.line ? linkOf(selection.line) : undefined;
  if (selection.service) {
    const { service } = selection;
    lines.push(headOf(ownName(service)), areaOf(service)?.span.line ?? 0);
  }
  return [...lines, ...indexesOf(link).map((i) => compiled.doc.connections[i].span.line)];
}
/** The line a service begins on */
const headOf = (service: string | undefined): number => compiled.doc.services.find((s) => s.name.text === service)?.span.line ?? 0;

/** What is selected on the board is marked in the text, and brought into view there */
function syncSelection(selection: Selection, animate: boolean): void {
  const lines = selectedLines(selection);
  const inText = byId("editor").contains(document.activeElement);
  point({ on: lines, ...(inText ? {} : { reveal: lines[0] }) });
  syncBar(animate);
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
  const flagged = (half: string) => inView(told, half).flatMap((d) => (d.rule === "choice-label" ? [] : (compiled.doc.nodes.find((n) => n.name.span.line === d.span.line)?.name.text ?? [])));
  board.flag(new Set([...shown.keys()].flatMap((half) => flagged(half).map((name) => name + half))));
}

/** Without what is said about the version that is not shown, or not in this half of `both` */
function inView(list: readonly Diagnostic[], half: string): readonly Diagnostic[] {
  const what = view();
  const other = what === "as-is" || half ? "to be, " : what === "to-be" || what === "both" ? "as is, " : null;
  return other ? list.filter((d) => !d.message.startsWith(other)) : list;
}

function syncStatus(): void {
  const errors = compiled.diagnostics.filter((d) => d.severity === "error");
  const problems = errors.length ? errors : [...compiled.diagnostics, ...told];
  const count = byId("problem-count");
  count.dataset.state = errors.length ? "error" : problems.length ? "warning" : "ok";
  const n = problems.length;
  const said = !n ? t("No problems") : errors.length ? t(n === 1 ? "{n} error" : "{n} errors", { n }) : t(n === 1 ? "{n} note" : "{n} notes", { n });
  count.textContent = said;
  const isle = byId("isle");
  isle.dataset.state = errors.length ? "error" : "ok";
  if (errors.length) isle.querySelector("b")!.textContent = t("{errors} in the text", { errors: said });
  isle.toggleAttribute("inert", !errors.length);
  // A shape that changes has two lines and is one shape
  const shapes = new Set(compiled.doc.nodes.map((n) => n.name.text)).size;
  const connections = (compiled.model ?? compiled.doc).connections.length;
  byId("stats").textContent = shapes ? t("{shapes}, {connections}", { shapes: shapeCount(shapes), connections: t(connections === 1 ? "{n} connection" : "{n} connections", { n: connections }) }) : "";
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
    what.innerHTML = adviceMarkup(local(d.message));
    // A spelling suggestion must include the backticks to type.
    hint.textContent = d.hint ? local(d.hint) : "";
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
  byId("cursor-pos").textContent = t("Ln {line}, Col {col}", { line, col });
  if (byId("editor").contains(document.activeElement) && !typing) cue(line);
}, undefined, { ...FLOW, language: [FLOW.language, settings, completions(() => (typing ? null : compiled.doc))] });

/** Point at what the cursor is on */
function cue(line: number | null): void {
  const node = compiled.doc.nodes.find((n) => n.span.line === line);
  const look = [...(compiled.doc.colors?.entries ?? []), ...(compiled.doc.layout?.positions ?? [])].find((e) => e.span.line === line);
  const connection = compiled.doc.connections.findIndex((c) => c.span.line === line);
  const service = [...compiled.doc.services, ...(compiled.doc.layout?.areas ?? [])].find((s) => s.span.line === line);
  // What is in a folded service is where its card is
  const cardOf = (service: string | undefined) => (flow?.shapes.some((s) => s.card && s.card.service === service) ? serviceCardId(service!) : undefined);
  const own = node?.name.text ?? look?.name.text;
  const name = cardOf(service?.name.text ?? (node ?? compiled.doc.nodes.find((n) => n.name.text === own))?.service?.text) ?? own;
  const names = name === undefined ? [] : view() !== "both" ? [name] : [...(isIn(node?.mark ?? null, "as-is") ? [name + AS_IS] : []), ...(isIn(node?.mark ?? null, "to-be") ? [name] : [])];
  board.cue(new Set(names), links().find(({ link }) => indexesOf(link).includes(connection))?.key ?? null, new Set(service ? [service.name.text, service.name.text + AS_IS] : []));
}
byId("editor").addEventListener("focusout", () => cue(null));
byId("editor").addEventListener("focusin", () => {
  if (board.selection.shapes.size || board.selection.line || board.selection.service) board.select({ shapes: new Set(), line: null });
});

function step(back: boolean, animate: boolean): void {
  if (!(back ? undoDepth : redoDepth)(editor.view.state)) return;
  const had = new Set(board.scene.shapes.map((s) => s.name));
  const halves = view() === "both";
  edit = {
    animate,
    // What comes back is what the eye and the keys go to
    then() {
      const again = board.scene.shapes.map((s) => s.name).filter((n) => !had.has(n));
      // Next to each other the shapes have other names: with another view nothing has come back
      if (!again.length || halves !== (view() === "both")) return;
      // What is back in both halves went as is
      board.select({ shapes: new Set(again.filter((n) => halfOf(n) === halfOf(again[0]))), line: null });
      board.reveal(again[0], animate);
    },
  };
  (back ? undo : redo)(editor.view);
  edit = null;
}
function syncHistory(): void {
  byId<HTMLButtonElement>("undo").disabled = !undoDepth(editor.view.state);
  byId<HTMLButtonElement>("redo").disabled = !redoDepth(editor.view.state);
  const placed = compiled.model?.placed;
  byId<HTMLButtonElement>("tidy").disabled = !placed || resting();
  const down = file.direction === "down";
  const turnButton = byId<HTMLButtonElement>("direction");
  // A layout made by hand is for the direction it was made in
  turnButton.disabled = !flow || (resting() && placed === true);
  turnButton.dataset.direction = file.direction;
  turnButton.title = t(down ? "Read to the right" : "Read downward");
  turnButton.setAttribute("aria-label", turnButton.title);
  const laneButton = byId<HTMLButtonElement>("lanes");
  const none = compiled.model && !hasLanes(compiled.model);
  laneButton.disabled = !flow || !hasLanes(flow) || (resting() && placed === true);
  laneButton.setAttribute("aria-pressed", String(file.lanes === true));
  laneButton.title = t(none ? "One lane for each service: there is no shape in a service yet" : flow && !hasLanes(flow) ? "One lane for each service: every service is folded" : "One lane for each service");
  laneButton.setAttribute("aria-label", laneButton.title);
  const names = compiled.model?.services.map((s) => s.name) ?? [];
  const some = resting() || (names.length > 0 && foldFlow(compiled.model!, names) !== compiled.model);
  const foldButton = byId<HTMLButtonElement>("fold");
  foldButton.disabled = !compiled.model || !some;
  if (!compiled.model) return;
  foldButton.setAttribute("aria-pressed", String(resting()));
  foldButton.title = t(resting() ? "Open every service" : some ? "Fold every service to one box" : "There is no service to fold");
}
byId("undo").addEventListener("click", () => step(true, true));
byId("redo").addEventListener("click", () => step(false, true));

/** Give the shapes back to the automatic layout, in one direction, with lanes or without */
function tidy(e: MouseEvent, how: { turn?: Direction; lanes?: boolean } = {}): void {
  if (typing) readTyped();
  const was = compiled.model?.placed;
  if (!flow || (was && resting())) return;
  if (was) files.checkpoint(file);
  apply(clearLayout(source()), { ...how, animate: e.detail > 0, fit: "always" });
  if (was) toast(t("Laid out again"), undoEdit);
}
byId("tidy").addEventListener("click", (e) => tidy(e));
byId("direction").addEventListener("click", (e) => tidy(e, { turn: file.direction === "down" ? "right" : "down" }));
byId("lanes").addEventListener("click", (e) => tidy(e, { lanes: !file.lanes }));

// ---- folded services ----

/** Draw these services as one card each and the others in full. That is a way to look at the file: the
 *  text stays as it is, and so there is nothing to undo */
function foldServices(names: string[], options: Draw = {}): void {
  writer.commit();
  if (typing) readTyped();
  if (!flow || board.busy) return;
  file.fold = foldOf(names);
  // Who only reads has not changed the file
  if (!file.reading) save();
  look();
  syncHistory();
  board.select({ shapes: new Set(), line: null }, options.animate);
  draw({ fit: "always", folding: true, ...options });
}
function openService(name: string, animate = true): void {
  const card = shapeOf(name)?.card;
  if (!card?.count) return board.select({ shapes: new Set([name]), line: null });
  const { service } = card;
  const area = service + halfOf(name);
  foldServices(file.fold!.filter((name) => name !== service), {
    animate,
    then() {
      selectService(area);
      board.revealArea(area, animate, true);
    },
  });
  say(t("{service} opened", { service }));
}
let toldFold = false;
byId("fold").addEventListener("click", (e) => {
  const open = resting();
  foldServices(open ? [] : compiled.model!.services.map((s) => s.name), { animate: e.detail > 0 });
  say(t(open ? "Every service is open" : "Every service is folded"));
  if (!open && !toldFold) toast(t("Press a service to open it"));
  toldFold = true;
});

// ---- the tools ----

const TOOLS: readonly Tool[] = [...NODE_KINDS, "service"];
let tool: Tool | null = null;
const tools = byId("tools");
const toolPill = new Pill(tools);
const toolButton = (kind: Tool | null) => tools.querySelector<HTMLElement>(kind ? `[data-tool="${kind}"]` : '[data-tool=""]')!;
for (const [i, kind] of TOOLS.entries()) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.tool = kind;
  b.title = kind === "service" ? t("Service: click, then draw its area, or drag it onto the board ({key})", { key: i + 1 }) : t("{shape}: click, then place it, or drag it onto the board ({key})", { shape: KIND_NAMES[kind], key: i + 1 });
  b.innerHTML = kind === "service" ? `${ICONS.service}<span>${t("Service")}</span>` : `${KIND_ICONS[kind]}<span>${KIND_NAMES[kind]}</span>`;
  tools.append(b);
}

function setTool(kind: Tool | null, animate = true): void {
  if (kind && refuses()) return;
  tool = kind;
  board.setTool(kind);
  if (kind && (kind === "service" || !board.selection.line)) board.select({ shapes: new Set(), line: null });
  for (const b of tools.querySelectorAll<HTMLElement>("[data-tool]")) b.setAttribute("aria-pressed", String(b.dataset.tool === (kind ?? "")));
  toolPill.to(toolButton(kind), animate);
  bar.place();
}

// A press on a tool takes it in hand; a drag carries it to the board in one go
tools.addEventListener("pointerdown", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("[data-tool]");
  if (!b || e.button !== 0) return;
  const kind = (b.dataset.tool || null) as Tool | null;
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
  const kind = (b.dataset.tool || null) as Tool | null;
  // From the keyboard there is no pointer to place it with
  if (kind && e.detail === 0 && e.isTrusted) return placeInMiddle(kind);
  setTool(kind === tool ? null : kind);
});

/** A new service, whose area holds the shapes it covers */
function enclose(area: FlowRect, names: string[], half: string, animate = true): void {
  const service = freeServiceName(compiled.doc);
  setTool(null, animate);
  writer.ready();
  const text = moveToService(addService(source(), service), names.map(ownName), service, tracked(half));
  apply(placed(text, [], new Map([[service, area]])), {
    animate,
    half,
    then: () => {
      // The hand puts it where one looks; from the keyboard it may be anywhere
      if (!animate) board.revealArea(service + half);
      writeNewService(service + half);
    },
  });
  say(names.length ? t("Service added around {shapes}", { shapes: shapeCount(names.length) }) : t("Service added"));
}

/** Without a selected arrow, in `both` it is there to be */
function placeInMiddle(kind: Tool): void {
  const model = compiled.model;
  if (!model || refuses()) return;
  const middle = inText(board.center(), "");
  if (kind === "service") {
    const { scene } = board;
    const { x, y, w, h } = scene.bounds;
    // The legend makes way
    const bottom = scene.legend.length ? scene.legend[0].y - LEGEND.top : y + h;
    // The two halves of `both` take up the same room: from the left end of the one to the lower end of the other
    const [left, top] = w ? [x - standOf(scene, AS_IS).x, bottom - standOf(scene, "").y + 48] : [middle.x - PLOT.w / 2, middle.y - PLOT.h / 2];
    return enclose({ x: snapEdge(left), y: snapEdge(top), ...PLOT }, [], "", false);
  }
  // One that is only as is takes nothing in: the shape goes where it would without it
  const { line } = board.selection;
  if (line && board.scene.lines.some((l) => l.key === line && !l.gone)) return board.placeOnLine(kind, line);
  const spot = model.shapes.length ? beside(model, at, { kind, label: "" }, null, file.direction) : middle;
  const added = addShape(source(), kind, { tracked: tracked("") });
  setTool(null, false);
  apply(placed(added.source, [[added.name, spot]]), { animate: false, half: "", then: () => writeNew(added.name) });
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

function boardHasKeys(): boolean {
  // A button keeps the focus after a click, but what is selected is still on the board
  if (document.activeElement?.closest("input, textarea, select, .cm-editor, .menu") || document.querySelector(".files:not([hidden])")) return false;
  if (boardPane.inert || board.busy || writer.open || window.getSelection()?.toString()) return false;
  if (typing) readTyped();
  return !refuses();
}

function selectionText() {
  const { shapes, service } = board.selection;
  if (!shapes.size && !service) return null;
  const half = hand();
  const version = view() === "changes" ? undefined : half || view() === "as-is" ? "as-is" : "to-be";
  const text = copyFlow(source(), { shapes: [...shapes].map(ownName), service: service && ownName(service), positions: at, version });
  return text ? { text, half, service, file: file.id } : null;
}

// The clipboard itself is plain .flow. Only this page knows where the copy came from.
let copied: ReturnType<typeof selectionText> = null;
/** Shapes, or the services when they are empty */
const partCount = (shapes: number, services: number): string => (shapes ? shapeCount(shapes) : t(services === 1 ? "{n} service" : "{n} services", { n: services }));
function copySelection(e: ClipboardEvent): void {
  if (e.defaultPrevented || !e.clipboardData || !boardHasKeys()) return;
  const part = selectionText();
  if (!part) return;
  e.clipboardData.setData("text/plain", part.text);
  e.preventDefault();
  copied = part;
  const shapes = part.service ? shapesIn(part.service) : [...board.selection.shapes];
  const cut = e.type === "cut" && (!shapes.length || shapes.some(isThere));
  if (cut) removeSelected(false);
  say(t(cut ? "Cut {what}" : "Copied {what}", { what: partCount(shapes.length, 1) }));
}
document.addEventListener("copy", copySelection);
document.addEventListener("cut", copySelection);
document.addEventListener("paste", (e) => {
  if (e.defaultPrevented || !e.clipboardData || !boardHasKeys()) return;
  e.preventDefault();
  const text = e.clipboardData.getData("text/plain").replaceAll("\r\n", "\n");
  paste(text, copied?.text === text ? copied : null, false);
});

function paste(text: string, origin: typeof copied, duplicate: boolean): void {
  const same = origin?.file === file.id;
  const { shapes, service, line } = board.selection;
  const half = view() === "both" && same && !shapes.size && !service && !line ? origin.half : hand();
  const added = pasteFlow(source(), text, { tracked: tracked(half), reuseServices: same && !origin.service, direction: file.direction });
  if (!added) return toast(t("Paste a flowchart in .flow text"));
  setTool(null, false);
  const { names, services, positions, areas } = added;
  const whole = origin?.service || !names.length;
  // A duplicate can still follow the automatic layout. A paste needs a place, even on an empty board.
  const auto = duplicate && !compiled.model!.placed;
  let next = added.source;
  if (!auto) {
    const points = [...positions.values(), ...[...areas.values()].flatMap((a) => [a, { x: a.x + a.w, y: a.y + a.h }])];
    const middle = (ns: number[]) => (Math.min(...ns) + Math.max(...ns)) / 2;
    const center = { x: middle(points.map((p) => p.x)), y: middle(points.map((p) => p.y)) };
    const here = inText(board.center(), half);
    const { inset, scale } = board.view;
    const by = STEP * 4;
    const visible = Math.abs(center.x - here.x) * scale < (viewport.clientWidth - inset.left - inset.right) / 2
      && Math.abs(center.y - here.y) * scale < (viewport.clientHeight - inset.top - inset.bottom) / 2;
    const offset = same && visible ? { x: by, y: by } : { x: snap(here.x - center.x), y: snap(here.y - center.y) };
    // Repeated pastes take the next free step. Undo or moving the last copy frees it again.
    const occupied = [...at.values(), ...(compiled.doc.layout?.areas ?? [])];
    while (occupied.some((p) => p.x === points[0].x + offset.x && p.y === points[0].y + offset.y)) {
      offset.x += by;
      offset.y += by;
    }
    for (const [name, p] of positions) positions.set(name, shifted(p, offset));
    for (const [name, a] of areas) areas.set(name, shifted(a, offset));
    // With a partial layout, an original without an entry would otherwise move to avoid its copy.
    const inferred = compiled.model!.placed ? [...at].filter(([name]) => !positionOf(name)) : [];
    next = placed(next, [...inferred, ...positions], areas);
  }
  apply(next, {
    animate: false,
    half,
    then() {
      board.select(whole ? { shapes: new Set(), line: null, service: services[0] + half } : { shapes: new Set(names.map((n) => n + half)), line: null }, false);
      if (auto && names.length) board.reveal(names[0] + half, false);
    },
  });
  say(t(duplicate ? "Duplicated {what}" : "Pasted {what}", { what: partCount(names.length, services.length) }));
}

const ARROWS: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowUp: [0, -1] };

/** The arrow key that is down has moved something */
let nudging = false;
/** Move what is selected by the grid; with Alt go to the shape in that direction instead */
function arrow(dx: number, dy: number, e: KeyboardEvent): void {
  const { shapes } = board.scene;
  const { service } = board.selection;
  if ((!shapes.length && !service) || board.selection.line) return;
  const from = only();
  if ((!board.selection.shapes.size && !service) || (e.altKey && from) || file.reading) {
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
  if ((e.repeat && !nudging) || refuses()) return;
  nudging = true;
  const by = STEP * (e.shiftKey ? 4 : 1);
  const names = (service ? shapesIn(service) : [...board.selection.shapes]).map(ownName);
  const to = <T extends FlowPoint>(p: T): T => ({ ...p, x: p.x + dx * by, y: p.y + dy * by });
  const area = service && (areaOf(service) ?? lanes?.get(ownName(service)));
  apply(placed(source(), names.map((n) => [n, to(at.get(n)!)]), new Map(area ? [[ownName(service), to(area)]] : [])), { animate: false, join: e.repeat });
  if (!e.repeat) say(t(dx > 0 ? "Moved right" : dx < 0 ? "Moved left" : dy > 0 ? "Moved down" : "Moved up"));
  if (names.length === 1 && !service) board.reveal(only()!, false);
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
  if (boardPane.inert || e.isComposing || target.closest("input, textarea, select, .cm-editor")) return;
  const help = e.key === "?" && !phone.matches && !file.reading && !e.metaKey && !e.ctrlKey && !e.altKey && !target.closest(".menu:not(#shortcuts)");
  if (help || (e.key === "Escape" && !shortcuts.hidden)) {
    e.preventDefault();
    if (!e.repeat) {
      shortcuts.classList.add("is-instant");
      const show = shortcuts.hidden === true;
      setShortcuts(show);
      (show ? shortcuts : viewport).focus({ preventScroll: true });
    }
    return;
  }
  if (target === shortcuts || bar.key(e)) return;
  // The colors stay open after a choice, and Undo takes it back from there
  const undoes = command && /^[yz]$/i.test(e.key) && target.closest(".is-colors");
  if (target.closest(".menu") && !undoes) return;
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
  if (!flow) return;
  // Who only reads goes from shape to shape and from change to change, and into a folded service
  if (file.reading && !ARROWS[e.key] && e.key.toLowerCase() !== "n" && e.key !== "Enter") return;
  if (command && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d" && boardHasKeys()) {
    const part = selectionText();
    if (!part) return;
    e.preventDefault();
    return paste(part.text, part, true);
  }
  if (command && e.key.toLowerCase() === "a") {
    e.preventDefault();
    return board.select({ shapes: new Set(board.scene.shapes.map((s) => s.name).filter((n) => halfOf(n) === hand())), line: null });
  }
  if (e.metaKey || e.ctrlKey) return;
  // On a button these keys press it, and Tab goes on to the next one
  const free = target === document.body || target === viewport;
  if (free && e.key === "Enter" && tool) {
    e.preventDefault();
    return placeInMiddle(tool);
  }
  if (free && e.key === "Enter" && (only() || board.selection.line || board.selection.service)) {
    e.preventDefault();
    return only() && shapeOf(only()!)?.card ? openService(only()!, false) : writeSelected();
  }
  if (free && e.key === "Tab" && !e.shiftKey && !board.locked && only() && shapeOf(only()!)?.change?.kind !== "removed") {
    e.preventDefault();
    return next(only()!, FORWARD[file.direction], false);
  }
  if (free && ARROWS[e.key]) {
    e.preventDefault();
    return arrow(...ARROWS[e.key], e);
  }
  if (e.key === "Backspace" || e.key === "Delete") return removeSelected(false);
  if (e.altKey) return;
  if (e.key.toLowerCase() === "n" && !changeSteps.hidden) {
    e.preventDefault();
    return visitChange(e.shiftKey ? -1 : 1, false);
  }
  if (e.key.toLowerCase() === "v") return setTool(null, false);
  const kind = TOOLS[Number(e.key) - 1];
  if (kind) setTool(kind, false);
});

// ---- as is and to be ----

const views = byId("views");
const viewPill = new Pill(byId("view-row"));
const changeSteps = byId("change-steps");
const changeCount = byId("change-count");
let changes: (FlowShape | FlowLink)[] = [];
/** The change that was gone to last. In Both a connector between folded services can stand for several */
let visited = -1;

function changeIndex(): number {
  if (changeSteps.hidden || !flow) return -1;
  const { line } = board.selection;
  if (line) {
    const link = linkOf(line);
    const own = indexesOf(link);
    const all = changes.flatMap((p, i) => ("name" in p || p.from !== link?.from || p.to !== link.to || !indexesOf(p).some((n) => own.includes(n)) ? [] : [i]));
    return all.includes(visited) ? visited : (all[0] ?? -1);
  }
  const name = ownName(only() ?? "");
  return name ? changes.findIndex((p) => "name" in p && p.name === name) : -1;
}

function syncCount(index: number): void {
  const count = changes.length;
  const position = index < 0 ? "" : t("{i} of {n}", { i: index + 1, n: count });
  changeCount.textContent = position || (count ? String(count) : "");
  changeCount.setAttribute("aria-label", position || t(count === 1 ? "{n} change" : "{n} changes", { n: count }));
  for (const b of changeSteps.querySelectorAll("button")) b.disabled = !flow || laid?.model !== flow;
}

function visitChange(by: number, animate: boolean): void {
  if (board.busy || changeSteps.hidden || !flow || laid?.model !== flow) return;
  const i = changeIndex();
  const index = i < 0 ? (by > 0 ? 0 : changes.length - 1) : (i + by + changes.length) % changes.length;
  const part = changes[index];
  const kind = part.change!.kind;
  if (tool) setTool(null, animate);
  visited = index;
  let what: string;
  if ("name" in part) {
    const name = part.name + (view() === "both" && kind === "removed" ? AS_IS : "");
    board.select({ shapes: new Set([name]), line: null }, animate);
    board.reveal(name, animate, true);
    what = labelOf(name);
  } else {
    const key = links().find(({ link }) => link.from === part.from && link.to === part.to && indexesOf(link).includes(part.index))!.key;
    const line = board.scene.lines.find((l) => l.key === key)!;
    board.select({ shapes: new Set(), line: key }, animate);
    board.revealLabel(labelBox(line), animate, true);
    what = t("{from} to {to}", { from: labelOf(line.from), to: labelOf(line.to) });
  }
  say(t("{i} of {n}: {what}, {kind}", { i: index + 1, n: changes.length, what: oneLine(what), kind: t(kind) }));
}

/** Choose what is shown; null is one flow without versions */
function setView(next: FlowView | null, animate = true): void {
  const before = view();
  file.view = next ?? undefined;
  // Who only reads has not changed the file
  if (!file.reading) save();
  look();
  // Next to each other the shapes have other names, and a connection has one of its own in every view
  if (before === "both" || next === "both" || board.selection.line) board.select({ shapes: new Set(), line: null });
  // Two next to each other need another view of the board, and the row over it takes some of its room
  const other = (before === "both") !== (next === "both") || ((before === null) !== (next === null) && board.view.fitted);
  draw({ animate, fit: other ? "always" : undefined });
  tell(told);
  const asIs = next === "as-is" || next === "both";
  if (resting()) return;
  if (asIs && !warned && !file.reading) toast(t("An edit in As is goes into both versions"));
  warned ||= asIs;
}
let warned = false;
function syncViews(): void {
  const now = view();
  const had = views.hidden;
  views.hidden = now === null;
  document.body.classList.toggle("is-plan", now !== null);
  syncInset();
  byId("plan").setAttribute("aria-pressed", String(now !== null));
  if (now === null || first) changes = [];
  if (now && flow) changes = [...flow.shapes, ...flow.connections].filter((x) => x.change);
  changeSteps.hidden = !changes.length || (now !== "changes" && now !== "both");
  if (now === null) return;
  for (const b of views.querySelectorAll<HTMLElement>("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === now));
  // Every count it can show keeps its room, so the arrows stay under the pointer in any font.
  changeCount.dataset.room = changeSteps.hidden ? "" : changes.map((_, i) => t("{i} of {n}", { i: i + 1, n: changes.length })).join("\n");
  syncCount(-1);
  viewPill.to(views.querySelector(`[data-view="${now}"]`), !had);
}
views.addEventListener("click", (e) => {
  const by = (e.target as Element).closest<HTMLElement>("[data-step]")?.dataset.step;
  if (by) {
    if (e.detail > 0) viewport.focus({ preventScroll: true });
    return visitChange(Number(by), e.detail > 0);
  }
  const next = viewOf((e.target as Element).closest<HTMLElement>("[data-view]")?.dataset.view);
  if (next && next !== view()) setView(next, e.detail > 0);
});
const setPlan: (open: boolean, focus?: boolean) => void = menu(byId("plan-more"), byId("plan-menu"));
byId("plan").addEventListener("click", () => {
  if (view() === null) {
    setView("changes");
    if (!resting()) toast(t("The board now edits what is to be"));
  } else if (!marked) setView(null);
  else if (compiled.model) setPlan(true, true);
});
byId("plan-menu").addEventListener("click", (e) => {
  const what = (e.target as Element).closest<HTMLElement>("[data-plan]")?.dataset.plan;
  if (!what || !compiled.model) return;
  setPlan(false);
  if (what === "copy") return void copy(diffFlowMarkdown(compiled.model), t("Changes copied"));
  if (!marked) return setView(null);
  const keep = what as FlowVersion;
  files.checkpoint(file);
  apply(keepVersion(source(), keep), { endPlan: true, fit: "always" });
  toast(t(keep === "to-be" ? "What was to be is the flow now" : "Every change was dropped"), undoEdit);
});

// ---- the view ----

const docks = document.querySelector<HTMLElement>(".docks")!;
function syncInset(): void {
  const row = view() === null ? 0 : 46;
  board.view.inset = phone.matches ? { top: 72 + row, right: 20, bottom: file.reading ? 84 : 144, left: 20 } : { top: 76 + row, right: 44, bottom: 44 + docks.offsetHeight, left: 44 };
}
// A narrow board has its docks in two rows
new ResizeObserver(() => {
  syncInset();
  if (board.view.fitted) board.view.fit();
}).observe(docks);
syncInset();
byId("zoom-in").addEventListener("click", () => board.view.zoomBy(1.25, undefined, undefined, true));
byId("zoom-out").addEventListener("click", () => board.view.zoomBy(0.8, undefined, undefined, true));
byId("zoom-level").addEventListener("click", () => board.view.actualSize());
byId("zoom-fit").addEventListener("click", () => {
  // Two versions that an edit has moved apart come together again
  if (view() === "both" && compiled.model) draw({ fit: "always" });
  else board.view.fit(true);
});

const work = byId("work");
editorEdge();
const EDITOR_STORE = "resin.flow.editor";
const folded = (): boolean => work.classList.contains("is-folded");
const boardPane = work.querySelector<HTMLElement>(".pane-board")!;
function coverBoard(): void {
  boardPane.inert = phone.matches && !folded();
}
phone.addEventListener("change", coverBoard);
function fold(hide: boolean, animate = true): void {
  if (file.reading && !hide) return;
  work.classList.toggle("is-moving", animate);
  window.setTimeout(() => work.classList.remove("is-moving"), 650);
  const had = document.activeElement?.closest("#source, #pane-edge");
  work.classList.toggle("is-folded", hide);
  coverBoard();
  byId("source").toggleAttribute("inert", hide);
  byId("editor-show").hidden = !hide || file.reading === true;
  if (hide && had) byId("editor-show").focus();
  // It is closed for a flowchart that is only for reading, not by choice
  if (file.reading) return;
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
/** The editor as it was left. On a phone the board comes first: there is no room for both */
function foldAsLeft(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(EDITOR_STORE);
  } catch {
    /* start as the screen allows */
  }
  const hide = saved === "hidden" || (phone.matches && saved !== "shown");
  if (hide !== folded()) fold(hide, false);
  else coverBoard();
}
foldAsLeft();

const BOARD_LABEL = viewport.getAttribute("aria-label")!;
/** In a flowchart that is only for reading, what changes it is not there (flow.css hides the tools) */
function syncReading(): void {
  const reading = file.reading === true;
  const had = document.body.classList.contains("is-reading");
  document.body.classList.toggle("is-reading", reading);
  byId("edit-copy").hidden = !reading;
  byId("workspace-open").hidden = reading;
  byId<HTMLButtonElement>("isle").disabled = reading;
  viewport.setAttribute("aria-label", reading ? t("Flowchart board. Arrow keys go from shape to shape.") : BOARD_LABEL);
  if (reading) fold(true, false);
  else if (had) foldAsLeft();
  byId("editor-show").hidden = !folded() || reading;
}

// ---- menus ----

const shortcuts = byId("shortcuts");
const keys = byId("keys");
for (const mod of shortcuts.querySelectorAll("kbd span")) mod.textContent = MAC ? "Cmd" : "Ctrl";
keys.addEventListener("click", () => shortcuts.classList.remove("is-instant"));
const setShortcuts = menu(keys, shortcuts);
phone.addEventListener("change", () => setShortcuts(false));

/** Open a file: the board starts over with it */
function open(next: FlowFile, choose = false): void {
  if (board.busy) board.cancel();
  flush();
  if (file.id !== next.id && files.has(file.id) && !file.reading) files.checkpoint(file);
  // The link in the address is of the flowchart before this one
  if (location.hash) history.replaceState(null, "", location.pathname);
  dismissEditUndo();
  turn++;
  client.cancel();
  laid = null;
  told = [];
  openProblems = false;
  file = next;
  saved = { ...file };
  undecided = choose;
  called = [];
  files.open(file);
  syncReading();
  board.select({ shapes: new Set(), line: null });
  setTool(null, false);
  editor.resetText(file.source);
  first = true;
  read(file.source);
  // Nothing on the old board belongs here, even while the new layout is pending.
  board.show(flowScene(compileFlow("").model!, new Map(), file.direction), file.direction, { animate: false });
  byId("empty").hidden = byId("empty-view").hidden = true;
  draw({ animate: false, fit: "typed" });
  syncTitle();
  showSaveStatus(choose);
}
function syncTitle(): void {
  byId("document-name").textContent = file.title;
  byId("file-name").textContent = `${fileName(file.title)}.flow`;
  document.title = t("{title}, resin flowchart", { title: file.title });
}

/** Keep another file than the one that is open */
function keep(other: FlowFile, before = other): FlowFile {
  const kept = files.update(other, before);
  if (files.unsaved(kept)) toast(t("This browser could not keep it. Export it before you leave."));
  else if (kept !== other) toast(t("Another tab changed this file. Your edits are in a copy."));
  files.open(file);
  return kept;
}
/** What a file is by now: another tab may have changed it since the gallery opened */
const latest = (f: FlowFile): FlowFile => files.list().find((other) => other.id === f.id) ?? f;
const gallery = new Gallery<Drawn, FlowFile>(byId("files-menu"), [{ source: checkout, direction: "right" }, { source: refund, direction: "right" }], {
  list() {
    saveNow();
    const kept = files.list();
    // The open file is there before it is kept: nothing may have been drawn in it yet
    return kept.some((f) => f.id === file.id) ? kept : [file, ...kept];
  },
  current: () => file.id,
  key,
  picture,
  open(f) {
    kinds.close();
    if (f.id !== file.id) open(latest(f));
  },
  rename(f, title) {
    const isOpen = f.id === file.id;
    // How the open one is looked at is not kept when it is only for reading
    if (!isOpen || file.reading) {
      const current = latest(f);
      keep({ ...current, title }, current);
    }
    if (!isOpen) return;
    file.title = title;
    syncTitle();
    if (!file.reading) save();
  },
  copy(f) {
    saveNow();
    const { source, direction, view, lanes, fold } = latest(f);
    const twin = { ...newFile(t("{title} copy", { title: f.title }), source, direction), view, lanes, fold };
    return keep(twin).id;
  },
  remove(f) {
    saveNow();
    const gone = latest(f);
    const versions = files.remove(f.id);
    const wasOpen = f.id === file.id;
    if (wasOpen) {
      // Not one that is only for reading: there is no text to go on with
      const next = files.list().find((other) => !other.reading);
      open(next ?? newFile(t("Untitled"), ""), !next);
    }
    const then = file;
    toast(t("Deleted {title}", { title: f.title }), { label: t("Undo"), run: () => {
      const restored = keep(gone);
      files.putBack(restored.id, versions);
      if (wasOpen && file === then) open(restored);
      gallery.show(restored.id);
    } });
  },
});
const kinds = new Kinds([documents(), gallery]);
byId("open-history").addEventListener("click", () => {
  flush();
  const now = Date.now();
  const id = file.id;
  const versions = files.versions(id).map((v, i) => ({ ...v, id: `version-${i}`, title: versionTime(v.at, now) }));
  const title = t("Earlier versions of {title}", { title: file.title });
  byId("history-title").textContent = title;
  gallery.versions(versions, (version) => {
    kinds.close({ focus: true });
    if (file.id !== id) return;
    const text = editor.view.state.toText(version.source).toString();
    if (matches({ ...version, source: text }, { ...file, source: source() })) return toast(t("This version is already open"));
    files.checkpoint(file);
    undecided = false;
    board.select({ shapes: new Set(), line: null });
    apply(text, { version, quiet: true, fit: "always", animate: false });
    toast(t("Restored an earlier version"), undoEdit);
    say(t("Restored {version}", { version: version.title }));
  });
  say(versions.length ? t("{title}. Press a card to restore it.", { title }) : t("Earlier versions will appear here as you edit."));
});
byId("back-to-files").addEventListener("click", () => {
  gallery.show(file.id);
  say(t("Flowcharts"));
});
pickFiles(async (picked) => {
  let next: FlowFile | undefined;
  for (const item of picked) {
    const flow = /\.flow$/i.test(item.name);
    const plain = item.type === "text/plain" || (!item.type && /\.txt$/i.test(item.name));
    const hint = t("Choose a .flow file or a flowchart in plain text.");
    if ((!flow && !plain) || /\.erd$/i.test(item.name) || item.type.startsWith("image/")) {
      toast(hint);
      continue;
    }
    let text;
    try {
      text = await readFile(item);
    } catch (e) {
      toast((e as Error).message);
      continue;
    }
    // A .flow with errors belongs in the editor too.
    if (text.includes("\0") || (!flow && !compileFlow(text).model)) {
      toast(hint);
      continue;
    }
    if (next) keep(next);
    else {
      kinds.close();
      viewport.focus({ preventScroll: true });
      if (!files.list().some((f) => f.id === file.id)) save();
      saveNow();
    }
    next = newFile(item.name.replace(/\.(flow|txt)$/i, "").trim() || t("Untitled"), text);
  }
  if (next) {
    open(next, true);
    save();
  }
}, viewport);
byId("new-file").addEventListener("click", () => {
  kinds.close();
  open(newFile(t("Untitled"), ""), true);
});
byId("new-example").addEventListener("click", () => {
  kinds.close();
  open(newFile(t("Checkout"), checkout), true);
});
byId("new-plan").addEventListener("click", () => {
  kinds.close();
  open(newFile(t("Refund"), refund), true);
});
byId("empty-example").addEventListener("click", () => {
  undecided = true;
  editor.setText(checkout);
});

byId("edit-copy").addEventListener("click", () => {
  open({ ...file, ...newFile(t("{title} copy", { title: file.title }), file.source, file.direction), reading: undefined });
  save();
});

const setExport = menu(byId("download"), byId("download-menu"));
/** What is on the board, as a drawing of its own */
async function drawingFor(look: SvgLook): Promise<string | null> {
  if (typing) readTyped();
  const model = flow;
  if (!model) {
    toast(t("Fix the errors before exporting the diagram"));
    return null;
  }
  if (!isLaid()) {
    await drawingReady;
    if (typing || flow !== model || !isLaid()) return null;
  }
  if (!board.scene.shapes.length && !board.scene.areas.length) {
    toast(t("There is nothing to export yet"));
    return null;
  }
  return sceneSvg(board.scene, { look, standalone: true }).svg;
}
async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast(t("This browser did not allow copying"));
  }
}
byId("download-menu").addEventListener("click", async (e) => {
  const what = (e.target as Element).closest<HTMLElement>("[data-export]")?.dataset.export;
  if (!what) return;
  countUse(what === "reading" ? "share" : "export");
  setExport(false);
  const name = fileName(file.title);
  if (what === "source") return saveFile(source(), `${name}.flow`);
  if (what === "reading") return copyReadingLink();
  const look: SvgLook = what === "light" || what === "dark" ? what : what === "png" || what === "image" ? (isDark() ? "dark" : "light") : "graphite";
  const drawn = drawingFor(look);
  if (what === "image") return copyPng(drawn, toast);
  const svg = await drawn;
  if (!svg) return;
  if (what === "copy") void copy(svg, t("SVG copied"));
  else if (what === "png") svgToPng(svg).then((png) => saveFile(png, `${name}.png`, "image/png"), () => toast(t("Could not create the PNG. Try SVG instead.")));
  else saveFile(svg, `${name}${what === "plain" ? "" : `-${what}`}.svg`, "image/svg+xml");
});
byId("copy-source").addEventListener("click", () => void copy(source(), t("Source copied")));

// ---- links ----

const LINK = "#flow:";
/** The folded services that the text has */
const foldIn = (fold: string[] | undefined, { services }: CompileFlowResult["doc"]): string[] | undefined => foldOf(fold?.filter((name) => services.some((s) => s.name.text === name)));
/** A link to the open file. It carries everything but which file of this browser it is,
 *  and the folded services that the text no longer has */
async function linkTo(reading: FlowFile["reading"]): Promise<string> {
  const { id: _id, at: _at, ...carried } = file;
  return `${location.origin}${location.pathname}${LINK}${await pack({ v: 1, ...carried, source: source(), reading, fold: foldIn(file.fold, compiled.doc) })}`;
}
byId("share").addEventListener("click", async () => {
  countUse("share");
  await copy(await linkTo(file.reading), t("Link copied"));
});
async function copyReadingLink(): Promise<void> {
  if (typing) readTyped();
  // There is no text to see them in, and no drawing
  if (!compiled.model) return toast(t("Fix the errors before sharing it for reading"));
  await copy(await linkTo(true), t("Reading link copied"));
}
/** Open the flowchart a link carries. It becomes a file of this browser; the same link again opens that.
 *  A card on the page for ERDs is a link too: to a file of this browser, or to a new one */
async function openLink(): Promise<boolean> {
  const [wanted, start] = [asked("open"), asked("start")];
  const kept = files.list().find((f) => f.id === wanted);
  if (kept) open(kept);
  else if (start) byId(start).click();
  if (kept || start) return true;
  const { hash } = location;
  if (!hash.startsWith(LINK)) return false;
  try {
    const linked = readLink(await unpack(hash.slice(LINK.length)));
    if (!linked) throw new Error("no source");
    const shared = exampleHere(linked);
    // An unfinished edit may have changed the very file this link used to open.
    flush();
    const { doc } = compileFlow(shared.source);
    shared.fold = foldIn(shared.fold, doc);
    const same = files.list().filter((f) => matches(f, shared) && sameFold({ fold: foldIn(f.fold, doc) }, shared) && f.reading === shared.reading);
    const had = same.find((f) => f.title === shared.title) ?? same[0];
    open(had ?? { ...shared, ...newFile(shared.title, shared.source, shared.direction) });
    if (!had) save();
    if (shared.reading) {
      // Before another view is chosen: the same link finds it by the view it came with
      saveNow();
      // Its text does not change, so the address goes on being the way to it: a page that embeds two has two
      history.replaceState(null, "", hash);
    }
    return true;
  } catch {
    toast(t("This link is incomplete"));
    return false;
  }
}
window.addEventListener("hashchange", () => void openLink());

// The same file in another tab: the one that is not in use follows
function followFile(): void {
  // The view that is chosen while reading is not kept, and nothing else changes
  if (saveTimer || writer.open || document.activeElement?.closest(".meaning") || board.busy || files.unsaved(file) || file.reading) return;
  const other = files.changed(file);
  if (other) open(other);
}
window.addEventListener("storage", (e) => {
  if (e.key === FlowFiles.key(file)) followFile();
  else files.followHistory(e.key, e.newValue);
});
window.addEventListener("focus", followFile);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) followFile();
  // Firefox can skip `pagehide` while a tab closes
  else flush();
});

// ---- start ----

themeButton(byId("theme"));
languageButton(async () => {
  flush();
  // What this browser could not keep goes along in the address
  if (files.unsaved(file)) history.replaceState(null, "", await linkTo(file.reading));
});
void showStars();
setTool(null, false);
syncTitle();
syncReading();
showSaveStatus(undecided);
void openLink().then((linked) => {
  if (linked) return;
  read(file.source);
  draw({ fit: "typed" });
});
