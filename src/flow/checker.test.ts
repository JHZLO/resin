import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Diagnostic } from "../diagnostics.ts";
import { setLanguage } from "../language.ts";
import { suggestedAnswer } from "./geometry.ts";
import { FLOW_LINT_RULES, checkFlow, compileFlow, formatDiagnostic, lintFlow } from "./index.ts";
import { parseFlow } from "./parser.ts";

const brief = (d: Diagnostic) => [`${d.severity} ${d.span.line}:${d.span.col}+${d.span.len}`, d.message, d.hint ?? null];
/** Check a document whose syntax is right */
const run = (source: string) => {
  const { doc, diagnostics } = parseFlow(source);
  expect(diagnostics).toEqual([]);
  return checkFlow(doc).map(brief);
};
/** Lint a document that has to compile without errors: [rule, line:col+len, message] */
const findings = (source: string) => {
  const r = compileFlow(source);
  expect(r.model, JSON.stringify(r.diagnostics)).not.toBeNull();
  return lintFlow(r.doc).map((d) => [d.rule, `${d.span.line}:${d.span.col}+${d.span.len}`, d.message]);
};
const EXAMPLE = readFileSync(join(import.meta.dirname, "../../examples/checkout.flow"), "utf8");

describe("checkFlow", () => {
  it("accepts a connection above its shapes, across services, and from a shape to itself", () => {
    expect(run("a -> b\nservice s {\n  step a\n}\nservice t {\n  step b\n}\nb -> b\nlayout {\n  a 0,0\n}")).toEqual([]);
  });

  it("rejects two shapes with one name, also in two services", () => {
    expect(run("service s {\n  step a\n}\nservice t {\n  choice a\n}")).toEqual([["error 5:10+1", "duplicate shape `a`", "the first one is on line 2"]]);
  });

  it("rejects two services with one name, and lets a service share its name with a shape", () => {
    expect(run("service s {\n}\nservice s {\n}")).toEqual([["error 3:9+1", "duplicate service `s`", "the first one is on line 1"]]);
    expect(run("service orders {\n  store orders\n}")).toEqual([]);
  });

  it("rejects a connection to a name that is not a shape, at that name", () => {
    expect(run("step cart\nservice s {\n}\ncart -> s\nnobody -> `my shape`")).toEqual([
      ["error 4:9+1", "no shape is called `s`", "add it: `step s`"],
      ["error 5:1+6", "no shape is called `nobody`", "add it: `step nobody`"],
      ["error 5:11+10", "no shape is called `my shape`", "add it: `step `my shape``"],
    ]);
  });

  it("suggests the shape whose name is one slip away", () => {
    const hint = (name: string) => run(`step cart\nstep pay\n${name} -> pay`)[0][2];
    for (const slip of ["Cart", "crt", "carts", "cort"]) expect(hint(slip), slip).toBe("did you mean `cart`?");
    for (const other of ["cartel", "ship", "ca"]) expect(hint(other), other).toBe(`add it: \`step ${other}\``);
  });

  it("rejects a second position for one shape", () => {
    expect(run("step a\nlayout {\n  a 1,2\n  a 3,4\n}")).toEqual([["error 4:3+1", "duplicate position for `a`", "the first one is on line 3"]]);
  });

  it("rejects a second color for one shape, and warns of a color for none", () => {
    expect(run("step a\ncolors {\n  a red\n  a blue\n  b red\n}")).toEqual([
      ["error 4:3+1", "duplicate color for `a`", "the first one is on line 3"],
      ["warning 5:3+1", "no shape is called `b`", "remove the line, or name a shape of this document"],
    ]);
  });

  it("rejects a second meaning for one color, and lets a shape share its name with the color", () => {
    expect(run('step red\ncolors {\n  red "Late"\n  red blue\n  red "Lost"\n}')).toEqual([["error 5:3+3", "duplicate meaning for `red`", "the first one is on line 3"]]);
  });

  it("rejects a second size for one area, and one without a width or a height", () => {
    const layout = (...lines: string[]) => run(`service s {\n}\nlayout {\n  ${lines.join("\n  ")}\n}`);
    expect(layout("service s 0,0 10,10", "service s 0,0 20,20")).toEqual([["error 5:11+1", "duplicate size for `s`", "the first one is on line 4"]]);
    for (const size of ["0,10", "10,0", "-10,10"]) expect(layout(`service s 0,0 ${size}`), size).toEqual([[`error 4:13+${4 + size.length}`, "the area of `s` has no size", "its width and its height are above 0"]]);
    // A shape and a service may share a name, and so may their entries
    expect(run("service s {\n  step s\n}\nlayout {\n  s 0,0\n  service s 0,0 10,10\n}")).toEqual([]);
  });

  it("warns about the same connection twice, and not when the arrow, the string or the way differs", () => {
    expect(run('step a\nstep b\na -> b "x"\na -> b\na ~> b "x"\nb -> a "x"\n  a  ->  b  "x"')).toEqual([
      ["warning 7:3+13", "the same connection is already there", "it is on line 3"],
    ]);
    // An empty string says as little as no string
    expect(run('step a\nstep b\na -> b\na -> b ""')).toEqual([["warning 4:1+9", "the same connection is already there", "it is on line 3"]]);
  });

  it("warns about a position for a name that is not a shape", () => {
    expect(run("step a\nlayout {\n  a 1,2\n  gone 3,4\n}")).toEqual([
      ["warning 4:3+4", "no shape is called `gone`", "remove the line, or name a shape of this document"],
    ]);
  });

  it("warns about a size for a name that is not a service", () => {
    expect(run("step a\nlayout {\n  service a 1,2 3,4\n}")).toEqual([
      ["warning 3:11+1", "no service is called `a`", "remove the line, or name a service of this document"],
    ]);
  });
});

describe("checkFlow, with two versions", () => {
  it("lets a shape have one line as is and one to be, in two services as well", () => {
    expect(run("service s {\n- step a\n}\nservice t {\n+ choice a\n}\nstep b\na -> b\n- b -> a\n+ b -> a")).toEqual([]);
  });

  it("rejects two shapes with one name in one version, and says how to replace one", () => {
    expect(run('step a\n+ step a "New"')).toEqual([["error 2:8+1", "duplicate shape `a`", "to replace the one on line 1, mark that one `-`"]]);
    expect(run('- step a\nstep a "New"')).toEqual([["error 2:6+1", "duplicate shape `a`", "to replace the one on line 1, mark this one `+`"]]);
    expect(run("+ step a\n+ step a")).toEqual([["error 2:8+1", "duplicate shape `a`", "the first one is on line 1"]]);
  });

  it("rejects a connection that is in neither version", () => {
    expect(run("- step a\n+ step b\nstep c\na -> b\n+ a -> c\n- c -> b\na -> c\nc -> b")).toEqual([
      ["error 4:1+6", "`a -> b` is in neither version", "`a` is only as is, and `b` only to be"],
      ["error 5:1+8", "`a -> c` is in neither version", "`a` is only as is, and the connection only to be"],
      ["error 6:1+8", "`c -> b` is in neither version", "`b` is only to be, and the connection only as is"],
    ]);
  });

  it("warns of the same connection twice only in one version", () => {
    expect(run('step a\nstep b\n- a -> b "x"\n+ a -> b "x"')).toEqual([]);
    expect(run("step a\nstep b\na -> b\n+ a -> b")).toEqual([["warning 4:1+8", "the same connection is already there", "it is on line 3"]]);
  });
});

describe("compileFlow", () => {
  it("gives a model with warnings, and none with errors", () => {
    expect(compileFlow("step a\na -> a\na -> a").model).not.toBeNull();
    expect(compileFlow("step a\na -> b").model).toBeNull();
    expect(compileFlow("step a b").model).toBeNull();
  });

  it("does not check a document whose syntax is wrong, so one slip is one error", () => {
    expect(compileFlow("stp a\nstep b\nb -> a").diagnostics.map((d) => d.message)).toEqual(["unknown kind of shape `stp`"]);
  });

  it("reports in source order", () => {
    expect(compileFlow("a -> b\nstep c\nstep c").diagnostics.map((d) => `${d.span.line}:${d.span.col}`)).toEqual(["1:1", "1:6", "3:6"]);
  });

  it("resolves what shapes and arrows say, their service and their place", () => {
    const { model } = compileFlow('service s "Does it" {\n  step a "Do it"\n  step b ""\n}\na ~> b fail ""\ncolors {\n  b teal\n}\nlayout {\n  service s -60,-90 360,240\n  b -12,24\n}');
    expect(model).toEqual({
      shapes: [
        { name: "a", kind: "step", label: "Do it", service: "s", at: null, color: null },
        { name: "b", kind: "step", label: "b", service: "s", at: { x: -12, y: 24 }, color: "teal" },
      ],
      connections: [{ from: "a", to: "b", async: true, outcome: "fail", label: null, index: 0 }],
      services: [{ name: "s", description: "Does it", area: { x: -60, y: -90, w: 360, h: 240 } }],
      legend: [],
      placed: true,
    });
    expect(compileFlow("step a").model!.placed).toBe(false);
    expect(compileFlow("step a\nlayout {\n}").model!.placed).toBe(true);
  });

  it("lists what the colors mean in the order of the document, on one line each, without the empty ones", () => {
    const { model } = compileFlow('step a\ncolors {\n  teal "By\\n  hand"\n  a teal\n  pink ""\n  blue "By a job"\n}');
    expect(model!.legend).toEqual([{ color: "teal", text: "By hand" }, { color: "blue", text: "By a job" }]);
  });
});

describe("lintFlow", () => {
  it("has nothing to say about a whole flow, and the example is one", () => {
    expect(findings("start a\nchoice b\nstep c\nend d\na -> b\nb -> c \"yes\"\nb -> d \"no\"\nc -> d")).toEqual([]);
    expect(findings(EXAMPLE)).toEqual([]);
  });

  it("choice-exits: a choice with fewer than two ways out", () => {
    expect(findings('start a\nchoice b\nchoice c\nend d\na -> b\na -> c\nb -> d "yes"')).toEqual([
      ["choice-exits", "2:8+1", "choice `b` has only one way out"],
      ["choice-exits", "3:8+1", "choice `c` has no way out"],
    ]);
  });

  it("choice-label: a way out that does not say which answer it is, at the connection", () => {
    const source = 'start a\nchoice b\nend c\nend d\na -> b\nb -> c "yes"\nb -> d\nb ~> d ""';
    expect(findings(source)).toEqual([
      ["choice-label", "7:1+6", "a way out of `b` does not say which answer it is"],
      ["choice-label", "8:1+9", "a way out of `b` does not say which answer it is"],
    ]);
    expect(lintFlow(parseFlow(source).doc)[0].hint).toBe('add the answer: `b -> d "no"`');
    expect(lintFlow(parseFlow(source.replace("yes", "네")).doc)[0].hint).toBe('add the answer: `b -> d "아니요"`');
    expect(lintFlow(parseFlow(source.replace("b ~> d", "b ~> d fail")).doc)[1].hint).toBe('add the answer: `b ~> d fail "no"`');
    expect(lintFlow(parseFlow('choice 승인\nend c\n`승인` -> c "예"\n`승인` -> c'.replace("choice 승인", "choice `승인`")).doc).find((d) => d.rule === "choice-label")!.hint).toBe('add the answer: `승인` -> c "아니요"');
  });

  it("choice-label: suggests the opposite answer, or a yes in the language of the document", () => {
    const suggested = (source: string, first: string | null = null) => suggestedAnswer(parseFlow(source).doc, first);
    for (const [first, opposite] of [["Yes, today", "no"], ["no", "yes"], ["네", "아니요"], ["아니오", "예"], ["はい、今日中", "いいえ"], ["いいえ（当日）", "はい"]]) expect(suggested('step a "승인"', first), first).toBe(opposite);
    expect(suggested("step a", "maybe")).toBeNull();
    const documents = [["choice paid", "yes"], ['choice choice1 "승인?"', "예"], ['choice choice1 "支払い済み?"', "はい"], ['choice choice1 "キャンセル"', "はい"], ['step step1\nchoice choice1 "API"\nstep1 -> choice1 "보냄"', "예"]];
    // Neither says which language it is
    const open = ["choice choice1", 'choice choice1 ""', 'choice choice1 "在庫"', 'choice choice1 "注文 API"', 'choice choice1 "?"'];
    try {
      for (const [language, yes] of [["en", "yes"], ["ko", "예"], ["ja", "はい"]] as const) {
        setLanguage(language);
        for (const [source, answer] of documents) expect(suggested(source), source).toBe(answer);
        for (const source of open) expect(suggested(source), source).toBe(yes);
      }
    } finally {
      setLanguage("en");
    }
  });

  it("no-way-in: a shape nothing leads to, other than a start", () => {
    expect(findings("start a\nstep b\nstore c\nend d\nb -> d")).toEqual([
      ["no-way-out", "1:7+1", "`a` leads nowhere"],
      ["no-way-in", "2:6+1", "nothing leads to `b`"],
      ["no-way-in", "3:7+1", "nothing leads to `c`"],
    ]);
  });

  it("no-way-out: a step or a start that leads nowhere; a store and an end may", () => {
    expect(findings("start a\nstep b\nstore c\nend d\na -> b\na -> c\na -> d")).toEqual([["no-way-out", "2:6+1", "`b` leads nowhere"]]);
  });

  it("does not take a connection to itself for a way in or out", () => {
    expect(findings("step a\na -> a")).toEqual([
      ["no-way-in", "1:6+1", "nothing leads to `a`"],
      ["no-way-out", "1:6+1", "`a` leads nowhere"],
    ]);
  });

  it("unused-color: a meaning for a color that no shape of the document has", () => {
    const colors = 'colors {\n  red "Late"\n  blue "By hand"\n  pink ""\n  b blue\n  gone red\n}';
    expect(findings(`start a\nend b\na -> b\n${colors}`)).toEqual([["unused-color", "5:3+3", "no shape has the color `red`"]]);
    // The versions share their colors, so one that only one of them has is not missing in the other
    expect(findings(`start a\n- end b\n+ end c\na -> b\na -> c\n${colors}`)).toEqual([["unused-color", "7:3+3", "no shape has the color `red`"]]);
  });

  it("gives every finding a hint and its rule, which the readable form shows", () => {
    const source = "choice a\nstep b";
    const found = lintFlow(parseFlow(source).doc);
    expect(found.every((d) => d.severity === "warning" && d.hint && FLOW_LINT_RULES.some((r) => r === d.rule))).toBe(true);
    expect(formatDiagnostic(found[0], source, "a.flow").split("\n")[0]).toBe("a.flow:1:8: warning: choice `a` has no way out [choice-exits]");
  });

  it("looks at each version as a flow of its own, and says which one a finding is about", () => {
    const source = 'start a\n- step fax\n+ step mail\nend b\na -> fax\n+ a -> mail\nfax -> b';
    expect(findings(source)).toEqual([
      ["no-way-out", "3:8+4", "to be, `mail` leads nowhere"],
      ["no-way-in", "4:5+1", "to be, nothing leads to `b`"],
    ]);
    // In both versions, or without marks, once and as ever
    expect(findings("start a\n- step b\nstep c\na -> b\nb -> a")).toContainEqual(["no-way-in", "3:6+1", "nothing leads to `c`"]);
  });
});
