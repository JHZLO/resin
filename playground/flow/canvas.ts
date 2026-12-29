// The board a flow is drawn on and edited with the hand. It shows a scene (src/flow/scene.ts), keeps
// one element for every shape and connector so they can move instead of being drawn again, and turns
// what the hand does into requests to the page. It never changes the flow itself: the page edits the
// text and shows the scene that comes out of it, also while a shape is being dragged.
//
// What is on the screen is the scene plus what is left of the last change. A shape under the hand is
// where the hand is, off the grid; its connectors follow it. Let go, and it settles on the grid.

import type { FlowPoint, FlowRect, NodeKind } from "../../src/flow/index.ts";
import { AREA, type Direction, snap, snapEdge } from "../../src/flow/geometry.ts";
import { AS_IS, type FlowScene, type LabelBox, type SceneArea, type SceneLine, type SceneShape, halfOf, headingRoom, labelBox, lineHasBadge, ownName, routeTo } from "../../src/flow/scene.ts";
import { CHANGE_KINDS, DASH, type FlowInk, areaMarkup, arrival, badgeMarkup, bandMarkup, bandPath, headPath, isBanded, labelMarkup, legendMarkup, linePath, outline, painted, shapeMarkup, strokes, TITLE_SIZE, titleMarkup } from "../../src/flow/svg.ts";
import { sansFont } from "../../src/svg.ts";
import { PanZoom, placeGrid } from "../../viewer/view.ts";
import { DRAW, LAYOUT_MS, LEAN, type Motion, POP, REROUTE_MS, SETTLE, Spring, chase, spring, still, tween } from "./motion.ts";
import { along, bend, locate, match, pad, part, regular, turns } from "./polyline.ts";

/** Keep the offset of words beside a short arrow when its ends move. */
function labelOn(line: SceneLine, points: readonly FlowPoint[]): FlowPoint {
  const place = locate(line.points, line.at);
  const before = along(line.points, place);
  const now = along(points, place);
  return { x: now.x + line.at.x - before.x, y: now.y + line.at.y - before.y };
}

/** The colors, as the page's custom properties: changing the theme repaints nothing */
const INK: FlowInk = {
  text: ["var(--fl-text)", 1],
  muted: ["var(--fl-muted)", 1],
  line: ["var(--fl-line)", 1],
  panel: ["var(--fl-panel)", 1],
  rim: ["var(--fl-rim)", 1],
  solid: ["var(--fl-text)", 1],
  onSolid: ["var(--fl-stage)", 1],
  wash: ["var(--fl-wash)", 1],
  edge: ["var(--fl-rim)", 1],
  board: ["var(--fl-stage)", 1],
  hues: { added: ["var(--fl-added)", 1], removed: ["var(--fl-removed)", 1], changed: ["var(--fl-changed)", 1], pass: ["var(--fl-pass)", 1], fail: ["var(--fl-fail)", 1] },
  colors: { red: "var(--shape-red)", orange: "var(--shape-orange)", yellow: "var(--shape-yellow)", green: "var(--shape-green)", teal: "var(--shape-teal)", blue: "var(--shape-blue)", purple: "var(--shape-purple)", pink: "var(--shape-pink)" },
  onChange: ["var(--fl-stage)", 1],
};

/** 0 right, 1 down, 2 left, 3 up */
export type Side = 0 | 1 | 2 | 3;
const SIDES: readonly Side[] = [0, 1, 2, 3];
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

export interface Selection {
  shapes: ReadonlySet<string>;
  /** The key of a connector, when one is selected */
  line: string | null;
  /** The service whose area is selected, if any */
  service?: string | null;
}
const NOTHING: Selection = { shapes: new Set(), line: null };

/** What the hand can have to put on the board */
export type Tool = NodeKind | "service";

/** Something on the board that says something */
export type Part = { shape: string } | { line: string } | { service: string };

/** What the hand asks for. Positions are the middles of shapes, on the grid. Names and positions are those
 *  of the board: in `both` a part has its half behind its name, and where nothing has a name yet the half
 *  comes along */
export interface BoardEvents {
  select(selection: Selection, animate: boolean): void;
  /** Shapes are being moved, or an area gets another size or place. The first call of a gesture says so;
   *  the page then shows the new scene */
  move(positions: Map<string, FlowPoint>, areas: Map<string, FlowRect>, first: boolean): void;
  /** The shapes were taken so far away from the rest of their service that they are no part of it */
  leave(names: string[]): void;
  /** The gesture is over; `into` is the service the shapes were dropped on, when it is not theirs */
  moved(names: string[], into: string | null, line: string | null): void;
  /** An area has another size; `names` are the shapes outside every service that it now covers */
  resized(service: string, names: string[]): void;
  /** The gesture was given up: everything goes back to where it was */
  unmove(): void;
  connect(from: string, to: string): void;
  /** A connector was drawn to an empty place: a new shape goes there */
  extend(from: string, at: FlowPoint): void;
  /** A dot was pressed: a new shape follows on that side */
  next(from: string, side: Side): void;
  reconnect(key: string, end: "from" | "to", name: string): void;
  /** A connector was led to a shape in the other half: nothing is connected */
  across(): void;
  place(kind: NodeKind, at: FlowPoint, service: string | null, half: string, line: string | null, animate: boolean): void;
  /** The tool for a service has made an area; `names` are the shapes outside every service that it covers */
  enclose(area: FlowRect, names: string[], half: string): void;
  rename(target: Part): void;
  /** The card of a folded service was pressed */
  open(card: string): void;
  /** The hand wanted to draw while the board is locked */
  refused(): void;
  /** Something moved on the screen: whatever floats over the board follows */
  frame(animate: boolean): void;
}

export interface ShowOptions {
  /** Shapes and lines glide to their new places. Off for a step made with the keyboard */
  animate?: boolean;
  /** A shape that changed its name keeps its element */
  renamed?: { from: string; to: string };
  /** Services were folded or opened: everything that comes fades in while the rest makes room */
  folding?: boolean;
}

interface ShapeView {
  shape: SceneShape;
  g: SVGGElement;
  body: SVGGElement;
  /** What is left of the last change of place and size, with `motion`; under the hand, how far off the grid it is */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  held: boolean;
  motion: Motion | null;
  pop: Motion | null;
  drawn: string;
}

interface LineView {
  line: SceneLine;
  g: SVGGElement;
  stroke: SVGPathElement;
  head: SVGPathElement;
  hit: SVGPathElement;
  label: SVGTextElement;
  badge: SVGGElement;
  /** What is left of the last change of route, corner by corner, and of the label's place */
  rest: FlowPoint[];
  labelRest: FlowPoint;
  motion: Motion | null;
  draw: Motion | null;
  pop: Motion | null;
  /** The corners on the screen, and the label's place */
  points: FlowPoint[];
  at: FlowPoint;
  drawn: string;
}

interface AreaView {
  area: SceneArea;
  g: SVGGElement;
  /** The shapes in it. It is drawn around them wherever they are on the screen */
  shapes: string[];
  /** Under the hand: where the hand has the rectangle it was given, off the grid */
  hand: Edges | null;
  /** What is left, edge by edge, of the last time a shape came or went, or its size changed */
  rest: Edges;
  motion: Motion | null;
  drawn: string;
}

/** A route with a share of what is left of the last one */
const between = (route: readonly FlowPoint[], rest: readonly FlowPoint[], left: number): FlowPoint[] => pad(regular(route), rest.length).map((p, i) => ({ x: p.x + (rest[i]?.x ?? 0) * left, y: p.y + (rest[i]?.y ?? 0) * left }));

/** Left, top, right, bottom */
type Edges = [number, number, number, number];
/** What a view shows: the place of the board in its corner, and how much of the board a pixel is. Between
 *  two of these every shape goes straight from where it was to where it will be */
const frameOf = ({ x, y, scale }: PanZoom): number[] => [-x / scale, -y / scale, 1 / scale];
const edgesOf = ({ x, y, w, h }: FlowRect): Edges => [x, y, x + w, y + h];
const isIn = ([l, t, r, b]: Edges, { x, y }: FlowPoint): boolean => x > l && x < r && y > t && y < b;
const around = (boxes: readonly Edges[]): Edges => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];

type Gesture =
  | { kind: "move"; names: string[]; start: Map<string, FlowPoint>; grabbed: string | null; /** What goes from one place on the grid to the next */ origin: FlowPoint; /** Its area is what was grabbed */ service: string | null; given: FlowRect | null; /** Where the area was that the shapes are in */ home: Edges | null; from: FlowPoint; last: FlowPoint; begun: boolean; into: string | null }
  | { kind: "size"; service: string; /** The edges that move, by their place in `Edges` */ sides: number[]; start: Edges; from: FlowPoint; last: Edges; begun: boolean; joins: string[] }
  | { kind: "wire"; from: string; to: string | null; at: FlowPoint; ghost: boolean; /** Let go, a new shape comes here */ open: boolean; /** Over a shape of the other half */ across: boolean; key?: string; end?: "from" | "to"; other?: string }
  | { kind: "marquee"; from: FlowPoint; kept: Selection }
  | { kind: "place"; from: FlowPoint };

const SVG = "http://www.w3.org/2000/svg";
const make = <K extends keyof SVGElementTagNameMap>(tag: K, cls: string, parent: Element): SVGElementTagNameMap[K] => {
  const el = document.createElementNS(SVG, tag);
  if (cls) el.setAttribute("class", cls);
  parent.append(el);
  return el;
};
const set = (el: Element, attrs: Record<string, string | number>): void => {
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
};
const COARSE = matchMedia("(pointer: coarse)").matches;
const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The size of the shape a tool or an open wire is about to make */
export const GHOST: Record<NodeKind, { w: number; h: number }> = {
  start: { w: 96, h: 40 },
  step: { w: 120, h: 48 },
  choice: { w: 120, h: 72 },
  store: { w: 96, h: 64 },
  end: { w: 96, h: 40 },
};
/** The size of the area that one press with the tool for a service makes */
export const PLOT = { w: 288, h: 168 };
/** How far outside a shape its dots are, and how close the pointer wakes them, in screen pixels */
const DOT_OUT = 18;
const DOT_NEAR = 40;
/** How far around a dot, and around the end of a connector, the hand takes hold of it, in screen pixels */
const DOT = COARSE ? 18 : 15;
const END = COARSE ? 18 : 12;
/** An arrow that arrives this close to the place of a dot takes that place, in screen pixels */
const DOT_CLEAR = 24;
/** A drag on a connector takes its end along from this close, in screen pixels */
const END_NEAR = 40;
const ROOM = 400;
/** A shape answers the pointer from this close, and until it is this far, so the pointer can go on to
 *  the dots. One that comes from elsewhere finds the connectors there instead */
const TOUCH = 4;
const REACH = 32;
/** Two taps on the ground farther apart than this, in screen pixels, are no double tap */
const TWICE = 24;
/** How far from the rest of its service a shape is still part of it, edge to edge */
const APART = 160;
/** An area without shapes is no smaller than this */
const EMPTY = [120, 72];
/** An area that leaves less of the board around it than this, in screen pixels, is ground to pan on */
const GROUND = 24;
/** A flowchart that has to be smaller than this to be seen whole opens at its start, at this size */
const SMALL = 0.45;
const READABLE = 0.75;

export class Board {
  readonly view: PanZoom;
  scene: FlowScene = { shapes: [], lines: [], areas: [], titles: [], legend: [], bounds: { x: 0, y: 0, w: 0, h: 0 } };
  selection: Selection = NOTHING;
  /** Editing is off while the text has errors, when the drawing shows an older version of it, while a
   *  service is folded, when it does not show all of it, and in a flowchart that is only for reading:
   *  what is on the board can still be selected, and a drag pans */
  locked = false;
  private direction: Direction = "right";
  /** A text on the board is being written: the hand is on the keys, the dots stay away */
  private writing = false;
  private readonly on: BoardEvents;
  private readonly svg: SVGSVGElement;
  private readonly layers: { titles: SVGGElement; legend: SVGGElement; areas: SVGGElement; diffs: SVGGElement; lines: SVGGElement; shapes: SVGGElement; over: SVGGElement };
  private readonly shapes = new Map<string, ShapeView>();
  private readonly lines = new Map<string, LineView>();
  private readonly areas = new Map<string, AreaView>();
  /** What is left of the last change of place of the titles over the halves of `both` */
  private titles: { rest: FlowPoint[]; motion: Motion | null } = { rest: [], motion: null };
  /** The same for the legend, and where it was put: the hand does not move it along */
  private legend: { at: FlowPoint | null; rest: FlowPoint; motion: Motion | null } = { at: null, rest: { x: 0, y: 0 }, motion: null };
  /** The view on its way to where all of it fits: what it showed before, as `frameOf` has it */
  private gliding: { from: number[]; motion: Motion } | null = null;
  private readonly dots: { g: SVGGElement; hit: SVGCircleElement; x: Spring; y: Spring; near: Spring }[];
  private readonly dotLayer: SVGGElement;
  /** Safari finds nothing under the pointer outside of what the drawing took up when it was laid out:
   *  this holds the place of the dots around the outermost shapes, at any zoom */
  private readonly room: SVGRectElement;
  private readonly wire: { g: SVGGElement; stroke: SVGPathElement; head: SVGPathElement; ghost: SVGPathElement; points: FlowPoint[]; rest: FlowPoint[]; route: FlowPoint[]; motion: Motion | null };
  /** The handles on the two ends of the selected connector, and on the arrowhead the pointer is at */
  private readonly ends: Record<"near" | "from" | "to", { g: SVGGElement; hit: SVGCircleElement }>;
  /** The edges and corners of the selected area, by the edges each one moves */
  private readonly sizer: { g: SVGGElement; edges: SVGPathElement[]; corners: SVGGElement[] };
  private readonly guides: SVGPathElement;
  private readonly band: SVGRectElement;
  private readonly ghost: SVGPathElement;
  /** The tool in hand */
  private tool: Tool | null = null;
  private pointer: { x: number; y: number; inside: boolean } = { x: 0, y: 0, inside: false };
  /** What the pointer is on */
  private under: Element | null = null;
  private press: { x: number; y: number; at: FlowPoint; time: number; shift: boolean; touch: boolean } = { x: 0, y: 0, at: { x: 0, y: 0 }, time: 0, shift: false, touch: false };
  private gesture: Gesture | null = null;
  private hovered: string | null = null;
  /** The tap before this one, to tell a double tap */
  private tapped: { key: string; time: number; x: number; y: number } | null = null;
  /** Where the next new shape and connector come from, when the hand has just drawn them, and in which half */
  private seed: { at: FlowPoint | null; points: FlowPoint[] | null; half: string } | null = null;
  private seedTimer = 0;
  /** Shown before: the first drawing appears at once */
  private shown = false;
  private frame = 0;
  private time = 0;

  constructor(viewport: HTMLElement, content: HTMLElement, on: BoardEvents) {
    this.on = on;
    this.svg = document.createElementNS(SVG, "svg");
    set(this.svg, { class: "fl", width: 1, height: 1, overflow: "visible", "font-family": sansFont() });
    content.append(this.svg);
    this.room = make("rect", "fl-room", this.svg);
    this.layers = { titles: make("g", "fl-titles", this.svg), legend: make("g", "fl-legend", this.svg), areas: make("g", "fl-areas", this.svg), diffs: make("g", "fl-diffs", this.svg), lines: make("g", "fl-lines", this.svg), shapes: make("g", "fl-shapes", this.svg), over: make("g", "fl-over", this.svg) };
    this.layers.diffs.innerHTML = CHANGE_KINDS.map((kind) => bandMarkup(kind, "", INK)).join("");
    const over = this.layers.over;
    this.guides = make("path", "fl-guides", over);
    this.band = make("rect", "fl-band", over);
    const wire = make("g", "fl-wire", over);
    this.wire = { g: wire, ghost: make("path", "fl-ghost", wire), stroke: make("path", "fl-wire-line", wire), head: make("path", "fl-wire-head", wire), points: [], rest: [], route: [], motion: null };
    this.dotLayer = make("g", "fl-dots", over);
    this.dots = SIDES.map((side) => {
      const g = make("g", "fl-dot", this.dotLayer);
      g.dataset.side = String(side);
      const hit = make("circle", "fl-dot-hit", g);
      make("circle", "fl-dot-ring", g).setAttribute("r", "9");
      make("path", "fl-dot-plus", g).setAttribute("d", "M-3.5 0H3.5M0 -3.5V3.5");
      return { g, hit, x: new Spring(0, ...LEAN), y: new Spring(0, ...LEAN), near: new Spring(0, ...LEAN) };
    });
    // Over the dots: a shape close to the edge has them there
    const sizer = make("g", "fl-sizer", over);
    const handle = <K extends "path" | "g">(tag: K, sides: string): SVGElementTagNameMap[K] => {
      const el = make(tag, "fl-size", sizer);
      el.dataset.sides = sides;
      return el;
    };
    this.sizer = { g: sizer, edges: ["0", "1", "2", "3"].map((side) => handle("path", side)), corners: ["01", "21", "23", "03"].map((sides) => handle("g", sides)) };
    for (const g of this.sizer.corners) {
      make("circle", "fl-dot-hit", g).setAttribute("r", COARSE ? "18" : "11");
      set(make("rect", "fl-corner", g), { x: -4.5, y: -4.5, width: 9, height: 9, rx: 2.5 });
    }
    // Over the dots and the shapes: an end lies on the edge of a shape
    const end = (cls: string) => {
      const g = make("g", cls, over);
      const hit = make("circle", "fl-dot-hit", g);
      make("circle", "fl-end-ring", g).setAttribute("r", "5");
      return { g, hit };
    };
    this.ends = { near: end("fl-end is-hint"), from: end("fl-end"), to: end("fl-end") };
    this.ghost = make("path", "fl-ghost", over);

    // Before the pan and zoom hear of it: where the press was, and with which keys
    viewport.addEventListener("pointerdown", (e) => {
      // A second finger ends what the first one does, where that one is
      if (this.gesture) return;
      const p = this.local(e);
      this.press = { ...p, at: this.toBoard(p), time: performance.now(), shift: e.shiftKey, touch: e.pointerType === "touch" };
      this.pointer = { ...p, inside: true };
      if (e.pointerType === "touch") this.wake();
    }, true);
    viewport.addEventListener("pointermove", (e) => {
      const over = e.target instanceof Element && this.svg.parentElement!.contains(e.target);
      this.pointer = { ...this.local(e), inside: over || e.target === viewport || this.gesture !== null };
      this.under = over ? (e.target as Element) : null;
      this.press.shift = e.shiftKey;
      this.wake();
    }, true);
    viewport.addEventListener("pointerleave", () => {
      this.pointer.inside = false;
      this.under = null;
      this.wake();
    });
    // A double press names a shape here; it does not fit the view
    viewport.addEventListener("dblclick", (e) => {
      if (e.target instanceof Element && !e.target.closest("button, a, input, textarea")) e.stopImmediatePropagation();
    }, true);
    this.view = new PanZoom(
      viewport,
      content,
      (animate) => {
        placeGrid(this.view, animate);
        this.svg.style.setProperty("--inv", String(1 / this.view.scale));
        this.wake();
        on.frame(animate);
      },
      (target) => this.tap(target),
      { start: (target) => this.grab(target), move: () => this.drag(), end: () => this.drop() },
    );
    placeGrid(this.view, false);
  }

  // ---- what is shown ----

  /** Show a scene: what stays moves to its new place, what is new arrives, what is gone fades */
  show(scene: FlowScene, direction: Direction, options: ShowOptions = {}): void {
    const now = performance.now();
    const animate = options.animate !== false && this.shown && !still();
    const left = this.titles.motion?.left(now) ?? 0;
    const stood = this.scene.titles.map(({ x, y }, i) => ({ x: x + this.titles.rest[i].x * left, y: y + this.titles.rest[i].y * left }));
    this.direction = direction;
    this.scene = scene;
    // Where everything is at this moment: from there it goes on
    this.time = now;
    for (const v of this.lines.values()) this.trace(v, now);
    const areas = new Map([...this.areas].map(([name, v]) => [name, this.edges(v, now)]));
    // The card of a service grows out of its area, and the area out of the card
    for (const v of this.shapes.values()) if (v.shape.card) areas.set(v.shape.card.service + halfOf(v.shape.name), this.boxOf(v, now));
    if (options.renamed) for (const half of ["", AS_IS]) this.rekey(options.renamed.from + half, options.renamed.to + half);

    const names = new Set(scene.shapes.map((s) => s.name));
    for (const [name, v] of this.shapes) if (!names.has(name)) this.leave(this.shapes, name, v.g);
    for (const shape of scene.shapes) this.showShape(shape, shape.card && areas.get(shape.card.service + halfOf(shape.name)), now, animate, options.folding);

    const keys = new Set(scene.lines.map((l) => l.key));
    for (const [key, v] of this.lines) if (!keys.has(key)) this.leave(this.lines, key, v.g);
    for (const line of scene.lines) this.showLine(line, now, animate, options.folding);
    this.stack();

    const services = new Set(scene.areas.map((a) => a.name));
    for (const [name, v] of this.areas) if (!services.has(name)) this.leave(this.areas, name, v.g);
    for (const area of scene.areas) this.showArea(area, areas.get(area.name), now, animate);
    const order = scene.areas.map((a) => this.areas.get(a.name)!.g);
    const drawn = [...this.layers.areas.children].filter((g) => order.includes(g as SVGGElement));
    if (order.some((g, i) => g !== drawn[i])) {
      for (const g of order) {
        // Put in again, it would fade in once more
        g.classList.remove("is-new");
        this.layers.areas.append(g);
      }
    }

    this.layers.titles.innerHTML = scene.titles.map((t) => titleMarkup(t, INK)).join("");
    const rest = scene.titles.map((t, i) => (stood[i] ? { x: stood[i].x - t.x, y: stood[i].y - t.y } : { x: 0, y: 0 }));
    this.titles = { rest, motion: animate && rest.some((p) => p.x || p.y) ? tween(now, LAYOUT_MS) : null };
    this.settleLegend(now, animate);

    // Painted in the order of the document, except for what is under the hand
    for (const s of scene.shapes) if (!this.shapes.get(s.name)!.held) this.layers.shapes.append(this.shapes.get(s.name)!.g);
    for (const s of scene.shapes) if (this.shapes.get(s.name)!.held) this.layers.shapes.append(this.shapes.get(s.name)!.g);

    const { x, y, w, h } = scene.bounds;
    this.view.setSize(w, h, x, y);
    set(this.room, { x: x - ROOM, y: y - ROOM, width: w + 2 * ROOM, height: h + 2 * ROOM });
    this.seed = null;
    this.shown = true;
    const kept = [...this.selection.shapes].filter((n) => names.has(n));
    const line = this.selection.line !== null && keys.has(this.selection.line) ? this.selection.line : null;
    const service = this.selection.service && services.has(this.selection.service) ? this.selection.service : null;
    if (kept.length !== this.selection.shapes.size || line !== this.selection.line || service !== (this.selection.service ?? null)) this.select({ shapes: new Set(kept), line, service });
    this.paint(now);
    this.wake();
  }

  /** Put the legend under the drawing. While the hand is at work it stays where it is, and says what it said */
  private settleLegend(now: number, animate: boolean): void {
    if (this.gesture) return;
    const { at, rest, motion } = this.legend;
    const left = motion?.left(now) ?? 0;
    const next = this.scene.legend[0] ?? null;
    const from = at && next ? { x: at.x + rest.x * left - next.x, y: at.y + rest.y * left - next.y } : { x: 0, y: 0 };
    this.layers.legend.innerHTML = legendMarkup(this.scene.legend, INK);
    this.legend = { at: next, rest: from, motion: animate && (from.x || from.y) ? tween(now, LAYOUT_MS) : null };
  }

  /** The connectors in the order they are painted. Where several run together the selected one is on
   *  top: it is seen whole, and it is the one a drag there takes along */
  private stack(): void {
    const { line } = this.selection;
    const order = painted(this.scene.lines).sort((a, b) => Number(a.key === line) - Number(b.key === line));
    let next: Element | null = null;
    for (const { key } of order.reverse()) {
      const { g } = this.lines.get(key)!;
      // Put in again, it would lose the change of color it is in
      if (g.nextElementSibling !== next) this.layers.lines.insertBefore(g, next);
      next = g;
    }
  }

  private rekey(from: string, to: string): void {
    const v = this.shapes.get(from);
    if (v) {
      this.shapes.delete(from);
      this.shapes.set(to, v);
      if (this.selection.shapes.has(from)) this.selection = { ...this.selection, shapes: new Set([...this.selection.shapes].map((n) => (n === from ? to : n))) };
    }
    // A connector is known by the shapes it joins, so its key changes along
    for (const [key, l] of [...this.lines]) {
      if (l.line.from !== from && l.line.to !== from) continue;
      const pair = (a: string, b: string): string => JSON.stringify([ownName(a), ownName(b)]);
      const next = pair(l.line.from === from ? to : l.line.from, l.line.to === from ? to : l.line.to) + key.slice(pair(l.line.from, l.line.to).length);
      this.lines.delete(key);
      this.lines.set(next, l);
      if (this.selection.line === key) this.selection = { ...this.selection, line: next };
    }
  }

  private leave<T>(views: Map<string, T>, key: string, g: SVGGElement): void {
    views.delete(key);
    g.classList.add("is-leaving");
    setTimeout(() => g.remove(), still() ? 0 : 140);
  }

  /** Fade in, where nothing springs */
  private arrive(g: SVGGElement): void {
    g.classList.add("is-new");
    // Put in again, it would fade in once more
    setTimeout(() => g.classList.remove("is-new"), 200);
  }

  private showShape(shape: SceneShape, area: Edges | undefined, now: number, animate: boolean, folding = false): void {
    let v = this.shapes.get(shape.name);
    if (!v) {
      const g = make("g", "fl-node", this.layers.shapes);
      v = { shape, g, body: make("g", "fl-body", g), dx: 0, dy: 0, dw: 0, dh: 0, held: false, motion: null, pop: null, drawn: "" };
      this.shapes.set(shape.name, v);
      const from = this.seed?.half === halfOf(shape.name) ? this.seed.at : null;
      if (animate && from) {
        // The hand has just drawn it: it is there already, a little off the grid
        [v.dx, v.dy] = [from.x - shape.x, from.y - shape.y];
        v.motion = spring(now, ...SETTLE);
      } else if (animate && area) {
        const [l, t, r, b] = area;
        [v.dx, v.dy, v.dw, v.dh] = [(l + r) / 2 - shape.x, (t + b) / 2 - shape.y, r - l - shape.w, b - t - shape.h];
        v.motion = tween(now, LAYOUT_MS);
      } else if (animate && folding) this.arrive(g);
      else if (animate) v.pop = spring(now, ...POP);
    } else if (!v.held) {
      const left = v.motion?.left(now) ?? 0;
      const rest = { x: v.shape.x + v.dx * left - shape.x, y: v.shape.y + v.dy * left - shape.y, w: v.shape.w + v.dw * left - shape.w, h: v.shape.h + v.dh * left - shape.h };
      const changed = v.shape.x !== shape.x || v.shape.y !== shape.y || v.shape.w !== shape.w || v.shape.h !== shape.h;
      if (changed) {
        [v.dx, v.dy, v.dw, v.dh] = animate ? [rest.x, rest.y, rest.w, rest.h] : [0, 0, 0, 0];
        v.motion = animate ? tween(now, LAYOUT_MS) : null;
      }
    } else [v.dx, v.dy] = [v.shape.x + v.dx - shape.x, v.shape.y + v.dy - shape.y];
    v.shape = shape;
    v.g.dataset.name = shape.name;
    const drawn = JSON.stringify([shape.kind, shape.lines, shape.was, shape.move, shape.change, shape.gone, shape.color, shape.card]);
    if (v.drawn !== drawn) {
      // The badge lands only when the shape gets another one
      v.g.classList.toggle("is-marked", animate && (v.g.dataset.change ?? null) !== shape.change);
      v.drawn = drawn;
      v.body.innerHTML = shapeMarkup(shape, INK);
      v.g.classList.toggle("is-solid", shape.kind === "start");
      v.g.classList.toggle("is-card", shape.card !== undefined);
      if (shape.change) v.g.dataset.change = shape.change;
      else delete v.g.dataset.change;
      if (shape.color) v.g.dataset.color = shape.color;
      else delete v.g.dataset.color;
      delete v.g.dataset.size;
    }
  }

  private showLine(line: SceneLine, now: number, animate: boolean, folding = false): void {
    let v = this.lines.get(line.key);
    if (!v) {
      const g = make("g", "fl-line", this.layers.lines);
      const hit = make("path", "fl-hit", g);
      const stroke = make("path", "fl-stroke", g);
      const head = make("path", "fl-head", g);
      const label = make("text", "fl-label", g);
      set(label, { "text-anchor": "middle", "font-size": 12 });
      v = { line, g, stroke, head, hit, label, badge: make("g", "fl-badge", g), rest: [], labelRest: { x: 0, y: 0 }, motion: null, draw: null, pop: null, points: line.points, at: line.at, drawn: "" };
      this.lines.set(line.key, v);
      const from = this.seed?.half === halfOf(line.key) ? this.seed.points : null;
      if (animate && from && from.length > 1) this.reroute(v, line, from, line.at, tween(now, REROUTE_MS));
      else if (animate && folding) this.arrive(g);
      else if (animate) v.draw = spring(now, ...DRAW);
      if (animate) v.pop = from ? spring(now, ...POP) : null;
    } else if (JSON.stringify(v.line.points) !== JSON.stringify(line.points) || v.line.at.x !== line.at.x || v.line.at.y !== line.at.y) {
      if (animate) this.reroute(v, line, v.points, v.at, this.gesture ? chase(now, REROUTE_MS) : tween(now, LAYOUT_MS));
      else v.motion = null;
    }
    v.line = line;
    v.g.dataset.key = line.key;
    v.label.innerHTML = labelMarkup(line, INK);
    // Drawn again under the pointer it would lose the press
    if (lineHasBadge(line) !== v.badge.hasChildNodes()) v.badge.innerHTML = lineHasBadge(line) ? badgeMarkup("removed", INK) : "";
    if (line.hue) v.g.dataset.hue = line.hue;
    else delete v.g.dataset.hue;
    v.g.classList.toggle("is-gone", line.gone);
    v.g.classList.toggle("is-banded", isBanded(line));
    if (line.async) v.stroke.setAttribute("stroke-dasharray", DASH);
    else v.stroke.removeAttribute("stroke-dasharray");
  }

  /** From the corners on the screen to a new route */
  private reroute(v: LineView, line: SceneLine, from: readonly FlowPoint[], at: FlowPoint, motion: Motion): void {
    const next = this.follow(line);
    const [p, q] = match(from, next);
    v.rest = p.map((c, i) => ({ x: c.x - q[i].x, y: c.y - q[i].y }));
    const spot = labelOn(line, next);
    v.labelRest = { x: at.x - spot.x, y: at.y - spot.y };
    v.motion = motion;
  }

  /** Where a connector and its label are on the screen */
  private trace(v: LineView, now: number): void {
    const base = this.follow(v.line);
    const left = v.motion?.left(now) ?? 0;
    v.points = v.motion ? between(base, v.rest, left) : base;
    const spot = labelOn(v.line, base);
    v.at = { x: spot.x + v.labelRest.x * left, y: spot.y + v.labelRest.y * left };
  }

  /** A route with its ends where the two shapes are on the screen */
  private follow(line: SceneLine): FlowPoint[] {
    const now = this.time;
    const shift = (name: string, p: FlowPoint): FlowPoint => {
      const v = this.shapes.get(name);
      if (!v) return { x: 0, y: 0 };
      const left = v.held ? 1 : (v.motion?.left(now) ?? 0);
      const s = v.shape;
      return { x: (v.dx + (((p.x - s.x) / s.w) * v.dw)) * left, y: (v.dy + (((p.y - s.y) / s.h) * v.dh)) * left };
    };
    return bend(line.points, shift(line.from, line.points[0]), shift(line.to, line.points[line.points.length - 1]));
  }

  /** The edges of a shape on the screen, in the units of the drawing */
  private boxOf(v: ShapeView, now: number): Edges {
    const left = v.held ? 1 : (v.motion?.left(now) ?? 0);
    const { x, y, w, h } = v.shape;
    const [cx, cy, hw, hh] = [x + v.dx * left, y + v.dy * left, (w + v.dw * left) / 2, (h + v.dh * left) / 2];
    return [cx - hw, cy - hh, cx + hw, cy + hh];
  }

  /** The edges of an area: around its shapes, also while they move, and the rectangle it was given */
  private edges(v: AreaView, now: number): Edges {
    const given = v.hand ?? (v.area.given && edgesOf(v.area.given));
    const fit = this.fit(v, now);
    if (fit && !given && v.area.minWidth) fit[2] = Math.max(fit[2], fit[0] + v.area.minWidth);
    const left = v.motion?.left(now) ?? 0;
    return around([given, fit].filter((e) => e !== null)).map((edge, i) => edge + v.rest[i] * left) as Edges;
  }
  /** As small as an area can be around its shapes; null without any */
  private fit(v: AreaView, now: number): Edges | null {
    if (!v.shapes.length) return null;
    const [l, t, r, b] = around(v.shapes.map((n) => this.boxOf(this.shapes.get(n)!, now)));
    return [l - AREA.side, t - AREA.top, r + AREA.side, b + AREA.bottom];
  }
  /** From the edges on the screen to where the area is now */
  private glide(v: AreaView, was: Edges, now: number, motion: Motion | null): void {
    v.motion = null;
    const next = this.edges(v, now);
    v.rest = was.map((edge, i) => edge - next[i]) as Edges;
    v.motion = motion;
  }

  private showArea(area: SceneArea, was: Edges | undefined, now: number, animate: boolean): void {
    let v = this.areas.get(area.name);
    const shapes = this.scene.shapes.filter((s) => s.service === area.name && !s.away).map((s) => s.name);
    if (!v) {
      const g = make("g", animate && !was ? "fl-service is-new" : "fl-service", this.layers.areas);
      g.dataset.service = area.name;
      v = { area, g, shapes, hand: null, rest: [0, 0, 0, 0], motion: null, drawn: "" };
      this.areas.set(area.name, v);
      if (was) this.glide(v, was, now, animate ? tween(now, LAYOUT_MS) : null);
    } else {
      const other = !v.hand && (String(v.shapes) !== String(shapes) || JSON.stringify(v.area.given) !== JSON.stringify(area.given));
      [v.area, v.shapes] = [area, shapes];
      if (was && other) this.glide(v, was, now, animate ? tween(now, LAYOUT_MS) : null);
    }
  }

  // ---- frames ----

  /** Something changed: paint until everything rests */
  private wake(): void {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    this.frame = 0;
    const now = performance.now();
    const ms = Math.min(64, now - this.time);
    this.glideView(now);
    if (this.gesture?.kind === "move") this.moveTo();
    else if (this.gesture?.kind === "size") this.sizeTo();
    const busy = this.paint(now);
    const live = this.paintOver(now, ms);
    if (busy) this.on.frame(false);
    if (busy || live) this.wake();
  }

  /** Put everything where it is now; true while something still moves */
  private paint(now: number): boolean {
    this.time = now;
    let busy = false;
    for (const v of this.shapes.values()) {
      if (v.motion?.over(now)) {
        v.motion = null;
        [v.dx, v.dy, v.dw, v.dh] = [0, 0, 0, 0];
      }
      if (v.pop?.over(now)) v.pop = null;
      if (v.motion || v.pop) busy = true;
      const left = v.held ? 1 : (v.motion?.left(now) ?? 0);
      const scale = v.pop ? 1 - 0.08 * v.pop.left(now) : 1;
      const { x, y, w, h } = v.shape;
      v.g.setAttribute("transform", `translate(${r1(x + v.dx * left)} ${r1(y + v.dy * left)})`);
      v.body.setAttribute("transform", scale === 1 ? "" : `scale(${scale.toFixed(4)})`);
      v.g.style.opacity = v.pop ? String(Math.min(1, 1 - v.pop.left(now) ** 2 + 0.2)) : "";
      const size = `${r1(w + v.dw * left)} ${r1(h + v.dh * left)}`;
      if (v.g.dataset.size !== size) {
        v.g.dataset.size = size;
        const [sw, sh] = size.split(" ").map(Number);
        // The outline only: what the shape says does not change with its size. On a card it stands in the corner
        const next = document.createElementNS(SVG, "g");
        next.innerHTML = shapeMarkup({ ...v.shape, w: sw, h: sh, lines: [], was: [] }, INK);
        const [mine, theirs] = [v.body, next].map((g) => [...g.querySelectorAll("path, .fl-badge, .fl-card ~ .fl-text > text")]);
        mine.forEach((el, i) => {
          for (const name of ["d", "transform", "x", "y"]) if (el.hasAttribute(name)) el.setAttribute(name, theirs[i].getAttribute(name)!);
        });
      }
    }
    const { titles } = this;
    if (titles.motion?.over(now)) titles.motion = null;
    if (titles.motion) busy = true;
    [...this.layers.titles.children].forEach((el, i) => {
      const left = titles.motion?.left(now) ?? 0;
      el.setAttribute("transform", `translate(${r1(titles.rest[i].x * left)} ${r1(titles.rest[i].y * left)})`);
    });
    const { legend } = this;
    if (legend.motion?.over(now)) legend.motion = null;
    if (legend.motion) busy = true;
    const off = legend.motion?.left(now) ?? 0;
    this.layers.legend.setAttribute("transform", `translate(${r1(legend.rest.x * off)} ${r1(legend.rest.y * off)})`);
    const labels: LabelBox[] = [];
    for (const v of this.lines.values()) {
      if (v.motion?.over(now)) v.motion = null;
      this.trace(v, now);
      if (v.line.label || v.line.was) labels.push(labelBox(v.line, v.at));
    }
    for (const v of this.lines.values()) busy = this.paintLine(v, now, labels) || busy;
    this.paintDiffs(now);
    const areas = this.scene.areas.map((area) => {
      const v = this.areas.get(area.name)!;
      if (v.motion?.over(now)) v.motion = null;
      if (v.motion) busy = true;
      const [l, t, r, b] = this.edges(v, now);
      return { ...area, x: r1(l), y: r1(t), w: r1(r - l), h: r1(b - t) };
    });
    for (const a of areas) {
      const v = this.areas.get(a.name)!;
      const room = headingRoom(a, areas);
      const drawn = JSON.stringify([a.name, a.description, room]);
      if (v.drawn !== drawn) {
        v.drawn = drawn;
        v.g.innerHTML = areaMarkup(a, INK, room);
      }
      v.g.setAttribute("transform", `translate(${a.x} ${a.y})`);
      set(v.g.firstElementChild!, { width: a.w, height: a.h });
    }
    return busy;
  }

  /** The bands behind what differs go along with it. A connector whose end is in the hand leaves its band */
  private paintDiffs(now: number): void {
    const lines = [...this.lines.values()].filter((v) => isBanded(v.line) && !v.g.classList.contains("is-lifted")).map((v) => ({ ...v.line, points: v.draw ? part(v.points, Math.min(1, 1 - v.draw.left(now))) : v.points }));
    const shapes = [...this.shapes.values()].filter((v) => isBanded(v.shape)).map((v) => {
      const [l, t, r, b] = this.boxOf(v, now);
      return { ...v.shape, x: (l + r) / 2, y: (t + b) / 2, w: r - l, h: b - t };
    });
    CHANGE_KINDS.forEach((kind, i) => {
      const band = this.layers.diffs.children[i];
      const d = bandPath(kind, { lines, shapes });
      if (band.getAttribute("d") !== d) band.setAttribute("d", d);
    });
  }

  private paintLine(v: LineView, now: number, labels: readonly LabelBox[]): boolean {
    if (v.draw?.over(now)) v.draw = null;
    if (v.pop?.over(now)) v.pop = null;
    const { line } = v;

    // Drawing itself: first the line, then the arrowhead lands
    const share = v.draw ? Math.min(1, 1 - v.draw.left(now)) : 1;
    if (v.draw && share > 0.97 && !v.pop && !v.head.dataset.on) v.pop = spring(now, ...POP);
    const visible = share > 0.97;
    if (visible) v.head.dataset.on = "1";
    const d = share < 0.97 ? linePath(part(v.points, share)) : strokes(v.points, labels).map(linePath).join("");
    const end = v.points[v.points.length - 1];
    // The arrowhead stands square on the shape, whatever its line is doing on the way
    const [dx, dy] = arrival(line.points);
    const size = v.pop ? 1 - 0.5 * v.pop.left(now) : 1;
    const drawn = `${d}|${size}|${end.x},${end.y}|${v.at.x},${v.at.y}|${visible}`;
    if (v.drawn !== drawn) {
      v.drawn = drawn;
      v.stroke.setAttribute("d", d);
      v.hit.setAttribute("d", linePath(v.points));
      v.head.setAttribute("d", headPath({ x: end.x, y: end.y }, dx, dy));
      v.head.setAttribute("transform", size === 1 ? "" : `translate(${r1(end.x * (1 - size))} ${r1(end.y * (1 - size))}) scale(${size.toFixed(3)})`);
      v.head.style.opacity = visible ? "" : "0";
      v.label.setAttribute("transform", `translate(${r1(v.at.x)} ${r1(v.at.y + 4)})`);
      v.label.style.opacity = visible ? "" : "0";
      v.badge.setAttribute("transform", `translate(${r1(v.at.x)} ${r1(v.at.y)})`);
    }
    return v.motion !== null || v.draw !== null || v.pop !== null;
  }

  /** The dots, the wire, the guides and the ghost; true while they still move */
  private paintOver(now: number, ms: number): boolean {
    const inv = 1 / this.view.scale;
    let busy = false;

    this.hovered = this.gesture || this.tool || this.locked || this.writing || !this.pointer.inside ? null : this.shapeNear(this.at(), TOUCH * inv, this.hovered, REACH * inv);
    const selected = this.selection.shapes.size === 1 ? [...this.selection.shapes][0] : null;
    const owner = this.gesture || this.tool || this.locked || this.writing ? null : (this.hovered ?? selected);
    const own = owner === null ? undefined : this.shapes.get(owner);
    // Nothing follows a shape that is gone. In a selected area the edges are where the dots would be
    const v = own?.shape.gone || (this.selection.service && own?.shape.service === this.selection.service) ? undefined : own;
    // They fade away where they are, unless their shape is leaving that place
    this.dotLayer.classList.toggle("is-cut", !v && Boolean(this.shapes.get(this.dotLayer.dataset.name ?? "")?.motion));
    this.dotLayer.classList.toggle("is-on", v !== undefined);
    if (v) {
      this.dotLayer.dataset.name = owner!;
      const [l, t, r, b] = this.boxOf(v, now);
      const [x, y] = [(l + r) / 2, (t + b) / 2];
      const p = this.at();
      // On the shape itself the hand is there for the shape
      const inside = Math.abs(p.x - x) < v.shape.w / 2 && Math.abs(p.y - y) < v.shape.h / 2;
      const homes = SIDES.map((side) => ({ x: x + DX[side] * (v.shape.w / 2 + DOT_OUT * inv), y: y + DY[side] * (v.shape.h / 2 + DOT_OUT * inv) }));
      const room = this.roomFor(homes, owner!);
      this.dots.forEach((dot, side) => {
        const home = homes[side];
        dot.g.classList.toggle("is-off", !room[side]);
        dot.hit.setAttribute("r", String(r1(room[side])));
        const [dx, dy] = [(p.x - home.x) / inv, (p.y - home.y) / inv];
        // With less room it grows and leans less, too
        const pull = this.pointer.inside && !inside && !this.press.touch ? (Math.max(0, 1 - Math.hypot(dx, dy) / DOT_NEAR) * room[side]) / DOT : 0;
        // A finger does not come near first: under it they are always there
        dot.near.target = this.press.touch ? 0.6 : pull;
        dot.x.target = still() ? 0 : dx * 0.32 * pull;
        dot.y.target = still() ? 0 : dy * 0.32 * pull;
        for (const s of [dot.near, dot.x, dot.y]) busy = s.step(ms) || busy;
        const near = Math.min(1, Math.max(0, dot.near.value * 1.6));
        dot.g.setAttribute("transform", `translate(${r1(home.x + dot.x.value * inv)} ${r1(home.y + dot.y.value * inv)}) scale(${inv.toFixed(3)})`);
        dot.g.style.setProperty("--near", near.toFixed(3));
      });
    }

    const line = this.selection.line === null || this.locked || this.gesture || this.tool ? undefined : this.lines.get(this.selection.line);
    const near = this.gesture || this.tool || this.locked || this.writing || !this.pointer.inside ? null : this.endAt(this.under, this.at());
    for (const [{ g, hit }, v, end] of [[this.ends.from, line, "from"], [this.ends.to, line, "to"], [this.ends.near, near?.v === line ? undefined : near?.v, "to"]] as const) {
      const on = v !== undefined && !v.line.gone;
      g.classList.toggle("is-on", on);
      if (!on) continue;
      g.dataset.key = v.line.key;
      const { x, y } = v.points[end === "to" ? v.points.length - 1 : 0];
      g.setAttribute("transform", `translate(${r1(x)} ${r1(y)}) scale(${inv.toFixed(3)})`);
      // The middle of a small shape is there for the shape, and half of a short connector for its other end
      const [dx, dy] = arrival(end === "to" ? v.line.points : [...v.line.points].reverse());
      const { w, h } = this.shapes.get(v.line[end])!.shape;
      const [p, q] = [v.points[0], v.points[v.points.length - 1]];
      const into = Math.min(END, (Math.abs(dx) > 0.5 ? w : h) / inv / 4);
      const r = Math.min(END, (into + Math.hypot(q.x - p.x, q.y - p.y) / inv / 2) / 2);
      set(hit, { r: r1(r), cx: r1(dx * (into - r)), cy: r1(dy * (into - r)) });
    }

    const target = this.targetLine();
    for (const v of this.lines.values()) {
      v.g.classList.toggle("is-near", v === near?.v);
      v.g.classList.toggle("is-target", v.line.key === target);
    }

    const g = this.gesture;
    const area = this.locked || this.tool || this.writing || (g && g.kind !== "size") ? undefined : this.areas.get(this.selection.service ?? "");
    this.sizer.g.classList.toggle("is-on", area !== undefined);
    if (area) {
      const [l, t, r, b] = this.edges(area, now).map(r1);
      for (const [i, d] of [`M${l} ${t}V${b}`, `M${l} ${t}H${r}`, `M${r} ${t}V${b}`, `M${l} ${b}H${r}`].entries()) this.sizer.edges[i].setAttribute("d", d);
      for (const [i, [x, y]] of [[l, t], [r, t], [r, b], [l, b]].entries()) this.sizer.corners[i].setAttribute("transform", `translate(${x} ${y}) scale(${inv.toFixed(3)})`);
    }

    this.wire.g.classList.toggle("is-on", g?.kind === "wire" || Boolean(this.seed?.points));
    if (g?.kind === "wire") busy = this.paintWire(g, now) || busy;

    const placing = this.tool !== null && this.pointer.inside && !this.locked && g?.kind !== "wire";
    this.ghost.classList.toggle("is-on", placing);
    // Not after it: the ghost fades out as what it was
    if (placing) this.ghost.classList.toggle("is-area", this.tool === "service");
    if (this.tool === "service") {
      const from = g?.kind === "place" ? g.from : null;
      const area = this.plot(from);
      const [l, t, r, b] = area.map(r1);
      this.ghost.setAttribute("d", `M${l + 12} ${t}H${r - 12}a12 12 0 0 1 12 12V${b - 12}a12 12 0 0 1 -12 12H${l + 12}a12 12 0 0 1 -12 -12V${t + 12}a12 12 0 0 1 12 -12Z`);
      this.ghost.removeAttribute("transform");
      const covers = placing ? this.covered(area.map(snapEdge) as Edges, this.halfAt(from ?? this.at())) : [];
      for (const v of this.shapes.values()) v.g.classList.toggle("is-target", covers.includes(v.shape));
    } else if (placing) {
      const { w, h } = GHOST[this.tool!];
      const p = this.at();
      this.ghost.setAttribute("d", outline(this.tool!, w, h));
      this.ghost.setAttribute("transform", `translate(${r1(p.x)} ${r1(p.y)})`);
    }
    const into = placing ? (this.tool === "service" ? null : this.areaAt(this.at())) : g?.kind === "move" ? g.into : g?.kind === "wire" && g.open ? this.serviceAt(g.at, g.from) : null;
    for (const [name, a] of this.areas) a.g.classList.toggle("is-target", name === into);
    return busy;
  }

  // ---- places ----

  private local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.view.viewport.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private toBoard(p: { x: number; y: number }): FlowPoint {
    return { x: (p.x - this.view.x) / this.view.scale, y: (p.y - this.view.y) / this.view.scale };
  }
  /** Where the pointer is on the board */
  private at(): FlowPoint {
    return this.toBoard(this.pointer);
  }
  /** A place given in page coordinates, or null when it is outside the board */
  boardPoint(clientX: number, clientY: number): FlowPoint | null {
    const r = this.view.viewport.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    return this.toBoard({ x: clientX - r.left, y: clientY - r.top });
  }
  /** The middle of what is visible, on the grid */
  center(): FlowPoint {
    const { inset, viewport } = this.view;
    const p = this.toBoard({ x: (viewport.clientWidth + inset.left - inset.right) / 2, y: (viewport.clientHeight + inset.top - inset.bottom) / 2 });
    return { x: snap(p.x), y: snap(p.y) };
  }

  /** The shape nearest to a point that is there to be connected, no farther than `reach` from it; `keep` counts up to `hold` */
  private shapeNear(p: FlowPoint, reach: number, keep: string | null = null, hold = reach): string | null {
    let best: string | null = null;
    let near = Infinity;
    for (const s of this.scene.shapes) {
      if (s.gone) continue;
      const d = Math.max(Math.abs(p.x - s.x) - s.w / 2, Math.abs(p.y - s.y) - s.h / 2);
      if (d < near && d <= (s.name === keep ? hold : reach)) [best, near] = [s.name, d];
    }
    return best;
  }
  /** How far around each of its dots the hand takes hold of it; 0 for a dot that is not there. An arrow
   *  that arrives in its place comes first, and so does the selected one. Close to the arrowhead at the
   *  next shape a dot is smaller, so that the hand gets hold of both */
  private roomFor(homes: readonly FlowPoint[], owner: string): number[] {
    const { scale } = this.view;
    const room = homes.map((home) => {
      let r = DOT;
      for (const { line, points } of this.lines.values()) {
        if (line.gone) continue;
        const chosen = line.key === this.selection.line;
        const [from, to] = [points[0], points[points.length - 1]].map((p) => Math.hypot(p.x - home.x, p.y - home.y) * scale);
        if ((to < DOT_CLEAR && (chosen || line.to === owner)) || (from < DOT_CLEAR && chosen)) return 0;
        r = Math.min(r, to * 0.4);
      }
      return r < 4 ? 0 : r;
    });
    // One is always left to go on from, beside the arrowhead there
    if (!room.some(Boolean)) room[this.direction === "down" ? 1 : 0] = DOT_OUT * 0.4;
    return room;
  }

  /** The end of a connector that a drag from `p` takes along: the nearer one of the selected connector,
   *  or the arrowhead of another, close to it. A finger pans on a line until that is selected */
  private endAt(target: Element | null, p: FlowPoint): { v: LineView; end: "from" | "to" } | null {
    const handle = target?.closest<SVGGElement>(".fl-end");
    const key = (handle ?? target?.closest<SVGGElement>(".fl-line"))?.dataset.key;
    const v = this.lines.get(key ?? "");
    if (!v || v.line.gone) return null;
    const chosen = key === this.selection.line;
    if (!chosen && (this.press.touch || this.press.shift)) return null;
    const [from, to] = [v.points[0], v.points[v.points.length - 1]].map((q) => Math.hypot(p.x - q.x, p.y - q.y) * this.view.scale);
    // The start of a line that is not selected belongs to the dot of its shape
    if (from < to && !chosen) return null;
    return handle || Math.min(from, to) <= END_NEAR ? { v, end: from < to ? "from" : "to" } : null;
  }
  /** A shape on its own can go into an arrow. Keep the arrows in place while it moves. */
  get looseShape(): string | null {
    if (this.selection.shapes.size !== 1) return null;
    const [name] = this.selection.shapes;
    if (this.shapes.get(name)?.shape.gone || this.scene.lines.some((l) => !l.gone && (l.from === name || l.to === name))) return null;
    return name;
  }

  /** Pointer capture sends moves to the board or the dock. Look through the shape in hand to the same
   *  hit path or label a tap would select. */
  private targetLine(): string | null {
    const g = this.gesture;
    const moving = g?.kind === "move" && g.begun ? this.looseShape : null;
    if (!this.pointer.inside || this.locked || (!moving && (!this.tool || this.tool === "service"))) return null;
    const { left, top } = this.view.viewport.getBoundingClientRect();
    const over = document.elementFromPoint(left + this.pointer.x, top + this.pointer.y);
    const line = this.lines.get(over?.closest<SVGGElement>(".fl-line")?.dataset.key ?? "")?.line;
    if (!line || line.gone || (moving && halfOf(line.key) !== halfOf(moving))) return null;
    return line.key;
  }

  /** The half of `both` a place is in. Of two over each other the lower one begins with its title */
  private halfAt({ x, y }: FlowPoint): string {
    const { halves, titles, bounds } = this.scene;
    if (!halves) return "";
    return (halves.asIs.x === halves.toBe.x ? y < titles[1].y - TITLE_SIZE : x < bounds.x + bounds.w / 2) ? AS_IS : "";
  }
  private areaAt(p: FlowPoint, half = this.halfAt(p), except: string | null = null): string | null {
    return [...this.scene.areas].reverse().find((a) => a.name !== except && halfOf(a.name) === half && isIn(edgesOf(a), p))?.name ?? null;
  }

  /** The shapes outside every service that an area in one half covers */
  private covered(area: Edges, half: string): SceneShape[] {
    return this.scene.shapes.filter((s) => s.service === null && !s.gone && halfOf(s.name) === half && isIn(area, s));
  }
  /** What the tool for a service makes: an area from where the press was to the pointer, or one of the usual size around it */
  private plot(from: FlowPoint | null): Edges {
    const { x, y } = this.at();
    const [l, t, r, b] = from ? [Math.min(from.x, x), Math.min(from.y, y), Math.max(from.x, x), Math.max(from.y, y)] : [x - PLOT.w / 2, y - PLOT.h / 2, x + PLOT.w / 2, y + PLOT.h / 2];
    return [l, t, Math.max(r, l + EMPTY[0]), Math.max(b, t + EMPTY[1])];
  }

  /** The service a new shape at `p` belongs to when it follows another one: the one it is on, or that
   *  of the shape before it as long as it stays close */
  serviceAt(p: FlowPoint, from: string): string | null {
    const own = this.shapes.get(from)!.shape.service;
    const { w, h } = GHOST.step;
    const near = own !== null && !this.givenTo(own) && this.apart([p.x - w / 2, p.y - h / 2, p.x + w / 2, p.y + h / 2], own) <= APART;
    return this.areaAt(p, halfOf(from)) ?? (near ? own : null);
  }
  /** The rectangle the area of a service was given. Inside is then what is on it, and not what is near */
  private givenTo(service: string): FlowRect | null {
    return this.areas.get(service)?.area.given ?? null;
  }
  /** How far something is from the shapes of a service, edge to edge, not counting some of them */
  private apart([l, t, r, b]: Edges, service: string, but: readonly string[] = []): number {
    const rest = [...this.shapes.values()].filter((v) => v.shape.service === service && !but.includes(v.shape.name));
    if (!rest.length) return 0;
    const [x0, y0, x1, y1] = around(rest.map((v) => this.boxOf(v, this.time)));
    return Math.max(x0 - r, l - x1, y0 - b, t - y1);
  }

  private onScreen([l, t, r, b]: Edges): Edges {
    const { x, y, scale } = this.view;
    return [l * scale + x, t * scale + y, r * scale + x, b * scale + y];
  }
  /** Where every shape is on the screen that is not selected, and what stands over the halves of `both` */
  others(): Edges[] {
    const titles = this.scene.titles.map(({ x, y }) => this.onScreen([x, y - TITLE_SIZE, x + 3 * TITLE_SIZE, y]));
    return [...titles, ...[...this.shapes.values()].filter((v) => !this.selection.shapes.has(v.shape.name)).map((v) => this.onScreen(this.boxOf(v, this.time)))];
  }
  /** Where the selection is on the screen, for what floats next to it, and on which sides that may be,
   *  the best one first; null when nothing is selected */
  anchor(): { box: Edges; sides: Side[] } | null {
    const shapes = [...this.selection.shapes].flatMap((n) => this.shapes.get(n) ?? []);
    if (shapes.length) return { box: this.onScreen(around(shapes.map((v) => this.boxOf(v, this.time)))), sides: [3, 1, 0, 2] };
    const area = this.areas.get(this.selection.service ?? "");
    if (area) return { box: this.onScreen(this.edges(area, this.time)), sides: [3, 1, 0, 2] };
    const line = this.selection.line === null ? undefined : this.lines.get(this.selection.line);
    if (!line) return null;
    const { from, to, at } = line.line;
    // Between two shapes in a row there is room over the shapes, not over the connector
    const ends = [from, to].flatMap((n) => this.shapes.get(n)?.shape ?? []).filter((s) => at.horizontal && Math.abs(s.y - at.y) < s.h / 2);
    const { w, h } = labelBox(line.line);
    const top = Math.min(line.at.y - h / 2, ...ends.map((s) => s.y - s.h / 2));
    const bottom = Math.max(line.at.y + h / 2, ...ends.map((s) => s.y + s.h / 2));
    // One that runs up or down has the shape it comes from over it: there the sides come first
    const half = at.horizontal ? 0 : w / 2;
    return { box: this.onScreen([line.at.x - half, top, line.at.x + half, bottom]), sides: at.horizontal ? [3, 1] : [0, 2, 3, 1] };
  }

  hasShapeInView(): boolean {
    const { viewport, inset } = this.view;
    const right = viewport.clientWidth - inset.right;
    const bottom = viewport.clientHeight - inset.bottom;
    return this.scene.shapes.some(({ x, y, w, h }) => {
      const [l, t, r, b] = this.onScreen([x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
      return r > inset.left && b > inset.top && l < right && t < bottom;
    });
  }

  /** Show all of the flowchart, or its start when all of it would be too small to read, unless `whole` */
  overview(animate: boolean, whole = false): void {
    const { view, direction } = this;
    const { x, y, w, h } = this.scene.bounds;
    // Two versions next to each other are only of use when both are in view
    if (whole || this.scene.titles.length || view.scaleFor(w, h) >= SMALL) return this.fitView(animate);
    const { shapes, lanes } = this.scene;
    const starts = shapes.filter((shape) => shape.kind === "start");
    // In lanes one start can come long after another
    if (lanes) starts.sort((a, b) => (direction === "down" ? a.y - b.y : a.x - b.x));
    const s = starts[0] ?? shapes[0];
    if (!s) return this.fitView(animate);
    const { inset, viewport } = view;
    // In lanes the names come before the start, unless it is far from them in a layout by hand
    const begin = (lo: number, at: number, size: number, room: number) => (lanes && at + size / 2 - lo <= room ? lo : at - size / 2);
    // Along the way it is read the start comes first, across it in the middle; no empty ground on either side
    const middle = (lo: number, size: number, at: number, own: number, room: number, ahead: boolean) =>
      size <= room ? lo + size / 2 : Math.min(Math.max(ahead ? begin(lo, at, own, room) + room / 2 : at, lo + room / 2), lo + size - room / 2);
    const cx = middle(x, w, s.x, s.w, (viewport.clientWidth - inset.left - inset.right) / READABLE, direction === "right");
    const cy = middle(y, h, s.y, s.h, (viewport.clientHeight - inset.top - inset.bottom) / READABLE, direction === "down");
    view.scale = READABLE;
    view.centerOn(cx - (inset.left - inset.right) / 2 / READABLE, cy - (inset.top - inset.bottom) / 2 / READABLE, 0, animate);
  }

  /** Two versions next to each other stay in view as they grow, and so does all of it with `whole`, until
   *  someone moves the view */
  keepBoth(animate: boolean, whole = false): void {
    const { view, scene } = this;
    if (!(scene.halves || whole) || !view.fitted) return;
    const { inset, viewport } = view;
    const [l, t, r, b] = this.onScreen(edgesOf(scene.bounds));
    if (Math.max(inset.left - l, inset.top - t, r - viewport.clientWidth + inset.right, b - viewport.clientHeight + inset.bottom) > 1) this.fitView(animate);
  }

  /** Fit the view in the time and on the curve in which the drawing goes to its new places: on a curve of
   *  its own it would throw them to one side and back */
  private fitView(animate: boolean): void {
    const now = performance.now();
    this.gliding = animate && !still() ? { from: frameOf(this.view), motion: tween(now, LAYOUT_MS) } : null;
    this.view.fit();
    this.glideView(now);
  }
  private glideView(now: number): void {
    const { view, gliding } = this;
    this.gliding = null;
    // Someone who moves the view has it from there
    if (!gliding || !view.fitted) return;
    view.fit();
    if (gliding.motion.over(now)) return;
    this.gliding = gliding;
    const left = gliding.motion.left(now);
    const [x, y, size] = frameOf(view).map((to, i) => to + (gliding.from[i] - to) * left);
    view.put(-x / size, -y / size, 1 / size);
  }

  /** Bring a shape into view when it is not, moving no farther than needed */
  reveal(name: string, animate = true, fit = false): void {
    const s = this.scene.shapes.find((shape) => shape.name === name);
    if (s) this.bring([s.x - s.w / 2, s.y - s.h / 2, s.x + s.w / 2, s.y + s.h / 2], animate, fit);
  }
  revealLabel({ x, y, w, h }: LabelBox, animate = true, fit = false): void {
    this.bring([x - w / 2, y - h / 2, x + w / 2, y + h / 2], animate, fit);
  }
  revealArea(service: string, animate = false, fit = false): void {
    const a = this.scene.areas.find((area) => area.name === service);
    if (a) this.bring(edgesOf(a), animate, fit);
  }
  /** Only pan if the name is out of sight. It can be past another area in the corner. */
  revealName(at: FlowPoint): void {
    const x = at.x - 16, y = at.y - 23;
    const { viewport } = this.view;
    const { left, top } = viewport.getBoundingClientRect();
    const [l, t, r, b] = this.onScreen([x, y, x + EMPTY[0] - 16, at.y]);
    if ([[l, t], [r, b]].every(([x, y]) => viewport.contains(document.elementFromPoint(left + x, top + y)))) return;
    this.bring([x, y, x + EMPTY[0], y + EMPTY[1]], true);
  }
  private bring(edges: Edges, animate: boolean, fit = false): void {
    // On its way to where all of it fits, the view shows this in a moment
    if (this.gliding && this.view.fitted) {
      if (fit && !animate) {
        this.gliding = null;
        this.view.fit();
      }
      return;
    }
    const { viewport, inset } = this.view;
    if (fit) {
      const [x, y, right, bottom] = edges;
      const width = Math.max(1, viewport.clientWidth - inset.left - inset.right);
      const height = Math.max(1, viewport.clientHeight - inset.top - inset.bottom);
      const scale = Math.min(width / (right - x), height / (bottom - y));
      if (scale < this.view.scale) {
        this.view.scale = scale;
        return this.view.centerOn((x + right - (inset.left - inset.right) / scale) / 2, (y + bottom - (inset.top - inset.bottom) / scale) / 2, 0, animate);
      }
    }
    const [l, t, r, b] = this.onScreen(edges);
    // A shape that sticks out comes in with some room around it; one that touches the edge may stay
    const pad = 28;
    const over = (lo: number, hi: number, min: number, max: number) => {
      const room = fit ? Math.min(pad, Math.max(0, max - min - (hi - lo))) : pad;
      return lo < min - 1 ? min + room - lo : hi > max + 1 ? max - room - hi : 0;
    };
    const dx = over(l, r, inset.left, viewport.clientWidth - inset.right);
    const dy = over(t, b, inset.top, viewport.clientHeight - inset.bottom);
    if (dx || dy) this.pan(dx, dy, animate);
    // A key can land inside the destination of a pan that is still on its way there.
    else if (fit && !animate) this.view.put(this.view.x, this.view.y, this.view.scale);
  }

  private pan(dx: number, dy: number, animate: boolean): void {
    const { viewport, scale, x, y } = this.view;
    this.view.centerOn((viewport.clientWidth / 2 - x - dx) / scale, (viewport.clientHeight / 2 - y - dy) / scale, 0, animate);
  }

  // ---- selection ----

  select(selection: Selection, animate = true): void {
    // An edit is of one version, so in `both` the last shape says which half is selected
    const half = halfOf([...selection.shapes].pop() ?? "");
    if ([...selection.shapes].some((n) => halfOf(n) !== half)) selection = { ...selection, shapes: new Set([...selection.shapes].filter((n) => halfOf(n) === half)) };
    // Once the colors have changed
    if (selection.line !== this.selection.line) setTimeout(() => this.stack(), 140);
    this.selection = selection;
    for (const [name, v] of this.shapes) v.g.classList.toggle("is-selected", selection.shapes.has(name));
    for (const [key, v] of this.lines) v.g.classList.toggle("is-selected", key === selection.line);
    for (const [name, v] of this.areas) v.g.classList.toggle("is-selected", name === selection.service);
    this.view.viewport.classList.toggle("has-selection", selection.shapes.size > 0 || selection.line !== null || Boolean(selection.service));
    this.wake();
    this.on.select(selection, animate);
  }

  /** Point at what the cursor in the text is on */
  cue(shapes: ReadonlySet<string>, line: string | null, services: ReadonlySet<string>): void {
    for (const [name, v] of this.shapes) v.g.classList.toggle("is-cued", shapes.has(name));
    for (const [key, v] of this.lines) v.g.classList.toggle("is-cued", key === line);
    for (const [name, v] of this.areas) v.g.classList.toggle("is-cued", services.has(name));
  }

  /** Mark the shapes the checks have something to say about */
  flag(names: ReadonlySet<string>): void {
    for (const [name, v] of this.shapes) {
      const has = names.has(name);
      let dot = v.g.querySelector(":scope > .fl-flag");
      if (has && !dot) dot = make("circle", "fl-flag", v.g);
      if (!has) dot?.remove();
      else set(dot!, { r: 4, cx: v.shape.kind === "choice" ? 0 : v.shape.w / 2 - 4, cy: -v.shape.h / 2 + (v.shape.kind === "choice" ? 0 : 4) });
    }
  }

  /** Hide what a shape or a connector says while it is being written */
  hideText(target: Part | null): void {
    this.writing = target !== null;
    this.wake();
    const is = (views: Map<string, { g: SVGGElement }>, key: string | null) => {
      for (const [k, v] of views) v.g.classList.toggle("is-writing", k === key);
    };
    is(this.shapes, target && "shape" in target ? target.shape : null);
    is(this.lines, target && "line" in target ? target.line : null);
    is(this.areas, target && "service" in target ? target.service : null);
  }

  setTool(tool: Tool | null): void {
    this.tool = tool;
    for (const v of this.shapes.values()) v.g.classList.remove("is-target");
    for (const v of this.lines.values()) v.g.classList.remove("is-target");
    this.view.viewport.classList.toggle("is-placing", tool !== null);
    this.wake();
  }

  /** Follow a tool that is being dragged out of the dock */
  carry(clientX: number, clientY: number): void {
    const r = this.view.viewport.getBoundingClientRect();
    this.pointer = { x: clientX - r.left, y: clientY - r.top, inside: true };
    this.wake();
  }

  // ---- the hand ----

  private tap(target: Element): void {
    const p = this.at();
    // The second press of a double one was for the card that the first one has opened
    if (this.tapped?.key === "open" && performance.now() - this.tapped.time < 380 && Math.hypot(this.press.x - this.tapped.x, this.press.y - this.tapped.y) < TWICE) return;
    if (this.tool && !this.locked) return this.tool === "service" ? this.enclose(null) : this.put(this.tool, p);
    const dot = target.closest<SVGGElement>(".fl-dot");
    if (dot && !this.locked) return this.on.next(this.dotLayer.dataset.name!, Number(dot.dataset.side) as Side);
    if (target.closest(".fl-size")) return;
    const shape = target.closest<SVGGElement>(".fl-node")?.dataset.name;
    const line = target.closest<SVGGElement>(".fl-line, .fl-end")?.dataset.key;
    const service = target.closest<SVGGElement>(".fl-service")?.dataset.service;
    // On its name a double press names it. On the rest of it there is ground for a new shape
    const named = service !== undefined && target.closest(".fl-area-name") !== null;
    const key = shape !== undefined ? `s${shape}` : line !== undefined ? `l${line}` : named ? `a${service}` : "";
    const now = performance.now();
    const { x, y } = this.press;
    const twice = this.tapped?.key === key && now - this.tapped.time < 380 && (key !== "" || Math.hypot(x - this.tapped.x, y - this.tapped.y) < TWICE);
    this.tapped = twice ? null : { key, time: now, x, y };
    if (shape !== undefined && !this.press.shift && this.shapes.get(shape)?.shape.card) {
      this.tapped = { key: "open", time: now, x, y };
      return this.on.open(shape);
    }
    if (twice && this.locked) this.on.refused();
    if (twice && !this.locked) {
      if (shape !== undefined) return this.on.rename({ shape });
      if (line !== undefined) return this.on.rename({ line });
      if (named) return this.on.rename({ service });
      return this.put("step", p);
    }
    if (shape !== undefined && this.press.shift) {
      const shapes = new Set(this.selection.shapes);
      if (!shapes.delete(shape)) shapes.add(shape);
      return this.select({ shapes, line: null });
    }
    this.select({ shapes: new Set(shape === undefined ? [] : [shape]), line: line ?? null, service: service ?? null });
  }

  /** A drag begins: true when the board takes it, false to pan */
  private grab(target: Element): boolean {
    const from = this.press.at;
    if (this.locked) {
      if (target.closest(".fl-node")) this.on.refused();
      return false;
    }
    if (this.tool) return this.begin({ kind: "place", from });
    const dot = target.closest<SVGGElement>(".fl-dot");
    if (dot) {
      this.wire.route = [];
      return this.begin({ kind: "wire", from: this.dotLayer.dataset.name!, to: null, at: from, ghost: true, open: false, across: false });
    }
    const held = this.endAt(target, from);
    if (held) {
      const { line, g } = held.v;
      if (this.selection.line !== line.key) this.select({ shapes: new Set(), line: line.key });
      [this.wire.route, this.wire.points] = [[], held.v.points];
      g.classList.add("is-lifted");
      return this.begin({ kind: "wire", from: line.from, to: null, at: from, ghost: false, open: false, across: false, key: line.key, end: held.end, other: held.end === "to" ? line.from : line.to });
    }
    const sides = target.closest<SVGElement>(".fl-size")?.dataset.sides;
    const area = this.areas.get(this.selection.service ?? "");
    if (sides && area) {
      const start = this.edges(area, performance.now());
      [area.hand, area.motion] = [start, null];
      this.view.viewport.dataset.sides = sides;
      return this.begin({ kind: "size", service: area.area.name, sides: [...sides].map(Number), start, from, last: start, begun: false, joins: [] });
    }
    const shape = target.closest<SVGGElement>(".fl-node")?.dataset.name;
    const service = this.grabbedArea(target);
    if (shape !== undefined || service !== null) {
      if (shape !== undefined && !this.selection.shapes.has(shape)) this.select({ shapes: new Set(this.press.shift ? [...this.selection.shapes, shape] : [shape]), line: null });
      if (service !== null && this.selection.service !== service) this.select({ shapes: new Set(), line: null, service });
      const names = shape !== undefined ? [...this.selection.shapes] : this.scene.shapes.filter((s) => s.service === service).map((s) => s.name);
      const start = new Map(names.map((n) => {
        const s = this.shapes.get(n)!.shape;
        return [n, { x: s.x, y: s.y }];
      }));
      const grabbed = shape ?? names[0] ?? null;
      // An area without shapes has nothing on the grid: it goes in steps from where it is
      const origin = grabbed === null ? { x: 0, y: 0 } : start.get(grabbed)!;
      const own = this.areas.get((shape !== undefined && this.shapes.get(shape)!.shape.service) || "");
      // One that was still on its way stays under the hand where that has found it
      const on = this.shapes.get(grabbed ?? "");
      const left = on?.motion?.left(this.press.time) ?? 0;
      const taken = { x: from.x - (on?.dx ?? 0) * left, y: from.y - (on?.dy ?? 0) * left };
      for (const n of names) {
        const v = this.shapes.get(n)!;
        [v.held, v.motion, v.dx, v.dy, v.dw, v.dh] = [true, null, 0, 0, 0, 0];
        v.g.classList.add("is-lifted");
        this.layers.shapes.append(v.g);
      }
      return this.begin({ kind: "move", names, start, grabbed, origin, service, given: service === null ? null : this.givenTo(service), home: own ? edgesOf(own.area) : null, from: taken, last: origin, begun: false, into: null });
    }
    if (this.press.shift) return this.begin({ kind: "marquee", from, kept: this.selection });
    return false;
  }

  /** The area a drag takes along, or null when the drag is for something else. A finger pans on an area
   *  until that is selected, and so does everyone where there is no board left around it */
  private grabbedArea(target: Element): string | null {
    const service = target.closest<SVGGElement>(".fl-service")?.dataset.service;
    if (service === undefined) return null;
    if (target.closest(".fl-area-name")) return service;
    const [l, t, r, b] = this.onScreen(this.edges(this.areas.get(service)!, performance.now()));
    const { clientWidth, clientHeight } = this.view.viewport;
    const fills = l < GROUND && t < GROUND && r > clientWidth - GROUND && b > clientHeight - GROUND;
    return fills || this.press.shift || (this.press.touch && this.selection.service !== service) ? null : service;
  }

  private begin(gesture: Gesture): boolean {
    this.gesture = gesture;
    this.view.viewport.dataset.gesture = gesture.kind;
    this.on.frame(false);
    return true;
  }

  private drag(): void {
    const g = this.gesture;
    if (g?.kind === "marquee") {
      const p = this.at();
      const [x, y, w, h] = [Math.min(p.x, g.from.x), Math.min(p.y, g.from.y), Math.abs(p.x - g.from.x), Math.abs(p.y - g.from.y)];
      set(this.band, { x, y, width: w, height: h });
      const half = this.halfAt(g.from);
      const inside = this.scene.shapes.filter((s) => halfOf(s.name) === half && s.x + s.w / 2 > x && s.x - s.w / 2 < x + w && s.y + s.h / 2 > y && s.y - s.h / 2 < y + h).map((s) => s.name);
      const shapes = new Set([...g.kept.shapes, ...inside]);
      if (shapes.size !== this.selection.shapes.size || [...shapes].some((n) => !this.selection.shapes.has(n))) this.select({ shapes, line: null });
    }
    this.wake();
  }

  /** Shapes under the hand: they are where the hand is, and the text has the nearest place on the grid */
  private moveTo(): void {
    const g = this.gesture as Extract<Gesture, { kind: "move" }>;
    this.edgePan();
    const p = this.at();
    let [dx, dy] = [p.x - g.from.x, p.y - g.from.y];
    if (this.press.shift) [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy];
    const { origin } = g;
    const next = { x: snap(origin.x + dx), y: snap(origin.y + dy) };
    if (next.x !== g.last.x || next.y !== g.last.y || !g.begun) {
      const first = !g.begun;
      if (first && next.x === origin.x && next.y === origin.y) {
        this.hold(g, dx, dy, origin);
        return;
      }
      this.hold(g, dx, dy, g.last);
      [g.last, g.begun] = [next, true];
      const by = <T extends FlowPoint>(p: T): T => ({ ...p, x: p.x + next.x - origin.x, y: p.y + next.y - origin.y });
      this.on.move(new Map([...g.start].map(([n, s]) => [n, by(s)])), new Map(g.service !== null && g.given ? [[g.service, by(g.given)]] : []), first);
      this.drawGuides(g);
    }
    this.hold(g, dx, dy, next);
    // An area goes where it is put: its shapes stay in it
    if (g.service !== null) return;
    const own = this.shapes.get(g.grabbed!)!.shape.service;
    const held = g.names.map((n) => this.shapes.get(n)!);
    if (held.some((v) => v.shape.gone || v.shape.service !== own)) return void (g.into = null);
    const over = this.areaAt(p, halfOf(g.grabbed!), own);
    const home = this.shapes.get(g.grabbed!)!.shape.away || (own !== null && g.home !== null && isIn(g.home, p));
    // Where they were they stay in theirs, also when it lies on another area
    g.into = home && over !== null && isIn(edgesOf(this.areas.get(over)!.area), g.from) ? null : over;
    if (own === null || home || over !== null) return;
    if (this.givenTo(own) || this.apart(around(held.map((v) => this.boxOf(v, this.time))), own, g.names) > APART) this.on.leave(g.names);
  }

  private hold(g: Extract<Gesture, { kind: "move" }>, dx: number, dy: number, next: FlowPoint): void {
    for (const n of g.names) {
      const v = this.shapes.get(n);
      if (v) [v.dx, v.dy] = [g.origin.x + dx - next.x, g.origin.y + dy - next.y];
    }
    if (g.service !== null && g.given) this.areas.get(g.service)!.hand = edgesOf({ ...g.given, x: g.given.x + dx, y: g.given.y + dy });
  }

  /** The edges of an area under the hand: they are where the hand is, and the text has the nearest ones
   *  beside the grid. They stop at the shapes in it */
  private sizeTo(): void {
    const g = this.gesture as Extract<Gesture, { kind: "size" }>;
    this.edgePan();
    const p = this.at();
    const v = this.areas.get(g.service)!;
    const fit = this.fit(v, this.time);
    const by = [p.x - g.from.x, p.y - g.from.y];
    const to = (put: (edge: number) => number) =>
      g.start.map((edge, i) => {
        if (!g.sides.includes(i)) return edge;
        const next = put(edge + by[i % 2]);
        return i < 2 ? Math.min(next, fit?.[i] ?? g.start[i + 2] - EMPTY[i]) : Math.max(next, fit?.[i] ?? g.start[i - 2] + EMPTY[i - 2]);
      }) as Edges;
    v.hand = to((edge) => edge);
    const next = to(snapEdge);
    if (String(next) === String(g.last)) return;
    const first = !g.begun;
    [g.last, g.begun] = [next, true];
    const [l, t, r, b] = next;
    this.on.move(new Map(), new Map([[g.service, { x: l, y: t, w: r - l, h: b - t }]]), first);
    // What it now covers and did not before comes into the service
    g.joins = this.covered(next, halfOf(g.service)).filter((s) => !isIn(g.start, s)).map((s) => s.name);
    for (const [name, s] of this.shapes) s.g.classList.toggle("is-target", g.joins.includes(name));
  }

  /** Lines to the nearest shapes the grabbed one is in line with */
  private drawGuides(g: Extract<Gesture, { kind: "move" }>): void {
    const held = new Set(g.names);
    const me = this.scene.shapes.find((s) => s.name === g.grabbed);
    if (!me) return;
    let d = "";
    for (const axis of ["x", "y"] as const) {
      const cross = axis === "x" ? "y" : "x";
      const half = axis === "x" ? "h" : "w";
      const inLine = this.scene.shapes.filter((s) => !held.has(s.name) && halfOf(s.name) === halfOf(me.name) && s[axis] === me[axis]).sort((a, b) => Math.abs(a[cross] - me[cross]) - Math.abs(b[cross] - me[cross]))[0];
      if (!inLine) continue;
      const [first, second] = me[cross] < inLine[cross] ? [me, inLine] : [inLine, me];
      const [lo, hi] = [first[cross] + first[half] / 2, second[cross] - second[half] / 2];
      if (hi <= lo) continue;
      d += axis === "x" ? `M${me.x} ${lo}V${hi}` : `M${lo} ${me.y}H${hi}`;
    }
    this.guides.setAttribute("d", d);
  }

  /** Near the edge of the board a drag takes the view along */
  private edgePan(): void {
    const { viewport } = this.view;
    const push = (v: number, size: number) => (v < 32 ? Math.min(10, (32 - v) / 3) : v > size - 32 ? -Math.min(10, (v - size + 32) / 3) : 0);
    const [dx, dy] = [push(this.pointer.x, viewport.clientWidth), push(this.pointer.y, viewport.clientHeight)];
    if (dx || dy) this.pan(dx, dy, false);
  }

  private paintWire(g: Extract<Gesture, { kind: "wire" }>, now: number): boolean {
    this.edgePan();
    const w = this.wire;
    g.at = this.at();
    const over = this.shapeNear(g.at, 10 / this.view.scale);
    // From a shape back to itself only once the pointer has been away
    const from = this.shapes.get(g.from)!.shape;
    const off = Math.max(Math.abs(g.at.x - from.x) - from.w / 2, Math.abs(g.at.y - from.y) - from.h / 2);
    g.across = over !== null && halfOf(over) !== halfOf(g.from);
    const target = g.across || (over === g.from && !g.key) ? null : over;
    if (target !== g.to) {
      g.to = target;
      for (const [name, v] of this.shapes) v.g.classList.toggle("is-target", name === target);
    }
    const open = (g.open = g.ghost && !target && !g.across && off > 36);
    const size = GHOST.step;
    const free = open ? { ...g.at, ...size } : { ...g.at, w: 0, h: 0 };
    const route = g.end === "from" ? routeTo(this.scene, target ?? g.at, g.other!, this.direction, g.key) : routeTo(this.scene, g.key ? g.other! : g.from, target ?? free, this.direction, g.key);
    if (w.route.length && turns(w.route) !== turns(route)) {
      // It turns elsewhere now: go over to that instead of jumping
      const [p, q] = match(w.points, route);
      w.rest = p.map((c, i) => ({ x: c.x - q[i].x, y: c.y - q[i].y }));
      w.motion = still() ? null : tween(now, REROUTE_MS);
    }
    w.route = route;
    if (w.motion?.over(now)) w.motion = null;
    const left = w.motion?.left(now) ?? 0;
    w.points = w.motion ? between(route, w.rest, left) : route;
    const [dx, dy] = arrival(route);
    w.stroke.setAttribute("d", strokes(w.points).map(linePath).join(""));
    w.head.setAttribute("d", headPath(w.points[w.points.length - 1], dx, dy));
    w.ghost.classList.toggle("is-on", open);
    w.ghost.setAttribute("d", outline("step", size.w, size.h));
    w.ghost.setAttribute("transform", `translate(${r1(g.at.x)} ${r1(g.at.y)})`);
    return w.motion !== null;
  }

  private drop(): void {
    const g = this.gesture;
    const now = performance.now();
    // The last stretch may have come after the last frame
    if (g?.kind === "move") this.moveTo();
    else if (g?.kind === "size") this.sizeTo();
    else if (g?.kind === "wire") this.paintWire(g, now);
    const target = g?.kind === "move" ? this.targetLine() : null;
    this.release();
    this.letGo(g, now, still() ? null : spring(now, ...SETTLE));
    if (g?.kind === "move") {
      if (g.begun) this.on.moved(g.names, g.into, target);
    } else if (g?.kind === "size") {
      if (g.begun) this.on.resized(g.service, g.joins);
    } else if (g?.kind === "wire") {
      const { points } = this.wire;
      if (g.to) {
        this.sow({ at: null, points, half: halfOf(g.from) });
        if (g.key && g.end) this.on.reconnect(g.key, g.end, g.to);
        else this.on.connect(g.from, g.to);
      } else if (g.open) {
        this.sow({ at: g.at, points, half: halfOf(g.from) });
        this.on.extend(g.from, { x: snap(g.at.x), y: snap(g.at.y) });
      } else {
        this.putBack(g.key, now);
        if (g.across) this.on.across();
      }
    } else if (g?.kind === "place") this.placeTool(this.at(), g.from);
    this.on.frame(false);
    this.wake();
  }

  /** Put the tool in hand down at a place on the board, or draw with it from another one to there */
  placeTool(p: FlowPoint, from: FlowPoint | null = null): void {
    if (!this.tool) return;
    if (this.tool === "service") return this.enclose(from);
    this.sow({ at: p, points: null, half: this.halfAt(p) });
    this.put(this.tool, p);
  }
  placeOnLine(kind: NodeKind, key: string): void {
    this.put(kind, part(this.lines.get(key)!.line.points, 0.5).at(-1)!, key, false);
  }
  private put(kind: NodeKind, p: FlowPoint, line = this.targetLine(), animate = true): void {
    const half = line ? halfOf(line) : this.halfAt(p);
    this.on.place(kind, { x: snap(p.x), y: snap(p.y) }, this.areaAt(p, half), half, line, animate);
  }

  private enclose(from: FlowPoint | null): void {
    const area = this.plot(from).map(snapEdge) as Edges;
    const [l, t, r, b] = area;
    const half = this.halfAt(from ?? this.at());
    this.on.enclose({ x: l, y: t, w: r - l, h: b - t }, this.covered(area, half).map((s) => s.name), half);
  }

  /** Keep what the hand drew until the scene with it comes, a moment later when it is laid out anew */
  private sow(seed: NonNullable<Board["seed"]>): void {
    this.seed = seed;
    clearTimeout(this.seedTimer);
    this.seedTimer = window.setTimeout(() => {
      this.seed = null;
      this.wake();
    }, 400);
  }

  /** A gesture is on: what floats next to the selection keeps out of the way */
  get busy(): boolean {
    return this.gesture !== null;
  }

  /** Give up what the hand is doing (Escape) */
  cancel(): boolean {
    const g = this.gesture;
    if (!g) return false;
    this.release();
    const now = performance.now();
    // Off the grid by what the hand was: from there it goes back
    this.letGo(g, now, still() ? null : tween(now, LAYOUT_MS));
    if ((g.kind === "move" || g.kind === "size") && g.begun) this.on.unmove();
    if (g.kind === "wire") this.putBack(g.key, now);
    if (g.kind === "marquee") this.select(g.kept);
    this.on.frame(false);
    this.wake();
    return true;
  }

  /** The end of a connector that was led nowhere goes back to its shape */
  private putBack(key: string | undefined, now: number): void {
    const v = this.lines.get(key ?? "");
    if (v && !still()) this.reroute(v, v.line, this.wire.points, v.at, tween(now, REROUTE_MS));
  }

  /** The gesture is over, however it ends */
  private release(): void {
    this.gesture = null;
    delete this.view.viewport.dataset.gesture;
    delete this.view.viewport.dataset.sides;
    this.settleLegend(performance.now(), !still());
    this.guides.setAttribute("d", "");
    this.band.removeAttribute("width");
    for (const v of this.shapes.values()) v.g.classList.remove("is-target");
    for (const v of this.lines.values()) v.g.classList.remove("is-lifted", "is-target");
  }

  /** Let shapes and an area go: what they are off their places is what is left of the motion */
  private letGo(g: Gesture | null, now: number, motion: Motion | null): void {
    if (g?.kind !== "move" && g?.kind !== "size") return;
    const area = this.areas.get(g.service ?? "");
    const was = area?.hand && this.edges(area, now);
    for (const n of g.kind === "move" ? g.names : []) {
      const v = this.shapes.get(n)!;
      v.held = false;
      v.g.classList.remove("is-lifted");
      v.motion = v.dx || v.dy ? motion : null;
      if (!v.motion) [v.dx, v.dy] = [0, 0];
    }
    if (!area || !was) return;
    area.hand = null;
    this.glide(area, was, now, motion);
  }
}
