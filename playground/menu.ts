// A small menu under a button, with nothing to lose: a press anywhere else closes it.

/** The arrow keys walk through the entries of a menu, from the one that has the focus or else the checked one */
export function walk(items: readonly HTMLElement[], e: KeyboardEvent): boolean {
  const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
  if (!by) return false;
  const at = items.find((item) => item === document.activeElement) ?? items.find((item) => item.ariaChecked === "true");
  items.at(at ? (items.indexOf(at) + by) % items.length : 0)?.focus();
  return true;
}

/** What a menu has in it: buttons, or links to other pages */
const ENTRIES = "a, button";

export function menu(button: HTMLElement, panel: HTMLElement): (open: boolean) => void {
  const set = (open: boolean, focus = false) => {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    const first = panel.querySelector<HTMLElement>('[aria-checked="true"]') ?? panel.querySelector<HTMLElement>(ENTRIES) ?? panel;
    if (focus) (open ? first : button).focus();
  };
  button.addEventListener("click", (e) => set(panel.hidden === true, e.detail === 0));
  const keydown = (e: KeyboardEvent) => {
    if (panel.hidden || e.target === panel) return;
    if (e.key === "Tab") return set(false);
    if (e.key === "Escape") set(false, true);
    else if (!walk([...panel.querySelectorAll<HTMLElement>(ENTRIES)], e)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // A press leaves the focus on the button
  for (const el of [button, panel]) el.addEventListener("keydown", keydown);
  document.addEventListener("pointerdown", (e) => {
    if (!panel.hidden && ![panel, button].some((el) => el.contains(e.target as Node))) set(false);
  }, true);
  return set;
}
