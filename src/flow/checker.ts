// What a flowchart document must get right to be drawn, and the lint rules for what it should get
// right to be read. Both are defined in docs/SPEC-FLOW.md (§5 and §6).

import { type Ident, type Span, quoteName } from "../ast.ts";
import { type Diagnostic, error, sortDiagnostics, warning } from "../diagnostics.ts";
import { FLOW_VERSIONS, type FlowConnection, type FlowDocument, type FlowVersion } from "./ast.ts";
import { suggestedAnswer } from "./geometry.ts";
import { hasMarks, isIn, versionOf, versionsOf } from "./versions.ts";

const code = (s: string): string => `\`${s}\``;

export function checkFlow(doc: FlowDocument): Diagnostic[] {
  const out: Diagnostic[] = [];
  const unique = (names: readonly Ident[], what: string): Set<string> => {
    const first = new Map<string, Ident>();
    for (const name of names) {
      const before = first.get(name.text);
      if (before) out.push(error(`duplicate ${what} ${code(name.text)}`, name.span, `the first one is on line ${before.span.line}`));
      else first.set(name.text, name);
    }
    return new Set(first.keys());
  };
  for (const [i, n] of doc.nodes.entries()) {
    // Two shapes may share a name when no version has both
    const before = doc.nodes.slice(0, i).find((o) => o.name.text === n.name.text && FLOW_VERSIONS.some((v) => isIn(o.mark, v) && isIn(n.mark, v)));
    if (!before) continue;
    const line = before.name.span.line;
    const replace = n.mark?.version === "to-be" && !before.mark ? "that one `-`" : before.mark?.version === "as-is" && !n.mark ? "this one `+`" : null;
    out.push(error(`duplicate shape ${code(n.name.text)}`, n.name.span, replace ? `to replace the one on line ${line}, mark ${replace}` : `the first one is on line ${line}`));
  }
  const shapes = new Set(doc.nodes.map((n) => n.name.text));
  const services = unique(doc.services.map((s) => s.name), "service");
  unique(doc.colors?.entries.map((e) => e.name) ?? [], "color for");
  unique(doc.colors?.meanings.map((m) => ({ text: m.color, span: m.at })) ?? [], "meaning for");
  unique(doc.layout?.positions.map((p) => p.name) ?? [], "position for");
  unique(doc.layout?.areas.map((a) => a.name) ?? [], "size for");

  const seen = new Map<string, number>();
  const versions = versionsOf(doc);
  for (const c of doc.connections) {
    for (const end of [c.from, c.to])
      if (!shapes.has(end.text)) out.push(error(`no shape is called ${code(end.text)}`, end.span, nearest(end.text, shapes) ?? `add it: \`step ${end.quoted ? code(end.text) : end.text}\``));
    const own = versions(c);
    if (!own.length && shapes.has(c.from.text) && shapes.has(c.to.text)) out.push(error(`${code(`${c.from.text} ${c.async ? "~>" : "->"} ${c.to.text}`)} is in neither version`, c.span, neverMeet(doc, c)));
    const keys = own.map((v) => JSON.stringify([v, c.from.text, c.to.text, c.async, c.label?.text || null]));
    const before = keys.map((key) => seen.get(key)).find((line) => line !== undefined);
    if (before !== undefined) out.push(warning("the same connection is already there", c.span, `it is on line ${before}`));
    for (const key of keys) if (!seen.has(key)) seen.set(key, c.span.line);
  }
  for (const { name } of [...(doc.colors?.entries ?? []), ...(doc.layout?.positions ?? [])])
    if (!shapes.has(name.text)) out.push(warning(`no shape is called ${code(name.text)}`, name.span, "remove the line, or name a shape of this document"));
  for (const { name, w, h, at } of doc.layout?.areas ?? []) {
    if (w <= 0 || h <= 0) out.push(error(`the area of ${code(name.text)} has no size`, at, "its width and its height are above 0"));
    if (!services.has(name.text)) out.push(warning(`no service is called ${code(name.text)}`, name.span, "remove the line, or name a service of this document"));
  }
  return out;
}

/** Why a connection is in neither version: two parts of it are in one each */
function neverMeet(doc: FlowDocument, c: FlowConnection): string {
  const said = (version: FlowVersion) => (version === "as-is" ? "as is" : "to be");
  const parts = [c.from, c.to].flatMap((end) => {
    const own = doc.nodes.filter((n) => n.name.text === end.text);
    const version = FLOW_VERSIONS.find((v) => own.every((n) => n.mark?.version === v));
    return version ? [[code(end.text), version] as const] : [];
  });
  if (c.mark) parts.push(["the connection", c.mark.version]);
  const [first] = parts;
  const other = parts.find((p) => p[1] !== first[1])!;
  return `${first[0]} is only ${said(first[1])}, and ${other[0]} only ${said(other[1])}`;
}

/** A name one slip away from `name`: another case, or one letter added, dropped or changed */
function nearest(name: string, names: ReadonlySet<string>): string | undefined {
  const close = (a: string, b: string): boolean => {
    if (a.toLowerCase() === b.toLowerCase()) return true;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (long.length - short.length > 1 || short.length < 3) return false;
    let i = 0;
    while (i < short.length && short[i] === long[i]) i++;
    return short.length === long.length ? short.slice(i + 1) === long.slice(i + 1) : short.slice(i) === long.slice(i + 1);
  };
  for (const other of names) if (close(name, other)) return `did you mean ${code(other)}?`;
  return undefined;
}

export type FlowLintRule = "choice-exits" | "choice-label" | "no-way-in" | "no-way-out" | "unused-color";

/** Every rule, in the order the docs list them */
export const FLOW_LINT_RULES: readonly FlowLintRule[] = ["choice-exits", "choice-label", "no-way-in", "no-way-out", "unused-color"];

const finding = (rule: FlowLintRule, message: string, span: Span, hint: string): Diagnostic => ({ severity: "warning", message, span, hint, rule });

/** Run only on a document without errors. Two versions are looked at one by one: what is found in both is
 *  told once, anything else says which one it is about */
export function lintFlow(doc: FlowDocument): Diagnostic[] {
  const unused = unusedColors(doc);
  if (!hasMarks(doc)) return sortDiagnostics([...lintOne(doc), ...unused]);
  const [asIs, toBe] = FLOW_VERSIONS.map((v) => lintOne(versionOf(doc, v)));
  const key = (d: Diagnostic) => `${d.span.line}:${d.span.col} ${d.message}`;
  const [inAsIs, inToBe] = [asIs, toBe].map((list) => new Set(list.map(key)));
  const only = (list: Diagnostic[], other: ReadonlySet<string>, say: (message: string) => string) => list.filter((d) => !other.has(key(d))).map((d) => ({ ...d, message: say(d.message) }));
  return sortDiagnostics([...asIs.filter((d) => inToBe.has(key(d))), ...only(asIs, inToBe, (m) => `as is, ${m}`), ...only(toBe, inAsIs, (m) => `to be, ${m}`), ...unused]);
}

/** The two versions share their colors, so this looks at the whole document */
function unusedColors(doc: FlowDocument): Diagnostic[] {
  const shapes = new Set(doc.nodes.map((n) => n.name.text));
  const used = new Set(doc.colors?.entries.filter((e) => shapes.has(e.name.text)).map((e) => e.color));
  return (doc.colors?.meanings ?? []).filter((m) => m.label.text && !used.has(m.color))
    .map((m) => finding("unused-color", `no shape has the color ${code(m.color)}`, m.at, "give it to a shape, or remove the line"));
}

function lintOne(doc: FlowDocument): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const n of doc.nodes) {
    const name = n.name.text;
    // A shape that only leads to itself still has no way in or out
    const exits = doc.connections.filter((c) => c.from.text === name);
    const leaves = exits.some((c) => c.to.text !== name);
    const entered = doc.connections.some((c) => c.to.text === name && c.from.text !== name);
    if (n.kind === "choice") {
      if (exits.length < 2) out.push(finding("choice-exits", `choice ${code(name)} has ${exits.length === 1 ? "only one way out" : "no way out"}`, n.name.span, "connect it to a shape for every answer"));
      if (exits.length > 1 && exits.some((c) => !c.label?.text)) {
        const first = exits.find((c) => c.label?.text)?.label?.text ?? null;
        const answer = suggestedAnswer(doc, first) ?? "yes";
        for (const c of exits) {
          if (c.label?.text) continue;
          const line = `${quoteName(c.from.text)} ${c.async ? "~>" : "->"} ${quoteName(c.to.text)} ${c.outcome ? `${c.outcome.value} ` : ""}"${answer}"`;
          // Names in backticks are shown as they have to be typed
          out.push(finding("choice-label", `a way out of ${code(name)} does not say which answer it is`, c.span, `add the answer: ${line.includes("`") ? line : code(line)}`));
        }
      }
    }
    if (n.kind !== "start" && !entered) out.push(finding("no-way-in", `nothing leads to ${code(name)}`, n.name.span, "connect a shape to it, or make it a `start`"));
    if ((n.kind === "step" || n.kind === "start") && !leaves) out.push(finding("no-way-out", `${code(name)} leads nowhere`, n.name.span, "connect it to the next shape, or make it an `end`"));
  }
  return out;
}
