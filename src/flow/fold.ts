// Services folded to one card each. What comes out is a model like any other, with a shape in the place
// of everything in a folded service, so the layout, the connectors and the views work on it as they are.

import type { ChangeKind } from "../diff.ts";
import { sansW, serviceCardId } from "../svg.ts";
import { t } from "../words.ts";
import { LABEL_WIDTH, answerOf } from "./geometry.ts";
import type { FlowChange, FlowLink, FlowModel, FlowShape } from "./model.ts";

/** An item as it is and as it is to be; undefined in the version that does not have it */
function versionsOf<T extends { change?: FlowChange<T> }>(item: T): [T | undefined, T | undefined] {
  const { change } = item;
  const own = unmarked(item);
  return [change?.kind === "added" ? undefined : (change?.was ?? own), change?.kind === "removed" ? undefined : own];
}

function unmarked<T extends { change?: unknown }>({ change, ...rest }: T): T {
  return rest as T;
}

/** The model with the services in `names` as one card each. Names that are not there are ignored, and
 *  without one that is there the model stays as it is. The positions in the document are of the whole
 *  flow, so a folded one is always laid out anew */
export function foldFlow(model: FlowModel, names: readonly string[]): FlowModel {
  const shapes = model.shapes.map((s) => {
    const [was, now] = versionsOf(s);
    return { s, was, now };
  });
  const inside = (name: string) => shapes.filter(({ was, now }) => was?.service === name || now?.service === name);
  // One without shapes is drawn by the size it was given. There is nothing in it to fold or to show, so
  // it is a card for as long as another one is
  const drawn = model.services.filter((s) => s.area || inside(s.name).length);
  if (!drawn.some((s) => names.includes(s.name) && inside(s.name).length)) return model;
  const folded = new Set(drawn.filter((s) => names.includes(s.name) || !inside(s.name).length).map((s) => s.name));
  const isFolded = (service: string | null | undefined): service is string => !!service && folded.has(service);

  const [before, after] = (["was", "now"] as const).map((version) => new Map(shapes.flatMap((x) => (x[version] ? [[x.s.name, x[version].service] as const] : []))));
  const end = (homes: ReadonlyMap<string, string | null>, name: string) => (isFolded(homes.get(name)) ? serviceCardId(homes.get(name)!) : name);
  const links = model.connections.map((c) => {
    const [was, now] = versionsOf(c);
    const moved = (link: FlowLink | undefined, homes: ReadonlyMap<string, string | null>) => link && { ...link, from: end(homes, link.from), to: end(homes, link.to) };
    return { c, was: moved(was, before), now: moved(now, after) };
  });

  const card = ({ name, description }: FlowModel["services"][number]): FlowShape => {
    const id = serviceCardId(name);
    const one = (count: number): FlowShape => ({ name: id, kind: "step", label: name, service: null, at: null, color: null, card: { service: name, description, count } });
    const own = shapes.map(({ s, was, now }) => ({ was: was?.service === name, now: now?.service === name, change: s.change }));
    const within = links.map(({ c, was, now }) => ({ was: was?.from === id && was.to === id, now: now?.from === id && now.to === id, change: c.change }));
    const [had, has] = [own.filter((x) => x.was).length, own.filter((x) => x.now).length];
    const details = [...differing(["shape", "shapes"], own), ...differing(["connection", "connections"], within)];
    if (!details.length) return one(has);
    if (!had || !has) return { ...one(had || has), change: { kind: had ? "removed" : "added", details: [] } };
    return { ...one(has), change: { kind: "changed", details, was: one(had) } };
  };

  const cards = new Map(drawn.filter((s) => folded.has(s.name)).map((s) => [s.name, card(s)]));
  const waiting = new Set(cards.keys());
  /** A card stands where the first shape of its service did */
  const inPlace = (service: string | null | undefined) => (isFolded(service) && waiting.delete(service) ? [cards.get(service)!] : []);
  const only = <T extends object>(item: T, kind: ChangeKind, details: string[] = []) => ({ ...item, change: { kind, details } });
  const out: FlowModel = {
    placed: false,
    // Also the folded ones: their cards stand in that order between the lanes
    services: model.services.map((s) => ({ ...s, area: null })),
    legend: model.legend,
    shapes: [
      ...shapes.flatMap(({ s, was, now }): FlowShape[] => {
        const [gone, came] = [isFolded(was?.service), isFolded(now?.service)];
        const places = [...inPlace(was?.service), ...inPlace(now?.service)];
        // Between a folded service and an open one, a shape is in sight in one version only
        const open = !gone && !came ? s : gone && now && !came ? only(now, "added", [`moved from service ${was!.service}`]) : came && was && !gone ? only(was, "removed", [`moved to service ${now!.service}`]) : null;
        return open ? [...places, { ...open, at: null }] : places;
      }),
      ...[...waiting].map((name) => cards.get(name)!),
    ],
    connections: links.flatMap(({ c, was, now }): FlowLink[] => {
      const seen = (link: FlowLink | undefined) => (link && link.from === link.to && link.from !== c.from ? undefined : link);
      const [a, b] = [seen(was), seen(now)];
      if (a && b && a.from === b.from && a.to === b.to) return [{ ...b, ...(c.change && { change: { ...c.change, was: a } }) }];
      // A line of its own for each version is now the line of one connection each
      const apart = ({ asIsIndex: _, ...link }: FlowLink, index = link.index): FlowLink => ({ ...link, index });
      return [...(a ? [only(apart(a, a.asIsIndex), "removed")] : []), ...(b ? [only(apart(b), "added")] : [])];
    }),
  };
  return { ...out, connections: joinLinks(out.shapes, out.connections) };
}

/** What came into a service, went out of it or is another in it, in words */
function differing([one, many]: ["shape", "shapes"] | ["connection", "connections"], items: readonly { was: boolean; now: boolean; change?: { kind: ChangeKind } }[]): string[] {
  const kinds = items.map(({ was, now, change }) => (was && now ? change?.kind : was ? "removed" : now ? "added" : undefined));
  return (["added", "removed", "changed"] as const).flatMap((kind) => {
    const n = kinds.filter((k) => k === kind).length;
    return n ? [`${n} ${n === 1 ? one : many} ${kind}`] : [];
  });
}

/** One connection for all that lead from one card to the same place (or the other way) and mean the same.
 *  What is in both versions, what changes and what only one version has stay apart, or the drawing could
 *  not mark them. But when some go and others come, as between two single shapes, it is one that changes */
export function joinLinks(shapes: readonly FlowShape[], links: FlowLink[]): FlowLink[] {
  const cards = new Set(shapes.filter((s) => s.card).map((s) => s.name));
  if (!cards.size) return links;
  const means = (l: FlowLink) => [l.async, answerOf(l)];
  const groups = new Map<FlowLink | string, FlowLink[]>();
  for (const link of links) {
    const { from, to, change } = link;
    const one = change?.kind === "added" || change?.kind === "removed" ? "either" : change && [change.kind, change.was && means(change.was)];
    const key = cards.has(from) || cards.has(to) ? JSON.stringify([from, to, means(link), one]) : link;
    groups.set(key, [...(groups.get(key) ?? []), link]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    if (group.length === 1) return first;
    const [went, came] = ["removed", "added"].map((kind) => group.filter((l) => l.change?.kind === kind));
    if (went.length && came.length) return { ...joined(came), change: { kind: "changed", details: differing(["connection", "connections"], [...came, ...went].map(({ change }) => ({ was: true, now: true, change }))), was: joined(went) } };
    const { change } = first;
    const was = change?.was && joined(group.map((l) => l.change!.was!));
    return { ...joined(group), ...(change && { change: { kind: change.kind, details: [...new Set(group.flatMap((l) => l.change!.details))], ...(was && { was }) } }) };
  });
}

/** Connections of one meaning as one. An answer that was in the words of each is written out, since the
 *  words they have together may not say it */
function joined(group: readonly FlowLink[]): FlowLink {
  const parts = group.flatMap((l) => l.parts ?? [l]);
  if (parts.length === 1) return unmarked(group[0]);
  return { ...unmarked(group[0]), outcome: answerOf(group[0]), label: words(parts.map((l) => l.label)), parts };
}

/** What they say, each once, for as long as it fits on one line; then how many more there are */
function words(labels: readonly (string | null)[]): string | null {
  const said = [...new Set(labels.filter((label) => label !== null))];
  if (!said.length) return null;
  for (let n = said.length; ; n--) {
    const shown = said.slice(0, n);
    const more = labels.filter((label) => !shown.includes(label!)).length;
    const text = more ? t("{labels} and {n} more", { labels: shown.join(" / "), n: more }) : shown.join(" / ");
    if (n === 1 || sansW(text, 12) <= LABEL_WIDTH) return text;
  }
}
