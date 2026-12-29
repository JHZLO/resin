import { describe, expect, it } from "vitest";
import { setLanguage } from "../src/language.ts";
import { ago, crop } from "./gallery.ts";

describe("the part of a drawing on its card", () => {
  it("shows a small one in the middle, and does not blow it up to fill the card", () => {
    const seen = crop({ x: 0, y: 0, w: 200, h: 100 }, 2);
    expect(seen).toEqual({ x: -220, y: -110, w: 640, h: 320, cut: null });
  });

  it("shows all of one that is about as wide as the card", () => {
    const seen = crop({ x: 100, y: 50, w: 940, h: 440 }, 2);
    expect(seen).toEqual({ x: 70, y: 20, w: 1000, h: 500, cut: null });
  });

  it("shows the beginning of a long one, in the shape of the card", () => {
    const wide = crop({ x: 0, y: 0, w: 5000, h: 240 }, 2);
    expect(wide).toMatchObject({ x: -30, cut: "right" });
    expect(wide.w).toBeLessThan(5000);
    const tall = crop({ x: 0, y: 0, w: 540, h: 4000 }, 2);
    expect(tall).toMatchObject({ y: -30, cut: "bottom" });
    expect(tall.h).toBeLessThan(4000);
    for (const seen of [wide, tall]) expect(seen.w / seen.h).toBeCloseTo(2);
  });
});

describe("when a file last changed", () => {
  const now = new Date(2026, 2, 10, 9, 30).getTime();
  it.each([
    ["Just now", new Date(2026, 2, 10, 9, 29, 30)],
    ["Just now", new Date(2026, 2, 10, 9, 31)],
    ["12 min ago", new Date(2026, 2, 10, 9, 18)],
    ["9 hr ago", new Date(2026, 2, 10, 0, 10)],
    ["Yesterday", new Date(2026, 2, 9, 23, 50)],
    ["Mar 8", new Date(2026, 2, 8, 23, 59)],
    ["Dec 31, 2025", new Date(2025, 11, 31)],
  ])("says %s", (said, at) => {
    expect(ago(at.getTime(), now)).toBe(said);
  });

  it("counts the minutes past midnight, then the days", () => {
    const night = new Date(2026, 2, 10, 0, 20).getTime();
    expect(ago(new Date(2026, 2, 9, 23, 50).getTime(), night)).toBe("30 min ago");
    expect(ago(new Date(2026, 2, 9, 22, 50).getTime(), night)).toBe("Yesterday");
  });

  it.each([
    ["ko", "12분 전", "어제", "3월 8일"],
    ["ja", "12分前", "昨日", "3月8日"],
  ] as const)("says it in the language of the page: %s", (language, minutes, yesterday, date) => {
    setLanguage(language);
    const said = [new Date(2026, 2, 10, 9, 18), new Date(2026, 2, 9, 23, 50), new Date(2026, 2, 8)].map((at) => ago(at.getTime(), now));
    setLanguage("en");
    expect(said).toEqual([minutes, yesterday, date]);
  });
});
