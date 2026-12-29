// The language of what resin itself says to a reader: the words it puts into a drawing next to those of
// the document, the panels of the viewer, and the pages of the playground. Diagnostics and the command
// line are in English.

/** Each with its own name for itself */
export const LANGUAGES = { en: "English", ko: "한국어", ja: "日本語" } as const;
export type Language = keyof typeof LANGUAGES;

/** What there is to say, by its English wording. `{name}` stands for a value */
export type Words = Readonly<Record<string, readonly [ko: string, ja: string]>>;
type Values = Readonly<Record<string, string | number>>;

/** Where a language stands in an entry. The key itself is the English one */
const PLACE = { en: -1, ko: 0, ja: 1 };

let language: Language = "en";
/** Say everything from here on in this language. What is drawn already stays as it is */
export function setLanguage(next: Language): void {
  language = next;
}
export const currentLanguage = (): Language => language;

/** Says the words of a dictionary in the current language */
export const translator = <W extends Words>(words: W) => (text: keyof W & string, values: Values = {}): string => {
  const said = words[text]?.[PLACE[language]] ?? text;
  return said.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
};

/** Says a text that was made in English, a message or a change, in the current language. In the entries
 *  of its dictionary `{0}` stands for a part that is kept as it is, and `{what}` for a phrase that has an
 *  entry of its own or is code in backticks. A text without an entry comes back as it is */
export function recognizer(words: Words): (text: string) => string {
  const t = translator(words);
  // The one with the most words of its own comes first: "unexpected character `{0}`" before "unexpected {found}"
  const size = (entry: string) => entry.replace(/\{\w+\}/g, "").length;
  // A `{0}` in backticks ends with them, any other one where the entry goes on. A `{what}` does not end inside code
  const entries = Object.keys(words).sort((a, b) => size(b) - size(a)).map((entry) => {
    const pattern = entry.split(/(\{\w+\})/).map((part, i, all) =>
      i % 2 === 0 ? part.replace(/[$()*+.?[\\\]^{|}]/g, "\\$&") : !/\d/.test(part) ? "((?:[^`]|`[^`]*`)*|[^]*$)" : all[i - 1].endsWith("`") ? "([^`]*)" : "([^]*?)");
    return { entry, names: [...entry.matchAll(/\{(\w+)\}/g)].map((m) => m[1]), pattern: new RegExp(`^${pattern.join("")}$`) };
  });
  // One text can be taken apart in many ways that end in the same parts. `told` has those already looked at
  const say = (text: string, told: Map<string, string | null>): string | null => {
    const known = told.get(text);
    if (known !== undefined) return known;
    told.set(text, null);
    for (const { entry, names, pattern } of entries) {
      const parts = pattern.exec(text)?.slice(1).map((part, i) => (/\d/.test(names[i]) || /^`[^`]*`$/.test(part) ? part : say(part, told)));
      if (!parts?.every((part) => part !== null)) continue;
      const said = t(entry, Object.fromEntries(parts.map((part, i) => [names[i], part])));
      told.set(text, said);
      return said;
    }
    return null;
  };
  // A label made for it could keep the page busy for seconds. A text that long stays in English
  return (text) => (language === "en" || text.length > 500 ? text : (say(text, new Map()) ?? text));
}
