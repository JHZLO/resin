import type { Page } from "@playwright/test";
import type { Words } from "../../src/language.ts";

/** What the page says in English although `words` has other words for it, hidden parts too. `own` has what is in the words of the document */
export async function english(page: Page, words: Words, own: string): Promise<string[]> {
  const said = await page.evaluate((own) => {
    const out: string[] = [document.title];
    for (const el of document.body.querySelectorAll("*")) {
      if (el.matches("script, style, code") || el.closest(own)) continue;
      for (const name of ["aria-label", "title", "placeholder"]) out.push(el.getAttribute(name) ?? "");
      for (const node of el.childNodes) if (node instanceof Text) out.push(node.data);
    }
    return [...new Set(out.map((text) => text.replace(/\s+/g, " ").trim()))].filter(Boolean);
  }, own);
  const known = Object.entries(words)
    .filter(([key, others]) => !others.includes(key) && /[A-Za-z]/.test(key.replace(/\{\w+\}/g, "")))
    .map(([key]) => new RegExp(`^${key.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`));
  return said.filter((text) => known.some((key) => key.test(text)));
}
