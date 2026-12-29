// The bar over what is selected: another kind of shape, its text, its color, its service, or gone. It has only
// what fits the selection, stands clear of the shape's dots, and keeps out of the way of the hand.

import { type FlowMeaning, NODE_KINDS, type NodeKind, type Outcome, SHAPE_COLORS, type ShapeColor } from "../../src/flow/index.ts";
import { currentLanguage } from "../../src/language.ts";
import { esc } from "../../src/svg.ts";
import type { Board, Side } from "./canvas.ts";
import { walk } from "../menu.ts";
import { t } from "../words/flow.ts";
import { ICONS, KIND_ICONS } from "./icons.ts";
import { Pill } from "./pill.ts";

export const KIND_NAMES: Record<NodeKind, string> = { start: t("Start"), step: t("Step"), choice: t("Choice"), store: t("Store"), end: t("End") };
export const shapeCount = (n: number): string => t(n === 1 ? "{n} shape" : "{n} shapes", { n });

/** What the bar is about */
export type Subject =
  | { is: "shapes"; count: number; /** Of the one shape selected */ kind: NodeKind | null; /** undefined: not all in one */ service: string | null | undefined; /** undefined: not all in one */ color: ShapeColor | null | undefined; /** What the colors mean */ legend: readonly FlowMeaning[]; services: readonly { name: string; description: string | null }[]; note: string; advice?: string; pending: boolean; back: Back }
  | { is: "line"; async: boolean; outcome: Outcome | null; note: string; back: Back }
  | { is: "service"; /** The shapes in it */ count: number; /** Its area has a size of its own */ sized: boolean; /** The board is only for looking */ rests: boolean; back: Back }
  /** While the board is only for looking: a folded service, and what is said of a change */
  | { is: "card" | "note"; note: string };

/** What can be taken back to how it is: some of it ("changed"), or all of it because it is gone ("gone") */
export type Back = "changed" | "gone" | null;

export interface BarEvents {
  kind(kind: NodeKind): void;
  async(async: boolean): void;
  /** null takes it off */
  outcome(outcome: Outcome | null): void;
  write(): void;
  /** null takes it off */
  color(color: ShapeColor | null): void;
  /** What a color means. "" takes that away */
  meaning(color: ShapeColor, text: string): void;
  /** null takes the shapes out of their service, "" makes a new one */
  service(name: string | null): void;
  /** Give the area of a service back to its shapes: close around them */
  fit(): void;
  /** Draw the service that is selected as one card, or the card in full */
  fold(folded: boolean): void;
  /** Take a service away and leave its shapes */
  dissolve(): void;
  /** Take back what a plan does to them */
  restore(): void;
  remove(): void;
}

/** Room for the dots between the bar and a shape; a line and an area have none */
const CLEAR = { shapes: 34, line: 16, service: 16, card: 16, note: 16 };

export const adviceMarkup = (text: string): string => esc(text).replace(/`([^`]+)`/g, "<code>$1</code>");

/** What a bar's button opens under it */
type Menu = "service" | "color";

/** Only the English is written in small letters. In the others it may begin with a name */
const capital = (text: string): string => (currentLanguage() === "en" ? text.replace(/^./, (c) => c.toUpperCase()) : text);
const swatch = (color: ShapeColor | null | undefined): string => `<i class="swatch${color ? "" : color === null ? " is-none" : " is-several"}"${color ? ` style="--c: var(--shape-${color})"` : ""}></i>`;

export class Bar {
  private readonly box: HTMLElement;
  private readonly inner: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly note: HTMLElement;
  private readonly on: BarEvents;
  private readonly board: Board;
  private subject: Subject | null = null;
  private pill: Pill | null = null;
  private opened: Menu | null = null;
  private fromBoard = false;
  private swatches: Pill | null = null;
  /** Under the colors: what the one of the selection means. Its default value is what the text says */
  private readonly field = document.createElement("input");
  private means: ShapeColor | null = null;
  private drawn = "";
  private size = { w: 0, h: 0 };
  /** Where the bar stands, seen from the selection */
  private side: Side = 3;
  /** Where the bar ends in the board */
  private right = 0;

  constructor(box: HTMLElement, board: Board, on: BarEvents) {
    this.box = box;
    this.board = board;
    this.on = on;
    this.inner = box.querySelector(".ctx-row")!;
    this.menu = box.querySelector(".menu")!;
    this.note = box.querySelector(".ctx-note")!;
    this.box.addEventListener("focusout", (e) => {
      if (!this.box.contains(e.relatedTarget as Node | null)) this.fromBoard = false;
    });
    this.inner.addEventListener("click", (e) => {
      const b = (e.target as Element).closest("button");
      this.press(b);
      // After a choice made with the pointer the keys are for the board again: Enter writes, Tab goes on
      if (e.detail > 0 && b?.matches("[data-kind], [data-async], [data-outcome]")) board.view.viewport.focus({ preventScroll: true });
    });
    this.menu.addEventListener("click", (e) => {
      const color = (e.target as Element).closest<HTMLElement>("[data-color]")?.dataset.color;
      if (color !== undefined) {
        // The menu stays: the next color is one press away
        if (e.detail > 0) board.view.viewport.focus({ preventScroll: true });
        this.on.color((color || null) as ShapeColor | null);
        return;
      }
      const item = (e.target as Element).closest<HTMLElement>("[data-service]");
      if (!item) return;
      this.openMenu(null);
      this.on.service(item.dataset.service === "none" ? null : item.dataset.service === "new" ? "" : item.dataset.service!.slice(1));
    });
    this.field.type = "text";
    this.field.className = "meaning";
    this.field.autocomplete = "off";
    this.field.spellcheck = false;
    this.field.enterKeyHint = "done";
    this.field.addEventListener("keydown", (e) => {
      // The Enter that ends a composition is for the input method
      if (e.isComposing || e.keyCode === 229 || (e.key !== "Enter" && e.key !== "Escape")) return;
      e.preventDefault();
      // Left, the field keeps what was written
      this.menu.querySelector<HTMLElement>('[aria-checked="true"]')!.focus({ preventScroll: true });
    });
    this.field.addEventListener("blur", () => this.keep());
    // One stop for Tab among the colors, and the next one is the field
    this.menu.addEventListener("focusin", (e) => {
      if (this.opened === "color" && e.target !== this.field) for (const b of this.menu.querySelectorAll("button")) b.tabIndex = b === e.target ? 0 : -1;
    });
    document.addEventListener("pointerdown", (e) => {
      if (this.opened && !this.menu.contains(e.target as Node) && !(e.target as Element).closest(".ctx-row [aria-haspopup]")) this.openMenu(null);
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
    else if (b.dataset.do === "fold" || b.dataset.do === "open") this.on.fold(b.dataset.do === "fold");
    else if (b.dataset.do === "service" || b.dataset.do === "color") this.openMenu(this.opened === b.dataset.do ? null : b.dataset.do);
  }

  /** Escape leaves a menu first, then the bar, then the selection. */
  key(e: KeyboardEvent): boolean {
    const { viewport } = this.board.view;
    if (!this.opened) {
      if (this.box.hidden) return false;
      if (e.key === "Tab" && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.target === viewport || e.target === document.body)) {
        const first = this.inner.querySelector("button");
        if (!first) return false;
        first.focus({ preventScroll: true });
        this.fromBoard = true;
      } else if (e.key === "Escape" && this.fromBoard) viewport.focus({ preventScroll: true });
      else return false;
      e.preventDefault();
      return true;
    }
    if (e.key === "Escape") this.openMenu(null, this.box.contains(document.activeElement));
    else if (!walk([...this.menu.querySelectorAll("button")], e)) return false;
    e.preventDefault();
    return true;
  }

  /** Keep what was written about a color, if it is new */
  keep(): void {
    const { field, means } = this;
    if (!means || field.value === field.defaultValue) return;
    field.defaultValue = field.value;
    this.on.meaning(means, field.value);
  }

  /** null closes the one that is open */
  private openMenu(menu: Menu | null, focus = false): void {
    this.keep();
    const was = this.opened;
    this.opened = menu;
    const open = menu !== null;
    if (menu === "color") {
      this.menu.innerHTML = `<span class="pills" role="menu" aria-label="${t("Color")}" aria-orientation="horizontal">${[null, ...SHAPE_COLORS].map((c) => `<button type="button" role="menuitemradio" data-color="${c ?? ""}">${swatch(c)}</button>`).join("")}</span>`;
      this.swatches = new Pill(this.menu.firstElementChild as HTMLElement);
      this.menu.append(this.field);
    } else if (menu && this.subject?.is === "shapes") {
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
      this.menu.replaceChildren(...services.map((s) => row(`=${s.name}`, s.name, s.description, s.name === service)), row("none", t("No service"), null, service === null), row("new", t("New service"), t("An area around these shapes")));
    }
    this.menu.hidden = !open;
    this.menu.classList.toggle("is-colors", menu === "color");
    // A menu has no place for a text field: of the colors only their row is one
    this.menu.role = menu === "color" ? null : "menu";
    this.menu.ariaLabel = menu === "color" ? null : t("Service");
    this.syncColor(false);
    this.box.classList.toggle("is-open", open);
    if (open) {
      const { viewport, inset } = this.board.view;
      const [bar, all, h] = [this.box.getBoundingClientRect(), viewport.getBoundingClientRect(), this.menu.offsetHeight + 12];
      // Up when there is no room under the bar, and the colors also to leave the shape under it in sight
      const under = bar.bottom + h <= all.bottom - inset.bottom;
      this.keepIn();
      this.menu.classList.toggle("is-up", !under || (menu === "color" && this.side === 3 && bar.top - h >= all.top + 8));
    }
    for (const b of this.inner.querySelectorAll<HTMLElement>("[aria-haspopup]")) b.setAttribute("aria-expanded", String(b.dataset.do === menu));
    if (open) (this.menu.querySelector<HTMLElement>('[aria-checked="true"]') ?? this.menu.querySelector("button"))?.focus({ preventScroll: true });
    else if (focus) this.inner.querySelector<HTMLElement>(`[data-do="${was}"]`)?.focus({ preventScroll: true });
  }

  /** The menu ends where the bar does, and begins no further left than the board */
  private keepIn(): void {
    this.menu.style.right = `${Math.min(0, this.right - this.menu.offsetWidth - 10)}px`;
  }

  /** The color of what is selected, on its button and among the ones to choose from, and what they mean */
  private syncColor(animate: boolean): void {
    if (this.subject?.is !== "shapes") return;
    const { color, legend } = this.subject;
    const button = this.inner.querySelector<HTMLElement>('[data-do="color"]');
    if (button) {
      button.innerHTML = swatch(color);
      button.title = t("Color: {color}", { color: t(color === undefined ? "several" : (color ?? "none")) });
      button.setAttribute("aria-label", button.title);
    }
    if (this.opened !== "color") return;
    const meaning = (c: string | null | undefined): string => legend.find((m) => m.color === c)?.text ?? "";
    for (const b of this.menu.querySelectorAll<HTMLElement>("[data-color]")) {
      const c = b.dataset.color as ShapeColor | "";
      b.setAttribute("aria-checked", String(color !== undefined && c === (color ?? "")));
      b.title = c ? capital(t(c)) + (meaning(c) && `: ${meaning(c)}`) : t("No color");
      b.setAttribute("aria-label", b.title);
    }
    this.swatches!.to(this.menu.querySelector('[aria-checked="true"]'), animate);
    const { field } = this;
    if (document.activeElement === field && this.means === color) return;
    this.means = color ?? null;
    field.defaultValue = field.value = meaning(color);
    field.disabled = !color;
    field.placeholder = color ? t("What {color} means", { color: t(color) }) : t("What a color means");
    field.setAttribute("aria-label", field.placeholder);
  }

  /** Show the bar for a selection, or put it away with null */
  show(subject: Subject | null, animate = true): void {
    this.subject = subject;
    if (!subject) return this.place();
    this.box.classList.toggle("is-instant", !animate);
    const button = (attrs: string, label: string, icon: string, text = "") => `<button type="button" ${attrs} aria-label="${label}" title="${label}">${icon}${text}</button>`;
    // The same row stays for the same kind of selection, so its highlight can glide
    const rests = subject.is === "card" || subject.is === "note" || (subject.is === "service" && subject.rests);
    const shape = subject.is === "service" && rests ? "opened" : subject.is !== "shapes" ? subject.is : subject.kind ? "shape" : "shapes";
    const gone = "back" in subject && subject.back === "gone";
    if (this.drawn !== `${shape} ${gone}`) {
      this.drawn = `${shape} ${gone}`;
      this.openMenu(null);
      const kinds = `<span class="pills" role="group" aria-label="${t("Kind of shape")}">${NODE_KINDS.map((k) => button(`data-kind="${k}"`, KIND_NAMES[k], KIND_ICONS[k])).join("")}</span><span class="sep"></span>`;
      const lines = `<span class="pills" role="group" aria-label="${t("Kind of connection")}">${button('data-async="false"', t("Waits for the next step"), ICONS.solid)}${button('data-async="true"', t("Does not wait"), ICONS.dashed)}</span><span class="sep"></span>${button('data-outcome="pass"', t("Good answer"), ICONS.pass)}${button('data-outcome="fail"', t("Bad answer"), ICONS.fail)}<span class="sep"></span>`;
      const write = button('data-do="write"', t(shape === "line" ? "Label (Enter)" : "Text (Enter)"), ICONS.text);
      const color = button('data-do="color" aria-haspopup="menu" aria-expanded="false"', t("Color"), "");
      const service = button('data-do="service" aria-haspopup="menu" aria-expanded="false"', t("Service"), ICONS.service, `<span class="ctx-service"></span>${ICONS.chevron}`);
      const restore = button('data-do="restore"', t("Back to as is"), ICONS.restore, gone ? t("Restore") : "");
      const end = restore + button('data-do="remove"', t("Delete (Backspace)"), ICONS.remove);
      const area = button('data-do="write"', t("Name (Enter)"), ICONS.text) + button('data-do="fit"', t("Fit to its shapes"), ICONS.fit) + button('data-do="fold"', t("Fold to one box"), ICONS.fold) + button('data-do="dissolve"', t("Remove the area, keep its shapes"), ICONS.dissolve) + button('data-do="remove"', "", ICONS.remove);
      const folds = shape === "card" ? button('data-do="open"', t("Open (Enter)"), ICONS.open, t("Open")) : shape === "opened" ? button('data-do="fold"', t("Fold to one box"), ICONS.fold, t("Fold")) : "";
      this.box.classList.toggle("is-bare", rests);
      this.inner.hidden = shape === "note";
      if (rests) this.inner.innerHTML = folds;
      else if (gone) this.inner.innerHTML = `<span class="ctx-count"></span>${restore}`;
      else this.inner.innerHTML = shape === "service" ? area : shape === "line" ? lines + write + end : shape === "shape" ? kinds + write + color + service + end : `<span class="ctx-count"></span>${color}${service}${end}`;
      const row = this.inner.querySelector<HTMLElement>(".pills");
      this.pill = row && new Pill(row);
    }
    this.syncColor(!this.menu.contains(document.activeElement));
    const name = this.inner.querySelector(".ctx-service");
    if (name && subject.is === "shapes") name.textContent = subject.service === undefined ? t("Several") : (subject.service ?? t("No service"));
    const n = this.inner.querySelector(".ctx-count");
    const shapes = subject.is === "shapes" && subject.count > 1 ? shapeCount(subject.count) : "";
    if (n) n.textContent = !gone ? shapes : shapes ? t("{shapes} Only as is", { shapes }) : t("Only as is");
    if (subject.is === "service" && !gone && !rests) {
      for (const what of ["fit", "fold", "dissolve"]) this.inner.querySelector<HTMLElement>(`[data-do="${what}"]`)!.hidden = !subject.count || (what === "fit" && !subject.sized);
      const remove = this.inner.querySelector<HTMLElement>('[data-do="remove"]')!;
      remove.title = t(subject.count ? "Delete with its shapes (Backspace)" : "Delete (Backspace)");
      remove.setAttribute("aria-label", remove.title);
    } else if ("back" in subject && !rests) this.inner.querySelector<HTMLElement>('[data-do="restore"]')!.hidden = !subject.back;
    const on = subject.is === "line" ? `[data-async="${subject.async}"]` : subject.is === "shapes" ? `[data-kind="${subject.kind}"]` : "none";
    for (const b of this.inner.querySelectorAll<HTMLElement>("[data-kind], [data-async]")) b.setAttribute("aria-pressed", String(b.matches(on)));
    if (subject.is === "line") for (const b of this.inner.querySelectorAll<HTMLElement>("[data-outcome]")) b.setAttribute("aria-pressed", String(b.dataset.outcome === subject.outcome));
    const note = subject.is === "service" ? "" : capital(subject.note);
    const advice = subject.is === "shapes" && subject.advice;
    this.note.hidden = !note && !advice;
    this.note.textContent = note;
    if (advice) this.note.insertAdjacentHTML("beforeend", `${note ? ". " : ""}<span class="ctx-advice">${adviceMarkup(capital(advice))}</span>`);
    const hidden = this.box.hidden;
    this.box.hidden = false;
    this.pill?.to(this.inner.querySelector(on), animate && !hidden);
    // Choose the side and the position with room for advice before it appears under the buttons.
    this.size = { w: this.box.offsetWidth, h: this.box.offsetHeight };
    if (subject.is === "shapes" && subject.pending) {
      this.note.hidden = !note;
      this.note.textContent = note;
    }
    this.box.hidden = hidden;
    this.place();
  }

  /** Follow the selection. `animate`: the view is gliding, so the bar glides along */
  place(animate = false): void {
    const at = this.subject && !this.quiet() ? this.board.anchor() : null;
    this.box.hidden = !at;
    if (!at) {
      if (this.opened) this.openMenu(null);
      return;
    }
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
    this.side = best.side;
    this.right = best.x + w;
    this.keepIn();
    this.box.classList.toggle("is-below", best.side === 1);
    this.box.classList.toggle("is-gliding", animate);
    this.box.style.transform = `translate(${Math.round(best.x)}px, ${Math.round(best.y)}px)`;
  }

  /** Whether the board has something better to do than to show the bar */
  quiet: () => boolean = () => false;
}
