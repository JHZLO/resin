// What a flowchart document must get right to be drawn, and the lint rules for what it should get
// right to be read. Both are defined in docs/SPEC-FLOW.md (§5 and §6).

import type { Ident, Span } from "../ast.ts";
import { type Diagnostic, error, sortDiagnostics, warning } from "../diagnostics.ts";
import type { FlowDocument } from "./ast.ts";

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
  const shapes = unique(doc.nodes.map((n) => n.name), "shape");
  unique(doc.services.map((s) => s.name), "service");
  unique(doc.layout?.positions.map((p) => p.name) ?? [], "position for");

  const seen = new Map<string, number>();
  for (const c of doc.connections) {
    for (const end of [c.from, c.to])
      if (!shapes.has(end.text)) out.push(error(`no shape is called ${code(end.text)}`, end.span, nearest(end.text, shapes) ?? `add it: \`step ${end.quoted ? code(end.text) : end.text}\``));
    const key = JSON.stringify([c.from.text, c.to.text, c.async, c.label?.text || null]);
    const before = seen.get(key);
    if (before !== undefined) out.push(warning("the same connection is already there", c.span, `it is on line ${before}`));
    else seen.set(key, c.span.line);
  }
  for (const p of doc.layout?.positions ?? [])
    if (!shapes.has(p.name.text)) out.push(warning(`no shape is called ${code(p.name.text)}`, p.name.span, "remove the line, or name a shape of this document"));
  return out;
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

export type FlowLintRule = "choice-exits" | "choice-label" | "no-way-in" | "no-way-out";

/** Every rule, in the order the docs list them */
export const FLOW_LINT_RULES: readonly FlowLintRule[] = ["choice-exits", "choice-label", "no-way-in", "no-way-out"];

const finding = (rule: FlowLintRule, message: string, span: Span, hint: string): Diagnostic => ({ severity: "warning", message, span, hint, rule });

/** Run only on a document without errors */
export function lintFlow(doc: FlowDocument): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const n of doc.nodes) {
    const name = n.name.text;
    // A shape that only leads to itself still has no way in or out
    const exits = doc.connections.filter((c) => c.from.text === name);
    const leaves = exits.some((c) => c.to.text !== name);
    const entered = doc.connections.some((c) => c.to.text === name && c.from.text !== name);
    if (n.kind === "choice") {
      if (exits.length < 2) out.push(finding("choice-exits", `choice ${code(name)} has ${exits.length === 1 ? "only one way out" : "no way out"}`, n.name.span, "connect it to a shape for every answer"));
      const answer = exits.some((c) => c.label?.text === "yes") ? "no" : "yes";
      if (exits.length > 1) for (const c of exits) if (!c.label?.text) out.push(finding("choice-label", `a way out of ${code(name)} does not say which answer it is`, c.span, `add the answer: \`${c.from.text} -> ${c.to.text} "${answer}"\``));
    }
    if (n.kind !== "start" && !entered) out.push(finding("no-way-in", `nothing leads to ${code(name)}`, n.name.span, "connect a shape to it, or make it a `start`"));
    if ((n.kind === "step" || n.kind === "start") && !leaves) out.push(finding("no-way-out", `${code(name)} leads nowhere`, n.name.span, "connect it to the next shape, or make it an `end`"));
  }
  return sortDiagnostics(out);
}
