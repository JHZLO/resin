// The diagram viewport: pan and zoom over the rendered SVG, and click-to-focus.
//
// Pan and zoom move a CSS transform on a wrapper, so the SVG stays vector-sharp at any scale.
// The wheel zooms around the pointer, dragging pans, double-click fits. A drag that starts where the
// page lets a card be moved (a card's header, on the canvas) moves the card instead. A press that does
// not move is a tap: it is handed to the focus logic, which is why focus does not listen for clicks
// itself (pointer capture during a drag would send those clicks to the viewport anyway).

import { GRID_STEP } from "../src/svg.ts";

const MIN = 0.1;
const MAX = 4;
/** Movement in CSS pixels before a press becomes a drag */
const DRAG_THRESHOLD = 4;
/** How long an animated pan or zoom takes (zoom buttons, fit, bringing a table into view) */
export const MOVE_MS = 200;

/** Moving a card by dragging it, for a page that lets the cards be moved */
export interface CardDrag {
  /** A drag starts on `target`: true when it moves a card, false to pan */
  start(target: Element): boolean;
  /** How far the pointer has gone since the press, in the drawing's units */
  move(dx: number, dy: number): void;
  end(): void;
}

export class PanZoom {
  scale = 1;
  x = 0;
  y = 0;
  readonly viewport: HTMLElement;
  private readonly content: HTMLElement;
  private readonly onChange: (animate: boolean) => void;
  private readonly onTap: (target: Element, x: number, y: number) => void;
  private width = 0;
  private height = 0;
  /** Where the drawing starts, for one that is not drawn from its own top left corner */
  private left = 0;
  private top = 0;
  /** Room `fit` keeps free around the drawing, for what a page floats over the canvas */
  inset = { top: 24, right: 24, bottom: 24, left: 24 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; scale: number; x: number; y: number } | null = null;
  private press: { x: number; y: number; target: Element; dragged: boolean } | null = null;
  /** The drag moves a card */
  private moving = false;
  private readonly drag: CardDrag | null;
  /** Still fitted: keep fitting when the viewport resizes, until the user pans or zooms */
  private auto = true;
  private readonly abort = new AbortController();
  private readonly resizes: ResizeObserver;

  constructor(
    viewport: HTMLElement,
    content: HTMLElement,
    onChange: (animate: boolean) => void,
    onTap: (target: Element, x: number, y: number) => void,
    drag?: CardDrag,
  ) {
    this.viewport = viewport;
    this.content = content;
    this.onChange = onChange;
    this.onTap = onTap;
    this.drag = drag ?? null;
    const signal = this.abort.signal;
    viewport.addEventListener("wheel", (e) => this.wheel(e), { passive: false, signal });
    viewport.addEventListener("pointerdown", (e) => this.down(e), { signal });
    viewport.addEventListener("pointermove", (e) => this.move(e), { signal });
    viewport.addEventListener("pointerup", (e) => this.up(e), { signal });
    viewport.addEventListener("pointercancel", (e) => this.up(e, true), { signal });
    viewport.addEventListener("lostpointercapture", (e) => this.up(e, true), { signal });
    viewport.addEventListener("dblclick", (e) => {
      if (!isControl(e.target)) this.fit(true);
    }, { signal });
    this.resizes = new ResizeObserver(() => {
      if (this.auto) this.fit();
    });
    this.resizes.observe(viewport);
  }

  /** Stop listening to the viewport, for a page that removes the view */
  destroy(): void {
    this.abort.abort();
    this.resizes.disconnect();
  }

  /** Nobody has panned or zoomed since the drawing was last fitted */
  get fitted(): boolean {
    return this.auto;
  }

  /** The natural size of the current drawing, and its top left corner */
  setSize(width: number, height: number, left = 0, top = 0): void {
    this.width = width;
    this.height = height;
    this.left = left;
    this.top = top;
  }

  fit(animate = false): void {
    const vw = this.viewport.clientWidth;
    const vh = this.viewport.clientHeight;
    // Hidden (another tab) or empty: fit as soon as there is room; the resize observer calls back
    this.auto = true;
    if (!this.width || !this.height || !vw || !vh) return;
    this.scale = this.scaleFor(this.width, this.height);
    const { top, right, bottom, left } = this.inset;
    this.x = left + (vw - left - right - this.width * this.scale) / 2 - this.left * this.scale;
    this.y = top + (vh - top - bottom - this.height * this.scale) / 2 - this.top * this.scale;
    this.apply(animate);
  }

  /** Put the view somewhere on the way to where it fits, for a page that moves it in step with the drawing */
  put(x: number, y: number, scale: number): void {
    [this.x, this.y, this.scale] = [x, y, scale];
    this.apply();
  }

  /** Zoom by a factor around a point in viewport coordinates (the center by default) */
  zoomBy(factor: number, px = this.viewport.clientWidth / 2, py = this.viewport.clientHeight / 2, animate = false): void {
    this.auto = false;
    const next = this.clamp(this.scale * factor);
    const k = next / this.scale;
    this.x = px - (px - this.x) * k;
    this.y = py - (py - this.y) * k;
    this.scale = next;
    this.apply(animate);
  }

  actualSize(animate = true): void {
    this.zoomBy(1 / this.scale, undefined, undefined, animate);
  }

  /** Bring a point of the drawing to the middle of what is visible, leaving `right` pixels covered */
  centerOn(cx: number, cy: number, right = 0, animate = true): void {
    this.auto = false;
    this.x = (this.viewport.clientWidth - right) / 2 - cx * this.scale;
    this.y = this.viewport.clientHeight / 2 - cy * this.scale;
    this.apply(animate);
  }

  /** The scale at which a drawing of this size fits */
  scaleFor(width: number, height: number): number {
    if (!width || !height) return MIN;
    const { top, right, bottom, left } = this.inset;
    return Math.min(Math.max(1, this.viewport.clientWidth - left - right) / width, Math.max(1, this.viewport.clientHeight - top - bottom) / height, 1.25);
  }

  /** Large drawings can need less than ten percent; later zooms must not jump back to that limit */
  private clamp(scale: number): number {
    return Math.min(MAX, Math.max(Math.min(MIN, this.scaleFor(this.width, this.height)), scale));
  }

  private apply(animate = false): void {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The page's --ease-out. The dot grid under the drawing runs the same curve (canvas.ts)
    this.content.style.transition = animate && !reduce ? `transform ${MOVE_MS}ms cubic-bezier(0.23, 1, 0.32, 1)` : "none";
    this.content.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.scale})`;
    this.onChange(animate && !reduce);
  }

  private local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.viewport.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private wheel(e: WheelEvent): void {
    if (isControl(e.target)) return;
    e.preventDefault();
    // Line and page deltas (some mice) become pixels; one event never zooms more than about 20%
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.viewport.clientHeight : 1;
    const delta = Math.max(-120, Math.min(120, e.deltaY * unit));
    const p = this.local(e);
    // A trackpad pinch arrives as a wheel event with ctrlKey and small deltas
    this.zoomBy(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0 || isControl(e.target)) return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 1) this.press = { ...p, target: e.target as Element, dragged: false };
    if (this.pointers.size === 2) {
      this.stopMoving();
      this.startPinch();
      if (this.press) this.press.dragged = true;
    }
    this.viewport.setPointerCapture(e.pointerId);
  }

  private move(e: PointerEvent): void {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const p = this.local(e);
    if (this.pinch && this.pointers.size >= 2) {
      this.pointers.set(e.pointerId, p);
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      this.auto = false;
      this.scale = this.clamp(this.pinch.scale * (Math.max(1, dist) / this.pinch.dist));
      // Keep the original drawing point under the moving midpoint, so a pinch also pans
      this.x = (a.x + b.x) / 2 - this.pinch.x * this.scale;
      this.y = (a.y + b.y) / 2 - this.pinch.y * this.scale;
      this.apply();
      return;
    }
    if (this.press && !this.press.dragged) {
      if (Math.hypot(p.x - this.press.x, p.y - this.press.y) < DRAG_THRESHOLD) return;
      this.press.dragged = true;
      this.moving = this.drag?.start(this.press.target) ?? false;
      this.viewport.classList.add(this.moving ? "is-moving" : "is-panning");
    }
    this.pointers.set(e.pointerId, p);
    // A moved card stays under the pointer: it goes as far as the pointer has since the press
    if (this.moving && this.press) {
      this.drag!.move((p.x - this.press.x) / this.scale, (p.y - this.press.y) / this.scale);
      return;
    }
    this.auto = false;
    this.x += p.x - prev.x;
    this.y += p.y - prev.y;
    this.apply();
  }

  private up(e: PointerEvent, cancelled = false): void {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.pointers.size >= 2) this.startPinch();
    else this.pinch = null;
    if (this.pointers.size === 0) {
      this.stopMoving();
      this.viewport.classList.remove("is-panning");
      const press = this.press;
      this.press = null;
      if (press && !press.dragged && !cancelled) this.onTap(press.target, press.x, press.y);
    }
  }

  private stopMoving(): void {
    if (!this.moving) return;
    this.moving = false;
    this.viewport.classList.remove("is-moving");
    this.drag!.end();
  }

  /** Rebase when a finger leaves, without moving the drawing or admitting a third finger as a drag */
  private startPinch(): void {
    const [a, b] = [...this.pointers.values()];
    this.pinch = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      scale: this.scale,
      x: ((a.x + b.x) / 2 - this.x) / this.scale,
      y: ((a.y + b.y) / 2 - this.y) / this.scale,
    };
  }
}

/** The dot grid under a drawing, where the SVG's own pattern would put it: a dot at the drawing's
 *  origin and every GRID_STEP units after it. A view zoomed far out keeps every fifth dot, so the
 *  grid stays a grid instead of a haze. An animated move runs the same curve as the drawing */
export function placeGrid(view: PanZoom, animate: boolean): void {
  const step = GRID_STEP * view.scale;
  const size = step < 10 ? step * 5 : step;
  const style = view.viewport.style;
  style.setProperty("--rz-grid-ms", animate ? `${MOVE_MS}ms` : "0ms");
  style.setProperty("--rz-grid-size", `${size}px`);
  style.setProperty("--rz-grid-x", `${view.x - size / 2}px`);
  style.setProperty("--rz-grid-y", `${view.y - size / 2}px`);
}

/** Buttons and other controls floating over the canvas handle their own events */
const isControl = (target: EventTarget | null): boolean => target instanceof Element && target.closest("button, a, input, select, label") !== null;

export interface Focus {
  /** Focus a table and the tables it is related to */
  table(name: string): void;
  /** Focus a column: its relations when it has any, otherwise its table. The row itself is marked */
  row(table: string, column: string): void;
  clear(): void;
}

/** Focus keeps the chosen table or relation and fades everything else, so it is shown by dimming
 *  rather than by color */
export function createFocus(svg: SVGSVGElement): Focus {
  const tables = new Map<string, SVGElement[]>();
  const rows = new Map<string, SVGElement>();
  const byTable = new Map<string, Set<SVGGElement>>();
  const byRow = new Map<string, Set<SVGGElement>>();
  const endpoints = new Map<SVGGElement, [string, string][]>();
  const key = (table: string, column: string) => JSON.stringify([table, column]);
  for (const part of svg.querySelectorAll<SVGElement>("[data-t]")) {
    const name = part.dataset.t!;
    const parts = tables.get(name) ?? [];
    parts.push(part); tables.set(name, parts);
  }
  for (const table of svg.querySelectorAll<SVGGElement>(".rz-t"))
    for (const row of table.querySelectorAll<SVGElement>(".rz-c")) rows.set(key(table.dataset.t!, row.dataset.c!), row);
  const add = (index: Map<string, Set<SVGGElement>>, name: string, relation: SVGGElement) => {
    const matches = index.get(name) ?? new Set<SVGGElement>();
    matches.add(relation); index.set(name, matches);
  };
  for (const relation of svg.querySelectorAll<SVGGElement>(".rz-r")) {
    const points: [string, string][] = [];
    for (const side of ["a", "b"] as const) {
      const table = relation.dataset[side]!;
      const columns: string[] = relation.dataset[`${side}cs`] ? JSON.parse(relation.dataset[`${side}cs`]!) : [relation.dataset[`${side}c`]!];
      add(byTable, table, relation);
      for (const column of columns) { points.push([table, column]); add(byRow, key(table, column), relation); }
    }
    endpoints.set(relation, points);
  }
  let active = new Set<SVGElement>();
  const apply = (next: Set<SVGElement>, focused: boolean) => {
    if (focused) svg.classList.add("is-focus"); else svg.classList.remove("is-focus");
    for (const el of active) if (!next.has(el)) el.classList.remove("is-on");
    for (const el of next) if (!active.has(el)) el.classList.add("is-on");
    active = next;
  };
  const markTable = (next: Set<SVGElement>, table: string) => { for (const el of tables.get(table) ?? []) next.add(el); };
  const select = (table: string, column?: string) => {
    if (!tables.has(table)) return apply(new Set(), false);
    const next = new Set<SVGElement>();
    const hits = column === undefined ? undefined : byRow.get(key(table, column));
    for (const relation of hits ?? byTable.get(table) ?? []) {
      next.add(relation);
      for (const [name, col] of endpoints.get(relation)!) {
        markTable(next, name);
        const row = hits && rows.get(key(name, col));
        if (row) next.add(row);
      }
    }
    markTable(next, table);
    const row = column === undefined ? undefined : rows.get(key(table, column));
    if (row) next.add(row);
    apply(next, true);
  };
  return { clear: () => apply(new Set(), false), table: name => select(name), row: select };
}
