import { describe, expect, it } from "vitest";
import type { FlowPoint } from "./model.ts";
import { type RouteArea, type RouteBox, portOf, routeLinks, routeMore } from "./route.ts";

const box = (x: number, y: number, more: Partial<RouteBox> = {}): RouteBox => ({ x, y, w: 120, h: 48, ...more });
const link = (from: number, to: number) => ({ from, to });

const isPort = (b: RouteBox, p: FlowPoint) => [0, 1, 2, 3].some((side) => portOf(b, side).x === p.x && portOf(b, side).y === p.y);
/** Whether a stretch of the line runs through the inside of a shape */
const crosses = (line: readonly FlowPoint[], b: RouteBox) =>
  line.slice(1).some((q, i) => {
    const p = line[i];
    return Math.max(p.x, q.x) > b.x - b.w / 2 && Math.min(p.x, q.x) < b.x + b.w / 2 && Math.max(p.y, q.y) > b.y - b.h / 2 && Math.min(p.y, q.y) < b.y + b.h / 2;
  });
const straight = (line: readonly FlowPoint[]) => line.slice(1).every((q, i) => (q.x === line[i].x) !== (q.y === line[i].y));
/** Every line at right angles, from the middle of a side to the middle of a side, through no shape */
const sound = (boxes: readonly RouteBox[], links: readonly { from: number; to: number }[], lines: readonly FlowPoint[][]) => {
  lines.forEach((line, i) => {
    const about = JSON.stringify([links[i], line]);
    expect(straight(line), about).toBe(true);
    expect([isPort(boxes[links[i].from], line[0]), isPort(boxes[links[i].to], line[line.length - 1])], about).toEqual([true, true]);
    expect(boxes.filter((b) => crosses(line, b)), about).toEqual([]);
  });
};
/** Draw, and check what is true of every drawing */
const draw = (boxes: RouteBox[], links: { from: number; to: number }[], down = false, areas: RouteArea[] = []) => {
  const lines = routeLinks(boxes, links, areas, down);
  sound(boxes, links, lines);
  return lines;
};

describe("routeLinks", () => {
  it("joins shapes with one middle line straight, whatever their sizes", () => {
    expect(draw([box(0, 0), box(300, 0, { w: 168, h: 72 })], [link(0, 1)])).toEqual([[{ x: 60, y: 0 }, { x: 216, y: 0 }]]);
    expect(draw([box(0, 0), box(0, 200, { w: 168 })], [link(0, 1)], true)).toEqual([[{ x: 0, y: 24 }, { x: 0, y: 176 }]]);
  });

  it("turns once in the middle of the gap when they do not line up", () => {
    expect(draw([box(0, 0), box(300, 120)], [link(0, 1)])).toEqual([[{ x: 60, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 120 }, { x: 240, y: 120 }]]);
  });

  it("goes around a shape in the way", () => {
    const [line] = draw([box(0, 0), box(200, 0), box(400, 0)], [link(0, 2)]);
    expect(line.length).toBeGreaterThan(2);
  });

  it("goes around shapes that touch: between them there is no room for a line", () => {
    for (const other of [box(120, 0), box(-120, 0), box(0, 48), box(0, -48)]) {
      for (const down of [false, true]) {
        const [line] = draw([box(0, 0), other], [link(0, 1)], down);
        expect(line.length, JSON.stringify([other, down])).toBeGreaterThan(2);
      }
    }
  });

  it("leaves the routes it is given alone, and leads the others around them", () => {
    const boxes = [box(0, 0), box(300, 0), box(0, 200), box(300, 200)];
    const links = [link(0, 1), link(2, 3), link(0, 3)];
    const kept = [{ x: 60, y: 0 }, { x: 60, y: -50 }, { x: 240, y: -50 }, { x: 240, y: 0 }];
    const lines = routeLinks(boxes, links, [], false, [kept]);
    expect(lines[0]).toBe(kept);
    sound(boxes, links.slice(1), lines.slice(1));
  });

  it("finds a way between shapes on every side, in both directions", () => {
    const grid = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => box((i % 3) * 180 + (i % 2) * 12, Math.floor(i / 3) * 108, { choice: i % 4 === 0 }));
    const links = grid.flatMap((_, i) => [link(i, (i + 1) % 9), link(i, (i + 4) % 9), link((i + 5) % 9, i)]);
    for (const down of [false, true]) draw(grid, links, down);
  });

  it("takes connections that leave one shape out by one line, unless it is a choice", () => {
    const starts = (choice: boolean) => new Set(draw([box(0, 0, { choice }), box(300, -96), box(300, 96)], [link(0, 1), link(0, 2)]).map((l) => JSON.stringify(l[0]))).size;
    expect(starts(false)).toBe(1);
    expect(starts(true)).toBe(2);
  });

  it("draws the way there and the way back apart", () => {
    for (const down of [false, true]) {
      const [there, back] = draw([box(0, 0), down ? box(0, 160) : box(260, 0)], [link(0, 1), link(1, 0)], down);
      expect(there).toHaveLength(2);
      expect([back[0], back[back.length - 1]]).not.toContainEqual(there[0]);
      expect([back[0], back[back.length - 1]]).not.toContainEqual(there[1]);
    }
  });

  it("gives every connection between the same two shapes a way of its own", () => {
    for (const down of [false, true])
      for (const count of [2, 3]) {
        const lines = draw([box(0, 0), down ? box(0, 160) : box(260, 0)], Array.from({ length: count }, () => link(0, 1)), down);
        expect(lines[0]).toHaveLength(2);
        expect(new Set(lines.map((l) => JSON.stringify(l[0]))).size, JSON.stringify(lines)).toBe(count);
        expect(new Set(lines.map((l) => JSON.stringify(l[l.length - 1]))).size, JSON.stringify(lines)).toBe(count);
      }
  });

  it("leads a shape back to itself around a corner, and a second time around another", () => {
    for (const down of [false, true]) {
      const [first, second] = draw([box(0, 0)], [link(0, 0), link(0, 0)], down);
      expect(first).toHaveLength(5);
      expect([second[0], second[4]]).not.toContainEqual(first[0]);
      expect([second[0], second[4]]).not.toContainEqual(first[4]);
    }
  });

  it("leads a shape back to itself where no other shape stands", () => {
    // Right below, and then right above as well
    const near = [box(84, 60, { w: 24 }), box(84, -60, { w: 24 })];
    for (const down of [false, true]) for (const others of [near.slice(0, 1), near]) draw([box(0, 0), ...others], [link(0, 0)], down);
  });

  it("still joins shapes that stand on each other, at right angles", () => {
    for (const [x, y] of [[0, 0], [12, 12], [60, 0], [0, -36]]) {
      const [line] = routeLinks([box(0, 0), box(x, y)], [link(0, 1)], [], false);
      expect(line.length, `${x},${y}`).toBeGreaterThan(1);
      expect(line.slice(1).every((q, i) => q.x === line[i].x || q.y === line[i].y), JSON.stringify(line)).toBe(true);
    }
  });

  it("does not run through the name of a service", () => {
    const boxes = [box(0, 0), box(0, 200)];
    const area: RouteArea = { l: -78, t: 134, r: 78, b: 242, name: { w: 120, h: 36 }, shapes: new Set([1]) };
    const name: RouteBox = { x: area.l + 60, y: area.t + 18, w: 120, h: 36 };
    expect(crosses(draw(boxes, [link(0, 1)], true)[0], name)).toBe(true);
    expect(crosses(draw(boxes, [link(0, 1)], true, [area])[0], name)).toBe(false);
  });

  it("changes nothing at other shapes when one moves on free ground", () => {
    const links = [link(0, 1), link(1, 2), link(3, 4)];
    const before = draw([box(0, 0), box(200, 0), box(400, 60), box(0, 300), box(200, 300)], links);
    const after = draw([box(0, 0), box(200, 0), box(400, 60), box(0, 300), box(240, 360)], links);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[2]).not.toEqual(before[2]);
  });

  it("draws the same lines every time", () => {
    const boxes = [box(0, 0, { choice: true }), box(200, 12), box(400, 96), box(200, 180)];
    const links = [link(0, 1), link(1, 2), link(0, 3), link(3, 2), link(2, 0), link(0, 1)];
    expect(draw(boxes, links)).toEqual(draw(boxes, links));
  });
});

describe("routeMore", () => {
  it("finds the line of one more connection over the ones that are there", () => {
    const boxes = [box(0, 0), box(260, 0), box(520, 0)];
    const links = [link(0, 1), link(1, 2)];
    const lines = draw(boxes, links);
    for (const more of [link(0, 2), link(0, 1), link(2, 0), link(1, 1)]) {
      const line = routeMore(boxes, links, lines, [], more, false);
      sound(boxes, [...links, more], [...lines, line]);
      expect(lines).not.toContainEqual(line);
    }
  });
});
