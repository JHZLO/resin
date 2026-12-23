// The size of every shape and where it stands. Sizes come from the text rule of the drawing
// (../svg.ts), not from a font, so a flow has one layout everywhere.
//
// Positions are of the middle of a shape, on a grid of STEP units. Widths are whole grid steps, so
// the sides of two shapes with one middle line up as well.

import { type ElkLike, sansW } from "../svg.ts";
import type { FlowLink, FlowModel, FlowPoint, FlowShape } from "./model.ts";

/** Positions snap to this. The dots of the board are two steps apart */
export const STEP = 12;
export const FONT = 13;
export const LINE = 18;
/** Where a service's area ends around its shapes; the top has its name. Half a step off the grid, so
 *  its edges never lie on the middle line of a shape, where connectors run */
export const AREA = { top: 42, side: 18, bottom: 18 };

/** Half the room a label takes across a vertical stretch of its connector */
export const LABEL_HALF = 10;
/** Room between a label and the ends of the line cut for it */
export const LABEL_PAD = 6;

export type Direction = "right" | "down";

export interface FlowBox {
  name: string;
  /** The middle */
  x: number;
  y: number;
  w: number;
  h: number;
  /** What the shape says, wrapped */
  lines: string[];
  /** What it said before, wrapped, when that is shown above what it says */
  was: string[];
}

export const snap = (v: number): number => Math.round(v / STEP) * STEP;
/** The same for the edge of an area, half a step off the grid */
export const snapEdge = (v: number): number => snap(v - STEP / 2) + STEP / 2;
const wide = (v: number): number => Math.ceil(v / (2 * STEP)) * 2 * STEP;

/** Break a text where it has a line break, and at spaces into lines no wider than `max`; a word that is
 *  wider breaks inside */
export const wrap = (text: string, max: number, size = FONT): string[] => text.split("\n").flatMap((line) => wrapLine(line, max, size));

function wrapLine(text: string, max: number, size: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const joined = line ? `${line} ${word}` : word;
    if (sansW(joined, size) <= max) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const ch of word) {
      if (line && sansW(line + ch, size) > max) {
        lines.push(line);
        line = "";
      }
      line += ch;
    }
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

/** A shape's size from its kind and what it says, also before when the shape holds both */
export function sizeOf(shape: Pick<FlowShape, "kind" | "label" | "change">): Pick<FlowBox, "w" | "h" | "lines" | "was"> {
  const { kind, label } = shape;
  const said = (text: string) => wrap(text, kind === "choice" ? 116 : kind === "store" ? 148 : 172);
  const before = shape.change?.was?.label;
  const text = { lines: said(label), was: before !== undefined && before !== label ? said(before) : [] };
  const all = [...text.was, ...text.lines];
  const tw = all.reduce((m, l) => Math.max(m, sansW(l, FONT)), 0);
  const th = all.length * LINE;
  if (kind === "choice") {
    // The corners of the text stay inside the diamond: tw / w + th / h < 1
    const h = Math.max(72, th * 2 + 24);
    return { w: Math.max(120, wide(tw / (0.94 - th / h))), h, ...text };
  }
  if (kind === "store") return { w: Math.max(96, wide(tw + 32)), h: th + 46, ...text };
  if (kind === "step") return { w: Math.max(120, wide(tw + 32)), h: th + 30, ...text };
  return { w: Math.max(96, wide(tw + 40)), h: th + 22, ...text };
}

/** Between what a connector said before and what it says */
export const LABEL_GAP = 6;

/** The room that takes which a connector says, after what it said before when it shows both */
export const labelWidth = ({ label, was }: { label: string | null; was?: string | null }): number => (was ? sansW(was, 12) : 0) + (was && label ? LABEL_GAP : 0) + (label ? sansW(label, 12) : 0);

/** What a connection said before, when that is not what it says */
export const saidBefore = ({ label, change }: Pick<FlowLink, "label" | "change">): string | null => (change?.was && change.was.label !== label ? change.was.label : null);

/** Middles for every shape: the ones put by hand, or a layered layout along `direction` */
export async function layoutFlow(model: FlowModel, elk: ElkLike, direction: Direction): Promise<Map<string, FlowPoint>> {
  if (model.placed) return placeFlow(model, direction);
  const down = direction === "down";
  const id = new Map(model.shapes.map((s, i) => [s.name, `n${i}`]));
  const service = new Map(model.shapes.map((s) => [s.name, s.service]));
  const block = new Map(model.services.map((s, i) => [s.name, `s${i}`]));
  const inside = (name: string | null) => model.shapes.filter((s) => s.service === name);
  // The service a connection stays in, and what it connects there: from one service to another it
  // connects the services
  const home = (c: FlowLink) => (service.get(c.from) === service.get(c.to) ? service.get(c.from)! : null);
  const ends = (c: FlowLink) => {
    const end = (name: string) => (service.get(name) === home(c) ? id.get(name)! : block.get(service.get(name)!)!);
    return [end(c.from), end(c.to)] as const;
  };
  const rank = new Map(
    [null, ...block.keys()].flatMap((name) => [
      ...running([...inside(name).map((s) => id.get(s.name)!), ...(name === null ? block.values() : [])], model.connections.filter((c) => home(c) === name).map(ends)),
    ]),
  );
  // A connection that closes a loop leads back around the shapes, where its label has room anyway
  const back = (c: FlowLink) => rank.get(ends(c)[1])! < rank.get(ends(c)[0])!;
  // ELK reads the room between shapes from the block they are in. Layers are as far apart as the
  // widest label between them needs: beside it the line turns, and ends in its arrowhead
  const spacing = (name: string | null) => {
    const ahead = model.connections.filter((c) => c.from !== c.to && home(c) === name && !back(c));
    const widest = down ? 0 : ahead.reduce((m, c) => Math.max(m, labelWidth({ label: c.label, was: saidBefore(c) })), 0);
    return {
      "elk.spacing.nodeNode": "36",
      "elk.spacing.edgeNode": "24",
      "elk.layered.spacing.nodeNodeBetweenLayers": `${Math.max(72, widest && widest + 2 * LABEL_PAD + 56)}`,
      "elk.layered.spacing.edgeNodeBetweenLayers": "24",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    };
  };
  const node = (s: FlowShape) => {
    const { w, h } = sizeOf(s);
    const own = id.get(s.name)!;
    // Connections meet a shape in the middle of a side, so shapes in a row get one middle line
    const port = (side: "in" | "out", x: number, y: number) => ({ id: `${own}${side}`, x, y, width: 0, height: 0, layoutOptions: {} });
    const ports = down ? [port("in", w / 2, 0), port("out", w / 2, h)] : [port("in", 0, h / 2), port("out", w, h / 2)];
    return { id: own, width: w, height: h, ports, layoutOptions: { "elk.portConstraints": "FIXED_POS" } };
  };
  const byRank = (a: { id: string }, b: { id: string }) => rank.get(a.id)! - rank.get(b.id)!;
  const children = [
    ...inside(null).map(node),
    ...model.services.flatMap(({ name }) =>
      inside(name).length
        ? [{
            id: block.get(name)!,
            children: inside(name).map(node).sort(byRank),
            layoutOptions: { ...spacing(name), "elk.padding": `[top=${AREA.top},left=${AREA.side},bottom=${AREA.bottom},right=${AREA.side}]` },
          }]
        : [],
    ),
  ].sort(byRank);
  const out = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": down ? "DOWN" : "RIGHT",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      // The shapes are in the order the flow runs: a connection against it closes a loop
      "elk.layered.cycleBreaking.strategy": "MODEL_ORDER",
      ...spacing(null),
      "elk.spacing.componentComponent": "72",
    },
    children,
    // A shape connected to itself does not move anything
    edges: model.connections.flatMap((c, i) => (c.from === c.to ? [] : [{ id: `e${i}`, sources: [`${id.get(c.from)}out`], targets: [`${id.get(c.to)}in`] }])),
  });
  const at = new Map<string, FlowPoint>();
  const walk = (nodes: NonNullable<typeof out.children>, x: number, y: number) => {
    for (const n of nodes) {
      const [left, top] = [x + (n.x ?? 0), y + (n.y ?? 0)];
      if (n.children?.length) walk(n.children, left, top);
      else at.set(model.shapes[Number(n.id.slice(1))].name, { x: snap(left + (n.width ?? 0) / 2), y: snap(top + (n.height ?? 0) / 2) });
    }
  };
  walk(out.children ?? [], 0, 0);
  return at;
}

/** The order a flow runs in, whatever order it is written in. A loop begins where the flow enters it */
function running(ids: readonly string[], links: readonly (readonly [string, string])[]): Map<string, number> {
  const ways = links.filter(([from, to]) => from !== to);
  const before = new Map<string, string[]>(ids.map((id) => [id, []]));
  const seen = new Set<string>();
  const onTheWay = new Set<string>();
  const visit = (id: string) => {
    seen.add(id);
    onTheWay.add(id);
    for (const [from, to] of ways) {
      // Back to a shape on the way here: this closes a loop, and says nothing about the order
      if (from !== id || onTheWay.has(to)) continue;
      before.get(to)!.push(id);
      if (!seen.has(to)) visit(to);
    }
    onTheWay.delete(id);
  };
  for (const id of [...ids.filter((id) => !ways.some(([, to]) => to === id)), ...ids]) if (!seen.has(id)) visit(id);
  const out = new Map<string, number>();
  while (out.size < ids.length) out.set(ids.find((id) => !out.has(id) && before.get(id)!.every((from) => out.has(from)))!, out.size);
  return out;
}

/** A layout set by hand. A shape without a position goes next to the one that leads to it, on free ground */
export function placeFlow(model: FlowModel, direction: Direction): Map<string, FlowPoint> {
  const at = new Map<string, FlowPoint>();
  for (const s of model.shapes) if (s.at) at.set(s.name, s.at);
  const byName = new Map(model.shapes.map((s) => [s.name, s]));
  // In document order, again and again: a chain of new shapes follows the first one that has a place
  let waiting = model.shapes.filter((s) => !s.at);
  while (waiting.length) {
    const next = waiting.find((s) => model.connections.some((c) => c.to === s.name && at.has(c.from))) ?? waiting[0];
    const before = model.connections.find((c) => c.to === next.name && at.has(c.from));
    at.set(next.name, beside(model, at, next, before ? byName.get(before.from)! : null, direction));
    waiting = waiting.filter((s) => s !== next);
  }
  return at;
}

/** Free ground for `shape` one step past `from` along `direction`; without `from`, past everything. The
 *  first shape of a service whose area has a size goes into that area */
export function beside(model: FlowModel, at: ReadonlyMap<string, FlowPoint>, shape: Pick<FlowShape, "kind" | "label" | "change"> & { service?: string | null }, from: FlowShape | null, direction: Direction | "left" | "up"): FlowPoint {
  const size = sizeOf(shape);
  const boxes = model.shapes.flatMap((s) => {
    const p = at.get(s.name);
    return p ? [{ ...p, ...sizeOf(s) }] : [];
  });
  const across = direction === "right" || direction === "left";
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  let x = 0;
  let y = 0;
  const p = from && at.get(from.name);
  const area = model.services.find((s) => s.name === shape.service)?.area;
  if (area && !model.shapes.some((s) => s.service === shape.service && at.has(s.name))) [x, y] = [area.x + AREA.side + size.w / 2, area.y + AREA.top + size.h / 2];
  else if (from && p) {
    const own = sizeOf(from);
    x = across ? p.x + sign * ((own.w + size.w) / 2 + 72) : p.x;
    y = across ? p.y : p.y + sign * ((own.h + size.h) / 2 + 60);
  } else if (boxes.length) {
    x = across ? Math.min(...boxes.map((b) => b.x)) : Math.max(...boxes.map((b) => b.x + b.w / 2)) + 48 + size.w / 2;
    y = across ? Math.max(...boxes.map((b) => b.y + b.h / 2)) + 48 + size.h / 2 : Math.min(...boxes.map((b) => b.y));
  }
  const free = (px: number, py: number) => boxes.every((b) => Math.abs(b.x - px) >= (b.w + size.w) / 2 + 20 || Math.abs(b.y - py) >= (b.h + size.h) / 2 + 20);
  // Step sideways, one side and then the other, until nothing is in the way
  for (let k = 0; k < 200; k++) {
    const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * STEP * 2;
    const at = across ? { x: snap(x), y: snap(y + off) } : { x: snap(x + off), y: snap(y) };
    if (free(at.x, at.y)) return at;
  }
  return { x: snap(x), y: snap(y) };
}

