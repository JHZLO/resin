// The box in the header with the two kinds of diagram. An ink pill lies on the kind that is shown. Its
// two edges are springs of their own, the one in front stiff and the one behind slow, so it stretches
// on its way, and a hand can drag it across. Pressed once more, a kind opens the box: it grows into the
// files of that kind (gallery.ts), and the other kind can be looked through from the same page.
// The kinds are two pages. What still moves when the one goes is taken up by the other, which has the
// same header (header.ts; its script shows the last look of the box before this one runs).

import { Spring, still } from "./flow/motion.ts";

/** The files of a kind, as the box shows them (gallery.ts) */
interface Shelf {
  readonly panel: HTMLElement;
  show(): void;
  focus(): void;
  renameCurrent(button: HTMLElement): void;
  /** To the next one on a side */
  step(way: readonly [number, number]): void;
}

// [stiffness, damping], by what they move
const AHEAD = [640, 38] as const;
const BEHIND = [150, 16] as const;
const HELD_AHEAD = [1100, 56] as const;
const HELD_BEHIND = [320, 26] as const;
const WIDER = [340, 21] as const;
const HIGHER = [230, 21] as const;
const BROWSE = [260, 20] as const;
const NARROWER = [302, 20] as const;
const LOWER = [420, 30] as const;
const GIVE = [300, 18] as const;
const PRESS = [520, 16] as const;

const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

const KEPT = "resin.kinds";
const HEIGHT = 38;
const PILL = 30;
/** How far past an end the hand pulls the pill, at most */
const REACH = 30;

const within = (v: number, from: number, to: number): number => Math.min(to, Math.max(from, v));
const plain = (e: MouseEvent): boolean => !e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
/** Pressed with a key. To Firefox that is one click on a link, of no pointer */
const byKey = (e: MouseEvent): boolean => e.detail === 0 || (e as PointerEvent).pointerType === "";
/** What the keyboard does lands at once */
const lands = (): boolean => still() || document.activeElement?.matches(":focus-visible") === true;

export class Kinds {
  private readonly hub = document.querySelector<HTMLElement>(".hub")!;
  private readonly nav = this.hub.querySelector<HTMLElement>(".kinds")!;
  private readonly links = [...this.nav.querySelectorAll<HTMLAnchorElement>("a")];
  private readonly here = this.links.findIndex((a) => a.hasAttribute("aria-current"));
  private readonly name = document.getElementById("workspace-open")!;
  private readonly toast = document.getElementById("toast")!;
  private readonly shelves: readonly Shelf[];

  /** The kind the pill is on: another than the page's while its files are looked through */
  private on = this.here;
  private open = false;
  /** What opened the box, and gets the focus back */
  private opener = this.name;
  /** On the way to the other page */
  private leaving = false;

  private readonly left = new Spring(0, ...AHEAD);
  private readonly right = new Spring(0, ...AHEAD);
  private readonly width = new Spring(0, ...WIDER);
  private readonly height = new Spring(HEIGHT, ...HIGHER);
  private readonly give = new Spring(0, ...GIVE);
  private readonly icons = this.links.map(() => new Spring(1, ...PRESS));
  private readonly springs = [this.left, this.right, this.width, this.height, this.give, ...this.icons];
  private frame = 0;
  private then = 0;

  /** `shelves`: in the order of the kinds */
  constructor(shelves: readonly Shelf[]) {
    this.shelves = shelves;
    this.measure();
    this.resume();
    this.hub.classList.add("is-live");
    // The labels get another width once their font is there
    new ResizeObserver(() => this.measure()).observe(this.nav);
    const grown = new ResizeObserver(() => void (this.open && this.fit(lands())));
    for (const { panel } of shelves) grown.observe(panel);

    this.nav.addEventListener("click", (e) => this.press(e));
    const rename = () => {
      this.close({ now: true });
      shelves[this.here].renameCurrent(this.name);
    };
    this.name.addEventListener("keydown", (e) => {
      if (e.key !== "F2") return;
      e.preventDefault();
      rename();
    });
    this.name.addEventListener("click", (e) => {
      this.show(byKey(e), this.name);
      // The gallery grows over the name, so the second click can land on another element.
      if (e.detail !== 1 || (e as PointerEvent).pointerType === "touch") return;
      document.addEventListener("click", (next) => {
        if (next.detail !== 2) return;
        next.preventDefault();
        next.stopPropagation();
        rename();
      }, { once: true, capture: true });
    });
    this.hub.addEventListener("click", (e) => {
      if (plain(e) && (e.target as Element).closest(".files a")) this.leave();
    });
    this.dragged();
    const outside = (e: Event) => {
      if (![this.hub, this.toast].some((el) => el.contains(e.target as Node))) this.close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    window.addEventListener("keydown", (e) => this.key(e), true);
    window.addEventListener("pagehide", () => this.keep());
    // Back to this page as the browser kept it: its files may have changed since. What could not be
    // saved is only here, and so is all of it in the frame of the landing page
    window.addEventListener("pageshow", (e) => {
      if (!e.persisted) return;
      if (window === top && !this.name.classList.contains("is-unsaved")) return location.reload();
      this.leaving = false;
      this.move(this.here, still());
    });
    window.addEventListener("resize", () => this.open && this.fit(true));
  }

  close({ focus = false, now = lands() } = {}): void {
    if (!this.open) return;
    this.shut(now);
    this.move(this.here, now);
    if (focus) this.opener.focus();
  }

  // ---- what is asked of it ----

  private press(e: MouseEvent): void {
    const kind = this.links.findIndex((a) => a.contains(e.target as Node));
    if (kind < 0 || !plain(e)) return;
    const keyed = byKey(e) && !this.dropping;
    const now = keyed || still();
    if (!this.open && kind !== this.here) {
      this.leaving = true;
      return this.move(kind, now);
    }
    e.preventDefault();
    if (!this.open) this.show(keyed, this.links[kind]);
    else if (kind === this.on) this.close({ now });
    else this.browse(kind, now);
  }

  private show(keyed: boolean, opener: HTMLElement): void {
    const now = keyed || still();
    if (this.open) return this.close({ now });
    this.open = true;
    this.opener = opener;
    this.tell();
    this.move(this.here, now);
    const shelf = this.enter(this.on, now, "0px", "14px");
    this.fit(now, [WIDER, HIGHER]);
    // The keys are for the cards from here on. Only the keyboard sees where it is
    if (keyed) shelf.focus();
    else shelf.panel.focus();
    this.tap(this.on, 2.4, now);
  }

  private browse(kind: number, now: boolean): void {
    const way = Math.sign(kind - this.on);
    this.exit(this.on, `${-28 * way}px`, "0px");
    this.move(kind, now);
    this.enter(kind, now, `${28 * way}px`, "0px");
    this.fit(now, [WIDER, BROWSE]);
  }

  /** To a file of the other kind: the pill stays on it, and the box closes on the way */
  private leave(): void {
    this.leaving = true;
    this.shut(still());
  }

  private shut(now: boolean): void {
    this.open = false;
    this.tell();
    this.exit(this.on, "0px", "6px");
    this.go(this.width, this.hub.offsetWidth, NARROWER, now);
    this.go(this.height, HEIGHT, LOWER, now);
  }

  private tell(): void {
    this.hub.classList.toggle("is-open", this.open);
    for (const el of [this.name, this.links[this.here]]) el.setAttribute("aria-expanded", String(this.open));
  }

  private enter(kind: number, now: boolean, x: string, y: string): Shelf {
    const shelf = this.shelves[kind];
    const { panel } = shelf;
    panel.style.setProperty("--x", x);
    panel.style.setProperty("--y", y);
    panel.classList.toggle("is-arriving", !now);
    panel.hidden = false;
    shelf.show();
    return shelf;
  }

  private exit(kind: number, x: string, y: string): void {
    const { panel } = this.shelves[kind];
    panel.style.setProperty("--x", x);
    panel.style.setProperty("--y", y);
    panel.classList.remove("is-arriving");
    panel.hidden = true;
  }

  /** The box lies over the page: no key is for what is behind it, and undo is for what was done in it */
  private key(e: KeyboardEvent): void {
    if (!this.open || (e.target as Element).matches("input.card-name")) return;
    e.stopPropagation();
    if (e.key === "Escape") this.close({ focus: true, now: true });
    else if (ARROWS[e.key]) this.shelves[this.on].step(ARROWS[e.key]);
    else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
      if (!this.toast.hidden) this.toast.querySelector("button")?.click();
    } else if (e.key !== "Backspace") return; // to some browsers that key means the page before this one
    e.preventDefault();
  }

  // ---- the hand on the pill ----

  /** The pill is let go on another kind, which counts as a press of it */
  private dropping = false;

  private dragged(): void {
    let hand: { id: number; from: number; last: number; way: number; at: number; live: boolean } | null = null;
    this.nav.addEventListener("pointerdown", (e) => {
      if (e.button === 0) hand = { id: e.pointerId, from: e.clientX, last: e.clientX, way: 0, at: this.on, live: false };
    });
    this.nav.addEventListener("pointermove", (e) => {
      if (e.pointerId !== hand?.id) return;
      if (!hand.live) {
        // It was let go outside
        if (!e.buttons) return void (hand = null);
        if (Math.abs(e.clientX - hand.from) <= 4) return;
        hand.live = true;
        this.nav.setPointerCapture(e.pointerId);
      }
      if (Math.abs(e.clientX - hand.last) > 0.5) hand.way = Math.sign(e.clientX - hand.last);
      hand.last = e.clientX;
      const [first, last] = this.links.map((a) => a.offsetLeft + a.offsetWidth / 2);
      const x = e.clientX - this.nav.getBoundingClientRect().left + this.give.value;
      const past = x - within(x, first, last);
      const pulled = Math.sign(past) * (1 - 1 / ((Math.abs(past) * 0.55) / REACH + 1)) * REACH;
      const middle = x - past + pulled;
      hand.at = within((middle - first) / (last - first), 0, 1);
      const half = (this.links[0].offsetWidth * (1 - hand.at) + this.links[1].offsetWidth * hand.at) / 2;
      this.go(this.give, still() ? 0 : pulled * 0.35, GIVE, still());
      this.stretch([middle - half, middle + half], hand.way, [HELD_AHEAD, HELD_BEHIND], still());
    });
    const drop = (e: PointerEvent) => {
      if (e.pointerId !== hand?.id) return;
      const { live, at, way } = hand;
      hand = null;
      if (!live) return;
      this.go(this.give, 0, GIVE, still());
      const kind = e.type === "pointerup" ? Math.round(within(at + way * 0.18, 0, 1)) : this.on;
      if (kind === this.on) return this.stretch(this.edges(kind), way, [AHEAD, BEHIND], still());
      this.dropping = true;
      this.links[kind].click();
      this.dropping = false;
    };
    this.nav.addEventListener("pointerup", drop);
    this.nav.addEventListener("pointercancel", drop);
  }

  // ---- how it moves ----

  private edges(kind: number): [number, number] {
    const { offsetLeft, offsetWidth } = this.links[kind];
    return [offsetLeft, offsetLeft + offsetWidth];
  }

  private move(kind: number, now: boolean): void {
    const way = Math.sign(kind - this.on);
    this.on = kind;
    this.stretch(this.edges(kind), way, [AHEAD, BEHIND], now);
    if (way) this.tap(kind, 3.2, now);
  }

  /** The edge in front goes on the first spring, the one behind on the second */
  private stretch([left, right]: readonly [number, number], way: number, [ahead, behind]: readonly (readonly [number, number])[], now: boolean): void {
    this.go(this.left, left, way > 0 ? behind : ahead, now);
    this.go(this.right, right, way > 0 ? ahead : behind, now);
  }

  /** The icon of a kind gives way under the press */
  private tap(kind: number, speed: number, now: boolean): void {
    if (!now) this.icons[kind].speed -= speed;
    this.wake();
  }

  /** The box is as large as the files in it */
  private fit(now: boolean, [wider, higher]: readonly (readonly [number, number])[] = [WIDER, BROWSE]): void {
    const { panel } = this.shelves[this.on];
    const { left } = this.hub.getBoundingClientRect();
    this.hub.style.setProperty("--hub-x", `${left}px`);
    // With its two borders
    const [width, height] = [panel.offsetWidth + 2, panel.offsetTop + panel.offsetHeight + 2];
    const next = document.querySelector(".corner-right")!.getBoundingClientRect().left;
    this.hub.classList.toggle("is-wide", left + width > next - 8);
    if (width === this.width.target && height === this.height.target) return;
    this.go(this.width, width, wider, now);
    this.go(this.height, height, higher, now);
  }

  private go(spring: Spring, to: number, by: readonly [number, number], now: boolean): void {
    if (now) spring.jump(to);
    else spring.aim(to, by);
    this.wake();
  }

  /** Where the pill and the closed box rest */
  private measure(): void {
    const [left, right] = this.edges(this.on);
    for (const [spring, to] of [[this.left, left], [this.right, right], [this.width, this.open ? this.width.target : this.hub.offsetWidth]] as const) {
      if (this.frame) spring.target = to;
      else spring.jump(to);
    }
    if (!this.frame) this.paint();
  }

  private wake(): void {
    if (this.frame) return;
    this.then = performance.now();
    this.frame = requestAnimationFrame((now) => this.tick(now));
  }

  private tick(now: number): void {
    const ms = Math.max(0, now - this.then);
    this.then = now;
    const moves = this.springs.map((s) => s.step(ms)).some(Boolean);
    this.paint();
    this.frame = moves ? requestAnimationFrame((next) => this.tick(next)) : 0;
  }

  private paint(): void {
    const { style } = this.hub;
    const px = (name: string, value: number) => style.setProperty(name, `${value.toFixed(2)}px`);
    const height = Math.max(this.height.value, PILL);
    px("--w", this.width.value);
    px("--h", height);
    px("--round", Math.min(height / 2, 19 - 3 * within((height - HEIGHT) / 150, 0, 1)));
    px("--give", this.give.value);
    const [left, right] = [this.left.value, this.right.value].sort((a, b) => a - b);
    // Longer than its label, the pill gets thinner
    const rest = this.links[this.on].offsetWidth;
    px("--l", left);
    px("--r", Math.max(right, left + 16));
    px("--thick", PILL * within(Math.sqrt(rest / Math.max(right - left, 16)), 0.66, 1));
    this.icons.forEach((s, i) => style.setProperty(`--icon-${i}`, s.value.toFixed(3)));
  }

  // ---- from one page to the other ----

  private keep(): void {
    if (!this.leaving || still()) return;
    try {
      sessionStorage.setItem(KEPT, JSON.stringify({ look: this.hub.style.cssText, springs: this.springs.map((s) => [s.value, s.speed]) }));
    } catch {
      /* the other page begins at rest */
    }
  }

  private resume(): void {
    try {
      const { springs } = JSON.parse(sessionStorage.getItem(KEPT)!) as { springs: [number, number][] };
      sessionStorage.removeItem(KEPT);
      if (still()) return;
      this.springs.forEach((s, i) => ([s.value, s.speed] = springs[i]));
    } catch {
      return;
    }
    const [left, right] = this.edges(this.here);
    this.stretch([left, right], Math.sign(left + right - this.left.value - this.right.value), [AHEAD, BEHIND], false);
    this.go(this.width, this.hub.offsetWidth, NARROWER, false);
    this.go(this.height, HEIGHT, LOWER, false);
    this.paint();
  }
}
