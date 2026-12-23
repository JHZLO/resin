import { readFileSync } from "node:fs";
import { join } from "node:path";
import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { sansW } from "../svg.ts";
import { type Direction, LABEL_HALF, labelWidth, layoutFlow } from "./geometry.ts";
import { compileFlow } from "./index.ts";
import type { FlowPoint } from "./model.ts";
import { type FlowScene, type SceneLine, flowScene, lineKeys, routeTo } from "./scene.ts";

const elk = new ELK();
const DIRECTIONS: readonly Direction[] = ["right", "down"];
const EXAMPLE = readFileSync(join(import.meta.dirname, "../../examples/checkout.flow"), "utf8");

const sceneOf = async (source: string, direction: Direction = "right"): Promise<FlowScene> => {
  const { model, diagnostics } = compileFlow(source);
  expect(model, JSON.stringify(diagnostics)).not.toBeNull();
  return flowScene(model!, await layoutFlow(model!, elk, direction), direction);
};

/** Around a middle, like a shape */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Rect, b: Rect) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
const stretches = (l: SceneLine) => l.points.slice(1).map((q, i) => [l.points[i], q] as const);
/** A stretch as a rectangle without a width */
const thin = ([p, q]: readonly [FlowPoint, FlowPoint]): Rect => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) });
const labelBox = (l: SceneLine): Rect => ({ x: l.at.x, y: l.at.y, w: labelWidth(l.label!), h: 2 * LABEL_HALF });
const labelled = (scene: FlowScene) => scene.lines.filter((l) => l.label);
/** Whether a label stands in a stretch of its own line that runs the way it says */
const onLine = (l: SceneLine) => stretches(l).some((s) => (s[0].y === s[1].y) === l.at.horizontal && Math.abs(thin(s).x - l.at.x) <= thin(s).w / 2 && Math.abs(thin(s).y - l.at.y) <= thin(s).h / 2);

const FLOWS: Record<string, string> = {
  checkout: EXAMPLE,
  "a loop, itself and a shortcut": 'start a\nstep b\nchoice c\nstep d\nend e\na -> b\nb -> c\nc -> b "again, please"\nc -> d "yes"\nd -> d "until it is done"\nd -> e\na -> e "skip"',
  "one hub": `choice hub "Which one?"\n${[1, 2, 3, 4, 5].map((i) => `step s${i}\nhub -> s${i} "answer ${i}"`).join("\n")}`,
  "more than one connection": 'step a\nchoice b\nstep c\na -> b "first"\na -> b "second"\na ~> b "third"\nb -> a "back"\nb -> c "yes"\nb -> c "no"\nb -> b "one"\nb -> b "two"',
  "services that lead back": 'service s "Where it starts" {\n  start a\n  end z\n}\nservice t {\n  step b\n  store c\n}\nstep d\na -> b "go"\nb ~> c "saved"\nb -> d\nd -> z "finished"',
};

describe("flowScene", () => {
  for (const direction of DIRECTIONS)
    describe.each(Object.keys(FLOWS))(`%s, ${direction}`, (name) => {
      it("draws connectors at right angles, from side to side, through no shape", async () => {
        const scene = await sceneOf(FLOWS[name], direction);
        const shape = new Map(scene.shapes.map((s) => [s.name, s]));
        const sides = (n: string) => {
          const { x, y, w, h } = shape.get(n)!;
          return [{ x: x + w / 2, y }, { x: x - w / 2, y }, { x, y: y + h / 2 }, { x, y: y - h / 2 }];
        };
        for (const l of scene.lines) {
          expect(sides(l.from), l.key).toContainEqual(l.points[0]);
          expect(sides(l.to), l.key).toContainEqual(l.points[l.points.length - 1]);
          for (const s of stretches(l)) {
            expect((s[0].x === s[1].x) !== (s[0].y === s[1].y), l.key).toBe(true);
            expect(scene.shapes.filter((o) => overlap(thin(s), o)).map((o) => o.name), l.key).toEqual([]);
          }
        }
      });

      it("puts what an arrow says in its line, clear of the shapes and of other labels", async () => {
        const scene = await sceneOf(FLOWS[name], direction);
        const labels = labelled(scene);
        labels.forEach((l, i) => {
          expect(onLine(l), l.key).toBe(true);
          expect(scene.shapes.filter((s) => overlap(labelBox(l), s)).map((s) => s.name), l.key).toEqual([]);
          expect(labels.slice(i + 1).filter((o) => overlap(labelBox(l), labelBox(o))).map((o) => o.key), l.key).toEqual([]);
        });
      });

      it("draws an area around the shapes of a service, and around no other shape", async () => {
        const scene = await sceneOf(FLOWS[name], direction);
        for (const a of scene.areas) {
          const area = { x: a.x + a.w / 2, y: a.y + a.h / 2, w: a.w, h: a.h };
          expect(scene.shapes.filter((s) => overlap(area, s)).map((s) => s.name)).toEqual(scene.shapes.filter((s) => s.service === a.name).map((s) => s.name));
          for (const s of scene.shapes.filter((s) => s.service === a.name)) {
            expect(Math.min(s.x - s.w / 2 - a.x, a.x + a.w - s.x - s.w / 2, a.y + a.h - s.y - s.h / 2), s.name).toBeGreaterThan(0);
            // The name stands above them
            expect(s.y - s.h / 2 - a.y, s.name).toBeGreaterThan(27);
          }
          expect(scene.areas.filter((b) => b !== a && overlap(area, { x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h }))).toEqual([]);
        }
      });

      it("knows how much room all of it takes", async () => {
        const { shapes, lines, areas, bounds, ...rest } = await sceneOf(FLOWS[name], direction);
        expect(rest).toEqual({});
        const parts: Rect[] = [...shapes, ...areas.map((a) => ({ x: a.x + a.w / 2, y: a.y + a.h / 2, w: a.w, h: a.h })), ...lines.flatMap((l) => stretches(l).map(thin)), ...lines.filter((l) => l.label).map(labelBox)];
        const edge = (side: (r: Rect) => number, pick: (...v: number[]) => number) => pick(...parts.map(side));
        expect([bounds.x, bounds.y, bounds.x + bounds.w, bounds.y + bounds.h]).toEqual([
          edge((r) => r.x - r.w / 2, Math.min), edge((r) => r.y - r.h / 2, Math.min), edge((r) => r.x + r.w / 2, Math.max), edge((r) => r.y + r.h / 2, Math.max),
        ].map((v) => expect.closeTo(v, 6)));
      });
    });

  it("does not run a connector through the name of a service", async () => {
    for (const direction of DIRECTIONS) {
      const scene = await sceneOf(EXAMPLE, direction);
      for (const a of scene.areas) {
        const w = 16 + sansW(a.name, 13) + (a.description ? 8 + sansW(a.description, 12) : 0);
        const name = { x: a.x + w / 2, y: a.y + 22, w, h: 14 };
        expect(scene.lines.filter((l) => stretches(l).some((s) => overlap(thin(s), name))).map((l) => l.key), a.name).toEqual([]);
      }
    }
  });

  it("leaves out the area of a service without shapes, and has no size when there is nothing", async () => {
    expect((await sceneOf("service s {\n}\nstep a")).areas).toEqual([]);
    expect(await sceneOf("")).toEqual({ shapes: [], lines: [], areas: [], bounds: { x: 0, y: 0, w: 0, h: 0 } });
  });

  it("tells apart the connections between the same two shapes", async () => {
    const { lines } = await sceneOf(FLOWS["more than one connection"]);
    expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
    expect(new Set(lines.map((l) => JSON.stringify(l.points))).size).toBe(lines.length);
  });
});

describe("where a label stands", () => {
  const one = async (source: string, label: string, direction: Direction = "right") => {
    const scene = await sceneOf(source, direction);
    const line = scene.lines.find((l) => l.label === label)!;
    return { scene, line, on: scene.shapes.filter((s) => overlap(labelBox(line), s)).map((s) => s.name) };
  };

  it("moves along the line past a shape beside it", async () => {
    const { line, on } = await one('step a\nstep b\nstep c\na -> b "order confirmed"\nlayout {\n  a 0,0\n  b 0,600\n  c 100,300\n}', "order confirmed", "down");
    expect(line.points).toHaveLength(2);
    expect(line.at.x).toBe(0);
    expect(on).toEqual([]);
  });

  it("rather stands on a line two connectors share than on a shape", async () => {
    const { line, on } = await one('store a\nstep b\nstep c\na -> c\na -> b "retry"\nlayout {\n  a 156,84\n  b 72,204\n  c 156,360\n}', "retry", "down");
    expect(on).toEqual([]);
    expect(onLine(line)).toBe(true);
  });

  it("stays in its line when there are more connections than ways", async () => {
    const { lines } = await sceneOf(`step a\nstep b\n${[1, 2, 3, 4, 5, 6].map((i) => `a -> b "way ${i}"`).join("\n")}\n${[1, 2, 3, 4, 5, 6].map((i) => `a -> a "turn ${i}"`).join("\n")}`);
    expect(lines.filter((l) => !onLine(l)).map((l) => l.key)).toEqual([]);
  });
});

describe("routeTo", () => {
  it("leads a new connection to a shape, or to a place without one", async () => {
    const scene = await sceneOf(EXAMPLE);
    const cart = scene.shapes.find((s) => s.name === "cart")!;
    const free = { x: cart.x, y: cart.y + 400 };
    expect(routeTo(scene, "cart", { ...free, w: 0, h: 0 }, "right").at(-1)).toEqual(free);
    expect(routeTo(scene, free, "cart", "right")[0]).toEqual(free);
    const taken = scene.lines.map((l) => l.points);
    expect(taken).not.toContainEqual(routeTo(scene, "cart", "place", "right"));
  });

  it("leaves out the connection it stands in for", async () => {
    const scene = await sceneOf("step a\nstep b\na -> b");
    expect(routeTo(scene, "a", "b", "right", scene.lines[0].key)).toEqual(scene.lines[0].points);
    expect(routeTo(scene, "a", "b", "right")).not.toEqual(scene.lines[0].points);
  });
});

describe("lineKeys", () => {
  it("tells connections between the same two shapes apart, in the order of the document", () => {
    const keys = lineKeys([{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "a", to: "b" }]);
    expect(keys).toEqual(['["a","b"]0', '["b","a"]0', '["a","b"]1']);
  });

  it("names what a scene keeps while the shapes of other connectors move", async () => {
    const { model } = compileFlow(EXAMPLE);
    const at = await layoutFlow(model!, elk, "right");
    const before = flowScene(model!, at, "right");
    const kept = new Map(before.lines.filter((l) => l.from !== "retry" && l.to !== "retry").map((l) => [l.key, l.points]));
    const { x, y } = at.get("retry")!;
    const after = flowScene(model!, new Map([...at, ["retry", { x: x + 60, y: y + 96 }]]), "right", kept);
    for (const l of after.lines) if (kept.has(l.key)) expect(l.points).toBe(kept.get(l.key));
    expect(after.lines.filter((l) => !kept.has(l.key)).map((l) => l.points)).not.toEqual(before.lines.filter((l) => !kept.has(l.key)).map((l) => l.points));
  });
});
