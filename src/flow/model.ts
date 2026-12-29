// The resolved flowchart: what a drawing and any other output reads. The syntax tree keeps how the
// document is written; the model keeps what it says.

import type { Change } from "../diff.ts";
import type { FlowDocument, NodeKind, Outcome, ShapeColor } from "./ast.ts";
import { diffFlow, oneLine } from "./diff.ts";
import { hasMarks, versionOf } from "./versions.ts";

export interface FlowModel {
  shapes: FlowShape[];
  connections: FlowLink[];
  services: FlowModelService[];
  /** What the colors of the shapes stand for, in the order of the document. A color has at most one entry */
  legend: FlowMeaning[];
  /** There is a `layout` block: the shapes stand where they were put */
  placed: boolean;
  /** The drawing has one lane for each service (lanes.ts). A document does not say so */
  lanes?: boolean;
}

export interface FlowMeaning {
  color: ShapeColor;
  text: string;
}

export interface FlowModelService {
  name: string;
  description: string | null;
  /** The size its area was given by hand, or null when it is close around its shapes */
  area: FlowRect | null;
}

/** What differs between the two versions of a part that a model holds both of */
export interface FlowChange<T> extends Change {
  /** The part as it is, when it changes */
  was?: T;
}

export interface FlowShape {
  name: string;
  kind: NodeKind;
  /** What the shape says: its string, or its name */
  label: string;
  service: string | null;
  /** Where its middle was put by hand, or null */
  at: FlowPoint | null;
  /** What its edge is drawn in, or null when nobody said */
  color: ShapeColor | null;
  /** Only in what `foldFlow` gives: the shape stands for this service and all that is in it. Its name is
   *  `serviceCardId(service)`, which no shape of a document can have */
  card?: FlowCard;
  /** Left out of what is in both versions */
  change?: FlowChange<FlowShape>;
}

/** A folded service */
export interface FlowCard {
  service: string;
  description: string | null;
  /** How many shapes are in it */
  count: number;
}

export interface FlowLink {
  from: string;
  to: string;
  async: boolean;
  outcome: Outcome | null;
  label: string | null;
  /** Which connection of its document it is, from 0 */
  index: number;
  /** The other line when identical connections are written separately with - and + */
  asIsIndex?: number;
  /** The connections of the document this one stands for, when it is one for several to or from a folded service */
  parts?: FlowLink[];
  change?: FlowChange<FlowLink>;
}

export interface FlowPoint {
  x: number;
  y: number;
}

/** From the top left corner */
export interface FlowRect extends FlowPoint {
  w: number;
  h: number;
}

/** Call only on a document without errors. One with marks gives a model of both versions */
export function lowerFlow(doc: FlowDocument): FlowModel {
  const index = new Map(doc.connections.map((c, i) => [c, i]));
  const lower = (version: FlowDocument) => lowerOne(version, index);
  return hasMarks(doc) ? diffFlow(lower(versionOf(doc, "as-is")), lower(versionOf(doc, "to-be"))) : lower(doc);
}

function lowerOne(doc: FlowDocument, index: ReadonlyMap<FlowDocument["connections"][number], number>): FlowModel {
  const at = new Map(doc.layout?.positions.map((p) => [p.name.text, { x: p.x, y: p.y }]));
  const colors = new Map(doc.colors?.entries.map((e) => [e.name.text, e.color]));
  const areas = new Map(doc.layout?.areas.map(({ name, x, y, w, h }) => [name.text, { x, y, w, h }]));
  return {
    shapes: doc.nodes.map((n) => ({
      name: n.name.text,
      kind: n.kind,
      label: n.label?.text || n.name.text,
      service: n.service?.text ?? null,
      at: at.get(n.name.text) ?? null,
      color: colors.get(n.name.text) ?? null,
    })),
    connections: doc.connections.map((c) => ({ from: c.from.text, to: c.to.text, async: c.async, outcome: c.outcome?.value ?? null, label: (c.label && oneLine(c.label.text)) || null, index: index.get(c)! })),
    services: doc.services.map((s) => ({ name: s.name.text, description: s.description && oneLine(s.description), area: areas.get(s.name.text) ?? null })),
    legend: (doc.colors?.meanings ?? []).flatMap((m) => (m.label.text ? [{ color: m.color, text: oneLine(m.label.text) }] : [])),
    placed: doc.layout !== null,
  };
}
