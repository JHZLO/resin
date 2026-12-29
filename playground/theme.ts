// The theme button of both playground pages: auto, light, dark. A page applies a saved theme before
// its first paint with a line of its own, as this script runs after it.

import { t } from "./words/common.ts";

const STORE = "resin.theme";
const THEMES = ["auto", "light", "dark"] as const;
type Theme = (typeof THEMES)[number];

export const isDark = (): boolean => {
  const set = document.documentElement.dataset.theme;
  return set ? set === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};

export function themeButton(button: HTMLElement, onChange: () => void = () => {}): void {
  const apply = (theme: Theme) => {
    if (theme === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    button.dataset.mode = theme;
    button.ariaLabel = button.title = t(`Theme: ${theme}`);
  };
  let theme: Theme = "auto";
  try {
    const saved = localStorage.getItem(STORE);
    if (saved === "light" || saved === "dark") theme = saved;
  } catch {
    /* keep auto */
  }
  apply(theme);
  button.addEventListener("click", () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    apply(theme);
    try {
      if (theme === "auto") localStorage.removeItem(STORE);
      else localStorage.setItem(STORE, theme);
    } catch {
      /* the choice lasts for this visit */
    }
    onChange();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (theme === "auto") onChange();
  });
}
