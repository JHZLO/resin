// What both pages of the playground say: the header, the files, and what the modules they share say.
// The words of one page only are in erd.ts and flow.ts.

import type { Words } from "../../src/language.ts";
import { translator } from "../language.ts";

export const COMMON = {
  // The header
  "resin home": ["resin 홈", "resinのホーム"],
  "Kind of diagram": ["다이어그램 종류", "図の種類"],
  Flowchart: ["플로우차트", "フローチャート"],
  'Flow<span class="long">chart</span>': ['플로우<span class="long">차트</span>', 'フロー<span class="long">チャート</span>'],
  Language: ["언어", "言語"],
  "Theme: auto": ["테마: 자동", "テーマ: 自動"],
  "Theme: light": ["테마: 밝게", "テーマ: ライト"],
  "Theme: dark": ["테마: 어둡게", "テーマ: ダーク"],
  Docs: ["resin 문서", "resinのドキュメント"],
  Star: ["Star", "Star"],
  "Star resin on GitHub": ["GitHub에서 resin에 Star 누르기", "GitHubでresinにStarを付ける"],
  "Star resin on GitHub, {n} star": ["GitHub에서 resin에 Star 누르기, 지금까지 {n}개", "GitHubでresinにStarを付ける、現在{n}件"],
  "Star resin on GitHub, {n} stars": ["GitHub에서 resin에 Star 누르기, 지금까지 {n}개", "GitHubでresinにStarを付ける、現在{n}件"],
  Share: ["공유", "共有"],
  "Edit a copy": ["사본 편집", "コピーを編集"],
  "Show the editor": ["편집기 보기", "エディターを表示"],
  "Show the editor (Ctrl or Cmd + \\)": ["편집기 보기 (Ctrl 또는 Cmd + \\)", "エディターを表示 (CtrlまたはCmd + \\)"],

  // The name of the open file, and what became of its last change
  "Documents (double-click to rename, or press F2)": ["문서 (더블클릭하거나 F2를 눌러 이름 변경)", "ドキュメント (ダブルクリックかF2で名前を変更)"],
  "Flowcharts (double-click to rename, or press F2)": ["플로우차트 (더블클릭하거나 F2를 눌러 이름 변경)", "フローチャート (ダブルクリックかF2で名前を変更)"],
  Untitled: ["제목 없음", "無題"],
  "Saving…": ["저장 중…", "保存中…"],
  "Saved locally": ["이 브라우저에 저장됨", "ブラウザーに保存済み"],
  "Not saved": ["저장 안 됨", "未保存"],

  // The files
  Documents: ["문서", "ドキュメント"],
  Flowcharts: ["플로우차트", "フローチャート"],
  "New document": ["새 문서", "新規ドキュメント"],
  "New flowchart": ["새 플로우차트", "新規フローチャート"],
  "Start from an example": ["예제로 시작", "サンプルから始める"],
  Orders: ["주문", "注文"],
  Shop: ["쇼핑몰", "ショップ"],
  Checkout: ["결제", "購入"],
  Refund: ["환불", "返金"],
  "Shop <small>With services</small>": ["쇼핑몰 <small>서비스 포함</small>", "ショップ <small>複数のサービス</small>"],
  "Checkout <small>One flow</small>": ["결제 <small>흐름 하나</small>", "購入 <small>1つのフロー</small>"],
  "Refund <small>As is and to be</small>": ["환불 <small>현재와 변경 후</small>", "返金 <small>現状と変更後</small>"],
  "Open a file": ["파일 열기", "ファイルを開く"],
  "Open an .erd or .sql file": [".erd 또는 .sql 파일 열기", ".erdまたは.sqlファイルを開く"],
  "Open an .erd or .sql file, or drop it here": [".erd 또는 .sql 파일을 열거나 여기에 끌어다 놓으세요", ".erdまたは.sqlファイルを開くか、ここにドロップ"],
  "Open a .flow or plain text file": [".flow 또는 텍스트 파일 열기", ".flowまたはテキストファイルを開く"],
  "Open a .flow or plain text file, or drop it here": [".flow 또는 텍스트 파일을 열거나 여기에 끌어다 놓으세요", ".flowまたはテキストファイルを開くか、ここにドロップ"],
  "Earlier versions": ["이전 버전", "以前の版"],
  "Go back to an earlier version of the open document": ["열려 있는 문서를 이전 버전으로 되돌리기", "開いているドキュメントを以前の版に戻す"],
  "Go back to an earlier version of the open flowchart": ["열려 있는 플로우차트를 이전 버전으로 되돌리기", "開いているフローチャートを以前の版に戻す"],
  "Back to files": ["파일로 돌아가기", "ファイルに戻る"],
  "Earlier versions will appear here as you edit.": ["편집하면 이전 버전이 여기에 쌓입니다.", "編集すると、以前の版がここに並びます。"],
  Rename: ["이름 변경", "名前を変更"],
  Duplicate: ["복제", "複製"],
  Delete: ["삭제", "削除"],
  Name: ["이름", "名前"],
  "Restore {title}": ["복원: {title}", "復元: {title}"],
  "Deleted {title}": ["삭제함: {title}", "削除しました: {title}"],
  Undo: ["실행 취소", "元に戻す"],
  "Saved view": ["저장한 보기", "保存した表示"],
  "{title} copy": ["{title} 사본", "{title}のコピー"],
  "{n} table": ["테이블 {n}개", "テーブル{n}件"],
  "{n} tables": ["테이블 {n}개", "テーブル{n}件"],
  "not drawn": ["그리지 못함", "描画なし"],
  // Between things said one after the other
  ", ": [", ", "、"],
  "has an error": ["오류 있음", "エラーあり"],
  empty: ["비어 있음", "内容なし"],
  "Just now": ["방금 전", "たった今"],
  "{n} min ago": ["{n}분 전", "{n}分前"],
  "{n} hr ago": ["{n}시간 전", "{n}時間前"],
  Yesterday: ["어제", "昨日"],
  Today: ["오늘", "今日"],
  "Choose a file smaller than 10 MB.": ["10MB보다 작은 파일을 선택하세요.", "10MBより小さいファイルを選んでください。"],
  "The file could not be read. Try opening it again.": ["파일을 읽지 못했습니다. 다시 열어 보세요.", "ファイルを読み込めませんでした。もう一度開いてみてください。"],

  // Export and share
  Export: ["내보내기", "書き出し"],
  "Copy image": ["이미지 복사", "画像をコピー"],
  "Paste it into a chat or a document": ["채팅이나 문서에 바로 붙여넣기", "チャットや資料に貼り付け"],
  "PNG image": ["PNG 이미지", "PNG画像"],
  "Current theme, up to 2x resolution": ["현재 테마, 최대 2배 해상도", "現在のテーマ、最大2倍の解像度"],
  Plain: ["기본", "プレーン"],
  "Transparent, follows system theme": ["투명 배경, 시스템 테마를 따름", "透明、システムのテーマに追従"],
  Dark: ["어두운 보드", "ダーク"],
  Light: ["밝은 보드", "ライト"],
  "Copy SVG": ["SVG 복사", "SVGをコピー"],
  "The plain drawing as SVG code": ["기본 그림을 SVG 코드로", "プレーンの図をSVGコードで"],
  "resin source": ["resin 소스", "resinのソース"],
  "Copy reading link": ["읽기 전용 링크 복사", "閲覧用リンクをコピー"],
  "Opens without the editor": ["편집기 없이 열림", "エディターなしで開く"],
  "Link copied": ["링크를 복사했습니다", "リンクをコピーしました"],
  "Reading link copied": ["읽기 전용 링크를 복사했습니다", "閲覧用リンクをコピーしました"],
  "Image copied": ["이미지를 복사했습니다", "画像をコピーしました"],
  "SVG copied": ["SVG를 복사했습니다", "SVGをコピーしました"],
  "Source copied": ["소스를 복사했습니다", "ソースをコピーしました"],
  "This browser did not allow copying the image. Use PNG image instead.": ["이 브라우저에서 이미지를 복사하지 못했습니다. PNG 이미지로 내려받으세요.", "このブラウザーでは画像をコピーできませんでした。「PNG画像」をお使いください。"],
  "Could not create the PNG. Try SVG instead.": ["PNG를 만들지 못했습니다. SVG로 내보내 보세요.", "PNGを作成できませんでした。SVGをお試しください。"],
  "Fix the errors before exporting the diagram": ["오류를 고친 뒤 다이어그램을 내보내세요", "図を書き出す前にエラーを直してください"],

  // The editor
  Source: ["소스", "ソース"],
  "Copy the source": ["소스 복사", "ソースをコピー"],
  "Hide the editor": ["편집기 숨기기", "エディターを隠す"],
  "Hide the editor (Ctrl or Cmd + \\)": ["편집기 숨기기 (Ctrl 또는 Cmd + \\)", "エディターを隠す (CtrlまたはCmd + \\)"],
  "Resize the editor": ["편집기 너비 조절", "エディターの幅を変更"],
  "Drag to resize, double-click to reset": ["끌어서 너비 조절, 더블클릭하면 원래 너비로", "ドラッグで幅を変更、ダブルクリックで元の幅に戻す"],
  "Ln 1, Col 1": ["1행 1열", "1行 1列"],
  "Ln {line}, Col {col}": ["{line}행 {col}열", "{line}行 {col}列"],
  "No problems": ["문제 없음", "問題なし"],
  "{n} error": ["오류 {n}개", "エラー{n}件"],
  "{n} errors": ["오류 {n}개", "エラー{n}件"],
  "hint: {hint}": ["도움말: {hint}", "ヒント: {hint}"],
  "lint: {rule}": ["린트: {rule}", "リント: {rule}"],
  "Selection deleted": ["선택한 내용을 삭제했습니다", "選択範囲を削除しました"],
  'Start with a table:\n\ntable users "People who sign in" {\n  id     bigint        pk\n  email  varchar(255)  uk\n}\n\nOr paste SQL (CREATE TABLE ...) to convert it.': [
    '테이블부터 적어 보세요:\n\ntable users "로그인하는 사람" {\n  id     bigint        pk\n  email  varchar(255)  uk\n}\n\nSQL(CREATE TABLE ...)을 붙여 넣으면 resin으로 바뀝니다.',
    'テーブルから書き始めましょう:\n\ntable users "ログインする人" {\n  id     bigint        pk\n  email  varchar(255)  uk\n}\n\nSQL (CREATE TABLE ...) を貼り付けると、resinに変換されます。',
  ],

  // Zoom
  Zoom: ["확대/축소", "ズーム"],
  "Zoom out": ["축소", "縮小"],
  "Zoom in": ["확대", "拡大"],
  "Actual size": ["실제 크기", "実際のサイズ"],

  // What went wrong while a document was read, laid out or kept
  "Another tab changed the saved documents. Export this session, then reload to use the saved version.": ["저장된 문서가 다른 탭에서 바뀌었습니다. 지금 내용을 내보낸 뒤 새로 고치면 저장된 버전이 열립니다.", "保存済みのドキュメントが別のタブで変更されました。今の内容を書き出してから再読み込みすると、保存済みの版が開きます。"],
  "Changes could not be saved in this browser. Download the .erd file before closing.": ["이 브라우저에 변경 내용을 저장하지 못했습니다. 닫기 전에 .erd 파일로 내려받으세요.", "このブラウザーに変更を保存できませんでした。閉じる前に.erdファイルをダウンロードしてください。"],
  "Saved documents are unavailable. Enable browser storage and reload; existing data has been kept.": ["저장된 문서를 열 수 없습니다. 브라우저 저장소를 허용한 뒤 새로 고치세요. 기존 데이터는 그대로 있습니다.", "保存済みのドキュメントを開けません。ブラウザーのストレージを有効にして再読み込みしてください。既存のデータは残っています。"],
  "Saved documents could not be read. Export this session before closing; the saved data has been kept.": ["저장된 문서를 읽지 못했습니다. 닫기 전에 지금 내용을 내보내세요. 저장된 데이터는 그대로 있습니다.", "保存済みのドキュメントを読み込めませんでした。閉じる前に今の内容を書き出してください。保存済みのデータは残っています。"],
  "Layout took too long. Try a related view or fewer tables, then retry.": ["배치가 너무 오래 걸려 중단했습니다. 관련 테이블만 보거나 테이블 수를 줄인 뒤 다시 시도하세요.", "配置に時間がかかりすぎました。関連テーブルだけの表示にするか、テーブルを減らして再試行してください。"],
  "The layout worker stopped. Retry to start a new worker.": ["배치 작업이 멈췄습니다. 다시 시도하면 새로 시작합니다.", "配置の処理が止まりました。再試行すると、最初からやり直します。"],
  "Layout failed. Please retry.": ["배치하지 못했습니다. 다시 시도하세요.", "配置できませんでした。再試行してください。"],
  "Source analysis stopped. Retry when ready.": ["소스 분석이 멈췄습니다. 다시 시도하세요.", "ソースの解析が止まりました。再試行してください。"],
  "Source analysis took too long. Retry with a smaller document.": ["소스 분석이 너무 오래 걸려 중단했습니다. 문서를 줄인 뒤 다시 시도하세요.", "ソースの解析に時間がかかりすぎました。ドキュメントを小さくして再試行してください。"],

  // What both pages say of a document
  "{n} service": ["서비스 {n}개", "サービス{n}件"],
  "{n} services": ["서비스 {n}개", "サービス{n}件"],
  "{n} changes": ["변경 {n}개", "変更{n}件"],
  Service: ["서비스", "サービス"],
  added: ["추가", "追加"],
  removed: ["삭제", "削除"],
  changed: ["변경", "変更"],
  Restore: ["복원", "復元"],
  "Go to it": ["문제로 이동", "問題へ移動"],
  "Shared schema": ["공유받은 스키마", "共有されたスキーマ"],
} as const satisfies Words;

export const t = translator(COMMON);

const GIVEN = ["Untitled", "Shared schema", "Orders", "Shop", "Checkout", "Refund"] as const;
/** The title that came with an example or for want of a name, in whichever language, in the language of the page. Any other title stays */
export function titleHere(title: string): string {
  // A second one of the same title has a number
  const [, own, number = ""] = /^(.*?)( \d+)?$/s.exec(title)!;
  const given = GIVEN.find((name) => name === own || COMMON[name].some((said) => said === own));
  return given ? t(given) + number : title;
}
