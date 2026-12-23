// The resolved flowchart: what a drawing and any other output reads. The syntax tree keeps how the
// document is written; the model keeps what it says.

import type { FlowDocument, NodeKind } from "./ast.ts";

export interface FlowModel {
  shapes: FlowShape[];
  connections: FlowLink[];
  services: { name: string; description: string | null }[];
  /** There is a `layout` block: the shapes stand where they were put */
  placed: boolean;
}

export interface FlowShape {
  name: string;
  kind: NodeKind;
  /** What the shape says: its string, or its name */
  label: string;
  service: string | null;
  /** Where its middle was put by hand, or null */
  at: FlowPoint | null;
}

export interface FlowLink {
  from: string;
  to: string;
  async: boolean;
  label: string | null;
}

export interface FlowPoint {
  x: number;
  y: number;
}

/** Call only on a document without errors */
export function lowerFlow(doc: FlowDocument): FlowModel {
  const at = new Map(doc.layout?.positions.map((p) => [p.name.text, { x: p.x, y: p.y }]));
  return {
    shapes: doc.nodes.map((n) => ({
      name: n.name.text,
      kind: n.kind,
      label: n.label?.text || n.name.text,
      service: n.service?.text ?? null,
      at: at.get(n.name.text) ?? null,
    })),
    connections: doc.connections.map((c) => ({ from: c.from.text, to: c.to.text, async: c.async, label: c.label?.text || null })),
    services: doc.services.map((s) => ({ name: s.name.text, description: s.description })),
    placed: doc.layout !== null,
  };
}
