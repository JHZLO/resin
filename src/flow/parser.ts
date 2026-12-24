// Tokens → syntax tree of a flowchart document. The grammar is defined in docs/SPEC-FLOW.md §3.
//
// It recovers like the schema parser (../parser.ts): a wrong line is skipped and left out of the
// tree, and reading goes on with the next one, so one run reports every error.

import type { Ident, Span } from "../ast.ts";
import { type Diagnostic, error } from "../diagnostics.ts";
import { type Token, type TokenKind, lex } from "../lexer.ts";
import { type FlowArea, type FlowColor, type FlowConnection, type FlowDocument, type FlowLayout, type FlowMark, type FlowNode, type FlowPosition, type FlowService, type Label, NODE_KINDS, type NodeKind, OUTCOMES, SHAPE_COLORS } from "./ast.ts";

/** Thrown to abandon a line. The diagnostic has already been recorded */
class LineError extends Error {}

const KIND_LIST = "`start`, `step`, `choice`, `store` or `end`";
const COLOR_LIST = `${SHAPE_COLORS.slice(0, -1).map((c) => `\`${c}\``).join(", ")} or \`${SHAPE_COLORS[SHAPE_COLORS.length - 1]}\``;
const STATEMENTS = "a line is a shape, a connection, a `service`, the `colors` or the `layout`";

export function parseFlow(source: string): { doc: FlowDocument; diagnostics: Diagnostic[] } {
  const lexed = lex(source, true);
  const p = new Parser(lexed.tokens);
  const doc = p.document();
  return { doc, diagnostics: [...lexed.diagnostics, ...p.diagnostics] };
}

class Parser {
  readonly diagnostics: Diagnostic[] = [];
  private pos = 0;
  private readonly tokens: Token[];
  private readonly doc: FlowDocument = { nodes: [], connections: [], services: [], colors: null, layout: null };

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  // ---- token helpers ----

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }
  private next(): Token {
    const t = this.peek();
    if (t.kind !== "eof") this.pos++;
    return t;
  }
  private at(kind: TokenKind, offset = 0): boolean {
    return this.peek(offset).kind === kind;
  }
  private atArrow(offset = 0): boolean {
    return this.at("arrow", offset) || this.at("tildeArrow", offset);
  }
  /** A line that starts with this keyword. `start -> pay` starts with a name, whatever it is called */
  private atWord(word: string): boolean {
    const t = this.peek();
    return t.kind === "ident" && !t.quoted && t.value === word && !this.atArrow(1);
  }
  /** `colors {` or `layout {` */
  private atBlock(word: string): boolean {
    return this.atWord(word) && this.at("lbrace", 1);
  }
  private atKind(): boolean {
    return NODE_KINDS.some((kind) => this.atWord(kind));
  }
  private skipNewlines(): void {
    while (this.at("newline")) this.next();
  }
  /** Drop tokens up to the end of the line, and with a block it opens the whole block, keeping the
   *  newline and a closing brace of the block around it */
  private skipLine(): void {
    for (let depth = 0; !this.at("eof") && (depth > 0 || (!this.at("newline") && !this.at("rbrace"))); ) {
      const t = this.next();
      if (t.kind === "lbrace") depth++;
      else if (t.kind === "rbrace") depth--;
    }
  }
  private fail(message: string, span: Span, hint?: string): never {
    this.diagnostics.push(error(message, span, hint));
    throw new LineError(message);
  }
  private expect(kind: TokenKind, what: string, hint?: string): Token {
    const t = this.peek();
    if (t.kind === kind) return this.next();
    return this.fail(`expected ${what}, found ${describe(t)}`, t.span, hint);
  }
  private name(what: string, hint?: string): Ident {
    const t = this.expect("ident", what, hint);
    return t.quoted ? { text: t.value, span: t.span, quoted: true } : { text: t.value, span: t.span };
  }
  private label(): Label | null {
    if (!this.at("string")) return null;
    const t = this.next();
    return { text: t.value, span: t.span };
  }
  private outcome(): FlowConnection["outcome"] {
    const t = this.peek();
    const value = t.kind === "ident" && !t.quoted && OUTCOMES.find((o) => o === t.value);
    return value ? { value, span: this.next().span } : null;
  }
  private endOfStatement(hint?: string): void {
    if (this.at("newline") || this.at("eof") || this.at("rbrace")) return;
    this.fail(`unexpected ${describe(this.peek())}`, this.peek().span, hint ?? "one statement per line");
  }
  /** Read statements up to the closing brace, which it returns; null when the document ends first */
  private block(statement: () => void): Span | null {
    for (;;) {
      this.skipNewlines();
      if (this.at("rbrace")) return this.next().span;
      if (this.at("eof")) return null;
      this.line(statement);
    }
  }
  private line(statement: () => void): void {
    try {
      statement();
    } catch (e) {
      if (!(e instanceof LineError)) throw e;
      this.skipLine();
    }
  }

  // ---- statements ----

  document(): FlowDocument {
    for (;;) {
      this.skipNewlines();
      if (this.at("eof")) return this.doc;
      this.line(() => this.statement());
    }
  }

  /** The mark a line may start with, and the check that it stands before something it can mark */
  private mark(): FlowMark | null {
    const t = this.peek();
    if (t.kind !== "plus" && t.kind !== "minus") return null;
    this.next();
    if (this.atWord("service")) this.fail("a service has no mark", t.span, "mark the shapes in it");
    if (this.atBlock("layout")) this.fail("`layout` has no mark", t.span, "a shape stands in the same place as is and to be");
    if (this.atBlock("colors")) this.fail("`colors` has no mark", t.span, "a shape has the same color as is and to be");
    if (!this.at("ident")) this.fail(`expected a shape or a connection after \`${t.value}\`, found ${describe(this.peek())}`, this.peek().span, "a mark is for a shape or a connection: `- step old`, `+ a -> b`");
    return { version: t.kind === "plus" ? "to-be" : "as-is", span: t.span };
  }

  private statement(): void {
    const mark = this.mark();
    const t = this.peek();
    if (this.atWord("service")) this.service();
    else if (this.atBlock("colors")) this.colors();
    else if (this.atBlock("layout")) this.layout();
    else if (this.atKind()) this.shape(null, mark);
    else if (t.kind === "ident") this.connection(mark);
    else {
      this.diagnostics.push(error(`unexpected ${describe(t)}`, t.span, t.kind === "rbrace" ? "there is no block to close here" : STATEMENTS));
      if (t.kind === "rbrace") this.next();
      this.skipLine();
    }
  }

  private shape(service: Ident | null, mark: FlowMark | null): void {
    const kw = this.next();
    const kind = kw.value as NodeKind;
    const name = this.name(`a name for the ${kind}`, `write \`${kind} name "what it says"\``);
    const label = this.label();
    this.endOfStatement();
    const node: FlowNode = { mark, kind, kindSpan: kw.span, name, label, service, span: join(mark?.span ?? kw.span, (label ?? name).span) };
    this.doc.nodes.push(node);
  }

  private connection(mark: FlowMark | null): void {
    const from = this.name("a shape");
    const t = this.peek();
    if (!this.atArrow()) {
      // `decision paid "..."`: a shape of a kind resin does not have, rather than a broken connection
      if (t.kind === "ident" && !from.quoted) this.fail(`unknown kind of shape \`${from.text}\``, from.span, `a shape is ${KIND_LIST}`);
      this.fail(`expected \`->\` or \`~>\` after \`${from.text}\`, found ${describe(t)}`, t.span, STATEMENTS);
    }
    const arrow = this.next();
    const to = this.name("the shape the connection leads to");
    const outcome = this.outcome();
    const label = this.label();
    if (this.atArrow()) this.fail("a connection joins two shapes", this.peek().span, `write the next one on its own line: \`${to.text} -> ...\``);
    this.endOfStatement("a connection ends with `pass` or `fail`, a string, or both in that order");
    const connection: FlowConnection = { mark, from, to, async: arrow.kind === "tildeArrow", arrow: arrow.span, outcome, label, span: join(mark?.span ?? from.span, (label ?? outcome ?? to).span) };
    this.doc.connections.push(connection);
  }

  private service(): void {
    const kw = this.next();
    const name = this.name("a service name");
    const description = this.at("string") ? this.next().value : null;
    this.expect("lbrace", "`{`");
    const close = this.block(() => {
      const mark = this.mark();
      if (this.atKind()) return this.shape(name, mark);
      const t = this.peek();
      if (this.atWord("service")) {
        this.diagnostics.push(error("services cannot be nested", t.span, `close \`${name.text}\` before opening another service`));
        return this.skipLine();
      }
      if (t.kind === "ident" && this.atArrow(1)) this.fail("connections are written outside services", t.span, `move it below the closing \`}\` of \`${name.text}\``);
      if (t.kind === "ident" && this.at("ident", 1)) this.fail(`unknown kind of shape \`${t.value}\``, t.span, `a shape is ${KIND_LIST}`);
      this.fail(`expected a shape in service \`${name.text}\`, found ${describe(t)}`, t.span, `a shape is ${KIND_LIST}`);
    });
    if (!close) this.diagnostics.push(error(`service \`${name.text}\` is missing its closing \`}\``, name.span));
    const service: FlowService = { name, description, span: kw.span, close: close ?? name.span };
    this.doc.services.push(service);
    if (close) this.endOfStatement();
  }

  private colors(): void {
    const kw = this.next();
    this.next(); // {
    const entries: FlowColor[] = [];
    const close = this.block(() => {
      const hint = "write `name color`, a shape and the color of its edge";
      const name = this.name("the name of a shape", hint);
      const t = this.expect("ident", `a color for \`${name.text}\``, hint);
      const color = SHAPE_COLORS.find((c) => c === t.value && !t.quoted) ?? this.fail(`unknown color \`${t.value}\``, t.span, `a color is ${COLOR_LIST}`);
      this.endOfStatement();
      entries.push({ name, color, at: t.span, span: join(name.span, t.span) });
    });
    if (!close) this.diagnostics.push(error("`colors` is missing its closing `}`", kw.span));
    if (this.doc.colors) this.diagnostics.push(error("a document has one `colors`", kw.span, `the first one is on line ${this.doc.colors.span.line}`));
    else this.doc.colors = { entries, span: kw.span, close: close ?? kw.span };
    if (close) this.endOfStatement();
  }

  private layout(): void {
    const kw = this.next();
    this.next(); // {
    const positions: FlowPosition[] = [];
    const areas: FlowArea[] = [];
    const point = (hint: string) => {
      const x = this.expect("number", "the x coordinate", hint);
      this.expect("comma", "`,` between x and y", hint);
      return [x, this.expect("number", "the y coordinate", hint)] as const;
    };
    const close = this.block(() => {
      if (this.atWord("service") && this.at("ident", 1)) {
        const hint = "write `service name x,y width,height`, the top left corner and the size of its area";
        const word = this.next();
        const name = this.name("the name of a service", hint);
        const [x, y] = point(hint);
        const w = this.expect("number", "the width", hint);
        this.expect("comma", "`,` between width and height", hint);
        const h = this.expect("number", "the height", hint);
        this.endOfStatement();
        areas.push({ name, x: Number(x.value), y: Number(y.value), w: Number(w.value), h: Number(h.value), at: join(x.span, h.span), span: join(word.span, h.span) });
        return;
      }
      const hint = "write `name x,y`, the middle of the shape";
      const name = this.name("the name of a shape", hint);
      const [x, y] = point(hint);
      this.endOfStatement();
      positions.push({ name, x: Number(x.value), y: Number(y.value), at: join(x.span, y.span), span: join(name.span, y.span) });
    });
    if (!close) this.diagnostics.push(error("`layout` is missing its closing `}`", kw.span));
    const layout: FlowLayout = { positions, areas, span: kw.span, close: close ?? kw.span };
    if (this.doc.layout) this.diagnostics.push(error("a document has one `layout`", kw.span, `the first one is on line ${this.doc.layout.span.line}`));
    else this.doc.layout = layout;
    if (close) this.endOfStatement();
  }
}

const join = (a: Span, b: Span): Span => ({ line: a.line, col: a.col, len: b.col + b.len - a.col });

function describe(t: Token): string {
  if (t.kind === "string") return "a string";
  if (t.kind === "newline") return "end of line";
  if (t.kind === "eof") return "end of file";
  return `\`${t.value}\``;
}
