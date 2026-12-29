import { readFileSync } from "node:fs";
import { join } from "node:path";
import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { place } from "./edit.ts";
import { serviceWidth } from "./geometry.ts";
import { type Direction, type FlowPoint, type FlowView, compileFlow, toFlowSvg } from "./index.ts";
import { hasLanes, inLanes, layoutLanes } from "./lanes.ts";
import type { FlowScene } from "./scene.ts";

const elk = new ELK();
const example = (name: string) => readFileSync(join(import.meta.dirname, "../../examples", name), "utf8");
const compile = (source: string) => {
  const { model, diagnostics } = compileFlow(source);
  expect(model, JSON.stringify(diagnostics)).not.toBeNull();
  return model!;
};
const draw = async (source: string, direction: Direction = "down", view?: FlowView) => (await toFlowSvg(compile(source), elk, { lanes: true, direction, view })).scene;
const by = (scene: FlowScene) => new Map(scene.shapes.map((s) => [s.name, s]));
const BOTH: Direction[] = ["down", "right"];

const MONTH = `service partner "Whoever is paid, and reads the statement" {
  step open "Read the statement"
  step object "Object to it"
  end paid "Money is there"
}
service settlement {
  start collect "Add up the month"
  choice match "Do the amounts match?"
  step close "Close the month"
  store ledger "statements"
}
service finance {
  step review "Look for the difference"
  step approve "Approve the payment"
}
service bank { step transfer "Send the money" }

collect -> open "statement"
open -> match
match -> close "yes"
match -> object "no"
object -> review
review -> collect "add up again"
close -> ledger
close ~> approve "month closed"
approve -> transfer
transfer -> paid
`;

/** Where two lines that do not begin at the same place cross */
function crossings(a: readonly FlowPoint[], b: readonly FlowPoint[]): number {
  let n = 0;
  for (const [i, q] of a.slice(1).entries()) for (const [j, s] of b.slice(1).entries()) {
    const [p, r] = [a[i], b[j]];
    if ((p.y === q.y) === (r.y === s.y)) continue;
    const [h, v] = p.y === q.y ? [[p, q], [r, s]] : [[r, s], [p, q]];
    if (v[0].x > Math.min(h[0].x, h[1].x) && v[0].x < Math.max(h[0].x, h[1].x) && h[0].y > Math.min(v[0].y, v[1].y) && h[0].y < Math.max(v[0].y, v[1].y)) n++;
  }
  return n;
}

describe("a flow in lanes", () => {
  it.each(BOTH)("has equally long lanes in the order of the services, read %s", async (direction) => {
    const { areas } = await draw(MONTH, direction);
    const down = direction === "down";
    const lanes = areas.map((a) => (down ? { name: a.name, from: a.x, to: a.x + a.w, start: a.y, end: a.y + a.h } : { name: a.name, from: a.y, to: a.y + a.h, start: a.x, end: a.x + a.w })).sort((a, b) => a.from - b.from);
    expect(lanes.map((l) => l.name)).toEqual(["partner", "settlement", "finance", "bank"]);
    expect(new Set(lanes.map((l) => `${l.start} ${l.end}`)).size).toBe(1);
    expect(lanes.slice(1).map((l, i) => l.from - lanes[i].to)).toEqual([12, 12, 12]);
    for (const a of areas) expect(a.w, a.name).toBeGreaterThanOrEqual(serviceWidth(a.name, a.description));
  });

  it.each(BOTH)("has every shape in the lane of its service, on the grid and apart from the others, read %s", async (direction) => {
    for (const source of [MONTH, example("checkout.flow"), example("refund.flow")]) {
      const { shapes, areas } = await draw(source, direction);
      for (const s of shapes) {
        expect([Math.abs(s.x % 12), Math.abs(s.y % 12)], s.name).toEqual([0, 0]);
        const lane = areas.find((a) => a.name === s.service)!;
        // Below the heading
        expect(s.x - s.w / 2 >= lane.x + 18 && s.x + s.w / 2 <= lane.x + lane.w - 18 && s.y - s.h / 2 >= lane.y + 42 && s.y + s.h / 2 <= lane.y + lane.h - 18, s.name).toBe(true);
        for (const o of shapes) if (o !== s) expect(Math.abs(o.x - s.x) >= (o.w + s.w) / 2 + 36 || Math.abs(o.y - s.y) >= (o.h + s.h) / 2 + 36, `${s.name} and ${o.name}`).toBe(true);
      }
    }
  });

  it.each(BOTH)("runs forward, except where a loop closes, read %s", async (direction) => {
    const scene = await draw(MONTH, direction);
    const at = by(scene);
    const along = (name: string) => (direction === "down" ? at.get(name)!.y : at.get(name)!.x);
    expect(scene.lines.filter((l) => along(l.to) <= along(l.from)).map((l) => `${l.from} ${l.to}`)).toEqual(["review collect"]);
  });

  it.each(BOTH)("lets the good answer go straight on, and no two answers of a choice cross, read %s", async (direction) => {
    const scene = await draw(MONTH, direction);
    const at = by(scene);
    const across = (name: string) => (direction === "down" ? at.get(name)!.x : at.get(name)!.y);
    expect(across("close")).toBe(across("match"));
    // The answers are told in the other order, and lead to lanes on both sides
    const one = await draw(`service a {\n start go\n choice which\n step stop\n step on }\ngo -> which\nwhich -> stop "no"\nwhich -> on "yes"`, direction);
    expect(by(one).get("on")![direction === "down" ? "x" : "y"]).toBe(by(one).get("which")![direction === "down" ? "x" : "y"]);
    // The answers lead to lanes on both sides, or to where the flow has come from
    const three = `service a { step left }\nservice b {\n start go\n choice which\n step on }\nservice c { step late }\ngo -> which\nwhich -> late "later"\nwhich -> left "no"\nwhich -> on "yes"`;
    const back = `service a {\n step ask\n step again }\nservice b {\n start go\n choice which\n step on }\ngo -> ask\nask -> which\nwhich -> on "yes"\nwhich -> again "no"`;
    for (const drawn of [scene, one, await draw(three, direction), await draw(back, direction), await draw(example("checkout.flow"), direction)]) {
      for (const a of drawn.lines) for (const b of drawn.lines) if (a !== b && a.from === b.from) expect(crossings(a.points, b.points), `${a.from}: ${a.label}, ${b.label}`).toBe(0);
    }
  });

  it("puts shapes of one lane at the same moment beside each other", async () => {
    const at = by(await draw("service a {\n start go\n step one\n step two\n end done }\ngo -> one\ngo -> two\none -> done\ntwo -> done"));
    expect(at.get("one")!.y).toBe(at.get("two")!.y);
    expect(at.get("one")!.x).not.toBe(at.get("two")!.x);
  });

  it("has shapes outside every service at the side where the flow meets them, without a lane", async () => {
    const scene = await draw("start user\nservice a { step one }\nservice b { step two }\nend mail\nuser -> one\none -> two\ntwo -> mail");
    const at = by(scene);
    const [first, last] = [...scene.areas].sort((a, b) => a.x - b.x);
    expect(scene.areas.map((a) => a.name).sort()).toEqual(["a", "b"]);
    expect(at.get("user")!.x + at.get("user")!.w / 2).toBeLessThan(first.x);
    expect(at.get("mail")!.x - at.get("mail")!.w / 2).toBeGreaterThan(last.x + last.w);
  });

  it.each(BOTH)("keeps the card of a folded service in its place between the lanes, read %s", async (direction) => {
    const { scene } = await toFlowSvg(compile(MONTH), elk, { lanes: true, direction, fold: ["settlement", "bank"] });
    const across = (box: { x: number; y: number }) => (direction === "down" ? box.x : box.y);
    const [partner, finance] = ["partner", "finance"].map((name) => scene.areas.find((a) => a.name === name)!);
    const [settlement, bank] = ["settlement", "bank"].map((name) => scene.shapes.find((s) => s.card?.service === name)!);
    expect(scene.areas.map((a) => a.name)).toEqual(["partner", "finance"]);
    expect([partner, settlement, finance, bank].map(across)).toEqual([partner, settlement, finance, bank].map(across).sort((a, b) => a - b));
    // Without an open service there are no lanes
    const cards = async (lanes: boolean) => (await toFlowSvg(compile(MONTH), elk, { lanes, direction, fold: ["partner", "settlement", "finance", "bank"] })).svg;
    expect(await cards(true)).toBe(await cards(false));
  });

  it("is drawn as before without the option, and without a service", async () => {
    const plain = compile("start a\nend b\na -> b");
    expect(hasLanes(plain)).toBe(false);
    expect((await toFlowSvg(plain, elk, { lanes: true })).svg).toBe((await toFlowSvg(plain, elk)).svg);
    const month = compile(MONTH);
    expect((await toFlowSvg(month, elk, { lanes: false })).svg).toBe((await toFlowSvg(month, elk)).svg);
    expect((await toFlowSvg(month, elk)).scene.lanes).toBeUndefined();
  });
});

describe("a plan in lanes", () => {
  const PLAN = `service shop {
  start order "Order placed"
- step charge "Charge the card"
}
service payments {
+ step charge "Charge the card"
  end done "Paid"
}
service legacy {
- step gateway "Call the gateway"
}
order -> charge
- charge -> gateway
- gateway -> done
+ charge -> done
`;
  it("keeps every shape and lane where it is, whatever version is shown", async () => {
    const whole = await draw(PLAN, "down", "changes");
    for (const view of ["as-is", "to-be"] as const) {
      const one = await draw(PLAN, "down", view);
      for (const s of one.shapes) expect([s.x, s.y], s.name).toEqual([by(whole).get(s.name)!.x, by(whole).get(s.name)!.y]);
      for (const a of one.areas) expect([a.x, a.y, a.w, a.h], a.name).toEqual(((w) => [w.x, w.y, w.w, w.h])(whole.areas.find((o) => o.name === a.name)!));
    }
  });

  it("shows the lanes of each version, and says where a shape was that has moved to another one", async () => {
    const services = (scene: FlowScene) => scene.areas.map((a) => a.name).sort();
    const asIs = await draw(PLAN, "down", "as-is");
    expect(services(asIs)).toEqual(["legacy", "payments", "shop"]);
    expect(by(asIs).get("charge")).toMatchObject({ service: "shop", away: true, lines: ["Charge the card"], move: { text: "In shop" } });
    expect(services(await draw(PLAN, "down", "to-be"))).toEqual(["payments", "shop"]);
    const both = await draw(PLAN, "down", "both");
    expect(both.areas).toHaveLength(5);
    const lane = (name: string) => both.areas.find((a) => a.name.startsWith(name))!;
    expect(lane("shop").w).toBe(asIs.areas.find((a) => a.name === "shop")!.w);
  });

  it("keeps a lane as it is when its only shape moves to another one", async () => {
    const plan = `service desk { - step check "Check it" }\nservice orders { start order "Order" }\nservice robot { + step check "Check it" }\norder -> check`;
    const whole = await draw(plan);
    const asIs = await draw(plan, "down", "as-is");
    const size = (scene: FlowScene, name: string) => (({ x, w }) => ({ x, w }))(scene.areas.find((a) => a.name === name)!);
    expect(whole.areas.map((a) => a.name).sort()).toEqual(["desk", "orders", "robot"]);
    expect(asIs.areas.map((a) => a.name).sort()).toEqual(["desk", "orders"]);
    expect(size(asIs, "desk").x + size(asIs, "desk").w + 12).toBe(size(asIs, "orders").x);
    expect(size(asIs, "orders")).toEqual(size(whole, "orders"));
  });
});

describe("lanes that a drag has written down", () => {
  it.each(BOTH)("are drawn as they were, read %s", async (direction) => {
    for (const source of [MONTH, example("checkout.flow")]) {
      const { at, areas } = layoutLanes(compile(source), direction);
      const written = place(source, at, areas);
      expect(compile(written).placed).toBe(true);
      expect((await toFlowSvg(compile(written), elk, { lanes: true, direction })).svg).toBe((await toFlowSvg(compile(source), elk, { lanes: true, direction })).svg);
    }
  });

  it("keep their places when the flow is read another way", () => {
    const { at, areas } = layoutLanes(compile(MONTH), "down");
    const model = compile(place(MONTH, at, areas));
    const again = layoutLanes(model, "right");
    expect(again.at).toEqual(at);
    expect(inLanes(model, again.areas).services.map((s) => s.area)).toEqual([...areas.values()]);
  });
});
