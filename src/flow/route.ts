// Connectors: right-angled lines around the shapes, one algorithm for every layout.
//
// For each connection a small grid is built from the lines that matter (a step outside every shape,
// the middles of the two shapes joined, the middle of the gap between them) and searched for the
// cheapest path. Cost is length, plus a price for every bend, for leaving or entering by an unusual
// side, for running along or across a connector that is already there. Shapes are never crossed while
// there is a way around. Same input, same lines: ties are broken by the order of the grid.

import type { FlowPoint } from "./model.ts";

export interface RouteBox {
  /** The middle */
  x: number;
  y: number;
  w: number;
  h: number;
  /** A `choice`: its answers may leave by any side */
  choice?: boolean;
  /** Entered and left straight on along the flow, and left by the other two sides for what is beside it */
  turns?: boolean;
  /** Just off the middle of a side, how far in the outline is there: on the left and right, on the top and
   *  bottom. Without it connectors meet the middles only */
  inset?: readonly [number, number];
}

export interface RouteLink {
  from: number;
  to: number;
  /** Connectors that differ in one of these, or in `async`, do not share a line */
  hue?: string | null;
  change?: string | null;
  async?: boolean;
  /** The room needed for the words on a loop */
  label?: { w: number; h: number };
}

/** A service's area. Connectors may cross it, but not its name, and do not run along its edge */
export interface RouteArea {
  /** The left, top, right and bottom edge */
  l: number;
  t: number;
  r: number;
  b: number;
  /** How far the name reaches from the top left corner */
  name: { w: number; h: number };
  /** The shapes in it, as indexes of the boxes */
  shapes: ReadonlySet<number>;
}

/** The arrowhead's length */
export const HEAD = 9;
/** How far off the middle of a side two connectors stand that must not share it */
export const SPLIT = 12;
/** How far outside a shape a connector turns */
const OUT = 24;
/** How close a connector may pass a shape */
const CLEAR = 14;
const BEND = 48;
/** Turning anywhere else than on a line the drawing prefers, and turning in the middle of the gap when
 *  another line is preferred */
const OFF_LINE = 6;
const MID_LINE = 2;
const CROSS = 30;
/** For every unit on top of another connector */
const OVER = 8;
/** On top of a connector between the same two shapes, which would hide it */
const TWIN = 400;
/** Leaving a choice where another of its answers leaves already */
const SAME_EXIT = 40;
/** Entering a shape that `turns` by another side than along the flow, or leaving along it for what is beside it */
const TURN = 64;
/** Leaving where another connector enters, or the other way around: it would read as one two-way line */
const MIXED = 200;
/** Farther than any distance on a drawing, to order connections */
const BACK = 1e6;
const OVER_NAME = 160;
/** For every unit through an area the connection has nothing to do with */
const FOREIGN = 0.4;

// Sides and directions: 0 right, 1 down, 2 left, 3 up
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}
interface Segment {
  link: number;
  /** Where the connector it belongs to starts and ends */
  first: FlowPoint;
  last: FlowPoint;
  horizontal: boolean;
  /** The y of a horizontal segment, the x of a vertical one */
  at: number;
  lo: number;
  hi: number;
}

/** What a connector is routed over */
interface Board {
  boxes: readonly RouteBox[];
  rects: readonly Rect[];
  links: readonly RouteLink[];
  areas: readonly RouteArea[];
  /** The connectors already there */
  drawn: Segment[];
  down: boolean;
}

const rectOf = (b: RouteBox): Rect => ({ l: b.x - b.w / 2, t: b.y - b.h / 2, r: b.x + b.w / 2, b: b.y + b.h / 2 });
const same = (p: FlowPoint, q: FlowPoint): boolean => p.x === q.x && p.y === q.y;
/** The middle of a side */
export const portOf = (b: RouteBox, side: number): FlowPoint => ({ x: b.x + (DX[side] * b.w) / 2, y: b.y + (DY[side] * b.h) / 2 });

/** The corners of every link's connector, from the shape it leaves to the one it enters. `down` is
 *  the direction the flow is read in: connectors prefer to leave and enter along it. Links that have a
 *  route in `kept` keep it, and the others go around those */
export function routeLinks(boxes: readonly RouteBox[], links: readonly RouteLink[], areas: readonly RouteArea[], down: boolean, kept: readonly (FlowPoint[] | undefined)[] = []): FlowPoint[][] {
  const board: Board = { boxes, rects: boxes.map(rectOf), links, areas, drawn: [], down };
  const routes: FlowPoint[][] = links.map((_, i) => kept[i] ?? []);
  routes.forEach((route, i) => kept[i] && draw(board, i, route));
  // Short connections first: they get the straight lines, and the long ones go around them. The ones
  // that lead back come last, and then the loops: they can go around any corner of their shape.
  // A removed detour yields the straight approach to a live connection.
  const far = ({ from, to, change }: RouteLink) => {
    if (from === to) return Infinity;
    const [dx, dy] = [boxes[to].x - boxes[from].x, boxes[to].y - boxes[from].y];
    return Math.abs(dx) + Math.abs(dy) + ((down ? dy : dx) < 0 ? BACK : 0) + (change === "removed" && dx && dy ? BACK / 2 : 0);
  };
  // The answer straight ahead has its line before the others of its choice turn off
  const straight = ({ from, to }: RouteLink) => (down ? boxes[to].x === boxes[from].x : boxes[to].y === boxes[from].y);
  // Of two that turn off to one side, the one that leads back or farther has that side, and the other leaves
  // along the flow, inside its bend
  const off = ({ from, to }: RouteLink) => (down ? boxes[to].x - boxes[from].x : boxes[to].y - boxes[from].y);
  const beyond = (o: RouteLink, l: RouteLink) => boxes[l.from].turns && off(o) * off(l) > 0 && (far(o) >= BACK ? far(l) < BACK : far(o) < BACK / 2 && Math.abs(off(o)) > Math.abs(off(l)));
  const ahead = (l: RouteLink) => (boxes[l.from].choice && !straight(l) ? links.filter((o) => o.from === l.from && (far(o) < BACK && straight(o) || beyond(o, l))).map((o) => far(o) + 1) : []);
  const rank = links.map((l) => Math.max(far(l), ...ahead(l)));
  const order = links.map((_, i) => i).filter((i) => !kept[i]).sort((a, b) => rank[a] - rank[b] || a - b);
  for (const i of order) draw(board, i, (routes[i] = routeOf(board, i)));
  return routes;
}

/** The connector of one more link, over a drawing that stays as it is: what drawing it would add */
export function routeMore(boxes: readonly RouteBox[], links: readonly RouteLink[], routes: readonly FlowPoint[][], areas: readonly RouteArea[], link: RouteLink, down: boolean): FlowPoint[] {
  const board: Board = { boxes, rects: boxes.map(rectOf), links: [...links, link], areas, drawn: [], down };
  routes.forEach((route, i) => draw(board, i, route));
  return routeOf(board, links.length);
}

function routeOf(board: Board, i: number): FlowPoint[] {
  const { from, to } = board.links[i];
  if (from === to) return loop(board, i);
  return search(board, i, CLEAR) ?? search(board, i, 4) ?? plain(board.boxes[from], board.boxes[to]);
}

/** Take a connector into account for the ones after it */
function draw(board: Board, i: number, route: readonly FlowPoint[]): void {
  board.drawn.push(...segments(i, route));
}

const segments = (link: number, route: readonly FlowPoint[]): Segment[] =>
  route.slice(1).map((q, k) => {
    const p = route[k];
    const horizontal = p.y === q.y;
    return { link, first: route[0], last: route[route.length - 1], horizontal, at: horizontal ? p.y : p.x, lo: horizontal ? Math.min(p.x, q.x) : Math.min(p.y, q.y), hi: horizontal ? Math.max(p.x, q.x) : Math.max(p.y, q.y) };
  });

/** Only like strokes can share a line without changing what the other one says */
const unlike = (a: RouteLink, b: RouteLink): boolean => a.hue !== b.hue || a.change !== b.change || a.async !== b.async;

/** Does a stretch run through the name of an area? */
const overName = (r: RouteArea, horizontal: boolean, at: number, lo: number, hi: number): boolean => {
  const name = { r: r.l + r.name.w, b: r.t + r.name.h };
  return horizontal ? at > r.t && at < name.b && lo < name.r && hi > r.l : at > r.l && at < name.r && lo < name.b && hi > r.t;
};

/** Where a connector meets the outline, which has turned in already just off the middle of some sides */
function meet({ x, y, inset }: RouteBox, end: FlowPoint, next: FlowPoint): FlowPoint {
  if (!inset || end.x === x || end.y === y) return end;
  return end.y === next.y ? { x: end.x - Math.sign(end.x - x) * inset[0], y: end.y } : { x: end.x, y: end.y - Math.sign(end.y - y) * inset[1] };
}

/** A shape connected to itself: out by one side and back in by the next, around the corner where the
 *  least is in the way */
function loop({ boxes, rects, links, areas, drawn, down }: Board, i: number): FlowPoint[] {
  const own = links[i].from;
  const b = boxes[own];
  // A fifth loop needs another turn around the shape to leave space for its label.
  const previous = links.slice(0, i).filter((l) => l.from === own && l.to === own).length;
  const out = OUT * (1 + Math.floor(previous / 4));
  const label = links[i].label;
  const across = down && label ? Math.max(out, label.w / 2 + 8) : out;
  const along = down && label ? Math.max(out, label.h - b.h / 2 + 24) : out;
  const corners = down ? [[-1, 1], [1, -1], [1, 1], [-1, -1]] : [[1, 1], [-1, -1], [-1, 1], [1, -1]];
  // Beside other connectors a loop can meet its shape just off the middle of the sides, or turn farther out
  const routes = (w: number, h: number) => [0, SPLIT].flatMap((more) => (b.inset ? [0, SPLIT] : [0]).flatMap((off) => corners.flatMap(([dx, dy]) => {
    const [side, end] = [{ x: b.x + (dx * b.w) / 2, y: b.y + dy * off }, { x: b.x + dx * off, y: b.y + (dy * b.h) / 2 }];
    const [x, y] = [side.x + dx * (w + more), end.y + dy * (h + more)];
    const route = [side, { x, y: side.y }, { x, y }, { x: end.x, y }, end];
    return down ? [[...route].reverse(), route] : [route, [...route].reverse()];
  })));
  const inTheWay = (route: readonly FlowPoint[]): number => {
    const [start, end] = [route[0], route[route.length - 1]];
    return segments(i, route).reduce((sum, { horizontal, at, lo, hi }) => {
      const hit = rects.some((r, k) => k !== own && (horizontal ? at > r.t && at < r.b && lo < r.r && hi > r.l : at > r.l && at < r.r && lo < r.b && hi > r.t));
      const over = drawn.reduce((m, s) => {
        if (s.horizontal !== horizontal) return m + (s.at > lo && s.at < hi && at > s.lo && at < s.hi ? CROSS : 0);
        const shared = Math.abs(s.at - at) < 6 ? Math.min(hi, s.hi) - Math.max(lo, s.lo) : 0;
        const other = links[s.link];
        return shared <= 0 ? m : m + (unlike(other, links[i]) || (other.from === own && other.to === own) ? TWIN + shared * OVER : shared);
      }, 0);
      return sum + (hit ? BACK : 0) + over + (areas.some((r) => overName(r, horizontal, at, lo, hi)) ? OVER_NAME : 0);
    }, drawn.some((s) => same(s.last, start) || same(s.first, end)) ? MIXED : start.x === b.x || start.y === b.y ? 0 : OFF_LINE);
  };
  const best = (w: number, h: number) => routes(w, h).reduce((a, b) => inTheWay(b) < inTheWay(a) ? b : a);
  const wide = best(across, along);
  const route = (across > OUT || along > OUT) && inTheWay(wide) >= BACK ? best(OUT, OUT) : wide;
  return route.map((p, k) => (k === 0 || k === 4 ? meet(b, p, route[k ? 3 : 1]) : p));
}

/** Shapes too close or on top of each other: the shortest elbow, whatever it crosses */
function plain(a: RouteBox, b: RouteBox): FlowPoint[] {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const across = Math.abs(dx) - (a.w + b.w) / 2 >= Math.abs(dy) - (a.h + b.h) / 2;
  const side = across ? (dx < 0 ? 2 : 0) : dy < 0 ? 3 : 1;
  const [p, q] = [portOf(a, side), portOf(b, (side + 2) % 4)];
  if (across ? p.y === q.y : p.x === q.x) return [p, q];
  const mid = across ? (p.x + q.x) / 2 : (p.y + q.y) / 2;
  return across ? [p, { x: mid, y: p.y }, { x: mid, y: q.y }, q] : [p, { x: p.x, y: mid }, { x: q.x, y: mid }, q];
}

/** The price of leaving (`enter` false) or entering a shape by a side */
function sideCost(side: number, forward: number, choice: boolean, enter: boolean): number {
  const along = enter ? (side + 2) % 4 : side;
  if (along === forward) return 0;
  if (along === (forward + 2) % 4) return 90;
  return choice && !enter ? 8 : 56;
}

function search({ boxes, rects, links, areas, drawn, down }: Board, index: number, clear: number): FlowPoint[] | null {
  const { from, to } = links[index];
  const [a, b] = [rects[from], rects[to]];
  const [ba, bb] = [boxes[from], boxes[to]];

  const different = (s: Segment) => unlike(links[s.link], links[index]);
  // When every side already carries another kind of stroke, or one the other way, two can stand apart.
  const crowded = (box: RouteBox, leaving: boolean) => box.inset && [0, 1, 2, 3].every((side) => {
    const p = portOf(box, side);
    return drawn.some((s) => (same(s.first, p) && (different(s) || !leaving)) || (same(s.last, p) && (different(s) || leaving)));
  });
  const split = [crowded(ba, true), crowded(bb, false)];
  const ports = (box: RouteBox, extra: boolean | undefined) => [0, 1, 2, 3].flatMap((side) => {
    const p = portOf(box, side);
    return (extra ? [0, -SPLIT, SPLIT] : [0]).map((off) => ({ side, off, point: { x: p.x + DY[side] * off, y: p.y + DX[side] * off } }));
  });
  const starts = ports(ba, split[0]);
  const ends = ports(bb, split[1]);

  // Lines a connector would rather turn on: beside the shape several connectors share, else mid-gap
  const best = { x: new Map<number, number>(), y: new Map<number, number>() };
  const xs = new Set<number>([a.l, a.r, ba.x, b.l, b.r, bb.x]);
  const ys = new Set<number>([a.t, a.b, ba.y, b.t, b.b, bb.y]);
  if (split[0] || split[1]) for (const { point } of [...starts, ...ends]) {
    xs.add(point.x);
    ys.add(point.y);
  }
  const prefer = (axis: "x" | "y", lo: "r" | "b", hi: "l" | "t") => {
    for (const [p, q, backwards] of [[a, b, false], [b, a, true]] as const) {
      const gap = q[hi] - p[lo];
      if (gap < 2 * clear) continue;
      // Other connectors that leave this shape, or enter that one, across the same gap
      const fan = links.some((l, i) => i !== index && l.from === from && l.to !== from && (backwards ? a[hi] - rects[l.to][lo] : rects[l.to][hi] - a[lo]) >= 2 * clear);
      const merge = links.some((l, i) => i !== index && l.to === to && l.from !== to && (backwards ? rects[l.from][hi] - b[lo] : b[hi] - rects[l.from][lo]) >= 2 * clear);
      const near = Math.min(OUT, gap / 2);
      // Near the shape it enters, so that what leaves on the same side for a shape before that does not cross it
      const past = ba.turns && axis === (down ? "x" : "y");
      const line = fan && !past ? (backwards ? q[hi] - near : p[lo] + near) : merge || past ? (backwards ? p[lo] + near : q[hi] - near) : p[lo] + gap / 2;
      best[axis].set(p[lo] + gap / 2, MID_LINE).set(line, 0);
      (axis === "x" ? xs : ys).add(line).add(p[lo] + gap / 2);
    }
  };
  prefer("x", "r", "l");
  prefer("y", "b", "t");
  rects.forEach((r, i) => {
    xs.add(r.l - OUT).add(r.r + OUT);
    ys.add(r.t - OUT).add(r.b + OUT);
    // Between close neighbours neither of the usual turning lines may fit.
    for (const end of [a, b]) {
      if (r.l - end.r >= 2 * clear && r.l - end.r < OUT + clear) xs.add((end.r + r.l) / 2);
      if (r.t - end.b >= 2 * clear && r.t - end.b < OUT + clear) ys.add((end.b + r.t) / 2);
      if (end.l - r.r >= 2 * clear && end.l - r.r < OUT + clear) xs.add((r.r + end.l) / 2);
      if (end.t - r.b >= 2 * clear && end.t - r.b < OUT + clear) ys.add((r.b + end.t) / 2);
    }
    // Room for a second connector around the two shapes joined
    if (i === from || i === to) {
      xs.add(r.l - OUT * 1.5).add(r.r + OUT * 1.5);
      ys.add(r.t - OUT * 1.5).add(r.b + OUT * 1.5);
    }
  });
  // Around the areas
  for (const r of areas) {
    xs.add(r.l - OUT / 2).add(r.r + OUT / 2);
    ys.add(r.t - OUT / 2).add(r.b + OUT / 2);
  }
  const X = [...xs].sort((p, q) => p - q);
  const Y = [...ys].sort((p, q) => p - q);
  const [nx, ny] = [X.length, Y.length];

  // What there is along one line of the grid: most of a large drawing is somewhere else
  const lanes = [new Array<{ shapes: number[]; drawn: Segment[] } | undefined>(ny), new Array<{ shapes: number[]; drawn: Segment[] } | undefined>(nx)];
  const laneOf = (vertical: number, line: number) => {
    const horizontal = vertical === 0;
    const at = horizontal ? Y[line] : X[line];
    return (lanes[vertical][line] ??= {
      shapes: rects.flatMap((r, i) => ((horizontal ? at > r.t - clear && at < r.b + clear : at > r.l - clear && at < r.r + clear) ? [i] : [])),
      drawn: drawn.filter((s) => (s.horizontal === horizontal ? s.at === at : s.lo <= at && s.hi >= at)),
    });
  };

  /** What one stretch of grid costs on top of its length; Infinity where a shape is in the way */
  const extra = (vertical: number, line: number, lo: number, hi: number): number => {
    const horizontal = vertical === 0;
    const at = horizontal ? Y[line] : X[line];
    const lane = laneOf(vertical, line);
    for (const i of lane.shapes) {
      const r = rects[i];
      if (horizontal ? hi <= r.l - clear || lo >= r.r + clear : hi <= r.t - clear || lo >= r.b + clear) continue;
      // The two shapes joined may be approached along the middle of a side
      if (i !== from && i !== to) return Infinity;
      const box = boxes[i];
      const off = Math.abs(at - (horizontal ? box.y : box.x));
      if (off && !(off === SPLIT && split[i === from ? 0 : 1])) return Infinity;
      if (horizontal ? lo < r.r && hi > r.l : lo < r.b && hi > r.t) return Infinity;
    }
    let cost = 0;
    for (const s of lane.drawn) {
      if (s.horizontal === horizontal) {
        const over = Math.min(hi, s.hi) - Math.max(lo, s.lo);
        const [leaves, enters] = [links[s.link].from === from, links[s.link].to === to];
        if (over <= 0) continue;
        if (different(s)) cost += TWIN + over * OVER;
        else cost += leaves && enters ? TWIN : leaves || enters ? 0 : over * OVER;
      } else if (s.lo < at && s.hi > at) {
        if (s.at > lo && s.at <= hi) cost += CROSS;
        // Two corners back to back read as a crossing
      } else if (different(s) && s.at >= lo && s.at <= hi) cost += MIXED;
    }
    for (const r of areas) {
      const along = horizontal ? Math.min(hi, r.r) - Math.max(lo, r.l) : Math.min(hi, r.b) - Math.max(lo, r.t);
      if (along <= 0) continue;
      const [near, far] = horizontal ? [r.t, r.b] : [r.l, r.r];
      if (Math.min(Math.abs(at - near), Math.abs(at - far)) < 6) cost += along * 2;
      else if (at > near && at < far && !r.shapes.has(from) && !r.shapes.has(to)) cost += along * FOREIGN;
      if (overName(r, horizontal, at, lo, hi)) cost += OVER_NAME;
    }
    return cost;
  };
  const { cost, parent, stretch, used } = scratch(nx * ny);
  const step = (xi: number, yi: number, dir: number): number => {
    const vertical = dir % 2;
    const [x, y] = [Math.min(xi, xi + DX[dir]), Math.min(yi, yi + DY[dir])];
    const cell = (x * ny + y) * 2 + vertical;
    if (stretch[cell] < 0) {
      stretch[cell] = vertical ? extra(1, x, Y[y], Y[y + 1]) : extra(0, y, X[x], X[x + 1]);
      used.stretches.push(cell);
    }
    return stretch[cell];
  };

  const forward = down ? 1 : 0;
  const heap = new Heap();
  const xi = new Map(X.map((v, i) => [v, i]));
  const yi = new Map(Y.map((v, i) => [v, i]));
  const guess = (x: number, y: number): number => Math.max(0, b.l - x, x - b.r) + Math.max(0, b.t - y, y - b.b);
  const goals = new Map<number, number>();
  for (const { side, off, point: end } of ends) {
    // Even a straight connection needs room for its head. In a narrower gap use another side.
    if (Math.abs(ba.x - end.x - DX[side] * (HEAD + 1)) <= ba.w / 2 && Math.abs(ba.y - end.y - DY[side] * (HEAD + 1)) <= ba.h / 2) continue;
    goals.set((xi.get(end.x)! * ny + yi.get(end.y)!) * 4 + ((side + 2) % 4), sideCost(side, forward, false, true) + (bb.turns && (side + 2) % 4 !== forward ? TURN : 0) + (off ? MIXED : 0) + (drawn.some((s) => same(s.first, end)) ? MIXED : 0));
  }
  for (const { side, off, point: start } of starts) {
    const state = (xi.get(start.x)! * ny + yi.get(start.y)!) * 4 + side;
    // Shapes that touch leave no room between them for a connector: it goes around
    if (goals.has(state)) continue;
    const taken = ba.choice && drawn.some((s) => links[s.link].from === from && same(s.first, start));
    cost[state] = sideCost(side, forward, ba.choice === true, false) + (off ? MIXED : 0) + (ba.turns && side === forward && (down ? ba.x !== bb.x : ba.y !== bb.y) ? TURN : 0) + (taken ? SAME_EXIT : 0) + (drawn.some((s) => same(s.last, start)) ? MIXED : 0);
    used.states.push(state);
    heap.push(state, cost[state] + guess(start.x, start.y));
  }
  let done = -1;
  let total = Infinity;
  for (let state = heap.pop(); state >= 0; state = heap.pop()) {
    const g = cost[state];
    const goal = goals.get(state);
    if (goal !== undefined && g + goal < total) {
      total = g + goal;
      done = state;
    }
    if (heap.last >= total) break;
    // An older, dearer entry of a state that was improved since
    if (heap.last > g + guess(X[Math.floor(state / 4 / ny)], Y[Math.floor(state / 4) % ny]) + 1e-6) continue;
    const dir = state % 4;
    const cell = (state - dir) / 4;
    const cy = cell % ny;
    const cx = (cell - cy) / ny;
    for (let next = 0; next < 4; next++) {
      if (next === (dir + 2) % 4) continue;
      // Leave straight out of the side, and turn only after that
      if (next !== dir && parent[state] < 0) continue;
      const [tx, ty] = [cx + DX[next], cy + DY[next]];
      if (tx < 0 || ty < 0 || tx >= nx || ty >= ny) continue;
      const over = step(cx, cy, next);
      if (over === Infinity) continue;
      const turn = next === dir ? 0 : BEND + ((next % 2 ? best.x.get(X[cx]) : best.y.get(Y[cy])) ?? OFF_LINE);
      const c = g + turn + over + Math.abs(X[tx] - X[cx]) + Math.abs(Y[ty] - Y[cy]);
      const target = (tx * ny + ty) * 4 + next;
      if (c >= cost[target]) continue;
      if (cost[target] === Infinity) used.states.push(target);
      cost[target] = c;
      parent[target] = state;
      heap.push(target, c + guess(X[tx], Y[ty]));
    }
  }
  if (done < 0) return null;

  const path: FlowPoint[] = [];
  for (let state = done; state >= 0; state = parent[state]) {
    const cell = Math.floor(state / 4);
    path.unshift({ x: X[Math.floor(cell / ny)], y: Y[cell % ny] });
  }
  // Keep the corners only
  const last = path.length - 1;
  return path.flatMap((p, i) => {
    const [q, r] = [path[i - 1], path[i + 1]];
    if (!q || !r) return [meet(i === last ? bb : ba, p, q ?? r)];
    return (q.x === p.x && p.x === r.x) || (q.y === p.y && p.y === r.y) ? [] : [p];
  });
}

/** Room for one search, over and over: a grid has many more places than a search ever sees, so what
 *  the last one used is put back instead of clearing everything */
const room = { cost: new Float64Array(0), parent: new Int32Array(0), stretch: new Float64Array(0), used: { states: [] as number[], stretches: [] as number[] } };
function scratch(cells: number): typeof room {
  if (room.cost.length < cells * 4) {
    room.cost = new Float64Array(cells * 4).fill(Infinity);
    room.parent = new Int32Array(cells * 4).fill(-1);
    room.stretch = new Float64Array(cells * 2).fill(-1);
  } else {
    for (const state of room.used.states) [room.cost[state], room.parent[state]] = [Infinity, -1];
    for (const cell of room.used.stretches) room.stretch[cell] = -1;
  }
  room.used = { states: [], stretches: [] };
  return room;
}

/** A binary heap of states by cost */
class Heap {
  /** The cost of the state popped last */
  last = 0;
  private readonly states: number[] = [];
  private readonly costs: number[] = [];

  push(state: number, cost: number): void {
    const { states, costs } = this;
    let i = states.length;
    // Move the ones above down instead of swapping
    for (; i > 0; ) {
      const up = (i - 1) >> 1;
      if (costs[up] <= cost) break;
      states[i] = states[up];
      costs[i] = costs[up];
      i = up;
    }
    states[i] = state;
    costs[i] = cost;
  }
  /** The cheapest state, or -1 */
  pop(): number {
    const { states, costs } = this;
    if (!states.length) return -1;
    const top = states[0];
    this.last = costs[0];
    const state = states.pop()!;
    const cost = costs.pop()!;
    const n = states.length;
    if (n) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= n) break;
        if (k + 1 < n && costs[k + 1] < costs[k]) k++;
        if (costs[k] >= cost) break;
        states[i] = states[k];
        costs[i] = costs[k];
        i = k;
      }
      states[i] = state;
      costs[i] = cost;
    }
    return top;
  }
}
