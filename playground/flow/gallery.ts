// The flowcharts of this browser as cards, each with a small drawing of itself. The gallery draws them
// and hears what is asked of a card; what happens to the files is the page's (main.ts).

import { layoutFlow, placeFlow } from "../../src/flow/geometry.ts";
import { type FlowRect, type FlowScene, compileFlow } from "../../src/flow/index.ts";
import { viewScene } from "../../src/flow/scene.ts";
import { linePath, outline } from "../../src/flow/svg.ts";
import { RenderClient } from "../render-client.ts";
import type { FlowFile } from "./documents.ts";
import { ICONS } from "./icons.ts";
import { still } from "./motion.ts";

export interface GalleryEvents {
  open(file: FlowFile): void;
  rename(file: FlowFile, title: string): void;
  /** The copy, once it is in the gallery */
  copy(file: FlowFile): FlowFile;
  remove(file: FlowFile): void;
}

/** Width to height of a card's drawing, and of an example's */
const CARD = 2;
const EXAMPLE = 1.5;

/** Room around a flowchart, the least width that is shown, so a few shapes do not fill a card, and how
 *  much of a card a long flowchart fills across */
const PAD = 30;
const LEAST = 640;
const ACROSS = 0.6;

/** The part of a drawing that is shown: all of it, or the beginning of one that would be too small */
export function crop(box: FlowRect, ratio: number): FlowRect & { cut: "right" | "bottom" | null } {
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

/** A flowchart without its words */
function sketch(scene: FlowScene, ratio: number, fresh: boolean): string {
  const { x, y, w, h, cut } = crop(scene.bounds, ratio);
  const is = (...names: (string | null)[]) => names.filter(Boolean).map((n) => ` is-${n}`).join("");
  return `<svg class="sketch${is(cut, fresh ? "new" : null)}" viewBox="${[x, y, w, h].map(Math.round).join(" ")}" aria-hidden="true">${[
    ...scene.areas.map((a) => `<rect class="sk-area" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" rx="16"/>`),
    ...scene.lines.map((l) => `<path class="sk-line${is(l.hue)}" d="${linePath(l.points)}"/>`),
    ...scene.shapes.map((s) => `<path class="sk-shape${is(s.kind, s.change)}" transform="translate(${s.x} ${s.y})" d="${outline(s.kind, s.w, s.h)}"/>`),
  ].join("")}</svg>`;
}

type Drawn = Pick<FlowFile, "source" | "direction" | "view">;
interface Picture {
  /** Null when it cannot be drawn */
  scene: FlowScene | null;
  /** What is said of it under the name */
  said: string;
}
/** The layout failed: it is tried again when the gallery opens */
const NOT_DRAWN: Picture = { scene: null, said: "not drawn" };
interface Tile {
  of: Drawn;
  key: string;
  /** Fresh when it was not there before, and fades in */
  show(picture: Picture, fresh?: boolean): void;
}
const keyOf = ({ source, direction, view }: Drawn): string => JSON.stringify([source, direction, view]);

/** The arrow keys go to the nearest card on that side, and to the left and right stay in the row */
export function walkCards(items: readonly HTMLElement[], e: KeyboardEvent): boolean {
  const [dx, dy] = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key] ?? [0, 0];
  if (!dx && !dy) return false;
  const middle = (el: Element) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };
  const cards = items.filter((el) => el.matches(".card-open, .examples button"));
  const here = document.activeElement?.closest(".card")?.querySelector(".card-open") ?? document.activeElement ?? cards[0];
  const from = middle(here);
  const far = (el: Element) => {
    const { x, y } = middle(el);
    const [along, across] = [(x - from.x) * dx + (y - from.y) * dy, Math.abs((x - from.x) * dy) + Math.abs((y - from.y) * dx)];
    return along > 1 && !(dx && across > 1) ? along + 3 * across : Infinity;
  };
  const next = cards.reduce((best, el) => (far(el) < far(best) ? el : best), cards[0]);
  if (far(next) < Infinity) next.focus();
  return true;
}

export class Gallery {
  private readonly list: HTMLElement;
  private readonly on: GalleryEvents;
  private readonly examples: Tile[];
  private tiles: Tile[] = [];
  private pictures = new Map<string, Picture>();
  /** Apart from the board's, which would call off a layout that is under way here */
  private readonly client = new RenderClient();
  private drawing = false;

  constructor(list: HTMLElement, examples: readonly (readonly [HTMLElement, string])[], on: GalleryEvents) {
    this.list = list;
    this.on = on;
    this.examples = examples.map(([button, source]) => this.tile({ source, direction: "right" }, button.querySelector(".pic")!, EXAMPLE));
  }

  /** The files, after the card that makes a new one */
  show(files: readonly FlowFile[], open: FlowFile): void {
    const cards = () => [...this.list.querySelectorAll<HTMLElement>("[data-file]")];
    // What the keyboard does lands at once
    const keyed = document.activeElement?.matches(":focus-visible");
    const before = new Map(cards().map((c) => [c.dataset.file, c.getBoundingClientRect()]));
    this.tiles = [...this.examples];
    this.list.replaceChildren(this.list.firstElementChild!, ...files.map((f) => this.card(f, f.id === open.id)));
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
    void this.draw();
  }

  private tile(of: Drawn, pic: HTMLElement, ratio: number, told?: (picture: Picture) => void): Tile {
    return { of, key: keyOf(of), show: (picture, fresh = false) => {
      pic.innerHTML = picture.scene ? sketch(picture.scene, ratio, fresh) : "";
      told?.(picture);
    } };
  }

  private card(file: FlowFile, current: boolean): HTMLElement {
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
    open.addEventListener("click", () => this.on.open(file));
    acts.addEventListener("click", (e) => {
      const what = (e.target as Element).closest<HTMLElement>("[data-do]")?.dataset.do;
      if (what === "rename") return this.rename(file, name, open);
      // Another card has come under the pointer: the second click of two was not meant for it
      if (e.detail > 1) return;
      if (what === "copy") this.focus(this.on.copy(file).id);
      if (what === "remove") {
        const next = (card.nextElementSibling ?? card.previousElementSibling) as HTMLElement | null;
        this.on.remove(file);
        this.focus(next?.dataset.file);
      }
    });
    return card;
  }

  /** The card of a file, or the one that makes a new file */
  focus(id: string | undefined): void {
    const card = [...this.list.children].find((c) => (c as HTMLElement).dataset.file === id) ?? this.list.firstElementChild;
    card?.querySelector<HTMLElement>(".card-open")?.focus();
  }

  /** The name turns into a field in its place. It is kept as it is typed: the gallery may close at any time */
  private rename(file: FlowFile, name: HTMLElement, open: HTMLElement): void {
    const before = file.title;
    const input = document.createElement("input");
    input.className = "card-name";
    input.maxLength = 120;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = before;
    input.setAttribute("aria-label", "Name");
    let writing = true;
    const end = () => {
      if (!writing) return;
      writing = false;
      name.textContent = open.title = file.title;
      input.replaceWith(name);
    };
    input.addEventListener("input", () => this.on.rename(file, input.value.trim() || before));
    input.addEventListener("blur", end);
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
      e.preventDefault();
      if (e.key === "Escape" && file.title !== before) this.on.rename(file, before);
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
      if (!next || !this.list.offsetParent) break;
      const picture = await this.picture(next.of).catch(() => NOT_DRAWN);
      this.pictures.set(next.key, picture);
      for (const t of this.tiles) if (t.key === next.key) t.show(picture, true);
    }
    this.drawing = false;
  }

  private async picture({ source, direction, view }: Drawn): Promise<Picture> {
    const { model, doc } = compileFlow(source);
    if (!model) return { scene: null, said: "has an error" };
    const at = model.placed || !model.shapes.length ? placeFlow(model, direction) : await this.client.run((elk) => layoutFlow(model, elk, direction));
    const shapes = new Set(doc.nodes.map((n) => n.name.text)).size;
    return { scene: viewScene(model, at, direction, view ?? "changes"), said: shapes === 0 ? "empty" : shapes === 1 ? "1 shape" : `${shapes} shapes` };
  }
}
