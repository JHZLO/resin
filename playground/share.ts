// Shareable links: the playground state, deflated and base64url-encoded into the URL hash,
// so a link carries the whole document. Uses the browser's built-in compression streams.

import { CARD_PARTS, type CardPart } from "../src/index.ts";

const PREFIX = "#erd:";

export interface SharedState {
  code: string;
  /** services: every service folded into one card, while the whole schema is shown */
  columns: "all" | "keys" | "none" | "services";
  audit: "collapse" | "expand";
  edges: "angular" | "curved";
  /** Room between cards. Optional, so older links open as comfy */
  room?: "snug" | "tight";
  /** Which way references run: left to right, or "down" for top to bottom. Optional, so older links open as right */
  layout?: "down";
  /** Parts of the rows left out of the cards. Optional, so older links open with every part */
  hide?: readonly CardPart[];
  /** Only this table and the tables within `steps` references of it, or null for every table */
  related: { table: string; steps: 1 | 2 } | null;
  /** Only this service's tables, with the services they link to folded. Optional, so older links open */
  service?: string | null;
  /** An older version of the document: the diagram then marks what changed since it. Optional, so
   *  links made before it existed still open */
  base?: string | null;
  view?: { direction?: "both" | "incoming" | "outgoing"; path?: [string, string]; services?: string[]; changesOnly?: boolean };
  reading?: boolean;
}

/** Links and local storage are untrusted input. Keep only fields the editor understands. */
export function readState(value: unknown): SharedState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.code !== "string") return null;
  const related = input.related as Partial<NonNullable<SharedState["related"]>> | null;
  const view = input.view && typeof input.view === "object" && !Array.isArray(input.view) ? input.view as NonNullable<SharedState["view"]> : null;
  return {
    code: input.code,
    columns: input.columns === "keys" || input.columns === "none" || input.columns === "services" ? input.columns : "all",
    audit: input.audit === "expand" ? "expand" : "collapse",
    edges: input.edges === "curved" ? "curved" : "angular",
    ...(input.room === "snug" || input.room === "tight" ? { room: input.room } : {}),
    ...(input.layout === "down" ? { layout: "down" as const } : {}),
    ...(Array.isArray(input.hide) ? { hide: CARD_PARTS.filter((p) => (input.hide as unknown[]).includes(p)) } : {}),
    related: related && typeof related.table === "string" ? { table: related.table, steps: related.steps === 2 ? 2 : 1 } : null,
    ...(typeof input.service === "string" && !related ? { service: input.service } : {}),
    base: typeof input.base === "string" ? input.base : null,
    ...(view ? { view: {
      direction: view.direction === "incoming" || view.direction === "outgoing" ? view.direction : "both",
      ...(Array.isArray(view.path) && view.path.length === 2 && view.path.every(v => typeof v === "string") ? { path: view.path as [string, string] } : {}),
      ...(Array.isArray(view.services) && view.services.every(v => typeof v === "string") ? { services: view.services } : {}),
      changesOnly: view.changesOnly === true,
    } } : {}),
    ...(input.reading === true ? { reading: true } : {}),
  };
}

/** A value as text for a link: JSON, deflated, in base64url */
export async function pack(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = "";
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The value `pack` was given. Throws when the text is anything else */
export async function unpack(text: string): Promise<unknown> {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(await new Response(stream).text());
}

export const encode = async (state: SharedState): Promise<string> => PREFIX + (await pack(state));

export async function decode(hash: string): Promise<SharedState | null> {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    return readState(await unpack(hash.slice(PREFIX.length)));
  } catch {
    return null;
  }
}
