// Public entry point for flowcharts, `@jhzlo/resin/flow`. Like the schema language's (../index.ts):
// one source text through parse, check and, when there are no errors, the model.

import { type Diagnostic, hasErrors, sortDiagnostics } from "../diagnostics.ts";
import type { FlowDocument } from "./ast.ts";
import { checkFlow } from "./checker.ts";
import { type FlowModel, lowerFlow } from "./model.ts";
import { parseFlow } from "./parser.ts";

export type * from "./ast.ts";
export type * from "./model.ts";
export type { Change, ChangeKind } from "../diff.ts";
export type { Diagnostic, Severity } from "../diagnostics.ts";
export type { ElkLike, SvgLook } from "../svg.ts";
export type { Direction } from "./geometry.ts";
export type { FlowScene, FlowView, Hue, SceneArea, SceneLine, SceneMeaning, SceneShape } from "./scene.ts";
export type { FlowSvgOptions, FlowSvgResult } from "./svg.ts";
export type { FlowLintRule } from "./checker.ts";
export { LANGUAGES, setLanguage } from "../language.ts";
export type { Language } from "../language.ts";
export { formatDiagnostic, hasErrors } from "../diagnostics.ts";
export { FLOW_VERSIONS, NODE_KINDS, OUTCOMES, SHAPE_COLORS } from "./ast.ts";
export { FLOW_LINT_RULES, checkFlow, lintFlow } from "./checker.ts";
export { diffFlow, diffFlowMarkdown, flowVersion } from "./diff.ts";
export { foldFlow } from "./fold.ts";
export { lowerFlow } from "./model.ts";
export { parseFlow } from "./parser.ts";
export { FLOW_VIEWS } from "./scene.ts";
export { toFlowSvg } from "./svg.ts";

export interface CompileFlowResult {
  doc: FlowDocument;
  /** null when there is at least one error */
  model: FlowModel | null;
  /** In source order */
  diagnostics: Diagnostic[];
}

export function compileFlow(source: string): CompileFlowResult {
  const { doc, diagnostics: syntax } = parseFlow(source);
  // With syntax errors the tree is incomplete; checking it would add bogus errors ("no shape is called")
  const diagnostics = hasErrors(syntax) ? syntax : [...syntax, ...checkFlow(doc)];
  return { doc, model: hasErrors(diagnostics) ? null : lowerFlow(doc), diagnostics: sortDiagnostics(diagnostics) };
}
