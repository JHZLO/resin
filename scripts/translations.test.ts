import { describe, expect, it } from "vitest";
import { TRANSLATIONS, isCurrent, pages, problems } from "./translations.ts";

describe.each(TRANSLATIONS)("docs/guide/%s", (language) => {
  it.each(pages())("%s follows the English page", (page) => {
    const path = `${language}/${page}`;
    expect(problems(path)).toEqual([]);
    // Translate what changed in the English page, then run `node scripts/translations.ts <path>`
    expect(isCurrent(path), "is from an older English page").toBe(true);
  });
});
