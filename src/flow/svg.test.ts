import { readFileSync } from "node:fs";
import { join } from "node:path";
import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { LABEL_HALF, LABEL_PAD, labelSize } from "./geometry.ts";
import { type FlowSvgOptions, NODE_KINDS, SHAPE_COLORS, compileFlow, diffFlow, toFlowSvg } from "./index.ts";
import { HEAD, labelBox } from "./scene.ts";
import { sceneSvg, strokes } from "./svg.ts";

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
const DESK = readFileSync(join(EXAMPLES, "desk.flow"), "utf8");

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

  it("lists what the colors mean with a swatch each, and nothing when they mean nothing", async () => {
    const source = 'step a\nstep b\ncolors {\n  blue "Asks <who> & \\"why\\""\n  a blue\n  b red\n}';
    const { svg, scene } = await draw(source, { look: "light" });
    const legend = svg.split("\n").find((l) => l.startsWith('<g class="fl-legend">'))!;
    expect(legend).toContain(">Asks &lt;who&gt; &amp; &quot;why&quot;</tspan>");
    expect([...legend.matchAll(/<rect class="fl-swatch"[^>]* stroke="([^"]+)" stroke-width="1.8"/g)].map((m) => m[1])).toEqual(["#2563EB"]);
    expect(svg).toContain('aria-label="Flowchart: 2 shapes"');
    // Without it the rest is the same drawing, only less high
    const plain = await draw(source.replace(/  blue ".*\n/, ""), { look: "light" });
    expect(plain.svg).not.toContain("fl-legend");
    expect(svg.split("\n").filter((l) => /class="fl-(node|line)"/.test(l))).toEqual(plain.svg.split("\n").filter((l) => /class="fl-(node|line)"/.test(l)));
    expect(scene.bounds.h).toBeGreaterThan(plain.scene.bounds.h);
  });

  it("starts a new line where a shape has a line break, and draws what is on a line on one", async () => {
    const { svg, scene } = await draw('service s "Our\\nshop" {\n  step a "Pay\\n\\nby card or in cash, whichever is there"\n}\na -> a "one\\ntwo"');
    expect(scene.shapes[0].lines).toEqual(["Pay", "", "by card or in cash,", "whichever is there"]);
    expect(scene.shapes[0].h).toBe(4 * 18 + 30);
    expect(svg).toContain(">Our shop</tspan>");
    expect(svg).toContain(">one two</text>");
  });

  it("makes room for a service heading, and keeps the full text when it has to shorten it", async () => {
    const description = "Handles orders and refunds";
    const source = `service shop "${description}" {\n  start a\n}\nservice desk {\n  end b\n}\na -> b`;
    for (const direction of ["right", "down"] as const) {
      const { svg, scene: { areas } } = await draw(source, { direction });
      const shop = areas.find((a) => a.name === "shop")!;
      expect(shop.w).toBeGreaterThan(230);
      expect(svg).toContain(`>${description}</tspan>`);
      const long = await draw(source.replace(description, "Orders ".repeat(80)), { direction });
      expect(long.scene.areas[0].w).toBeLessThan(400);
      expect(long.svg).toContain("…</tspan>");
    }
    const manual = await draw(source + "\nlayout {\n  service shop -66,-62 132,100\n  a 0,0\n  b 180,0\n}");
    expect(manual.scene.areas[0].w).toBe(132);
    expect(manual.svg).toContain("…</tspan>");
    expect(manual.svg).toContain(`<title>shop ${description}</title>`);
    const narrow = await draw('service orders "Shop" {\n}\nlayout {\n  service orders 0,0 92,84\n}');
    expect(narrow.svg).toContain("…</text>");
  });

  it("wraps long words on the drawing and keeps the original label in the scene", async () => {
    const label = "모든 상품이 준비되면 배송 기사에게 보관 중인 물건을 전부 인계하고 수령을 요청하는 경우";
    const { svg, scene } = await draw('step a\nstep b\na -> b "' + label + '"', { direction: "down" });
    const [line] = scene.lines;
    expect(line.label).toBe(label);
    const rows = [...svg.matchAll(/<tspan [^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1]);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.join(" ")).toBe(label);
    const box = labelBox(line);
    expect(box.h).toBeGreaterThan(2 * LABEL_HALF);
    for (const s of scene.shapes) expect(Math.abs(s.y - box.y)).toBeGreaterThan((s.h + box.h) / 2);
  });

  it("paints no background in graphite, and a file of its own follows the reader's theme", async () => {
    const plain = CHECKOUT.replace(/(?:pass|fail) "(?:yes|no)"/g, '"maybe"');
    const inline = (await draw(plain)).svg;
    expect(inline).not.toContain("<style>");
    expect(inline).not.toContain("rz-stage");
    expect(inline).not.toMatch(/(?:fill|stroke)="#/);
    const file = (await draw(plain, { standalone: true })).svg;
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

describe("the color of a shape", () => {
  /** What the edges of a shape are drawn in: a store has two, its outline and its lid */
  const edges = (svg: string, name: string) => [...svg.split("\n").find((l) => l.includes(`data-name="${name}"`))!.matchAll(/ stroke="([^"]+)"/g)].map((m) => m[1]);
  const KINDS = `${NODE_KINDS.map((kind) => `${kind} ${kind}1`).join("\n")}\nstep plain\ncolors {\n${NODE_KINDS.map((kind) => `  ${kind}1 teal`).join("\n")}\n}\n`;

  it("is on the edge of every kind of shape, in the tone of the look", async () => {
    for (const [look, teal] of [["graphite", "#0F968C"], ["light", "#0E7C86"], ["dark", "#2DD4BF"]] as const) {
      const { svg } = await draw(KINDS, { look });
      for (const kind of NODE_KINDS) expect(edges(svg, `${kind}1`), `${look} ${kind}`).toEqual(kind === "store" ? [teal, teal] : [teal]);
      expect(edges(svg, "plain")).not.toContain(teal);
    }
  });

  it("can be told from what is around it", async () => {
    const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    for (const [look, ...grounds] of [["graphite", "#FFFFFF", "#191919"], ["light", "#FFFFFF", "#F2F2F7"], ["dark", "#191919", "#242426"]] as const)
      for (const color of SHAPE_COLORS) {
        const [edge] = edges((await draw(`step a\ncolors {\n  a ${color}\n}`, { look })).svg, "a");
        for (const ground of grounds) expect(contrast(edge, ground), `${look} ${color} ${edge} on ${ground}`).toBeGreaterThanOrEqual(3);
      }
  });

  it("stays on a shape that differs, whose badge says how", async () => {
    const { svg } = await draw("+ step new\n- step old\nstep a\ncolors {\n  new purple\n}", { look: "light" });
    expect(edges(svg, "new")[0]).toBe("#7C3AED");
    expect(edges(svg, "old")[0]).toBe("#7C7C80");
    expect(svg.split("\n").find((l) => l.includes('data-name="new"'))).toContain("#2563EB");
    const both = (await draw("- step a\n+ choice a\ncolors {\n  a pink\n}", { look: "light", view: "both" })).svg;
    expect(count(both, "#C9317F")).toBe(2);
  });
});

describe("what an answer means", () => {
  const ANSWERS = 'choice ok "Good?"\nstep go\nstep stop\nstep ask\nok -> go pass "yes"\nok -> stop fail "no"\nok -> ask "maybe"\n';
  /** The colors of a connector: its line, its arrowhead and what it says */
  const colors = (svg: string, to: string) => {
    const g = svg.split("\n").find((l) => l.includes(`data-to="${to}"`))!;
    return ["fl-stroke", "fl-head", "fl-label"].map((part) => new RegExp(`class="${part}"[^>]*? (?:stroke|fill)="(#\\w+|currentColor)"`).exec(g)![1]);
  };

  it("colors the whole connector", async () => {
    for (const [look, pass, fail] of [["graphite", "#2DA44E", "#E5534B"], ["light", "#1A7F37", "#B42318"], ["dark", "#3FB950", "#F97066"]] as const) {
      const { svg } = await draw(ANSWERS, { look });
      expect(colors(svg, "go")).toEqual([pass, pass, pass]);
      expect(colors(svg, "stop")).toEqual([fail, fail, fail]);
      for (const color of [pass, fail]) expect(colors(svg, "ask")).not.toContain(color);
    }
  });

  it("reads a plain yes or no without a word for it, and the word first", async () => {
    const color = async (said: string) => colors((await draw(`choice ok\nstep to\nok -> to ${said}\n`, { look: "light" })).svg, "to")[0];
    const [pass, fail] = ["#1A7F37", "#B42318"];
    for (const yes of ['"yes"', '"Yes"', '"예"', '"네"', '"yes, today"', '"예 (당일 포함)"', '"はい"', '"はい、今日中"', '"はい（当日を含む）"', '"예， 오늘"', '"yes：today"', 'pass "no"']) expect(await color(yes), yes).toBe(pass);
    for (const no of ['"no"', '"NO"', '"아니오"', '"아니요"', '"아니오"'.normalize("NFD"), '"no: too late"', '"いいえ"', '"いいえ。"', '"아니요（당일 제외）"', 'fail "예"']) expect(await color(no), no).toBe(fail);
    for (const other of ['"maybe"', '"no change"', '"nothing"', '"yesterday"', '"예약"', '"はいはい"', '"いいえと言う"', '"constructor"']) expect([pass, fail], other).not.toContain(await color(other));
  });

  it("spells out a changed answer when the words on the arrow do not say it", async () => {
    for (const label of ["", ' "accepted"']) {
      const source = `start a\nend b\n- a -> b pass${label}\n+ a -> b fail${label}`;
      const both = await draw(source, { view: "both", look: "light" });
      const halves = both.svg.split("\n").filter((line) => line.includes('class="fl-line"'));
      expect(halves.map((line) => colors(line, "b"))).toEqual([["#1A7F37", "#1A7F37", "#1A7F37"], ["#B42318", "#B42318", "#B42318"]]);
      expect(halves[0]).toContain("pass");
      expect(halves[1]).toContain("fail");
      const changes = await draw(source);
      expect(changes.svg).toMatch(/line-through[^>]*>pass<\/tspan><tspan dx="6">fail/);
      if (label) expect(count(changes.svg, "accepted")).toBe(1);
      else for (const view of ["as-is", "to-be"] as const) expect((await draw(source, { view })).svg).not.toContain("fl-label");
    }
  });

  it("keeps an inferred answer when the other version overrides the same words", async () => {
    const { scene } = await draw('start a\nend b\n- a -> b "yes"\n+ a -> b fail "yes"', { view: "both" });
    expect(scene.lines.map((l) => [l.outcome, l.label])).toEqual([["pass", "pass (yes)"], ["fail", "fail (yes)"]]);
  });

  it("colors a connector the same in a drawing that marks what differs, unless it is gone", async () => {
    const plan = `${ANSWERS}+ step more\n+ ok -> more fail "later"\n- ok -> old pass "so"\n+ ok -> old fail "so"\nstep old\n- step out\n- ok -> out pass "out"\n`;
    const [pass, fail] = ["#1A7F37", "#B42318"];
    for (const view of ["changes", "both", "to-be"] as const) {
      const { svg } = await draw(plan, { look: "light", view });
      expect(colors(svg, "go"), view).toEqual([pass, pass, pass]);
      expect(colors(svg, "stop"), view).toEqual([fail, fail, fail]);
      expect(colors(svg, "more"), view).toEqual([fail, fail, fail]);
    }
    const { svg } = await draw(plan, { look: "light" });
    expect(colors(svg, "out")).toEqual(colors(svg, "ask"));
    const both = (await draw(plan, { look: "light", view: "both" })).svg;
    // What the answer was, and what it is to be
    expect(both.split("\n").filter((l) => l.includes('data-to="old"')).map((l) => colors(l, "old"))).toEqual([[pass, pass, pass], [fail, fail, fail]]);
    expect(colors(both, "out")).toEqual([pass, pass, pass]);
    const changed = (await draw('choice a\nend b\n- a -> b pass "yes"\n+ a -> b fail "no"', { look: "light" })).svg;
    expect(changed).toMatch(/fill="#B42318"[^>]*><tspan [^>]*fill="#1D1D1F" fill-opacity="0.6"[^>]*>yes<\/tspan><tspan dx="6">no</);
    expect(changed).not.toContain(pass);
    // An outline in the color of the board would cut the band
    expect(changed).not.toContain("paint-order");
  });
});

describe("a flow as is and to be", () => {
  const group = (svg: string, name: string) => svg.split("\n").find((l) => l.includes(`data-name="${name}"`))!;

  it("shows a move even where the two services cover exactly the same ground", async () => {
    const source = "service desk {\n- step b\n}\nservice team {\n+ step b\n}\nlayout {\n  service desk -120,-96 240,192\n  service team -120,-96 240,192\n  b 0,0\n}";
    const { scene, svg } = await draw(source, { view: "both" });
    expect(scene.shapes.map((s) => s.service)).toEqual(["desk\nas-is", "team"]);
    const halves = svg.split("\n").filter((line) => line.includes('data-name="b"'));
    expect(halves[0]).toContain(">In desk</text>");
    expect(halves[1]).toContain(">In team</text>");
    expect((await draw(source)).svg).toContain(">desk → team</text>");
    for (const view of ["as-is", "to-be"] as const) expect((await draw(source, { view })).svg).not.toContain("fl-move");
  });

  it("keeps both services and the arrow in the caption of a long move", async () => {
    const desk = "SupportDesk".repeat(5);
    const team = "Refunds".repeat(8);
    const { svg } = await draw(`service ${desk} {\n- choice b\n}\nservice ${team} {\n+ choice b\n}`);
    expect(svg).toMatch(/>Sup[^<]*… → Ref[^<]*…<\/text>/);
    expect(svg).toContain(`<title>${desk} → ${team}</title>`);
  });

  it("keeps the old service when the last shape moved between two documents", async () => {
    const model = diffFlow(compileFlow("service desk { step a }").model!, compileFlow("service team { step a }").model!);
    const { scene } = await toFlowSvg(model, elk, { view: "both" });
    expect(scene.areas.map((a) => a.name)).toEqual(["desk\nas-is", "team"]);
  });

  /** The bands behind what differs: their color, and the parts each one goes along */
  const bands = (svg: string) => [...svg.matchAll(/<path class="fl-diff" d="([^"]+)" fill="none" stroke="([^"]+)"/g)].map((m) => [m[2], m[1].split("M").length - 1]);

  it("marks what differs in colors that no answer has", async () => {
    for (const [look, hues] of [["graphite", ["#3B82F6", "#8E8E93", "#C69026"]], ["light", ["#2563EB", "#7C7C80", "#9A6700"]], ["dark", ["#60A5FA", "#98989D", "#E3B341"]]] as const) {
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

  it("has one band behind all that is added and one behind all that changes", async () => {
    const plan = 'step a\n- step b "Old"\n+ step b "New"\n+ step c\n- step d\na -> b "yes"\n+ b -> c\n- a -> d\n- b -> d "no"\n';
    const [added, removed, changed] = ["#2563EB", "#7C7C80", "#9A6700"];
    const { svg } = await draw(plan, { look: "light" });
    expect(bands(svg)).toEqual([[changed, 1], [added, 2]]);
    // What is gone steps back, with a badge where no words are struck through
    const gone = svg.split("\n").filter((l) => /class="fl-line".*data-to="d"/.test(l));
    expect(gone.map((l) => [count(l, 'opacity="0.6"'), count(l, "fl-badge"), count(l, "line-through")])).toEqual([[2, 1, 0], [2, 0, 1]]);
    expect(bands((await draw(plan, { look: "light", view: "both" })).svg)).toEqual([[removed, 3], [changed, 2], [added, 2]]);
    for (const view of ["as-is", "to-be"] as const) expect(bands((await draw(plan, { view })).svg)).toEqual([]);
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
  it("keeps the arrowhead and the whole word clear of close shapes", async () => {
    for (const gap of [1, 8, 12, 24, 36, 60, 84]) {
      for (const [x, y] of [[120 + gap, 0], [-120 - gap, 0], [0, 48 + gap], [0, -48 - gap]]) {
        const { scene } = await draw(`step a\nstep b\na -> b "approved"\nlayout {\n  a 0,0\n  b ${x},${y}\n}`);
        const [l] = scene.lines;
        const [p, q] = l.points.slice(-2);
        expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeGreaterThan(HEAD);
        expect((q.x - p.x) * (x - q.x) + (q.y - p.y) * (y - q.y)).toBeGreaterThan(0);
        expect(strokes(l.points, l.label ? [labelBox(l)] : []).length).toBeGreaterThan(0);
        for (const s of scene.shapes) expect(Math.abs(s.x - l.at.x) >= (s.w + labelSize(l).w) / 2 || Math.abs(s.y - l.at.y) >= s.h / 2 + LABEL_HALF).toBe(true);
      }
    }
  });

  it("cuts even another line under words that have nowhere else to go", async () => {
    const { scene } = await draw('step a\nstep b\nstep c\nstep d\na -> b "paid"\nc -> d\nlayout {\n  a -200,0\n  b 200,0\n  c 0,-200\n  d 0,200\n}');
    scene.lines[0].at = { x: 0, y: 0, horizontal: true };
    const { svg } = sceneSvg(scene);
    expect(svg).toContain('d="M0 -176L0 -10M0 10L0 168"');
  });

  it("cuts the line for what it says and ends it inside the arrowhead", async () => {
    for (const direction of ["right", "down"] as const)
      for (const l of (await draw(CHECKOUT, { direction })).scene.lines) {
        const parts = strokes(l.points, l.label ? [labelBox(l)] : []);
        const end = l.points[l.points.length - 1];
        const tip = parts[parts.length - 1].at(-1)!;
        expect(parts[0][0]).toEqual(l.points[0]);
        expect(Math.hypot(tip.x - end.x, tip.y - end.y)).toBeCloseTo(HEAD - 1);
        if (!l.label) expect(parts).toHaveLength(1);
        else {
          const [hw, hh] = l.at.horizontal ? [labelSize(l).w / 2 + LABEL_PAD, 0.5] : [0.5, LABEL_HALF];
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
    // The README shows this one
    it(`payment.flow (${look})`, async () => {
      const { svg } = await draw(readFileSync(join(EXAMPLES, "payment.flow"), "utf8"), { look });
      await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, `payment.${look}.svg`));
    });
  }
  it("refund.flow", async () => {
    const { svg } = await draw(REFUND, { standalone: true });
    await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, "refund.svg"));
  });
  it("desk.flow", async () => {
    const { svg } = await draw(DESK, { standalone: true });
    await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, "desk.svg"));
  });
  it("claim.flow", async () => {
    const { svg } = await draw(readFileSync(join(EXAMPLES, "claim.flow"), "utf8"), { standalone: true });
    await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, "claim.svg"));
  });
  it("refund.flow, both next to each other", async () => {
    const { svg } = await draw(REFUND, { view: "both", standalone: true });
    await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, "refund.both.svg"));
  });
});
