// The files of the other page of the playground, to look through and to go to. Each page shows one of these
// next to a gallery of its own (gallery.ts). What a card asks of the other page is in the address it leads to.

import checkout from "../examples/checkout.flow";
import order from "../examples/order.erd";
import refund from "../examples/refund.flow";
import shop from "../examples/shop.erd";
import { keptDocuments } from "./documents.ts";
import { type FlowFile, FlowFiles } from "./flow/documents.ts";
import * as flow from "./flow/picture.ts";
import { Gallery, type Item } from "./gallery.ts";
import * as erd from "./picture.ts";
import { type SharedState, readState } from "./share.ts";

const panel = (): HTMLElement => document.getElementById("other-files")!;

export const flowcharts = () => new Gallery<flow.Drawn, FlowFile>(panel(), [{ source: checkout, direction: "right" }, { source: refund, direction: "right" }], {
  ...flow,
  load: async () => new FlowFiles(localStorage).list(),
  href: (f) => `flow/#open:${f.id}`,
});

export const documents = () => new Gallery<{ state: SharedState }, Item & { state: SharedState }>(panel(), [order, shop].map((code) => ({ state: readState({ code })! })), {
  key: (of) => erd.key(of.state),
  picture: (of) => erd.picture(of.state),
  load: async () => (await keptDocuments(localStorage, indexedDB)).map(({ id, title, updated, state }) => ({ id, title, at: updated, state })),
  href: (f) => `../#open:${f.id}`,
});

/** What a card on the other page asked of this one, once: the id of a file to open, or of the button that starts one */
export function asked(what: "open" | "start"): string | null {
  const id = (what === "open" ? /^#open:([\w-]+)$/ : /^#start:(new-[a-z]+)$/).exec(location.hash)?.[1];
  if (!id || (what === "start" && !document.querySelector(`#files-menu button#${id}`))) return null;
  history.replaceState(null, "", location.pathname);
  return id;
}
