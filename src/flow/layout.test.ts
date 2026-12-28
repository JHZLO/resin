import { readFileSync } from "node:fs";
import { join } from "node:path";
import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { type ElkLike, sansW } from "../svg.ts";
import type { NodeKind } from "./ast.ts";
import { type Direction, FONT, LINE, STEP, beside, labelWidth, layoutFlow, placeFlow, sizeOf, wrap } from "./geometry.ts";
import { NODE_KINDS, compileFlow } from "./index.ts";
import type { FlowModel, FlowPoint } from "./model.ts";

const elk = new ELK();
/** For a flow with positions of its own: asking for a layout is a mistake */
const noElk: ElkLike = { layout: () => Promise.reject(new Error("ELK was asked")) };
const DIRECTIONS: readonly Direction[] = ["right", "down"];
const EXAMPLE = readFileSync(join(import.meta.dirname, "../../examples/checkout.flow"), "utf8");

const modelOf = (source: string): FlowModel => {
  const r = compileFlow(source);
  expect(r.model, JSON.stringify(r.diagnostics)).not.toBeNull();
  return r.model!;
};
const boxes = (model: FlowModel, at: ReadonlyMap<string, FlowPoint>) => model.shapes.map((s) => ({ name: s.name, ...at.get(s.name)!, ...sizeOf(s) }));
/** Pairs of shapes with less than `room` between them */
const tooClose = (model: FlowModel, at: ReadonlyMap<string, FlowPoint>, room = 0): string[] => {
  const all = boxes(model, at);
  return all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + room && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + room).map((b) => `${a.name} ${b.name}`));
};

const TEXTS = ["ok", "Charge the card", "Payment accepted?", "Ask for another card and wait until it is there", "결제를 확정하고 주문서를 보낸다", "a_name_without_any_space_that_is_too_long"];

describe("sizeOf", () => {
  it("is as wide as a whole number of grid steps on both sides of the middle", () => {
    for (const kind of NODE_KINDS) for (const label of TEXTS) expect(sizeOf({ kind, label }).w % (2 * STEP), `${kind} ${label}`).toBe(0);
  });

  it("holds what the shape says, also between the slanted sides of a choice", () => {
    for (const kind of NODE_KINDS)
      for (const label of TEXTS) {
        const { w, h, lines } = sizeOf({ kind, label });
        const [tw, th] = [Math.max(...lines.map((l) => sansW(l, FONT))), lines.length * LINE];
        if (kind === "choice") expect(tw / w + th / h, `${kind} ${label}`).toBeLessThan(1);
        else expect([tw < w, th < h], `${kind} ${label}`).toEqual([true, true]);
      }
  });

  it("grows down, not across, with a long text", () => {
    const size = (kind: NodeKind, label: string) => sizeOf({ kind, label });
    expect(size("step", TEXTS[3]).h).toBeGreaterThan(size("step", "ok").h);
    expect(size("step", `${TEXTS[3]} ${TEXTS[3]}`).w).toBeLessThanOrEqual(size("step", "w".repeat(60)).w);
  });
});

describe("wrap", () => {
  it("breaks at spaces, and inside a word only when it is wider than a line", () => {
    expect(wrap("Payment  accepted? ", 116)).toEqual(["Payment", "accepted?"]);
    expect(wrap("ok then", 116)).toEqual(["ok then"]);
    const lines = wrap(`see ${TEXTS[5]} now`, 116);
    expect(lines.join("").replaceAll(" ", "")).toBe(`see${TEXTS[5]}now`);
    expect(lines.every((l) => sansW(l, FONT) <= 116)).toBe(true);
  });

  it("gives a wide script the room it takes", () => {
    expect(wrap("결제확정", 30)).toEqual(["결제", "확정"]);
    expect(wrap("abcd", 30)).toEqual(["abcd"]);
  });
});

/** Flows that differ in what makes a layout hard: loops, services, islands, many ways out */
const FLOWS: Record<string, string> = {
  checkout: EXAMPLE,
  "a loop and a shortcut": 'start a\nstep b\nchoice c\nstep d\nend e\na -> b\nb -> c\nc -> b "again, please"\nc -> d "yes"\nd -> e\na -> e',
  "parts that are not connected": 'start a\nstep b "Two lines of text in a step"\nstore c\nchoice d\na -> b\nc -> c',
  "one hub": `choice hub "Which one?"\n${[1, 2, 3, 4, 5, 6].map((i) => `step s${i}\nhub -> s${i} "answer ${i}"`).join("\n")}`,
  "services that lead back": 'service s {\n  start a\n  end z\n}\nservice t {\n  step b\n  store c\n}\nservice empty {\n}\nstep d\na -> b\nb ~> c "saved"\nb -> d\nd -> z',
};

describe("layoutFlow without a layout block", () => {
  for (const direction of DIRECTIONS)
    it.each(Object.keys(FLOWS))(`gives every shape free ground on the grid: %s, ${direction}`, async (name) => {
      const model = modelOf(FLOWS[name]);
      const at = await layoutFlow(model, elk, direction);
      expect([...at.keys()].sort()).toEqual(model.shapes.map((s) => s.name).sort());
      for (const [shape, p] of at) expect([Math.abs(p.x % STEP), Math.abs(p.y % STEP)], shape).toEqual([0, 0]);
      expect(tooClose(model, at, STEP)).toEqual([]);
    });

  it("reads along the direction, with a chain on one middle line", async () => {
    const model = modelOf('start a\nchoice b "Two lines of text"\nstore c\nstep d\na -> b\nb -> c\nc -> d');
    const right = [...(await layoutFlow(model, elk, "right")).values()];
    const down = [...(await layoutFlow(model, elk, "down")).values()];
    for (let i = 1; i < 4; i++) {
      expect(right[i].x).toBeGreaterThan(right[i - 1].x);
      expect(down[i].y).toBeGreaterThan(down[i - 1].y);
    }
    expect(new Set(right.map((p) => p.y)).size).toBe(1);
    expect(new Set(down.map((p) => p.x)).size).toBe(1);
  });

  it("leaves room for what an arrow says, whichever shape is written first", async () => {
    const label = "a long answer, all of it on the arrow";
    for (const shapes of ["step a\nstep b", "step b\nstep a", "service s {\n  step a\n  step b\n}", "service s {\n  step b\n  step a\n}", "service s {\n  step b\n}\nstep a"]) {
      const [a, b] = boxes(modelOf(`${shapes}\na -> b "${label}"`), await layoutFlow(modelOf(`${shapes}\na -> b "${label}"`), elk, "right"));
      expect(Math.abs(a.x - b.x) - (a.w + b.w) / 2, shapes).toBeGreaterThan(labelWidth({ label }));
    }
  });

  it("makes room for a long label only at the layer that needs it", async () => {
    const flow = (label: string) => modelOf('step a\nstep b\nstep c\nstep d\na -> b\nb -> c "' + label + '"\nc -> d');
    const gaps = async (label: string) => {
      const [a, b, c, d] = [...(await layoutFlow(flow(label), elk, "right")).values()];
      return [b.x - a.x, d.x - c.x];
    };
    expect(await gaps("ready for collection")).toEqual(await gaps(""));
    expect(await gaps("order accepted for manual processing unless an earlier reply has already been sent to the customer")).toEqual(await gaps(""));
  });

  it("does not spread the shapes for what a connection says that leads back around them", async () => {
    const flow = (label: string) => modelOf(`step a\nstep b\nstep c\na -> b\nb -> c\nc -> a ${label}`);
    expect(await layoutFlow(flow('"start all over again from here"'), elk, "right")).toEqual(await layoutFlow(flow(""), elk, "right"));
  });

  it("runs along the direction in whatever order the shapes are written", async () => {
    for (const source of [
      "step c\nstep b\nstart a\na -> b\nb -> c",
      "step c\nservice x { step b }\nservice y { start a }\na -> b\nb -> c",
      // The flow enters the loop at b, so only c -> b leads back
      "step c\nstep b\nstart a\na -> b\nb -> c\nc -> b",
    ]) {
      const at = await layoutFlow(modelOf(source), elk, "right");
      expect([...at].sort(([, p], [, q]) => p.x - q.x).map(([name]) => name), source).toEqual(["a", "b", "c"]);
    }
  });

  it("is the same every time", async () => {
    for (const direction of DIRECTIONS)
      for (const source of Object.values(FLOWS)) expect(await layoutFlow(modelOf(source), new ELK(), direction)).toEqual(await layoutFlow(modelOf(source), elk, direction));
  });

  it("has nothing to place in an empty document", async () => {
    expect((await layoutFlow(modelOf(""), elk, "right")).size).toBe(0);
  });
});

describe("a layout by hand", () => {
  const HAND = "step a\nstep b\nstep c\na -> b\nb -> c\n";

  it("keeps every position as it is written, on the grid or not, in both directions", async () => {
    const model = modelOf(`${HAND}layout {\n  a 7,-13\n  b 7,-13\n  c 600,1\n}`);
    for (const direction of DIRECTIONS) expect(Object.fromEntries(await layoutFlow(model, noElk, direction))).toEqual({ a: { x: 7, y: -13 }, b: { x: 7, y: -13 }, c: { x: 600, y: 1 } });
  });

  it("puts a shape without a position one step past the one that leads to it", () => {
    const model = modelOf(`${HAND}layout {\n  a 0,0\n}`);
    const right = placeFlow(model, "right");
    expect([right.get("b")!.y, right.get("c")!.y]).toEqual([0, 0]);
    expect(right.get("b")!.x).toBeGreaterThan(0);
    expect(right.get("c")!.x).toBeGreaterThan(right.get("b")!.x);
    const down = placeFlow(model, "down");
    expect([down.get("b")!.x, down.get("c")!.x]).toEqual([0, 0]);
    expect(down.get("b")!.y).toBeGreaterThan(0);
  });

  it("starts beyond both versions even when the board shows only the smaller one", () => {
    const model = modelOf('- choice a "Has the customer confirmed the order and paid for it?"\n+ step a "Check"\nlayout {\n  a 0,0\n}');
    const { change, ...current } = model.shapes[0];
    const next = { kind: "step", label: "" } as const;
    const at = placeFlow(model, "down");
    for (const side of ["right", "down"] as const) {
      const point = beside(model, at, next, current, side);
      const old = sizeOf(change!.was!);
      if (side === "right") expect(point.x).toBeGreaterThan((old.w + sizeOf(next).w) / 2);
      else expect(point.y).toBeGreaterThan((old.h + sizeOf(next).h) / 2);
    }
  });

  it("steps aside when that place is taken", () => {
    const free = placeFlow(modelOf(`${HAND}layout {\n  a 0,0\n}`), "right").get("b")!;
    const model = modelOf(`${HAND}layout {\n  a 0,0\n  c ${free.x},${free.y}\n}`);
    const at = placeFlow(model, "right");
    expect(at.get("b")!.x).toBe(free.x);
    expect(tooClose(model, at, STEP)).toEqual([]);
  });

  it("starts an area that has a size with the first shape of its service", () => {
    const at = (shapes: string) => Object.fromEntries(placeFlow(modelOf(`step far\nservice s {\n  step a\n  step b\n}\nfar -> a\na -> b\nlayout {\n  service s 594,-90 480,240\n  far 0,0\n${shapes}}`), "right"));
    const { a, b } = at("");
    // Its top left corner, and then on from there
    expect([a, b]).toEqual([{ x: 672, y: -24 }, { x: expect.any(Number), y: -24 }]);
    expect(b.x).toBeGreaterThan(a.x);
    expect(at("  b 900,0\n").a.x).toBeLessThan(594);
  });

  it("finds free ground on the grid for shapes nothing leads to, and for all of them", () => {
    for (const layout of ["layout {\n}", "layout {\n  place 5,5\n  book 400,-90\n}"])
      for (const direction of DIRECTIONS) {
        const model = modelOf(`${EXAMPLE}\n${layout}`);
        const at = placeFlow(model, direction);
        expect(at.size).toBe(model.shapes.length);
        expect(tooClose(model, at, STEP)).toEqual([]);
        for (const s of model.shapes) if (!s.at) expect([Math.abs(at.get(s.name)!.x % STEP), Math.abs(at.get(s.name)!.y % STEP)], s.name).toEqual([0, 0]);
      }
  });

  it("goes to the side it is asked for", () => {
    const model = modelOf("step a\nlayout {\n  a 0,0\n}");
    const at = placeFlow(model, "right");
    const next = (side: Parameters<typeof beside>[4]) => beside(model, at, { kind: "step", label: "" }, model.shapes[0], side);
    expect([next("right").x > 0, next("left").x < 0, next("down").y > 0, next("up").y < 0]).toEqual([true, true, true, true]);
    expect([next("right").y, next("left").y, next("down").x, next("up").x]).toEqual([0, 0, 0, 0]);
  });
});
