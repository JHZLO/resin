// The Korean and Japanese docs: docs/guide/<language>/<page>.md, each under a line with a mark of the
// English page it was translated from. A page that no longer follows the English one fails the tests.
//
//   node scripts/translations.ts                    what does not follow the English pages
//   node scripts/translations.ts ko/playground.md   the same for some pages, and mark the ones that do follow
//
// A translation has the headings, lists, tables, links and code of the English page, in the same order: a
// link to a heading is the same in every language. Code is not translated, but for the caption of an example.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { type Token, type Tokens, Marked } from "marked";

const GUIDE = new URL("../docs/guide/", import.meta.url);
export const TRANSLATIONS = ["ko", "ja"] as const;
const SOURCE = /^<!-- of ([0-9a-f]{12}) -->\n+/;

const read = (path: string): string => readFileSync(new URL(path, GUIDE), "utf8");
const markOf = (english: string): string => createHash("sha256").update(english).digest("hex").slice(0, 12);

/** The text of a translated page, without the mark */
export const translation = (path: string): string => read(path).replace(SOURCE, "");

/** What has to be the same in every language, in the order of the page */
function skeleton(source: string): string[] {
  const parts: string[] = [];
  const walk = (tokens: readonly Token[]): void => {
    for (const token of tokens) {
      if (token.type === "heading") parts.push(`${"#".repeat(token.depth)} heading`);
      if (token.type === "list") parts.push(`list of ${token.items.length}`);
      if (token.type === "table") {
        const { header, rows } = token as Tokens.Table;
        parts.push(`table of ${header.length} by ${rows.length}`);
        for (const cell of [header, ...rows].flat()) walk(cell.tokens);
      }
      if (token.type === "code") parts.push(`\`\`\`${(token.lang ?? "").replace(/"[^"]*"/, '"caption"')}\n${token.text}`);
      if (token.type === "link") parts.push(`link to ${token.href}`);
      if ("items" in token && token.items) walk(token.items);
      if ("tokens" in token && token.tokens) walk(token.tokens);
    }
  };
  walk(new Marked({ gfm: true }).lexer(source));
  return parts;
}

/** Links may change places within a sentence: they are compared as a set between two headings */
function sections(parts: readonly string[]): string[][] {
  const all: string[][] = [[]];
  for (const part of parts) part.includes("# heading") ? all.push([part]) : all.at(-1)!.push(part);
  return all.map((section) => [...section.filter((part) => !part.startsWith("link to ")), ...section.filter((part) => part.startsWith("link to ")).sort()]);
}

/** What is wrong with a translated page, but for its mark */
export function problems(path: string): string[] {
  const [english, text] = [read(path.replace(/^\w+\//, "")), translation(path)];
  const found: string[] = [];
  if (/[\u00B7\u30FB]/.test(text)) found.push("has a middle dot");
  const [want, have] = [sections(skeleton(english)), sections(skeleton(text))];
  if (want.length !== have.length) found.push(`has ${have.length - 1} headings, not ${want.length - 1}`);
  else want.forEach((section, i) => {
    const at = section.findIndex((part, n) => part !== have[i][n]);
    const n = at < 0 && have[i].length > section.length ? section.length : at;
    if (n >= 0) found.push(`section ${i}: has ${JSON.stringify(have[i][n] ?? null)}, not ${JSON.stringify(section[n] ?? null)}`);
  });
  return found;
}

/** Whether a page was translated from the English one as it is now */
export const isCurrent = (path: string): boolean => SOURCE.exec(read(path))?.[1] === markOf(read(path.replace(/^\w+\//, "")));

export const pages = (): string[] => readdirSync(GUIDE).filter((name) => name.endsWith(".md"));

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const asked = process.argv.slice(2);
  let failed = false;
  for (const path of asked.length ? asked : TRANSLATIONS.flatMap((language) => pages().map((page) => `${language}/${page}`))) {
    let found: string[];
    try {
      found = problems(path);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      found = ["is missing"];
    }
    if (!found.length && asked.length) writeFileSync(new URL(path, GUIDE), `<!-- of ${markOf(read(path.replace(/^\w+\//, "")))} -->\n${translation(path)}`);
    else if (!found.length && !isCurrent(path)) found.push("is from an older English page");
    failed ||= found.length > 0;
    for (const problem of found) console.log(`${path} ${problem}`);
  }
  process.exitCode = failed ? 1 : 0;
}
