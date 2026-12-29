// What a canvas does to a document, as changes to its text: every function takes the source and gives
// the source after the change. The document stays the one place the flow is kept, and a change
// reads as if a person had typed it: new lines go where that kind of line already is, in the columns
// the lines around them use, and nothing else moves.
//
// Call only on a source without errors. Names that are not in the document change nothing.
//
// A `tracked` edit is one of what is to be (docs/SPEC-FLOW.md §4.6): a line that is in both versions is
// kept as it is, and what is new gets a mark. Any other edit of a document with two versions is one of
// the version as is, and of what the two share.

import type { Ident, Span } from "../ast.ts";
import { lex } from "../lexer.ts";
import type { FlowArea, FlowColors, FlowConnection, FlowDocument, FlowNode, FlowPosition, FlowService, FlowVersion, NodeKind, Outcome, ShapeColor } from "./ast.ts";
import { type Direction, placeFlow } from "./geometry.ts";
import { compileFlow, flowVersion } from "./index.ts";
import type { FlowLink, FlowModel, FlowPoint, FlowRect } from "./model.ts";
import { parseFlow } from "./parser.ts";
import { isIn, versionsOf } from "./versions.ts";

/** Keywords that may start a line; a shape of that name is fine, but reads badly */
const WORDS = new Set(["service", "colors", "layout", "start", "step", "choice", "store", "end"]);

const quoted = (text: string): string => `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
const quote = (text: string): string => quoted(text.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").trim());
const written = (name: string): string => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `\`${name.replace(/`/g, "")}\``);
const spelled = (id: Ident): string => (id.quoted ? `\`${id.text}\`` : id.text);

type Statement = FlowNode | FlowConnection;
const SIGN: Record<FlowVersion, string> = { "as-is": "-", "to-be": "+" };

/** A statement without its mark */
function bare(s: Statement): Span {
  const first = "kind" in s ? s.kindSpan : s.from.span;
  return { ...first, len: s.span.col + s.span.len - first.col };
}

/** The column a statement starts in when it has no mark: the one it is in when the lines like it start
 *  there, or else the one its mark is in */
function plainColumn(doc: FlowDocument, s: Statement): number {
  const { col } = bare(s);
  if (!s.mark || ("kind" in s && s.service)) return col;
  const like = "kind" in s ? doc.nodes.filter((n) => !n.service) : doc.connections;
  return like.some((o) => !o.mark && o.span.col === col) ? col : s.mark.span.col;
}

const fromBelow = <T extends { span: Span }>(items: readonly T[]): T[] => [...items].sort((a, b) => b.span.line - a.span.line || b.span.col - a.span.col);

/** The document as lines, changed from the bottom up so positions above a change stay valid */
class Text {
  readonly lines: string[];
  private readonly newline: string;
  constructor(source: string) {
    this.newline = source.includes("\r\n") ? "\r\n" : "\n";
    this.lines = source.split(/\r?\n/);
  }
  replace(span: Span, text: string): void {
    const line = this.lines[span.line - 1];
    const [before, after] = [line.slice(0, span.col - 1), line.slice(span.col - 1 + span.len)];
    // A name in backticks may stand right against a word; one without them may not
    const gap = (a: string, b: string): string => (/\w$/.test(a) && /^\w/.test(b) ? " " : "");
    this.lines[span.line - 1] = before + gap(before, text) + text + gap(text, after) + after;
  }
  /** Another name in the place of one. The columns after it stay where they are while there is room */
  rename({ span }: Ident, next: string): void {
    const gap = /^ */.exec(this.lines[span.line - 1].slice(span.col - 1 + span.len))![0].length;
    const more = written(next).length - span.len;
    this.replace({ ...span, len: span.len + gap }, written(next) + " ".repeat(gap ? Math.max(1, gap - more) : 0));
  }
  /** Drop a statement with its line; a line that also holds a comment or a brace keeps those */
  remove(span: Span): void {
    const line = this.lines[span.line - 1];
    const [before, after] = [line.slice(0, span.col - 1), line.slice(span.col - 1 + span.len).trimStart()];
    if (before.trim() || after) this.lines[span.line - 1] = before + after;
    else this.lines.splice(span.line - 1, 1);
  }
  /** Leave a block's comments in its place. A quoted name or a description can contain %% too. */
  private dropBlock(span: Span, close: Span): void {
    const comments = this.lines.slice(span.line - 1, close.line).flatMap((line) => {
      if (!line.includes("%%")) return [];
      const last = lex(line, true).tokens.at(-2)?.span;
      const rest = line.slice(last ? last.col - 1 + last.len : 0).trimStart();
      return rest.startsWith("%%") ? [/^\s*/.exec(line)![0] + rest] : [];
    });
    this.lines.splice(span.line - 1, close.line - span.line + 1, ...comments);
  }
  /** Drop the `colors` or the `layout`, with the empty lines that set it apart */
  removeLook({ span, close }: { span: Span; close: Span }): void {
    const { lines } = this;
    this.dropBlock(span, close);
    while (span.line === 1 && lines.length > 1 && !lines[0].trim()) lines.shift();
    for (let at = span.line - 1; at > 0 && at - 1 < lines.length && !lines[at - 1].trim() && !(lines[at] ?? "").trim(); at--) lines.splice(at - 1, 1);
    while (lines.length && !last(lines)!.trim()) lines.pop();
    lines.push("");
  }
  /** Drop a service that has nothing in it, with the empty line after it */
  removeBlock({ span, close }: FlowService): void {
    this.dropBlock(span, close);
    if (!this.lines[span.line - 1]?.trim()) this.lines.splice(span.line - 1, 1);
  }
  /** Mark a statement. For two versions it becomes two lines, and what else its line holds goes with the
   *  last one. The mark takes the two columns in front of it when they are free */
  mark(s: Statement, ...versions: FlowVersion[]): void {
    const { line, col, len } = bare(s);
    const whole = this.lines[line - 1];
    const [before, said, after] = [whole.slice(0, col - 1), whole.slice(col - 1, col - 1 + len), whole.slice(col - 1 + len)];
    const tight = before.trim() !== "";
    const lead = tight ? "" : before.replace(/ {2}$/, "");
    this.lines.splice(line - 1, 1, ...(tight ? [before.trimEnd()] : []), ...versions.map((v, i) => `${lead}${SIGN[v]} ${said}${i === versions.length - 1 ? after : ""}`));
  }
  unmark(doc: FlowDocument, s: Statement): void {
    if (!s.mark) return;
    const { col } = s.mark.span;
    this.replace({ ...s.mark.span, len: bare(s).col - col }, " ".repeat(plainColumn(doc, s) - col));
  }
  insertAfter(line: number, ...text: string[]): void {
    this.lines.splice(line, 0, ...text);
  }
  /** Add lines at the end of a block. One that closes on the line of its last statement opens up */
  insertBefore(close: Span, ...text: string[]): void {
    const line = this.lines[close.line - 1];
    const before = line.slice(0, close.col - 1);
    if (before.trim()) this.lines.splice(close.line - 1, 1, before.trimEnd(), ...text, line.slice(close.col - 1));
    else this.insertAfter(close.line - 1, ...text);
  }
  toString(): string {
    return this.lines.join(this.newline);
  }
}

const last = <T>(items: readonly T[]): T | undefined => items[items.length - 1];
const pad = (text: string, col: number, at: number): string => text + " ".repeat(Math.max(1, col - at - text.length));

/** What comes before a new line that starts in the column `start`, counted without the mark */
const lead = (start: number, mark: FlowVersion | null): string => (mark ? `${" ".repeat(start - 3)}${SIGN[mark]} ` : " ".repeat(start - 1));
/** The column a new line starts in next to one like it */
const startLike = (doc: FlowDocument, like: Statement, mark: FlowVersion | null): number => (mark ? Math.max(3, bare(like).col) : plainColumn(doc, like));

interface NewShape {
  kind: NodeKind;
  name: string;
  quotedLabel: string | null;
}
/** Where new shapes go */
interface Among {
  service: string | null;
  mark: FlowVersion | null;
}

/** Add a shape. Its name is the kind and the first free number, unless one is given */
export function addShape(source: string, kind: NodeKind, options: { name?: string; label?: string | null; service?: string | null; tracked?: boolean } = {}): { source: string; name: string } {
  const taken = new Set(parseFlow(source).doc.nodes.map((n) => n.name.text));
  let name = options.name ?? "";
  for (let i = 1; !name || taken.has(name); i++) name = `${kind}${i}`;
  return { source: writeShapes(source, [{ kind, name, quotedLabel: options.label ? quote(options.label) : null }], { service: options.service ?? null, mark: options.tracked ? "to-be" : null }), name };
}

function writeShapes(source: string, shapes: readonly NewShape[], among: Among): string {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const service = doc.services.find((s) => s.name.text === among.service);
  const like = last(doc.nodes.filter((n) => (n.service?.text ?? null) === (service?.name.text ?? null)));
  // In the columns of the shape it is written after, unless that one is on the line of its service
  const model = like?.span.line === service?.span.line ? undefined : like;
  const start = model ? startLike(doc, model, among.mark) : service || among.mark ? 3 : 1;
  const column = (of: Span | undefined, otherwise: number): number => (model && of ? of.col - bare(model).col + start : otherwise);
  const wide = Math.max(...shapes.map((s) => written(s.name).length));
  const lines = shapes.map((shape) => {
    const head = pad(shape.kind, column(model?.name.span, start + 7), start);
    const at = start + head.length;
    const name = written(shape.name);
    return lead(start, among.mark) + head + (shape.quotedLabel ? pad(name, column(model?.label?.span, at + wide + 2), at) + shape.quotedLabel : name);
  });
  if (service && (!like || like.span.line === service.close.line)) text.insertBefore(service.close, ...lines);
  else if (like) text.insertAfter(like.span.line, ...lines);
  else {
    // The first shape outside a service: above the connections, or below everything there is
    const next = doc.connections[0]?.span.line ?? firstLook(doc);
    if (next) text.insertAfter(next - 1, ...lines, "");
    else append(text, lines);
  }
  return text.toString();
}

/** The line of the first block that says how the flow looks, if there is one */
const firstLook = ({ colors, layout }: FlowDocument): number | undefined => [colors, layout].flatMap((block) => block?.span.line ?? []).sort((a, b) => a - b)[0];

/** Add lines at the end, after one empty line, and end the text with a newline */
function append(text: Text, lines: readonly string[]): void {
  while (text.lines.length && !last(text.lines)!.trim()) text.lines.pop();
  if (text.lines.length) text.lines.push("");
  text.lines.push(...lines, "");
}

export interface NewConnection {
  from: string;
  to: string;
  async?: boolean;
  label?: string | null;
}

function sameConnection(c: FlowConnection, { from, to, async = false, label }: NewConnection): boolean {
  return c.from.text === from && c.to.text === to && c.async === async && (c.label?.text || null) === (label || null);
}

export function connect(source: string, { from, to, async = false, label = null }: NewConnection, tracked = false): string {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const same = doc.connections.filter((c) => sameConnection(c, { from, to, async, label }));
  if (same.some((c) => isIn(c.mark, edited(tracked)))) return source;
  if (same.length) {
    // The other version has it: now both do
    text.unmark(doc, same[0]);
    return text.toString();
  }
  // After the connections that already leave the shape, so its ways out stay together
  const like = last(doc.connections.filter((c) => c.from.text === from)) ?? last(doc.connections);
  writeConnections(doc, text, like, [connectionLine(doc, like, tracked ? "to-be" : null, { from, to, async, said: label && quote(label) })]);
  return text.toString();
}

function writeConnections(doc: FlowDocument, text: Text, like: FlowConnection | undefined, lines: readonly string[]): void {
  if (like) text.insertAfter(like.span.line, ...lines);
  else if (firstLook(doc)) text.insertAfter(firstLook(doc)! - 1, ...lines, "");
  else append(text, lines);
}

/** `said`: what comes after the names, as it is written */
function connectionLine(doc: FlowDocument, like: FlowConnection | undefined, mark: FlowVersion | null, { from, to, async, said }: { from: string; to: string; async: boolean; said: string | null }): string {
  const start = like ? startLike(doc, like, mark) : mark ? 3 : 1;
  const head = pad(written(from), like ? like.arrow.col - bare(like).col + start : 0, start);
  const target = written(to);
  const at = start + head.length + 3;
  return `${lead(start, mark)}${head}${async ? "~>" : "->"} ${said ? pad(target, tailColumn(doc.connections, start), at) + said : target}`;
}

/** What a line has after its names: what it says, and in front of that what the answer means */
const tail = (s: Statement): Span | undefined => (("kind" in s ? null : s.outcome) ?? s.label)?.span;

/** The column the tails of these lines start in, for one that starts in the column `start`, or 0 */
function tailColumn(lines: readonly Statement[], start: number): number {
  const like = last(lines.filter(tail));
  return like ? tail(like)!.col - bare(like).col + start : 0;
}

/** The version an edit is made in */
const edited = (tracked: boolean): FlowVersion => (tracked ? "to-be" : "as-is");

type Edit<T extends Statement> = (source: string, statement: T, doc: FlowDocument) => string;

/** Edit the line of a shape. In a tracked edit a line for both versions becomes one for each first */
function editShape(source: string, name: string, tracked: boolean, edit: Edit<FlowNode>): string {
  const { doc } = parseFlow(source);
  const node = doc.nodes.find((n) => n.name.text === name && isIn(n.mark, edited(tracked)));
  if (!node) return source;
  if (!tracked || node.mark) return join(edit(source, node, doc));
  const text = new Text(source);
  text.mark(node, "as-is", "to-be");
  return editShape(text.toString(), name, tracked, edit);
}

/** The same for a connection, by its place among the document's connections. One that is in one version
 *  because of its shapes gets the mark that says so: the edit may lead it to others */
function editConnection(source: string, index: number, tracked: boolean, edit: Edit<FlowConnection>): string {
  const { doc } = parseFlow(source);
  const c = doc.connections[index];
  const versions = c ? versionsOf(doc)(c) : [];
  if (!versions.includes(edited(tracked))) return source;
  if (c.mark || (!tracked && versions.length === 2)) {
    const next = edit(source, c, doc);
    return next === source ? source : join(next);
  }
  const text = new Text(source);
  text.mark(c, ...versions);
  const split = text.toString();
  const next = editConnection(split, index + versions.length - 1, tracked, edit);
  return next === split ? source : next;
}

/** A line as is and one to be that say the same become one line for both */
function join(source: string): string {
  const { doc } = parseFlow(source);
  const said = (s: Statement): string => JSON.stringify("kind" in s ? [s.name.text, s.kind, s.label?.text || null, s.service?.text] : [s.from.text, s.to.text, s.async, s.outcome?.value, s.label?.text || null]);
  for (const lines of [doc.nodes, doc.connections] as const)
    for (const now of lines) {
      const was = now.mark?.version === "to-be" && lines.find((s) => s.mark?.version === "as-is" && said(s) === said(now));
      if (was) return join(rejoin(source, doc, was, now));
    }
  return source;
}

/** One line for both versions again. It says what the one as is says */
function rejoin(source: string, doc: FlowDocument, was: Statement, now: Statement): string {
  const text = new Text(source);
  const sameService = !("kind" in was && "kind" in now) || was.service?.text === now.service?.text;
  if (sameService && now.span.line === was.span.line + 1) {
    // In the place of the lower one, which has the comment
    const { line, col, len } = bare(was);
    text.replace(bare(now), text.lines[line - 1].slice(col - 1, col - 1 + len));
    text.unmark(doc, now);
    text.remove(was.span);
  } else for (const s of fromBelow([was, now])) s === was ? text.unmark(doc, s) : text.remove(s.span);
  return text.toString();
}

/** What a shape says. An empty text leaves the shape with its name */
export const setLabel = (source: string, name: string, label: string, tracked = false): string =>
  editShape(source, name, tracked, (text, node, doc) => relabel(text, node.label?.span ?? null, node.name.span, label, tailColumn(doc.nodes.filter((n) => n.service?.text === node.service?.text), node.kindSpan.col)));

/** What a connection says, by its place among the document's connections */
export const setConnectionLabel = (source: string, index: number, label: string, tracked = false): string =>
  editConnection(source, index, tracked, (text, c, doc) => relabel(text, c.label?.span ?? null, (c.outcome ?? c.to).span, label, c.outcome ? 0 : tailColumn(doc.connections, c.from.span.col)));

function relabel(source: string, label: Span | null, after: Span, value: string, column: number): string {
  const text = new Text(source);
  const end = { line: after.line, col: after.col + after.len, len: 0 };
  if (!value.trim()) {
    if (!label) return source;
    text.replace({ ...end, len: label.col + label.len - end.col }, "");
  } else if (label) text.replace(label, quote(value));
  else text.replace(end, pad("", column, end.col) + quote(value));
  return text.toString();
}

/** Give a shape another name everywhere it is written */
export function renameShape(source: string, name: string, next: string): string {
  const { doc } = parseFlow(source);
  if (name === next || doc.nodes.some((n) => n.name.text === next)) return source;
  const text = new Text(source);
  const looks = [...(doc.colors?.entries ?? []), ...(doc.layout?.positions ?? [])];
  const uses = [...doc.nodes.map((n) => n.name), ...doc.connections.flatMap((c) => [c.from, c.to]), ...looks.map((e) => e.name)];
  for (const id of uses.filter((id) => id.text === name).sort((a, b) => b.span.line - a.span.line || b.span.col - a.span.col)) text.rename(id, next);
  // A color or a position that was left behind by a shape of that name
  for (const { span } of fromBelow(looks.filter((e) => e.name.text === next))) text.remove(span);
  return text.toString();
}

/** Give a service another name. Its shapes are written inside it, so only its own line changes, and the
 *  one with the size of its area */
export function renameService(source: string, name: string, to: string): string {
  const { doc } = parseFlow(source);
  const service = doc.services.find((s) => s.name.text === name);
  // What a person typed: a name has no backticks in it, and is on one line
  const next = to.replace(/`/g, "").replace(/\s+/g, " ").trim();
  if (!service || !next || doc.services.some((s) => s.name.text === next)) return source;
  const text = new Text(source);
  const [area, other] = [name, next].map((n) => doc.layout?.areas.find((a) => a.name.text === n));
  if (area) text.rename(area.name, next);
  text.replace(service.name.span, written(next));
  // A size that was left behind by a service of that name
  if (area && other) text.remove(other.span);
  return text.toString();
}

/** Words a short name does without */
const SMALL = new Set(["a", "an", "and", "are", "as", "at", "for", "from", "in", "is", "it", "of", "on", "or", "the", "to", "with"]);

/** A name for a shape from what it says: `Charge the card` is `charge_card`. Null when there is
 *  nothing to make one from without backticks */
export function nameFrom(label: string, taken: ReadonlySet<string>): string | null {
  if (/[^\n\x20-\x7E]/.test(label)) return null;
  const words = label.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const telling = words.filter((w) => !SMALL.has(w));
  let base = "";
  for (const w of telling.length ? telling : words) {
    if (base && base.length + w.length + 1 > 14) break;
    base += (base && "_") + w;
  }
  if (!/^[a-z]/.test(base)) return null;
  let name = base;
  for (let i = 2; taken.has(name) || WORDS.has(name); i++) name = `${base}${i}`;
  return name;
}

export const setKind = (source: string, name: string, kind: NodeKind, tracked = false): string =>
  editShape(source, name, tracked, (source, { kindSpan, name: { span } }) => {
    const text = new Text(source);
    text.replace({ ...kindSpan, len: span.col - kindSpan.col }, pad(kind, span.col, kindSpan.col));
    return text.toString();
  });

export const setAsync = (source: string, index: number, async: boolean, tracked = false): string =>
  editConnection(source, index, tracked, (source, c) => {
    const text = new Text(source);
    text.replace(c.arrow, async ? "~>" : "->");
    return text.toString();
  });

/** What an answer means for the flow. null: nothing is said about it */
export const setOutcome = (source: string, index: number, outcome: Outcome | null, tracked = false): string =>
  editConnection(source, index, tracked, (source, c, doc) => {
    const text = new Text(source);
    const { outcome: was, label } = c;
    const end = { ...c.to.span, col: c.to.span.col + c.to.span.len, len: 0 };
    if (was && outcome) text.replace(was.span, outcome);
    else if (was) {
      // Up to what the connection says, or with the room in front when it says nothing
      const [from, to] = label ? [was.span.col, label.span.col] : [end.col, was.span.col + was.span.len];
      text.replace({ ...end, col: from, len: to - from }, "");
    } else if (outcome && label) text.replace({ ...label.span, len: 0 }, `${outcome} `);
    else if (outcome) text.replace(end, pad("", tailColumn(doc.connections, c.from.span.col), end.col) + outcome);
    return text.toString();
  });

/** Lead a connection from or to another shape */
export const reconnect = (source: string, index: number, end: "from" | "to", name: string, tracked = false): string =>
  editConnection(source, index, tracked, (source, c, doc) => {
    if (c[end].text === name) return source;
    const next = { from: c.from.text, to: c.to.text, [end]: name, async: c.async, label: c.label?.text };
    if (doc.connections.some((other) => (!c.mark || isIn(other.mark, c.mark.version)) && sameConnection(other, next))) return source;
    const text = new Text(source);
    text.rename(c[end], name);
    return text.toString();
  });

/** Put a loose shape into a connection. The answer and the comment stay with the way out of the first shape. */
export function splitConnection(source: string, index: number, name: string, label: string | null, tracked = false): string {
  return editConnection(source, index, tracked, (source, c, doc) => {
    const has = (version: FlowVersion): boolean => doc.nodes.some((n) => n.name.text === name && isIn(n.mark, version));
    const version = edited(tracked);
    if (!has(version)) return source;
    const versions = versionsOf(doc);
    if (doc.connections.some((l) => (l.from.text === name || l.to.text === name) && versions(l).includes(version))) return source;
    const text = new Text(source);
    // A shape that is only as is comes into the arrow of that version
    if (!c.mark && versions(c).length === 2 && !has("to-be")) {
      text.mark(c, "as-is", "to-be");
      return splitConnection(text.toString(), index, name, label);
    }
    text.rename(c.to, name);
    text.insertAfter(c.span.line, connectionLine(doc, c, c.mark?.version ?? null, { from: name, to: c.to.text, async: c.async, said: label && quote(label) }));
    return text.toString();
  });
}

/** Remove connections by their place, and shapes with every connection, color and position they have. In a
 *  tracked edit what is in both versions stays as is */
export function remove(source: string, what: { shapes?: Iterable<string>; connections?: Iterable<number> }, tracked = false): string {
  const { doc } = parseFlow(source);
  const shapes = new Set(what.shapes ?? []);
  const connections = new Set(what.connections ?? []);
  const versions = versionsOf(doc);
  const text = new Text(source);
  const nodes = doc.nodes.filter((n) => shapes.has(n.name.text) && isIn(n.mark, edited(tracked)));
  const picked = doc.connections.filter((c, i) => connections.has(i) && versions(c).includes(edited(tracked)));
  for (const s of fromBelow([...nodes, ...picked])) {
    if (tracked && !s.mark && ("kind" in s || versions(s).length === 2)) text.mark(s, "as-is");
    else text.remove(s.span);
  }
  // What a shape takes with it: the connections that are now in neither version, and its position
  const left = parseFlow(text.toString()).doc;
  const names = new Set(left.nodes.map((n) => n.name.text));
  const after = versionsOf(left);
  const alone = [...left.connections.filter((c) => !after(c).length), ...(left.layout?.positions.filter(({ name }) => shapes.has(name.text) && !names.has(name.text)) ?? [])];
  for (const { span } of fromBelow<{ span: Span }>(alone)) text.remove(span);
  return setColor(text.toString(), [...shapes].filter((name) => !names.has(name)), null);
}

/** Take back what a tracked edit did to shapes, or to a connection of the model of both versions: they
 *  are to be as they are. A connection that is gone with a shape brings the shape back */
export function restore(source: string, what: { shapes?: Iterable<string>; connection?: FlowLink }): string {
  const { doc } = parseFlow(source);
  const { connection: c } = what;
  const now = c && doc.connections[c.index];
  const was = c?.change?.was && doc.connections[c.change.was.index];
  const text = new Text(source);
  if (now && !was) text.unmark(doc, now);
  let out = now && was ? rejoin(source, doc, was, now) : text.toString();
  const gone = (name: string): boolean => !doc.nodes.some((n) => n.name.text === name && isIn(n.mark, "to-be"));
  for (const name of [...(what.shapes ?? []), ...(c ? [c.from, c.to].filter(gone) : [])]) {
    const { doc } = parseFlow(out);
    const [was, now] = (["as-is", "to-be"] as const).map((v) => doc.nodes.find((n) => n.name.text === name && n.mark?.version === v));
    if (!was) continue;
    const text = new Text(out);
    text.unmark(doc, was);
    out = now ? rejoin(out, doc, was, now) : text.toString();
  }
  return join(out);
}

/** The end of a plan: one version is the flow from now on, and nothing is marked */
export function keepVersion(source: string, version: FlowVersion): string {
  const { doc } = parseFlow(source);
  const versions = versionsOf(doc);
  const names = new Set(doc.nodes.filter((n) => isIn(n.mark, version)).map((n) => n.name.text));
  const text = new Text(source);
  for (const s of fromBelow([...doc.nodes, ...doc.connections])) {
    if ("kind" in s ? isIn(s.mark, version) : versions(s).includes(version)) text.unmark(doc, s);
    else text.remove(s.span);
  }
  const { layout, services, nodes } = parseFlow(text.toString()).doc;
  const positions = layout?.positions.filter((p) => !names.has(p.name.text) && doc.nodes.some((n) => n.name.text === p.name.text)) ?? [];
  // A service that has lost all of its shapes goes too, or when there is a comment in it, only its size
  const holds = (s: FlowService, all: readonly FlowNode[]): boolean => all.some((n) => n.service?.text === s.name.text);
  const lost = services.filter((s) => holds(s, doc.nodes) && !holds(s, nodes));
  const areas = layout?.areas.filter((a) => lost.some((s) => s.name.text === a.name.text)) ?? [];
  for (const part of fromBelow<{ span: Span } | FlowService>([...positions, ...areas, ...lost.filter((s) => isBare(text, s, nodes))])) "close" in part ? text.removeBlock(part) : text.remove(part.span);
  return setColor(text.toString(), doc.nodes.map((n) => n.name.text).filter((name) => !names.has(name)), null);
}

/** Whether a service has nothing in it, not even a comment */
const isBare = (text: Text, { name, span, close }: FlowService, nodes: readonly FlowNode[]): boolean => !nodes.some((n) => n.service?.text === name.text) && !text.lines.slice(span.line, close.line - 1).some((l) => l.trim());

/** Take a service away. Its shapes stay where they are, or go with it. What is as is keeps them, and so
 *  the service, but not the size of its area */
export function removeService(source: string, name: string, shapes: "stay" | "go", tracked = false): string {
  const own = parseFlow(source).doc.nodes.filter((n) => n.service?.text === name && isIn(n.mark, edited(tracked))).map((n) => n.name.text);
  const text = new Text(place(shapes === "go" ? remove(source, { shapes: own }, tracked) : moveToService(source, own, null, tracked), new Map(), new Map([[name, null]])));
  const { services, nodes } = parseFlow(text.toString()).doc;
  const service = services.find((s) => s.name.text === name);
  if (service && isBare(text, service, nodes)) text.removeBlock(service);
  return text.toString();
}

/** Put shapes somewhere, and give the areas of services a size, or with null none. Without a `layout`
 *  block one is written, so then give every shape */
export function place(source: string, positions: ReadonlyMap<string, FlowPoint>, areas: ReadonlyMap<string, FlowRect | null> = new Map()): string {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const at = (p: FlowPoint): string => `${Math.round(p.x)},${Math.round(p.y)}`;
  const size = (a: FlowRect): string => `${at(a)} ${Math.round(a.w)},${Math.round(a.h)}`;
  const sized = doc.layout?.areas ?? [];
  const sizeable = doc.services.map((s) => s.name).filter((id) => areas.get(id.text) || sized.some((a) => a.name.text === id.text));
  const wide = Math.max(0, ...sizeable.map((id) => spelled(id).length));
  const newAreas = sizeable.filter((id) => !sized.some((a) => a.name.text === id.text)).map((id) => `  service ${spelled(id).padEnd(wide)}  ${size(areas.get(id.text)!)}`);
  // A shape that changes has two lines and one place
  const known = [...new Map(doc.nodes.map((n) => [n.name.text, n])).values()].filter((n) => positions.has(n.name.text));
  const width = Math.max(0, ...[...known.map((n) => n.name), ...(doc.layout?.positions.map((p) => p.name) ?? [])].map((id) => spelled(id).length));
  const entry = (n: FlowNode): string => `  ${spelled(n.name).padEnd(width)}  ${at(positions.get(n.name.text)!)}`;
  if (!doc.layout) {
    if (known.length || newAreas.length) append(text, ["layout {", ...newAreas, ...known.map(entry), "}"]);
    return text.toString();
  }
  const has = new Map(doc.layout.positions.map((p) => [p.name.text, p]));
  const fresh = known.filter((n) => !has.has(n.name.text)).map(entry);
  // The sizes stand in front of the positions
  const [first] = doc.layout.positions;
  const atEnd = [...(first ? [] : newAreas), ...fresh];
  if (atEnd.length) text.insertBefore(doc.layout.close, ...atEnd);
  for (const e of fromBelow<FlowPosition | FlowArea>([...doc.layout.positions, ...sized])) {
    if ("w" in e) {
      const next = areas.get(e.name.text);
      if (next === null) text.remove(e.span);
      else if (next && (next.x !== e.x || next.y !== e.y || next.w !== e.w || next.h !== e.h)) text.replace(e.at, size(next));
      continue;
    }
    const next = positions.get(e.name.text);
    if (next && (next.x !== e.x || next.y !== e.y)) text.replace(e.at, at(next));
    if (e === first && newAreas.length) text.insertBefore(e.span, ...newAreas);
  }
  return text.toString();
}

/** Give the flow back to the automatic layout */
export function clearLayout(source: string): string {
  const { layout } = parseFlow(source).doc;
  if (!layout) return source;
  const text = new Text(source);
  text.removeLook(layout);
  return text.toString();
}

/** Draw the edge of shapes in a color, or with null in that of every other shape. Like a position, it is for
 *  both versions of a shape */
export function setColor(source: string, names: Iterable<string>, color: ShapeColor | null): string {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const picked = new Set(names);
  const entries = doc.colors?.entries ?? [];
  const has = entries.filter((e) => picked.has(e.name.text));
  if (!color) {
    if (has.length) removeColors(text, doc.colors!, has);
    return text.toString();
  }
  const ids = [...new Map(doc.nodes.map((n) => [n.name.text, n.name])).values()];
  // In the columns of the last entry, or with room for every name there is
  const like = lowestColor(doc.colors);
  const start = like?.span.col ?? 3;
  const column = like?.after.col ?? start + Math.max(0, ...ids.map((id) => spelled(id).length)) + 2;
  const fresh = ids.filter((id) => picked.has(id.text) && !has.some((e) => e.name.text === id.text)).map((id) => " ".repeat(start - 1) + pad(spelled(id), column, start) + color);
  if (fresh.length && doc.colors) text.insertBefore(doc.colors.close, ...fresh);
  else if (fresh.length) newColors(text, doc, fresh);
  for (const { span } of fromBelow(has.map((e) => ({ span: e.at })))) text.replace(span, color);
  return text.toString();
}

/** Say what a color means. An empty text takes the meaning away */
export function setMeaning(source: string, color: ShapeColor, meaning: string): string {
  const { doc } = parseFlow(source);
  const { colors } = doc;
  const text = new Text(source);
  const said = colors?.meanings.find((m) => m.color === color);
  if (!meaning.trim()) {
    if (said) removeColors(text, colors!, [said]);
    return text.toString();
  }
  if (said) {
    text.replace(said.label.span, quote(meaning));
    return text.toString();
  }
  const like = lowestColor(colors);
  const start = like?.span.col ?? 3;
  const line = " ".repeat(start - 1) + pad(color, like?.after.col ?? start + color.length + 2, start) + quote(meaning);
  // Under the meanings there are, and above the shapes
  const above = (last(colors?.meanings ?? []) ?? colors)?.span.line ?? 0;
  if (!colors) newColors(text, doc, [line]);
  else if (above < colors.close.line) text.insertAfter(above, line);
  else text.insertBefore(colors.close, line);
  return text.toString();
}

/** The last line inside a block of colors, and what stands in it after the name: a new line goes by its columns */
const lowestColor = (colors: FlowColors | null): { span: Span; after: Span } | undefined =>
  fromBelow([...(colors?.entries ?? []).map((e) => ({ span: e.span, after: e.at })), ...(colors?.meanings ?? []).map((m) => ({ span: m.span, after: m.label.span }))]).find((l) => l.span.line !== colors!.span.line);

/** A block of colors above the layout, or below everything there is */
function newColors(text: Text, { layout }: FlowDocument, lines: readonly string[]): void {
  const block = ["colors {", ...lines, "}"];
  if (layout) text.insertAfter(layout.span.line - 1, ...block, "");
  else append(text, block);
}

/** Take lines out of the colors, and the whole block with the last one, unless there is a comment in it */
function removeColors(text: Text, colors: FlowColors, lines: readonly { span: Span }[]): void {
  if (lines.length === colors.entries.length + colors.meanings.length && !text.lines.slice(colors.span.line - 1, colors.close.line).some((l) => l.includes("%%"))) text.removeLook(colors);
  else for (const { span } of fromBelow(lines)) text.remove(span);
}

/** Move shapes into a service, or out of theirs with null. A name no service has makes one */
export function moveToService(source: string, names: Iterable<string>, service: string | null, tracked = false): string {
  let out = source;
  for (const name of names)
    out = editShape(out, name, tracked, (source, node, doc) => {
      if ((node.service?.text ?? null) === service) return source;
      const text = new Text(source);
      const label = node.label?.span;
      const quotedLabel = label ? text.lines[label.line - 1].slice(label.col - 1, label.col - 1 + label.len) : null;
      text.remove(node.span);
      const left = service !== null && !doc.services.some((s) => s.name.text === service) ? addService(text.toString(), service) : text.toString();
      return writeShapes(left, [{ kind: node.kind, name, quotedLabel }], { service, mark: node.mark?.version ?? null });
    });
  return out;
}

/** An empty service above the connections */
export function addService(source: string, name: string, description: string | null = null): string {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const block = [`service ${written(name)}${description ? ` ${quoted(description)}` : ""} {`, "}"];
  const before = last(doc.services)?.close.line;
  const next = doc.connections[0]?.span.line ?? firstLook(doc);
  if (before) text.insertAfter(before, "", ...block);
  else if (next) text.insertAfter(next - 1, ...block, "");
  else append(text, block);
  return text.toString();
}

/** One flow as it appears on the board, without marks or comments. An area goes with a
 *  selected service, while a selection of shapes keeps just its service membership. Without a version it
 *  is what is to be, and what is gone from it only with a shape that was picked and is gone too */
export function copyFlow(source: string, selection: { shapes: Iterable<string>; service?: string | null; version?: FlowVersion; positions?: ReadonlyMap<string, FlowPoint> }): string {
  const { doc, model } = compileFlow(source);
  if (!model) return "";
  const flow = selection.version ? flowVersion(model, selection.version) : model;
  const picked = new Set(selection.shapes);
  const shapes = flow.shapes.filter((s) => selection.service ? s.service === selection.service : picked.has(s.name));
  const names = new Set(shapes.map((s) => s.name));
  const services = flow.services.filter((s) => s.name === selection.service || shapes.some((n) => n.service === s.name));
  const gone = new Set(shapes.filter((s) => s.change?.kind === "removed").map((s) => s.name));
  const connections = flow.connections.filter((c) => names.has(c.from) && names.has(c.to) && (c.change?.kind !== "removed" || gone.has(c.from) || gone.has(c.to)));
  const text = insertFlow("", doc, { ...flow, shapes, services, connections }, false, false);
  const positions = new Map<string, FlowPoint>();
  for (const s of shapes) {
    const at = selection.positions?.get(s.name) ?? s.at;
    if (at) positions.set(s.name, at);
  }
  const areas = new Map(services.flatMap((s) => s.name === selection.service && s.area ? [[s.name, s.area] as const] : []));
  return place(text.source, positions, areas);
}

/** The new names and the places they came from. The board moves them together in the same edit. Of a plan
 *  only what is to be comes along: here it would be one flow with the parts of two. */
export function pasteFlow(source: string, fragment: string, options: { tracked?: boolean; reuseServices?: boolean; direction?: Direction } = {}) {
  const { doc, model: whole } = compileFlow(fragment);
  const model = whole && flowVersion(whole, "to-be");
  if (!model || (!model.shapes.length && !model.services.some((s) => s.area))) return null;
  // Coordinates must still be writable as integers after the board moves them.
  if (doc.layout?.positions.some(({ x, y }) => ![x, y].every(Number.isSafeInteger)) || doc.layout?.areas.some(({ x, y, w, h }) => ![x, y, w, h].every(Number.isSafeInteger))) return null;
  const added = insertFlow(source, doc, model, !!options.tracked, !!options.reuseServices);
  const positions = new Map([...placeFlow(model, options.direction ?? "right")].map(([name, p]) => [added.names.get(name)!, p]));
  const areas = new Map(model.services.flatMap((s) => s.area ? [[added.services.get(s.name)!, s.area] as const] : []));
  return { source: added.source, names: [...added.names.values()], services: [...added.services.values()], positions, areas };
}

function freeNames(names: string[], taken: Set<string>): Map<string, string> {
  const out = new Map<string, string>();
  // Leave a name that is free for the shape that already has it.
  const reserved = new Set(names);
  for (const name of names) {
    let next = name;
    const base = name.replace(/\d+$/, "") || name;
    for (let i = 2; taken.has(next) || (next !== name && reserved.has(next)); i++) next = base + i;
    taken.add(next);
    out.set(name, next);
  }
  return out;
}

/** `original`: the document the flow is from, for texts as they were written */
function insertFlow(source: string, original: FlowDocument, flow: FlowModel, tracked: boolean, reuseServices: boolean) {
  const { doc } = parseFlow(source);
  const names = freeNames(flow.shapes.map((s) => s.name), new Set([...doc.nodes, ...(doc.layout?.positions ?? []), ...(doc.colors?.entries ?? [])].map((n) => n.name.text)));
  const taken = new Set([...doc.services, ...(doc.layout?.areas ?? [])].map((s) => s.name.text));
  if (reuseServices) for (const s of doc.services) taken.delete(s.name.text);
  const services = freeNames(flow.services.map((s) => s.name), taken);
  const mark = tracked ? "to-be" : null;
  let out = source;
  for (const service of [null, ...flow.services]) {
    const name = service && services.get(service.name)!;
    if (service && !doc.services.some((s) => s.name.text === name)) out = addService(out, name!, original.services.find((s) => s.name.text === service.name)?.description);
    const shapes = flow.shapes.filter((s) => s.service === (service && service.name)).map((s) => ({ kind: s.kind, name: names.get(s.name)!, quotedLabel: s.label === names.get(s.name) ? null : quoted(s.label) }));
    if (shapes.length) out = writeShapes(out, shapes, { service: name, mark });
  }
  if (flow.connections.length) {
    const { doc } = parseFlow(out);
    const text = new Text(out);
    const like = last(doc.connections);
    writeConnections(doc, text, like, flow.connections.map(({ index, from, to, async, outcome }) => {
      const label = original.connections[index].label;
      return connectionLine(doc, like, mark, { from: names.get(from)!, to: names.get(to)!, async, said: [outcome, label && quoted(label.text)].filter(Boolean).join(" ") });
    }));
    out = text.toString();
  }
  const colors = new Set(flow.shapes.flatMap((s) => s.color ?? []));
  for (const color of colors) out = setColor(out, flow.shapes.filter((s) => s.color === color).map((s) => names.get(s.name)!), color);
  // A color keeps the meaning it has where it comes to
  for (const { color, text } of flow.legend)
    if (colors.has(color) && !doc.colors?.meanings.some((m) => m.color === color && m.label.text)) out = setMeaning(out, color, text);
  return { source: out, names, services };
}

/** A service name nothing has yet */
export function freeServiceName(doc: FlowDocument): string {
  const taken = new Set(doc.services.map((s) => s.name.text));
  for (let i = 1; ; i++) if (!taken.has(`service${i}`)) return `service${i}`;
}

export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

/** The smallest set of changes, line by line, that turns one text into another: an editor keeps its
 *  cursor and its history through them, and can show which lines changed */
export function changesBetween(before: string, after: string): TextChange[] {
  if (before === after) return [];
  const [a, b] = [before.split("\n"), after.split("\n")];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const [n, m] = [a.length - head - tail, b.length - head - tail];
  // The longest common run of lines between the first and the last difference
  const common = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) common[i][j] = a[head + i] === b[head + j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  const starts = [0];
  for (const line of a) starts.push(starts[starts.length - 1] + line.length + 1);
  const out: TextChange[] = [];
  const flush = (i0: number, i1: number, j0: number, j1: number) => {
    if (i0 === i1 && j0 === j1) return;
    const lines = b.slice(head + j0, head + j1);
    const [p, q] = [head + i0, head + i1];
    if (i1 > i0 && j1 > j0) return void out.push(trim(before, starts[p], starts[q] - 1, lines.join("\n")));
    // Whole lines come and go with one of their line breaks: the one after them, or before at the end
    if (q < a.length) out.push({ from: starts[p], to: starts[q], insert: lines.map((l) => `${l}\n`).join("") });
    else out.push({ from: Math.max(0, starts[p] - 1), to: before.length, insert: lines.map((l) => `\n${l}`).join("") });
  };
  let [i, j, i0, j0] = [0, 0, 0, 0];
  while (i < n || j < m) {
    if (i < n && j < m && a[head + i] === b[head + j]) {
      flush(i0, i, j0, j);
      [i0, j0] = [++i, ++j];
    } else if (j >= m || (i < n && common[i + 1][j] >= common[i][j + 1])) i++;
    else j++;
  }
  flush(i0, n, j0, m);
  return out;
}

/** Leave out what a changed stretch still has in common with its text at both ends */
function trim(before: string, from: number, to: number, insert: string): TextChange {
  let head = 0;
  while (from + head < to && head < insert.length && before[from + head] === insert[head]) head++;
  let tail = 0;
  while (to - tail > from + head && insert.length - tail > head && before[to - 1 - tail] === insert[insert.length - 1 - tail]) tail++;
  return { from: from + head, to: to - tail, insert: insert.slice(head, insert.length - tail) };
}
