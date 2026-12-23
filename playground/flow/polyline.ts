// Lines through corners, as the board bends them: following a shape that is being moved, on their
// way from one route to another, or only partly drawn.

import type { FlowPoint } from "../../src/flow/index.ts";

const mix = (p: FlowPoint, q: FlowPoint, k: number): FlowPoint => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
const long = (p: FlowPoint, q: FlowPoint): number => Math.hypot(q.x - p.x, q.y - p.y);

/** The same line with its ends moved, still at right angles: a corner next to an end goes along, and
 *  a straight line gets a step in its middle */
export function bend(points: readonly FlowPoint[], start: FlowPoint, end: FlowPoint): FlowPoint[] {
  if (points.length === 2) {
    const [a, b] = [{ x: points[0].x + start.x, y: points[0].y + start.y }, { x: points[1].x + end.x, y: points[1].y + end.y }];
    if (Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) < 0.01) return [a, b];
    const m = mix(a, b, 0.5);
    const across = Math.abs(points[0].y - points[1].y) < 0.01;
    return [a, across ? { x: m.x, y: a.y } : { x: a.x, y: m.y }, across ? { x: m.x, y: b.y } : { x: b.x, y: m.y }, b];
  }
  const out = points.map((p) => ({ ...p }));
  const n = out.length - 1;
  const pull = (i: number, corner: number, by: FlowPoint) => {
    if (corner > 0 && corner < n) {
      if (Math.abs(points[i].y - points[corner].y) < 0.01) out[corner].y += by.y;
      else out[corner].x += by.x;
    }
    out[i].x += by.x;
    out[i].y += by.y;
  };
  pull(0, 1, start);
  pull(n, n - 1, end);
  return out;
}

const level = (p: FlowPoint, q: FlowPoint): boolean => Math.abs(q.x - p.x) >= Math.abs(q.y - p.y);

/** Which way a line goes, stretch by stretch */
export const turns = (points: readonly FlowPoint[]): string => points.slice(1).map((q, i) => (level(points[i], q) ? "h" : "v")).join("");

/** How to get from one line at right angles to another: both with the same corners, along and across
 *  in turns, so that every line on the way from one to the other is at right angles as well */
export function match(from: readonly FlowPoint[], to: readonly FlowPoint[]): [FlowPoint[], FlowPoint[]] {
  const [a, b] = [regular(from), regular(to)];
  // Room for the step a straight line gets when one of its ends moves
  const count = Math.max(a.length, b.length, 4);
  return [pad(a, count), pad(b, count)];
}

/** The same line, along and across in turns, starting and ending along: a stretch may have no length */
export function regular(points: readonly FlowPoint[]): FlowPoint[] {
  const out = [points[0]];
  let along = true;
  for (const q of points.slice(1)) {
    const p = out[out.length - 1];
    if (long(p, q) < 0.01) continue;
    if (level(p, q) === along) along = !along;
    else if (out.length > 1) out.pop();
    else out.push(p);
    out.push(q);
  }
  if (along) out.push(out[out.length - 1]);
  return out;
}

/** The same line with `count` corners: the new ones start in the middle of its longest stretch */
export function pad(points: readonly FlowPoint[], count: number): FlowPoint[] {
  const missing = count - points.length;
  if (missing <= 0) return [...points];
  let at = 1;
  for (let i = 2; i < points.length; i++) if (long(points[i - 1], points[i]) > long(points[at - 1], points[at])) at = i;
  const middle = mix(points[at - 1], points[at], 0.5);
  return [...points.slice(0, at), ...Array.from({ length: missing }, () => middle), ...points.slice(at)];
}

/** The first `share` of a line */
export function part(points: readonly FlowPoint[], share: number): FlowPoint[] {
  if (share >= 1) return [...points];
  let left = points.reduce((sum, p, i) => (i ? sum + long(points[i - 1], p) : 0), 0) * Math.max(0, share);
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const step = long(points[i - 1], points[i]);
    if (step >= left) {
      out.push(mix(points[i - 1], points[i], step ? left / step : 0));
      break;
    }
    out.push(points[i]);
    left -= step;
  }
  return out;
}

/** The stretch a point stands on, and how far along it */
export function locate(points: readonly FlowPoint[], p: FlowPoint): { i: number; k: number } {
  let best = { i: 1, k: 0.5 };
  let off = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const d = long(a, b);
    const k = d ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (d * d))) : 0;
    const away = long(p, mix(a, b, k));
    if (away < off - 0.01) {
      off = away;
      best = { i, k };
    }
  }
  return best;
}

export const along = (points: readonly FlowPoint[], { i, k }: { i: number; k: number }): FlowPoint => mix(points[i - 1], points[i], k);
