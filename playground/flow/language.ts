// The flowchart language in the editor: its colors, and the lines the board points at.

import { StreamLanguage } from "@codemirror/language";
import { type Extension, type Range, StateEffect, StateField, type Text } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import type { EditorLanguage } from "../editor.ts";
import { t } from "../words/flow.ts";

const KEYWORDS = /^(?:service|colors|layout|start|step|choice|store|end)(?=\s*[{`]|\s+[A-Za-z_])/;

/** What stands before `pass` or `fail`: an arrow and the shape it leads to */
const LED = /[-~]>\s*(?:`[^`]*`|\w+)\s*$/;

const flow = StreamLanguage.define<{ first: boolean }>({
  name: "resin-flow",
  startState: () => ({ first: true }),
  token(stream, state) {
    if (stream.sol()) state.first = true;
    if (stream.eatSpace()) return null;
    const { first } = state;
    state.first = false;
    if (stream.match("%%")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return "string";
    if (stream.match("->") || stream.match("~>")) return "operator";
    if (stream.match(/^-?\d+/)) return "number";
    if (first && stream.match(/^[-+](?=\s|[A-Za-z_`])/)) {
      state.first = true;
      return "punctuation";
    }
    if (first && stream.match(KEYWORDS)) return "keyword";
    if (LED.test(stream.string.slice(0, stream.pos)) && stream.match(/^(?:pass|fail)\b/)) return "keyword";
    if (stream.match(/^`[^`]*`?/) || stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) return "variableName";
    // A shape may follow the brace that opens a service on the same line
    if (stream.next() === "{") state.first = true;
    return "punctuation";
  },
  languageData: { commentTokens: { line: "%%" } },
});

/** Lines to point at: what is selected on the board, and what the board has just written */
export interface Marks {
  on?: readonly number[];
  flash?: readonly number[];
}
const setMarks = StateEffect.define<Marks>();
const marks = StateField.define<{ on: DecorationSet; flash: DecorationSet }>({
  create: () => ({ on: Decoration.none, flash: Decoration.none }),
  update(value, tr) {
    let next = tr.docChanged ? { on: value.on.map(tr.changes), flash: value.flash.map(tr.changes) } : value;
    for (const e of tr.effects) {
      if (!e.is(setMarks)) continue;
      const lines = (numbers: readonly number[], cls: string) =>
        Decoration.set([...new Set(numbers)].filter((n) => n >= 1 && n <= tr.state.doc.lines).sort((a, b) => a - b).map((n) => Decoration.line({ class: cls }).range(tr.state.doc.line(n).from)));
      next = {
        on: e.value.on ? lines(e.value.on, "cm-is-on") : next.on,
        // Two names for one animation: a line written twice in a row lights up twice
        flash: e.value.flash ? lines(e.value.flash, `cm-is-new-${(turn = 1 - turn)}`) : next.flash,
      };
    }
    return next;
  },
  provide: (field) => [EditorView.decorations.from(field, (v) => v.on), EditorView.decorations.from(field, (v) => v.flash)],
});
let turn = 0;

export function mark(view: EditorView, { reveal, ...what }: Marks & { /** A line to bring into view */ reveal?: number }): void {
  const effects: StateEffect<unknown>[] = [setMarks.of(what)];
  if (reveal && reveal <= view.state.doc.lines) effects.push(EditorView.scrollIntoView(view.state.doc.line(reveal).from, { y: "nearest", yMargin: 60 }));
  view.dispatch({ effects });
}

/** The lines of a flow as is and to be that are in one version */
const versions = StateField.define<DecorationSet>({
  create: ({ doc }) => markVersions(doc),
  update: (value, tr) => (tr.docChanged ? markVersions(tr.newDoc) : value),
  provide: (field) => EditorView.decorations.from(field),
});
function markVersions(doc: Text): DecorationSet {
  const out: Range<Decoration>[] = [];
  let at = 0;
  for (const line of doc.iterLines()) {
    const [, before, sign] = /^(\s*)([-+])(?=\s|[A-Za-z_`])/.exec(line) ?? [];
    const cls = sign === "+" ? "cm-to-be" : "cm-as-is";
    if (sign) out.push(Decoration.line({ class: cls }).range(at), Decoration.mark({ class: `${cls}-mark` }).range(at + before.length, at + before.length + 1));
    at += line.length + 1;
  }
  return Decoration.set(out);
}

function hint(): HTMLElement {
  const el = document.createElement("span");
  el.style.whiteSpace = "pre";
  el.textContent = t('Start with a shape:\n\nstart  cart  "Cart is ready"\nstep   pay   "Charge the card"\n\ncart -> pay\n\nOr draw on the board: the text writes itself.');
  return el;
}

const language: Extension = [flow, marks, versions];
export const FLOW: EditorLanguage = { language, label: t("flowchart source"), hint };
