import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Node, isCallExpression, isConditionalExpression, isNoSubstitutionTemplateLiteral, isParenthesizedExpression, isStringLiteral, isTemplateExpression } from "typescript/unstable/ast";
import { API } from "typescript/unstable/sync";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { compileFlow, hasErrors, lintFlow } from "../../src/flow/index.ts";
import { SQL_DIALECTS, compile, diff, fromSql, lint, toSql } from "../../src/index.ts";
import { type Words, setLanguage, translator } from "../../src/language.ts";
import { CHANGES, DRAWING } from "../../src/words.ts";
import { MESSAGES, local } from "./messages.ts";

const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const api = new API({ cwd: `${SRC}..` });
const [project] = api.updateSnapshot({ openProjects: [`${SRC}../tsconfig.json`] }).getProjects();
afterAll(() => api.close());
afterEach(() => setLanguage("en"));

/** What an expression can say, with `x` where something of the document or another phrase goes */
function sayings(node: Node): string[] {
  if (isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (isParenthesizedExpression(node)) return sayings(node.expression);
  if (isConditionalExpression(node)) return [...sayings(node.whenTrue), ...sayings(node.whenFalse)];
  if (isTemplateExpression(node))
    return node.templateSpans.reduce(
      (texts, { expression, literal }) => texts.flatMap((text) => sayings(expression).map((said) => text + (said === "`x`" && text.split("`").length % 2 === 0 ? "x" : said) + literal.text)),
      [node.head.text],
    );
  return isCallExpression(node) && node.expression.getText() === "JSON.stringify" ? ['"x"'] : ["`x`"];
}

/** Every text in the files of `src` that `wanted` picks */
function textsOf(wanted: (file: string) => boolean): string[] {
  const out: string[] = [];
  const walk = (node: Node): void => {
    if (isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node) || isTemplateExpression(node)) out.push(...sayings(node));
    if (!isTemplateExpression(node)) node.forEachChild(walk);
    else for (const { expression } of node.templateSpans) if (!isConditionalExpression(expression) && !isParenthesizedExpression(expression)) walk(expression);
  };
  for (const file of readdirSync(SRC, { recursive: true, encoding: "utf8" }))
    if (file.endsWith(".ts") && wanted(file)) walk(project.program.getSourceFile(SRC + file)!);
  return [...new Set(out)];
}

/** English that is left in a translated text, apart from code, names and what the source has too */
const NAMES = new Set(["resin", "enum", "varchar", "audit", "envers"]);
const english = (text: string, source = ""): string[] =>
  (text.replace(/`[^`]*`|"[^"]*"|index\([^)]*\)|pk, uk, enc, enum, index/g, "").match(/\b[a-z]{2,}\b/g) ?? []).filter((word) => !NAMES.has(word) && !source.includes(word));

/** The texts that `local` does not know, or knows only in part */
function untranslated(texts: Iterable<string>, source?: string): string[] {
  const missing: string[] = [];
  for (const text of new Set(texts))
    for (const language of ["ko", "ja"] as const) {
      setLanguage(language);
      const said = local(text);
      if (said === text || english(said, source).length) missing.push(`${language} of "${text}": "${said}"`);
    }
  return missing;
}

describe("the messages of src in the language of the page", () => {
  // These draw or write a document. What they say to a reader has its words in src/words.ts
  const DRAWS = /^(?:flow\/)?(?:svg|scene|geometry|index|format|cli|words|language|ast|model|diagnostics)\.ts$|\.test\.ts$/;
  const SOURCE = new RegExp(["^(?:--|%%|->|EXEC |, @|@| )", "^(?:external table|service|table|colors|layout)\\b.* \\{$", "^(?:uk|index) as `x`$", // Lines of a document or of SQL
    "^(?:add all|drop else|number of|using values|bigint int8|int int2|smallserial serial) ", "^(?:SQL Server|double precision)$", // Words of SQL
    "has a missing source column$", // A comment in the document only: the note about it names the column
    "^there is no service", // Thrown
    "^`x` (?:added|removed)$", "^table `x`: `x``x`$", // A constraint and a loss, which are put together
  ].join("|"));
  const texts = textsOf((file) => !DRAWS.test(file)).filter((text) => !SOURCE.test(text) && !Object.hasOwn(DRAWING, text))
    // A loss is written into the document as it is, and noted under the name of its table
    .map((text) => text.replace(/^(?:Not converted|Partial) /, (start) => `table \`x\`: ${start.toLowerCase()}`).replace(/^Not converted:/, "table `x`: not converted:"));

  it("are all in Korean and in Japanese", () => {
    // Add what is listed here to playground/words/messages.ts, or to CHANGES in src/words.ts when a change says it
    expect(untranslated(texts.filter((text) => /[a-z]{2}/.test(text) && / /.test(text)))).toEqual([]);
  });

  it("have no translation of a message that is gone", () => {
    // The parsers put these two together
    const all = `${texts.join("\n")}\n, found end of file`;
    const gone = Object.keys(MESSAGES).filter((entry) => entry.split(/\{\w+\}/).some((part) => !all.includes(part)));
    expect(gone).toEqual([]);
  });

  it("are found by an entry of their own, whatever their parts are", () => {
    const words: Words = { ...CHANGES, ...MESSAGES };
    setLanguage("ko");
    for (const entry of Object.keys(words)) {
      const values = Object.fromEntries([...entry.matchAll(/\{(\w+)\}/g)].map(([, name], i) => [name, /\d/.test(name) ? (entry.startsWith("{0} {") ? "3" : `a, b ${i}`) : `\`a, found ${i}\``]));
      expect(local(translator({})(entry as never, values)), entry).toBe(translator(words)(entry, values));
    }
  });

  it("are translated with their parts, for every source in the tests of src", () => {
    const missing: string[] = [];
    let [before, was] = [compile("").model!, ""];
    for (const source of textsOf((file) => file.endsWith(".test.ts"))) {
      setLanguage("en");
      const names = was + source;
      const erd = compile(source);
      const flow = compileFlow(source);
      const said = [...erd.diagnostics, ...flow.diagnostics];
      if (!hasErrors(flow.diagnostics)) said.push(...lintFlow(flow.doc));
      const notes = fromSql(source).notes.map((note) => note.message);
      if (erd.model) {
        said.push(...lint(erd.doc));
        notes.push(...SQL_DIALECTS.flatMap((dialect) => toSql(erd.model!, { dialect }).notes));
        notes.push(...diff(before, erd.model).changes.flatMap((change) => change.details));
        [before, was] = [erd.model, source];
      }
      missing.push(...untranslated([...said.flatMap(({ message, hint }) => [message, hint ?? []].flat()), ...notes], names));
    }
    expect(missing).toEqual([]);
  });

  it("keep their parts and their code in every language", () => {
    const parts = (text: string) => (text.match(/\{\w+\}|`[^`]*`/g) ?? []).sort();
    for (const [entry, said] of Object.entries<readonly string[]>({ ...DRAWING, ...CHANGES, ...MESSAGES }))
      for (const text of said) {
        expect(parts(text), entry).toEqual(parts(entry));
        expect(text, entry).not.toMatch(/[\u00B7\u30FB]/);
      }
  });
});
