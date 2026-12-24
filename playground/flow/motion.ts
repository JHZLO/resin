// The motion of the flowchart board. Two kinds: a `Motion` plays once and says how much of a change
// is still to come, and a `Spring` follows a target that keeps moving, such as the pointer.

/** How much of a change is left, from 1 to 0. A spring passes 0 and comes back */
export interface Motion {
  left(now: number): number;
  over(now: number): boolean;
}

/** An ease out of `ms` milliseconds */
export function tween(now: number, ms: number): Motion {
  return {
    left: (t) => Math.min(1, Math.max(0, 1 - (t - now) / ms)) ** 3,
    over: (t) => t - now >= ms,
  };
}

/** The ease of something whose goal keeps moving: started over on every step of the hand, it goes on
 *  as if nothing had happened, where a tween would never get to its end */
export function chase(now: number, ms: number): Motion {
  return {
    left: (t) => Math.exp((-5 * Math.max(0, t - now)) / ms),
    over: (t) => t - now >= ms * 1.3,
  };
}

/** A spring of mass 1 let go at a distance of 1, in closed form, so a slow frame cannot upset it */
export function spring(now: number, stiffness: number, damping: number): Motion {
  const decay = damping / 2;
  const turn = Math.sqrt(Math.max(1e-6, stiffness - decay * decay));
  return {
    left(t) {
      const s = Math.max(0, t - now) / 1000;
      return Math.exp(-decay * s) * (Math.cos(turn * s) + (decay / turn) * Math.sin(turn * s));
    },
    over: (t) => ((t - now) / 1000) * decay > 6.5,
  };
}

/** A value that follows a moving target */
export class Spring {
  value: number;
  target: number;
  speed = 0;
  private stiffness: number;
  private damping: number;

  constructor(value: number, stiffness: number, damping: number) {
    this.value = value;
    this.target = value;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  /** Go to a target as another spring, on from where it is and how fast it moves */
  aim(target: number, [stiffness, damping]: readonly [number, number]): void {
    this.target = target;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  /** Move on by `ms`; false once it rests at its target */
  step(ms: number): boolean {
    // Small steps keep a stiff spring stable when a frame is late
    for (let left = Math.min(ms, 64) / 1000; left > 0; left -= 0.004) {
      const dt = Math.min(left, 0.004);
      this.speed += (this.stiffness * (this.target - this.value) - this.damping * this.speed) * dt;
      this.value += this.speed * dt;
    }
    if (Math.abs(this.speed) > 0.01 || Math.abs(this.target - this.value) > 0.001) return true;
    this.jump(this.target);
    return false;
  }

  jump(value: number): void {
    this.value = this.target = value;
    this.speed = 0;
  }
}

export const still = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

// The springs, by what they are for
/** A shape let go settles on the grid */
export const SETTLE = [280, 16] as const;
/** A connection draws itself from one shape to the next */
export const DRAW = [160, 22] as const;
/** Something new arrives */
export const POP = [500, 14] as const;
/** A dot leans toward the pointer */
export const LEAN = [170, 13] as const;
/** A change of layout, and a line that finds another way */
export const LAYOUT_MS = 280;
export const REROUTE_MS = 160;
