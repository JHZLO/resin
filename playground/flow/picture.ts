// The small drawing of a flowchart on its card in the gallery

import { layoutFlow, placeFlow } from "../../src/flow/geometry.ts";
import { compileFlow, foldFlow } from "../../src/flow/index.ts";
import { hasLanes, inLanes, layoutLanes } from "../../src/flow/lanes.ts";
import { viewScene } from "../../src/flow/scene.ts";
import { CHANGE_KINDS, bandPath, linePath, outline } from "../../src/flow/svg.ts";
import type { Picture } from "../gallery.ts";
import { RenderClient } from "../render-client.ts";
import { t } from "../words/flow.ts";
import type { FlowFile } from "./documents.ts";

export type Drawn = Pick<FlowFile, "source" | "direction" | "view" | "lanes" | "fold">;

/** Apart from the board's, which would call off a layout that is under way here */
const client = new RenderClient();

/** The same for two flowcharts that look the same on a card */
export const key = ({ source, direction, view, lanes, fold }: Drawn): string => JSON.stringify([source, direction, view, lanes, fold]);

export async function picture({ source, direction, view, lanes, fold }: Drawn): Promise<Picture> {
  const { model: whole, doc } = compileFlow(source);
  if (!whole) return { drawing: null, said: t("has an error") };
  const model = foldFlow(whole, fold ?? []);
  const inside = lanes && hasLanes(model) ? layoutLanes(model, direction) : null;
  const at = inside ? inside.at : model.placed || !model.shapes.length ? placeFlow(model, direction) : await client.run((elk) => layoutFlow(model, elk, direction));
  // Too small to read what the colors mean
  const scene = viewScene({ ...(inside ? inLanes(model, inside.areas) : model), legend: [] }, at, direction, view ?? "changes");
  const is = (...names: (string | null)[]) => names.filter(Boolean).map((n) => ` is-${n}`).join("");
  const shapes = new Set(doc.nodes.map((n) => n.name.text)).size;
  return {
    drawing: { bounds: scene.bounds, marks: [
      ...scene.areas.map((a) => `<rect class="sk-area" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" rx="16"/>`),
      ...CHANGE_KINDS.map((kind) => `<path class="sk-diff${is(kind)}" d="${bandPath(kind, scene)}"/>`),
      ...scene.lines.map((l) => `<path class="sk-line${is(l.hue, l.gone ? "gone" : null)}" d="${linePath(l.points)}"/>`),
      ...scene.shapes.map((s) => `<path class="sk-shape${is(s.kind, s.change, s.gone ? "gone" : null)}" transform="translate(${s.x} ${s.y})" d="${outline(s.kind, s.w, s.h)}"${s.color ? ` style="stroke:var(--shape-${s.color})"` : ""}/>`),
    ].join("") },
    said: shapes === 0 ? t("empty") : t(shapes === 1 ? "{n} shape" : "{n} shapes", { n: shapes }),
  };
}
