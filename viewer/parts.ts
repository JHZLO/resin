// Choosing the parts of a row the cards show: one row of a card as a sample, in the card's own type,
// colors and order, with the name of each part above it. Pressing a part leaves it out of the cards or
// brings it back; a part left out fades in the sample. The column's name always stays, so it is not a
// button. The page keeps which parts are hidden and builds this again when they change.

import { CARD_PARTS, type CardPart } from "../src/index.ts";
import { VIEWER, t } from "./words.ts";

interface Sample {
  caption: keyof typeof VIEWER;
  cls: string;
  text: string;
}
const NAME: Sample = { caption: "Column", cls: "p-name", text: "customer_id" };
const SAMPLE: Record<CardPart, Sample & { what: keyof typeof VIEWER }> = {
  keys: { caption: "Key", cls: "p-key", text: "FK", what: "the key labels" },
  tags: { caption: "Tags", cls: "p-tag", text: "IX", what: "the tags" },
  descriptions: { caption: "Description", cls: "p-desc", text: "Customer", what: "the descriptions" },
  types: { caption: "Type", cls: "p-type", text: "bigint", what: "the types" },
  nulls: { caption: "Null", cls: "p-null", text: "NULL", what: "NULL" },
  indexes: { caption: "Indexes", cls: "p-type", text: "idx (a, b)", what: "the indexes" },
};

function span(cls: string, text: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = cls;
  el.textContent = text;
  return el;
}

function cell(tag: "span" | "button", s: Sample): HTMLElement {
  const el = document.createElement(tag);
  el.className = "p-part";
  // Of the samples only the description is a word, and has an entry
  el.append(span("p-cap", t(s.caption)), span(`p-val ${s.cls}`, t(s.text as keyof typeof VIEWER)));
  return el;
}

/** The sample row. `toggle` is called with the part pressed; the page decides what follows */
export function cardParts(hidden: ReadonlySet<CardPart>, toggle: (part: CardPart) => void): HTMLElement {
  const row = document.createElement("div");
  row.className = "rz-parts";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", t("Parts of a row"));
  const button = (part: CardPart): HTMLElement => {
    const b = cell("button", SAMPLE[part]) as HTMLButtonElement;
    b.type = "button";
    b.dataset.part = part;
    b.setAttribute("aria-pressed", String(!hidden.has(part)));
    b.title = t(hidden.has(part) ? "Show {what}" : "Leave out {what}", { what: t(SAMPLE[part].what) });
    b.addEventListener("click", () => toggle(part));
    return b;
  };
  // The card's order: the key label, the name, then the rest
  row.append(button("keys"), cell("span", NAME), ...CARD_PARTS.filter((p) => p !== "keys").map(button));
  return row;
}
