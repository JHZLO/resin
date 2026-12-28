// Everything a drawing of a flow needs to know: boxes, connectors with their labels, and the areas
// of the services. The still SVG (svg.ts) and the editable canvas (../../playground/flow/canvas.ts) both
// draw a scene, so they show the same picture.

import type { ChangeKind } from "../diff.ts";
import { sansW } from "../svg.ts";
import type { FlowVersion, NodeKind, Outcome, ShapeColor } from "./ast.ts";
import { flowVersion } from "./diff.ts";
import { AREA, type Direction, type FlowBox, LABEL_HALF, LABEL_PAD, STEP, answerOf, labelWidth, movedService, saidBefore, serviceWidth, sizeOf, withAnswers } from "./geometry.ts";
import type { FlowModel, FlowPoint, FlowRect } from "./model.ts";
import { type RouteArea, type RouteBox, routeLinks, routeMore } from "./route.ts";

/** What a drawing shows of a flow that holds two versions: one of them, the two next to each other, or
 *  over each other with what differs marked */
export type FlowView = FlowVersion | "both" | "changes";
export const FLOW_VIEWS: readonly FlowView[] = ["as-is", "to-be", "both", "changes"];

/** In `both` the parts as they are have this behind their names, so that every name is there once. A
 *  name in a document is on one line */
export const AS_IS = "\nas-is";
/** The name a part has in the document */
export const ownName = (name: string): string => name.split("\n")[0];
/** The half of `both` a part is in, by the end of its name or key: AS_IS, or nothing for what is to be.
 *  In every other view it is nothing */
export const halfOf = (name: string): string => name.slice(ownName(name).length);

/** How a part differs between the two versions */
interface Marked {
  change: ChangeKind | null;
  /** Only as is, in a drawing of what is to be: faded and struck through */
  gone: boolean;
}

/** What a color stands for */
export type Hue = ChangeKind | Outcome;

export interface SceneShape extends FlowBox, Marked {
  kind: NodeKind;
  service: string | null;
  /** What its edge is drawn in, also where the shape differs between two versions: its badge says that */
  color: ShapeColor | null;
}

export interface SceneLine extends Marked {
  /** Tells apart two connections between the same shapes; stable while the document's order is */
  key: string;
  from: string;
  to: string;
  async: boolean;
  /** What the line is colored by. In a drawing that marks what differs, only that */
  hue: Hue | null;
  /** What is written, or what a plain yes or no means */
  outcome: Outcome | null;
  label: string | null;
  /** What it said before, when that is shown in front of what it says */
  was: string | null;
  /** Corners, from the side it leaves to the side it enters */
  points: FlowPoint[];
  /** The middle of the label, and whether it stands in a horizontal stretch; where it would stand
   *  when there is no label */
  at: FlowPoint & { horizontal: boolean };
}

export interface SceneArea extends FlowRect {
  name: string;
  description: string | null;
  /** The size it was given by hand. The area is larger where a shape reaches past it */
  given: FlowRect | null;
  /** Space the automatic layout reserved for the heading */
  minWidth?: number;
}

/** How far each version in `both` stands from its positions in the document */
export interface Halves {
  asIs: FlowPoint;
  toBe: FlowPoint;
}

/** What an edit in `both` leaves where it is: one half, by the end of its names, while the other makes
 *  room for it, or with null both of them */
export interface Hold {
  halves: Halves | undefined;
  half: string | null;
}

export interface FlowScene {
  shapes: SceneShape[];
  lines: SceneLine[];
  areas: SceneArea[];
  /** What stands over each version in `both`, from the left end of its base line */
  titles: { text: string; x: number; y: number }[];
  /** Only in `both` */
  halves?: Halves;
  /** The rectangle around all of it */
  bounds: { x: number; y: number; w: number; h: number };
}

/** The arrowhead's length */
export const HEAD = 9;

/** What each connector is known by: the shapes it joins, and which one between those two it is */
export function lineKeys(connections: readonly { from: string; to: string }[]): string[] {
  const seen = new Map<string, number>();
  return connections.map((c) => {
    const pair = JSON.stringify([c.from, c.to]);
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    return `${pair}${n}`;
  });
}

/** The scene of one view. Every view stands on the positions of the whole model, so a shape that is in
 *  two of them does not move */
export function viewScene(model: FlowModel, at: ReadonlyMap<string, FlowPoint>, direction: Direction, view: FlowView, kept?: ReadonlyMap<string, FlowPoint[]>, hold?: Hold): FlowScene {
  if (view === "both") return bothScene(model, at, direction, kept, hold);
  return flowScene(view === "changes" ? model : flowVersion(model, view), at, direction, kept);
}

/** Between the two versions, and the room for the title over each */
const APART = 72;
const TITLE = 48;

const ZERO: FlowPoint = { x: 0, y: 0 };
/** How far a half of a scene stands from its positions in the document; in every view but `both` it does not */
export const standOf = ({ halves }: FlowScene, half: string): FlowPoint => (half ? halves?.asIs : halves?.toBe) ?? ZERO;
export const shifted = <T extends FlowPoint>(p: T, by: FlowPoint, sign: 1 | -1 = 1): T => ({ ...p, x: p.x + sign * by.x, y: p.y + sign * by.y });

function bothScene(model: FlowModel, at: ReadonlyMap<string, FlowPoint>, direction: Direction, kept?: ReadonlyMap<string, FlowPoint[]>, hold?: Hold): FlowScene {
  const was = hold?.halves;
  // Keep the two meanings before each half loses its link to the other version.
  const moved = new Set(model.shapes.filter(movedService).map((s) => s.name));
  const comparison = { ...model, connections: model.connections.map((c) => withAnswers(c, true)) };
  const [asIs, toBe] = (["as-is", "to-be"] as const).map((version) => {
    const [half, stood] = version === "as-is" ? [AS_IS, was?.asIs] : ["", was?.toBe];
    const own = kept && new Map([...kept].flatMap(([key, points]) => (halfOf(key) === half ? [[ownName(key), points.map((p) => shifted(p, stood ?? ZERO, -1))] as const] : [])));
    const scene = flowScene(flowVersion(comparison, version, true), at, direction, own, moved);
    // Each version is drawn as it is: nothing in it is gone
    return { ...scene, shapes: scene.shapes.map((s) => ({ ...s, gone: false })), lines: scene.lines.map((l) => ({ ...l, hue: l.change, gone: false })) };
  });
  const all = new Bounds();
  for (const { bounds: b } of [asIs, toBe]) if (b.w) all.rect(b.x + b.w / 2, b.y + b.h / 2, b.w, b.h);
  if (all.l > all.r) return toBe;
  const [w, h] = [all.r - all.l, all.b - all.t];
  // Whichever way the two are drawn larger, in a frame that is wider than high. Edited, they stay that way
  const below = was ? was.asIs.x === was.toBe.x : Math.max(w / 1.6, 2 * h + APART + TITLE) <= Math.max((2 * w + APART) / 1.6, h);
  const past = (v: number) => Math.ceil(v / (2 * STEP)) * 2 * STEP;
  const room = below ? { x: 0, y: past(h + APART + TITLE) } : { x: past(w + APART), y: 0 };
  const had = was ? shifted(was.toBe, was.asIs, -1) : ZERO;
  const gap = was && hold.half === null ? had : { x: Math.max(room.x, had.x), y: Math.max(room.y, had.y) };
  const first = hold?.half === "" ? shifted(was?.toBe ?? ZERO, gap, -1) : (was?.asIs ?? ZERO);
  const halves: Halves = { asIs: first, toBe: shifted(first, gap) };

  const half = (scene: FlowScene, end: string, by: FlowPoint) => {
    const move = <T extends FlowPoint>(p: T): T => shifted(p, by);
    return {
      shapes: scene.shapes.map((s) => move({ ...s, name: s.name + end, service: s.service && s.service + end })),
      lines: scene.lines.map((l) => ({ ...l, key: l.key + end, from: l.from + end, to: l.to + end, points: l.points.map(move), at: move(l.at) })),
      areas: scene.areas.map((a) => ({ ...move(a), name: a.name + end, given: a.given && move(a.given) })),
    };
  };
  const [one, two] = [half(asIs, AS_IS, halves.asIs), half(toBe, "", halves.toBe)];
  const title = (text: string, by: FlowPoint) => ({ text, x: all.l + by.x, y: all.t + by.y - TITLE / 2 });
  return {
    shapes: [...one.shapes, ...two.shapes],
    lines: [...one.lines, ...two.lines],
    areas: [...one.areas, ...two.areas],
    titles: [title("As is", halves.asIs), title("To be", halves.toBe)],
    halves,
    bounds: { x: all.l + first.x, y: all.t + first.y - TITLE, w: w + gap.x, h: h + gap.y + TITLE },
  };
}

/** `kept` has the corners of connectors, by their key, that stay as they are */
export function flowScene(model: FlowModel, at: ReadonlyMap<string, FlowPoint>, direction: Direction, kept?: ReadonlyMap<string, FlowPoint[]>, moved?: ReadonlySet<string>): FlowScene {
  const shapes: SceneShape[] = model.shapes.map((s) => ({ name: s.name, kind: s.kind, service: s.service, color: s.color, ...marked(s), ...sizeOf(s, moved?.has(s.name)), ...at.get(s.name)! }));
  // The larger one first: of two that lie on each other the smaller one is on top
  const areas: SceneArea[] = model.services.flatMap(({ name, description, area: given }) => {
    const own = shapes.filter((s) => s.service === name);
    if (!own.length && !given) return [];
    const box = new Bounds();
    for (const s of own) box.rect(s.x, s.y, s.w, s.h);
    const [left, top, right, bottom] = [box.l - AREA.side, box.t - AREA.top, box.r + AREA.side, box.b + AREA.bottom];
    const all = new Bounds();
    if (own.length) all.rect((left + right) / 2, (top + bottom) / 2, right - left, bottom - top);
    if (given) all.rect(given.x + given.w / 2, given.y + given.h / 2, given.w, given.h);
    const minWidth = model.placed ? 0 : serviceWidth(name, description);
    return [{ name, description, given, minWidth, x: all.l, y: all.t, w: Math.max(minWidth, all.r - all.l), h: all.b - all.t }];
  }).sort((a, b) => b.w * b.h - a.w * a.h);

  const index = new Map(shapes.map((s, i) => [s.name, i]));
  const links = model.connections.map((c) => ({ from: index.get(c.from)!, to: index.get(c.to)! }));
  const keys = lineKeys(model.connections);
  const routes = routeLinks(shapes.map(boxOf), links, around(areas, shapes), direction === "down", keys.map((key) => kept?.get(key)));
  const plain = ![...model.shapes, ...model.connections].some((x) => x.change);
  const lines: SceneLine[] = model.connections.map((link, i) => {
    const c = withAnswers(link);
    const outcome = answerOf(c);
    return { key: keys[i], from: c.from, to: c.to, async: c.async, hue: c.change?.kind ?? (plain ? outcome : null), outcome, label: c.label, was: saidBefore(c), ...marked(c), points: routes[i], at: { x: 0, y: 0, horizontal: true } };
  });
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  for (const line of lines) {
    line.at = labelSpot(line, lines, shapes, areas, placed);
    const w = labelWidth(line);
    if (w) placed.push({ x: line.at.x, y: line.at.y, w, h: 2 * LABEL_HALF });
  }

  const all = new Bounds();
  for (const s of shapes) all.rect(s.x, s.y, s.w, s.h);
  for (const a of areas) all.rect(a.x + a.w / 2, a.y + a.h / 2, a.w, a.h);
  for (const l of lines) for (const p of l.points) all.rect(p.x, p.y, 0, 0);
  for (const p of placed) all.rect(p.x, p.y, p.w, p.h);
  return { shapes, lines, areas, titles: [], bounds: all.l < all.r ? { x: all.l, y: all.t, w: all.r - all.l, h: all.b - all.t } : { x: 0, y: 0, w: 0, h: 0 } };
}

const marked = ({ change }: { change?: { kind: ChangeKind } }): Marked => ({ change: change?.kind ?? null, gone: change?.kind === "removed" });

const boxOf = (s: Pick<SceneShape, "x" | "y" | "w" | "h" | "kind">): RouteBox => ({ x: s.x, y: s.y, w: s.w, h: s.h, choice: s.kind === "choice" });

/** The widest clear stretch of the heading. A smaller area can be entirely inside a larger one:
 *  in that case it keeps its heading and the one underneath makes way. */
export function headingRoom(a: FlowRect, areas: readonly FlowRect[]): { x: number; w: number } {
  let free = [[a.x, a.x + a.w]];
  for (const other of areas) {
    if (other === a || other.x >= a.x + a.w || other.x + other.w <= a.x || other.y >= a.y + 34 || other.y + other.h <= a.y + 10) continue;
    if (other.x <= a.x && other.x + other.w >= a.x + a.w && areas.indexOf(other) < areas.indexOf(a)) continue;
    free = cut(free, other.x, other.x + other.w);
  }
  const [l, r] = free.reduce((best, span) => span[1] - span[0] > best[1] - best[0] ? span : best, [a.x, a.x]);
  return { x: l - a.x + 16, w: a.h >= 34 ? Math.max(0, r - l - 32) : 0 };
}

const around = (areas: readonly SceneArea[], shapes: readonly SceneShape[]): RouteArea[] =>
  areas.map((a) => {
    const room = headingRoom(a, areas);
    const width = sansW(ownName(a.name), 13) + (a.description ? 8 + sansW(a.description, 12) : 0);
    return {
      l: a.x,
      t: a.y,
      r: a.x + a.w,
      b: a.y + a.h,
      name: { w: room.x + Math.min(width, room.w) + 8, h: 36 },
      shapes: new Set(shapes.flatMap((s, i) => (s.service === a.name ? [i] : []))),
    };
  });

/** The connector a new connection would get, to a shape or to a place where one may come to be.
 *  `without` is the connection it stands in for, while one of its ends is being moved */
export function routeTo(scene: FlowScene, from: string | FlowPoint, to: string | Pick<FlowBox, "x" | "y" | "w" | "h">, direction: Direction, without?: string): FlowPoint[] {
  const boxes = scene.shapes.map(boxOf);
  const index = new Map(scene.shapes.map((s, i) => [s.name, i]));
  const at = (end: string | FlowPoint | Pick<FlowBox, "x" | "y" | "w" | "h">): number => (typeof end === "string" ? index.get(end)! : boxes.push({ w: 0, h: 0, ...end }) - 1);
  const link = { from: at(from), to: at(to) };
  const lines = scene.lines.filter((l) => l.key !== without);
  return routeMore(boxes, lines.map((l) => ({ from: index.get(l.from)!, to: index.get(l.to)! })), lines.map((l) => l.points), around(scene.areas, scene.shapes), link, direction === "down");
}

class Bounds {
  l = Infinity;
  t = Infinity;
  r = -Infinity;
  b = -Infinity;
  rect(x: number, y: number, w: number, h: number): void {
    this.l = Math.min(this.l, x - w / 2);
    this.t = Math.min(this.t, y - h / 2);
    this.r = Math.max(this.r, x + w / 2);
    this.b = Math.max(this.b, y + h / 2);
  }
}

/** Where a connector's label stands: in a stretch no other connector shares, wide enough for it,
 *  clear of the shapes and of the labels placed before it */
function labelSpot(line: SceneLine, lines: readonly SceneLine[], shapes: readonly SceneShape[], areas: readonly SceneArea[], placed: readonly { x: number; y: number; w: number; h: number }[]): FlowPoint & { horizontal: boolean } {
  const w = labelWidth(line);
  // An answer is read where the choice is, anything else in the middle of its way
  const early = shapes.find((s) => s.name === line.from)?.kind === "choice";
  const taken = [...shapes, ...placed];
  let best = { x: 0, y: 0, horizontal: true };
  let score = -Infinity;
  for (let i = 1; i < line.points.length; i++) {
    const [p, q] = [line.points[i - 1], line.points[i]];
    const horizontal = p.y === q.y;
    const [a, b] = horizontal ? [p.x, q.x] : [p.y, q.y];
    const at = horizontal ? p.y : p.x;
    // The arrowhead is not part of the line
    const end = i === line.points.length - 1 ? b - Math.sign(b - a) * HEAD : b;
    const whole = [Math.min(a, end), Math.max(a, end)];
    let free = [whole];
    for (const other of lines) {
      if (other === line) continue;
      for (let k = 1; k < other.points.length; k++) {
        const [u, v] = [other.points[k - 1], other.points[k]];
        if ((u.y === v.y) !== horizontal) {
          // A label does not stand on a crossing either
          const [c, lo, hi] = horizontal ? [u.x, Math.min(u.y, v.y), Math.max(u.y, v.y)] : [u.y, Math.min(u.x, v.x), Math.max(u.x, v.x)];
          if (lo <= at && hi >= at) free = cut(free, c - 2, c + 2);
        } else if ((horizontal ? u.y : u.x) === at) free = cut(free, Math.min(horizontal ? u.x : u.y, horizontal ? v.x : v.y), Math.max(horizontal ? u.x : u.y, horizontal ? v.x : v.y));
      }
    }
    const spotIn = ([lo, hi]: number[]) => (horizontal ? { x: (lo + hi) / 2, y: at, horizontal } : { x: at, y: (lo + hi) / 2, horizontal });
    const hits = (spot: FlowPoint) => taken.filter((r) => Math.abs(r.x - spot.x) < (r.w + w) / 2 + 4 && Math.abs(r.y - spot.y) < r.h / 2 + LABEL_HALF);
    // Beside a shape the label moves along its line to where there is room
    const clear = (span: number[]): number[][] => {
      if (!hits(spotIn(span)).length) return [span];
      const beside = taken.filter((r) => (horizontal ? Math.abs(r.y - at) < r.h / 2 + LABEL_HALF : Math.abs(r.x - at) < (r.w + w) / 2 + 4));
      const rest = beside.reduce((spans, r) => (horizontal ? cut(spans, r.x - r.w / 2, r.x + r.w / 2) : cut(spans, r.y - r.h / 2, r.y + r.h / 2)), [span]);
      return rest.length ? rest : [span];
    };
    // A stretch another connector shares is still better than standing on a shape
    const places = [...free.flatMap(clear).map((span) => ({ span, shared: false })), ...clear(whole).map((span) => ({ span, shared: true }))];
    for (const { span: [lo, hi], shared } of places) {
      const need = horizontal ? w + 2 * LABEL_PAD : 2 * LABEL_HALF;
      const spot = spotIn([lo, hi]);
      const fits = hi - lo >= need && !hits(spot).length;
      // Across the edge of an area only when there is no other place
      const onEdge = areas.some((r) => {
        const cross = (at: number, lo: number, hi: number, half: number, a: number, b: number) => (Math.abs(at - lo) < half || Math.abs(at - hi) < half) && b > a;
        return cross(spot.x, r.x, r.x + r.w, w / 2 + 4, Math.max(r.y, spot.y - LABEL_HALF), Math.min(r.y + r.h, spot.y + LABEL_HALF)) || cross(spot.y, r.y, r.y + r.h, LABEL_HALF, Math.max(r.x, spot.x - w / 2), Math.min(r.x + r.w, spot.x + w / 2));
      });
      const value = (fits ? 10000 : 0) - (shared ? 7000 : 0) - (onEdge ? 5000 : 0) + (horizontal ? 200 : 0) + (early ? -200 * i : 0) + Math.min(hi - lo, 1000);
      if (value > score) {
        score = value;
        best = spot;
      }
    }
  }
  return best;
}

const cut = (spans: number[][], lo: number, hi: number): number[][] => spans.flatMap(([a, b]) => [[a, Math.min(b, lo)], [Math.max(a, hi), b]].filter(([x, y]) => y - x > 0.5 && y > a - 1 && x < b + 1));
