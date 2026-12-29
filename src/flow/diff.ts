// Two versions of a flow in one model, and back. The merged model is the newer one with what is gone
// put back where it was, as for a schema (../diff.ts): a removed shape after the shape that came before
// it, a removed connection after the one before it. What differs carries `change`.

import { type Change, type ChangeKind, markdownSign, merge } from "../diff.ts";
import { sayChange, t } from "../words.ts";
import type { FlowVersion } from "./ast.ts";
import { joinLinks } from "./fold.ts";
import type { FlowChange, FlowLink, FlowModel, FlowShape } from "./model.ts";

/** A text for where there is room for one line */
export const oneLine = (text: string): string => text.replace(/\s*\n\s*/g, " ");

function shapeDetails(a: FlowShape, b: FlowShape): string[] {
  const out: string[] = [];
  if (a.kind !== b.kind) out.push(`${a.kind} → ${b.kind}`);
  const [was, now] = [oneLine(a.label), oneLine(b.label)];
  if (a.label !== b.label) out.push(was === now ? "line breaks in the text" : `text ${was} → ${now}`);
  if (a.service !== b.service)
    out.push(!a.service ? `now in service ${b.service}` : !b.service ? `no longer in service ${a.service}` : `moved from service ${a.service} to ${b.service}`);
  return out;
}

function linkDetails(a: FlowLink, b: FlowLink): string[] {
  const out: string[] = [];
  if (a.async !== b.async) out.push(b.async ? "now does not wait" : "now waits");
  for (const what of ["outcome", "label"] as const)
    if (a[what] !== b[what]) out.push(!a[what] ? `${what} ${b[what]} added` : !b[what] ? `${what} ${a[what]} removed` : `${what} ${a[what]} → ${b[what]}`);
  return out;
}

/** `item` as it is to be, marked when it is not what it was */
function changed<T extends object>(was: T | undefined, item: T, details: (a: T, b: T) => string[]): T & { change?: FlowChange<T> } {
  if (!was) return { ...item, change: { kind: "added", details: [] } };
  const said = details(was, item);
  return said.length ? { ...item, change: { kind: "changed", details: said, was } } : item;
}

/** The older connection each newer one stands for: between the same two shapes, one that says the same,
 *  or else the next one that is left */
function pairs(before: readonly FlowLink[], after: readonly FlowLink[]): Map<FlowLink, FlowLink> {
  const out = new Map<FlowLink, FlowLink>();
  const left = new Set(before);
  for (const alike of [true, false])
    for (const c of after) {
      const old = !out.has(c) && [...left].find((o) => o.from === c.from && o.to === c.to && (!alike || !linkDetails(o, c).length));
      if (!old) continue;
      out.set(c, old);
      left.delete(old);
    }
  return out;
}

/** One model of two versions. It stands on the newer one's layout, if that has one, and a color means what
 *  the newer one says, if it says so. A model that holds two versions itself counts as what it is to be */
export function diffFlow(older: FlowModel, newer: FlowModel): FlowModel {
  const [before, after] = [older, newer].map((model) => flowVersion(model, "to-be"));
  const gone: Change = { kind: "removed", details: [] };
  const was = new Map(before.shapes.map((s) => [s.name, s]));
  const shapes = merge(before.shapes, after.shapes, (s) => s.name, (s) => ({ ...s, change: gone })).map((s): FlowShape => {
    const at = s.at ?? (after.placed ? (was.get(s.name)?.at ?? null) : null);
    return { ...(s.change ? s : changed(was.get(s.name), s, shapeDetails)), at: after.placed ? at : null };
  });

  const were = pairs(before.connections, after.connections);
  const became = new Map([...were].map(([now, old]) => [old, now]));
  const keys = new Map([...after.connections, ...before.connections.filter((c) => !became.has(c))].map((c, i) => [c, String(i)]));
  const connections = merge(before.connections, after.connections, (c) => keys.get(became.get(c) ?? c) ?? "", (c) => {
    const back = { ...c, change: gone };
    keys.set(back, keys.get(c)!);
    return back;
  }).map((c): FlowLink => {
    if (c.change) return c;
    const old = were.get(c);
    const link = changed(old, c, linkDetails);
    return old && !link.change && old.index !== c.index ? { ...link, asIsIndex: old.index } : link;
  });

  const back = before.services.filter((s) => !after.services.some((x) => x.name === s.name) && before.shapes.some((x) => x.service === s.name));
  const services = [...after.services, ...back.map((s) => ({ ...s, area: after.placed ? s.area : null }))];
  const legend = [...after.legend, ...before.legend.filter((m) => !after.legend.some((x) => x.color === m.color))];
  return { shapes, connections, services, legend, placed: after.placed };
}

/** One version out of a model that holds both. The changes are left out, or stay as marks on what differs */
export function flowVersion(model: FlowModel, version: FlowVersion, marked = false): FlowModel {
  const other: ChangeKind = version === "as-is" ? "added" : "removed";
  const own = <T extends { change?: FlowChange<T> }>(items: readonly T[]): T[] =>
    items.flatMap((item) => {
      if (item.change?.kind === other) return [];
      const { change, ...rest } = item;
      const own = (version === "as-is" && change?.was) || (rest as T);
      return [marked && change ? { ...own, change: { kind: change.kind, details: change.details } } : own];
    });
  // A shape stands in one place, whatever it says there
  const at = new Map(model.shapes.map((s) => [s.name, s.at]));
  const shapes = own(model.shapes).map((s) => ({ ...s, at: at.get(s.name)! }));
  const connections = own(model.connections).map(({ asIsIndex, ...c }) => version === "as-is" && asIsIndex !== undefined ? { ...c, index: asIsIndex } : c);
  // A service that has shapes in the other version only is not drawn in this one, whatever its size
  const only = (name: string) => !shapes.some((s) => s.service === name) && model.shapes.some((s) => s.service === name || s.change?.was?.service === name);
  return { ...model, shapes, connections: joinLinks(shapes, connections), services: model.services.map((s) => (s.area && only(s.name) ? { ...s, area: null } : s)) };
}

/** The changes of a model as Markdown: a line for each shape, then for each connection */
export function diffFlowMarkdown(model: FlowModel): string {
  const line = (what: string, { kind, details }: Change) => `- ${markdownSign[kind]} ${what} ${t(kind)}${details.length ? `: ${details.join("; ")}` : ""}\n`;
  const spoken = (change: Change) => ({ ...change, details: change.details.map(sayChange) });
  const lines = [
    ...model.shapes.flatMap((s) => (s.change ? [line(`${t(s.kind)} \`${s.name}\``, s.change.kind === "changed" || s.label === s.name ? spoken(s.change) : { ...s.change, details: [oneLine(s.label)] })] : [])),
    ...model.connections.flatMap((c) => (c.change ? [line(`${t("connection")} \`${c.from} ${c.async ? "~>" : "->"} ${c.to}\``, c.change.kind === "changed" ? spoken(c.change) : { ...c.change, details: [c.outcome, c.label].filter((said) => said !== null) })] : [])),
  ];
  return lines.join("") || `${t("No changes to the flow.")}\n`;
}
