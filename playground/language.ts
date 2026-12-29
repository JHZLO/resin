// The language of both playground pages: the one chosen in the menu next to the theme button, else the
// browser's. A document stays in its own language, so one link opens in the language of whoever reads it.
//
// A page is written in English. In another language it stays hidden from the script in its head until its
// own script has put its words into the page. The language is set as this module loads: whatever takes
// its `translator` from here can say its words from the first line on.

import { type Language, type Words, LANGUAGES, currentLanguage, setLanguage, translator } from "../src/language.ts";
import { menu } from "./menu.ts";

export { translator };

export const LANGUAGE_STORE = "resin.language";
/** An expression for the head of a page: the language chosen here, else the first of the browser's that there is */
export const PICK_LANGUAGE = `(function(){var s=null;try{s=localStorage.getItem("${LANGUAGE_STORE}")}catch(e){}
return [s].concat(navigator.languages).map(function(l){return String(l).split("-")[0]}).find(function(l){return /^(${Object.keys(LANGUAGES).join("|")})$/.test(l)})||"en"})()`;
/** Before the first paint of a playground page. The typeface for Korean has the Latin letters, and few of the Japanese ones */
export const LANGUAGE_HEAD = `<script>
  (function (root, language) {
    if (language === "en") return;
    root.lang = language;
    root.classList.add("is-translating");
    if (language !== "ja") return;
    var type = document.createElement("link");
    type.rel = "stylesheet";
    type.href = "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Sans+JP:wght@400;500;600;700&display=swap";
    document.head.append(type);
  })(document.documentElement, ${PICK_LANGUAGE});
</script>`;

const isLanguage = (value: string | undefined): value is Language => Object.hasOwn(LANGUAGES, value ?? "");
// The build and the tests load this without a page
const written = globalThis.document?.documentElement.lang;
if (isLanguage(written)) setLanguage(written);

const TOLD = ["aria-label", "title", "placeholder"];
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Put the page into its language: every text and label that `words` has, and a sentence with markup in
 *  it as one. Call it first, as it replaces elements */
export function translatePage(words: Words): void {
  const t = translator(words);
  const has = (text: string) => Object.hasOwn(words, text);
  const marked = Object.keys(words).some((text) => text.includes("<"));
  const say = (el: Element): void => {
    for (const name of TOLD) {
      const text = el.getAttribute(name);
      if (text) el.setAttribute(name, t(text));
    }
    if (el.matches("script, style, svg")) return;
    if (marked && el.childElementCount) {
      const sentence = oneLine(el.innerHTML);
      if (has(sentence)) {
        el.innerHTML = t(sentence);
        return;
      }
    }
    for (const node of el.childNodes) {
      if (node instanceof Element) say(node);
      else if (node instanceof Text && has(oneLine(node.data))) node.data = node.data.replace(/\S[\s\S]*\S|\S/, () => t(oneLine(node.data)));
    }
  };
  if (currentLanguage() !== "en") {
    document.title = t(document.title);
    for (const el of document.body.children) say(el);
  }
  document.documentElement.classList.remove("is-translating");
}

/** The button for the language. The page starts again in the one that is chosen, once `leave` has kept what is open */
export function languageButton(leave: () => unknown = () => {}): void {
  const button = document.getElementById("language")!;
  const panel = document.getElementById("language-menu")!;
  try {
    localStorage.getItem(LANGUAGE_STORE);
  } catch {
    // Nothing can keep a choice here: the page stays in the language of the browser
    button.hidden = true;
    return;
  }
  const setMenu = menu(button, panel);
  for (const item of panel.querySelectorAll("button")) {
    item.ariaChecked = String(item.lang === currentLanguage());
    item.addEventListener("click", async () => {
      setMenu(false);
      if (item.lang === currentLanguage()) return button.focus();
      try {
        localStorage.setItem(LANGUAGE_STORE, item.lang);
      } catch {
        return button.focus();
      }
      await leave();
      location.reload();
    });
  }
}
