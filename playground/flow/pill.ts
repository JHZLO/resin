// The highlight of a row of buttons. It stretches toward the button that was chosen: the edge in
// front runs ahead on a stiff spring, the edge behind catches up on a soft one.

import { type Motion, spring, still } from "./motion.ts";

const AHEAD = [620, 40] as const;
const BEHIND = [170, 19] as const;

export class Pill {
  private readonly el: HTMLElement;
  private target: HTMLElement | null = null;
  /** Left and right edge: where they go, how far away they started, and the way there */
  private edges = [0, 1].map(() => ({ to: 0, rest: 0, motion: null as Motion | null }));
  private frame = 0;

  /** `row` holds the buttons and is what they are positioned in */
  constructor(row: HTMLElement) {
    this.el = document.createElement("i");
    this.el.className = "pill";
    row.prepend(this.el);
    new ResizeObserver(() => this.to(this.target, false)).observe(row);
  }

  to(target: HTMLElement | null, animate = true): void {
    const now = performance.now();
    const from = this.edges.map((e) => e.to + e.rest * (e.motion?.left(now) ?? 0));
    const shown = this.target !== null;
    this.target = target;
    this.el.classList.toggle("is-on", target !== null);
    if (!target) return;
    const next = [target.offsetLeft, target.offsetLeft + target.offsetWidth];
    const right = next[0] > from[0];
    const moves = animate && shown && !still();
    this.edges = next.map((to, i) => {
      const [stiffness, damping] = (i === 1) === right ? AHEAD : BEHIND;
      return { to, rest: from[i] - to, motion: moves ? spring(now, stiffness, damping) : null };
    });
    this.paint();
  }

  private paint(): void {
    this.frame = 0;
    const now = performance.now();
    const [l, r] = this.edges.map((e) => e.to + e.rest * (e.motion?.left(now) ?? 0));
    this.el.style.clipPath = `inset(0 ${Math.max(0, this.el.offsetWidth - r)}px 0 ${Math.max(0, l)}px round var(--pill-r, 11px))`;
    if (this.edges.some((e) => e.motion && !e.motion.over(now)) && !this.frame) this.frame = requestAnimationFrame(() => this.paint());
  }
}
