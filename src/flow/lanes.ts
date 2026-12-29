// One lane for each service, side by side, and the flow running through them in the order of time: who
// does what, and when (docs/SPEC-FLOW.md §4.4). A shape stands in the row after the last one that leads
// to it, whatever lane that one is in. ELK lays every service out as a block of its own, so it has no
// part in this.
//
// Read downward a lane is a column and a row goes across; to the right it is the other way around. Here
// `along` is the way the flow is read, and `across` goes from one lane to the next.

import { AREA, type Direction, LABEL_PAD, STEP, answerOf, labelSize, layoutSize, placeFlow, running, saidBefore, serviceWidth, withAnswers } from "./geometry.ts";
import type { FlowLink, FlowModel, FlowPoint, FlowRect } from "./model.ts";

/** Between two lanes */
const GAP = STEP;
/** Between the shapes of a lane and its long sides: two connectors have room there, or the heading */
const SIDE = AREA.top;
/** Between two shapes of a lane at the same moment */
const BESIDE = 4 * STEP;
/** Between two rows, where no label needs more */
const ROW = 72;

const up = (v: number): number => Math.ceil(v / STEP) * STEP;
/** The nearest width that has the edges of a lane half a step off the grid and its middle on it */
const laneWidth = (v: number): number => Math.ceil((v - STEP) / (2 * STEP)) * 2 * STEP + STEP;

/** The services with a shape as is or to be, by their place among all of them */
const used = (model: FlowModel): number[] => model.services.flatMap(({ name }, i) => (model.shapes.some((s) => s.service === name || s.change?.was?.service === name) ? [i] : []));
/** Without one there is nothing to put into lanes */
export const hasLanes = (model: FlowModel): boolean => used(model).length > 0;

/** The flow as it is drawn in lanes. One version of it shows the lanes that have a shape in it */
export function inLanes(model: FlowModel, areas: ReadonlyMap<string, FlowRect>): FlowModel {
  const own = used(model);
  return { ...model, lanes: true, services: model.services.map((s, i) => ({ ...s, area: (own.includes(i) && areas.get(s.name)) || s.area })) };
}

/** The middles of the shapes, and the lanes. A layout by hand stays as it is, with its own areas */
export function layoutLanes(model: FlowModel, direction: Direction): { at: Map<string, FlowPoint>; areas: Map<string, FlowRect> } {
  if (model.placed) return { at: placeFlow(model, direction), areas: new Map() };
  const down = direction === "down";
  // Also where a loop leads back to it, a start is where the flow begins
  const names = [...model.shapes].sort((a, b) => Number(b.kind === "start") - Number(a.kind === "start")).map((s) => s.name);
  const links = model.connections.filter((c) => c.from !== c.to).map((c) => withAnswers(c));
  const lane = lanesOf(model, links);
  const order = running(names, links.map((c) => [c.from, c.to]));
  // One that leads back closes a loop, and says nothing about the order
  const ahead = links.filter((c) => order.get(c.from)! < order.get(c.to)!);
  const row = rowsOf([...names].sort((a, b) => order.get(a)! - order.get(b)!), links, ahead, lane);
  const size = new Map(model.shapes.map((s) => {
    const { w, h } = layoutSize(s);
    return [s.name, down ? { along: h, across: w } : { along: w, across: h }];
  }));

  // Along the flow
  const rows = Math.max(...row.values()) + 1;
  const long = Array.from({ length: rows }, (_, r) => Math.max(0, ...names.filter((n) => row.get(n) === r).map((n) => size.get(n)!.along)));
  const gap = long.map(() => ROW);
  for (const c of ahead) {
    const r = row.get(c.from)!;
    if (row.get(c.to) !== r + 1) continue;
    const { w, h } = labelSize({ label: c.label, was: saidBefore(c) });
    gap[r] = Math.max(gap[r], down ? h + 40 : w + 2 * LABEL_PAD + 56);
  }
  const middle = [0];
  for (let r = 1; r < rows; r++) middle[r] = middle[r - 1] + up(long[r - 1] / 2 + gap[r - 1] + long[r] / 2);
  const own = used(model);
  const heading = new Map(own.map((i) => model.services[i]).map((s) => [s.name, serviceWidth(s.name, s.description)]));
  const start = -up(long[0] / 2 + (down ? AREA.top + 18 : SIDE)) - STEP / 2;
  const length = Math.max(middle[rows - 1] + up(long[rows - 1] / 2 + SIDE) + STEP / 2 - start, down ? 0 : up(Math.max(...heading.values())));

  // Across it, one lane after the other
  const at = new Map<string, FlowPoint>();
  const areas = new Map<string, FlowRect>();
  let edge = STEP / 2;
  for (const k of [...new Set([...own, ...lane.values()])].sort((a, b) => a - b)) {
    const { place, lo, hi } = acrossOf(names.filter((n) => lane.get(n) === k), ahead, links, row, lane, size);
    const service = own.includes(k) ? model.services[k].name : undefined;
    const width = laneWidth(Math.max(hi - lo + 2 * SIDE, down ? (heading.get(service!) ?? 0) : 0));
    // On the grid, and rather farther from the heading than closer to it
    const line = edge + width / 2 + up(-(lo + hi) / 2);
    for (const [name, off] of place) at.set(name, down ? { x: line + off, y: middle[row.get(name)!] } : { x: middle[row.get(name)!], y: line + off });
    if (service) areas.set(service, down ? { x: edge, y: start, w: width, h: length } : { x: start, y: edge, w: length, h: width });
    edge += width + GAP;
  }
  return { at, areas };
}

/** The lane of every shape: the place of its service among the services, also of one that is folded.
 *  Shapes outside every service go to the side of the flow where they meet it, before the first lane or
 *  after the last one, and those that are connected stay together */
function lanesOf(model: FlowModel, links: readonly FlowLink[]): Map<string, number> {
  const index = new Map(model.services.map((s, i) => [s.name, i]));
  const lane = new Map<string, number>();
  for (const s of model.shapes) {
    const service = s.service ?? s.card?.service;
    if (service !== undefined) lane.set(s.name, index.get(service)!);
  }
  const lanes = [...new Set([...used(model), ...lane.values()])].sort((a, b) => a - b);
  const outside = model.shapes.filter((s) => !lane.has(s.name)).map((s) => s.name);
  for (const part of parts(outside, links)) {
    const meets = links.flatMap((c) => (part.has(c.from) === part.has(c.to) ? [] : [lanes.indexOf(lane.get(part.has(c.from) ? c.to : c.from)!)]));
    const after = meets.reduce((sum, k) => sum + k, 0) > (meets.length * (lanes.length - 1)) / 2;
    for (const n of part) lane.set(n, after ? model.services.length : -1);
  }
  return lane;
}

/** What is connected, in the order of `names` */
function parts(names: readonly string[], links: readonly FlowLink[]): Set<string>[] {
  const out: Set<string>[] = [];
  const own = new Set(names);
  for (const name of names) {
    if (out.some((part) => part.has(name))) continue;
    const part = new Set([name]);
    for (const n of part) for (const c of links) {
      if (c.from === n && own.has(c.to)) part.add(c.to);
      if (c.to === n && own.has(c.from)) part.add(c.from);
    }
    out.push(part);
  }
  return out;
}

/** A shape and all that comes after it */
function reach(name: string, ahead: readonly FlowLink[]): Set<string> {
  const out = new Set([name]);
  for (const n of out) for (const c of ahead) if (c.from === n) out.add(c.to);
  return out;
}

/** The row of every shape. `names` are in the order the flow runs */
function rowsOf(names: readonly string[], links: readonly FlowLink[], ahead: readonly FlowLink[], lane: ReadonlyMap<string, number>): Map<string, number> {
  const row = new Map<string, number>();
  for (const n of names) row.set(n, Math.max(0, ...ahead.filter((c) => c.to === n).map((c) => row.get(c.from)! + 1)));
  // Parts that nothing connects stand after each other where they share a lane
  const free = new Map<number, number>();
  for (const part of parts(names, links)) {
    // What begins on its own beside the rest does so right before the rest needs it
    const main = [...part].filter((n) => !ahead.some((c) => c.to === n)).map((n) => reach(n, ahead)).reduce((a, b) => (b.size > a.size ? b : a));
    for (const n of [...names].reverse()) {
      const next = ahead.filter((c) => c.from === n).map((c) => row.get(c.to)!);
      if (part.has(n) && !main.has(n) && next.length) row.set(n, Math.min(...next) - 1);
    }
    const own = [...part].map((n) => lane.get(n)!);
    const over = Array.from({ length: Math.max(...own) - Math.min(...own) + 1 }, (_, i) => Math.min(...own) + i);
    const first = Math.max(...over.map((k) => free.get(k) ?? 0));
    for (const n of part) row.set(n, row.get(n)! + first);
    for (const k of over) free.set(k, Math.max(...[...part].map((n) => row.get(n)!)) + 1);
  }
  return row;
}

/** Where the shapes of one lane stand across it, around the line most of them are on. Shapes that follow
 *  each other share a line, so the arrows between them are straight */
function acrossOf(own: readonly string[], ahead: readonly FlowLink[], links: readonly FlowLink[], row: ReadonlyMap<string, number>, lane: ReadonlyMap<string, number>, size: ReadonlyMap<string, { across: number }>): { place: Map<string, number>; lo: number; hi: number } {
  const mine = new Set(own);
  const inside = ahead.filter((c) => mine.has(c.from) && mine.has(c.to));
  // The good answer goes straight on, then what the flow waits for, then what it does not
  const claim = (c: FlowLink) => {
    const answer = answerOf(c);
    const turn = answer === "pass" ? 0 : answer === "fail" ? 6 : c.async ? 4 : 2;
    // A shape where the flow stops makes way for one where it goes on
    const stops = answer !== "pass" && !ahead.some((o) => o.from === c.to);
    return turn + (stops ? 1 : 0) + (c.change?.kind === "removed" ? 8 : 0);
  };
  const far = (c: FlowLink) => row.get(c.to)! - row.get(c.from)!;
  const next = new Map<string, string>();
  const led = new Set<string>();
  for (const c of [...inside].sort((a, b) => claim(a) - claim(b) || far(a) - far(b))) {
    if (next.has(c.from) || led.has(c.to)) continue;
    next.set(c.from, c.to);
    led.add(c.to);
  }
  const chains = own.filter((n) => !led.has(n)).map((first) => {
    const chain = [first];
    for (let n = next.get(first); n !== undefined; n = next.get(n)) chain.push(n);
    return chain;
  }).sort((a, b) => b.length - a.length || row.get(a[0])! - row.get(b[0])!);

  // The main line first, and then each on the nearest one that is free, on the side where it leads
  const lines = new Map<number, [number, number][]>();
  const line = new Map<string, number>();
  for (const chain of chains) {
    const is = new Set(chain);
    const span: [number, number] = [row.get(chain[0])!, row.get(chain.at(-1)!)!];
    let side = 0;
    for (const c of links) {
      if (is.has(c.from) === is.has(c.to)) continue;
      const [there, leads] = is.has(c.from) ? [c.to, true] : [c.from, false];
      side += Math.sign(lane.get(there)! - lane.get(own[0])!);
      if (!mine.has(there) || row.get(c.from)! >= row.get(c.to)!) continue;
      // Its arrow comes down beside the line it left
      if (leads) span[1] = Math.max(span[1], row.get(there)! - 1);
      else {
        span[0] = Math.min(span[0], row.get(there)! + 1);
        // Another way out of the same shape may need that side
        for (const o of links) if (o.from === there && o !== c) side -= 100 * Math.sign(lane.get(o.to)! - lane.get(there)!);
      }
    }
    const to = side < 0 ? -1 : 1;
    for (let k = 0; ; k++) {
      const at = (k % 2 ? to : -to) * Math.ceil(k / 2);
      const taken = lines.get(at) ?? [];
      if (taken.some(([a, b]) => a <= span[1] && b >= span[0])) continue;
      lines.set(at, [...taken, span]);
      for (const n of chain) line.set(n, at);
      break;
    }
  }
  const place = new Map<string, number>();
  let [lo, hi, middle] = [0, 0, 0];
  for (const [i, at] of [...lines.keys()].sort((a, b) => a - b).entries()) {
    const on = own.filter((n) => line.get(n) === at);
    const half = Math.max(...on.map((n) => size.get(n)!.across)) / 2;
    if (i) middle = up(hi + BESIDE + half);
    else lo = -half;
    hi = middle + half;
    for (const n of on) place.set(n, middle);
  }
  return { place, lo, hi };
}
