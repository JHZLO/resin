// What a canvas does to a document, as changes to its text: every function takes the source and gives
// the source after the change. The document stays the one place the flow is kept, and a change
// reads as if a person had typed it: new lines go where that kind of line already is, in the columns
// the lines around them use, and nothing else moves.
//
// Call only on a source without errors. Names that are not in the document change nothing.

import type { Ident, Span } from "../ast.ts";
import type { FlowDocument, FlowNode, NodeKind } from "./ast.ts";
import type { FlowPoint } from "./model.ts";
import { parseFlow } from "./parser.ts";

/** Keywords that may start a line; a shape of that name is fine, but reads badly */
const WORDS = new Set(["service", "layout", "start", "step", "choice", "store", "end"]);

const quote = (text: string): string => `"${text.replace(/\s+/g, " ").trim().replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const written = (name: string): string => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `\`${name.replace(/`/g, "")}\``);
const spelled = (id: Ident): string => (id.quoted ? `\`${id.text}\`` : id.text);

/** The document as lines, changed from the bottom up so positions above a change stay valid */
class Text {
  readonly lines: string[];
  constructor(source: string) {
    this.lines = source.split("\n");
  }
  replace(span: Span, text: string): void {
    const line = this.lines[span.line - 1];
    const before = line.slice(0, span.col - 1);
    // A name in backticks may stand right after a word; one without them may not
    const gap = /\w$/.test(before) && /^\w/.test(text) ? " " : "";
    this.lines[span.line - 1] = before + gap + text + line.slice(span.col - 1 + span.len);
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
    return this.lines.join("\n");
  }
}

const last = <T>(items: readonly T[]): T | undefined => items[items.length - 1];
const pad = (text: string, col: number, at: number): string => text + " ".repeat(Math.max(1, col - at - text.length));

/** One shape as a line, in the columns of the shape it is written after */
function shapeLine(kind: NodeKind, name: string, label: string | null, like: FlowNode | undefined, indent: string): string {
  const start = like ? like.span.col : indent.length + 1;
  const head = pad(kind, like?.name.span.col ?? start + 7, start);
  if (!label) return " ".repeat(start - 1) + head + name;
  const at = start + head.length;
  return " ".repeat(start - 1) + head + pad(name, like?.label?.span.col ?? at + name.length + 2, at) + quote(label);
}

/** Add a shape. Its name is the kind and the first free number, unless one is given */
export function addShape(source: string, kind: NodeKind, options: { name?: string; label?: string | null; service?: string | null } = {}): { source: string; name: string } {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const taken = new Set(doc.nodes.map((n) => n.name.text));
  let name = options.name ?? "";
  for (let i = 1; !name || taken.has(name); i++) name = `${kind}${i}`;
  const service = doc.services.find((s) => s.name.text === options.service);
  const own = doc.nodes.filter((n) => (n.service?.text ?? null) === (service?.name.text ?? null));
  const like = last(own);
  const line = shapeLine(kind, written(name), options.label ?? null, like?.span.line === service?.span.line ? undefined : like, service ? "  " : "");
  if (service && (!like || like.span.line === service.close.line)) text.insertBefore(service.close, line);
  else if (like) text.insertAfter(like.span.line, line);
  else {
    // The first shape outside a service: above the connections, or below everything there is
    const next = doc.connections[0]?.span.line ?? doc.layout?.span.line;
    if (next) text.insertAfter(next - 1, line, "");
    else append(text, [line]);
  }
  return { source: text.toString(), name };
}

/** Add lines at the end, after one empty line, and end the text with a newline */
function append(text: Text, lines: string[]): void {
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

export function connect(source: string, { from, to, async = false, label = null }: NewConnection): string {
  const { doc } = parseFlow(source);
  if (doc.connections.some((c) => c.from.text === from && c.to.text === to && c.async === async && (c.label?.text || null) === (label || null))) return source;
  const text = new Text(source);
  // After the connections that already leave the shape, so its ways out stay together
  const like = last(doc.connections.filter((c) => c.from.text === from)) ?? last(doc.connections);
  const start = like?.span.col ?? 1;
  const head = pad(written(from), like?.arrow.col ?? 0, start);
  const target = written(to);
  const at = start + head.length + 3;
  const line = `${" ".repeat(start - 1)}${head}${async ? "~>" : "->"} ${label ? pad(target, labelColumn(doc.connections), at) + quote(label) : target}`;
  if (like) text.insertAfter(like.span.line, line);
  else if (doc.layout) text.insertAfter(doc.layout.span.line - 1, line, "");
  else append(text, [line]);
  return text.toString();
}

/** The column the labels of these lines start in, or 0 */
const labelColumn = (lines: readonly { label: { span: Span } | null }[]): number => last(lines.filter((l) => l.label))?.label!.span.col ?? 0;

/** What a shape says. An empty text leaves the shape with its name */
export function setLabel(source: string, name: string, label: string): string {
  const { nodes } = parseFlow(source).doc;
  const node = nodes.find((n) => n.name.text === name);
  if (!node) return source;
  const column = labelColumn(nodes.filter((n) => n.service?.text === node.service?.text));
  return relabel(source, node.label?.span ?? null, node.name.span, label, column);
}

/** What a connection says, by its place among the document's connections */
export function setConnectionLabel(source: string, index: number, label: string): string {
  const { connections } = parseFlow(source).doc;
  const c = connections[index];
  return c ? relabel(source, c.label?.span ?? null, c.to.span, label, labelColumn(connections)) : source;
}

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
  const uses = [...doc.nodes.map((n) => n.name), ...doc.connections.flatMap((c) => [c.from, c.to]), ...(doc.layout?.positions.map((p) => p.name) ?? [])];
  for (const id of uses.filter((id) => id.text === name).sort((a, b) => b.span.line - a.span.line || b.span.col - a.span.col)) text.rename(id, next);
  return text.toString();
}

/** Give a service another name. Its shapes are written inside it, so only its own line changes */
export function renameService(source: string, name: string, to: string): string {
  const { doc } = parseFlow(source);
  const service = doc.services.find((s) => s.name.text === name);
  // What a person typed: a name has no backticks in it, and is on one line
  const next = to.replace(/`/g, "").replace(/\s+/g, " ").trim();
  if (!service || !next || doc.services.some((s) => s.name.text === next)) return source;
  const text = new Text(source);
  text.replace(service.name.span, written(next));
  return text.toString();
}

/** Words a short name does without */
const SMALL = new Set(["a", "an", "and", "are", "as", "at", "for", "from", "in", "is", "it", "of", "on", "or", "the", "to", "with"]);

/** A name for a shape from what it says: `Charge the card` is `charge_card`. Null when there is
 *  nothing to make one from without backticks */
export function nameFrom(label: string, taken: ReadonlySet<string>): string | null {
  if (/[^\x20-\x7E]/.test(label)) return null;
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

export function setKind(source: string, name: string, kind: NodeKind): string {
  const node = parseFlow(source).doc.nodes.find((n) => n.name.text === name);
  if (!node || node.kind === kind) return source;
  const text = new Text(source);
  text.replace({ ...node.kindSpan, len: node.name.span.col - node.kindSpan.col }, pad(kind, node.name.span.col, node.kindSpan.col));
  return text.toString();
}

export function setAsync(source: string, index: number, async: boolean): string {
  const c = parseFlow(source).doc.connections[index];
  if (!c) return source;
  const text = new Text(source);
  text.replace(c.arrow, async ? "~>" : "->");
  return text.toString();
}

/** Lead a connection from or to another shape */
export function reconnect(source: string, index: number, end: "from" | "to", name: string): string {
  const c = parseFlow(source).doc.connections[index];
  if (!c) return source;
  const text = new Text(source);
  text.rename(c[end], name);
  return text.toString();
}

/** Remove connections by their place, and shapes with every connection and position they have */
export function remove(source: string, what: { shapes?: Iterable<string>; connections?: Iterable<number> }): string {
  const { doc } = parseFlow(source);
  const shapes = new Set(what.shapes ?? []);
  const connections = new Set(what.connections ?? []);
  const spans = [
    ...doc.nodes.filter((n) => shapes.has(n.name.text)).map((n) => n.span),
    ...doc.connections.filter((c, i) => connections.has(i) || shapes.has(c.from.text) || shapes.has(c.to.text)).map((c) => c.span),
    ...(doc.layout?.positions.filter((p) => shapes.has(p.name.text)).map((p) => p.span) ?? []),
  ];
  const text = new Text(source);
  for (const span of spans.sort((a, b) => b.line - a.line || b.col - a.col)) text.remove(span);
  return text.toString();
}

/** Put shapes somewhere. Without a `layout` block one is written, so then give every shape */
export function place(source: string, positions: ReadonlyMap<string, FlowPoint>): string {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const at = (p: FlowPoint): string => `${Math.round(p.x)},${Math.round(p.y)}`;
  const known = doc.nodes.filter((n) => positions.has(n.name.text));
  const width = Math.max(0, ...[...known.map((n) => n.name), ...(doc.layout?.positions.map((p) => p.name) ?? [])].map((id) => spelled(id).length));
  const entry = (n: FlowNode): string => `  ${spelled(n.name).padEnd(width)}  ${at(positions.get(n.name.text)!)}`;
  if (!doc.layout) {
    if (known.length) append(text, ["layout {", ...known.map(entry), "}"]);
    return text.toString();
  }
  const has = new Map(doc.layout.positions.map((p) => [p.name.text, p]));
  const fresh = known.filter((n) => !has.has(n.name.text)).map(entry);
  if (fresh.length) text.insertBefore(doc.layout.close, ...fresh);
  for (const p of [...doc.layout.positions].reverse()) {
    const next = positions.get(p.name.text);
    if (next && (next.x !== p.x || next.y !== p.y)) text.replace(p.at, at(next));
  }
  return text.toString();
}

/** Give the flow back to the automatic layout */
export function clearLayout(source: string): string {
  const { layout } = parseFlow(source).doc;
  if (!layout) return source;
  const text = new Text(source);
  text.lines.splice(layout.span.line - 1, layout.close.line - layout.span.line + 1);
  while (layout.span.line === 1 && text.lines.length > 1 && !text.lines[0].trim()) text.lines.shift();
  // With the empty lines that set it apart
  while (layout.span.line > 1 && layout.span.line - 2 < text.lines.length && !text.lines[layout.span.line - 2].trim() && !(text.lines[layout.span.line - 1] ?? "").trim()) {
    text.lines.splice(layout.span.line - 2, 1);
    layout.span.line--;
  }
  return `${text.toString().trimEnd()}\n`;
}

/** Move shapes into a service, or out of theirs with null. A name no service has makes one */
export function moveToService(source: string, names: Iterable<string>, service: string | null): string {
  let out = source;
  for (const name of names) {
    const { doc } = parseFlow(out);
    const node = doc.nodes.find((n) => n.name.text === name);
    if (!node || (node.service?.text ?? null) === service) continue;
    const text = new Text(out);
    text.remove(node.span);
    out = text.toString();
    if (service !== null && !doc.services.some((s) => s.name.text === service)) out = addService(out, service);
    out = addShape(out, node.kind, { name, label: node.label?.text ?? null, service }).source;
  }
  return out;
}

/** An empty service above the connections */
function addService(source: string, name: string): string {
  const { doc } = parseFlow(source);
  const text = new Text(source);
  const block = [`service ${written(name)} {`, "}"];
  const before = last(doc.services)?.close.line;
  const next = doc.connections[0]?.span.line ?? doc.layout?.span.line;
  if (before) text.insertAfter(before, "", ...block);
  else if (next) text.insertAfter(next - 1, ...block, "");
  else append(text, block);
  return text.toString();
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
