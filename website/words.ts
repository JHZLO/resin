// What the site says around the docs, and on the landing page. What the playground says too is in
// playground/words/common.ts. What a script says is apart from what the build writes: only that goes along with the script.

import type { Words } from "../src/language.ts";

/** What the script of the docs says */
export const SCRIPT = {
  Copy: ["복사", "コピー"],
  Copied: ["복사됨", "コピーしました"],
  "No matches": ["검색 결과 없음", "該当なし"],
} as const satisfies Words;

/** What the build writes into the headers and into the docs */
export const FRAME = {
  docs: ["문서", "ドキュメント"],
  Docs: ["문서", "ドキュメント"],
  Playground: ["플레이그라운드", "プレイグラウンド"],
  Menu: ["메뉴", "メニュー"],
  "resin: ERDs and flowcharts, written as text. Two tables joined by a key, and a payment as a flowchart.": [
    "resin: 텍스트로 그리는 ERD와 플로우차트. 키로 이어진 테이블 두 개와 결제 과정을 그린 플로우차트.",
    "resin: テキストで書くERDとフローチャート。キーでつながった2つのテーブルと、決済の流れを描いたフローチャート。",
  ],

  "Getting started": ["시작하기", "はじめに"],
  Outputs: ["결과물", "出力"],
  Reference: ["참고 자료", "リファレンス"],
  "{title} - resin docs": ["{title} - resin 문서", "{title} - resinドキュメント"],
  "What resin is: a language for ERDs and flowcharts": ["resin이란? ERD와 플로우차트를 그리는 언어", "resinとは: ER図（ERD）とフローチャートを書く言語"],
  "SQL to ERD, from CREATE TABLE statements": ["SQL로 ERD 만들기, CREATE TABLE 가져오기", "SQLからER図（ERD）を作る: CREATE TABLEの取り込み"],
  "ERD to SQL, as DDL for MySQL, PostgreSQL and more": ["ERD로 SQL 만들기, MySQL과 PostgreSQL 등의 DDL", "ER図（ERD）からSQLを作る: MySQLやPostgreSQLなどのDDL"],
  "Write a flowchart as text": ["텍스트로 플로우차트 그리기", "テキストでフローチャートを書く"],
  "Compare two versions of an ERD": ["ERD의 두 버전 비교하기", "ER図（ERD）の2つの版を比較する"],
  "Draw ERDs and flowcharts with Claude Code or Codex": ["Claude Code나 Codex로 ERD와 플로우차트 그리기", "Claude CodeやCodexでER図（ERD）とフローチャートを描く"],
  "Embed an ERD in a web page": ["웹 페이지에 ERD 넣기", "WebページにER図（ERD）を埋め込む"],
  "Search the docs": ["문서 검색", "ドキュメントを検索"],
  Pages: ["앞뒤 페이지", "前後のページ"],
  Previous: ["이전", "前へ"],
  Next: ["다음", "次へ"],
  "Edit this page on GitHub": ["GitHub에서 이 페이지 수정", "GitHubでこのページを編集"],
  "Grammar v0.2": ["문법 v0.2", "文法 v0.2"],
  "Flowchart grammar v0.1": ["플로우차트 문법 v0.1", "フローチャートの文法 v0.1"],

  Note: ["참고", "メモ"],
  Tip: ["팁", "ヒント"],
  "Watch out": ["주의", "注意"],
  Example: ["예제", "サンプル"],
  Open: ["열기", "開く"],
  "Open in playground": ["플레이그라운드에서 열기", "プレイグラウンドで開く"],
  "The prompt": ["프롬프트", "プロンプト"],
  "The diagram resin draws for {file}": ["resin이 그린 {file} 다이어그램", "resinが描いた{file}の図"],
  "The diagram resin draws for this example": ["resin이 이 예제로 그린 다이어그램", "このサンプルからresinが描いた図"],
} as const satisfies Words;

/** What the build writes into the landing page. In the headline `<em>` is in amber, and `<wbr>` is where a
 *  line of Japanese may end */
export const LANDING = {
  "resin: ERDs and flowcharts, written as text": ["resin: 텍스트로 그리는 ERD와 플로우차트", "resin: テキストで書くER図（ERD）とフローチャート"],
  "resin is a small language for entity-relationship diagrams and flowcharts. Keys, references and nullability are syntax, and so are steps, questions and what changes from as is to to be: resin checks them as you type and draws the diagram.": [
    "resin은 ERD와 플로우차트를 그리는 작은 언어입니다. 키, 참조, NULL 허용 여부는 물론 단계와 갈림길, 현재에서 변경 후로 달라지는 부분까지 문법으로 적습니다. 입력하는 동안 검사하고 다이어그램을 그립니다.",
    "resinはER図（ERD）とフローチャートのための小さな言語です。キー、参照、NULL許容はもちろん、手順や分岐、現状から変更後への違いまで文法で書けます。入力するとすぐにチェックし、図を描きます。",
  ],
  Changelog: ["변경 기록", "変更履歴"],
  "Now with flowcharts": ["이제 플로우차트도 그립니다", "フローチャートも描けるように"],
  "ERDs and flowcharts, <em>written as text</em>": ["ERD와 플로우차트를 <em>텍스트로 그리세요</em>", "ERDと<wbr>フローチャートを、<em>テキストで<wbr>書く</em>"],
  "Name your tables or your steps in a few readable lines. resin checks them and draws every key and every arrow to where it leads.": [
    "테이블이나 작업 단계를 읽기 쉬운 몇 줄로 적으면, resin이 검사하고 키와 화살표를 하나하나 이어 그립니다.",
    "テーブルや手順を読みやすい数行にまとめると、resinが内容をチェックし、キーや矢印をつないで図にします。",
  ],
  "Open the playground": ["플레이그라운드 열기", "プレイグラウンドを開く"],
  "Copy the install command": ["설치 명령 복사", "インストールコマンドをコピー"],

  "Loading the playground": ["플레이그라운드 불러오는 중", "プレイグラウンドを読み込み中"],
  "resin playground": ["resin 플레이그라운드", "resinプレイグラウンド"],
  Demo: ["데모", "デモ"],
  Demos: ["데모", "デモ"],
  Replay: ["다시 보기", "もう一度"],
  "Try it yourself": ["직접 써 보기", "自分で試す"],
  "Click to try it live": ["눌러서 직접 써 보기", "クリックして試す"],
  "Try it": ["써 보기", "試す"],
  "Import DDL": ["DDL 가져오기", "DDLの取り込み"],
  Explore: ["탐색", "探索"],
  Compare: ["비교", "比較"],
  "Your turn: edit the schema, drag the cards, open a table.": ["스키마를 고치고, 카드를 끌고, 테이블을 열어 보세요.", "スキーマの編集、カードの移動、テーブルの表示を試せます。"],
  "Watch: write a flow, then change it and see as is and to be.": ["흐름을 쓰고, 고치고, 현재와 변경 후를 비교합니다.", "フローを書いて変更し、現状と変更後を見比べます。"],
  "Watch: paste CREATE TABLE and resin turns it into a schema.": ["CREATE TABLE을 붙여 넣으면 resin 스키마가 됩니다.", "CREATE TABLEを貼り付けると、resinのスキーマになります。"],
  "Watch: focus on a table and follow what it references.": ["한 테이블을 골라 참조하는 테이블을 따라갑니다.", "テーブルを1つ選び、参照先をたどります。"],
  "Watch: compare with an older version and see what changed.": ["이전 버전과 비교해 달라진 곳을 봅니다.", "以前の版と比べて、変わったところを確認します。"],

  "Paste DDL, get a diagram": ["DDL을 붙여 넣으면 바로 다이어그램", "DDLを貼り付けると図になる"],
  "Import CREATE TABLE from DataGrip or any tool.": ["DataGrip 등 어떤 도구에서 복사한 CREATE TABLE이든 가져옵니다.", "DataGripなど、どのツールのCREATE TABLEでも取り込めます。"],
  "Logical references": ["논리 참조", "論理参照"],
  "Relations the database never declared, drawn apart from real keys.": ["데이터베이스에 선언되지 않은 관계를 실제 외래 키와 구분해 그립니다.", "データベースで宣言されていないリレーションを、実際の外部キーと区別して描きます。"],
  "Compare versions": ["버전 비교", "版を比較"],
  "Tables added, removed or changed between two schemas.": ["두 스키마 사이에 추가, 삭제, 변경된 테이블을 보여 줍니다.", "2つのスキーマの間で追加、削除、変更されたテーブルを示します。"],
  "Playground: Compare, paste the older version": ["플레이그라운드: 비교 탭에 이전 버전 붙여넣기", "プレイグラウンド: 「比較」に以前の版を貼り付け"],

  "The flow around<br>the tables": ["테이블을 둘러싼<br>흐름까지", "テーブルをめぐる<br>処理の流れも"],
  "A <code>.flow</code> file names the steps and says which leads to which. Mark a line with <code>-</code> or <code>+</code> and one file holds the process as is and to be, with what changes marked in the drawing.": [
    "<code>.flow</code> 파일에는 단계와 그 연결을 적습니다. 줄 앞에 <code>-</code>나 <code>+</code>를 붙이면 현재와 변경 후의 절차가 파일 하나에 담기고, 바뀌는 곳이 그림에 표시됩니다.",
    "<code>.flow</code>ファイルには、手順とそのつながりを書きます。行の先頭に<code>-</code>か<code>+</code>を付けると、現状と変更後の流れが1つのファイルに収まり、変わるところが図に示されます。",
  ],
  "Draw a flowchart": ["플로우차트 그리기", "フローチャートを描く"],
  "A refund as a flowchart, with what changes marked: copying the mail over and waiting for the manager are gone, and the card is refunded the same day": [
    "변경점을 표시한 환불 플로우차트. 메일을 옮겨 적고 관리자 승인을 기다리던 단계가 없어지고, 당일에 카드로 환불됩니다",
    "変更点を示した返金のフローチャート。メールの転記と上長の承認待ちがなくなり、当日のうちにカードへ返金されます",
  ],
  "One file,<br>many outputs": ["파일 하나로<br>여러 결과물을", "1つのファイルから<br>さまざまな出力を"],
  "A <code>.erd</code> file becomes an SVG, SQL for five databases or a live viewer in your own page. A <code>.flow</code> file becomes an SVG of either version, or of what changes.": [
    "<code>.erd</code> 파일로 SVG, 다섯 가지 데이터베이스의 SQL, 내 페이지에 넣을 뷰어를 만듭니다. <code>.flow</code> 파일로는 현재, 변경 후, 변경점을 각각 SVG로 그립니다.",
    "<code>.erd</code>ファイルは、SVG、5種類のデータベースのSQL、自分のページに埋め込むビューアーになります。<code>.flow</code>ファイルは、現状、変更後、変更点のどれでもSVGにできます。",
  ],
  "Read the docs": ["문서 읽기", "ドキュメントを読む"],
  "Start with what you have": ["이미 있는 것으로 시작하세요", "手元にあるものから<wbr>始める"],
  "Paste your DDL": ["DDL 붙여넣기", "DDLを貼り付ける"],
  "Copy a prompt for your AI": ["AI에게 줄 프롬프트 복사", "AIに渡すプロンプトをコピー"],
} as const satisfies Words;

/** What the script of the landing page says, with the flowchart it types */
export const DEMOS = {
  "Copied. Paste it into your chat": ["복사됨. 채팅에 붙여 넣으세요", "コピーしました。貼り付けてください"],
  "Getting ready": ["준비 중", "準備中"],
  "Demo stopped": ["데모가 멈췄습니다", "デモが止まりました"],
  "Your turn: drag a shape, connect it, edit the text.": ["도형을 끌고, 잇고, 글을 고쳐 보세요.", "図形の移動、接続、文字の編集を試せます。"],

  "Switch to flowcharts": ["플로우차트로 전환", "フローチャートに切り替え"],
  "Write a line, get a shape": ["한 줄 쓰면 도형 하나", "1行書くと図形が1つ"],
  "Plan a change": ["변경 계획 세우기", "変更案を作る"],
  "Write on a shape": ["도형에 바로 쓰기", "図形に直接書く"],
  "As is, to be, changes": ["현재, 변경 후, 변경점", "現状、変更後、変更点"],
  "Cart is ready": ["장바구니 담기 완료", "カートの準備完了"],
  "Payment accepted?": ["결제가 승인됐나요?", "決済成功？"],
  "Show the receipt": ["영수증 표시", "領収書を表示"],
  "Ask for another card": ["다른 카드 요청", "別のカードの入力を依頼"],
  "Offer a bank transfer": ["계좌 이체 안내", "銀行振込を案内"],
  yes: ["예", "はい"],
  no: ["아니요", "いいえ"],

  "Open the workspace": ["탐색 열기", "探索を開く"],
  "Paste CREATE TABLE": ["CREATE TABLE 붙여넣기", "CREATE TABLEを貼り付け"],
  "Preview the import": ["가져오기 미리 보기", "取り込みのプレビュー"],
  "Apply it": ["적용", "適用"],
  "A diagram from your DDL": ["DDL로 그린 다이어그램", "DDLから描いた図"],

  "Open Explore": ["탐색 열기", "探索を開く"],
  "Focus on a table": ["한 테이블 중심으로", "テーブルを中心に見る"],
  "Follow what it references": ["참조하는 테이블 따라가기", "参照先をたどる"],
  "Read the result, then show it": ["결과를 확인하고 보드에 표시", "結果を確認してボードに表示"],
  "orders and the tables it points at": ["orders와 orders가 참조하는 테이블", "ordersとその参照先"],

  "Open Compare": ["비교 열기", "比較を開く"],
  "Paste the older version": ["이전 버전 붙여넣기", "以前の版を貼り付け"],
  "Compare versions": ["버전 비교", "版を比較"],
  "payments was added since then": ["그 뒤에 추가된 payments", "その後に追加されたpayments"],
} as const satisfies Words;
