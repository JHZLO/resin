// The syntax tree of a flowchart document. Built by the parser (parser.ts), read by the checker
// (checker.ts), and by the edits a canvas makes to the source (edit.ts), which is why every part of
// a line that can be edited keeps its own position. The grammar is defined in docs/SPEC-FLOW.md.

import type { Ident, Span } from "../ast.ts";

/** What a shape means. The drawing gives each kind its own outline */
export type NodeKind = "start" | "step" | "choice" | "store" | "end";

export const NODE_KINDS: readonly NodeKind[] = ["start", "step", "choice", "store", "end"];

/** A document can hold two versions of a flow: the way it works, and the way it is going to work */
export type FlowVersion = "as-is" | "to-be";

export const FLOW_VERSIONS: readonly FlowVersion[] = ["as-is", "to-be"];

/** What an answer means for the flow: it goes on as it should, or it does not */
export type Outcome = "pass" | "fail";

export const OUTCOMES: readonly Outcome[] = ["pass", "fail"];

/** What the edge of a shape may be drawn in */
export type ShapeColor = "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink";

export const SHAPE_COLORS: readonly ShapeColor[] = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"];

/** `-` or `+` in front of a statement: the one version it is in */
export interface FlowMark {
  version: FlowVersion;
  span: Span;
}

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
  /** The colors given by hand, or null */
  colors: FlowColors | null;
  /** The positions set by hand, or null when the shapes are laid out for you */
  layout: FlowLayout | null;
}

/** `choice paid "Payment accepted?"`. A shape that changes has two of them, one in each version */
export interface FlowNode {
  /** null: in both versions */
  mark: FlowMark | null;
  kind: NodeKind;
  /** The keyword */
  kindSpan: Span;
  name: Ident;
  label: Label | null;
  /** The name of the service the shape is written in, or null */
  service: Ident | null;
  /** The whole statement, with its mark */
  span: Span;
}

/** `paid -> ship pass "yes"` */
export interface FlowConnection {
  /** null: in every version that has both shapes */
  mark: FlowMark | null;
  from: Ident;
  to: Ident;
  /** `~>`: the first shape does not wait for the second one */
  async: boolean;
  /** The arrow */
  arrow: Span;
  outcome: { value: Outcome; span: Span } | null;
  label: Label | null;
  /** The whole statement, with its mark */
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

export interface FlowColors {
  entries: FlowColor[];
  meanings: FlowColorMeaning[];
  /** The `colors` keyword */
  span: Span;
  /** The closing brace */
  close: Span;
}

/** `charge blue`: the color of a shape's edge */
export interface FlowColor {
  name: Ident;
  color: ShapeColor;
  /** The color */
  at: Span;
  /** The whole entry */
  span: Span;
}

/** `blue "A person does this"`: what a color stands for */
export interface FlowColorMeaning {
  color: ShapeColor;
  /** The color */
  at: Span;
  label: Label;
  /** The whole entry */
  span: Span;
}

export interface FlowLayout {
  positions: FlowPosition[];
  areas: FlowArea[];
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

/** `service payments -60,-90 360,240`: the top left corner of a service's area, and its size */
export interface FlowArea {
  /** The service */
  name: Ident;
  x: number;
  y: number;
  w: number;
  h: number;
  /** From the first number to the last */
  at: Span;
  /** The whole entry */
  span: Span;
}
