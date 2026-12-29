// Suggestions for the word under the cursor in a flowchart.
import { type Completion, type CompletionContext, type CompletionResult, acceptCompletion, autocompletion, closeCompletion, startCompletion } from "@codemirror/autocomplete";
import { type Extension, Prec } from "@codemirror/state";
import { EditorView, keymap, tooltips } from "@codemirror/view";
import { quoteName } from "../../src/ast.ts";
import { type FlowDocument, NODE_KINDS, OUTCOMES, SHAPE_COLORS, parseFlow } from "../../src/flow/index.ts";
import { lex } from "../../src/lexer.ts";
import { t } from "../words/flow.ts";

const words = (names: readonly string[]) => names.map((label) => ({ label }));
const kinds = words(NODE_KINDS);
const blocks = words(["service", "colors", "layout"]);
const colors = words(SHAPE_COLORS);
const outcomes = words(OUTCOMES);

function suggest({ state, pos, explicit, view }: CompletionContext, compiled: FlowDocument | null): CompletionResult | null {
  if (!view?.hasFocus || view.compositionStarted || !state.selection.main.empty) return null;
  const line = state.doc.lineAt(pos);
  const before = state.sliceDoc(line.from, pos);
  const { tokens } = lex(before, true);
  tokens.pop(); // end of input
  const last = tokens.at(-1);
  const tail = before.slice(last ? last.span.col - 1 + last.span.len : 0);
  // The lexer leaves comments out. Only whitespace may follow the last token.
  if (tail.trim() || last?.kind === "string") return null;
  const word = !tail && last?.kind === "ident" ? tokens.pop() : null;
  const typed = word ? before.slice(word.span.col - 1) : "";
  if (!typed && !explicit) return null;
  const quoted = typed.startsWith("`");
  if (quoted && typed.length > 1 && typed.endsWith("`")) return null;

  // The board waits for a pause in typing. Even a partial tree has the declarations we need.
  const doc = compiled ?? parseFlow(state.doc.toString()).doc;
  const open = tokens.findIndex((t) => t.kind === "lbrace");
  let block: string | undefined;
  if (open >= 0) {
    block = tokens[0].value;
    tokens.splice(0, open + 1);
  } else {
    for (const b of [doc.colors, doc.layout, ...doc.services]) {
      if (!b || b.span.line >= line.number) continue;
      const header = "name" in b ? b.name.span : b.span;
      if (b.close.line >= line.number || b.close === header) block = b === doc.colors ? "colors" : b === doc.layout ? "layout" : "service";
    }
  }

  const shapes = (): Completion[] => {
    const names = new Map<string, Completion>();
    for (const { name, kind } of doc.nodes) {
      const label = name.text;
      const apply = quoted ? `\`${label}\`` : quoteName(label);
      names.set(label, { label: quoted ? apply : label, apply, detail: kind });
    }
    return [...names.values()];
  };
  const marked = tokens[0]?.kind === "plus" || tokens[0]?.kind === "minus";
  if (marked) tokens.shift();
  let options: Completion[];
  if (!tokens.length) {
    if (block === "colors") options = [...shapes(), ...colors.filter(({ label }) => !doc.colors?.meanings.some((m) => m.color === label)).map((c) => ({ ...c, detail: t("meaning"), boost: -1 }))];
    else if (block === "layout") options = shapes();
    else if (block === "service") options = kinds;
    else options = [...kinds, ...(marked ? [] : blocks), ...shapes()];
  } else if (block === "colors" && tokens.length === 1 && tokens[0].kind === "ident") {
    options = colors;
  } else if (!block && tokens[0].kind === "ident" && (tokens[1]?.kind === "arrow" || tokens[1]?.kind === "tildeArrow")) {
    if (tokens.length === 2) options = shapes();
    else if (tokens.length === 3 && tokens[2].kind === "ident") options = outcomes;
    else return null;
  } else return null;

  // Enter after a complete word starts a line, even when another name starts with that word.
  const complete = (text: string) => options.some((o) => (o.apply ?? o.label) === text);
  if (complete(typed)) return null;
  return { from: pos - typed.length, options, validFor: (text) => /^[\p{L}\p{N}_]+$/u.test(text) && !complete(text) };
}

export function completions(document: () => FlowDocument | null): Extension {
  return [
    Prec.highest(keymap.of([
      { key: "Escape", run: closeCompletion, stopPropagation: true },
      { key: "Tab", run: acceptCompletion },
    ])),
    EditorView.domEventHandlers({
      compositionstart(_, view) { closeCompletion(view); },
      // Committing the last syllable unchanged does not send another text edit.
      compositionend(event, view) {
        if (event.data) queueMicrotask(() => {
          if (view.hasFocus && !view.compositionStarted) startCompletion(view);
        });
      },
    }),
    autocompletion({ override: [(context) => suggest(context, document())], icons: false, filterStrict: true, activateOnTypingDelay: 150, interactionDelay: 0 }),
    tooltips({
      tooltipSpace(view) {
        const { left, top, right, bottom } = view.dom.getBoundingClientRect();
        return { left, top, right: right - 8, bottom };
      },
    }),
  ];
}
