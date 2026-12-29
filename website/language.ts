// The menu for the language in the header of the landing page and of the docs. It looks and behaves like
// the playground's, but its entries are links: every page of the site has an address in each language.

import { LANGUAGE_STORE } from "../playground/language.ts";
import { menu } from "../playground/menu.ts";

export function languageMenu(): void {
  const button = document.getElementById("language")!;
  const panel = document.getElementById("language-menu")!;
  const setMenu = menu(button, panel);
  for (const link of panel.querySelectorAll("a")) {
    // A press of the middle button opens the link too, and the page it opens asks for the choice
    for (const press of ["click", "auxclick"]) {
      link.addEventListener(press, (e) => {
        try {
          localStorage.setItem(LANGUAGE_STORE, link.lang);
        } catch {
          /* the address alone decides then */
        }
        link.hash = location.hash;
        if (press === "auxclick" || link.ariaChecked !== "true") return;
        e.preventDefault();
        setMenu(false);
        button.focus();
      });
    }
  }
}
