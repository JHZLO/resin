import { describe, expect, it } from "vitest";
import { lex } from "./lexer.ts";

const kinds = (src: string) => lex(src).tokens.map((t) => t.kind);

describe("lex", () => {
  it("tells punctuation and arrows apart", () => {
    expect(kinds("{ } ( ) , . ? -> ~>")).toEqual([
      "lbrace", "rbrace", "lparen", "rparen", "comma", "dot", "question", "arrow", "tildeArrow", "eof",
    ]);
  });

  it("emits keywords as idents; the parser decides what is a keyword", () => {
    const { tokens } = lex("table index pk");
    expect(tokens.slice(0, 3).map((t) => [t.kind, t.value])).toEqual([
      ["ident", "table"],
      ["ident", "index"],
      ["ident", "pk"],
    ]);
  });

  it("emits the ? after a type as its own token", () => {
    expect(kinds("varchar?")).toEqual(["ident", "question", "eof"]);
  });

  it("drops %% comments up to the end of the line and keeps the newline", () => {
    expect(kinds("a %% note -> {\nb")).toEqual(["ident", "newline", "ident", "eof"]);
  });

  it('unescapes only \\" and \\\\ in strings', () => {
    const { tokens, diagnostics } = lex('"a \\"b\\" \\\\ \\n"');
    expect(diagnostics).toEqual([]);
    expect(tokens[0].value).toBe('a "b" \\ \\n');
  });

  it("reads \\n as a line break in the strings of a flowchart only", () => {
    const { tokens, diagnostics } = lex('"a\\nb \\\\n"', true);
    expect(diagnostics).toEqual([]);
    expect(tokens[0]).toMatchObject({ value: "a\nb \\n", span: { line: 1, col: 1, len: 10 } });
  });

  it("reports an unterminated string and carries on with the next line", () => {
    const { tokens, diagnostics } = lex('"abc\nnext');
    expect(diagnostics.map((d) => d.message)).toEqual(["unterminated string"]);
    expect(tokens.map((t) => t.kind)).toEqual(["string", "newline", "ident", "eof"]);
  });

  it("counts lines and columns from 1", () => {
    const { tokens } = lex("table a {\n  id int\n}");
    const t = tokens.find((x) => x.value === "int")!;
    expect(t.span).toEqual({ line: 2, col: 6, len: 3 });
  });

  it("emits numbers for type arguments and enum values", () => {
    const { tokens } = lex("decimal(12,2)");
    expect(tokens.map((t) => [t.kind, t.value])).toEqual([
      ["ident", "decimal"], ["lparen", "("], ["number", "12"], ["comma", ","], ["number", "2"], ["rparen", ")"], ["eof", ""],
    ]);
  });

  it("strips backticks and marks the ident as quoted", () => {
    const { tokens, diagnostics } = lex("`order-items` `주문 번호`");
    expect(diagnostics).toEqual([]);
    expect(tokens.slice(0, 2).map((t) => [t.kind, t.value, t.quoted])).toEqual([
      ["ident", "order-items", true],
      ["ident", "주문 번호", true],
    ]);
    expect(tokens[0].span).toEqual({ line: 1, col: 1, len: 13 });
  });

  it("reports unterminated and empty backtick names", () => {
    expect(lex("`abc\nx").diagnostics.map((d) => d.message)).toEqual(["unterminated backtick name"]);
    expect(lex("``").diagnostics.map((d) => d.message)).toEqual(["empty backtick name"]);
  });

  it("reports a non-ASCII name once, as a whole, and suggests backticks", () => {
    const { tokens, diagnostics } = lex("table 주문 {");
    expect(diagnostics.map((d) => [d.message, d.hint, d.span])).toEqual([
      ["names with non-ASCII letters must be wrapped in backticks", "write it as `주문`", { line: 1, col: 7, len: 2 }],
    ]);
    expect(tokens.map((t) => t.kind)).toEqual(["ident", "ident", "lbrace", "eof"]);
  });

  it("reads a sign as part of a number only when asked to, and only right before a digit", () => {
    const signed = lex("a -12,-0 3 -> b", true);
    expect(signed.diagnostics).toEqual([]);
    expect(signed.tokens.map((t) => [t.kind, t.value])).toEqual([
      ["ident", "a"], ["number", "-12"], ["comma", ","], ["number", "-0"], ["number", "3"], ["arrow", "->"], ["ident", "b"], ["eof", ""],
    ]);
    expect(signed.tokens[1].span).toEqual({ line: 1, col: 3, len: 3 });
    expect(lex("- 1\n+step -> b", true).tokens.map((t) => t.kind)).toEqual(["minus", "number", "newline", "plus", "ident", "arrow", "ident", "eof"]);
    expect(lex("+", false).diagnostics).toMatchObject([{ message: "unexpected character `+`" }]);
    // A schema has no signed numbers
    expect(lex("-12").diagnostics.map((d) => d.message)).toEqual(["unexpected character `-`"]);
    expect(lex("-12").tokens[0]).toMatchObject({ kind: "number", value: "12" });
  });

  it("reports and skips unexpected characters", () => {
    const { tokens, diagnostics } = lex("a @ b");
    expect(diagnostics[0]).toMatchObject({ message: "unexpected character `@`", span: { line: 1, col: 3, len: 1 } });
    expect(tokens.map((t) => t.value)).toEqual(["a", "b", ""]);
  });
});
