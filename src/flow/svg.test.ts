import { readFileSync } from "node:fs";
import { join } from "node:path";
import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { LABEL_HALF, LABEL_PAD, labelWidth } from "./geometry.ts";
import { type FlowSvgOptions, compileFlow, toFlowSvg } from "./index.ts";
import { HEAD } from "./scene.ts";
import { strokes } from "./svg.ts";

const EXAMPLES = join(import.meta.dirname, "../../examples");
const elk = new ELK();

const draw = (source: string, options?: FlowSvgOptions) => {
  const r = compileFlow(source);
  expect(r.model, JSON.stringify(r.diagnostics)).not.toBeNull();
  return toFlowSvg(r.model!, elk, options);
};
const count = (svg: string, needle: string) => svg.split(needle).length - 1;
const CHECKOUT = readFileSync(join(EXAMPLES, "checkout.flow"), "utf8");
const REFUND = readFileSync(join(EXAMPLES, "refund.flow"), "utf8");

describe("toFlowSvg", () => {
  it("draws every shape, connection and service once, and says how many shapes there are", async () => {
    const { svg, scene } = await draw(CHECKOUT);
    expect([count(svg, 'class="fl-node"'), count(svg, 'class="fl-line"'), count(svg, 'class="fl-service"')]).toEqual([8, 8, 3]);
    expect([scene.shapes.length, scene.lines.length, scene.areas.length]).toEqual([8, 8, 3]);
    expect(svg).toContain('role="img" aria-label="Flowchart: 8 shapes"');
    expect((await draw("step a")).svg).toContain('aria-label="Flowchart: 1 shape"');
  });

  it("escapes names, descriptions and what shapes and arrows say", async () => {
    const { svg } = await draw('service `a&b` "<i>" {\n  step `x"y` "1 < 2 & \\"3\\""\n}\n`x"y` -> `x"y` "<b>"');
    expect(svg).toContain('data-service="a&amp;b"');
    expect(svg).toContain(">&lt;i&gt;</tspan>");
    expect(svg).toContain('data-name="x&quot;y"');
    expect(svg).toContain('data-from="x&quot;y" data-to="x&quot;y"');
    expect(svg).toContain(">1 &lt; 2 &amp; &quot;3&quot;</text>");
    expect(svg).toContain(">&lt;b&gt;</text>");
    expect(svg).not.toMatch(/<i>|<b>|&(?!amp;|lt;|gt;|quot;)/);
  });

  it("paints no background in graphite, and a file of its own follows the reader's theme", async () => {
    const inline = (await draw(CHECKOUT)).svg;
    expect(inline).not.toContain("<style>");
    expect(inline).not.toContain("rz-stage");
    expect(inline).not.toMatch(/(?:fill|stroke)="#/);
    const file = (await draw(CHECKOUT, { standalone: true })).svg;
    expect(file).toContain("prefers-color-scheme:dark");
    expect(file.replace(/<style>.*<\/style>\n/, "")).toBe(inline);
  });

  it("stands on a board in light and dark, which do not change with the reader's theme", async () => {
    for (const [look, base] of [["light", "#F2F2F7"], ["dark", "#191919"]] as const) {
      const { svg } = await draw(CHECKOUT, { look, standalone: true });
      expect(svg).toContain('class="rz-stage"');
      expect(svg).toContain(base);
      expect(svg).not.toContain("prefers-color-scheme");
      const ids = [...svg.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
      expect([...svg.matchAll(/url\(#([^)]+)\)/g)].every((m) => ids.includes(m[1]))).toBe(true);
    }
  });

  it("dashes only what is not waited for", async () => {
    const { svg } = await draw("step a\nstep b\nstep c\na -> b\na ~> c");
    const lines = svg.split('class="fl-line"').slice(1);
    expect(lines.map((l) => l.split("</g>")[0].includes("stroke-dasharray"))).toEqual([false, true]);
  });

  it("holds the whole drawing, also one that is laid out left of and above the start", async () => {
    for (const source of [CHECKOUT, 'step a\nstep b\na -> b "on the way"\nb -> b\nlayout {\n  a -500,-300\n  b -97,45\n}']) {
      const { svg, width, height, scene } = await draw(source);
      expect(svg).toContain(`viewBox="0 0 ${width} ${height}"`);
      const [dx, dy] = /<g transform="translate\((-?[\d.]+) (-?[\d.]+)\)">/.exec(svg)!.slice(1).map(Number);
      const { x, y, w, h } = scene.bounds;
      expect(Math.min(x + dx, y + dy, width - (x + dx + w), height - (y + dy + h))).toBeGreaterThanOrEqual(24);
    }
  });

  it("draws an empty document as an empty drawing", async () => {
    const { svg, width, height } = await draw("");
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
    expect([width > 0, height > 0]).toEqual([true, true]);
  });

  it("does not ask for a layout when the document has its own", async () => {
    const { model } = compileFlow("step a\nstep b\na -> b\nlayout {\n  a 0,0\n}");
    const { scene } = await toFlowSvg(model!, { layout: () => Promise.reject(new Error("ELK was asked")) });
    expect(scene.shapes[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("is the same, byte for byte, every time", async () => {
    for (const look of ["graphite", "light", "dark"] as const)
      for (const direction of ["right", "down"] as const) {
        const again = await toFlowSvg(compileFlow(CHECKOUT).model!, new ELK(), { look, direction });
        expect((await draw(CHECKOUT, { look, direction })).svg).toBe(again.svg);
      }
  });
});

describe("a flow as is and to be", () => {
  const group = (svg: string, name: string) => svg.split("\n").find((l) => l.includes(`data-name="${name}"`))!;

  it("marks what differs, in the colors of a schema's diff", async () => {
    for (const [look, hues] of [["graphite", ["#2DA44E", "#E5534B", "#C69026"]], ["light", ["#1A7F37", "#B42318", "#9A6700"]], ["dark", ["#3FB950", "#F97066", "#E3B341"]]] as const) {
      const { svg } = await draw(REFUND, { look });
      const [added, removed, changed] = ["refunds", "copy", "check"].map((name) => group(svg, name));
      [added, removed, changed].forEach((g, i) => {
        expect(count(g, 'class="fl-badge"')).toBe(1);
        expect(g).toContain(`stroke="${hues[i]}"`);
      });
      expect([added, removed, changed].map((g) => count(g, "line-through"))).toEqual([0, 1, 1]);
      expect(changed).toMatch(/line-through"[^>]*>Look the order up<\/text><text [^>]*>Find it by its number</);
      expect(group(svg, "asked")).not.toContain("fl-badge");
      expect(svg).toMatch(/line-through"[^>]*>in 5 days<\/tspan><tspan dx="6">the same day<\/tspan>/);
    }
  });

  it("strikes nothing through when it draws one version, or each on its own", async () => {
    for (const view of ["as-is", "to-be", "both"] as const) expect((await draw(REFUND, { view })).svg).not.toContain("line-through");
    expect((await draw(REFUND, { view: "to-be" })).svg).not.toContain("fl-badge");
  });

  it("draws both under their titles, with the names of the document", async () => {
    const { svg } = await draw(REFUND, { view: "both" });
    expect([...svg.matchAll(/class="fl-title"[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(["As is", "To be"]);
    expect([count(svg, 'data-name="pay"'), count(svg, 'data-service="payments"'), count(svg, 'data-from="asked"')]).toEqual([2, 2, 2]);
    expect(svg).toContain('aria-label="Flowchart: 9 shapes"');
    expect(svg).not.toMatch(/"[^"<>]*\n/);
  });

  it("draws a plain flow the same in every view of one version", async () => {
    const plain = (await draw(CHECKOUT)).svg;
    for (const view of ["as-is", "to-be", "changes"] as const) expect((await draw(CHECKOUT, { view })).svg).toBe(plain);
  });
});

describe("strokes", () => {
  it("cuts the line for what it says and ends it inside the arrowhead", async () => {
    for (const direction of ["right", "down"] as const)
      for (const l of (await draw(CHECKOUT, { direction })).scene.lines) {
        const parts = strokes(l.points, labelWidth(l), l.at);
        const end = l.points[l.points.length - 1];
        const tip = parts[parts.length - 1].at(-1)!;
        expect(parts[0][0]).toEqual(l.points[0]);
        expect(Math.hypot(tip.x - end.x, tip.y - end.y)).toBeCloseTo(HEAD - 1);
        if (!l.label) expect(parts).toHaveLength(1);
        else {
          const [hw, hh] = l.at.horizontal ? [labelWidth(l) / 2 + LABEL_PAD, 0.5] : [0.5, LABEL_HALF];
          for (const part of parts)
            part.slice(1).forEach((q, i) => {
              const p = part[i];
              const inside = Math.min(p.x, q.x) < l.at.x + hw - 0.01 && Math.max(p.x, q.x) > l.at.x - hw + 0.01 && Math.min(p.y, q.y) < l.at.y + hh - 0.01 && Math.max(p.y, q.y) > l.at.y - hh + 0.01;
              expect(inside, `${l.key} ${direction}`).toBe(false);
            });
        }
      }
  });
});

// Golden files, like the schema examples' (../svg.test.ts). Changing the drawing breaks these; open
// the SVG, check it by eye and update with `pnpm test -u` only when the change is intended.
describe("golden svg", () => {
  it("checkout.flow", async () => {
    const { svg } = await draw(CHECKOUT, { standalone: true });
    await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, "checkout.svg"));
  });
  for (const look of ["light", "dark"] as const) {
    it(`checkout.flow (${look})`, async () => {
      const { svg } = await draw(CHECKOUT, { look });
      await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, `checkout.${look}.svg`));
    });
  }
  it("refund.flow", async () => {
    const { svg } = await draw(REFUND, { standalone: true });
    await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, "refund.svg"));
  });
  it("refund.flow, both next to each other", async () => {
    const { svg } = await draw(REFUND, { view: "both", standalone: true });
    await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, "refund.both.svg"));
  });
});
