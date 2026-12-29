import { describe, expect, it } from "vitest";
import { type TextChange, addShape, changesBetween, clearLayout, connect, copyFlow, keepVersion, moveToService, nameFrom, pasteFlow, place, reconnect, remove, removeService, renameService, renameShape, restore, setAsync, setColor, setConnectionLabel, setKind, setLabel, setMeaning, setOutcome, splitConnection } from "./edit.ts";
import { type FlowModel, NODE_KINDS, OUTCOMES, SHAPE_COLORS, compileFlow, flowVersion } from "./index.ts";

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

describe("putting a shape into an arrow", () => {
  const shapes = "start a\nstep m\nend b\n";

  it("keeps the answer and comment on the chosen arrow in a chain, and carries the dashes on", () => {
    const before = 'choice a\nstep b\nend c\nservice shop { step `check stock` }\na -> b pass "yes"\na ~> b fail "no"  %% ask later\nb -> c\n';
    const next = splitConnection(before, 1, "check stock", null);
    expect(next).toBe(before.replace('b fail "no"  %% ask later', '`check stock` fail "no"  %% ask later\n`check stock` ~> b'));
    compiles(next);
  });

  it("opens a loop and gives a new choice only its own answer", () => {
    const before = 'step `try again`\nchoice ok\n`try again`->`try again`pass "retry"';
    const next = splitConnection(before, 0, "ok", "yes");
    expect(next).toMatch(/`try again`->ok pass "retry"\nok +-> `try again` +"yes"$/);
    compiles(next);
  });

  it("keeps the original in a plan, including the line endings", () => {
    const before = (shapes + 'a -> b pass "paid" %% order\n').replace(/\n/g, "\r\n");
    const next = splitConnection(before, 0, "m", null, true);
    expect(next).toBe(before.replace('a -> b pass "paid" %% order', '- a -> b pass "paid"\r\n+ a -> m pass "paid" %% order\r\n+ m -> b'));
    compiles(next);
    expect(flowVersion(compileFlow(next).model!, "as-is")).toEqual(compileFlow(before).model);
  });

  it("splits only the version the arrow belongs to, including marks implied by an end", () => {
    const plan = shapes + '- a -> b "old"\n+ a -> b "new"\n';
    expect(splitConnection(plan, 1, "m", null, true)).toBe(shapes + '- a -> b "old"\n+ a -> m "new"\n+ m -> b\n');
    expect(splitConnection(plan, 0, "m", null)).toBe(shapes + '- a -> m "old"\n- m -> b\n+ a -> b "new"\n');
    const added = shapes.replace("end b", "+ end b");
    expect(splitConnection(added + "a -> b", 0, "m", null, true)).toBe(added + "+ a -> m\n+ m -> b");
    expect(splitConnection(shapes + "a -> b", 0, "m", null)).toBe(shapes + "a -> m\nm -> b");
  });

  it("leaves the arrow to be alone when the shape is only as is", () => {
    const plan = shapes.replace("step m", "- step m");
    expect(splitConnection(plan + 'a -> b "ok"  %% soon\n', 0, "m", null)).toBe(plan + '- a -> m "ok"\n- m -> b\n+ a -> b "ok"  %% soon\n');
  });

  it("leaves missing, removed and already connected parts alone", () => {
    const source = shapes + "a -> b\n";
    for (const name of ["a", "b", "unknown"]) expect(splitConnection(source, 0, name, null, true)).toBe(source);
    for (const before of [shapes + "- a -> b", source.replace("end b", "- end b"), source.replace("step m", "- step m")])
      expect(splitConnection(before, 0, "m", null, true)).toBe(before);
    expect(splitConnection(source, 1, "m", null)).toBe(source);
  });
});

describe("copy and paste", () => {
  const order = [
    'service `front desk` "Takes  orders" { choice service "Pay  now?\\nSay \\"yes\\"" }  %% keep',
    'step `주문 확인`  %% id 23',
    'end done',
    'service ~> `주문 확인` pass "yes\\nnow"  %% id 24',
    'service -> done fail "no"',
    'colors { service blue }  %% color',
    'layout {',
    '  service `front desk` -100,-80 200,160',
    '  service 0,0',
    '  `주문 확인` 240,0',
    '  done 0,180',
    '}',
  ].join("\r\n");

  it("copies just the chosen shapes and their connections, colors and places as one flow", () => {
    const text = copyFlow(order, { shapes: ["service", "주문 확인"] });
    compiles(text);
    expect(text).not.toMatch(/%%|done|fail/);
    const { doc, model } = compileFlow(text);
    expect(doc.connections[0].label?.text).toBe("yes\nnow");
    expect(model!.connections).toMatchObject([{ from: "service", to: "주문 확인", async: true, outcome: "pass" }]);
    expect(model!.services).toEqual([{ name: "front desk", description: "Takes  orders", area: null }]);
    expect(model!.shapes).toMatchObject([
      { name: "주문 확인", label: "주문 확인", at: { x: 240, y: 0 } },
      { kind: "choice", name: "service", label: 'Pay  now?\nSay "yes"', color: "blue", service: "front desk", at: { x: 0, y: 0 } },
    ]);
    const added = pasteFlow(order, text, { reuseServices: true })!;
    compiles(added.source);
    expect(added.names).toEqual(["주문 확인2", "service2"]);
    expect(added.source).not.toMatch(/(?<!\r)\n/);
    expect(added.source).toContain(order.split("}")[0].trimEnd() + "\r\n");
    expect(added.source).toContain("}  %% keep\r\nstep `주문 확인`  %% id 23\r\n");
    expect(added.source).toContain("}  %% color\r\nlayout {");
    expect(added.source).toContain('service2 ~> `주문 확인2` pass "yes\\nnow"');
    const placed = place(added.source, added.positions);
    expect(placed).not.toMatch(/(?<!\r)\n/);
    const after = compileFlow(placed).model!;
    expect(after.shapes.find((s) => s.name === "service2")).toMatchObject({ service: "front desk", color: "blue", label: 'Pay  now?\nSay "yes"' });
    expect(after.shapes.find((s) => s.name === "주문 확인2")).toMatchObject({ label: "주문 확인", at: { x: 240, y: 0 } });
  });

  it("takes a whole service with its size and keeps a box with no shapes", () => {
    const text = copyFlow(order, { service: "front desk", shapes: [] });
    const copy = pasteFlow(order, text)!;
    expect(copy.services).toEqual(["front desk2"]);
    const out = place(copy.source, copy.positions, copy.areas);
    compiles(out);
    expect(compileFlow(out).model!.services[1]).toEqual({ name: "front desk2", description: "Takes  orders", area: { x: -100, y: -80, w: 200, h: 160 } });
    expect(compileFlow(out).model!.shapes.find((s) => s.name === "service2")!.service).toBe("front desk2");
    const empty = "service shop {}\nlayout { service shop 12,24 300,120 }";
    expect(pasteFlow(empty, copyFlow(empty, { service: "shop", shapes: [] }))!.areas.get("shop2")).toEqual({ x: 12, y: 24, w: 300, h: 120 });
  });

  it("copies the text and connection in each version, including an old shape, and adds only new statements to a plan", () => {
    const plan = '- step pay "Old"\n+ step pay "New"\n- step gone\nend done\n- pay -> done fail "no"\n+ pay ~> done pass "yes"\npay -> gone\n';
    const shapes = ["pay", "gone", "done"];
    for (const version of ["as-is", "to-be"] as const) {
      const text = copyFlow(plan, { shapes, version });
      compiles(text);
      expect(text).not.toMatch(/^\s*[+-]/m);
      const old = version === "as-is";
      expect(compileFlow(text).model!.shapes.map((s) => s.label)).toEqual(old ? ["Old", "gone", "done"] : ["New", "done"]);
      expect(text).toContain(old ? 'pay -> done fail "no"' : 'pay ~> done pass "yes"');
      const copy = pasteFlow(plan, text, { tracked: true })!;
      compiles(copy.source);
      expect(copy.source).toContain('- pay -> done fail "no"\n+ pay ~> done pass "yes"\npay -> gone\n');
      expect(copy.source).toContain(old ? '+ pay2 -> done2 fail "no"' : '+ pay2 ~> done2 pass "yes"');
      expect(flowVersion(compileFlow(copy.source).model!, "as-is")).toEqual(flowVersion(compileFlow(plan).model!, "as-is"));
    }
    const removed = copyFlow(plan, { shapes: ["gone"], positions: new Map([["gone", { x: -24, y: 12 }]]) });
    expect(compileFlow(removed).model!.shapes).toMatchObject([{ name: "gone", at: { x: -24, y: 12 } }]);
    expect(pasteFlow(plan, removed, { tracked: true })!.source).toContain('+ step gone2  "gone"');
  });

  it("brings what the colors of its shapes mean, and leaves the meanings that are there", () => {
    const from = 'step a\nstep b\nstep c\ncolors {\n  blue   "By \\"hand\\""\n  red    "Late"\n  green  "Done"\n  a      blue\n  b      red\n  c      green\n}\n';
    const copy = copyFlow(from, { shapes: ["a", "b"] });
    const legend = (source: string) => compileFlow(source).model!.legend;
    expect(legend(copy)).toEqual([{ color: "blue", text: 'By "hand"' }, { color: "red", text: "Late" }]);
    expect(legend(pasteFlow('step x\ncolors {\n  red   "Lost"\n  blue  ""\n  x     red\n}\n', copy)!.source)).toEqual([{ color: "red", text: "Lost" }, { color: "blue", text: 'By "hand"' }]);
    expect(legend(pasteFlow(from, copy)!.source)).toEqual(legend(from));
  });

  it("leaves out an arrow the plan has taken away, unless a shape goes with it", () => {
    const plan = 'step a\nstep b\n+ step m\n- step old\n- a -> b "ok"\n+ a -> m "ok"\n+ m -> b\n- b -> old\n';
    const arrows = (shapes: string[]) => compileFlow(copyFlow(plan, { shapes })).model!.connections.map((c) => `${c.from}>${c.to}`);
    expect(arrows(["a", "b", "m"])).toEqual(["a>m", "m>b"]);
    expect(arrows(["b", "old"])).toEqual(["b>old"]);
  });

  it("takes what is to be from the text of a plan", () => {
    const plan = '- step pay "Pay"\n+ step card "Card"\n- end done "Sent"\n+ end done "Delivered"\n- pay -> done\n+ card -> done\n';
    const { model } = compileFlow(pasteFlow("", plan)!.source);
    expect(model!.shapes.map((s) => s.label)).toEqual(["Card", "Delivered"]);
    expect(model!.connections.map((c) => [c.from, c.to])).toEqual([["card", "done"]]);
  });

  it("writes into the columns of the document, and leaves a comment with the lines under it", () => {
    const before = 'start cart    "Cart"\nend   receipt "Receipt"\n\n%% The way through\ncart     -> receipt pass "paid"\n';
    expect(pasteFlow(before, copyFlow(before, { shapes: ["cart", "receipt"] }))!.source).toBe(
      'start cart    "Cart"\nend   receipt "Receipt"\nstart cart2   "Cart"\nend   receipt2 "Receipt"\n\n%% The way through\ncart     -> receipt pass "paid"\ncart2    -> receipt2 pass "paid"\n',
    );
  });

  it("leaves free names and orphaned colors and positions alone, even when pasting several numbered names", () => {
    const before = "step pay\ncolors { pay3 red }\nlayout { pay4 0,0 }\n";
    const copy = pasteFlow(before, "step pay\nstep pay2\npay -> pay2\npay2 -> pay2")!;
    expect(copy.names).toEqual(["pay5", "pay2"]);
    expect(copy.source).toContain("pay5 -> pay2\npay2 -> pay2");
    expect(copy.source).toContain("colors { pay3 red }\nlayout { pay4 0,0 }\n");
    expect(compileFlow(copy.source).model).not.toBeNull();
    const again = pasteFlow(copy.source, "step pay5")!;
    expect(again.names).toEqual(["pay6"]);
  });

  it("rejects a broken, incomplete or empty fragment without taking its valid lines", () => {
    for (const text of ["", "%% notes", "step pay\nnot a shape", "step a\na -> nowhere", "step a\nstep a", "step a\nlayout { a 9999999999999999999999,0 }"]) expect(pasteFlow(flow, text)).toBeNull();
    expect(copyFlow(flow, { shapes: ["missing"] })).toBe("");
  });
});

describe("changing", () => {
  it("sets, replaces and removes what a shape says", () => {
    expect(setLabel("step a", "a", "Hello")).toBe('step a "Hello"');
    expect(setLabel(flow, "pay", "Take the money")).toContain('  step   pay   "Take the money"\n');
    expect(setLabel(flow, "ship", " ")).toContain("step   ship  %% by hand\n");
    expect(setLabel(flow, "nobody", "x")).toBe(flow);
  });

  it("keeps the lines a shape's text is written in", () => {
    const lines = setLabel("step a", "a", " Take  the money \n\nC:\\new\n");
    expect(lines).toBe('step a "Take the money\\n\\nC:\\\\new"');
    expect(compileFlow(lines).model!.shapes[0].label).toBe("Take the money\n\nC:\\new");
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

  it("refuses a duplicate at either end but allows another label, arrow or direction", () => {
    const shapes = "step a\nstep b\nstep c\n";
    const same = shapes + 'a -> b "yes"\na -> c "yes"\nb -> c "yes"\n';
    expect(reconnect(same, 0, "to", "c")).toBe(same);
    expect(reconnect(same, 1, "from", "b")).toBe(same);
    for (const other of ['a -> c "no"', 'a ~> c "yes"', 'c -> a "yes"']) {
      const source = shapes + 'a -> b "yes"\n' + other;
      expect(reconnect(source, 0, "to", "c")).toBe(source.replace("a -> b", "a -> c"));
    }
  });

  it("checks duplicates only in versions affected by a reconnect", () => {
    const source = "step a\nstep b\nstep c\na -> b\n+ a -> c\n";
    expect(reconnect(source, 0, "to", "c", true)).toBe(source);
    expect(reconnect(source, 0, "to", "c")).toBe(source);
    const old = source.replace("+ a", "- a");
    const next = compileFlow(reconnect(old, 0, "to", "c", true)).model!;
    expect(flowVersion(next, "as-is").connections.map((c) => c.to)).toEqual(["b", "c"]);
    expect(flowVersion(next, "to-be").connections.map((c) => c.to)).toEqual(["c"]);
  });

  it("says what an answer means, in the column of what the other ones say", () => {
    const passed = setOutcome(flow, 1, "pass");
    expect(passed).toBe(flow.replace('"paid"', 'pass "paid"'));
    expect(setOutcome(passed, 1, "fail")).toContain('pay  -> ship  fail "paid"\n');
    expect(setOutcome(passed, 1, null)).toBe(flow);
    const bare = setOutcome(flow, 0, "fail");
    expect(bare).toContain("cart -> pay   fail\n");
    expect(setOutcome(bare, 0, null)).toBe(flow);
    expect(setConnectionLabel(bare, 0, "no")).toContain('cart -> pay   fail "no"\n');
    expect(setConnectionLabel(passed, 1, "")).toContain("pay  -> ship  pass\n");
    expect(connect(passed, { from: "pay", to: "cart", label: "again" })).toContain('pay  -> cart  "again"\n');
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

  it("keeps it apart from the word that stands against it", () => {
    const source = "start a\nstep `b c`\nend end\n\na -> `b c`pass \"yes\"\n";
    expect(reconnect(source, 0, "to", "end")).toContain('a -> end pass "yes"\n');
    expect(renameShape(source, "b c", "mail")).toContain('a -> mail pass "yes"\n');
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
    expect(nameFrom("Charge\nthe card", none)).toBe("charge_card");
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

  it("keeps the original label when moving a shape or removing its service", () => {
    const source = 'service shop { step a "  Send   now " }\n';
    for (const next of [moveToService(source, ["a"], "desk"), removeService(source, "shop", "stay", true)]) {
      const [a] = flowVersion(compileFlow(next).model!, "to-be").shapes;
      expect(a.label).toBe("  Send   now ");
    }
  });

  it("lets go of a shape that moves to another service", () => {
    const source = moveToService(tight, ["a"], "u");
    compiles(source);
    expect(services(source)).toEqual({ a: "u", b: "t", c: "t" });
  });
});

describe("colors", () => {
  const block = `${flow}\ncolors {\n  cart  blue\n  ship  red\n}\n`;

  it("writes them at the end of the flow and above the layout, in the order of the shapes", () => {
    expect(setColor(setColor(flow, ["ship"], "red"), ["cart"], "blue")).toBe(`${flow}\ncolors {\n  ship  red\n  cart  blue\n}\n`);
    expect(setColor(place(flow, new Map([["pay", { x: 0, y: 0 }]])), ["pay"], "teal")).toBe(`${flow}\ncolors {\n  pay   teal\n}\n\nlayout {\n  pay  0,0\n}\n`);
    expect(setColor(flow, ["ship", "cart", "ship", "nobody"], "red")).toBe(`${flow}\ncolors {\n  cart  red\n  ship  red\n}\n`);
    compiles(block);
  });

  it("changes one where it is written, and keeps what stands next to it", () => {
    const noted = block.replace("blue", "blue  %% the shop's");
    expect(setColor(noted, ["cart"], "green")).toBe(noted.replace("blue", "green"));
    expect(setColor(noted, ["cart", "pay"], "pink")).toBe(noted.replace("blue", "pink").replace("red\n", "red\n  pay   pink\n"));
    expect(setColor(block, ["cart"], "blue")).toBe(block);
    expect(setColor(`${flow}colors { cart blue }\n`, ["cart"], "red")).toBe(`${flow}colors { cart red }\n`);
  });

  it("adds to a block of any form", () => {
    compiles(setColor(`${flow}colors {}\n`, ["pay"], "red"));
    const line = setColor(`${flow}colors { cart blue }\n`, ["pay"], "red");
    expect(compileFlow(line).model!.shapes.map((s) => s.color)).toEqual(["blue", "red", null]);
  });

  it("takes them off, and the block with the last one", () => {
    expect(setColor(block, ["cart", "pay"], null)).toBe(`${flow}\ncolors {\n  ship  red\n}\n`);
    expect(setColor(block, ["cart", "ship"], null)).toBe(flow);
    expect(setColor(flow, ["cart"], null)).toBe(flow);
    const placed = place(block, new Map([["pay", { x: 0, y: 0 }]]));
    expect(setColor(placed, ["cart", "ship"], null)).toBe(`${flow}\nlayout {\n  pay  0,0\n}\n`);
    expect(setColor(block.replace("colors {", "colors {  %% by team"), ["cart", "ship"], null)).toBe(`${flow}\ncolors {  %% by team\n}\n`);
  });

  it("go with their shape: to its new name, and away with it", () => {
    expect(renameShape(block, "ship", "send")).toContain("  cart  blue\n  send  red\n}");
    // A color that was left behind by a shape of that name is not its color
    expect(renameShape(block.replace("  cart  blue", "  send  blue\n  cart  blue"), "ship", "send")).toContain("colors {\n  cart  blue\n  send  red\n}");
    expect(remove(block, { shapes: ["ship"] })).toContain("\ncolors {\n  cart  blue\n}\n");
    expect(remove(block, { shapes: ["ship", "cart"] })).not.toContain("colors");
  });

  it("stay when the layout goes, and what is added comes above them", () => {
    expect(clearLayout(place(block, new Map([["pay", { x: 0, y: 0 }]])))).toBe(block);
    const start = "step a\n\ncolors {\n  a red\n}\n\nlayout {\n  a 0,0\n}\n";
    const [above, below] = [start.slice(0, 8), start.slice(8)];
    expect(connect(start, { from: "a", to: "a" })).toBe(`${above}a -> a\n\n${below}`);
    expect(addShape(start.replace("step a", "service s {\n  step a\n}"), "end").source).toContain("}\n\nend    end1\n\ncolors {");
    expect(moveToService(start, ["a"], "s")).toContain("service s {\n  step   a\n}\n\ncolors {");
  });

  it("say what one means above the shapes, in their columns, and take it back", () => {
    const said = setMeaning(block, "blue", " Someone  says \"go\" ");
    expect(said).toBe(`${flow}\ncolors {\n  blue  "Someone says \\"go\\""\n  cart  blue\n  ship  red\n}\n`);
    expect(setMeaning(said, "red", "Late")).toContain('go\\""\n  red   "Late"\n  cart  blue\n');
    expect(setMeaning(said, "blue", "By hand")).toBe(said.replace(/"Someone.*"/, '"By hand"'));
    expect(setMeaning(said, "blue", " ")).toBe(block);
    expect(setMeaning(block, "blue", "")).toBe(block);
    expect(compileFlow(said).model!.legend).toEqual([{ color: "blue", text: 'Someone says "go"' }]);
  });

  it("say what one means in a block of any form, and without one", () => {
    const alone = setMeaning(flow, "purple", "Late");
    expect(alone).toBe(`${flow}\ncolors {\n  purple  "Late"\n}\n`);
    expect(setMeaning(alone, "purple", "")).toBe(flow);
    expect(setMeaning(place(flow, new Map([["pay", { x: 0, y: 0 }]])), "red", "Late")).toBe(`${flow}\ncolors {\n  red  "Late"\n}\n\nlayout {\n  pay  0,0\n}\n`);
    for (const colors of ["colors { cart blue }", "colors {}", 'colors { red "Late" }', 'colors {\n  red "Late" }', 'colors { red "Late"\n  cart blue\n}']) {
      const model = compileFlow(setMeaning(`${flow}${colors}\n`, "blue", "By hand")).model!;
      expect(model.legend, colors).toContainEqual({ color: "blue", text: "By hand" });
      expect(model.legend, colors).toHaveLength(colors.includes("Late") ? 2 : 1);
      expect(model.shapes[0].color, colors).toBe(colors.includes("cart") ? "blue" : null);
    }
  });

  it("keep what one means when the last shape loses it, by any way", () => {
    const said = `${flow}\ncolors {\n  blue  "By hand"\n  cart  blue\n}\n`;
    const only = `${flow}\ncolors {\n  blue  "By hand"\n}\n`;
    expect(setColor(said, ["cart"], null)).toBe(only);
    expect(setColor(only, ["cart"], "blue")).toBe(said);
    expect(remove(said, { shapes: ["cart"] })).toContain('colors {\n  blue  "By hand"\n}\n');
    expect(keepVersion(said.replace("start  cart", "- start cart"), "to-be")).toContain('colors {\n  blue  "By hand"\n}\n');
    // A shape that takes the name of the color is still a shape
    expect(compileFlow(renameShape(said, "cart", "blue")).model).toMatchObject({ legend: [{ color: "blue", text: "By hand" }], shapes: [{ name: "blue", color: "blue" }, {}, {}] });
  });

  it("are for both versions, and only go with the shape that goes", () => {
    const plan = `- step old\n+ step new\nstep a\n\ncolors {\n  old  red\n  new  green\n  a    blue\n}\n`;
    expect(keepVersion(plan, "to-be")).toBe("step new\nstep a\n\ncolors {\n  new  green\n  a    blue\n}\n");
    expect(remove(plan, { shapes: ["a"] }, true)).toContain("  a    blue");
    expect(remove(plan, { shapes: ["new"] }, true)).not.toContain("new");
    expect(compileFlow(setKind(plan, "a", "choice", true)).model!.shapes.map((s) => [s.name, s.color])).toEqual([["old", "red"], ["new", "green"], ["a", "blue"]]);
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

  it("keeps comments when removing the layout, including ones after entries and braces", () => {
    const source = "step `a%%b`\n\nlayout { %% start\n  %% position\n  `a%%b` 12,24 %% note\n} %% end\n";
    expect(clearLayout(source)).toBe("step `a%%b`\n\n%% start\n  %% position\n  %% note\n%% end\n");
  });

  it("gives the document back as it was", () => {
    expect(clearLayout(place(flow, at))).toBe(flow);
    expect(clearLayout("layout {\n  a 1,2\n}\n\nstep a\n")).toBe("step a\n");
    expect(clearLayout(flow)).toBe(flow);
  });
});

describe("the area of a service", () => {
  const at = new Map([["cart", { x: 0, y: 0 }], ["pay", { x: 156, y: 0 }], ["ship", { x: 360, y: 0 }]]);
  const size = (x: number, y: number, w: number, h: number) => new Map([["shop", { x, y, w, h }]]);
  const sized = place(flow, at, size(-66, -66, 299.6, 120));

  it("has its size in front of the positions, and then changes only the numbers", () => {
    expect(sized).toBe(`${flow}\nlayout {\n  service shop  -66,-66 300,120\n  cart  0,0\n  pay   156,0\n  ship  360,0\n}\n`);
    compiles(sized);
    expect(place(sized, new Map([["pay", { x: 156, y: 12 }]]), size(-66, -90, 300, 144))).toBe(sized.replace("-66,-66 300,120", "-66,-90 300,144").replace("156,0", "156,12"));
    expect(place(sized, new Map(), new Map([["nobody", { x: 0, y: 0, w: 1, h: 1 }]]))).toBe(sized);
  });

  it("is written into a block that is there, whatever that has", () => {
    const text = "service s { }\nservice other {}\nstep a\n";
    const both = new Map([["s", { x: 1, y: 2, w: 3, h: 4 }], ["other", { x: 5, y: 6, w: 7, h: 8 }]]);
    const lines = "  service s      1,2 3,4\n  service other  5,6 7,8\n";
    expect(place(`${text}layout {}\n`, new Map(), both)).toBe(`${text}layout {\n${lines}}\n`);
    expect(place(`${text}layout {\n  a 1,2\n}\n`, new Map([["a", { x: 3, y: 4 }]]), both)).toBe(`${text}layout {\n${lines}  a 3,4\n}\n`);
    expect(place(text, new Map(), both)).toBe(`${text}\nlayout {\n${lines}}\n`);
    compiles(place(`${text}layout { a 1,2 }\n`, new Map(), both));
  });

  it("gives its size up, and keeps it under another name", () => {
    expect(place(sized, new Map(), new Map([["shop", null]]))).toBe(place(flow, at));
    expect(place(flow, new Map(), new Map([["shop", null]]))).toBe(flow);
    const renamed = renameService(sized, "shop", "front desk");
    expect(renamed).toContain('service `front desk` "Sells" {');
    expect(renamed).toContain("  service `front desk` -66,-66 300,120\n");
    compiles(renamed);
    // Another service of that name has left its size behind
    expect(renameService(sized.replace("layout {\n", "layout {\n  service store  0,0 9,9\n"), "shop", "store")).toBe(renameService(sized, "shop", "store"));
  });

  it("goes, and its shapes stay or go with it", () => {
    const stay = removeService(sized, "shop", "stay");
    expect(stay).toBe('%% A small shop\n\nstep   ship  "Ship it"  %% by hand\nstart  cart  "Cart"\nstep   pay   "Pay"\n\ncart -> pay\npay  -> ship  "paid"\n\nlayout {\n  cart  0,0\n  pay   156,0\n  ship  360,0\n}\n');
    const go = removeService(sized, "shop", "go");
    expect(go).toBe('%% A small shop\n\nstep   ship  "Ship it"  %% by hand\n\n\nlayout {\n  ship  360,0\n}\n');
    for (const source of [stay, go]) compiles(source);
    expect(removeService("service s {\n}\nstep a\n", "s", "go")).toBe("step a\n");
    expect(removeService(sized, "nobody", "go")).toBe(sized);
  });

  it("keeps comments on service braces when removing the service or ending a plan", () => {
    const source = 'service shop "100%%" { %% start\n  step a\n} %% end\n\nstep b\n';
    const kept = "%% start\n%% end\n\nstep b\n";
    expect(removeService(source, "shop", "go")).toBe(kept);
    expect(keepVersion(source.replace("  step", "- step"), "to-be")).toBe(kept);
    expect(keepVersion(source.replace("  step", "+ step"), "as-is")).toBe(kept);
    expect(removeService("service shop { step a } %% end\n", "shop", "stay")).toContain("%% end\n");
  });

  it("stays in the text with a comment that is in it, and with the shapes as is", () => {
    const noted = sized.replace('"Sells" {\n', '"Sells" {\n  %% the money\n');
    expect(removeService(noted, "shop", "go")).toContain('service shop "Sells" {\n  %% the money\n}\n');
    const plan = removeService(sized, "shop", "stay", true);
    expect(plan).toContain('service shop "Sells" {\n- start  cart  "Cart"\n- step   pay   "Pay"\n}\n');
    expect(plan).not.toContain("service shop  ");
    expect(flowVersion(compileFlow(plan).model!, "to-be").shapes.map((s) => s.service)).toEqual([null, null, null]);
    expect(removeService(sized, "shop", "go", true)).toContain('service shop "Sells" {\n- start  cart  "Cart"\n- step   pay   "Pay"\n}\n');
  });
});

describe("an edit of what is to be", () => {
  it("keeps the line as is, and writes the new one under it with the comment", () => {
    expect(setLabel(flow, "pay", "Take the money", true)).toContain('  start  cart  "Cart"\n- step   pay   "Pay"\n+ step   pay   "Take the money"\n}');
    expect(setLabel(flow, "ship", "Send it", true)).toContain('- step   ship  "Ship it"\n+ step   ship  "Send it"  %% by hand\n');
    expect(setKind(flow, "pay", "choice", true)).toContain('- step   pay   "Pay"\n+ choice pay   "Pay"\n');
    expect(setConnectionLabel(flow, 0, "go", true)).toContain('- cart -> pay\n+ cart -> pay   "go"\npay  -> ship');
    expect(setAsync(flow, 1, true, true)).toContain('- pay  -> ship  "paid"\n+ pay  ~> ship  "paid"\n');
    expect(reconnect(flow, 0, "to", "ship", true)).toContain("- cart -> pay\n+ cart -> ship\n");
    expect(setOutcome(flow, 1, "fail", true)).toContain('- pay  -> ship  "paid"\n+ pay  -> ship  fail "paid"\n');
  });

  it("edits the line of the chosen version even when both connections say the same", () => {
    const plan = 'start a\nend b\n- a -> b "check"  %% today\n+ a -> b "check"  %% tomorrow\n';
    const model = compileFlow(plan).model!;
    const [was] = flowVersion(model, "as-is").connections;
    const [now] = flowVersion(model, "to-be").connections;
    expect(setConnectionLabel(plan, was.index, "review")).toBe(plan.replace('- a -> b "check"', '- a -> b "review"'));
    expect(setAsync(plan, was.index, true)).toBe(plan.replace("- a ->", "- a ~>"));
    expect(remove(plan, { connections: [was.index] })).toBe(plan.replace('- a -> b "check"  ', ""));
    expect(setOutcome(plan, now.index, "pass", true)).toBe(plan.replace("+ a -> b", "+ a -> b pass"));
  });

  it("changes a line that is marked already in its place", () => {
    const once = setLabel(flow, "pay", "Take the money", true);
    expect(setKind(once, "pay", "choice", true)).toBe(once.replace("+ step   pay", "+ choice pay"));
    const added = addShape(flow, "store", { service: "shop", label: "Orders", tracked: true });
    expect(added.source).toContain('  step   pay   "Pay"\n+ store  store1 "Orders"\n}');
    expect(setLabel(added.source, "store1", "Sales", true)).toBe(added.source.replace("Orders", "Sales"));
  });

  it("is one line again when it says what the line as is says", () => {
    for (const [there, back] of [
      [(s: string) => setLabel(s, "pay", "Take", true), (s: string) => setLabel(s, "pay", "Pay", true)],
      [(s: string) => setLabel(s, "ship", "Send", true), (s: string) => setLabel(s, "ship", "Ship it", true)],
      [(s: string) => setKind(s, "cart", "end", true), (s: string) => setKind(s, "cart", "start", true)],
      [(s: string) => setAsync(s, 0, true, true), (s: string) => setAsync(s, 1, false, true)],
      [(s: string) => setOutcome(s, 1, "pass", true), (s: string) => setOutcome(s, 2, null, true)],
      [(s: string) => reconnect(s, 1, "from", "cart", true), (s: string) => reconnect(s, 2, "from", "pay", true)],
      [(s: string) => moveToService(s, ["cart"], null, true), (s: string) => moveToService(s, ["cart"], "shop", true)],
      [(s: string) => remove(s, { connections: [1] }, true), (s: string) => connect(s, { from: "pay", to: "ship", label: "paid" }, true)],
    ] as const) {
      expect(there(flow)).not.toBe(flow);
      expect(back(there(flow))).toBe(flow);
    }
  });

  it("writes what is new with a mark, in the columns of the lines around it", () => {
    expect(addShape(flow, "step", { tracked: true }).source).toContain('step   ship  "Ship it"  %% by hand\n+ step   step1\n');
    expect(addShape("", "start", { tracked: true }).source).toBe("+ start  start1\n");
    expect(addShape(addShape(flow, "step", { tracked: true }).source, "end").source).toContain("+ step   step1\nend    end1\n");
    const linked = connect(flow, { from: "cart", to: "ship", label: "gift" }, true);
    expect(linked).toContain('cart -> pay\n+ cart -> ship  "gift"\npay  -> ship  "paid"\n');
    expect(connect(linked, { from: "cart", to: "ship", label: "gift" }, true)).toBe(linked);
    // What the other version has already is in both now
    expect(connect(linked, { from: "cart", to: "ship", label: "gift" })).toBe(linked.replace("+ cart", "cart"));
  });

  it("marks what goes, and drops what was only to be", () => {
    const gone = remove(flow, { shapes: ["pay"], connections: [1] }, true);
    expect(gone).toContain('- step   pay   "Pay"\n}');
    expect(gone).toContain('cart -> pay\n- pay  -> ship  "paid"\n');
    expect(remove(gone, { shapes: ["pay"], connections: [0, 1] }, true)).toBe(gone);
    const added = connect(addShape(flow, "end", { tracked: true }).source, { from: "ship", to: "end1" }, true);
    const placed = `${added}\nlayout {\n  cart  0,0\n  end1  9,9\n}\n`;
    expect(remove(placed, { shapes: ["end1"] }, true)).toBe(`${flow}\nlayout {\n  cart  0,0\n}\n`);
    // A changed one is gone, and still what it was
    expect(remove(setLabel(flow, "pay", "Take", true), { shapes: ["pay"] }, true)).toBe(flow.replace("  step   pay", "- step   pay"));
    // Between what goes and what is new there is no connection left
    const between = connect(addShape(flow, "end", { tracked: true }).source, { from: "pay", to: "end1" }, true);
    expect(remove(between, { shapes: ["pay"] }, true)).not.toContain("pay -> end1");
  });

  it("opens a block on one line, and leaves the version as is to a plain edit", () => {
    expect(setLabel("service s { step a }\n", "a", "A", true)).toBe('service s {\n- step a\n+ step a "A" }\n');
    const both = setLabel(flow, "pay", "Take", true);
    expect(setLabel(both, "pay", "Till")).toContain('- step   pay   "Till"\n+ step   pay   "Take"\n');
    expect(remove(both, { shapes: ["pay"] })).toContain('"Cart"\n+ step   pay   "Take"\n}');
    expect(setLabel(remove(flow, { shapes: ["pay"] }, true), "pay", "x", true)).toBe(remove(flow, { shapes: ["pay"] }, true));
  });

  it("gives a shape that changes one position", () => {
    const both = setLabel(flow, "pay", "Take", true);
    expect(place(both, new Map([["pay", { x: 1, y: 2 }]]))).toBe(`${both}\nlayout {\n  pay  1,2\n}\n`);
  });
});

describe("taking a change back", () => {
  const link = (source: string, index: number) => ({ connection: compileFlow(source).model!.connections.find((c) => c.index === index)! });

  it("restores a shape that is gone or changed, with its comment", () => {
    for (const change of [(s: string) => remove(s, { shapes: ["ship"] }, true), (s: string) => setLabel(s, "ship", "Send", true), (s: string) => moveToService(s, ["cart"], null, true)])
      expect(restore(change(flow), { shapes: ["cart", "pay", "ship"] })).toBe(flow);
  });

  it("restores a shape in its original service when adjacent lines cross a brace", () => {
    for (const plan of ["service shop { - step a }\n+ step a", "service shop { - step a }\nservice desk { + step a }", "- step a\nservice desk { + step a }"]) {
      const before = flowVersion(compileFlow(plan).model!, "as-is");
      const back = restore(plan, { shapes: ["a"] });
      compiles(back);
      expect(compileFlow(back).model).toEqual(before);
    }
  });

  it("restores a connection, and the shapes it needs", () => {
    const relabelled = setConnectionLabel(flow, 1, "sent", true);
    expect(restore(relabelled, link(relabelled, 2))).toBe(flow);
    const cut = remove(flow, { connections: [0] }, true);
    expect(restore(cut, link(cut, 0))).toBe(flow);
    const without = remove(flow, { shapes: ["pay"] }, true);
    expect(restore(without, link(without, 0))).toBe(flow);
    // The shape at its other end may go on being another one
    const more = setLabel(without, "ship", "Send", true);
    expect(restore(more, link(more, 1))).toBe(setLabel(flow, "ship", "Send", true));
  });

  it("ends with one version and no marks", () => {
    const plan = `service old {\n- step   mail  "Send a mail"\n}\n\n${flow}\nlayout {\n  mail  0,0\n  pay   1,2\n}\n`.replace("cart -> pay", "cart -> mail\n+ cart -> pay\nmail -> pay");
    const change = setLabel(plan, "pay", "Take", true);
    expect(keepVersion(change, "to-be")).toBe(`${flow.replace('"Pay"', '"Take"')}\nlayout {\n  pay   1,2\n}\n`);
    expect(keepVersion(change, "as-is")).toBe(plan.replace("- step", "  step").replace("+ cart -> pay\n", ""));
    expect(keepVersion(flow, "to-be")).toBe(flow);
    // Wherever the layout is, the size of a service that goes is gone with it
    const sized = plan.replace("layout {\n", "layout {\n  service old  0,0 120,96\n  service shop  0,120 300,120\n");
    const [, layout] = /\n(layout \{[^}]*\}\n)$/.exec(sized)!;
    for (const source of [sized, `${layout}\n${sized.replace(`\n${layout}`, "")}`]) {
      expect(keepVersion(source, "as-is")).toContain("service old  0,0 120,96\n");
      const kept = keepVersion(source, "to-be");
      expect(kept).not.toContain("old");
      expect(kept).toContain("layout {\n  service shop  0,120 300,120\n  pay   1,2\n}\n");
      compiles(kept);
      // With a comment the service stays, but there is nothing to draw an area around
      const noted = keepVersion(source.replace(/(service old.*\{\n)/, "$1  %% why\n"), "to-be");
      expect(noted).toMatch(/service old.*\{\n  %% why\n\}/);
      expect(noted).not.toContain("0,0 120,96");
    }
  });
});

describe("any edits in a row", () => {
  /** The same numbers every time */
  function* numbers(seed: number): Generator<number, never> {
    for (let v = seed; ; ) yield (v = (v * 48271) % 2147483647);
  }
  /** What a flow says, however it is written: without places, and without the order of its lines */
  const says = ({ shapes, connections }: FlowModel) => [
    shapes.map((s) => [s.name, s.kind, s.label, s.service].join("|")).sort(),
    connections.map((c) => [c.from, c.async, c.to, c.outcome, c.label].join("|")).sort(),
  ];
  const model = (source: string): FlowModel => {
    const { model, diagnostics } = compileFlow(source);
    expect(diagnostics.filter((d) => d.severity === "error"), source).toEqual([]);
    return model!;
  };

  it("never change the version as is, and do to the other one what they do to a flow of its own", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const random = numbers(seed * 7919);
      const pick = <T>(items: readonly T[]): T => items[random.next().value % items.length];
      let source = flow;
      const asIs = says(model(flow));
      for (let i = 0; i < 14; i++) {
        const toBe = flowVersion(model(source), "to-be");
        const alone = keepVersion(source, "to-be");
        expect(says(model(alone)), source).toEqual(says(toBe));
        if (!toBe.shapes.length) break;
        const [name, other] = [pick(toBe.shapes).name, pick(toBe.shapes).name];
        const said = pick(["One", "Two", "Cart", "Pay", ""]);
        const links = model(alone).connections;
        const n = links.length ? random.next().value % links.length : 0;
        const index = toBe.connections[n]?.index ?? -1;
        const kind = pick(NODE_KINDS);
        const service = pick(["shop", "depot", null]);
        const home = toBe.shapes.find((s) => s.name === name)!.service;
        const waits = pick([true, false]);
        const outcome = pick([...OUTCOMES, null]);
        const color = pick([...SHAPE_COLORS, null]);
        const fate = pick(["stay", "go"] as const);
        const edit = pick<(s: string, index: number, tracked: boolean) => string>([
          (s, _, t) => setLabel(s, name, said, t),
          (s, _, t) => setKind(s, name, kind, t),
          (s, _, t) => moveToService(s, [name, other], service, t),
          (s, _, t) => remove(s, { shapes: [name] }, t),
          (s, _, t) => removeService(s, home ?? "shop", fate, t),
          (s) => place(s, new Map([[name, { x: i, y: 0 }]]), new Map([[home ?? "shop", { x: 0, y: i, w: 120, h: 96 }]])),
          (s, i, t) => remove(s, { connections: [i] }, t),
          (s, i, t) => setConnectionLabel(s, i, said, t),
          (s, i, t) => setAsync(s, i, waits, t),
          (s, i, t) => setOutcome(s, i, outcome, t),
          (s) => setColor(s, [name, other], color),
          (s) => setMeaning(s, color ?? "red", said),
          (s, i, t) => reconnect(s, i, "to", other, t),
          (s, _, t) => connect(s, { from: name, to: other, label: said || null }, t),
          (s, _, t) => connect(addShape(s, kind, { name: `new${i}`, service: home, tracked: t }).source, { from: name, to: `new${i}` }, t),
        ]);
        const next = edit(source, index, true);
        expect(says(flowVersion(model(next), "as-is")), `${source}\n=>\n${next}`).toEqual(asIs);
        expect(says(flowVersion(model(next), "to-be")), `${source}\n=>\n${next}`).toEqual(says(model(edit(alone, n, false))));
        source = next;
      }
      // All of it can be taken back, one part after the other
      for (let i = 0; i < 80; i++) {
        const { shapes, connections } = model(source);
        const shape = shapes.find((s) => s.change);
        const connection = connections.find((c) => c.change);
        if (shape) source = shape.change!.kind === "added" ? remove(source, { shapes: [shape.name] }, true) : restore(source, { shapes: [shape.name] });
        else if (connection) source = connection.change!.kind === "added" ? remove(source, { connections: [connection.index] }, true) : restore(source, { connection });
        else break;
      }
      expect(says(model(source)), source).toEqual(asIs);
      expect(source).not.toMatch(/^\s*[-+] /m);
    }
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
