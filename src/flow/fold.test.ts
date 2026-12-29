import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { flowVersion } from "./diff.ts";
import { FLOW_VIEWS, type FlowModel, compileFlow, foldFlow, toFlowSvg } from "./index.ts";

const elk = new ELK();
const model = (source: string): FlowModel => {
  const r = compileFlow(source);
  expect(r.model, JSON.stringify(r.diagnostics)).not.toBeNull();
  return r.model!;
};
const all = (m: FlowModel) => m.services.map((s) => s.name);
const folded = (source: string, names?: string[]) => {
  const m = model(source);
  return foldFlow(m, names ?? all(m));
};
const shapes = (m: FlowModel) => m.shapes.map((s) => (s.card ? `[${s.card.service} ${s.card.count}]` : s.name));
const lines = (m: FlowModel) => m.connections.map((c) => `${c.from.replaceAll(/service |`/g, "")} ${c.async ? "~>" : "->"} ${c.to.replaceAll(/service |`/g, "")}${c.outcome ? ` ${c.outcome}` : ""}${c.label === null ? "" : `: ${c.label}`}`);
const marks = (m: FlowModel) => [...m.shapes, ...m.connections].flatMap((x) => (x.change ? [[x.change.kind, x.change.details]] : []));

const SHOP = `start visit "Opens the shop"
service orders "Order service" {
  step    cart  "Fill the cart"
  choice  stock "In stock?"
}
service payments {
  step   pay    "Take the money"
  store  ledger "Ledger"
}
end done

visit -> cart
cart  -> stock
stock -> pay pass
stock -> done fail "Sold out"
pay   -> ledger
pay   -> done
`;

describe("services folded to one card each", () => {
  it("puts a card in the place of the shapes, and keeps only the arrows that leave a service", () => {
    const m = folded(SHOP);
    expect(shapes(m)).toEqual(["visit", "[orders 2]", "[payments 2]", "done"]);
    expect(m.shapes[1].card).toEqual({ service: "orders", description: "Order service", count: 2 });
    expect(lines(m)).toEqual(["visit -> orders", "orders -> payments pass", "orders -> done fail: Sold out", "payments -> done"]);
  });

  it("folds only the services named, and leaves the others as they are", () => {
    const m = folded(SHOP, ["payments", "gone"]);
    expect(shapes(m)).toEqual(["visit", "cart", "stock", "[payments 2]", "done"]);
    expect(lines(m)).toEqual(["visit -> cart", "cart -> stock", "stock -> payments pass", "stock -> done fail: Sold out", "payments -> done"]);
  });

  it("gives each half of an arrow that a moved shape takes apart the line of its own version", () => {
    const m = folded("service shop {\n  start order\n  - step pack\n}\nservice depot {\n  + step pack\n}\nend done\norder -> pack\n- pack -> done\n+ pack -> done\n");
    expect(m.connections.filter((c) => c.to === "done").map((c) => [c.change?.kind, c.index, c.asIsIndex])).toEqual([["removed", 1, undefined], ["added", 2, undefined]]);
  });

  it("gives back the same model when there is nothing to fold", () => {
    const m = model(SHOP);
    expect(foldFlow(m, [])).toBe(m);
    expect(foldFlow(m, ["gone", "constructor"])).toBe(m);
    const plain = model("step a\nstep b\na -> b");
    expect(foldFlow(plain, ["a"])).toBe(plain);
  });

  it("lays a folded flow out anew, and the whole flow stays where the document puts it", () => {
    const m = model("service s {\n  step a\n  step b\n}\nstep c\na -> b\nb -> c\nlayout {\n  a  0,0\n  b  0,120\n  c  300,0\n}\n");
    const before = structuredClone(m);
    const f = foldFlow(m, ["s"]);
    expect([f.placed, f.shapes.map((s) => s.at)]).toEqual([false, [null, null]]);
    expect(m).toEqual(before);
    expect(m.placed).toBe(true);
  });

  it("keeps a way back between two services, and an arrow of a shape outside to itself, but not one inside a card", () => {
    const m = folded("service a {\n  step x\n}\nservice b {\n  step y\n}\nstep z\nx -> y\ny -> x\nx -> x \"again\"\nz -> z \"retry\"\nz -> x");
    expect(lines(m)).toEqual(["a -> b", "b -> a", "z -> z: retry", "z -> a"]);
  });

  it("makes a card of a service without shapes only when it has a size of its own, and only among others", () => {
    const text = "service a {\n  step x\n}\nservice empty {\n}\nservice sized {\n}\nlayout {\n  x  0,0\n  service sized  300,0 200,120\n}\n";
    expect(shapes(folded(text))).toEqual(["[a 1]", "[sized 0]"]);
    expect(shapes(folded(text, ["a"]))).toEqual(["[a 1]", "[sized 0]"]);
    const m = model(text);
    expect(foldFlow(m, ["sized", "empty"])).toBe(m);
  });

  describe("joins the arrows between the same two ends", () => {
    const joined = (...arrows: string[]) => lines(folded(`service a {\n  step p\n  step q\n  step r\n  step s\n  step t\n}\nstep z\n${arrows.join("\n")}`));

    it("as far as they mean the same: what waits, what does not and each answer stay apart", () => {
      expect(joined("p -> z", "q -> z", "r ~> z", "s ~> z")).toEqual(["a -> z", "a ~> z"]);
      expect(joined("p -> z pass", "q -> z fail", "r -> z pass")).toEqual(["a -> z pass", "a -> z fail"]);
    });

    it("saying what each says once, and how many more there are when it does not fit on a line", () => {
      expect(joined('p -> z "paid"', 'q -> z "paid"')).toEqual(["a -> z: paid"]);
      expect(joined('p -> z "paid"', 'q -> z "sent"')).toEqual(["a -> z: paid / sent"]);
      expect(joined('p -> z "paid"', "q -> z", "r -> z")).toEqual(["a -> z: paid and 2 more"]);
      expect(joined('p -> z "the order is paid"', 'q -> z "the parcel is sent"', 'r -> z "the bill is printed"', 's -> z "the parcel is sent"')).toEqual(["a -> z: the order is paid and 3 more"]);
    });

    it("keeping the answer that one of them has in its words", () => {
      const [line] = folded('service a {\n  choice p\n  choice q\n}\nstep z\np -> z "yes"\nq -> z "Yes, in time"').connections;
      expect([line.outcome, line.label]).toEqual(["pass", "yes / Yes, in time"]);
    });
  });
});

const PLAN = `service orders {
  step  cart  "Fill the cart"
}
service mail {
  step  send  "Send the bill"
- step  post  "Print and post it"
+ step  log   "Note it down"
}
service fax {
- step  dial
}
service app {
+ step  push
}
step  end1

cart -> send
- send -> post
+ send -> log
- cart -> dial
+ cart -> push
- post -> end1 "by hand"
+ log -> end1 "at once"
`;

describe("a folded flow with two versions", () => {
  it("marks a card for what differs in its service, and counts the shapes of the version shown", () => {
    const m = folded(PLAN);
    expect(shapes(m)).toEqual(["[orders 1]", "[mail 2]", "[fax 1]", "[app 1]", "end1"]);
    expect(m.shapes.map((s) => s.change?.kind)).toEqual([undefined, "changed", "removed", "added", undefined]);
    expect(m.shapes[1].change!.details).toEqual(["1 shape added", "1 shape removed", "1 connection added", "1 connection removed"]);
    expect(shapes(flowVersion(m, "as-is"))).toEqual(["[orders 1]", "[mail 2]", "[fax 1]", "end1"]);
    expect(shapes(flowVersion(m, "to-be"))).toEqual(["[orders 1]", "[mail 2]", "[app 1]", "end1"]);
    const more = folded("service s {\n  step a\n+ step b\n+ step c\n}\n");
    expect([shapes(flowVersion(more, "as-is")), shapes(flowVersion(more, "to-be"))]).toEqual([["[s 1]"], ["[s 3]"]]);
  });

  it("has one arrow that changes where one shape's goes and another's comes", () => {
    const m = folded(PLAN);
    const line = m.connections.find((c) => c.to === "end1")!;
    expect(line).toMatchObject({ label: "at once", change: { kind: "changed", details: ["1 connection added", "1 connection removed"], was: { label: "by hand" } } });
    expect(lines(flowVersion(m, "as-is"))).toEqual(["orders -> mail", "orders -> fax", "mail -> end1: by hand"]);
    expect(lines(flowVersion(m, "to-be"))).toEqual(["orders -> mail", "mail -> end1: at once", "orders -> app"]);
  });

  it("joins the arrows of one version, whatever the other has", () => {
    const m = folded('service s {\n  step a\n  step b\n}\nstep z\na -> z "paid"\n+ b -> z "sent"\n');
    expect(m.connections.map((c) => c.change?.kind)).toEqual([undefined, "added"]);
    expect(lines(flowVersion(m, "as-is"))).toEqual(["s -> z: paid"]);
    expect(lines(flowVersion(m, "to-be"))).toEqual(["s -> z: paid / sent"]);
    const more = folded('service s {\n  step a\n  step b\n  step c\n  step d\n}\nstep z\na -> z "order paid"\nb -> z "sent"\n+ c -> z "the bill is printed"\n+ d -> z\n');
    expect(lines(flowVersion(more, "to-be"))).toEqual(["s -> z: order paid / sent and 2 more"]);
  });

  it("shows a shape that moves out of a folded service, with its arrows, only where it is in sight", () => {
    const text = "service a {\n  step x\n- step m\n}\nservice b {\n  step y\n+ step m\n}\nx -> m\nm -> y\n";
    const one = folded(text, ["a"]);
    expect(shapes(one)).toEqual(["[a 1]", "y", "m"]);
    expect(marks(one)).toEqual([
      ["changed", ["1 shape removed", "1 connection removed"]],
      ["added", ["moved from service a"]],
      ["added", []],
      ["removed", []],
      ["added", []],
    ]);
    expect(lines(flowVersion(one, "as-is"))).toEqual(["a -> y"]);
    expect(lines(flowVersion(one, "to-be"))).toEqual(["a -> m", "m -> y"]);
    expect(marks(folded(text, ["b"]))).toContainEqual(["removed", ["moved to service b"]]);
    const both = folded(text);
    expect(lines(flowVersion(both, "as-is"))).toEqual(["a -> b"]);
    expect(lines(flowVersion(both, "to-be"))).toEqual(["a -> b"]);
    expect(both.connections.map((c) => c.change?.kind)).toEqual(["changed"]);
  });
});

describe("the drawing of a folded service", () => {
  const draw = async (source: string, options = {}) => {
    const m = model(source);
    return toFlowSvg(m, elk, { fold: all(m), ...options });
  };
  const said = (svg: string) => [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

  it("is a card with the name, what it does and how many shapes are in it", async () => {
    const { svg, scene } = await draw('service `a&b` "<i>" {\n  step x "Not to be seen"\n}\nservice b {\n  step y\n  step z\n}\nx -> y\ny -> z');
    expect(said(svg)).toEqual(["a&amp;b", "&lt;i&gt;", "1 shape", "b", "2 shapes"]);
    expect(svg).toContain('data-service="a&amp;b"');
    expect(svg).toContain('aria-label="Flowchart: 0 shapes, 2 folded services"');
    expect(scene.areas).toEqual([]);
    expect(scene.lines).toHaveLength(1);
  });

  it("cuts a long name, and has all of it in its title", async () => {
    const { svg, scene } = await draw(`service \`${"long & wide ".repeat(6).trim()}\` {\n  step x\n}`);
    expect(said(svg)[0]).toMatch(/^long &amp; wide .*…$/);
    expect(svg).toContain(`<title>${"long &amp; wide ".repeat(6).trim()}</title>`);
    expect(scene.shapes[0].w).toBeLessThan(300);
  });

  it("counts the shapes of the version it shows, and both where the versions are over each other", async () => {
    const text = "service s {\n  step a\n  step b\n+ step c\n}\nstart z\nz -> a\n";
    const counts = async (view: string) => said((await draw(text, { view })).svg).filter((t) => t.includes("shape"));
    expect(await counts("as-is")).toEqual(["2 shapes"]);
    expect(await counts("to-be")).toEqual(["3 shapes"]);
    expect(await counts("both")).toEqual(["2 shapes", "3 shapes"]);
    expect(await counts("changes")).toEqual(["2 → 3 shapes"]);
  });

  it("stays after the open service it comes after, also when a connection leads back", async () => {
    const { scene } = await draw("service a {\n  step x\n}\nservice b {\n  step y\n}\nx -> y\ny -> x\n", { fold: ["b"] });
    expect(scene.shapes.find((s) => s.card)!.x).toBeGreaterThan(scene.areas[0].x + scene.areas[0].w);
  });
});

describe("any subset of the services", () => {
  // A small generator with a seed, so a failure can be run again
  const random = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 0x1000000;

  it("folds and draws in every view, and leaves the document as it was", async () => {
    let drawn = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const next = random(seed);
      const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
      const mark = () => pick(["", "", "", "- ", "+ "]);
      const services = Array.from({ length: Math.floor(next() * 5) }, (_, i) => (i === 1 ? "주문 처리" : `s${i}`));
      const names: string[] = [];
      const block = (service: string | null) => {
        const own = Array.from({ length: Math.floor(next() * 5) }, () => {
          names.push(`n${names.length}`);
          return `${mark()}${pick(["step", "choice", "store", "start", "end"])} ${names.at(-1)}`;
        });
        return service === null ? own : [`service \`${service}\` "about it" {`, ...own, "}"];
      };
      const text = [...block(null), ...services.flatMap(block)].join("\n");
      const arrows = names.length ? Array.from({ length: Math.floor(next() * 14) }, () => `${mark()}${pick(names)} ${pick(["->", "~>"])} ${pick(names)}${pick(["", " pass", " fail", ' "a word"', ' "some more words to say"'])}`) : [];
      // The generator may write a line that clashes with another, and such a document has no drawing
      const m = compileFlow([text, ...arrows].join("\n")).model;
      if (!m) continue;
      drawn++;
      const before = structuredClone(m);
      const fold = services.filter(() => next() < 0.6);
      const f = foldFlow(m, fold);
      expect(m).toEqual(before);
      const cards = f.shapes.flatMap((s) => (s.card ? [s.card.service] : []));
      expect(new Set(cards).size).toBe(cards.length);
      expect(cards.every((name) => fold.includes(name))).toBe(true);
      const known = new Set(f.shapes.map((s) => s.name));
      expect(known.size).toBe(f.shapes.length);
      expect(f.connections.every((c) => known.has(c.from) && known.has(c.to))).toBe(true);
      for (const at of ["as-is", "to-be"] as const) {
        const whole = flowVersion(m, at);
        const version = flowVersion(f, at);
        // No shape is lost: what the cards count and what stands open is all there is
        expect(version.shapes.reduce((n, s) => n + (s.card?.count ?? 1), 0), `seed ${seed} ${at}`).toBe(whole.shapes.length);
        const home = (name: string) => whole.shapes.find((s) => s.name === name)!.service;
        const crossing = whole.connections.filter((c) => !(home(c.from) && home(c.from) === home(c.to) && fold.includes(home(c.from)!)));
        expect(version.connections.reduce((n, c) => n + (c.parts?.length ?? 1), 0), `seed ${seed} ${at}`).toBe(crossing.length);
      }
      const { svg } = await toFlowSvg(m, elk, { fold, view: pick(FLOW_VIEWS), direction: pick(["right", "down"] as const) });
      if (!m.shapes.some((s) => s.change)) for (const name of cards) expect(svg).toContain(`data-service="${name}"`);
      expect(await toFlowSvg(m, elk, { fold: [] }).then((r) => r.svg)).toBe((await toFlowSvg(m, elk)).svg);
    }
    expect(drawn).toBeGreaterThan(40);
  });
});
