// The bar over what is selected: another kind of shape, its text, its service, or gone. It has only
// what fits the selection, stands clear of the shape's dots, and keeps out of the way of the hand.

import { NODE_KINDS, type NodeKind, type Outcome } from "../../src/flow/index.ts";
import type { Board } from "./canvas.ts";
import { ICONS, KIND_ICONS } from "./icons.ts";
import { Pill } from "./pill.ts";

export const KIND_NAMES: Record<NodeKind, string> = { start: "Start", step: "Step", choice: "Choice", store: "Store", end: "End" };

/** What the bar is about */
export type Subject =
  | { is: "shapes"; count: number; /** Of the one shape selected */ kind: NodeKind | null; /** undefined: not all in one */ service: string | null | undefined; services: readonly { name: string; description: string | null }[]; note: string | null; back: Back }
  | { is: "line"; async: boolean; outcome: Outcome | null; back: Back }
  | { is: "service"; /** The shapes in it */ count: number; /** Its area has a size of its own */ sized: boolean; back: Back };

/** What can be taken back to how it is: some of it ("changed"), or all of it because it is gone ("gone") */
export type Back = "changed" | "gone" | null;

export interface BarEvents {
  kind(kind: NodeKind): void;
  async(async: boolean): void;
  /** null takes it off */
  outcome(outcome: Outcome | null): void;
  write(): void;
  /** null takes the shapes out of their service, "" makes a new one */
  service(name: string | null): void;
  /** Give the area of a service back to its shapes: close around them */
  fit(): void;
  /** Take a service away and leave its shapes */
  dissolve(): void;
  /** Take back what a plan does to them */
  restore(): void;
  remove(): void;
}

/** Room for the dots between the bar and a shape; a line and an area have none */
const CLEAR = { shapes: 34, line: 16, service: 16 };

/** The arrow keys walk through the entries of a menu */
export function walk(items: readonly HTMLElement[], e: KeyboardEvent): boolean {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return false;
  const i = items.indexOf(document.activeElement as HTMLElement);
  items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  return true;
}

export class Bar {
  private readonly box: HTMLElement;
  private readonly inner: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly note: HTMLElement;
  private readonly on: BarEvents;
  private readonly board: Board;
  private subject: Subject | null = null;
  private pill: Pill | null = null;
  private drawn = "";
  private size = { w: 0, h: 0 };

  constructor(box: HTMLElement, board: Board, on: BarEvents) {
    this.box = box;
    this.board = board;
    this.on = on;
    this.inner = box.querySelector(".ctx-row")!;
    this.menu = box.querySelector(".menu")!;
    this.note = box.querySelector(".ctx-note")!;
    this.inner.addEventListener("click", (e) => {
      const b = (e.target as Element).closest("button");
      this.press(b);
      // After a choice made with the pointer the keys are for the board again: Enter writes, Tab goes on
      if (e.detail > 0 && b?.matches("[data-kind], [data-async], [data-outcome]")) board.view.viewport.focus({ preventScroll: true });
    });
    this.menu.addEventListener("click", (e) => {
      const item = (e.target as Element).closest<HTMLElement>("[data-service]");
      if (!item) return;
      this.toggleMenu(false);
      this.on.service(item.dataset.service === "none" ? null : item.dataset.service === "new" ? "" : item.dataset.service!.slice(1));
    });
    this.box.addEventListener("keydown", (e) => this.key(e));
    document.addEventListener("pointerdown", (e) => {
      if (!this.menu.hidden && !this.box.contains(e.target as Node)) this.toggleMenu(false);
    }, true);
  }

  private press(b: HTMLButtonElement | null): void {
    if (!b) return;
    if (b.dataset.kind) this.on.kind(b.dataset.kind as NodeKind);
    else if (b.dataset.async) this.on.async(b.dataset.async === "true");
    else if (b.dataset.outcome) this.on.outcome(b.matches('[aria-pressed="true"]') ? null : (b.dataset.outcome as Outcome));
    else if (b.dataset.do === "write") this.on.write();
    else if (b.dataset.do === "remove") this.on.remove();
    else if (b.dataset.do === "restore") this.on.restore();
    else if (b.dataset.do === "fit") this.on.fit();
    else if (b.dataset.do === "dissolve") this.on.dissolve();
    else if (b.dataset.do === "service") this.toggleMenu(this.menu.hidden === true);
  }

  /** Escape closes the menu before anything else, and the arrows walk through it */
  private key(e: KeyboardEvent): void {
    if (this.menu.hidden) return;
    if (e.key === "Escape") this.toggleMenu(false, true);
    else if (!walk([...this.menu.querySelectorAll("button")], e)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  private toggleMenu(open: boolean, focus = false): void {
    const button = this.inner.querySelector<HTMLElement>('[data-do="service"]');
    if (open && this.subject?.is === "shapes") {
      const { services, service } = this.subject;
      const row = (value: string, title: string, sub: string | null, on?: boolean) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", on === undefined ? "menuitem" : "menuitemradio");
        if (on !== undefined) b.setAttribute("aria-checked", String(on));
        b.dataset.service = value;
        b.innerHTML = `<span class="menu-check">${on ? ICONS.check : ""}</span><span class="menu-title"></span>`;
        b.querySelector(".menu-title")!.textContent = title;
        if (sub) {
          const s = document.createElement("span");
          s.className = "menu-sub";
          s.textContent = sub;
          b.append(s);
        }
        return b;
      };
      this.menu.replaceChildren(...services.map((s) => row(`=${s.name}`, s.name, s.description, s.name === service)), row("none", "No service", null, service === null), row("new", "New service", "An area around these shapes"));
    }
    this.menu.hidden = !open;
    this.box.classList.toggle("is-open", open);
    // Up when there is no room under the bar
    const { viewport, inset } = this.board.view;
    if (open) this.menu.classList.toggle("is-up", this.box.getBoundingClientRect().bottom + this.menu.offsetHeight + 12 > viewport.getBoundingClientRect().bottom - inset.bottom);
    button?.setAttribute("aria-expanded", String(open));
    if (open) this.menu.querySelector<HTMLElement>('[aria-checked="true"], button')?.focus({ preventScroll: true });
    else if (focus) button?.focus({ preventScroll: true });
  }

  /** Show the bar for a selection, or put it away with null */
  show(subject: Subject | null): void {
    this.subject = subject;
    if (!subject) {
      this.toggleMenu(false);
      this.place();
      return;
    }
    const button = (attrs: string, label: string, icon: string, text = "") => `<button type="button" ${attrs} aria-label="${label}" title="${label}">${icon}${text}</button>`;
    // The same row stays for the same kind of selection, so its highlight can glide
    const shape = subject.is !== "shapes" ? subject.is : subject.kind ? "shape" : "shapes";
    const gone = subject.back === "gone";
    if (this.drawn !== `${shape} ${gone}`) {
      this.drawn = `${shape} ${gone}`;
      this.toggleMenu(false);
      const kinds = `<span class="pills" role="group" aria-label="Kind of shape">${NODE_KINDS.map((k) => button(`data-kind="${k}"`, KIND_NAMES[k], KIND_ICONS[k])).join("")}</span><span class="sep"></span>`;
      const lines = `<span class="pills" role="group" aria-label="Kind of connection">${button('data-async="false"', "Waits for the next step", ICONS.solid)}${button('data-async="true"', "Does not wait", ICONS.dashed)}</span><span class="sep"></span>${button('data-outcome="pass"', "Good answer", ICONS.pass)}${button('data-outcome="fail"', "Bad answer", ICONS.fail)}<span class="sep"></span>`;
      const write = button('data-do="write"', shape === "line" ? "Label (Enter)" : "Text (Enter)", ICONS.text);
      const service = button('data-do="service" aria-haspopup="menu" aria-expanded="false"', "Service", ICONS.service, `<span class="ctx-service"></span>${ICONS.chevron}`);
      const restore = button('data-do="restore"', "Back to as is", ICONS.restore, gone ? "Restore" : "");
      const end = restore + button('data-do="remove"', "Delete (Backspace)", ICONS.remove);
      const area = button('data-do="write"', "Name (Enter)", ICONS.text) + button('data-do="fit"', "Fit to its shapes", ICONS.fit) + button('data-do="dissolve"', "Remove the area, keep its shapes", ICONS.dissolve) + button('data-do="remove"', "", ICONS.remove);
      if (gone) this.inner.innerHTML = `<span class="ctx-count"></span>${restore}`;
      else this.inner.innerHTML = shape === "service" ? area : shape === "line" ? lines + write + end : shape === "shape" ? kinds + write + service + end : `<span class="ctx-count"></span>${service}${end}`;
      const row = this.inner.querySelector<HTMLElement>(".pills");
      this.pill = row && new Pill(row);
    }
    const name = this.inner.querySelector(".ctx-service");
    if (name && subject.is === "shapes") name.textContent = subject.service === undefined ? "Several" : (subject.service ?? "No service");
    const n = this.inner.querySelector(".ctx-count");
    if (n) n.textContent = `${subject.is === "shapes" && subject.count > 1 ? `${subject.count} shapes` : ""}${gone ? " Only as is" : ""}`.trim();
    if (subject.is === "service" && !gone) {
      for (const what of ["fit", "dissolve"]) this.inner.querySelector<HTMLElement>(`[data-do="${what}"]`)!.hidden = !subject.count || (what === "fit" && !subject.sized);
      const remove = this.inner.querySelector<HTMLElement>('[data-do="remove"]')!;
      remove.title = subject.count ? "Delete with its shapes (Backspace)" : "Delete (Backspace)";
      remove.setAttribute("aria-label", remove.title);
    } else this.inner.querySelector<HTMLElement>('[data-do="restore"]')!.hidden = !subject.back;
    const on = subject.is === "line" ? `[data-async="${subject.async}"]` : subject.is === "shapes" ? `[data-kind="${subject.kind}"]` : "none";
    for (const b of this.inner.querySelectorAll<HTMLElement>("[data-kind], [data-async]")) b.setAttribute("aria-pressed", String(b.matches(on)));
    if (subject.is === "line") for (const b of this.inner.querySelectorAll<HTMLElement>("[data-outcome]")) b.setAttribute("aria-pressed", String(b.dataset.outcome === subject.outcome));
    const note = subject.is === "shapes" ? subject.note : null;
    this.note.hidden = !note;
    this.note.textContent = note ?? "";
    const hidden = this.box.hidden;
    this.box.hidden = false;
    this.pill?.to(this.inner.querySelector(on), !hidden);
    this.size = { w: this.box.offsetWidth, h: this.box.offsetHeight };
    this.box.hidden = hidden;
    this.place();
  }

  /** Follow the selection. `animate`: the view is gliding, so the bar glides along */
  place(animate = false): void {
    const at = this.subject && !this.quiet() ? this.board.anchor() : null;
    this.box.hidden = !at;
    if (!at) return;
    const { clientWidth, clientHeight } = this.board.view.viewport;
    const { inset } = this.board.view;
    const { w, h } = this.size;
    const clear = CLEAR[this.subject!.is];
    const [l, t, r, b] = at.box;
    const others = this.board.others();
    const shared = (x: number, y: number, box: readonly number[]) => Math.max(0, Math.min(x + w, box[2]) - Math.max(x, box[0])) * Math.max(0, Math.min(y + h, box[3]) - Math.max(y, box[1]));
    // Where it hides least of the other shapes, and nothing of what it is about; inside the board in any
    // case. Over and under the selection it may also stand in line with one of its edges
    let best = { side: at.sides[0], x: 0, y: 0, hides: Infinity };
    for (const side of at.sides) {
      const top = side === 1 ? b + clear : side === 3 ? t - clear - h : (t + b - h) / 2;
      const y = Math.max(inset.top - 10, Math.min(top, clientHeight - inset.bottom - h));
      for (const start of side === 0 ? [r + clear] : side === 2 ? [l - clear - w] : [(l + r - w) / 2, l, r - w]) {
        const x = Math.max(10, Math.min(start, clientWidth - w - 10));
        const own = shared(x, y, [l - clear + 4, t - clear + 4, r + clear - 4, b + clear - 4]);
        const hides = others.reduce((sum, box) => sum + shared(x, y, box), own * 4);
        if (hides < best.hides - 1) best = { side, x, y, hides };
      }
    }
    this.box.classList.toggle("is-below", best.side === 1);
    this.box.classList.toggle("is-gliding", animate);
    this.box.style.transform = `translate(${Math.round(best.x)}px, ${Math.round(best.y)}px)`;
  }

  /** Whether the board has something better to do than to show the bar */
  quiet: () => boolean = () => false;
}
