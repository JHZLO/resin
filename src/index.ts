// Public entry point. Takes one source text through parse → check → (when there are no errors)
// model. The package's public API is exported from here only, so callers never depend on internal
// file paths.

import { Resolution } from "./resolution.ts";
import type { Document } from "./ast.ts";
import { check } from "./checker.ts";
import { type Diagnostic, hasErrors, sortDiagnostics } from "./diagnostics.ts";
import { type Model, lower } from "./model.ts";
import { parse } from "./parser.ts";

export type * from "./ast.ts";
export type * from "./model.ts";
export type { Diagnostic, Severity } from "./diagnostics.ts";
export { typeText } from "./ast.ts";
export { formatDiagnostic, hasErrors } from "./diagnostics.ts";
export { parse } from "./parser.ts";
export { check } from "./checker.ts";
export { LANGUAGES, setLanguage } from "./language.ts";
export type { Language } from "./language.ts";
export { lower, neighbors } from "./model.ts";
export { CARD_PARTS, moveCard, serviceCardId, toSvg } from "./svg.ts";
export type { CardPart, ElkLike, MovedCard, SvgArea, SvgBox, SvgLink, SvgLook, SvgOptions, SvgResult, SvgScene } from "./svg.ts";
export { fromSchema, fromSql, looksLikeSql } from "./sql.ts";
export { LINT_RULES, lint } from "./lint.ts";
export { diff, diffMarkdown } from "./diff.ts";
export { format } from "./format.ts";
export { SQL_DIALECTS, toSql } from "./ddl.ts";
export type { SqlDdl, SqlDialect, ToSqlOptions } from "./ddl.ts";
export type { FormatResult } from "./format.ts";
export type { Change, ChangeEntry, ChangeKind, ModelDiff } from "./diff.ts";
export type { LintRule } from "./lint.ts";
export type { SchemaColumn, SchemaForeignKey, SchemaIndex, SchemaInput, SchemaTable, SqlImport, SqlImportOptions, SqlNote } from "./sql.ts";

export interface CompileResult {
  doc: Document;
  /** null when there is at least one error */
  model: Model | null;
  /** In source order */
  diagnostics: Diagnostic[];
}

export function compile(source: string): CompileResult {
  const parsed = parse(source);
  const resolution = new Resolution(parsed.doc);
  // With syntax errors the tree is incomplete; checking it would add bogus errors ("no such table")
  const diagnostics = hasErrors(parsed.diagnostics) ? parsed.diagnostics : [...parsed.diagnostics, ...check(parsed.doc, resolution)];
  const model = hasErrors(diagnostics) ? null : lower(parsed.doc, resolution);
  return { doc: parsed.doc, model, diagnostics: sortDiagnostics(diagnostics) };
}
