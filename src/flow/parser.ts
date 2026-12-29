// Tokens → syntax tree of a flowchart document. The grammar is defined in docs/SPEC-FLOW.md §3.
//
// It recovers like the schema parser (../parser.ts): a wrong line is skipped and left out of the
// tree, and reading goes on with the next one, so one run reports every error.

import type { Ident, Span } from "../ast.ts";
import { type Diagnostic, error } from "../diagnostics.ts";
import { type Token, type TokenKind, lex } from "../lexer.ts";
import { type FlowArea, type FlowColor, type FlowColorMeaning, type FlowConnection, type FlowDocument, type FlowLayout, type FlowMark, type FlowNode, type FlowPosition, type FlowService, type Label, NODE_KINDS, type NodeKind, OUTCOMES, SHAPE_COLORS } from "./ast.ts";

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
  private readonly unclosed: Set<Token>;
  private readonly doc: FlowDocument = { nodes: [], connections: [], services: [], colors: null, layout: null };

  constructor(tokens: Token[]) {
    this.tokens = tokens;
    // A connection inside a closed service is a mistake. In an unclosed one it tells us where to resume.
    const open: Token[] = [];
    for (const t of tokens) {
      if (t.kind === "lbrace") open.push(t);
      if (t.kind === "rbrace") open.pop();
    }
    this.unclosed = new Set(open);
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
  private atWord(word: string, offset = 0): boolean {
    const t = this.peek(offset);
    return t.kind === "ident" && !t.quoted && t.value === word && !this.atArrow(offset + 1);
  }
  /** Is there another closing brace before a new block or connection? */
  private closingAhead(offset: number): boolean {
    for (let i = this.pos + offset; i < this.tokens.length; i++) {
      const t = this.tokens[i];
      if (t.kind === "rbrace") return true;
      if (t.kind === "lbrace" || t.kind === "arrow" || t.kind === "tildeArrow") break;
    }
    return false;
  }
  private atBlock(word: string): boolean {
    return this.atWord(word) && (this.at("lbrace", 1) || (this.at("newline", 1) && (this.at("lbrace", 2) || this.closingAhead(2))));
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
      if (t.kind === "lbrace" && !this.unclosed.has(t)) depth++;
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
    if (this.at("lbrace")) this.fail("unexpected `{`", this.peek().span, "remove the extra `{`");
    this.fail(`unexpected ${describe(this.peek())}`, this.peek().span, hint ?? "one statement per line");
  }
  /** A statement that cannot belong to an unclosed block. Names can be keywords: `step red` can be a color. */
  private outside(block: string): boolean {
    const marked = this.at("plus") || this.at("minus");
    if (this.atArrow(marked ? 2 : 1) || this.atBlock("colors") || this.atBlock("layout")) return true;
    if (this.atWord("service") && this.at("lbrace", this.at("string", 2) ? 3 : 2)) return true;
    if (block === "service") return false;
    if (marked) return true;
    if (!this.atKind() || !this.at("ident", 1)) return false;
    return block !== "colors" || this.at("string", 2) || !this.isColor(1);
  }
  private isColor(offset: number): boolean {
    const t = this.peek(offset);
    return t.kind === "ident" && !t.quoted && SHAPE_COLORS.some((color) => color === t.value);
  }
  /** A color or position between two closing braces still belongs to the block. */
  private moreEntries(block: string): boolean {
    if (block === "service") return false;
    let i = 1;
    while (this.at("newline", i)) i++;
    if (!this.at("ident", i)) return false;
    const area = this.atWord("service", i) && this.at("ident", i + 1);
    const entry = block === "colors" ? this.isColor(i + 1) || (this.isColor(i) && this.at("string", i + 1)) : this.at("number", i + (area ? 2 : 1));
    return entry && this.closingAhead(i);
  }
  private block(kw: Token, statement: () => void, service?: Ident): Span | null {
    if (this.at("newline") && this.at("lbrace", 1)) {
      this.next();
      this.diagnostics.push(error("unexpected `{`", this.peek().span, "move `{` to the end of the previous line"));
    }
    const missing = this.at("newline") && this.closingAhead(1);
    if (missing) this.diagnostics.push(error("expected `{`, found end of line", this.peek().span, "add `{` at the end of this line"));
    const unclosed = !missing && this.unclosed.has(this.expect("lbrace", "`{`"));
    for (;;) {
      this.skipNewlines();
      if (this.at("rbrace")) {
        if (!this.moreEntries(kw.value)) return this.next().span;
        this.diagnostics.push(error("unexpected `}`", this.next().span, "remove the extra `}`"));
        continue;
      }
      if (this.at("eof") || (unclosed && this.outside(kw.value))) {
        const block = service ? `service \`${service.text}\`` : describe(kw);
        const message = `${block} is missing its closing \`}\``;
        this.diagnostics.push(this.at("eof")
          ? error(message, service?.span ?? kw.span, "add `}` at the end of the block")
          : error(message, this.peek().span, "insert `}` before this line"));
        return null;
      }
      if (unclosed && this.at("lbrace")) {
        this.diagnostics.push(error("unexpected `{`", this.next().span, "remove the extra `{`"));
        continue;
      }
      this.line(statement, unclosed);
    }
  }
  private line(statement: () => void, unclosed = false): void {
    try {
      statement();
    } catch (e) {
      if (!(e instanceof LineError)) throw e;
      if (unclosed && this.at("lbrace")) this.next();
      else this.skipLine();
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
      if (t.kind === "rbrace") {
        this.diagnostics.push(error("unexpected `}`", this.next().span, "remove `}` because there is no block to close here"));
        return;
      }
      this.fail(`unexpected ${describe(t)}`, t.span, t.kind === "lbrace" ? "remove `{` or start a block with `service name`, `colors` or `layout`" : STATEMENTS);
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
    const name = this.name("a service name", "write `service name {`");
    const description = this.at("string") ? this.next().value : null;
    const close = this.block(kw, () => {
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
    }, name);
    const service: FlowService = { name, description, span: kw.span, close: close ?? name.span };
    this.doc.services.push(service);
    if (close) this.endOfStatement();
  }

  private colors(): void {
    const kw = this.next();
    const entries: FlowColor[] = [];
    const meanings: FlowColorMeaning[] = [];
    const colorOf = (t: Token) => SHAPE_COLORS.find((c) => c === t.value && !t.quoted) ?? this.fail(`unknown color \`${t.value}\``, t.span, `a color is ${COLOR_LIST}`);
    const close = this.block(kw, () => {
      const first = this.peek();
      if (first.kind === "ident" && !first.quoted && this.at("string", 1)) {
        const color = colorOf(this.next());
        const label = this.label()!;
        this.endOfStatement();
        meanings.push({ color, at: first.span, label, span: join(first.span, label.span) });
        return;
      }
      const hint = this.isColor(0) ? `write \`${first.value} "what it means"\`, or \`name color\` for a shape` : "write `name color`, a shape and the color of its edge";
      const name = this.name("the name of a shape", hint);
      const t = this.expect("ident", `a color for \`${name.text}\``, hint);
      const color = colorOf(t);
      this.endOfStatement(this.at("string") ? `what a color means is a line of its own: \`${color} "..."\`` : undefined);
      entries.push({ name, color, at: t.span, span: join(name.span, t.span) });
    });
    if (this.doc.colors) this.diagnostics.push(error("a document has one `colors`", kw.span, `the first one is on line ${this.doc.colors.span.line}`));
    else this.doc.colors = { entries, meanings, span: kw.span, close: close ?? kw.span };
    if (close) this.endOfStatement();
  }

  private layout(): void {
    const kw = this.next();
    const positions: FlowPosition[] = [];
    const areas: FlowArea[] = [];
    const point = (hint: string) => {
      const x = this.expect("number", "the x coordinate", hint);
      this.expect("comma", "`,` between x and y", hint);
      return [x, this.expect("number", "the y coordinate", hint)] as const;
    };
    const close = this.block(kw, () => {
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
