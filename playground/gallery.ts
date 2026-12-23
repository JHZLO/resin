// What a playground page keeps in this browser, as cards that each have a small drawing: the flowcharts
// of the one page, the documents of the other. The gallery opens under a button, draws the cards and
// hears what is asked of one; what happens to the files is the page's.

import { ICONS } from "./flow/icons.ts";
import { still } from "./flow/motion.ts";

export interface Item {
  id: string;
  title: string;
  /** When it last changed, in milliseconds */
  at: number;
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Picture {
  /** SVG elements, without words, and what they cover. Null when it cannot be drawn */
  drawing: { bounds: Box; marks: string } | null;
  /** What is said of it under the name */
  said: string;
}

/** What the page does for the gallery. `D` is what a drawing is made of */
export interface Files<D, T extends Item & D> {
  /** The files as they are by now, in the order of the cards */
  list(): readonly T[];
  /** The id of the open one */
  current(): string;
  /** The same for two that look the same */
  key(of: D): string;
  picture(of: D): Promise<Picture>;
  open(file: T): void;
  rename(file: T, title: string): void;
  /** The id of the copy */
  copy(file: T): string;
  remove(file: T): void;
}

/** Width to height of a card's drawing, and of an example's */
const CARD = 2;
const EXAMPLE = 1.5;

/** Room around a drawing, the least width that is shown, so a few shapes do not fill a card, and how
 *  much of a card a long drawing fills across */
const PAD = 30;
const LEAST = 640;
const ACROSS = 0.6;

/** The part of a drawing that is shown: all of it, or the beginning of one that would be too small */
export function crop(box: Box, ratio: number): Box & { cut: "right" | "bottom" | null } {
  const [w, h] = [box.w + 2 * PAD, box.h + 2 * PAD];
  const width = Math.min(w, Math.max(LEAST, (h / ACROSS) * ratio));
  const height = Math.min(h, Math.max(LEAST, w / ACROSS) / ratio);
  const cut = width < w ? "right" : height < h ? "bottom" : null;
  const seen = Math.max(LEAST, width, height * ratio);
  return {
    x: box.x - PAD - (cut === "right" ? 0 : (seen - w) / 2),
    y: box.y - PAD - (cut === "bottom" ? 0 : (seen / ratio - h) / 2),
    w: seen,
    h: seen / ratio,
    cut,
  };
}

/** When a file last changed, from now */
export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const [then, today] = [new Date(at), new Date(now)];
  const day = (d: Date, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
  if (day(then) === day(today)) return `${Math.floor(minutes / 60)} hr ago`;
  if (day(then) === day(today, 1)) return "Yesterday";
  return then.toLocaleDateString("en", { month: "short", day: "numeric", year: then.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

function sketch({ bounds, marks }: NonNullable<Picture["drawing"]>, ratio: number, fresh: boolean): string {
  const { x, y, w, h, cut } = crop(bounds, ratio);
  return `<svg class="sketch${cut ? ` is-${cut}` : ""}${fresh ? " is-new" : ""}" viewBox="${[x, y, w, h].map(Math.round).join(" ")}" aria-hidden="true">${marks}</svg>`;
}

/** The layout failed: it is tried again when the gallery opens */
const NOT_DRAWN: Picture = { drawing: null, said: "not drawn" };
interface Tile<D> {
  of: D;
  key: string;
  /** Fresh when it was not there before, and fades in */
  show(picture: Picture, fresh?: boolean): void;
}

/** The nearest card on the side of an arrow key. To the left and right it stays in the row */
function nearest(cards: readonly HTMLElement[], here: HTMLElement, [dx, dy]: readonly [number, number]): HTMLElement {
  const middle = (el: Element) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };
  const from = middle(here);
  const far = (el: Element) => {
    const { x, y } = middle(el);
    const [along, across] = [(x - from.x) * dx + (y - from.y) * dy, Math.abs((x - from.x) * dy) + Math.abs((y - from.y) * dx)];
    return along > 1 && !(dx && across > 1) ? along + 3 * across : Infinity;
  };
  return cards.reduce((best, el) => (far(el) < far(best) ? el : best), here);
}
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/** The button, the panel under it with the cards, and the page's messages, which may offer to undo
 *  what was done to a card */
interface Parts {
  button: HTMLElement;
  panel: HTMLElement;
  toast: HTMLElement;
}

export class Gallery<D, T extends Item & D> {
  private readonly parts: Parts;
  private readonly cards: HTMLElement;
  private readonly files: Files<D, T>;
  private readonly examples: Tile<D>[];
  private tiles: Tile<D>[] = [];
  private pictures = new Map<string, Picture>();
  private drawing = false;

  constructor(parts: Parts, examples: readonly (readonly [HTMLElement, D])[], files: Files<D, T>) {
    this.parts = parts;
    this.cards = parts.panel.querySelector(".cards")!;
    this.files = files;
    this.examples = examples.map(([button, of]) => this.tile(of, button.querySelector(".pic")!, EXAMPLE));
    const { button, panel, toast } = parts;
    button.addEventListener("click", (e) => {
      if (!panel.hidden) return this.close();
      panel.hidden = false;
      button.setAttribute("aria-expanded", "true");
      this.show();
      // The keys are for the gallery from here on. Only the keyboard sees where it is
      (e.detail === 0 ? this.card(files.current()) : panel).focus();
    });
    const leave = (e: Event) => {
      if (!panel.hidden && ![panel, button, toast].some((el) => el.contains(e.target as Node))) this.close();
    };
    document.addEventListener("pointerdown", leave, true);
    document.addEventListener("focusin", leave);
    window.addEventListener("keydown", (e) => this.press(e), true);
  }

  close(focus = false): void {
    this.parts.panel.hidden = true;
    this.parts.button.setAttribute("aria-expanded", "false");
    if (focus) this.parts.button.focus();
  }

  /** The gallery lies over the page: no key is for what is behind it, and undo is for what was done in it */
  private press(e: KeyboardEvent): void {
    const { panel, toast } = this.parts;
    if (panel.hidden || (e.target as Element).matches("input.card-name")) return;
    e.stopPropagation();
    const active = document.activeElement;
    if (e.key === "Escape") this.close(true);
    else if (ARROWS[e.key]) {
      const cards = [...panel.querySelectorAll<HTMLElement>(".card-open, .examples button")];
      const here = cards.find((c) => c === active || (active !== null && c.parentElement!.matches(".card") && c.parentElement!.contains(active)));
      (here ? nearest(cards, here, ARROWS[e.key]) : this.card(this.files.current())).focus();
    } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
      if (!toast.hidden) toast.querySelector("button")?.click();
    } else if (e.key !== "Backspace") return; // to some browsers that key means the page before this one
    e.preventDefault();
  }

  /** The files as they are by now, after the card that makes a new one. The one of `id` is gone to */
  show(id?: string): void {
    if (this.parts.panel.hidden) return;
    const cards = () => [...this.cards.querySelectorAll<HTMLElement>("[data-file]")];
    // What the keyboard does lands at once
    const keyed = document.activeElement?.matches(":focus-visible");
    const before = new Map(cards().map((c) => [c.dataset.file, c.getBoundingClientRect()]));
    this.tiles = [...this.examples];
    const current = this.files.current();
    this.cards.replaceChildren(this.cards.firstElementChild!, ...this.files.list().map((f) => this.make(f, f.id === current)));
    const used = new Set(this.tiles.map((t) => t.key));
    this.pictures = new Map([...this.pictures].filter(([key, picture]) => used.has(key) && picture !== NOT_DRAWN));
    for (const t of this.tiles) if (this.pictures.has(t.key)) t.show(this.pictures.get(t.key)!);
    if (!keyed && !still()) {
      for (const c of cards()) {
        const [was, is] = [before.get(c.dataset.file), c.getBoundingClientRect()];
        // Without a width the gallery was closed
        if (was?.width && (was.x !== is.x || was.y !== is.y)) c.animate([{ transform: `translate(${was.x - is.x}px, ${was.y - is.y}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
      }
    }
    if (id !== undefined) this.card(id).focus();
    void this.draw();
  }

  /** The card of a file, or the one that makes a new file */
  private card(id: string | undefined): HTMLElement {
    const card = [...this.cards.children].find((c) => (c as HTMLElement).dataset.file === id) ?? this.cards.firstElementChild!;
    return card.querySelector<HTMLElement>(".card-open")!;
  }

  private tile(of: D, pic: HTMLElement, ratio: number, told?: (picture: Picture) => void): Tile<D> {
    return { of, key: this.files.key(of), show: (picture, fresh = false) => {
      pic.innerHTML = picture.drawing ? sketch(picture.drawing, ratio, fresh) : "";
      told?.(picture);
    } };
  }

  private make(file: T, current: boolean): HTMLElement {
    const card = document.createElement("li");
    card.className = "card";
    card.dataset.file = file.id;
    const act = (what: string, label: string, icon: string) => `<button type="button" data-do="${what}" aria-label="${label}" title="${label}">${icon}</button>`;
    card.innerHTML = `<button type="button" class="card-open"><span class="pic"></span></button><span class="card-name"></span><span class="card-sub"></span><span class="card-acts">${act("rename", "Rename", ICONS.rename)}${act("copy", "Duplicate", ICONS.copy)}${act("remove", "Delete", ICONS.remove)}</span>`;
    const [open, name, sub, acts] = [...card.children] as HTMLElement[];
    name.id = `card-${file.id}`;
    name.textContent = open.title = file.title;
    open.setAttribute("aria-labelledby", name.id);
    for (const b of acts.children) b.setAttribute("aria-describedby", name.id);
    if (current) open.setAttribute("aria-current", "true");
    const when = ago(file.at, Date.now());
    sub.textContent = when;
    this.tiles.push(this.tile(file, open.querySelector(".pic")!, CARD, ({ said }) => (sub.textContent = `${when}, ${said}`)));
    open.addEventListener("click", () => {
      this.close();
      this.files.open(file);
    });
    acts.addEventListener("click", (e) => {
      const what = (e.target as Element).closest<HTMLElement>("[data-do]")?.dataset.do;
      if (what === "rename") return this.rename(file, name, open);
      // Another card has come under the pointer: the second click of two was not meant for it
      if (e.detail > 1) return;
      if (what === "copy") this.show(this.files.copy(file));
      if (what === "remove") {
        const next = (card.nextElementSibling ?? card.previousElementSibling) as HTMLElement;
        this.files.remove(file);
        this.show(next.dataset.file ?? "");
      }
    });
    return card;
  }

  /** The name turns into a field in its place. It is kept as it is typed: the gallery may close at any time */
  private rename(file: T, name: HTMLElement, open: HTMLElement): void {
    const before = file.title;
    const input = document.createElement("input");
    input.className = "card-name";
    input.maxLength = 120;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = before;
    input.setAttribute("aria-label", "Name");
    const title = (text: string) => this.files.rename(file, (file.title = text));
    let writing = true;
    const end = () => {
      if (!writing) return;
      writing = false;
      name.textContent = open.title = file.title;
      input.replaceWith(name);
    };
    input.addEventListener("input", () => title(input.value.trim() || before));
    input.addEventListener("blur", end);
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
      e.preventDefault();
      if (e.key === "Escape" && file.title !== before) title(before);
      end();
      open.focus();
    });
    name.replaceWith(input);
    input.focus();
    input.select();
  }

  /** One drawing after the other, so the gallery opens at once however much is in it */
  private async draw(): Promise<void> {
    if (this.drawing) return;
    this.drawing = true;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve));
      const next = this.tiles.find((t) => !this.pictures.has(t.key));
      if (!next || this.parts.panel.hidden) break;
      const picture = await this.files.picture(next.of).catch(() => NOT_DRAWN);
      this.pictures.set(next.key, picture);
      for (const t of this.tiles) if (t.key === next.key) t.show(picture, true);
    }
    this.drawing = false;
  }
}
