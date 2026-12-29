// What resin itself says in a drawing, and of what changed between two versions of a document. The
// language can be set after this has loaded, so `t` is called when something is said, never while a
// module loads.

import { type Words, recognizer, translator } from "./language.ts";

export const DRAWING = {
  // The card of a table and of a folded service
  "{n} column": ["컬럼 {n}개", "カラム{n}件"],
  "{n} columns": ["컬럼 {n}개", "カラム{n}件"],
  "+{n} column": ["외 컬럼 {n}개", "ほか{n}カラム"],
  "+{n} columns": ["외 컬럼 {n}개", "ほか{n}カラム"],
  "{n} reference inside": ["내부 참조 {n}개", "内部の参照{n}件"],
  "{n} references inside": ["내부 참조 {n}개", "内部の参照{n}件"],
  NEW: ["추가", "追加"],
  REMOVED: ["삭제", "削除"],
  CHANGED: ["변경", "変更"],

  // The tooltip of a column
  index: ["인덱스", "インデックス"],
  "index {0}": ["인덱스 {0}", "インデックス {0}"],
  "unique {0}": ["유니크 키 {0}", "ユニークキー {0}"],

  // A flowchart
  "Flowchart: {parts}": ["플로우차트: {parts}", "フローチャート: {parts}"],
  "{n} shape": ["도형 {n}개", "図形{n}個"],
  "{n} shapes": ["도형 {n}개", "図形{n}個"],
  "{was} → {n} shape": ["도형 {was} → {n}개", "図形{was} → {n}個"],
  "{was} → {n} shapes": ["도형 {was} → {n}개", "図形{was} → {n}個"],
  "{n} folded service": ["접힌 서비스 {n}개", "折りたたんだサービス{n}件"],
  "{n} folded services": ["접힌 서비스 {n}개", "折りたたんだサービス{n}件"],
  "As is": ["현재", "現状"],
  "To be": ["변경 후", "変更後"],
  "In {service}": ["{service} 서비스", "{service}サービス"],
  "No service": ["서비스 없음", "サービスなし"],
  "{labels} and {n} more": ["{labels} 외 {n}개", "{labels} ほか{n}件"],
} as const satisfies Words;

/** Also what `details` of a change says. In a model it is in English: `sayChange` is for where it is shown */
export const CHANGES = {
  table: ["테이블", "テーブル"],
  column: ["컬럼", "カラム"],
  connection: ["연결", "接続"],
  connections: ["연결", "接続"],
  shape: ["도형", "図形"],
  shapes: ["도형", "図形"],
  start: ["시작", "開始"],
  step: ["단계", "手順"],
  choice: ["갈림길", "分岐"],
  store: ["저장소", "保存先"],
  end: ["끝", "終了"],
  added: ["추가", "追加"],
  removed: ["삭제", "削除"],
  changed: ["변경", "変更"],
  "No changes to the schema.": ["스키마에 바뀐 곳이 없습니다.", "スキーマに変更はありません。"],
  "No changes to the flow.": ["흐름에 바뀐 곳이 없습니다.", "フローに変更はありません。"],

  "description changed": ["설명 변경", "説明を変更"],
  "now in service {0}": ["서비스에 넣음: {0}", "サービス{0}に追加"],
  "no longer in service {0}": ["서비스에서 뺌: {0}", "サービス{0}から除外"],
  "moved from service {0} to {1}": ["서비스 이동: {0} → {1}", "サービスを移動: {0} → {1}"],
  "moved from service {0}": ["옮겨 온 곳: {0} 서비스", "サービス{0}から移動"],
  "moved to service {0}": ["옮겨 간 곳: {0} 서비스", "サービス{0}へ移動"],

  "now external": ["외부 테이블로 변경", "外部テーブルに変更"],
  "no longer external": ["일반 테이블로 변경", "通常のテーブルに変更"],
  "audit added": ["감사 설정 추가", "監査を追加"],
  "audit removed": ["감사 설정 삭제", "監査を削除"],
  "audited columns changed": ["감사 대상 컬럼 변경", "監査するカラムを変更"],
  "composite references changed": ["복합 참조 변경", "複合参照を変更"],
  "index added": ["인덱스 추가", "インデックスを追加"],
  "index removed": ["인덱스 삭제", "インデックスを削除"],
  "index {0} added": ["인덱스 {0} 추가", "インデックス {0} を追加"],
  "index {0} removed": ["인덱스 {0} 삭제", "インデックス {0} を削除"],
  "unique {0} added": ["유니크 키 {0} 추가", "ユニークキー {0} を追加"],
  "unique {0} removed": ["유니크 키 {0} 삭제", "ユニークキー {0} を削除"],

  "type {0} → {1}": ["타입 {0} → {1}", "型 {0} → {1}"],
  "now nullable": ["NULL 허용으로 변경", "NULL許容に変更"],
  "now NOT NULL": ["NOT NULL로 변경", "NOT NULLに変更"],
  "now in the primary key": ["기본 키에 넣음", "主キーに追加"],
  "no longer in the primary key": ["기본 키에서 뺌", "主キーから除外"],
  "now unique": ["유니크로 변경", "ユニークに変更"],
  "no longer unique": ["유니크 해제", "ユニークを解除"],
  "unique name {0} → {1}": ["유니크 키 이름 {0} → {1}", "ユニークキー名 {0} → {1}"],
  "unique name unnamed → {0}": ["유니크 키 이름 없음 → {0}", "ユニークキー名 なし → {0}"],
  "unique name {0} → unnamed": ["유니크 키 이름 {0} → 없음", "ユニークキー名 {0} → なし"],
  "now encrypted": ["암호화로 변경", "暗号化に変更"],
  "no longer encrypted": ["암호화 해제", "暗号化を解除"],
  "values {0} added": ["값 {0} 추가", "値 {0} を追加"],
  "values removed": ["값 목록 삭제", "値の一覧を削除"],
  "values {0} → {1}": ["값 {0} → {1}", "値 {0} → {1}"],
  "index name {0} → {1}": ["인덱스 이름 {0} → {1}", "インデックス名 {0} → {1}"],
  "index name unnamed → {0}": ["인덱스 이름 없음 → {0}", "インデックス名 なし → {0}"],
  "index name {0} → unnamed": ["인덱스 이름 {0} → 없음", "インデックス名 {0} → なし"],
  "reference {0} added": ["참조 {0} 추가", "参照 {0} を追加"],
  "reference {0} removed": ["참조 {0} 삭제", "参照 {0} を削除"],
  "reference {0} → {1}": ["참조 {0} → {1}", "参照 {0} → {1}"],

  "reference kind {was} → {now}": ["참조 종류 {was} → {now}", "参照の種類 {was} → {now}"],
  physical: ["물리 참조", "物理参照"],
  logical: ["논리 참조", "論理参照"],
  "cardinality {was} → {now}": ["카디널리티 {was} → {now}", "カーディナリティ {was} → {now}"],
  "one-to-one": ["일대일", "1対1"],
  "one-to-many": ["일대다", "1対多"],
  "parent now optional": ["부모 행 필수 해제", "親の行を任意に変更"],
  "parent now required": ["부모 행 필수로 변경", "親の行を必須に変更"],

  "{was} → {now}": ["{was} → {now}", "{was} → {now}"],
  "line breaks in the text": ["텍스트의 줄바꿈 변경", "テキストの改行を変更"],
  "text {0} → {1}": ["텍스트 {0} → {1}", "テキスト {0} → {1}"],
  "now does not wait": ["기다리지 않는 연결로 변경", "完了を待たない接続に変更"],
  "now waits": ["기다리는 연결로 변경", "完了を待つ接続に変更"],
  "outcome {0} added": ["답의 종류 {0} 추가", "結果 {0} を追加"],
  "outcome {0} removed": ["답의 종류 {0} 삭제", "結果 {0} を削除"],
  "outcome {0} → {1}": ["답의 종류 {0} → {1}", "結果 {0} → {1}"],
  "label {0} added": ["라벨 {0} 추가", "ラベル {0} を追加"],
  "label {0} removed": ["라벨 {0} 삭제", "ラベル {0} を削除"],
  "label {0} → {1}": ["라벨 {0} → {1}", "ラベル {0} → {1}"],
  "{0} {what} {how}": ["{what} {0}개 {how}", "{what}{0}個を{how}"],
} as const satisfies Words;

export const t = translator({ ...DRAWING, ...CHANGES });
export const sayChange = recognizer(CHANGES);
