// The size of every shape and where it stands. Sizes come from the text rule of the drawing
// (../svg.ts), not from a font, so a flow has one layout everywhere.
//
// Positions are of the middle of a shape, on a grid of STEP units. Widths are whole grid steps, so
// the sides of two shapes with one middle line up as well.

import { type Language, currentLanguage } from "../language.ts";
import { type ElkLike, sansW } from "../svg.ts";
import { t } from "../words.ts";
import type { FlowDocument, Outcome } from "./ast.ts";
import type { FlowCard, FlowLink, FlowModel, FlowPoint, FlowShape } from "./model.ts";

/** Positions snap to this. The dots of the board are two steps apart */
export const STEP = 12;
export const FONT = 13;
export const LINE = 18;
/** Where a service's area ends around its shapes; the top has its name. Half a step off the grid, so
 *  its edges never lie on the middle line of a shape, where connectors run */
export const AREA = { top: 42, side: 18, bottom: 18 };

/** A heading has one line, even for a long run of wide capitals. */
export const headingWidth = (text: string, size: number): number =>
  [...text].reduce((w, ch) => w + (/[MWmw@…]|\p{Extended_Pictographic}/u.test(ch) ? size * 1.1 : /[A-Z]/.test(ch) ? size * 0.8 : Math.max(size * 0.66, sansW(ch, size))), 0);

export function shorten(text: string, size: number, room: number): string {
  if (headingWidth(text, size) <= room) return text;
  let left = room - headingWidth("…", size);
  if (left < 0) return "";
  let prefix = "";
  for (const ch of text) {
    left -= headingWidth(ch, size);
    if (left < 0) break;
    prefix += ch;
  }
  return prefix.trimEnd() + "…";
}

export const serviceWidth = (name: string, description: string | null): number =>
  Math.min(360, Math.ceil(32 + headingWidth(name, 13) + (description ? 8 + headingWidth(description, 12) : 0)));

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
  /** The service of a moved shape, or its move in Changes */
  move?: { text: string; full: string };
  /** Of a folded service, with how many shapes were in it when that is shown too */
  card?: FlowCard & { was?: number };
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

type ToPlace = Pick<FlowShape, "kind" | "label" | "change" | "card"> & { service?: string | null };

export const movedService = (s: ToPlace): boolean => !!s.change?.was && s.change.was.service !== s.service;

function moveCaption(shape: ToPlace, both: boolean, limit: number): FlowBox["move"] {
  if (both) {
    const full = shape.service ? t("In {service}", { service: shape.service }) : t("No service");
    return { full, text: shorten(full, 12, limit) };
  }
  if (!movedService(shape)) return;
  const from = shape.change?.was?.service ?? t("No service");
  const to = shape.service ?? t("No service");
  const full = `${from} → ${to}`;
  const half = (limit - headingWidth(" → ", 12)) / 2;
  const text = headingWidth(full, 12) <= limit ? full : `${shorten(from, 12, half)} → ${shorten(to, 12, half)}`;
  return { full, text };
}

export const wrapWidth = (kind: FlowShape["kind"]): number => kind === "choice" ? 116 : kind === "store" ? 148 : 172;

/** A folded service: a heading with the name over the description, and under it how much is inside */
export const CARD = { pad: 16, foot: 30, room: 240 };
export const cardHead = ({ description }: FlowCard): number => (description ? 54 : 36);

function cardSize(card: FlowCard, before: FlowCard | undefined): Pick<FlowBox, "w" | "h" | "lines" | "was" | "card"> {
  const text = Math.max(headingWidth(card.service, FONT), headingWidth(card.description ?? "", 12));
  return { w: Math.max(144, wide(Math.min(text, CARD.room) + 2 * CARD.pad)), h: cardHead(card) + CARD.foot, lines: [card.service], was: [], card: { ...card, ...(before && before.count !== card.count && { was: before.count }) } };
}

/** A shape's size from its kind and what it says, also before when the shape holds both */
export function sizeOf(shape: ToPlace, moved = false): Pick<FlowBox, "w" | "h" | "lines" | "was" | "move" | "card"> {
  const { kind, label } = shape;
  if (shape.card) return cardSize(shape.card, shape.change?.was?.card);
  const limit = wrapWidth(kind);
  const said = (text: string) => wrap(text, limit);
  const move = moveCaption(shape, moved, limit);
  const before = shape.change?.was?.label;
  const text = { ...(move && { move }), lines: said(label), was: before !== undefined && before !== label ? said(before) : [] };
  const all = [...text.was, ...text.lines];
  const tw = all.reduce((m, l) => Math.max(m, sansW(l, FONT)), move ? headingWidth(move.text, 12) : 0);
  const th = (all.length + (move ? 1 : 0)) * LINE;
  if (kind === "choice") {
    // The corners of the text stay inside the diamond: tw / w + th / h < 1
    const h = Math.max(72, th * 2 + 24);
    return { w: Math.max(120, wide(tw / (0.94 - th / h))), h, ...text };
  }
  if (kind === "store") return { w: Math.max(96, wide(tw + 32)), h: th + 46, ...text };
  if (kind === "step") return { w: Math.max(120, wide(tw + 32)), h: th + 30, ...text };
  return { w: Math.max(96, wide(tw + 40)), h: th + 22, ...text };
}

/** How far the sides of a choice reach. Rounding takes the tips off, so they start a little farther out:
 *  connectors end at the tips */
export function diamond(w: number, h: number): { x: number; y: number; cut: number } {
  const [x, y] = [w / 2, h / 2];
  const cut = 9 / Math.hypot(x, y);
  return { x: x / (1 - cut / 2), y: y / (1 - cut / 2), cut };
}

/** Changes wraps both texts in the new kind. The old outline can still be wider or taller. */
export function layoutSize(shape: ToPlace): Pick<FlowBox, "w" | "h"> {
  const size = sizeOf(shape);
  const was = shape.change?.was;
  if (!was || (was.kind === shape.kind && !size.move)) return size;
  const old = sizeOf(was, !!size.move);
  const current = size.move ? sizeOf({ ...shape, change: undefined }, true) : size;
  return { w: Math.max(old.w, current.w, size.w), h: Math.max(old.h, current.h, size.h) };
}

/** Between what a connector said before and what it says */
export const LABEL_GAP = 6;

interface Label {
  label: string | null;
  was?: string | null;
}

/** The longest label on one line */
export const LABEL_WIDTH = 192;
/** A long label wraps only in the drawing. Keep the old words on their own rows for the strike. */
export function labelSize({ label, was }: Label): { w: number; h: number; rows?: { text: string; before: boolean }[] } {
  const w = (was ? sansW(was, 12) : 0) + (was && label ? LABEL_GAP : 0) + (label ? sansW(label, 12) : 0);
  if (w <= LABEL_WIDTH) return { w, h: 2 * LABEL_HALF };
  const lines = (value: string | null | undefined, before: boolean) => value ? wrap(value, 132, 12).map((text) => ({ text, before })) : [];
  const rows = [...lines(was, true), ...lines(label, false)];
  return { w: rows.reduce((m, r) => Math.max(m, sansW(r.text, 12)), 0), h: 2 * LABEL_HALF + (rows.length - 1) * LINE, rows };
}

/** The first of each language and outcome is the one to suggest */
const PLAIN_ANSWERS: readonly { word: string; outcome: Outcome; language: Language }[] = [
  { word: "yes", outcome: "pass", language: "en" },
  { word: "no", outcome: "fail", language: "en" },
  { word: "예", outcome: "pass", language: "ko" },
  { word: "네", outcome: "pass", language: "ko" },
  { word: "아니요", outcome: "fail", language: "ko" },
  { word: "아니오", outcome: "fail", language: "ko" },
  { word: "はい", outcome: "pass", language: "ja" },
  { word: "いいえ", outcome: "fail", language: "ja" },
];
/** An answer that needs no `pass` or `fail`: a plain yes or no, alone or in front of punctuation, so that
 *  "no, too late" is one and "no change" is not */
function plainAnswer(label: string | null) {
  const said = /^\p{L}+(?=\s*(?:$|[,.:;(，、．。：；（]))/u.exec(label?.normalize() ?? "")?.[0].toLowerCase();
  return PLAIN_ANSWERS.find(({ word }) => word === said);
}

/** The language of what the shapes and arrows say. Chinese characters alone may be of any, and the names
 *  the board makes up are of none: then it is the one that is set */
function languageOf(doc: FlowDocument): Language {
  const text = [...doc.nodes.map((n) => n.label?.text ?? n.name.text.replace(/^(?:start|step|choice|store|end)\d+$/, "")), ...doc.connections.map((c) => c.label?.text)].join(" ");
  if (/\p{Script=Hangul}/u.test(text)) return "ko";
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return "ja";
  return /\p{Script=Latin}/u.test(text) && !/\p{Script=Han}/u.test(text) ? "en" : currentLanguage();
}

/** What to say on the next arrow out of a choice: the opposite of the first one, or a yes when there is none */
export function suggestedAnswer(doc: FlowDocument, first: string | null): string | null {
  const said = plainAnswer(first);
  if (first && !said) return null;
  const language = said?.language ?? languageOf(doc);
  return PLAIN_ANSWERS.find((a) => a.language === language && a.outcome === (said?.outcome === "pass" ? "fail" : "pass"))!.word;
}

export const answerOf = (link: FlowLink): Outcome | null => link.outcome ?? plainAnswer(link.label)?.outcome ?? null;

/** Spell out a reversal of the answer that the words alone cannot show. */
export function withAnswers(link: FlowLink, both = false): FlowLink {
  if (!link.change?.was) return link;
  const was = link.change.was;
  const before = answerOf(was);
  const after = answerOf(link);
  if (!before || !after || before === after || (plainAnswer(was.label)?.outcome === before && plainAnswer(link.label)?.outcome === after)) return link;
  const say = (outcome: Outcome, label: string | null) => label ? `${outcome} (${label})` : outcome;
  const old = { ...was, outcome: before, label: say(before, both || was.label !== link.label ? was.label : null) };
  return { ...link, outcome: after, label: say(after, link.label), change: { ...link.change, was: old } };
}

/** What a connection said before, when that is not what it says */
export const saidBefore = ({ label, change }: Pick<FlowLink, "label" | "change">): string | null => (change?.was && change.was.label !== label ? change.was.label : null);

/** Middles for every shape: the ones put by hand, or a layered layout along `direction` */
export async function layoutFlow(model: FlowModel, elk: ElkLike, direction: Direction): Promise<Map<string, FlowPoint>> {
  if (model.placed) return placeFlow(model, direction);
  model = { ...model, connections: model.connections.map((c) => withAnswers(c)) };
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
  const outer = [...inside(null).map((s) => id.get(s.name)!), ...block.values()];
  // An open service among folded ones keeps its place, or opening it would turn the others around
  const first = (own: string) => model.shapes.findIndex((s) => id.get(s.name) === own || (s.service && block.get(s.service) === own));
  if (model.shapes.some((s) => s.card)) outer.sort((a, b) => first(a) - first(b));
  const rank = new Map(
    [null, ...block.keys()].flatMap((name) => [
      ...running(name === null ? outer : inside(name).map((s) => id.get(s.name)!), model.connections.filter((c) => home(c) === name).map(ends)),
    ]),
  );
  // A connection that closes a loop leads back around the shapes, where its label has room anyway
  const back = (c: FlowLink) => rank.get(ends(c)[1])! < rank.get(ends(c)[0])!;
  // Short labels set the usual gap. Reserve room for longer words only after their source.
  const extra = new Map<string, number>();
  const gaps = new Map<string | null, number>();
  const ahead = model.connections.filter((c) => c.from !== c.to && !back(c)).map((c) => ({ from: c.from, block: home(c), ...labelSize({ label: c.label, was: saidBefore(c) }) }));
  const room = (w: number) => w + 2 * LABEL_PAD + 56;
  const gap = (block: string | null) => gaps.get(block) ?? 72;
  for (const l of ahead) if (!down && !l.rows && l.w <= 120) gaps.set(l.block, Math.max(gap(l.block), room(l.w)));
  for (const l of ahead) {
    const pad = (down ? l.h + 40 : room(l.w)) - gap(l.block);
    if (pad > 0) extra.set(l.from, Math.max(extra.get(l.from) ?? 0, pad));
  }
  const spacing = (name: string | null) => {
    return {
      "elk.spacing.nodeNode": "36",
      "elk.spacing.edgeNode": "24",
      "elk.layered.spacing.nodeNodeBetweenLayers": String(gap(name)),
      "elk.layered.spacing.edgeNodeBetweenLayers": "24",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    };
  };
  const node = (s: FlowShape) => {
    const size = layoutSize(s);
    const pad = extra.get(s.name) ?? 0;
    const [w, h] = [size.w + (down ? 0 : pad), size.h + (down ? pad : 0)];
    const own = id.get(s.name)!;
    // Connections meet a shape in the middle of a side, so shapes in a row get one middle line
    const port = (side: "in" | "out", x: number, y: number) => ({ id: `${own}${side}`, x, y, width: 0, height: 0, layoutOptions: {} });
    const ports = down ? [port("in", w / 2, 0), port("out", w / 2, h)] : [port("in", 0, h / 2), port("out", w, h / 2)];
    return { id: own, width: w, height: h, ports, layoutOptions: { "elk.portConstraints": "FIXED_POS" } };
  };
  const byRank = (a: { id: string }, b: { id: string }) => rank.get(a.id)! - rank.get(b.id)!;
  const children = [
    ...inside(null).map(node),
    ...model.services.flatMap(({ name, description }) =>
      inside(name).length
        ? [{
            id: block.get(name)!,
            children: inside(name).map(node).sort(byRank),
            layoutOptions: {
              ...spacing(name),
              "elk.padding": `[top=${AREA.top},left=${AREA.side},bottom=${AREA.bottom},right=${AREA.side}]`,
              // Layered reads the minimum along the flow first, even when it runs down.
              "elk.nodeSize.constraints": "MINIMUM_SIZE",
              "elk.nodeSize.minimum": down ? `(0, ${serviceWidth(name, description)})` : `(${serviceWidth(name, description)}, 0)`,
            },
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
      else {
        const name = model.shapes[Number(n.id.slice(1))].name;
        const pad = extra.get(name) ?? 0;
        at.set(name, { x: snap(left + ((n.width ?? 0) - (down ? 0 : pad)) / 2), y: snap(top + ((n.height ?? 0) - (down ? pad : 0)) / 2) });
      }
    }
  };
  walk(out.children ?? [], 0, 0);
  return at;
}

/** The order a flow runs in, whatever order it is written in. A loop begins where the flow enters it */
export function running(ids: readonly string[], links: readonly (readonly [string, string])[]): Map<string, number> {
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
export function beside(model: FlowModel, at: ReadonlyMap<string, FlowPoint>, shape: ToPlace, from: FlowShape | null, direction: Direction | "left" | "up"): FlowPoint {
  const size = layoutSize(shape);
  const boxes = model.shapes.flatMap((s) => {
    const p = at.get(s.name);
    return p ? [{ name: s.name, ...p, ...layoutSize(s) }] : [];
  });
  const across = direction === "right" || direction === "left";
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  let x = 0;
  let y = 0;
  const p = from && at.get(from.name);
  const area = model.services.find((s) => s.name === shape.service)?.area;
  if (area && !model.shapes.some((s) => s.service === shape.service && at.has(s.name))) [x, y] = [area.x + AREA.side + size.w / 2, area.y + AREA.top + size.h / 2];
  else if (from && p) {
    const own = boxes.find((b) => b.name === from.name) ?? layoutSize(from);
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

