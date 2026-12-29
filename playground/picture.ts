// The small drawing of a document on its card in the gallery: its tables, areas and relations

import { compile } from "../src/index.ts";
import type { Picture } from "./gallery.ts";
import { RenderClient } from "./render-client.ts";
import { drawing } from "./schema-tools.ts";
import type { SharedState } from "./share.ts";
import { t } from "./words/common.ts";

/** Apart from the board's, which would call off a layout that is under way here */
const client = new RenderClient();

/** Where the rows begin under a table's header, and how far apart they are */
const HEAD = 44;
const ROW = 28;

/** The same for two documents that look the same on a card */
export const key = ({ code, columns, audit, room, layout, hide }: SharedState): string => JSON.stringify([code, columns, audit, room, layout, hide]);

/** All of the document, whatever part of it the board shows */
export async function picture({ code, columns, audit, room, layout, hide }: SharedState): Promise<Picture> {
  const { model } = compile(code);
  if (!model) return { drawing: null, said: t("has an error") };
  const tables = model.tables.filter((t) => audit === "expand" || t.origin !== "audit").length;
  if (!tables) return { drawing: null, said: t("empty") };
  const { scene } = await client.render(model, { ...drawing(model, { columns }), audit, room, direction: layout ?? "right", hide });
  const rows = (h: number) => Array.from({ length: Math.max(0, Math.floor((h - HEAD) / ROW)) }, (_, i) => HEAD + 4 + ROW * (i + 0.5));
  return {
    drawing: { bounds: { x: 0, y: 0, w: scene.width, h: scene.height }, marks: [
      ...scene.areas.map((a) => `<rect class="sk-area" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" rx="16"/>`),
      ...scene.links.map((l) => `<path class="sk-line" d="M${l.route.map((p) => `${p.x} ${p.y}`).join("L")}"/>`),
      ...scene.boxes.map((b) => `<g transform="translate(${b.x} ${b.y})"><rect class="sk-table" width="${b.w}" height="${b.h}" rx="12"/><path class="sk-name" d="M16 ${HEAD / 2}h${b.w * 0.45}"/><path class="sk-rows" d="${rows(b.h).map((y) => `M16 ${y}h${b.w * 0.3}M${b.w * 0.6} ${y}h${b.w * 0.25}`).join("")}"/></g>`),
    ].join("") },
    said: t(tables === 1 ? "{n} table" : "{n} tables", { n: tables }),
  };
}
