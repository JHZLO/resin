import { describe, expect, it } from "vitest";
import type { FlowPoint } from "../../src/flow/index.ts";
import { along, bend, locate, match, pad, part, turns } from "./polyline.ts";

const line = (...points: [number, number][]): FlowPoint[] => points.map(([x, y]) => ({ x, y }));
const length = (points: readonly FlowPoint[]) => points.slice(1).reduce((sum, q, i) => sum + Math.hypot(q.x - points[i].x, q.y - points[i].y), 0);
const right = (points: readonly FlowPoint[]) => points.slice(1).every((q, i) => q.x === points[i].x || q.y === points[i].y);

/** Right, down, right */
const Z = line([0, 0], [50, 0], [50, 80], [200, 80]);
/** Right, down */
const L = line([0, 0], [100, 0], [100, 60]);

describe("bend", () => {
  it("takes the corner next to an end along, so the line stays at right angles", () => {
    expect(bend(Z, { x: -10, y: 7 }, { x: 0, y: 0 })).toEqual(line([-10, 7], [50, 7], [50, 80], [200, 80]));
    expect(bend(Z, { x: 0, y: 0 }, { x: 5, y: -20 })).toEqual(line([0, 0], [50, 0], [50, 60], [205, 60]));
    expect(bend(L, { x: 3, y: 4 }, { x: 5, y: 6 })).toEqual(line([3, 4], [105, 4], [105, 66]));
    for (const points of [Z, L, line([0, 0], [0, 40], [70, 40], [70, 90], [10, 90])]) expect(right(bend(points, { x: 11, y: -7 }, { x: -13, y: 17 }))).toBe(true);
  });

  it("puts a step into a straight line when one end moves off it", () => {
    expect(bend(line([0, 0], [90, 0]), { x: 0, y: 0 }, { x: 10, y: 6 })).toEqual(line([0, 0], [50, 0], [50, 6], [100, 6]));
    expect(bend(line([0, 0], [0, 40]), { x: -4, y: 0 }, { x: 0, y: 0 })).toEqual(line([-4, 0], [-4, 20], [0, 20], [0, 40]));
    expect(bend(line([0, 0], [90, 0]), { x: 5, y: 0 }, { x: 10, y: 0 })).toEqual(line([5, 0], [100, 0]));
  });

  it("moves a line as it is when both ends move alike, and leaves the one it was given", () => {
    const before = structuredClone(Z);
    const straight = line([0, 0], [90, 0]);
    expect(bend(straight, { x: 4, y: 9 }, { x: 4, y: 9 })).toEqual(line([4, 9], [94, 9]));
    bend(Z, { x: 1, y: 1 }, { x: 1, y: 1 });
    expect(Z).toEqual(before);
  });
});

describe("match", () => {
  const routes = [Z, L, line([0, 0], [90, 0]), line([0, 0], [0, 40], [70, 40], [70, 90], [10, 90]), line([5, 5], [5, 60], [90, 60]), line([0, 0], [0, 80]), pad(Z, 6)];

  it("keeps both lines as they are, with the same corners", () => {
    for (const from of routes) for (const to of routes) {
      const [p, q] = match(from, to);
      expect(p.length).toBe(q.length);
      expect([p[0], p[p.length - 1], q[0], q[q.length - 1]]).toEqual([from[0], from[from.length - 1], to[0], to[to.length - 1]]);
      expect([length(p), length(q)]).toEqual([length(from), length(to)]);
    }
  });

  it("is at right angles all the way from one to the other", () => {
    for (const from of routes) for (const to of routes) {
      const [p, q] = match(from, to);
      for (const k of [0, 0.3, 0.75, 1]) expect(right(p.map((c, i) => ({ x: Math.round((c.x + (q[i].x - c.x) * k) * 1e6), y: Math.round((c.y + (q[i].y - c.y) * k) * 1e6) })))).toBe(true);
    }
  });
});

describe("turns", () => {
  it("tells routes apart that have as many corners", () => {
    expect([turns(Z), turns(L), turns(line([0, 0], [0, 10], [20, 10], [20, 30]))]).toEqual(["hvh", "hv", "vhv"]);
  });
});

describe("pad", () => {
  it("adds corners in the middle of the longest stretch without changing the line", () => {
    const more = pad(Z, 6);
    expect(more).toEqual(line([0, 0], [50, 0], [50, 80], [125, 80], [125, 80], [200, 80]));
    expect(length(more)).toBe(length(Z));
  });

  it("gives a line with enough corners back as it is", () => {
    expect(pad(Z, 4)).toEqual(Z);
    expect(pad(Z, 2)).toEqual(Z);
  });
});

describe("part", () => {
  it("is as long as the share of the line it is asked for, from its start", () => {
    for (const share of [0, 0.1, 0.25, 0.5, 0.9, 1]) {
      const p = part(Z, share);
      expect(p[0]).toEqual(Z[0]);
      expect(length(p)).toBeCloseTo(length(Z) * share, 6);
      expect(right(p)).toBe(true);
    }
    expect(part(Z, 0.25)).toEqual(line([0, 0], [50, 0], [50, 20]));
  });

  it("is the whole line past its end, and nothing before its start", () => {
    expect(part(Z, 1.2)).toEqual(Z);
    expect(length(part(Z, -0.2))).toBe(0);
  });
});

describe("locate and along", () => {
  it("find a point of the line again", () => {
    for (const p of line([20, 0], [50, 30], [120, 80], [200, 80])) expect(along(Z, locate(Z, p))).toEqual(p);
  });

  it("take the nearest place for a point beside the line", () => {
    expect(along(Z, locate(Z, { x: 60, y: 40 }))).toEqual({ x: 50, y: 40 });
    expect(along(Z, locate(Z, { x: 999, y: 90 }))).toEqual({ x: 200, y: 80 });
  });

  it("keep their place on a line that was bent", () => {
    const spot = locate(Z, { x: 125, y: 80 });
    expect(along(bend(Z, { x: 0, y: 0 }, { x: 40, y: 10 }), spot)).toEqual({ x: 145, y: 90 });
  });

  it("do not trip over a stretch without a length", () => {
    const padded = pad(line([0, 0], [100, 0]), 4);
    expect(along(padded, locate(padded, { x: 75, y: 0 }))).toEqual({ x: 75, y: 0 });
  });
});
