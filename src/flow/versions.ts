// The two versions a document can hold (docs/SPEC-FLOW.md §4.6), each as a document of its own.

import { FLOW_VERSIONS, type FlowDocument, type FlowMark, type FlowVersion } from "./ast.ts";

export const hasMarks = (doc: FlowDocument): boolean => [...doc.nodes, ...doc.connections].some((x) => x.mark);

/** Whether a mark allows a version */
export const isIn = (mark: FlowMark | null, version: FlowVersion): boolean => !mark || mark.version === version;

/** The versions a connection is in: its mark allows them, and both of its shapes are there */
export function versionsOf(doc: Pick<FlowDocument, "nodes">): (c: FlowDocument["connections"][number]) => FlowVersion[] {
  const [asIs, toBe] = FLOW_VERSIONS.map((v) => new Set(doc.nodes.filter((n) => isIn(n.mark, v)).map((n) => n.name.text)));
  return (c) => FLOW_VERSIONS.filter((v) => isIn(c.mark, v) && [c.from, c.to].every((end) => (v === "as-is" ? asIs : toBe).has(end.text)));
}

/** What a document says about one version. The parts are the document's own */
export function versionOf(doc: FlowDocument, version: FlowVersion): FlowDocument {
  const versions = versionsOf(doc);
  return { ...doc, nodes: doc.nodes.filter((n) => isIn(n.mark, version)), connections: doc.connections.filter((c) => versions(c).includes(version)) };
}
