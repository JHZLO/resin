import { describe, expect, it } from "vitest";
import { DRAW, LEAN, POP, SETTLE, Spring, chase, spring, tween } from "./motion.ts";

const SPRINGS: Record<string, readonly [number, number]> = { SETTLE, DRAW, POP, LEAN };

describe("tween", () => {
  it("eases from all of a change to none of it, never back, and is over then", () => {
    const m = tween(1000, 200);
    const left = [0, 40, 80, 120, 160, 200].map((t) => m.left(1000 + t));
    expect([left[0], left[5]]).toEqual([1, 0]);
    expect(left).toEqual([...left].sort((a, b) => b - a));
    // An ease out: most of the way is gone by half the time
    expect(m.left(1100)).toBeLessThan(0.2);
    expect(m.left(5000)).toBe(0);
    // Asked about a moment before it started, it has not started
    expect(m.left(900)).toBe(1);
    expect([m.over(1199), m.over(1200)]).toEqual([false, true]);
  });
});

describe("chase", () => {
  it("goes on the same whether or not it is started over on the way", () => {
    const whole = chase(0, 160);
    let left = 1;
    for (let t = 0; t < 160; t += 16) left *= chase(t, 160).left(t + 16);
    expect(left).toBeCloseTo(whole.left(160), 9);
    expect(whole.left(160)).toBeLessThan(0.01);
    expect([whole.left(-5), whole.over(160), whole.over(210)]).toEqual([1, false, true]);
  });
});

describe("spring", () => {
  it("starts with all of the change, at rest, and has next to none left when it is over", () => {
    for (const [name, values] of Object.entries(SPRINGS)) {
      const m = spring(500, ...values);
      expect(m.left(500), name).toBe(1);
      expect(m.left(400), name).toBe(1);
      expect(1 - m.left(501), name).toBeLessThan(0.001);
      let t = 500;
      while (!m.over(t)) t += 1;
      expect(t - 500, name).toBeLessThan(2000);
      for (; t < 4000; t += 7) expect(Math.abs(m.left(t)), name).toBeLessThan(0.005);
    }
  });

  it("goes past its target and comes back", () => {
    const m = spring(0, ...SETTLE);
    const lowest = Math.min(...Array.from({ length: 1000 }, (_, t) => m.left(t)));
    expect(lowest).toBeLessThan(-0.05);
    expect(lowest).toBeGreaterThan(-0.5);
  });

  it("moves as a mass on a spring does", () => {
    // The closed form against the equation of motion, step by step
    const [stiffness, damping] = SETTLE;
    const m = spring(0, stiffness, damping);
    let [x, v] = [1, 0];
    for (let i = 1; i <= 60_000; i++) {
      v += (-stiffness * x - damping * v) * 1e-5;
      x += v * 1e-5;
      if (i % 10_000 === 0) expect(m.left(i / 100)).toBeCloseTo(x, 2);
    }
  });
});

describe("Spring", () => {
  const run = (s: Spring, ms: number, frame: number) => {
    let moving = true;
    for (let t = 0; t < ms && moving; t += frame) moving = s.step(frame);
    return moving;
  };

  it("rests where it is until its target moves, then comes to rest at it exactly", () => {
    const s = new Spring(5, ...LEAN);
    expect(s.step(16)).toBe(false);
    expect(s.value).toBe(5);
    s.target = 20;
    expect(s.step(16)).toBe(true);
    expect(s.value).toBeGreaterThan(5);
    expect(run(s, 5000, 16)).toBe(false);
    expect(s.value).toBe(20);
  });

  it("follows a target that moves on while it is under way", () => {
    const s = new Spring(0, ...LEAN);
    s.target = 10;
    run(s, 100, 16);
    s.target = -10;
    expect(run(s, 5000, 16)).toBe(false);
    expect(s.value).toBe(-10);
  });

  it("stays in bounds and arrives when frames are late", () => {
    for (const values of Object.values(SPRINGS)) {
      const s = new Spring(0, ...values);
      s.target = 1;
      for (let i = 0; i < 100; i++) {
        s.step(1000);
        expect(Math.abs(s.value)).toBeLessThan(2);
      }
      expect(s.value).toBe(1);
    }
  });

  it("jumps without anything left of its speed", () => {
    const s = new Spring(0, ...LEAN);
    s.target = 100;
    s.step(50);
    s.jump(3);
    expect(s.step(16)).toBe(false);
    expect([s.value, s.target]).toEqual([3, 3]);
  });
});
