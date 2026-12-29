// An example nobody has changed is in the language of the page, whichever one it was opened or kept in.

import { inThisLanguage } from "../examples.ts";
import { titleHere } from "../words/common.ts";

/** The same file with the text of the example in this language, and its title when that is still the example's own */
export function exampleHere<T extends { title: string; source: string }>(file: T): T {
  const source = inThisLanguage(file.source);
  return source === null || source === file.source ? file : { ...file, source, title: titleHere(file.title) };
}
