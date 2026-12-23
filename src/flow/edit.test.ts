import { describe, expect, it } from "vitest";
import { type TextChange, addShape, changesBetween, clearLayout, connect, moveToService, nameFrom, place, reconnect, remove, renameService, renameShape, setAsync, setConnectionLabel, setKind, setLabel } from "./edit.ts";
import { compileFlow } from "./index.ts";

const flow = `%% A small shop

service shop "Sells" {
  start  cart  "Cart"
  step   pay   "Pay"
}
step   ship  "Ship it"  %% by hand

cart -> pay
pay  -> ship  "paid"
`;

const compiles = (source: string) => expect(compileFlow(source).diagnostics, source).toEqual([]);
const apply = (text: string, changes: TextChange[]) => [...changes].reverse().reduce((s, c) => s.slice(0, c.from) + c.insert + s.slice(c.to), text);

describe("adding", () => {
  it("writes a shape after the last one of its service, in the same columns", () => {
    const { source, name } = addShape(flow, "store", { service: "shop", label: "Orders" });
    expect(name).toBe("store1");
    expect(source).toContain('  step   pay   "Pay"\n  store  store1 "Orders"\n}');
    compiles(source);
  });

  it("writes one outside every service, and numbers the names that are taken", () => {
    const once = addShape(flow, "step");
    const twice = addShape(once.source, "step");
    expect([once.name, twice.name]).toEqual(["step1", "step2"]);
    expect(twice.source).toContain('step   ship  "Ship it"  %% by hand\nstep   step1\nstep   step2\n');
  });

  it("writes the first shape above the connections, and into an empty document", () => {
    expect(addShape("a -> b\n", "step").source).toBe("step   step1\n\na -> b\n");
    expect(addShape("", "start").source).toBe("start  start1\n");
    expect(addShape("service s {\n}\n", "step", { service: "s" }).source).toBe("service s {\n  step   step1\n}\n");
  });

  it("writes a connection next to the ones that leave the same shape", () => {
    const source = connect(flow, { from: "cart", to: "ship", async: true, label: 'say "hi"' });
    expect(source).toContain('cart -> pay\ncart ~> ship  "say \\"hi\\""\npay  -> ship');
    compiles(source);
  });

  it("writes the first connection after the shapes and above the layout", () => {
    expect(connect("step a\nstep b\n", { from: "a", to: "b" })).toBe("step a\nstep b\n\na -> b\n");
    expect(connect("step a\nstep b\n\nlayout {\n}\n", { from: "a", to: "b" })).toBe("step a\nstep b\n\na -> b\n\nlayout {\n}\n");
  });

  it("does not write a connection twice", () => {
    expect(connect(flow, { from: "cart", to: "pay" })).toBe(flow);
    const silent = 'step a\na -> a ""\n';
    expect(connect(silent, { from: "a", to: "a" })).toBe(silent);
  });
});

describe("changing", () => {
  it("sets, replaces and removes what a shape says", () => {
    expect(setLabel("step a", "a", "Hello")).toBe('step a "Hello"');
    expect(setLabel(flow, "pay", "Take the money")).toContain('  step   pay   "Take the money"\n');
    expect(setLabel(flow, "ship", " ")).toContain("step   ship  %% by hand\n");
    expect(setLabel(flow, "nobody", "x")).toBe(flow);
  });

  it("sets what a connection says", () => {
    expect(setConnectionLabel(flow, 0, "go")).toContain('cart -> pay   "go"\n');
    expect(setConnectionLabel(flow, 1, "")).toContain("pay  -> ship\n");
  });

  it("changes the kind without moving the columns", () => {
    expect(setKind(flow, "pay", "choice")).toContain('  choice pay   "Pay"\n');
    expect(setKind("step a", "a", "choice")).toBe("choice a");
  });

  it("changes the arrow and either end of a connection", () => {
    expect(setAsync(flow, 0, true)).toContain("cart ~> pay\n");
    expect(reconnect(flow, 1, "from", "cart")).toContain('cart -> ship  "paid"\n');
    expect(reconnect(flow, 0, "to", "ship")).toContain("cart -> ship\n");
  });

  it("renames a shape everywhere, and not to a name that is taken", () => {
    const placed = `${flow}\nlayout {\n  pay   1,2\n}\n`;
    const source = renameShape(placed, "pay", "charge");
    expect(source).toContain('  step   charge "Pay"');
    expect(source).toContain("cart -> charge\ncharge -> ship");
    expect(source).toContain("  charge 1,2");
    compiles(source);
    expect(renameShape(flow, "pay", "ship")).toBe(flow);
  });

  it("keeps a name apart from the word it stood against in backticks", () => {
    expect(renameShape('end`step 1` "x"\nservice`s 1`{\n}\n', "step 1", "brand_new")).toBe('end brand_new "x"\nservice`s 1`{\n}\n');
    expect(renameService('service`s 1`{\n  step a\n}\n', "s 1", "shop")).toBe("service shop{\n  step a\n}\n");
  });

  it("renames a service on its own line, and leaves a shape of that name alone", () => {
    const source = renameService(flow.replace("step   ship", "step   shop").replace("-> ship", "-> shop"), "shop", "store front");
    expect(source).toContain('service `store front` "Sells" {\n  start  cart');
    expect(source).toContain("pay  -> shop");
    expect(compileFlow(source).model!.shapes.map((s) => s.service)).toEqual(["store front", "store front", null]);
    compiles(source);
  });

  it("does not rename a service to nothing, to a name that is taken, or one that is not there", () => {
    const two = `${flow}service depot {\n}\n`;
    for (const next of ["", "  ", "`", "shop", "depot", "`depot` "]) expect(renameService(two, "shop", next), next).toBe(two);
    expect(renameService(two, "nobody", "x")).toBe(two);
  });

  it("writes a typed name of a service so that it can be read again", () => {
    for (const [typed, name] of [[" front\n desk ", "front desk"], ["the `best` one", "the best one"], ["주문", "주문"], ["service", "service"]]) {
      const source = renameService(flow, "shop", typed);
      compiles(source);
      expect(compileFlow(source).model!.services[0].name).toBe(name);
    }
  });

  it("makes a name from what a shape says", () => {
    const none = new Set<string>();
    expect(nameFrom("Charge the card!", none)).toBe("charge_card");
    expect(nameFrom("Charge the card", new Set(["charge_card"]))).toBe("charge_card2");
    expect(nameFrom("End", none)).toBe("end2");
    // Whole words, as many as a short name has room for
    expect(nameFrom("Send everyone an email about it", none)).toBe("send_everyone");
    expect(nameFrom("Internationalization", none)).toBe("internationalization");
    expect(nameFrom("Is it on?", none)).toBe("is_it_on");
    expect([nameFrom("결제", none), nameFrom("3 tries", none), nameFrom("?!", none)]).toEqual([null, null, null]);
  });

  it("moves shapes between services, making the service when there is none", () => {
    const out = moveToService(flow, ["pay"], null);
    expect(out).toContain('service shop "Sells" {\n  start  cart  "Cart"\n}\nstep   ship  "Ship it"  %% by hand\nstep   pay   "Pay"\n');
    const into = moveToService(flow, ["ship"], "depot");
    expect(into).toContain('}\n\nservice depot {\n  step   ship  "Ship it"\n}\n%% by hand\n');
    compiles(out);
    compiles(into);
  });
});

describe("removing", () => {
  it("takes a shape's connections and position with it, and keeps comments", () => {
    const source = remove(`${flow}\nlayout {\n  pay   1,2\n  ship  3,4\n}\n`, { shapes: ["ship"] });
    expect(source).not.toContain("ship");
    expect(source).toContain("%% by hand");
    expect(source).toContain("cart -> pay\n\nlayout {\n  pay   1,2\n}");
    compiles(source);
  });

  it("takes one connection", () => {
    expect(remove(flow, { connections: [0] })).toBe(flow.replace("cart -> pay\n", ""));
  });
});

describe("a block that closes on the line of its last statement", () => {
  const tight = "service s { step a }\nservice t {\n  step b\n  step c }\nservice u {}\na -> b\nlayout {\n  a  1,2\n  c  3,4 }\n";
  const services = (source: string) => Object.fromEntries(compileFlow(source).model!.shapes.map((n) => [n.name, n.service]));

  it("opens up for a new shape", () => {
    for (const service of ["s", "t", "u"]) {
      const { source, name } = addShape(tight, "store", { service });
      compiles(source);
      expect(services(source)).toEqual({ a: "s", b: "t", c: "t", [name]: service });
    }
  });

  it("keeps its brace when that statement goes", () => {
    const source = remove(tight, { shapes: ["a", "c"] });
    compiles(source);
    expect(services(source)).toEqual({ b: "t" });
    expect(compileFlow(source).model!.services.map((s) => s.name)).toEqual(["s", "t", "u"]);
    expect(compileFlow(source).model!.placed).toBe(true);
  });

  it("lets go of a shape that moves to another service", () => {
    const source = moveToService(tight, ["a"], "u");
    compiles(source);
    expect(services(source)).toEqual({ a: "u", b: "t", c: "t" });
  });
});

describe("layout", () => {
  const at = new Map([["cart", { x: 0, y: 0 }], ["pay", { x: 24.4, y: -12 }], ["ship", { x: 48, y: 96 }]]);

  it("writes one block at the end, and then changes only the numbers", () => {
    const once = place(flow, at);
    expect(once).toBe(`${flow}\nlayout {\n  cart  0,0\n  pay   24,-12\n  ship  48,96\n}\n`);
    compiles(once);
    const twice = place(once, new Map([["pay", { x: 120, y: 0 }]]));
    expect(twice).toBe(once.replace("24,-12", "120,0"));
  });

  it("adds a shape the block does not have yet, also to an empty block", () => {
    const start = "step a\nstep b\n\nlayout {\n  a  0,0\n}\n";
    expect(place(start, new Map([["b", { x: 1, y: 2 }]]))).toBe("step a\nstep b\n\nlayout {\n  a  0,0\n  b  1,2\n}\n");
    expect(place("step a\nlayout {}\n", new Map([["a", { x: 1, y: 2 }]]))).toBe("step a\nlayout {\n  a  1,2\n}\n");
  });

  it("gives the document back as it was", () => {
    expect(clearLayout(place(flow, at))).toBe(flow);
    expect(clearLayout("layout {\n  a 1,2\n}\n\nstep a\n")).toBe("step a\n");
    expect(clearLayout(flow)).toBe(flow);
  });
});

describe("changesBetween", () => {
  it("finds the changed lines, and only what changed in them", () => {
    const next = setLabel(connect(place(flow, new Map([["cart", { x: 0, y: 0 }]])), { from: "ship", to: "pay" }), "cart", "Basket");
    const changes = changesBetween(flow, next);
    expect(apply(flow, changes)).toBe(next);
    expect(changes).toHaveLength(2);
    expect(changes[0]).toMatchObject({ insert: "Baske", to: changes[0].from + 3 });
  });

  it("round trips lines added and removed anywhere", () => {
    const texts = ["", "a", "a\nb", "b\na\n", "\n", "a\nb\nc\nd", "x\nb\nd\n", "c\nb\na", "a\n\nb"];
    for (const p of texts) for (const q of texts) expect(apply(p, changesBetween(p, q)), JSON.stringify([p, q])).toBe(q);
  });
});
