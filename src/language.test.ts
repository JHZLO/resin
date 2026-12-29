import { afterEach, describe, expect, it } from "vitest";
import { recognizer, setLanguage, translator } from "./language.ts";

describe("translator", () => {
  afterEach(() => setLanguage("en"));
  const t = translator({ "{n} tables in {place}": ["{place}: 테이블 {n}개", "{place}: テーブル {n} 件"] });

  it("says the words in the language that is set, and in English before one is", () => {
    const values = { n: 3, place: "$& {n}" };
    expect(t("{n} tables in {place}", values)).toBe("3 tables in $& {n}");
    setLanguage("ko");
    expect(t("{n} tables in {place}", values)).toBe("$& {n}: 테이블 3개");
    setLanguage("ja");
    expect(t("{n} tables in {place}", values)).toBe("$& {n}: テーブル 3 件");
  });
});

describe("recognizer", () => {
  afterEach(() => setLanguage("en"));
  const say = recognizer({
    "no table `{0}`": ["테이블 없음: `{0}`", "テーブルなし: `{0}`"],
    "no table `{0}` in {place}": ["{place}: 테이블 없음 `{0}`", "{place}: テーブルなし `{0}`"],
    "the file": ["파일", "ファイル"],
    "{place}, {what}": ["{place}: {what}", "{place}: {what}"],
  });

  it("says a text that was made in English in the language that is set", () => {
    expect(say("no table `a`")).toBe("no table `a`");
    setLanguage("ko");
    expect(say("no table `$&, {0}`")).toBe("테이블 없음: `$&, {0}`");
    expect(say("no table `a` in the file")).toBe("파일: 테이블 없음 `a`");
    expect(say("no table `a` in `b in the file`")).toBe("`b in the file`: 테이블 없음 `a`");
    setLanguage("ja");
    expect(say("`a, b`, no table `c, d` in the file")).toBe("`a, b`: ファイル: テーブルなし `c, d`");
  });

  it("leaves a text without an entry as it is, and one with a phrase that has none", () => {
    setLanguage("ko");
    for (const text of ["", "no table", "no table a", "the file is empty", "no table `a` in my cellar", "`a, no table `b"]) expect(say(text), text).toBe(text);
  });

  it("is quick with a text that comes apart in many ways", () => {
    setLanguage("ko");
    const change = recognizer({ "{was} to {now}": ["{was}에서 {now}", "{was}から{now}"], "{what} and {how}": ["{what}, {how}", "{what}、{how}"] });
    const text = `${"a to b and ".repeat(40)}c`;
    expect(change(text)).toBe(text);
  });
});
