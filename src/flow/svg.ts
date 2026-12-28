// The drawing of a flow: the outlines, the connectors and the areas, as SVG text. The colors, the
// type and the board are the schema drawing's (../svg.ts), so both kinds of document look like one
// product. The parts are exported for the canvas, which draws the same shapes and moves them.

import type { ChangeKind } from "../diff.ts";
import { CARD_RADIUS, type ElkLike, GRID_STEP, type Ink, SANS, STANDALONE_STYLE, type SvgLook, areaInk, diffInk, esc, fill, inkOf, stageOf, stageSvg, stroke } from "../svg.ts";
import type { NodeKind, ShapeColor } from "./ast.ts";
import { type Direction, FONT, LABEL_GAP, LABEL_PAD, LINE, headingWidth, labelSize, layoutFlow, shorten } from "./geometry.ts";
import type { FlowModel, FlowPoint } from "./model.ts";
import { type FlowScene, type FlowView, HEAD, type Hue, type LabelBox, type SceneArea, type SceneLine, type SceneShape, cut, headingRoom, labelBox, ownName, viewScene } from "./scene.ts";

/** How the corners of a connector are rounded */
const BENDS = 8;
/** Half the width of the arrowhead */
const HEAD_HALF = 4.5;
/** The height of the top of a `store` */
const LID = 7;

/** What a flow is painted with. A page may use custom properties for the colors */
export interface FlowInk {
  text: Ink;
  muted: Ink;
  line: Ink;
  /** What a shape stands out with, and its edge */
  panel: Ink;
  rim: Ink;
  /** The filled shape, and what it says */
  solid: Ink;
  onSolid: Ink;
  wash: Ink;
  edge: Ink;
  /** The board, painted behind a label so its dots do not run through it; null when it is unknown */
  board: Ink | null;
  /** What differs between two versions and what an answer means, and the sign in a badge */
  hues: Record<Hue, Ink>;
  /** The edges with a color of their own */
  colors: Record<ShapeColor, string>;
  onChange: Ink;
}

const f = (v: number): number => Math.round(v * 10) / 10;

/** The outline of a shape around its own middle */
export function outline(kind: NodeKind, w: number, h: number): string {
  let [x, y] = [w / 2, h / 2];
  if (kind === "choice") {
    // Rounding takes the tips off, so the sides start a little farther out: connectors end at the tips
    const cut = 9 / Math.hypot(x, y);
    [x, y] = [x / (1 - cut / 2), y / (1 - cut / 2)];
    const [cx, cy] = [f(x * cut), f(y * cut)];
    return `M${-cx} ${f(-y + cy)}Q0 ${f(-y)} ${cx} ${f(-y + cy)}L${f(x - cx)} ${-cy}Q${f(x)} 0 ${f(x - cx)} ${cy}L${cx} ${f(y - cy)}Q0 ${f(y)} ${-cx} ${f(y - cy)}L${f(-x + cx)} ${cy}Q${f(-x)} 0 ${f(-x + cx)} ${-cy}Z`;
  }
  if (kind === "store") return `M${-x} ${f(-y + LID)}A${x} ${LID} 0 0 1 ${x} ${f(-y + LID)}V${f(y - LID)}A${x} ${LID} 0 0 1 ${-x} ${f(y - LID)}Z`;
  const r = kind === "step" ? CARD_RADIUS : y;
  return `M${f(-x + r)} ${f(-y)}H${f(x - r)}A${r} ${r} 0 0 1 ${f(x)} ${f(-y + r)}V${f(y - r)}A${r} ${r} 0 0 1 ${f(x - r)} ${f(y)}H${f(-x + r)}A${r} ${r} 0 0 1 ${f(-x)} ${f(y - r)}V${f(-y + r)}A${r} ${r} 0 0 1 ${f(-x + r)} ${f(-y)}Z`;
}

/** Without the outline a label has on a board: it would cover the letters along with the line */
const STRUCK = `text-decoration="line-through" stroke="none"`;
/** What only one version has stays readable, and steps back */
const FADED = `opacity="0.6"`;

/** The corner of a shape its badge stands on, from the shape's middle */
export function badgeSpot(kind: NodeKind, w: number, h: number): FlowPoint {
  if (kind === "choice") return { x: f(-w / 4), y: f(-h / 4) };
  if (kind === "store") return { x: f(-w / 2), y: f(-h / 2 + LID) };
  // On the round of the corner
  const off = (kind === "step" ? CARD_RADIUS : h / 2) * (1 - Math.SQRT1_2);
  return { x: f(-w / 2 + off), y: f(-h / 2 + off) };
}

const SIGN: Record<ChangeKind, string> = { added: "M-3.5 0H3.5M0 -3.5V3.5", removed: "M-3.5 0H3.5", changed: "M-3.8 1C-2.4 -2 -1.2 -1.6 0 0S2.4 2 3.8 -1" };

function badge(s: Pick<SceneShape, "kind" | "w" | "h">, change: ChangeKind, ink: FlowInk): string {
  const { x, y } = badgeSpot(s.kind, s.w, s.h);
  return `<g class="fl-badge" transform="translate(${x} ${y})"><circle r="8" ${fill(ink.hues[change])}${ink.board ? ` ${stroke(ink.board)} stroke-width="2"` : ""}/><path d="${SIGN[change]}" fill="none" ${stroke(ink.onChange)} stroke-width="1.7" stroke-linecap="round"/></g>`;
}

/** What is inside a shape's group: its outline and what it says, around its own middle */
export function shapeMarkup(s: Pick<SceneShape, "kind" | "w" | "h" | "lines" | "was" | "move" | "change" | "gone" | "color">, ink: FlowInk): string {
  const d = outline(s.kind, s.w, s.h);
  const solid = s.kind === "start";
  const hue: Ink | null = s.color ? [ink.colors[s.color], 1] : s.change && ink.hues[s.change];
  const rim = hue ? `${stroke(hue)} stroke-width="1.8"` : solid ? "" : s.kind === "end" ? `${stroke(ink.text)} stroke-width="1.8"` : `${stroke(ink.rim)} stroke-width="1.2"`;
  const lid = s.kind === "store" ? `<path d="M${-s.w / 2} ${f(-s.h / 2 + LID)}A${s.w / 2} ${LID} 0 0 0 ${s.w / 2} ${f(-s.h / 2 + LID)}" fill="none" ${rim}/>` : "";
  // The text of a store stands in the middle of its side, under the lid
  const count = s.was.length + s.lines.length;
  const top = (s.kind === "store" ? LID : 0) - ((count + (s.move ? 1 : 0) - 1) * LINE) / 2 + FONT * 0.35;
  const title = s.move && s.move.text !== s.move.full ? `<title>${esc(s.move.full)}</title>` : "";
  const move = s.move ? `<text class="fl-move" y="${f(top + count * LINE)}" font-size="12" font-weight="400" ${fill(solid ? ink.onSolid : ink.muted)}>${esc(s.move.text)}</text>` : "";
  const text = [...s.was, ...s.lines].map((line, i) => `<text y="${f(top + i * LINE)}"${s.gone || i < s.was.length ? ` ${STRUCK} ${FADED}` : ""}>${esc(line)}</text>`).join("");
  return `${title}<path class="fl-shape" d="${d}" ${fill(solid ? ink.solid : ink.panel)} ${rim}/>${lid}<g class="fl-text" ${fill(solid ? ink.onSolid : ink.text)} text-anchor="middle" font-size="${FONT}" font-weight="500">${text}${move}</g>${s.change ? badge(s, s.change, ink) : ""}`;
}

/** A line through corners, rounded */
export function linePath(points: readonly FlowPoint[]): string {
  if (points.length < 2) return "";
  let d = `M${f(points[0].x)} ${f(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [p, c, n] = [points[i - 1], points[i], points[i + 1]];
    const toward = (q: FlowPoint): string => {
      const long = Math.hypot(q.x - c.x, q.y - c.y);
      const k = long ? Math.min(BENDS, long / 2) / long : 0;
      return `${f(c.x + (q.x - c.x) * k)} ${f(c.y + (q.y - c.y) * k)}`;
    };
    d += `L${toward(p)}Q${f(c.x)} ${f(c.y)} ${toward(n)}`;
  }
  const last = points[points.length - 1];
  return `${d}L${f(last.x)} ${f(last.y)}`;
}

/** The arrowhead at the end of a line that arrives in direction (dx, dy) */
export function headPath(end: FlowPoint, dx: number, dy: number): string {
  const back = (side: number): string => `${f(end.x - dx * HEAD - dy * HEAD_HALF * side)} ${f(end.y - dy * HEAD + dx * HEAD_HALF * side)}`;
  return `M${f(end.x)} ${f(end.y)}L${back(1)}L${back(-1)}Z`;
}

/** The direction a line arrives in */
export function arrival(points: readonly FlowPoint[]): [number, number] {
  const [p, q] = [points[points.length - 2], points[points.length - 1]];
  const long = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  return [(q.x - p.x) / long, (q.y - p.y) / long];
}

/** Leave a gap for every label the stroke passes under, even on a transparent drawing. */
export function strokes(points: readonly FlowPoint[], labels: readonly LabelBox[] = []): FlowPoint[][] {
  const [dx, dy] = arrival(points);
  const end = points[points.length - 1];
  const line = [...points.slice(0, -1), { x: end.x - dx * (HEAD - 1), y: end.y - dy * (HEAD - 1) }];
  if (!labels.length) return [line];
  const out: FlowPoint[][] = [];
  let part: FlowPoint[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]];
    const horizontal = p.y === q.y;
    const [a, b] = horizontal ? [p.x, q.x] : [p.y, q.y];
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    let free: number[][] | undefined;
    for (const r of labels) {
      const [hw, hh] = [r.w / 2 + LABEL_PAD, r.h / 2];
      if (horizontal ? Math.abs(p.y - r.y) >= hh : Math.abs(p.x - r.x) >= hw) continue;
      const [c, half] = horizontal ? [r.x, hw] : [r.y, hh];
      if (c + half <= lo || c - half >= hi) continue;
      free = cut(free ?? [[lo, hi]], c - half, c + half);
    }
    if (!free) {
      part.push(q);
      continue;
    }
    const point = (v: number): FlowPoint => (horizontal ? { x: v, y: p.y } : { x: p.x, y: v });
    for (const span of a < b ? free : free.reverse()) {
      const [start, stop] = a < b ? span : span.reverse();
      if (start !== a) {
        if (part.length > 1) out.push(part);
        part = [point(start)];
      }
      part.push(point(stop));
      if (stop !== b) {
        out.push(part);
        part = [];
      }
    }
    if (!free.length && part.length > 1) out.push(part);
    if (!free.length || !part.length) part = [q];
  }
  if (part.length > 1) out.push(part);
  return out;
}

export const DASH = "5 4";

/** What a connector says, after what it said before. The color of an answer is that of the new one only */
export function labelMarkup(l: Pick<SceneLine, "label" | "was" | "gone" | "change" | "outcome">, ink: FlowInk, x = 0): string {
  const { label, was, gone } = l;
  const { rows } = labelSize(l);
  if (rows) return rows.map((row, i) => {
    const dy = i ? LINE : -((rows.length - 1) * LINE) / 2;
    const style = row.before || gone ? ` ${STRUCK}${row.before && saidHue(l) ? ` ${fill(ink.muted)}` : ""}` : "";
    return `<tspan x="${f(x)}" dy="${dy}"${style}>${esc(row.text)}</tspan>`;
  }).join("");
  const before = was ? `<tspan ${STRUCK}${saidHue(l) ? ` ${fill(ink.muted)}` : ""}>${esc(was)}</tspan>` : "";
  if (!label) return before;
  return was || gone ? `${before}<tspan${was ? ` dx="${LABEL_GAP}"` : ""}${gone ? ` ${STRUCK}` : ""}>${esc(label)}</tspan>` : esc(label);
}

/** What the text of a connector is colored by, also in a drawing whose lines show what differs. On a line
 *  that is added or removed the same two colors would say two things */
export const saidHue = (l: Pick<SceneLine, "change" | "outcome">): Hue | null => (l.change === "added" || l.change === "removed" ? null : l.outcome);

/** What is inside a connector's group */
export function lineMarkup(l: SceneLine, ink: FlowInk, labels: readonly LabelBox[]): string {
  const end = l.points[l.points.length - 1];
  const hasLabel = l.label || l.was;
  const color = l.hue ? ink.hues[l.hue] : ink.line;
  const said = saidHue(l);
  const d = strokes(l.points, labels).map(linePath).join("");
  const label = hasLabel ? `<text class="fl-label" x="${f(l.at.x)}" y="${f(l.at.y + 4)}" text-anchor="middle" font-size="12" ${fill(said ? ink.hues[said] : ink.muted)}${ink.board ? ` ${stroke(ink.board)} stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : ""}>${labelMarkup(l, ink, l.at.x)}</text>` : "";
  return `<path class="fl-stroke" d="${d}" fill="none" ${stroke(color)} stroke-width="1.5"${l.gone ? ` ${FADED}` : ""}${l.async ? ` stroke-dasharray="${DASH}"` : ""}/><path class="fl-head" d="${headPath(end, ...arrival(l.points))}" ${fill(color)} ${stroke(color)} stroke-width="1" stroke-linejoin="round"${l.gone ? ` ${FADED}` : ""}/>${label}`;
}

/** What is inside a service's group, around the area's top left corner */
export function areaMarkup(a: Pick<SceneArea, "name" | "description" | "w" | "h">, ink: FlowInk, room: ReturnType<typeof headingRoom>): string {
  const full = ownName(a.name);
  const detail = a.description && shorten(a.description, 12, room.w - headingWidth(full, 13) - 8);
  const name = shorten(a.description && !detail ? full + "…" : full, 13, room.w);
  const title = name !== full || detail !== a.description ? `<title>${esc(full)}${a.description ? " " + esc(a.description) : ""}</title>` : "";
  const description = detail ? `<tspan dx="8" font-size="12" font-weight="400" ${fill(ink.muted)}>${esc(detail)}</tspan>` : "";
  return `<rect class="fl-area" width="${a.w}" height="${a.h}" rx="12" ${fill(ink.wash)} ${stroke(ink.edge)}/>${title}<text class="fl-area-name" x="${f(room.x)}" y="27" font-size="13" font-weight="600" ${fill(ink.text)}>${esc(name)}${description}</text>`;
}

/** The size of what stands over a version in `both` */
export const TITLE_SIZE = 15;
export const titleMarkup = (title: FlowScene["titles"][number], ink: FlowInk): string => `<text class="fl-title" x="${title.x}" y="${title.y}" font-size="${TITLE_SIZE}" font-weight="600" ${fill(ink.text)}>${esc(title.text)}</text>`;

/** The connectors in the order they are painted: what is gone under what stays, and what has a color over both */
export function painted(lines: readonly SceneLine[]): SceneLine[] {
  const level = (l: SceneLine): number => (l.gone ? 0 : l.change ? 3 : l.hue ? 2 : 1);
  return [...lines].sort((a, b) => level(a) - level(b));
}

/** The whole scene, in the order it is painted */
export function sceneMarkup(scene: FlowScene, ink: FlowInk): string {
  const labels = scene.lines.filter((l) => l.label || l.was).map((l) => labelBox(l));
  return [
    ...scene.titles.map((t) => titleMarkup(t, ink)),
    ...scene.areas.map((a) => `<g class="fl-service" data-service="${esc(ownName(a.name))}" transform="translate(${a.x} ${a.y})">${areaMarkup(a, ink, headingRoom(a, scene.areas))}</g>`),
    ...painted(scene.lines).map((l) => `<g class="fl-line" data-from="${esc(ownName(l.from))}" data-to="${esc(ownName(l.to))}">${lineMarkup(l, ink, labels)}</g>`),
    ...scene.shapes.map((s) => `<g class="fl-node" data-name="${esc(ownName(s.name))}" transform="translate(${s.x} ${s.y})">${shapeMarkup(s, ink)}</g>`),
  ].join("\n");
}

export interface FlowSvgOptions {
  /** graphite (default, no background), light or dark (a whiteboard) */
  look?: SvgLook;
  /** Which way a flow without a layout of its own is read. Default: "right" */
  direction?: Direction;
  /** Of a flow that holds two versions: one of them ("as-is", "to-be"), the two next to each other
   *  ("both"), or over each other with what differs marked ("changes", the default) */
  view?: FlowView;
  /** For an SVG file of its own: graphite then follows the reader's light or dark setting */
  standalone?: boolean;
}

export interface FlowSvgResult {
  svg: string;
  width: number;
  height: number;
  /** Where every part is */
  scene: FlowScene;
}

/** Empty board around a drawing */
const MARGIN = 24;

/** Draw a flow. The layout needs ELK (`new ELK()` from elkjs) unless the document has its own */
export async function toFlowSvg(model: FlowModel, elk: ElkLike, options: FlowSvgOptions = {}): Promise<FlowSvgResult> {
  const direction = options.direction ?? "right";
  return sceneSvg(viewScene(model, await layoutFlow(model, elk, direction), direction, options.view ?? "changes"), options);
}

/** A scene as a drawing of its own */
export function sceneSvg(scene: FlowScene, options: Omit<FlowSvgOptions, "direction" | "view"> = {}): FlowSvgResult {
  const { look = "graphite", standalone = false } = options;
  const stage = stageOf(look);
  // The board's dots keep their places under the shapes: the drawing starts on one of them
  const from = { x: Math.floor((scene.bounds.x - MARGIN) / GRID_STEP) * GRID_STEP, y: Math.floor((scene.bounds.y - MARGIN) / GRID_STEP) * GRID_STEP };
  const width = Math.ceil(scene.bounds.x + scene.bounds.w + MARGIN - from.x);
  const height = Math.ceil(scene.bounds.y + scene.bounds.h + MARGIN - from.y);
  const board = stage ? stageSvg(stage, (name) => `fl-${name}`, width, height) : null;
  const count = new Set(scene.shapes.map((s) => ownName(s.name))).size;
  const label = `Flowchart: ${count} ${count === 1 ? "shape" : "shapes"}`;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" class="rz rz-${look}" role="img" aria-label="${label}" font-family="${SANS}">`,
    standalone && !stage ? STANDALONE_STYLE : "",
    board ? `<defs>${board.defs}</defs>${board.under}` : "",
    `<g transform="translate(${-from.x} ${-from.y})">`,
    sceneMarkup(scene, flowInk(look)),
    "</g></svg>",
  ].filter(Boolean).join("\n");
  return { svg, width, height, scene };
}

/** The colors of an edge, each 3 to 1 or more against what is around it. graphite, whose page may be light
 *  or dark, takes tones between the two */
const EDGES: Record<"light" | "dark" | "ink", Record<ShapeColor, string>> = {
  light: { red: "#D92D20", orange: "#D9580A", yellow: "#B07D00", green: "#1A7F37", teal: "#0E7C86", blue: "#2563EB", purple: "#7C3AED", pink: "#C9317F" },
  dark: { red: "#F97066", orange: "#FB923C", yellow: "#FACC15", green: "#3FB950", teal: "#2DD4BF", blue: "#60A5FA", purple: "#A78BFA", pink: "#F472B6" },
  ink: { red: "#E5484D", orange: "#D9660A", yellow: "#A88200", green: "#2A9D4A", teal: "#0F968C", blue: "#3B82F6", purple: "#8E63EF", pink: "#D9468F" },
};

/** The paint of a look. graphite does not know its background, so its solid shape is a stronger wash */
function flowInk(look: SvgLook): FlowInk {
  const stage = stageOf(look);
  const { text, muted, line } = inkOf(look);
  const area = areaInk(look);
  const { added, removed, changed } = diffInk(look);
  const hues: FlowInk["hues"] = { added: [added, 1], removed: [removed, 1], changed: [changed, 1], pass: [added, 1], fail: [removed, 1] };
  const colors = EDGES[stage ? (stage.dark ? "dark" : "light") : "ink"];
  if (stage) return { text, muted, line, hues, colors, onChange: [stage.base, 1], ...area, panel: [stage.panel, 1], rim: stage.rim, solid: text, onSolid: [stage.base, 1], board: [stage.base, 1] };
  return { text, muted, line, hues, colors, onChange: ["#FFFFFF", 1], ...area, panel: [text[0], 0.03], rim: [text[0], 0.32], solid: [text[0], 0.16], onSolid: text, board: null };
}
