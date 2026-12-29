import { readFileSync } from "node:fs";
import { join } from "node:path";
import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { sansW } from "../svg.ts";
import { type Direction, LINE, labelSize, layoutFlow } from "./geometry.ts";
import { compileFlow } from "./index.ts";
import type { FlowPoint } from "./model.ts";
import { AS_IS, FLOW_VIEWS, type FlowScene, type FlowView, LEGEND, type SceneLine, changeOrder, flowScene, halfOf, lineKeys, ownName, routeTo, shifted, standOf, viewScene } from "./scene.ts";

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
const labelBox = (l: SceneLine): Rect => ({ x: l.at.x, y: l.at.y, ...labelSize(l) });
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

it("reads changes along the chosen direction, including arrows, ties and a loop", () => {
  const source = ["%% Orders", "service shop { + end done }", "service desk { - step `check it` }", "+ start cart", "+ cart -> done", "- `check it` -> `check it`"].join("\r\n");
  const { model, diagnostics } = compileFlow(source);
  expect(model, JSON.stringify(diagnostics)).not.toBeNull();
  const changes = [...model!.shapes, ...model!.connections];
  const at = new Map([["cart", { x: 0, y: 0 }], ["done", { x: 240, y: 0 }], ["check it", { x: 0, y: 120 }]]);
  const read = (direction: Direction) => changeOrder(changes, at, direction).map((p) => "name" in p ? p.name : `${p.from} to ${p.to}`);
  expect(read("right")).toEqual(["cart", "check it", "check it to check it", "cart to done", "done"]);
  expect(read("down")).toEqual(["cart", "cart to done", "done", "check it", "check it to check it"]);
  expect(changes[0]).toBe(model!.shapes[0]);
});

describe("flowScene", () => {
  for (const direction of DIRECTIONS)
    describe.each(Object.keys(FLOWS))(`%s, ${direction}`, (name) => {
      it("draws connectors at right angles, from side to side, through no shape", async () => {
        const scene = await sceneOf(FLOWS[name], direction);
        const shape = new Map(scene.shapes.map((s) => [s.name, s]));
        const meets = (n: string, p: FlowPoint) => {
          const { x, y, w, h, kind } = shape.get(n)!;
          const [across, along] = [Math.abs(p.x - x) / (w / 2), Math.abs(p.y - y) / (h / 2)];
          // The middle of a side, or a little off it on the outline
          return across + along === 1 || (kind === "choice" ? Math.abs(across + along - 1) < 0.1 : Math.max(across, along) === 1);
        };
        for (const l of scene.lines) {
          expect(meets(l.from, l.points[0]), l.key).toBe(true);
          expect(meets(l.to, l.points[l.points.length - 1]), l.key).toBe(true);
          for (const s of stretches(l)) {
            expect((s[0].x === s[1].x) !== (s[0].y === s[1].y), l.key).toBe(true);
            // Off its tips a choice is narrower than its box
            const solid = scene.shapes.map((o) => (o.kind === "choice" && [l.from, l.to].includes(o.name) ? { ...o, w: o.w / 2, h: o.h / 2 } : o));
            expect(solid.filter((o) => overlap(thin(s), o)).map((o) => o.name), l.key).toEqual([]);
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
        expect(rest).toEqual({ titles: [], legend: [] });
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
    expect(await sceneOf("")).toEqual({ shapes: [], lines: [], areas: [], titles: [], legend: [], bounds: { x: 0, y: 0, w: 0, h: 0 } });
  });

  it("gives an area the size it was given, and never less than its shapes need", async () => {
    const areas = async (size: string, shapes = "  step a\n") => (await sceneOf(`service s {\n${shapes}}\nstep far\nlayout {\n${size}  a 0,0\n  far 1200,0\n}`)).areas.map(({ x, y, w, h }) => [x, y, w, h]);
    const close = [-78, -66, 156, 108];
    expect(await areas("")).toEqual([close]);
    expect(await areas("  service s -78,-66 12,12\n")).toEqual([close]);
    expect(await areas("  service s -200,-100 400,300\n")).toEqual([[-200, -100, 400, 300]]);
    // To the left of the shape: it reaches over to it
    expect(await areas("  service s -200,-30 24,24\n")).toEqual([[-200, -66, 278, 108]]);
  });

  it("draws an area with a size also without a shape in it", async () => {
    const { areas, bounds } = await sceneOf("service s {\n}\nlayout {\n  service s -12,24 240,120\n}");
    expect(areas).toHaveLength(1);
    expect(bounds).toEqual({ x: -12, y: 24, w: 240, h: 120 });
  });

  it("keeps different colors, dashes and changes apart at either end", async () => {
    for (const source of [
      'start a\nchoice b\nend c\nend d\nstore e\na -> b\nb -> c "yes"\nb -> d "no"\na ~> e',
      'start a\n- step b\nstep c\na -> b\nb -> c\n+ a -> c',
      'choice a\nstep b\nend c\nend d\n+ step e\na -> b\na -> c "yes"\n+ a -> d "yes"\n+ a -> e "no"',
      'step a\nstep b\nstore c\na -> b\na ~> c\nlayout {\n  a 0,0\n  b 300,0\n  c 300,180\n}',
    ]) {
      for (const direction of DIRECTIONS) {
        const { lines } = await sceneOf(source, direction);
        for (const [i, l] of lines.entries()) for (const other of lines.slice(i + 1)) {
          if (l.outcome === other.outcome && l.change === other.change && l.async === other.async) continue;
          if (l.from === other.from) expect(l.points[0], l.key).not.toEqual(other.points[0]);
          if (l.to === other.to) expect(l.points.at(-1), l.key).not.toEqual(other.points.at(-1));
        }
      }
    }
  });

  it("leaves a fifth connection visible when a step has no free side", async () => {
    const source = 'start a\n- step b\n- step c "Notify"\n+ step c "Send\\na message"\n+ store log\nchoice q\nend z\na -> b\nb -> c\n+ a -> c\n- c -> q "mail"\n+ c -> q "phone"\n+ c ~> log\nq -> z "yes"\nq -> c "no"';
    for (const direction of DIRECTIONS) {
      const { lines } = await sceneOf(source, direction);
      const ends = lines.flatMap((l) => l.to === "c" ? [l.points.at(-1)!] : l.from === "c" ? [l.points[0]] : []);
      expect(new Set(ends.map((p) => JSON.stringify(p))).size).toBe(5);
    }
  });

  it("keeps the answer straight ahead straight, when a nearer one turns off", async () => {
    const { model } = compileFlow(`start asked "Refund asked"
choice ok "Within 30 days?"
service desk {
- step approve "Wait for the manager"
- step pay "Transfer it by hand"
}
service payments {
+ step pay "Refund the card"
}
end refused "Refused"
asked -> ok
ok -> refused "no"
- ok -> approve "yes"
- approve -> pay
+ ok -> pay "yes"`);
    const { lines } = viewScene(model!, await layoutFlow(model!, new ELK(), "right"), "right", "to-be");
    expect(lines.find((l) => l.to === "pay")!.points).toHaveLength(2);
  });

  it("finds a place for words however far out the shapes stand", async () => {
    const { model } = compileFlow('step a\nstep b\na -> b "sent"\nlayout {\n  a 100000000000000000000,0\n  b 100000000000000000000,10\n}');
    expect(flowScene(model!, await layoutFlow(model!, new ELK(), "right"), "right").lines).toHaveLength(1);
  });

  it("gives a loop ends of its own beside the other connections of its shape", async () => {
    for (const kind of ["start", "step", "choice", "store"]) for (const direction of DIRECTIONS) {
      const { lines } = await sceneOf(`step a\n${kind} b\nstore log\nend z\na -> b\nb ~> log\nb -> z "yes"\nb -> b "no"`, direction);
      const loop = lines.find((l) => l.from === l.to)!;
      const others = lines.filter((l) => l !== loop).flatMap((l) => [l.points[0], l.points.at(-1)!]);
      for (const end of [loop.points[0], loop.points.at(-1)!]) expect(others, `${kind} ${direction}`).not.toContainEqual(end);
    }
  });

  it("turns a loop farther out when a line passes close to its shape", async () => {
    const { lines } = await sceneOf('start asked "Refund asked"\nstore log\nend done\nstep pay\nstep send\nasked -> log "yes"\nasked -> done\nlog ~> pay\nasked -> send "yes"\nsend -> send\ndone -> pay "yes"\ndone -> log\nlayout {\n  asked 12,12\n  log 288,12\n  done 528,0\n  pay 24,192\n  send 276,192\n}');
    const loop = lines.find((l) => l.from === l.to)!;
    const passing = lines.find((l) => l.from === "done" && l.to === "pay")!;
    const low = (l: SceneLine) => Math.max(...l.points.map((p) => p.y));
    expect(low(loop)).not.toBe(low(passing));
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

  it("moves a label clear of a nearby connector even when their lines never meet", async () => {
    const { scene, line } = await one('step a\nstep b\nstep c\nstep d\na -> b "amount due after the refund"\nc -> d\nlayout {\n  a 0,0\n  b 0,600\n  c 84,180\n  d 84,420\n}', "amount due after the refund", "down");
    expect(onLine(line)).toBe(true);
    expect(stretches(scene.lines[1]).some((s) => overlap(thin(s), labelBox(line)))).toBe(false);
  });

  it("keeps a long retry label by its loop instead of the step that leads to it", async () => {
    const label = "check the order again after 30 seconds";
    const { line, scene } = await one(`start a\nstep b\nstep c\na -> b\nb -> b "${label}"\nb -> c`, label, "down");
    expect(onLine(line)).toBe(true);
    expect(stretches(scene.lines[0]).some((s) => overlap(thin(s), labelBox(line)))).toBe(false);
  });

  it("rather stands on a line two connectors share than on a shape", async () => {
    const { line, on } = await one('store a\nstep b\nstep c\na -> c\na -> b "retry"\nlayout {\n  a 156,84\n  b 72,204\n  c 156,360\n}', "retry", "down");
    expect(on).toEqual([]);
    expect(onLine(line)).toBe(true);
  });

  it("keeps the badge of a removed arrow on the arrow, also on a short one", async () => {
    for (const gap of [12, 24, 36, 60]) {
      const { lines } = await sceneOf(`step a\nstep b\nstep c\n- a -> b\n+ a -> c\nb -> c\nlayout {\n  a 0,0\n  b 0,${48 + gap}\n  c 0,${2 * (48 + gap)}\n}`, "down");
      expect(onLine(lines[0]), `${gap}`).toBe(true);
    }
    // With room for it, it is clear of the shapes and of the other lines
    const { shapes, lines } = await sceneOf('- choice a\nstep b\nchoice c\nstep d\nchoice e\n- a -> d\n- a -> e\n- a -> c "yes"');
    for (const l of lines.filter((l) => !l.label)) {
      const badge = { ...l.at, w: 16, h: 16 };
      expect(onLine(l)).toBe(true);
      for (const s of shapes) expect(overlap(badge, s), s.name).toBe(false);
      for (const other of lines) if (other !== l) for (const s of stretches(other)) expect(overlap(badge, thin(s)), other.key).toBe(false);
    }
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
    // As different from the others as the one it stands in for
    const plan = await sceneOf("choice a\nstep b\n- end c\n- c -> a\nb -> a");
    expect(routeTo(plan, "c", "a", "right", plan.lines[0].key).at(-1)).not.toEqual(plan.lines[1].points.at(-1));
    const said = await sceneOf('choice a\nend b\nchoice c\nb -> c\na -> b "no"');
    expect(routeTo(said, "a", "c", "right", said.lines[1].key).at(-1)).not.toEqual(said.lines[0].points.at(-1));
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

describe("the views of a flow with two versions", () => {
  const SOURCE = 'service s {\n  start  a  "Begin"\n- step   b  "By hand"\n+ step   b  "By card"\n}\n- step c\n+ store d\na -> b\n- b -> c "after a week"\nb -> c\n+ b ~> d "at once"\n- a -> b "old"\n+ a -> b "new"';
  const views = async (source: string, direction: Direction = "right") => {
    const { model } = compileFlow(source);
    const at = await layoutFlow(model!, elk, direction);
    return Object.fromEntries(FLOW_VIEWS.map((view) => [view, viewScene(model!, at, direction, view)])) as Record<FlowView, FlowScene>;
  };
  const shapesOf = (scene: FlowScene) => scene.shapes.map((s) => [s.name, s.lines.join(" "), s.was.join(" "), s.change, s.gone]);
  const linesOf = (scene: FlowScene) => scene.lines.map((l) => [`${l.from}>${l.to}`, l.label, l.was, l.change, l.gone]);

  it("leaves room for the old choice in every view, also beside a shape placed by hand", async () => {
    const flow = 'start a\n- choice b "Is this the same order as the one on the card statement and has the amount been confirmed?"\n+ step b "Check"\nstep c\nstep d\nend e\na -> b\na -> c\na -> d\nb -> e\nc -> e\nd -> e';
    for (const direction of DIRECTIONS)
      for (const layout of ["", "\nlayout {\n  b 7,-13\n}"]) {
        const all = await views(flow + layout, direction);
        if (layout) expect(all.changes.shapes.find((s) => s.name === "b")).toMatchObject({ x: 7, y: -13 });
        for (const scene of Object.values(all)) {
          for (const s of scene.shapes) {
            const place = all.changes.shapes.find((t) => t.name === ownName(s.name))!;
            expect(shifted(s, standOf(scene, halfOf(s.name)), -1)).toMatchObject({ x: place.x, y: place.y });
            expect(scene.shapes.filter((t) => t !== s && overlap(s, t)).map((t) => t.name), s.name).toEqual([]);
          }
        }
      }
  });

  it("draws one version as a flow of its own", async () => {
    const all = await views(SOURCE);
    expect(shapesOf(all["as-is"])).toEqual([["a", "Begin", "", null, false], ["b", "By hand", "", null, false], ["c", "c", "", null, false]]);
    expect(shapesOf(all["to-be"])).toEqual([["a", "Begin", "", null, false], ["b", "By card", "", null, false], ["d", "d", "", null, false]]);
    expect(linesOf(all["to-be"])).toEqual([["a>b", null, null, null, false], ["b>d", "at once", null, null, false], ["a>b", "new", null, null, false]]);
  });

  it("draws both over each other, with what was there before", async () => {
    const { changes } = await views(SOURCE);
    expect(shapesOf(changes)).toEqual([["a", "Begin", "", null, false], ["b", "By card", "By hand", "changed", false], ["c", "c", "", "removed", true], ["d", "d", "", "added", false]]);
    expect(linesOf(changes)).toEqual([["a>b", null, null, null, false], ["b>c", "after a week", null, "removed", true], ["b>c", null, null, "removed", true], ["b>d", "at once", null, "added", false], ["a>b", "new", "old", "changed", false]]);
    // A changed shape has room for both texts
    const [one, two] = ["a", "b"].map((name) => changes.shapes.find((s) => s.name === name)!);
    expect(two.h - one.h).toBe(LINE + 8);
    for (const l of changes.lines.filter((l) => l.label)) expect(onLine(l), l.key).toBe(true);
  });

  it("puts the two next to each other, each as it is, with every shape in the same place of its own", async () => {
    for (const direction of DIRECTIONS) {
      const { both, changes } = await views(SOURCE, direction);
      expect(both.titles.map((t) => t.text)).toEqual(["As is", "To be"]);
      expect(new Set(both.shapes.map((s) => s.name)).size).toBe(6);
      expect(new Set(both.lines.map((l) => l.key)).size).toBe(both.lines.length);
      expect(both.shapes.map((s) => [s.lines[0], s.change, s.gone])).toEqual([["Begin", null, false], ["By hand", "changed", false], ["c", "removed", false], ["Begin", null, false], ["By card", "changed", false], ["d", "added", false]]);
      const [asIs, toBe] = [both.shapes.slice(0, 3), both.shapes.slice(3)];
      const place = (name: string) => changes.shapes.find((s) => s.name === name)!;
      const off = { x: toBe[0].x - asIs[0].x, y: toBe[0].y - asIs[0].y };
      expect([off.x % 24, off.y % 24, Math.min(off.x, off.y)]).toEqual([0, 0, 0]);
      for (const s of asIs) expect([s.x, s.y]).toEqual([place(s.name.split("\n")[0]).x, place(s.name.split("\n")[0]).y]);
      for (const s of toBe) expect([s.x - off.x, s.y - off.y]).toEqual([place(s.name).x, place(s.name).y]);
      expect(asIs.some((s) => toBe.some((t) => overlap(s, t)))).toBe(false);
      for (const { x, y, w, h } of both.shapes) {
        expect(Math.min(x - w / 2 - both.bounds.x, y - h / 2 - both.bounds.y)).toBeGreaterThanOrEqual(0);
        expect(Math.min(both.bounds.x + both.bounds.w - x - w / 2, both.bounds.y + both.bounds.h - y - h / 2)).toBeGreaterThanOrEqual(0);
      }
      for (const t of both.titles) expect(both.shapes.filter((s) => overlap(s, { x: t.x + 25, y: t.y - 6, w: 50, h: 16 }))).toEqual([]);
    }
  });

  it("lists what the colors mean once, under all that is drawn, and only those of shapes in the view", async () => {
    const colors = '\ncolors {\n  teal "By a job"\n  red "Late"\n  blue "By hand"\n  b blue\n  c red\n  d teal\n}';
    for (const direction of DIRECTIONS) {
      const [plain, all] = [await views(SOURCE, direction), await views(SOURCE + colors, direction)];
      expect(FLOW_VIEWS.map((v) => all[v].legend.map((m) => m.color))).toEqual([["red", "blue"], ["teal", "blue"], ["teal", "red", "blue"], ["teal", "red", "blue"]]);
      for (const view of FLOW_VIEWS) {
        const [{ bounds: before }, { bounds, legend, lines, shapes }] = [plain[view], all[view]];
        // The flowchart is drawn as without it
        expect([shapes.map((s) => [s.x, s.y]), lines]).toEqual([plain[view].shapes.map((s) => [s.x, s.y]), plain[view].lines]);
        expect(legend.map((m) => m.y)).toEqual(legend.map(() => before.y + before.h + LEGEND.top));
        expect([legend[0].x, bounds.x, bounds.y]).toEqual([before.x, before.x, before.y]);
        expect(bounds.y + bounds.h).toBe(legend[0].y + LINE);
      }
    }
  });

  it("wraps the list where the drawing ends, and a long meaning in its own lines", async () => {
    const long = "Somebody at the front desk looks at the parcel and decides what to do with it";
    const { bounds, legend, shapes } = await sceneOf(`step a\nstep b\nstep c\ncolors {\n  red "${long}"\n  blue "By hand"\n  teal "By a job"\n  a red\n  b blue\n  c teal\n}`, "down");
    expect(Math.max(...shapes.map((s) => s.x + s.w / 2))).toBeGreaterThan(bounds.x + bounds.w - 240);
    expect(legend[0].lines.length).toBeGreaterThan(1);
    expect(legend[0].lines.join(" ")).toBe(long);
    expect(legend[1]).toMatchObject({ x: bounds.x, y: legend[0].y + legend[0].lines.length * LINE + LEGEND.row });
    expect(legend[2]).toMatchObject({ y: legend[1].y });
    expect(legend[2].x).toBeGreaterThan(legend[1].x + LEGEND.words + sansW("By hand", LEGEND.font));
    for (const m of legend) for (const line of m.lines) expect(m.x + LEGEND.words + sansW(line, LEGEND.font)).toBeLessThanOrEqual(bounds.x + bounds.w);
  });

  it("draws the smaller of two areas over the larger one, in whatever order they are written", async () => {
    const { areas } = await sceneOf("service small {\n  step a\n}\nservice large {\n  step b\n}\nlayout {\n  service large -200,-150 700,400\n  a 0,0\n  b 300,0\n}");
    expect(areas.map((a) => a.name)).toEqual(["large", "small"]);
  });

  it("puts the area of each version where that version is", async () => {
    const size = "\nlayout {\n  service s -300,-300 900,900\n}";
    const { both, changes } = await views(SOURCE + size);
    const [asIs, toBe] = both.areas;
    expect([asIs.w, toBe.w]).toEqual([900, 900]);
    const off = toBe.x - asIs.x;
    expect(off + toBe.y - asIs.y).toBeGreaterThanOrEqual(900);
    expect(asIs.given).toEqual(changes.areas[0].given);
    expect(toBe.given).toEqual({ ...asIs.given, x: asIs.given!.x + off, y: asIs.given!.y + toBe.y - asIs.y });
  });

  it("leaves the half that is edited where it is, and moves the other one only to make room", async () => {
    for (const direction of DIRECTIONS) {
      const { model } = compileFlow(SOURCE);
      const at = await layoutFlow(model!, elk, direction);
      const before = viewScene(model!, at, direction, "both");
      const far = new Map([...at, ["b", { x: at.get("b")!.x + 480, y: at.get("b")!.y + 480 }]]);
      const held = (positions: typeof at, half: string | null, kept?: Map<string, FlowPoint[]>) => viewScene(model!, positions, direction, "both", kept, { halves: before.halves, half });
      const middles = (scene: FlowScene, half: string) => scene.shapes.filter((s) => halfOf(s.name) === half).map((s) => [s.name, s.x - standOf(before, half).x, s.y - standOf(before, half).y]);
      const inText = (positions: typeof at, scene: FlowScene, half: string) => middles(scene, half).map(([name]) => [name, positions.get(ownName(String(name)))!.x, positions.get(ownName(String(name)))!.y]);
      for (const half of ["", AS_IS]) {
        const after = held(far, half);
        expect(middles(after, half)).toEqual(inText(far, after, half));
        const [asIs, toBe] = [AS_IS, ""].map((h) => after.shapes.filter((s) => halfOf(s.name) === h));
        expect(asIs.some((s) => toBe.some((t) => overlap(s, t)))).toBe(false);
        // It still stands on the same side, on the grid
        const off = shifted(after.halves!.toBe, after.halves!.asIs, -1);
        expect([off.x % 24, off.y % 24, Math.min(off.x, off.y)]).toEqual([0, 0, 0]);
        expect(off.x > 0).toBe(before.halves!.toBe.x > 0);
        // With room enough nothing moves
        expect(held(at, half)).toEqual(before);
      }
      // Under the hand neither does, and connectors that are kept stay on their way
      const dragged = held(far, null, new Map(before.lines.map((l) => [l.key, l.points])));
      expect(dragged.halves).toEqual(before.halves);
      expect(dragged.lines.map((l) => l.points)).toEqual(before.lines.map((l) => l.points));
    }
  });

  it("is the same drawing in every view but `both` without a mark", async () => {
    const all = await views(EXAMPLE);
    expect(all.changes).toEqual(all["as-is"]);
    expect(all.changes).toEqual(all["to-be"]);
    expect(all.both.shapes).toHaveLength(2 * all.changes.shapes.length);
    expect((await views("")).both).toEqual((await views("")).changes);
  });
});
