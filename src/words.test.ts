import ELK from "elkjs";
import { afterEach, describe, expect, it } from "vitest";
import { compileFlow, diffFlowMarkdown, foldFlow, toFlowSvg } from "./flow/index.ts";
import { compile, diff, diffMarkdown, setLanguage, toSvg } from "./index.ts";

const elk = new ELK();
const erd = (source: string) => compile(source).model!;
const flow = (source: string) => compileFlow(source).model!;

const BEFORE = "table a_table_with_quite_a_long_name {\n  id bigint pk\n}\nservice shop {\n  table orders {\n    id bigint pk\n    code varchar(20) uk as uk_code index as ix_code\n  }\n}\n";
const AFTER = "service shop {\n  table orders {\n    id bigint pk\n    code varchar(32) uk as uk_code index as ix_code\n    note text\n    state text\n  }\n  table lines {\n    order_id bigint pk -> orders\n  }\n}\n";
const PLAN = 'service shop {\n  step a "Pack"\n  - step b "Send"\n  step c "Wait"\n}\nservice store {\n  + step b "Send"\n}\n- step d "Old"\n+ step d "New"\na -> b "yes"\nb -> c\nc -> d\n';

/** The texts of a drawing, line by line, and what a screen reader says of it */
const texts = ({ svg }: { svg: string }) => [...svg.matchAll(/>([^<]+)|aria-label="([^"]*)"/g)].flatMap((m) => (m[1] ?? m[2]).split("\n"));

describe("what resin says in a drawing", () => {
  afterEach(() => setLanguage("en"));

  it.each([
    ["en", ["NEW", "REMOVED", "CHANGED", "unique uk_code", "index ix_code", "changed: type varchar(20) → varchar(32)", "+2 columns", "1 column", "4 columns", "1 reference inside"]],
    ["ko", ["추가", "삭제", "변경", "유니크 키 uk_code", "인덱스 ix_code", "변경: 타입 varchar(20) → varchar(32)", "외 컬럼 2개", "컬럼 1개", "컬럼 4개", "내부 참조 1개"]],
    ["ja", ["追加", "削除", "変更", "ユニークキー uk_code", "インデックス ix_code", "変更: 型 varchar(20) → varchar(32)", "ほか2カラム", "カラム1件", "カラム4件", "内部の参照1件"]],
  ] as const)("is in %s in an ERD", async (language, words) => {
    setLanguage(language);
    const drawings = await Promise.all([toSvg(diff(erd(BEFORE), erd(AFTER)).model, elk), toSvg(erd(AFTER), elk, { columns: "keys" }), toSvg(erd(AFTER), elk, { fold: ["shop"] })]);
    expect(drawings.flatMap(texts)).toEqual(expect.arrayContaining([...words]));
  });

  it.each([
    ["en", ["As is", "To be", "In shop", "In store", "Flowchart: 4 shapes"], ["3 → 2 shapes", "Flowchart: 2 shapes, 1 folded service"], "paid by card and 2 more"],
    ["ko", ["현재", "변경 후", "shop 서비스", "store 서비스", "플로우차트: 도형 4개"], ["도형 3 → 2개", "플로우차트: 도형 2개, 접힌 서비스 1개"], "paid by card 외 2개"],
    ["ja", ["現状", "変更後", "shopサービス", "storeサービス", "フローチャート: 図形4個"], ["図形3 → 2個", "フローチャート: 図形2個, 折りたたんだサービス1件"], "paid by card ほか2件"],
  ] as const)("is in %s in a flowchart", async (language, both, folded, label) => {
    setLanguage(language);
    const plan = flow(PLAN);
    expect(texts(await toFlowSvg(plan, elk, { view: "both" }))).toEqual(expect.arrayContaining([...both]));
    expect(texts(await toFlowSvg(foldFlow(plan, ["shop"]), elk))).toEqual(expect.arrayContaining([...folded]));
    const labels = flow('service s {\n  step a\n  step b\n  step c\n}\nend z\na -> z "paid by card"\nb -> z "paid by bank transfer"\nc -> z "paid with a voucher"\n');
    expect(foldFlow(labels, ["s"]).connections.map((c) => c.label)).toEqual([label]);
  });

  it("is measured in the language it is drawn in, with a font that has it", async () => {
    const removed = diff(erd(BEFORE), erd("")).model;
    const en = await toSvg(removed, elk);
    setLanguage("ko");
    const ko = await toSvg(removed, elk);
    setLanguage("ja");
    const ja = await toSvg(removed, elk);
    expect(ko.width).toBeLessThan(en.width);
    expect(ko.svg).not.toContain("Hiragino");
    expect(ja.svg).toContain("Hiragino");
  });

  it("is in the language that is set in the Markdown of a change", () => {
    const markdown = () => [diffFlowMarkdown(flow(PLAN)), diffMarkdown(diff(erd(BEFORE), erd(AFTER)).changes), diffFlowMarkdown(flow("step a")), diffMarkdown([])];
    expect(markdown()[1]).toContain("- ~ table `shop.orders` changed\n  - ~ column `code` changed: type varchar(20) → varchar(32)\n");
    setLanguage("ko");
    expect(markdown()).toEqual([
      "- ~ 단계 `b` 변경: 서비스 이동: shop → store\n- ~ 단계 `d` 변경: 텍스트 Old → New\n",
      "- \\- 테이블 `a_table_with_quite_a_long_name` 삭제\n- ~ 테이블 `shop.orders` 변경\n  - ~ 컬럼 `code` 변경: 타입 varchar(20) → varchar(32)\n  - \\+ 컬럼 `note` 추가\n  - \\+ 컬럼 `state` 추가\n- \\+ 테이블 `shop.lines` 추가\n",
      "흐름에 바뀐 곳이 없습니다.\n",
      "스키마에 바뀐 곳이 없습니다.\n",
    ]);
    setLanguage("ja");
    expect(markdown()[0]).toBe("- ~ 手順 `b` 変更: サービスを移動: shop → store\n- ~ 手順 `d` 変更: テキスト Old → New\n");
  });

  it("leaves what the document says as it is, also when it reads like a change", () => {
    setLanguage("ko");
    expect(diffFlowMarkdown(flow('step a\n+ step b "now unique"\n+ a -> b "index added"'))).toBe("- \\+ 단계 `b` 추가: now unique\n- \\+ 연결 `a -> b` 추가: index added\n");
  });
});
