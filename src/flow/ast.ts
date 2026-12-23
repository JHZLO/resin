// The syntax tree of a flowchart document. Built by the parser (parser.ts), read by the checker
// (checker.ts), and by the edits a canvas makes to the source (edit.ts), which is why every part of
// a line that can be edited keeps its own position. The grammar is defined in docs/SPEC-FLOW.md.

import type { Ident, Span } from "../ast.ts";

/** What a shape means. The drawing gives each kind its own outline */
export type NodeKind = "start" | "step" | "choice" | "store" | "end";

export const NODE_KINDS: readonly NodeKind[] = ["start", "step", "choice", "store", "end"];

/** A string and its position, quotes included */
export interface Label {
  text: string;
  span: Span;
}

export interface FlowDocument {
  /** Every shape in document order, inside a service or not */
  nodes: FlowNode[];
  /** In document order */
  connections: FlowConnection[];
  /** In document order */
  services: FlowService[];
  /** The positions set by hand, or null when the shapes are laid out for you */
  layout: FlowLayout | null;
}

/** `choice paid "Payment accepted?"` */
export interface FlowNode {
  kind: NodeKind;
  /** The keyword */
  kindSpan: Span;
  name: Ident;
  label: Label | null;
  /** The name of the service the shape is written in, or null */
  service: Ident | null;
  /** The whole statement */
  span: Span;
}

/** `cart -> pay "place order"` */
export interface FlowConnection {
  from: Ident;
  to: Ident;
  /** `~>`: the first shape does not wait for the second one */
  async: boolean;
  /** The arrow */
  arrow: Span;
  label: Label | null;
  /** The whole statement */
  span: Span;
}

/** `service name "description" { shapes }`: the shapes one service runs. Drawn as an area */
export interface FlowService {
  name: Ident;
  description: string | null;
  /** The `service` keyword */
  span: Span;
  /** The closing brace */
  close: Span;
}

export interface FlowLayout {
  positions: FlowPosition[];
  /** The `layout` keyword */
  span: Span;
  /** The closing brace */
  close: Span;
}

/** `cart 24,96`: where the middle of a shape is */
export interface FlowPosition {
  name: Ident;
  x: number;
  y: number;
  /** From the first number to the last */
  at: Span;
  /** The whole entry */
  span: Span;
}
