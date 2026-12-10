// The list of a select, for browsers without customizable select (`appearance: base-select`), such as
// Safari and other WebKit views. It draws the same list as the CSS one: rows, an amber check on the
// chosen row. The real <select> stays the value and fires input and change, so callers do not change.

const SCOPE = ":is(.workspace, .inspector, .picker) select";

interface Open { select: HTMLSelectElement; list: HTMLElement; rows: HTMLElement[]; options: HTMLOptionElement[]; active: number }

export function installSelectList(): void {
  if (typeof CSS === "undefined" || CSS.supports("appearance", "base-select")) return;
  document.documentElement.classList.add("select-list");
  let open: Open | null = null;

  const close = (focus = true) => {
    if (!open) return;
    const { select, list } = open;
    open = null;
    list.remove();
    select.removeAttribute("aria-expanded");
    if (focus) select.focus({ preventScroll: true });
  };
  const mark = (i: number) => {
    if (!open) return;
    open.active = Math.max(0, Math.min(open.rows.length - 1, i));
    open.rows.forEach((r, n) => r.classList.toggle("is-active", n === open!.active));
    open.rows[open.active]?.scrollIntoView({ block: "nearest" });
  };
  const choose = (i: number) => {
    if (!open) return;
    const { select, options } = open;
    const option = options[i];
    close();
    if (!option || option.value === select.value) return;
    select.value = option.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const show = (select: HTMLSelectElement) => {
    close(false);
    const options = [...select.options].filter(o => !o.hidden && !o.disabled);
    if (!options.length) return;
    const list = document.createElement("div");
    list.className = "select-list-box";
    list.setAttribute("role", "listbox");
    const rows = options.map((o, i) => {
      const row = document.createElement("div");
      row.className = "select-list-row";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(o.value === select.value));
      row.textContent = o.textContent;
      row.addEventListener("mousedown", e => e.preventDefault());
      row.addEventListener("mousemove", () => { if (open?.active !== i) mark(i); });
      row.addEventListener("click", () => choose(i));
      return row;
    });
    list.append(...rows);
    // A modal dialog is in the top layer, so the list goes inside it to stay above it
    (select.closest("dialog") ?? document.body).append(list);
    const r = select.getBoundingClientRect();
    list.style.minWidth = `${r.width}px`;
    list.style.left = `${Math.max(8, Math.min(r.left, innerWidth - list.offsetWidth - 8))}px`;
    const below = innerHeight - r.bottom - 8;
    if (below < Math.min(list.offsetHeight, 200) && r.top > below) list.style.bottom = `${innerHeight - r.top + 6}px`, list.classList.add("is-above");
    else list.style.top = `${r.bottom + 6}px`;
    select.setAttribute("aria-expanded", "true");
    open = { select, list, rows, options, active: 0 };
    mark(Math.max(0, options.findIndex(o => o.value === select.value)));
  };

  document.addEventListener("mousedown", e => {
    const target = e.target as Element | null;
    if (open && target && open.list.contains(target)) return;
    const select = target?.closest?.(SCOPE) as HTMLSelectElement | null;
    if (!select || select.disabled) { close(false); return; }
    e.preventDefault();
    if (open?.select === select) { close(); return; }
    select.focus({ preventScroll: true });
    show(select);
  }, true);
  document.addEventListener("keydown", e => {
    if (open) {
      const keys: Record<string, () => void> = {
        ArrowDown: () => mark(open!.active + 1), ArrowUp: () => mark(open!.active - 1),
        Home: () => mark(0), End: () => mark(open!.rows.length - 1),
        Enter: () => choose(open!.active), " ": () => choose(open!.active), Escape: () => close(),
      };
      if (e.key === "Tab") { close(false); return; }
      const run = keys[e.key];
      if (!run) return;
      e.preventDefault(); e.stopPropagation();
      run();
      return;
    }
    const select = (e.target as Element | null)?.closest?.(SCOPE) as HTMLSelectElement | null;
    if (!select || select.disabled) return;
    if (e.key === " " || e.key === "Enter" || (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp"))) {
      e.preventDefault(); e.stopPropagation();
      show(select);
    }
  }, true);
  addEventListener("resize", () => close(false));
  document.addEventListener("scroll", e => { if (open && !open.list.contains(e.target as Node)) close(false); }, true);
  // The sheet holding the select can close or redraw under the list
  document.addEventListener("close", () => close(false), true);
}
