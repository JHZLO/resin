// What the playground keeps in this browser, as cards that each have a small drawing: the documents of
// the one page, the flowcharts of the other. The gallery draws the cards and hears what is asked of
// one; what happens to the files is the page's. The files of the other page are there to be opened.
// kinds.ts shows and hides it.

import { ICONS } from "./flow/icons.ts";
import { still } from "./flow/motion.ts";
import { currentLanguage } from "../src/language.ts";
import { t } from "./words/common.ts";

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

/** What a drawing is made from, `D`, and how */
interface Drawings<D> {
  /** The same for two that look the same */
  key(of: D): string;
  picture(of: D): Promise<Picture>;
}
/** What the page does for the gallery of its own files */
interface OwnFiles<D, T extends Item & D> extends Drawings<D> {
  /** The files as they are by now, in the order of the cards */
  list(): readonly T[];
  /** The id of the open one */
  current(): string;
  open(file: T): void;
  rename(file: T, title: string): void;
  /** The id of the copy */
  copy(file: T): string;
  remove(file: T): void;
}
/** The files of the other page: a card leads there */
interface OtherFiles<D, T extends Item & D> extends Drawings<D> {
  load(): Promise<readonly T[]>;
  href(file: T): string;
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

const day = (d: Date, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
const date = (then: Date, today: Date) => then.toLocaleDateString(currentLanguage(), { month: "short", day: "numeric", year: then.getFullYear() === today.getFullYear() ? undefined : "numeric" });

/** When a file last changed, from now */
export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return t("Just now");
  if (minutes < 60) return t("{n} min ago", { n: minutes });
  const [then, today] = [new Date(at), new Date(now)];
  if (day(then) === day(today)) return t("{n} hr ago", { n: Math.floor(minutes / 60) });
  if (day(then) === day(today, 1)) return t("Yesterday");
  return date(then, today);
}

export function versionTime(at: number, now: number): string {
  const [then, today] = [new Date(at), new Date(now)];
  const when = day(then) === day(today) ? t("Today") : day(then) === day(today, 1) ? t("Yesterday") : date(then, today);
  return `${when} ${then.toLocaleTimeString(currentLanguage(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
}

function sketch({ bounds, marks }: NonNullable<Picture["drawing"]>, ratio: number, fresh: boolean): string {
  const { x, y, w, h, cut } = crop(bounds, ratio);
  return `<svg class="sketch${cut ? ` is-${cut}` : ""}${fresh ? " is-new" : ""}" viewBox="${[x, y, w, h].map(Math.round).join(" ")}" aria-hidden="true">${marks}</svg>`;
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

/** The layout failed: it is tried again when the gallery opens */
const NOT_DRAWN: Picture = { drawing: null, said: t("not drawn") };
interface Tile<D> {
  of: D;
  key: string;
  /** Fresh when it was not there before, and fades in */
  show(picture: Picture, fresh?: boolean): void;
}

export class Gallery<D, T extends Item & D> {
  readonly panel: HTMLElement;
  private readonly cards: HTMLElement;
  private readonly files: OwnFiles<D, T> | OtherFiles<D, T>;
  private readonly examples: Tile<D>[];
  private tiles: Tile<D>[] = [];
  private pictures = new Map<string, Picture>();
  private drawing = false;

  /** `examples`: what the examples under the cards are, in their order */
  constructor(panel: HTMLElement, examples: readonly D[], files: OwnFiles<D, T> | OtherFiles<D, T>) {
    this.panel = panel;
    this.cards = panel.querySelector(".cards")!;
    this.files = files;
    const pics = panel.querySelectorAll<HTMLElement>(".examples .pic");
    this.examples = examples.map((of, i) => this.tile(of, pics[i], EXAMPLE));
  }

  /** To the card of the open file */
  focus(): void {
    if (this.panel.querySelector(".history-bar:not([hidden])")) {
      const first = this.cards.querySelector<HTMLElement>("[data-file] .card-open");
      return (first ?? this.panel.querySelector<HTMLElement>("#back-to-files")!).focus();
    }
    this.card("load" in this.files ? undefined : this.files.current()).focus();
  }

  step(way: readonly [number, number]): void {
    const active = document.activeElement;
    const cards = [...this.panel.querySelectorAll<HTMLElement>(".card-open, .examples :is(button, a)")].filter((c) => c.getClientRects().length);
    const here = cards.find((c) => c === active || (active !== null && c.parentElement!.matches(".card") && c.parentElement!.contains(active)));
    if (here) nearest(cards, here, way).focus();
    else this.focus();
  }

  /** The files as they are by now. The one of `id` is gone to */
  show(id?: string): void {
    if (!("load" in this.files)) return this.fill(this.files.list(), id);
    void this.files.load().catch(() => []).then((files) => this.fill(files));
  }

  versions(files: readonly T[], restore: (file: T) => void): void {
    this.fill(files, undefined, restore);
    if (!files.length) {
      const empty = document.createElement("li");
      empty.className = "history-empty";
      empty.textContent = t("Earlier versions will appear here as you edit.");
      this.cards.append(empty);
    }
    this.focus();
  }

  private fill(files: readonly T[], id?: string, restore?: (file: T) => void): void {
    if (this.panel.hidden) return;
    const bar = this.panel.querySelector<HTMLElement>(".history-bar");
    if (bar) {
      bar.hidden = !restore;
      this.panel.querySelector<HTMLElement>(".cards + .examples")!.hidden = !!restore;
      (this.cards.firstElementChild as HTMLElement).hidden = !!restore;
      if (restore) this.panel.setAttribute("aria-labelledby", "history-title");
      else this.panel.removeAttribute("aria-labelledby");
    }
    // What is done to a card is not another arrival of the others
    if (id !== undefined || restore) this.panel.classList.remove("is-arriving");
    const cards = () => [...this.cards.querySelectorAll<HTMLElement>("[data-file]")];
    // What the keyboard does lands at once
    const keyed = document.activeElement?.matches(":focus-visible");
    const before = new Map(cards().map((c) => [c.dataset.file, c.getBoundingClientRect()]));
    this.tiles = restore ? [] : [...this.examples];
    this.cards.replaceChildren(this.cards.firstElementChild!, ...files.map((f, i) => this.make(f, i + 1, restore)));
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

  /** The card at a place in the list: the further back, the later it arrives */
  private make(file: T, place: number, restore?: (file: T) => void): HTMLElement {
    const { files } = this;
    const card = document.createElement("li");
    card.className = "card";
    card.dataset.file = file.id;
    card.style.setProperty("--i", String(place));
    if ("load" in files) {
      card.innerHTML = `<a class="card-open" draggable="false"><span class="pic"></span></a><span class="card-name"></span><span class="card-sub"></span>`;
      (this.label(card, file)[0] as HTMLAnchorElement).href = files.href(file);
      return card;
    }
    const act = (what: string, label: string, icon: string) => `<button type="button" data-do="${what}" aria-label="${label}" title="${label}">${icon}</button>`;
    const actions = restore ? "" : `<span class="card-acts">${act("rename", t("Rename"), ICONS.rename)}${act("copy", t("Duplicate"), ICONS.copy)}${act("remove", t("Delete"), ICONS.remove)}</span>`;
    card.innerHTML = `<button type="button" class="card-open"><span class="pic"></span></button><span class="card-name"></span><span class="card-sub"></span>${actions}`;
    const [open, name, sub, acts] = this.label(card, file, !!restore);
    if (restore) {
      open.title = t("Restore {title}", { title: file.title });
      sub.id = `detail-${file.id}`;
      open.setAttribute("aria-describedby", sub.id);
      open.addEventListener("click", () => restore(file));
      return card;
    }
    for (const b of acts.children) b.setAttribute("aria-describedby", name.id);
    if (file.id === files.current()) open.setAttribute("aria-current", "true");
    open.addEventListener("click", () => files.open(file));
    acts.addEventListener("click", (e) => {
      const what = (e.target as Element).closest<HTMLElement>("[data-do]")?.dataset.do;
      if (what === "rename") return this.rename(files, file, open, name);
      // Another card has come under the pointer: the second click of two was not meant for it
      if (e.detail > 1) return;
      if (what === "copy") this.show(files.copy(file));
      if (what === "remove") {
        const next = (card.nextElementSibling ?? card.previousElementSibling) as HTMLElement;
        files.remove(file);
        this.show(next.dataset.file ?? "");
      }
    });
    return card;
  }

  /** What is on a card, and what it says of its file */
  private label(card: HTMLElement, file: T, version = false): HTMLElement[] {
    const parts = [...card.children] as HTMLElement[];
    const [open, name, sub] = parts;
    name.id = `card-${file.id}`;
    name.textContent = open.title = file.title;
    open.setAttribute("aria-labelledby", name.id);
    const when = version ? "" : ago(file.at, Date.now());
    sub.textContent = when;
    this.tiles.push(this.tile(file, open.querySelector(".pic")!, CARD, ({ said }) => (sub.textContent = when ? when + t(", ") + said : said)));
    return parts;
  }

  renameCurrent(button: HTMLElement): void {
    const { files } = this;
    if ("load" in files) return;
    const file = files.list().find((f) => f.id === files.current());
    if (file) this.rename(files, file, button);
  }

  /** The name turns into a field in its place. It is kept as it is typed: the gallery may close at any time */
  private rename(files: OwnFiles<D, T>, file: T, open: HTMLElement, name?: HTMLElement): void {
    const before = file.title;
    const input = document.createElement("input");
    input.className = "card-name";
    input.maxLength = 120;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = before;
    input.setAttribute("aria-label", t("Name"));
    const title = (text: string) => files.rename(file, (file.title = text));
    let writing = true;
    const end = () => {
      if (!writing) return;
      writing = false;
      if (name) {
        name.textContent = open.title = file.title;
        input.replaceWith(name);
      } else input.remove();
    };
    input.addEventListener("input", () => title(input.value.trim() || before));
    input.addEventListener("blur", end);
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229 || (e.key !== "Enter" && e.key !== "Escape")) return;
      e.preventDefault();
      if (e.key === "Escape" && file.title !== before) title(before);
      end();
      open.focus();
    });
    if (name) name.replaceWith(input);
    else open.before(input);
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
      if (!next || this.panel.hidden) break;
      const picture = await this.files.picture(next.of).catch(() => NOT_DRAWN);
      this.pictures.set(next.key, picture);
      for (const t of this.tiles) if (t.key === next.key) t.show(picture, true);
    }
    this.drawing = false;
  }
}
