// The drawing of a flow: the outlines, the connectors and the areas, as SVG text. The colors, the
// type and the board are the schema drawing's (../svg.ts), so both kinds of document look like one
// product. The parts are exported for the canvas, which draws the same shapes and moves them.

import type { ChangeKind } from "../diff.ts";
import { CARD_RADIUS, type ElkLike, GRID_STEP, type Ink, STANDALONE_STYLE, type SvgLook, areaInk, diffInk, esc, fill, inkOf, sansFont, stageOf, stageSvg, stroke } from "../svg.ts";
import { t } from "../words.ts";
import type { NodeKind, ShapeColor } from "./ast.ts";
import { foldFlow } from "./fold.ts";
import { CARD, type Direction, FONT, type FlowBox, LABEL_GAP, LABEL_PAD, LINE, cardHead, diamond, headingWidth, labelSize, layoutFlow, shorten } from "./geometry.ts";
import { hasLanes, inLanes, layoutLanes } from "./lanes.ts";
import type { FlowModel, FlowPoint } from "./model.ts";
import { BADGE, type FlowScene, type FlowView, HEAD, type Hue, LEGEND, type LabelBox, type SceneArea, type SceneLine, type SceneShape, cut, headingRoom, labelBox, lineHasBadge, ownName, viewScene } from "./scene.ts";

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

/** The outline of a shape around its own middle, or around `at` */
export function outline(kind: NodeKind, w: number, h: number, at: FlowPoint = { x: 0, y: 0 }): string {
  const X = (v: number): number => f(at.x + v);
  const Y = (v: number): number => f(at.y + v);
  if (kind === "choice") {
    const { x, y, cut } = diamond(w, h);
    const [cx, cy] = [f(x * cut), f(y * cut)];
    return `M${X(-cx)} ${Y(-y + cy)}Q${X(0)} ${Y(-y)} ${X(cx)} ${Y(-y + cy)}L${X(x - cx)} ${Y(-cy)}Q${X(x)} ${Y(0)} ${X(x - cx)} ${Y(cy)}L${X(cx)} ${Y(y - cy)}Q${X(0)} ${Y(y)} ${X(-cx)} ${Y(y - cy)}L${X(-x + cx)} ${Y(cy)}Q${X(-x)} ${Y(0)} ${X(-x + cx)} ${Y(-cy)}Z`;
  }
  const [x, y] = [w / 2, h / 2];
  if (kind === "store") return `M${X(-x)} ${Y(-y + LID)}A${x} ${LID} 0 0 1 ${X(x)} ${Y(-y + LID)}V${Y(y - LID)}A${x} ${LID} 0 0 1 ${X(-x)} ${Y(y - LID)}Z`;
  const r = kind === "step" ? CARD_RADIUS : y;
  return `M${X(-x + r)} ${Y(-y)}H${X(x - r)}A${r} ${r} 0 0 1 ${X(x)} ${Y(-y + r)}V${Y(y - r)}A${r} ${r} 0 0 1 ${X(x - r)} ${Y(y)}H${X(-x + r)}A${r} ${r} 0 0 1 ${X(-x)} ${Y(y - r)}V${Y(-y + r)}A${r} ${r} 0 0 1 ${X(-x + r)} ${Y(-y)}Z`;
}

/** Without the outline a label has on a board: it would cover the letters along with the line */
const STRUCK = `text-decoration="line-through" stroke="none"`;
/** What only one version has stays readable, and steps back */
const FADE = 0.6;
const FADED = `opacity="${FADE}"`;

/** The corner of a shape its badge stands on, from the shape's middle */
export function badgeSpot(kind: NodeKind, w: number, h: number): FlowPoint {
  if (kind === "choice") return { x: f(-w / 4), y: f(-h / 4) };
  if (kind === "store") return { x: f(-w / 2), y: f(-h / 2 + LID) };
  // On the round of the corner
  const off = (kind === "step" ? CARD_RADIUS : h / 2) * (1 - Math.SQRT1_2);
  return { x: f(-w / 2 + off), y: f(-h / 2 + off) };
}

const SIGN: Record<ChangeKind, string> = { added: "M-3.5 0H3.5M0 -3.5V3.5", removed: "M-3.5 0H3.5", changed: "M-3.8 1C-2.4 -2 -1.2 -1.6 0 0S2.4 2 3.8 -1" };

/** What is in the group of a badge, around its middle */
export function badgeMarkup(change: ChangeKind, ink: FlowInk): string {
  return `<circle r="${BADGE}" ${fill(ink.hues[change])}${ink.board ? ` ${stroke(ink.board)} stroke-width="2"` : ""}/><path d="${SIGN[change]}" fill="none" ${stroke(ink.onChange)} stroke-width="1.7" stroke-linecap="round"/>`;
}

/** What a folded service says inside its outline. The heading is the schema drawing's: a band with the name */
function cardMarkup(card: NonNullable<FlowBox["card"]>, { w, h, gone }: Pick<SceneShape, "w" | "h" | "gone">, ink: FlowInk): string {
  const [left, top, head] = [-w / 2, -h / 2, cardHead(card)];
  const room = w - 2 * CARD.pad;
  const [name, description] = [shorten(card.service, FONT, room), shorten(card.description ?? "", 12, room)];
  const title = name !== card.service || description !== (card.description ?? "") ? `<title>${esc(card.service)}${card.description ? " " + esc(card.description) : ""}</title>` : "";
  const r = CARD_RADIUS;
  const band = `M${left} ${top + head}V${top + r}A${r} ${r} 0 0 1 ${left + r} ${top}H${-left - r}A${r} ${r} 0 0 1 ${-left} ${top + r}V${top + head}Z`;
  const line = (y: number, text: string, more = "") => `<text x="${left + CARD.pad}" y="${f(top + y)}"${more}>${text}</text>`;
  const quiet = `font-size="12" font-weight="400" ${fill(ink.muted)}`;
  const { was, count: n } = card;
  const count = was === undefined ? t(n === 1 ? "{n} shape" : "{n} shapes", { n }) : t(n === 1 ? "{was} → {n} shape" : "{was} → {n} shapes", { was, n });
  return `${title}<path class="fl-card" d="${band}" ${fill(ink.wash)}/><path d="M${left} ${top + head}H${-left}" fill="none" ${stroke(ink.edge)}/><g class="fl-text" ${fill(ink.text)} font-size="${FONT}" font-weight="600">${line(23, esc(name), gone ? ` ${STRUCK} ${FADED}` : "")}${card.description ? line(42, esc(description), ` ${quiet}`) : ""}${line(head + 19.5, count, ` ${quiet}`)}</g>`;
}

/** What is inside a shape's group: its outline and what it says, around its own middle */
export function shapeMarkup(s: Pick<SceneShape, "kind" | "w" | "h" | "lines" | "was" | "move" | "change" | "gone" | "color" | "card">, ink: FlowInk): string {
  const d = outline(s.kind, s.w, s.h);
  const solid = s.kind === "start";
  const color = s.color ? ink.colors[s.color] : s.change && ink.hues[s.change][0];
  const hue: Ink | null = color ? [color, s.gone ? FADE : 1] : null;
  const spot = badgeSpot(s.kind, s.w, s.h);
  const rim = hue ? `${stroke(hue)} stroke-width="1.8"` : solid ? "" : s.kind === "end" ? `${stroke(ink.text)} stroke-width="1.8"` : `${stroke(ink.rim)} stroke-width="1.2"`;
  const lid = s.kind === "store" ? `<path d="M${-s.w / 2} ${f(-s.h / 2 + LID)}A${s.w / 2} ${LID} 0 0 0 ${s.w / 2} ${f(-s.h / 2 + LID)}" fill="none" ${rim}/>` : "";
  // The text of a store stands in the middle of its side, under the lid
  const count = s.was.length + s.lines.length;
  const top = (s.kind === "store" ? LID : 0) - ((count + (s.move ? 1 : 0) - 1) * LINE) / 2 + FONT * 0.35;
  const title = s.move && s.move.text !== s.move.full ? `<title>${esc(s.move.full)}</title>` : "";
  const move = s.move ? `<text class="fl-move" y="${f(top + count * LINE)}" font-size="12" font-weight="400" ${fill(solid ? ink.onSolid : ink.muted)}>${esc(s.move.text)}</text>` : "";
  const text = [...s.was, ...s.lines].map((line, i) => `<text y="${f(top + i * LINE)}"${s.gone || i < s.was.length ? ` ${STRUCK} ${FADED}` : ""}>${esc(line)}</text>`).join("");
  const said = s.card ? cardMarkup(s.card, s, ink) : `<g class="fl-text" ${fill(solid ? ink.onSolid : ink.text)} text-anchor="middle" font-size="${FONT}" font-weight="500">${text}${move}</g>`;
  return `${title}<path class="fl-shape" d="${d}" ${fill(solid ? ink.solid : ink.panel)} ${rim}/>${lid}${said}${s.change ? `<g class="fl-badge" transform="translate(${spot.x} ${spot.y})">${badgeMarkup(s.change, ink)}</g>` : ""}`;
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

/** What a connector says, after what it said before. The color and the weight are those of the new one only */
export function labelMarkup(l: Pick<SceneLine, "label" | "was" | "gone">, ink: FlowInk, x = 0): string {
  const { label, was, gone } = l;
  const before = `${STRUCK} font-weight="400" ${fill([ink.text[0], FADE])}`;
  const { rows } = labelSize(l);
  if (rows) return rows.map((row, i) => {
    const dy = i ? LINE : -((rows.length - 1) * LINE) / 2;
    const style = row.before ? ` ${before}` : gone ? ` ${STRUCK}` : "";
    return `<tspan x="${f(x)}" dy="${dy}"${style}>${esc(row.text)}</tspan>`;
  }).join("");
  const old = was ? `<tspan ${before}>${esc(was)}</tspan>` : "";
  if (!label) return old;
  return was || gone ? `${old}<tspan${was ? ` dx="${LABEL_GAP}"` : ""}${gone ? ` ${STRUCK}` : ""}>${esc(label)}</tspan>` : esc(label);
}

/** A band is behind what differs, so the color of a line stays free for what an answer means. What is gone
 *  steps back instead */
export const isBanded = (part: Pick<SceneLine, "change" | "gone">): boolean => part.change !== null && !part.gone;
/** The way of the band behind all that differs in one way: a single stroke is no stronger where parts meet */
export const bandPath = (kind: ChangeKind, { lines, shapes }: Pick<FlowScene, "lines" | "shapes">): string =>
  [...lines.filter((l) => l.change === kind && isBanded(l)).map((l) => linePath(l.points)), ...shapes.filter((s) => s.change === kind && isBanded(s)).map((s) => outline(s.kind, s.w, s.h, s))].join("");
export const bandMarkup = (kind: ChangeKind, d: string, { hues }: FlowInk): string => `<path class="fl-diff" d="${d}" fill="none" ${stroke([hues[kind][0], 0.2])} stroke-width="13" stroke-linejoin="round"/>`;
export const CHANGE_KINDS: readonly ChangeKind[] = ["removed", "changed", "added"];

/** What is inside a connector's group */
export function lineMarkup(l: SceneLine, ink: FlowInk, labels: readonly LabelBox[]): string {
  const end = l.points[l.points.length - 1];
  const hasLabel = l.label || l.was;
  const banded = isBanded(l);
  const color = l.hue ? ink.hues[l.hue] : banded ? ink.muted : ink.line;
  const words = l.hue ? ink.hues[l.hue] : banded ? ink.text : ink.muted;
  const halo = ink.board && !banded ? ` ${stroke(ink.board)} stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : "";
  const d = strokes(l.points, labels).map(linePath).join("");
  const label = hasLabel ? `<text class="fl-label" x="${f(l.at.x)}" y="${f(l.at.y + 4)}" text-anchor="middle" font-size="12"${banded ? ` font-weight="500"` : ""} ${fill(words)}${halo}>${labelMarkup(l, ink, l.at.x)}</text>` : "";
  return `<path class="fl-stroke" d="${d}" fill="none" ${stroke(color)} stroke-width="1.5"${l.gone ? ` ${FADED}` : ""}${l.async ? ` stroke-dasharray="${DASH}"` : ""}/><path class="fl-head" d="${headPath(end, ...arrival(l.points))}" ${fill(color)} ${stroke(color)} stroke-width="1" stroke-linejoin="round"${l.gone ? ` ${FADED}` : ""}/>${label}${lineHasBadge(l) ? `<g class="fl-badge" transform="translate(${f(l.at.x)} ${f(l.at.y)})">${badgeMarkup("removed", ink)}</g>` : ""}`;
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

/** What the colors mean. A swatch is a small shape, so its edge looks as it does on the shapes */
export function legendMarkup(legend: FlowScene["legend"], ink: FlowInk): string {
  const halo = ink.board ? ` ${stroke(ink.board)} stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : "";
  return legend.map(({ color, lines, x, y }) => {
    const words = lines.map((line, i) => `<tspan x="${f(x + LEGEND.words)}" y="${f(y + LINE / 2 + 4 + i * LINE)}">${esc(line)}</tspan>`).join("");
    return `<rect class="fl-swatch" x="${f(x + 1)}" y="${f(y + 1)}" width="${LEGEND.swatch}" height="${LINE - 2}" rx="5" ${fill(ink.panel)} ${stroke([ink.colors[color], 1])} stroke-width="1.8"/><text class="fl-meaning" font-size="${LEGEND.font}" ${fill(ink.muted)}${halo}>${words}</text>`;
  }).join("");
}

/** The connectors in the order they are painted: what is gone under what stays, and what differs over both */
export function painted(lines: readonly SceneLine[]): SceneLine[] {
  const level = (l: SceneLine): number => (l.gone ? 0 : l.change ? 3 : l.hue ? 2 : 1);
  return [...lines].sort((a, b) => level(a) - level(b));
}

/** The whole scene, in the order it is painted */
export function sceneMarkup(scene: FlowScene, ink: FlowInk): string {
  const labels = scene.lines.filter((l) => l.label || l.was).map((l) => labelBox(l));
  const bands = CHANGE_KINDS.map((kind) => [kind, bandPath(kind, scene)] as const).filter(([, d]) => d);
  return [
    ...scene.titles.map((t) => titleMarkup(t, ink)),
    ...scene.areas.map((a) => `<g class="fl-service" data-service="${esc(ownName(a.name))}" transform="translate(${a.x} ${a.y})">${areaMarkup(a, ink, headingRoom(a, scene.areas))}</g>`),
    ...bands.map(([kind, d]) => bandMarkup(kind, d, ink)),
    ...painted(scene.lines).map((l) => `<g class="fl-line" data-from="${esc(ownName(l.from))}" data-to="${esc(ownName(l.to))}">${lineMarkup(l, ink, labels)}</g>`),
    ...scene.shapes.map((s) => `<g class="fl-node" data-name="${esc(ownName(s.name))}"${s.card ? ` data-service="${esc(s.card.service)}"` : ""} transform="translate(${s.x} ${s.y})">${shapeMarkup(s, ink)}</g>`),
    ...(scene.legend.length ? [`<g class="fl-legend">${legendMarkup(scene.legend, ink)}</g>`] : []),
  ].join("\n");
}

export interface FlowSvgOptions {
  /** graphite (default, no background), light or dark (a whiteboard) */
  look?: SvgLook;
  /** Which way a flow without a layout of its own is read. Default: "right" */
  direction?: Direction;
  /** One lane for each service, side by side, with the flow running through them in the order of time. A flow
   *  without services or with a layout of its own keeps its places. Default: false */
  lanes?: boolean;
  /** Of a flow that holds two versions: one of them ("as-is", "to-be"), the two next to each other
   *  ("both"), or over each other with what differs marked ("changes", the default) */
  view?: FlowView;
  /** Services drawn as one card each: only the connections that cross their border are drawn. A flow
   *  with one of them is laid out anew, also when the document has its own layout */
  fold?: readonly string[];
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

/** Draw a flow. The layout needs ELK (`new ELK()` from elkjs) unless the document has its own or it is in lanes */
export async function toFlowSvg(model: FlowModel, elk: ElkLike, options: FlowSvgOptions = {}): Promise<FlowSvgResult> {
  const direction = options.direction ?? "right";
  if (options.fold) model = foldFlow(model, options.fold);
  const lanes = options.lanes && hasLanes(model) ? layoutLanes(model, direction) : null;
  const at = lanes?.at ?? await layoutFlow(model, elk, direction);
  return sceneSvg(viewScene(lanes ? inLanes(model, lanes.areas) : model, at, direction, options.view ?? "changes"), options);
}

/** A scene as a drawing of its own */
export function sceneSvg(scene: FlowScene, options: Omit<FlowSvgOptions, "direction" | "lanes" | "view" | "fold"> = {}): FlowSvgResult {
  const { look = "graphite", standalone = false } = options;
  const stage = stageOf(look);
  // The board's dots keep their places under the shapes: the drawing starts on one of them
  const from = { x: Math.floor((scene.bounds.x - MARGIN) / GRID_STEP) * GRID_STEP, y: Math.floor((scene.bounds.y - MARGIN) / GRID_STEP) * GRID_STEP };
  const width = Math.ceil(scene.bounds.x + scene.bounds.w + MARGIN - from.x);
  const height = Math.ceil(scene.bounds.y + scene.bounds.h + MARGIN - from.y);
  const board = stage ? stageSvg(stage, (name) => `fl-${name}`, width, height) : null;
  const count = (card: boolean) => new Set(scene.shapes.filter((s) => !!s.card === card).map((s) => ownName(s.name))).size;
  const [shapes, cards] = [count(false), count(true)];
  const parts = [t(shapes === 1 ? "{n} shape" : "{n} shapes", { n: shapes })];
  if (cards) parts.push(t(cards === 1 ? "{n} folded service" : "{n} folded services", { n: cards }));
  const label = t("Flowchart: {parts}", { parts: parts.join(", ") });
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" class="rz rz-${look}" role="img" aria-label="${label}" font-family="${sansFont()}">`,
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
  const colors = EDGES[stage ? (stage.dark ? "dark" : "light") : "ink"];
  // Green and red are taken by the answers: what is added is blue here, and what is removed gray
  const { added: pass, removed: fail, changed } = diffInk(look);
  const hues: FlowInk["hues"] = { added: [colors.blue, 1], removed: stage ? muted : ["#8E8E93", 1], changed: [changed, 1], pass: [pass, 1], fail: [fail, 1] };
  if (stage) return { text, muted, line, hues, colors, onChange: [stage.base, 1], ...area, panel: [stage.panel, 1], rim: stage.rim, solid: text, onSolid: [stage.base, 1], board: [stage.base, 1] };
  return { text, muted, line, hues, colors, onChange: ["#FFFFFF", 1], ...area, panel: [text[0], 0.03], rim: [text[0], 0.32], solid: [text[0], 0.16], onSolid: text, board: null };
}
