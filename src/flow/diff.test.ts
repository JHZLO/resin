import { describe, expect, it } from "vitest";
import { diffFlow, diffFlowMarkdown, flowVersion } from "./diff.ts";
import { type FlowModel, compileFlow } from "./index.ts";

const model = (source: string): FlowModel => {
  const r = compileFlow(source);
  expect(r.model, JSON.stringify(r.diagnostics)).not.toBeNull();
  return r.model!;
};
const shapes = (m: FlowModel) => m.shapes.map((s) => [s.name, s.change?.kind ?? null]);
const links = (m: FlowModel) => m.connections.map((c) => [`${c.from}>${c.to}`, c.index, c.change?.kind ?? null]);

const FAX = `service shop {
  start  paid   "Order paid"
- step   print  "Print it"
- step   send   "Fax it"
+ step   send   "Send it"
}
service depot {
  step   pick   "Pick it"
- end    out    "Out"
}
+ end  out  "On its way"
+ store log

paid  -> print
print -> send
+ paid -> send
send  -> pick  "order"
- pick -> out  "van"
+ pick ~> out  "van or bike"
+ send ~> log
`;

describe("a document with two versions", () => {
  it("has every shape once, with how it changes and what it was", () => {
    const m = model(FAX);
    expect(shapes(m)).toEqual([["paid", null], ["print", "removed"], ["send", "changed"], ["pick", null], ["out", "changed"], ["log", "added"]]);
    const [, , send, , out] = m.shapes;
    expect(send).toMatchObject({ label: "Send it", change: { details: ["text Fax it → Send it"], was: { label: "Fax it" } } });
    expect(out).toMatchObject({ label: "On its way", service: null, change: { details: ["text Out → On its way", "no longer in service depot"], was: { service: "depot" } } });
  });

  it("takes a connection away with its shapes, and joins two lines between the same shapes into one that changes", () => {
    const m = model(FAX);
    expect(links(m)).toEqual([["paid>print", 0, "removed"], ["print>send", 1, "removed"], ["paid>send", 2, "added"], ["send>pick", 3, null], ["pick>out", 5, "changed"], ["send>log", 6, "added"]]);
    expect(m.connections[4].change).toMatchObject({ details: ["now does not wait", "label van → van or bike"], was: { index: 4, async: false, label: "van" } });
  });

  it("gives back each version as the flow it is", () => {
    const m = model(FAX);
    const asIs = flowVersion(m, "as-is");
    expect(asIs.shapes.map((s) => [s.name, s.label, s.service])).toEqual([["paid", "Order paid", "shop"], ["print", "Print it", "shop"], ["send", "Fax it", "shop"], ["pick", "Pick it", "depot"], ["out", "Out", "depot"]]);
    expect(links(asIs)).toEqual([["paid>print", 0, null], ["print>send", 1, null], ["send>pick", 3, null], ["pick>out", 4, null]]);
    const toBe = flowVersion(m, "to-be");
    expect(toBe.shapes.map((s) => [s.name, s.label])).toEqual([["paid", "Order paid"], ["send", "Send it"], ["pick", "Pick it"], ["out", "On its way"], ["log", "log"]]);
    expect(links(toBe)).toEqual([["paid>send", 2, null], ["send>pick", 3, null], ["pick>out", 5, null], ["send>log", 6, null]]);
  });

  it("has nothing to say about two lines that say the same", () => {
    const m = model('- step a "A"\n+ step a "A"\nstep b\n- a -> b\n+ a -> b');
    expect([shapes(m), links(m)]).toEqual([[["a", null], ["b", null]], [["a>b", 1, null]]]);
  });

  it("puts every shape where its one position is", () => {
    const m = model("- step a\n+ choice a\n- step b\nlayout {\n  a 0,12\n  b 24,0\n}");
    expect(m.placed).toBe(true);
    expect(m.shapes.map((s) => [s.name, s.at])).toEqual([["a", { x: 0, y: 12 }], ["b", { x: 24, y: 0 }]]);
  });
});

describe("diffFlow", () => {
  it("compares two documents as if they were one", () => {
    const before = model('service s {\n  step a "One"\n  step b\n}\nend c\na -> b\nb -> c');
    const after = model('step a "Two"\nend c\nstep d\na -> c\na -> d "x"');
    const m = diffFlow(before, after);
    expect(shapes(m)).toEqual([["a", "changed"], ["b", "removed"], ["c", null], ["d", "added"]]);
    expect(links(m)).toEqual([["a>b", 0, "removed"], ["b>c", 1, "removed"], ["a>c", 0, "added"], ["a>d", 1, "added"]]);
    // The service a removed shape stands in comes back with it
    expect(m.services.map((s) => s.name)).toEqual(["s"]);
    expect(shapes(diffFlow(after, after)).every(([, change]) => change === null)).toBe(true);
    // One that holds two versions itself counts as what it is to be
    const plan = model('- step a "A"\n+ step a "A2"\n- step b\n+ step c');
    expect(shapes(diffFlow(plan, plan))).toEqual([["a", null], ["c", null]]);
  });

  it("stands on the newer layout, and lays the flow out when that one has none", () => {
    const placed = model("step a\nstep b\nlayout {\n  a 0,0\n  b 120,0\n}");
    expect(diffFlow(placed, model("step a"))).toMatchObject({ placed: false, shapes: [{ at: null }, { at: null }] });
    expect(diffFlow(placed, model("step a\nlayout {\n  a 24,24\n}"))).toMatchObject({ placed: true, shapes: [{ at: { x: 24, y: 24 } }, { at: { x: 120, y: 0 } }] });
  });

  it("keeps the size of an area where its service is drawn", () => {
    const area = { x: 0, y: 0, w: 120, h: 96 };
    const m = model("service old {\n- step a\n}\nservice new {\n+ step b\n}\nservice empty {\n}\nlayout {\n  service old 0,0 120,96\n  service new 0,0 120,96\n  service empty 0,0 120,96\n}");
    const areas = (m: FlowModel) => m.services.map((s) => s.area);
    expect(areas(m)).toEqual([area, area, area]);
    expect(areas(flowVersion(m, "as-is"))).toEqual([area, null, area]);
    expect(areas(flowVersion(m, "to-be"))).toEqual([null, area, area]);
    // Without the newer one's layout there is no place for it
    const before = model("service s {\n  step a\n}\nstep b\nlayout {\n  service s 0,0 120,96\n}");
    expect(areas(diffFlow(before, model("step b")))).toEqual([null]);
    expect(areas(diffFlow(before, model("step b\nlayout {\n}")))).toEqual([area]);
  });

  it("takes what a color means from the newer one, and from the older one where that says nothing", () => {
    const m = diffFlow(model('step a\ncolors {\n  red "Slow"\n  blue "By hand"\n}'), model('step a\ncolors {\n  pink "New"\n  blue "By a person"\n}'));
    expect(m.legend).toEqual([{ color: "pink", text: "New" }, { color: "blue", text: "By a person" }, { color: "red", text: "Slow" }]);
  });

  it("pairs connections between the same shapes by what they say first", () => {
    const m = diffFlow(model('step a\nstep b\na -> b "x"\na -> b "y"'), model('step a\nstep b\na -> b "y"\na -> b "z"'));
    expect(m.connections.map((c) => [c.label, c.change?.kind ?? null, c.change?.was?.label ?? null])).toEqual([["y", null, null], ["z", "changed", "x"]]);
  });
});

describe("what an answer means", () => {
  it("is a change like any other", () => {
    const m = model('choice a\nstep b\nstep c\nstep d\n- a -> b pass "yes"\n+ a -> b fail "yes"\n- a -> c\n+ a -> c pass\na -> d fail "no"');
    expect(m.connections.map((c) => [c.to, c.outcome, c.change?.details ?? null])).toEqual([["b", "fail", ["outcome pass → fail"]], ["c", "pass", ["outcome pass added"]], ["d", "fail", null]]);
    expect(flowVersion(m, "as-is").connections.map((c) => c.outcome)).toEqual(["pass", null, "fail"]);
  });
});

describe("diffFlowMarkdown", () => {
  it("lists the shapes and then the connections", () => {
    expect(diffFlowMarkdown(model(FAX))).toBe(`- \\- step \`print\` removed: Print it
- ~ step \`send\` changed: text Fax it → Send it
- ~ end \`out\` changed: text Out → On its way; no longer in service depot
- \\+ store \`log\` added
- \\- connection \`paid -> print\` removed
- \\- connection \`print -> send\` removed
- \\+ connection \`paid -> send\` added
- ~ connection \`pick ~> out\` changed: now does not wait; label van → van or bike
- \\+ connection \`send ~> log\` added
`);
    expect(diffFlowMarkdown(model('choice a\nstep b\n+ a -> b fail "no"'))).toBe("- \\+ connection `a -> b` added: fail; no\n");
    expect(diffFlowMarkdown(model("step a"))).toBe("No changes to the flow.\n");
    expect(diffFlowMarkdown(model('- step a "Pay\\nby hand"\n+ step a "Pay\\nby card"\n+ step b "Send\\nit"'))).toBe("- ~ step `a` changed: text Pay by hand → Pay by card\n- \\+ step `b` added: Send it\n");
    expect(diffFlowMarkdown(model('- step a "Pay now"\n+ step a "Pay\\nnow"'))).toBe("- ~ step `a` changed: line breaks in the text\n");
  });
});
