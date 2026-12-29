import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Words } from "../../src/language.ts";
import { VIEWER } from "../../viewer/words.ts";
import * as SITE from "../../website/words.ts";
import { LANGUAGE_MENU, header } from "../header.ts";
import { COMMON } from "./common.ts";
import { ERD } from "./erd.ts";
import { FLOWCHART } from "./flow.ts";

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const plain = (text: string) => oneLine(text.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));

/** What a page says to a reader and `words` does not have. Names, keys and code are the same in every language */
function unsaid(page: string, words: Words): string[] {
  let html = oneLine(page.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, "").replace(/^[\s\S]*?<title>/, "<title>"));
  const labels = [...html.matchAll(/ (?:aria-label|title|placeholder)="([^"]+)"/g)].map((m) => plain(m[1]));
  // A sentence with markup in it is one entry, written as the page has it
  for (const text of Object.keys(words)) if (text.includes("<")) html = html.replaceAll(`>${text}<`, "><").replaceAll(`> ${text} <`, "><");
  html = html.replace(/<(kbd|code)\b[^>]*>.*?<\/\1>/g, "");
  const texts = [...html.matchAll(/>([^<]+)</g)].map((m) => plain(m[1]));
  const same = /^(?:[^\p{L}]*|resin|ERD|SQL|[a-z]+\.(?:erd|flow)|(?:Cmd|Ctrl|Shift)?(?: ?(?:V|Enter))?|Esc|MySQL|PostgreSQL|SQLite|SQL Server|Oracle|English|한국어|日本語|%MARK%resin)$/u;
  return [...new Set([...labels, ...texts])].filter((text) => !same.test(text) && !Object.hasOwn(words, text));
}

describe("the words of the playground, the viewer and the site", () => {
  it.each([
    ["index.html", "erd", { ...COMMON, ...ERD }],
    ["flow/index.html", "flow", { ...COMMON, ...FLOWCHART }],
  ] as const)("has every text of %s in Korean and Japanese", (path, kind, words) => {
    const page = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    expect(unsaid(page + LANGUAGE_MENU + header(kind), words)).toEqual([]);
  });

  it.each(Object.entries({ COMMON, ERD, FLOWCHART, VIEWER, ...SITE } as Record<string, Words>))("keeps the values and the markup of %s in every language", (_, words) => {
    // A `<wbr>` is where a translation may break
    const parts = (text: string) => (text.replace(/<wbr>/g, "").match(/\{\w+\}|<\/?\w+[^>]*>|`[^`]*`/g) ?? []).sort();
    for (const [english, translated] of Object.entries(words)) {
      for (const text of translated) {
        expect(text.trim(), english).not.toBe("");
        expect(text, english).not.toMatch(/[\u00B7\u30FB]/);
        expect(parts(text), english).toEqual(parts(english));
      }
    }
  });
});
