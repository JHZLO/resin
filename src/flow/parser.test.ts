import { describe, expect, it } from "vitest";
import { parseFlow } from "./parser.ts";

const doc = (source: string) => {
  const r = parseFlow(source);
  expect(r.diagnostics, source).toEqual([]);
  return r.doc;
};
/** What is wrong with a source: [line:col+len, message, hint] */
const wrong = (source: string) => parseFlow(source).diagnostics.map((d) => [`${d.span.line}:${d.span.col}+${d.span.len}`, d.message, d.hint ?? null]);

const KINDS = "a shape is `start`, `step`, `choice`, `store` or `end`";
const LINES = "a line is a shape, a connection, a `service`, the `colors` or the `layout`";
const COLORS = "a color is `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple` or `pink`";
const COLOR = "write `name color`, a shape and the color of its edge";
const AFTER = "a connection ends with `pass` or `fail`, a string, or both in that order";
const POSITION = "write `name x,y`, the middle of the shape";
const AREA = "write `service name x,y width,height`, the top left corner and the size of its area";

describe("parseFlow", () => {
  it("reads the five kinds of shape, with and without what they say", () => {
    const { nodes } = doc('start a\nstep b "Do it"\nchoice c "Sure?"\nstore d\nend e "Done"');
    expect(nodes.map((n) => [n.kind, n.name.text, n.label?.text ?? null, n.service])).toEqual([
      ["start", "a", null, null],
      ["step", "b", "Do it", null],
      ["choice", "c", "Sure?", null],
      ["store", "d", null, null],
      ["end", "e", "Done", null],
    ]);
  });

  it("knows where every part of a shape is written", () => {
    const [n] = doc('\n  step   pay  "Pay now"  %% soon').nodes;
    expect(n.kindSpan).toEqual({ line: 2, col: 3, len: 4 });
    expect(n.name.span).toEqual({ line: 2, col: 10, len: 3 });
    expect(n.label!.span).toEqual({ line: 2, col: 15, len: 9 });
    expect(n.span).toEqual({ line: 2, col: 3, len: 21 });
  });

  it("reads -> as waiting and ~> as not waiting, with what the arrow says", () => {
    const { connections } = doc('a -> b\nb  ~> c  "mail"');
    expect(connections.map((c) => [c.from.text, c.to.text, c.async, c.label?.text ?? null])).toEqual([
      ["a", "b", false, null],
      ["b", "c", true, "mail"],
    ]);
    expect(connections[0].span).toEqual({ line: 1, col: 1, len: 6 });
    expect(connections[1].arrow).toEqual({ line: 2, col: 4, len: 2 });
    expect(connections[1].span).toEqual({ line: 2, col: 1, len: 15 });
  });

  it("reads what an answer means, in front of what it says", () => {
    const { connections } = doc('a -> b pass "yes"\na -> c  fail\na -> pass\nfail -> pass fail "pass"\n`pass` -> `fail`');
    expect(connections.map((c) => [c.from.text, c.to.text, c.outcome?.value ?? null, c.label?.text ?? null])).toEqual([
      ["a", "b", "pass", "yes"],
      ["a", "c", "fail", null],
      ["a", "pass", null, null],
      ["fail", "pass", "fail", "pass"],
      ["pass", "fail", null, null],
    ]);
    expect(connections[0].outcome!.span).toEqual({ line: 1, col: 8, len: 4 });
    expect(connections[0].span).toEqual({ line: 1, col: 1, len: 17 });
    expect(connections[1].span).toEqual({ line: 2, col: 1, len: 12 });
  });

  it("gives the shapes of a service their service, and keeps document order", () => {
    const { nodes, services } = doc('step a\nservice pay "Charges cards" {\n  step b\n\n  %% the money\n  store c\n}\nservice empty {\n}\nstep d');
    expect(nodes.map((n) => [n.name.text, n.service?.text ?? null])).toEqual([["a", null], ["b", "pay"], ["c", "pay"], ["d", null]]);
    expect(services.map((s) => [s.name.text, s.description])).toEqual([["pay", "Charges cards"], ["empty", null]]);
    expect(services[0].span).toEqual({ line: 2, col: 1, len: 7 });
    expect(services[0].close).toEqual({ line: 7, col: 1, len: 1 });
  });

  it("reads positions, also negative ones", () => {
    const { layout } = doc("layout {\n  a  24,-96\n  `my shape`  -12 , 0\n}");
    expect(layout!.positions.map((p) => [p.name.text, p.x, p.y])).toEqual([["a", 24, -96], ["my shape", -12, 0]]);
    expect(layout!.positions[0].at).toEqual({ line: 2, col: 6, len: 6 });
    expect(layout!.positions[0].span).toEqual({ line: 2, col: 3, len: 9 });
    expect(layout!.close).toEqual({ line: 4, col: 1, len: 1 });
  });

  it("reads the size of a service's area, and a shape that is called service", () => {
    const { layout } = doc("layout {\n  service  pay  -60,-90 360,240\n  service `my shop` 0,0 12 , 24\n  service 1,2\n}");
    expect(layout!.areas.map((a) => [a.name.text, a.x, a.y, a.w, a.h])).toEqual([["pay", -60, -90, 360, 240], ["my shop", 0, 0, 12, 24]]);
    expect(layout!.areas[0].at).toEqual({ line: 2, col: 17, len: 15 });
    expect(layout!.areas[0].span).toEqual({ line: 2, col: 3, len: 29 });
    expect(layout!.positions.map((p) => p.name.text)).toEqual(["service"]);
  });

  it("reads the colors of shapes, also of one that is called like a color", () => {
    const { colors } = doc("step red\ncolors {\n  red  blue\n  `my shape`  pink\n}");
    expect(colors!.entries.map((e) => [e.name.text, e.color])).toEqual([["red", "blue"], ["my shape", "pink"]]);
    expect(colors!.entries[1].at).toEqual({ line: 4, col: 15, len: 4 });
    expect(colors!.entries[1].span).toEqual({ line: 4, col: 3, len: 16 });
    expect(colors!.close).toEqual({ line: 5, col: 1, len: 1 });
    expect(doc("colors { a red }").colors!.entries).toHaveLength(1);
    expect(doc("colors {}").colors!.entries).toEqual([]);
  });

  it("reads what a color means, and tells it from a shape of that name by what follows", () => {
    const { colors } = doc('step blue\ncolors {\n  blue   "A person does this"\n  blue   red\n  red    "" %% nobody knows\n  `red`  pink\n}');
    expect(colors!.meanings.map((m) => [m.color, m.label.text])).toEqual([["blue", "A person does this"], ["red", ""]]);
    expect(colors!.meanings[0]).toMatchObject({ at: { line: 3, col: 3, len: 4 }, label: { span: { line: 3, col: 10, len: 20 } }, span: { line: 3, col: 3, len: 27 } });
    expect(colors!.entries.map((e) => [e.name.text, e.color])).toEqual([["blue", "red"], ["red", "pink"]]);
    expect(doc('colors { blue "Wait" }').colors!.meanings).toHaveLength(1);
  });

  it("leaves the word colors to a shape of that name", () => {
    const { nodes, connections, colors } = doc("step colors\ncolors -> colors\ncolors {\n  colors red\n}");
    expect([nodes[0].name.text, connections[0].to.text, colors!.entries[0].name.text]).toEqual(["colors", "colors", "colors"]);
  });

  it("tells a flow without a layout from one with an empty layout", () => {
    expect(doc("step a").layout).toBeNull();
    expect(doc("step a\nlayout {}").layout!.positions).toEqual([]);
  });

  it("accepts a block on one line, and a document of nothing", () => {
    expect(doc("service s { step a }").nodes[0].service!.text).toBe("s");
    expect(doc("layout { a 1,2 }").layout!.positions).toHaveLength(1);
    expect(doc("%% nothing yet\n\n")).toEqual({ nodes: [], connections: [], services: [], colors: null, layout: null });
  });

  it("lets a shape be called like a keyword, because keywords are contextual", () => {
    const { nodes, connections } = doc("step start\nend layout\nstep service\nstart -> layout\nlayout -> service\nservice ~> start");
    expect(nodes.map((n) => [n.kind, n.name.text])).toEqual([["step", "start"], ["end", "layout"], ["step", "service"]]);
    expect(connections.map((c) => [c.from.text, c.to.text])).toEqual([["start", "layout"], ["layout", "service"], ["service", "start"]]);
  });

  it("never reads a backtick name as a keyword", () => {
    const { nodes, connections } = doc("step `주문 확정`\nstep `step`\n`step` -> `주문 확정`");
    expect(nodes.map((n) => n.name)).toMatchObject([{ text: "주문 확정", quoted: true }, { text: "step", quoted: true }]);
    expect(connections[0]).toMatchObject({ from: { text: "step", quoted: true }, to: { text: "주문 확정" } });
    expect(wrong("`step` a")).toEqual([["1:8+1", "expected `->` or `~>` after `step`, found `a`", LINES]]);
  });

  it("unescapes quotes and backslashes in what a shape says", () => {
    expect(doc('step a "say \\"hi\\" \\\\ %% -> {"').nodes[0].label!.text).toBe('say "hi" \\ %% -> {');
  });
});

describe("a line that is not a statement", () => {
  it.each([
    ['decision paid "Paid?"', "1:1+8", "unknown kind of shape `decision`", KINDS],
    ["service s {\n  box a\n}", "2:3+3", "unknown kind of shape `box`", KINDS],
    ["cart", "1:5+0", "expected `->` or `~>` after `cart`, found end of file", LINES],
    ['cart "yes" -> pay', "1:6+5", "expected `->` or `~>` after `cart`, found a string", LINES],
    ["layout\n", "1:7+1", "expected `->` or `~>` after `layout`, found end of line", LINES],
    ['"Pay"', "1:1+5", "unexpected a string", LINES],
    ["-> pay", "1:1+2", "unexpected `->`", LINES],
    ["}", "1:1+1", "unexpected `}`", "remove `}` because there is no block to close here"],
  ])("%j", (source, at, message, hint) => {
    expect(wrong(source)).toEqual([[at, message, hint]]);
  });
});

describe("a statement that is not finished, or goes on", () => {
  it.each([
    ["choice", "1:7+0", "expected a name for the choice, found end of file", 'write `choice name "what it says"`'],
    ['step "Pay"', "1:6+5", "expected a name for the step, found a string", 'write `step name "what it says"`'],
    ["step pay now", "1:10+3", "unexpected `now`", "one statement per line"],
    ["step a -> b", "1:8+2", "unexpected `->`", "one statement per line"],
    ["a ->\n", "1:5+1", "expected the shape the connection leads to, found end of line", null],
    ["a -> b yes", "1:8+3", "unexpected `yes`", AFTER],
    ['a -> b "yes" pass', "1:14+4", "unexpected `pass`", AFTER],
    ["a -> b pass fail", "1:13+4", "unexpected `fail`", AFTER],
    ["a -> b `pass`", "1:8+6", "unexpected `pass`", AFTER],
    ["step a pass", "1:8+4", "unexpected `pass`", "one statement per line"],
    ["a -> b ~> c", "1:8+2", "a connection joins two shapes", "write the next one on its own line: `b -> ...`"],
    ["service {\n}", "1:9+1", "expected a service name, found `{`", "write `service name {`"],
    ["service s x {\n}", "1:11+1", "expected `{`, found `x`", null],
    ["service s {\n} x", "2:3+1", "unexpected `x`", "one statement per line"],
    ["service s {\n  step a\n", "1:9+1", "service `s` is missing its closing `}`", "add `}` at the end of the block"],
    ["layout {\n  a 1,2\n", "1:1+6", "`layout` is missing its closing `}`", "add `}` at the end of the block"],
    ["colors {\n  a red\n", "1:1+6", "`colors` is missing its closing `}`", "add `}` at the end of the block"],
    ["colors {\n  a rot\n}", "2:5+3", "unknown color `rot`", COLORS],
    ["colors {\n  a `red`\n}", "2:5+5", "unknown color `red`", COLORS],
    ["colors {\n  a\n}", "2:4+1", "expected a color for `a`, found end of line", COLOR],
    ["colors {\n  a red blue\n}", "2:9+4", "unexpected `blue`", "one statement per line"],
    ['colors {\n  rot "Wait"\n}', "2:3+3", "unknown color `rot`", COLORS],
    ['colors {\n  a red "Wait"\n}', "2:9+6", "unexpected a string", 'what a color means is a line of its own: `red "..."`'],
    ['colors {\n  `red` "Wait"\n}', "2:9+6", "expected a color for `red`, found a string", COLOR],
    ["colors {\n  red\n}", "2:6+1", "expected a color for `red`, found end of line", 'write `red "what it means"`, or `name color` for a shape'],
    ['colors {\n  red "Wait" blue\n}', "2:14+4", "unexpected `blue`", "one statement per line"],
  ])("%j", (source, at, message, hint) => {
    expect(wrong(source)).toEqual([[at, message, hint]]);
  });
});

describe("what does not go into a block", () => {
  it("rejects a connection written inside a service, and says where it goes", () => {
    expect(wrong("service s {\n  step a\n  a -> a\n  start ~> a\n}")).toEqual([
      ["3:3+1", "connections are written outside services", "move it below the closing `}` of `s`"],
      ["4:3+5", "connections are written outside services", "move it below the closing `}` of `s`"],
    ]);
  });

  it("rejects a service inside a service, and reads on after it", () => {
    const source = "service s {\n  service t {\n    step x\n  }\n  step y\n}\nstep z";
    expect(wrong(source)).toEqual([["2:3+7", "services cannot be nested", "close `s` before opening another service"]]);
    expect(parseFlow(source).doc.nodes.map((n) => [n.name.text, n.service?.text ?? null])).toEqual([["y", "s"], ["z", null]]);
  });

  it("rejects a layout inside a service without taking its closing brace for the service's", () => {
    const source = "service s {\n  step a\n  layout {\n    a 1,2\n  }\n  step b\n}\nstep c";
    expect(wrong(source)).toEqual([["3:3+6", "expected a shape in service `s`, found `layout`", KINDS]]);
    expect(parseFlow(source).doc.nodes.map((n) => [n.name.text, n.service?.text ?? null])).toEqual([["a", "s"], ["b", "s"], ["c", null]]);
  });

  it("rejects a second block of colors and keeps the first", () => {
    const source = "step a\ncolors {\n  a red\n}\ncolors {\n  a blue\n}";
    expect(wrong(source)).toEqual([["5:1+6", "a document has one `colors`", "the first one is on line 2"]]);
    expect(parseFlow(source).doc.colors!.entries.map((e) => e.color)).toEqual(["red"]);
  });

  it("rejects a second layout and keeps the first", () => {
    const source = "step a\nlayout {\n  a 1,2\n}\nlayout {\n  a 3,4\n}";
    expect(wrong(source)).toEqual([["5:1+6", "a document has one `layout`", "the first one is on line 2"]]);
    expect(parseFlow(source).doc.layout!.positions.map((p) => p.x)).toEqual([1]);
  });

  it.each([
    ["a", "2:4+1", "expected the x coordinate, found end of line"],
    ["a 1", "2:6+1", "expected `,` between x and y, found end of line"],
    ["a 1 2", "2:7+1", "expected `,` between x and y, found `2`"],
    ["a 1,b", "2:7+1", "expected the y coordinate, found `b`"],
    ["a 1.5,2", "2:6+1", "expected `,` between x and y, found `.`"],
    ['"a" 1,2', "2:3+3", "expected the name of a shape, found a string"],
  ])("rejects the position %j", (entry, at, message) => {
    expect(wrong(`layout {\n  ${entry}\n}`)).toEqual([[at, message, POSITION]]);
  });

  it.each([
    ["service s", "2:12+1", "expected the x coordinate, found end of line"],
    ["service s 1,2", "2:16+1", "expected the width, found end of line"],
    ["service s 1,2 3", "2:18+1", "expected `,` between width and height, found end of line"],
    ["service s 1,2 3,x", "2:19+1", "expected the height, found `x`"],
  ])("rejects the size %j", (entry, at, message) => {
    expect(wrong(`layout {\n  ${entry}\n}`)).toEqual([[at, message, AREA]]);
  });

  it("rejects what comes after the size of an area", () => {
    expect(wrong("layout {\n  service s 1,2 3,4 5\n}")).toEqual([["2:21+1", "unexpected `5`", "one statement per line"]]);
  });
});

describe("recovery", () => {
  it.each([
    ["colors {\n  a red\n}\n  b blue\n  c orange\n}", "3:1+1"],
    ['colors {\n  a red\n}\n  red "Wait"\n  b red\n}', "3:1+1"],
    ["layout {\n  a 1,2\n}\n  b 3,4\n  c 5,6\n}", "3:1+1"],
    ["layout { }\n  service shop -60,0 300,120\n  a 1,2\n}", "1:10+1"],
  ])("keeps reading entries after an extra closing brace: %j", (source, at) => {
    expect(wrong(source)).toEqual([[at, "unexpected `}`", "remove the extra `}`"]]);
  });

  it("keeps reading a block when its opening brace is on the next line", () => {
    expect(wrong("service s\n{\n  step a\n}")).toEqual([["2:1+1", "unexpected `{`", "move `{` to the end of the previous line"]]);
  });

  it("does not skip the rest of a block for an extra opening brace after an entry", () => {
    const source = "layout {\n  a 1,2 {\n  b 3,4\n}";
    expect(wrong(source)).toEqual([["2:9+1", "unexpected `{`", "remove the extra `{`"]]);
    expect(parseFlow(source).doc.layout!.positions.map((p) => p.name.text)).toEqual(["b"]);
  });

  it.each([
    ["service s\n  step a\n}", "1:10+1"],
    ["colors\n  a red\n}", "1:7+1"],
    ["layout\n  a 1,2\n}", "1:7+1"],
  ])("reads the lines up to a stray closing brace after an unfinished block header: %j", (source, at) => {
    expect(wrong(source)).toEqual([[at, "expected `{`, found end of line", "add `{` at the end of this line"]]);
  });

  it("does not let a stray brace take the closing brace of a service", () => {
    const source = "service s {\n  {\n  step a\n}\nstep b";
    expect(wrong(source)).toEqual([["2:3+1", "unexpected `{`", "remove the extra `{`"]]);
    expect(parseFlow(source).doc.nodes.map((n) => n.service?.text)).toEqual(["s", undefined]);
  });

  it.each([
    ["service shop {\n  start a\nend b\na -> b\nb ~> a\ncolors { b red }\nlayout { a 1,2 }", "4:1+1", "service `shop`"],
    ["service s {\n  step a\nservice t { step b }\na -> b", "3:1+7", "service `s`"],
    ["service s {\n  step a\n  + a ~> b\n- a -> b", "3:3+1", "service `s`"],
    ["layout {\n  a 1,2\nstep b\nb -> a\ncolors { b red }", "3:1+4", "`layout`"],
    ["colors {\n  a red\nstep b\nb -> a\nlayout { a 1,2 }", "3:1+4", "`colors`"],
    ["colors {\n  step red\nlayout { step 1,2 }", "3:1+6", "`colors`"],
    ["layout {\n  service s 1,2 3,4\nservice t { step a }", "3:1+7", "`layout`"],
  ])("resumes outside an unclosed block at the first statement that cannot belong to it: %j", (source, at, block) => {
    expect(wrong(source)).toEqual([[at, `${block} is missing its closing \`}\``, "insert `}` before this line"]]);
  });

  it("keeps unfinished lines on either side of a missing brace and still reads later blocks", () => {
    const source = "service s {\n  step\n  step a\na ->\na -> b\nlayout { a 1,2 }\nchoice";
    expect(wrong(source)).toEqual([
      ["2:7+1", "expected a name for the step, found end of line", 'write `step name "what it says"`'],
      ["4:1+1", "service `s` is missing its closing `}`", "insert `}` before this line"],
      ["4:5+1", "expected the shape the connection leads to, found end of line", null],
      ["7:7+0", "expected a name for the choice, found end of file", 'write `choice name "what it says"`'],
    ]);
    const { connections, layout } = parseFlow(source).doc;
    expect(connections.map((c) => c.to.text)).toEqual(["b"]);
    expect(layout!.positions.map((p) => p.name.text)).toEqual(["a"]);
  });

  it("does not lose the rest of the document to a stray opening brace", () => {
    const source = "{\nstep a\nstep\nstep b";
    expect(wrong(source)).toEqual([
      ["1:1+1", "unexpected `{`", "remove `{` or start a block with `service name`, `colors` or `layout`"],
      ["3:5+1", "expected a name for the step, found end of line", 'write `step name "what it says"`'],
    ]);
    expect(parseFlow(source).doc.nodes.map((n) => n.name.text)).toEqual(["a", "b"]);
  });

  it("keeps names that look like keywords, braces in labels and comments, and one-line blocks", () => {
    const source = 'service s "}" { choice step "{" } %% {\nend service\nstep -> service\ncolors { step red }\nlayout { service 1,2 }';
    const { nodes, connections, services, colors, layout } = doc(source);
    expect(nodes.map((n) => [n.name.text, n.service?.text, n.label?.text])).toEqual([["step", "s", "{"], ["service", undefined, undefined]]);
    expect(connections[0].to.text).toBe("service");
    expect(services[0].description).toBe("}");
    expect(colors!.entries[0].name.text).toBe("step");
    expect(layout!.positions[0].name.text).toBe("service");
  });

  it("reports every wrong line in one run and keeps the right ones", () => {
    const source = "step a\nstep\nfoo b\nservice s {\n  bar\n  step c\n}\na ->\na -> c\nlayout {\n  a 1\n  c 1,2\n}";
    const r = parseFlow(source);
    expect(r.diagnostics.map((d) => d.span.line)).toEqual([2, 3, 5, 8, 11]);
    expect(r.doc.nodes.map((n) => n.name.text)).toEqual(["a", "c"]);
    expect(r.doc.connections).toHaveLength(1);
    expect(r.doc.layout!.positions.map((p) => p.name.text)).toEqual(["c"]);
  });

  it("skips the whole block of a wrong line, so its closing brace is not a second error", () => {
    for (const head of ["group g", "service", 'service s "x" y', "step a", ""]) {
      const source = `${head} {\n  step x\n}\nstep y`;
      expect(wrong(source), source).toHaveLength(1);
      expect(parseFlow(source).doc.nodes.map((n) => n.name.text), source).toEqual(["y"]);
    }
  });

  it("leaves the closing brace to a service on one line", () => {
    expect(wrong("service s { box a }\nstep b")).toEqual([["1:13+3", "unknown kind of shape `box`", KINDS]]);
  });

  it("reports what the lexer found as well", () => {
    expect(wrong("step 주문\nstep b @").map(([at, message]) => [at, message])).toEqual([
      ["1:6+2", "names with non-ASCII letters must be wrapped in backticks"],
      ["2:8+1", "unexpected character `@`"],
    ]);
  });

  it("reads the version a shape or a connection is only in", () => {
    const { nodes, connections } = doc('service s {\n- step a "Old"\n  + step a "New"\n}\n-step b\nstep c\n- a -> b\n+ `a` ~> c "mail"\na -> c');
    expect(nodes.map((n) => [n.name.text, n.mark?.version ?? null])).toEqual([["a", "as-is"], ["a", "to-be"], ["b", "as-is"], ["c", null]]);
    expect(connections.map((c) => [c.to.text, c.mark?.version ?? null])).toEqual([["b", "as-is"], ["c", "to-be"], ["c", null]]);
    // The mark is part of the statement
    expect(nodes[1].mark!.span).toEqual({ line: 3, col: 3, len: 1 });
    expect(nodes[1].span).toEqual({ line: 3, col: 3, len: 14 });
    expect(connections[0].span).toEqual({ line: 7, col: 1, len: 8 });
  });

  it("rejects a mark on anything else", () => {
    const either = "a mark is for a shape or a connection: `- step old`, `+ a -> b`";
    expect(wrong("+ service s {\n  step a\n}\nstep b")).toEqual([["1:1+1", "a service has no mark", "mark the shapes in it"]]);
    expect(wrong("- layout {\n  a 0,0\n}")).toEqual([["1:1+1", "`layout` has no mark", "a shape stands in the same place as is and to be"]]);
    expect(wrong("+ colors {\n  a red\n}")).toEqual([["1:1+1", "`colors` has no mark", "a shape has the same color as is and to be"]]);
    expect(wrong("+")).toEqual([["1:2+0", "expected a shape or a connection after `+`, found end of file", either]]);
    expect(wrong('- "text"\n+ + step a')).toEqual([
      ["1:3+6", "expected a shape or a connection after `-`, found a string", either],
      ["2:3+1", "expected a shape or a connection after `+`, found `+`", either],
    ]);
    expect(wrong("service s {\n  + a -> b\n}")).toEqual([["2:5+1", "connections are written outside services", "move it below the closing `}` of `s`"]]);
    expect(wrong("- decision a")).toEqual([["1:3+8", "unknown kind of shape `decision`", KINDS]]);
  });
});
