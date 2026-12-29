<!-- of 4e6008f2f481 -->
# ビューアーの埋め込み

`@jhzlo/resin/viewer` を使うと、プレイグラウンドの図を自分のページに組み込めます。含まれるのは、図を動かすキャンバスと、テーブル、サービス、カラムの内容を示すパネルです。キャンバスは、移動、拡大と縮小、フォーカス、見出しのドラッグによるカードの移動に対応し、カードの下にドットのグリッドを描きます。これで、プレイグラウンドと同じようにスキーマを表示できます。操作ボタンや画面の構成はページ側で用意し、ビューアーは何が押されたかをページに伝えます。

コードを書かずに図を1つ表示するだけなら、[リンクをフレームに入れる](#a-diagram-in-a-page)方法があります。

ビューアーにはブラウザーが必要です。言語の部分（`@jhzlo/resin`）には必要ないので、コンパイルやファイルへの描画だけなら、ビューアーを読み込むことはありません。

```ts
import ELK from "elkjs/lib/elk.bundled.js";
import { compile, toSvg } from "@jhzlo/resin";
import { Canvas, tableDetails } from "@jhzlo/resin/viewer";
import "@jhzlo/resin/viewer.css";

const { model } = compile(source);
const panel = document.querySelector<HTMLElement>("#panel")!; // marked class="rz-details"

const canvas = new Canvas(document.querySelector<HTMLElement>("#diagram")!, {
  onTap(hit) {
    if (!model) return;
    if (hit.table && hit.header) {
      panel.replaceChildren(tableDetails(model, hit.table, (name) => canvas.reveal(name), () => {}, () => {}) ?? "");
      canvas.focusTable(hit.table);
    } else if (hit.table) canvas.focus?.table(hit.table);
    else canvas.focus?.clear();
  },
});
canvas.setLook(matchMedia("(prefers-color-scheme: dark)").matches);
canvas.setGrid(true);

if (model) canvas.show(await toSvg(model, new ELK(), { ...canvas.drawOptions(), columns: "all" }), true);
```

`Canvas` に渡す要素の大きさはページ側で決めます。キャンバスはその要素いっぱいに広がります。大きなスキーマの配置はWeb Workerで計算すると、ページの操作が止まりません。`elkjs/lib/elk-api.js` に `workerUrl` を指定してください。`toSvg` には、Promiseを返す `layout(graph)` メソッドがあれば、どのオブジェクトでも渡せます。

## ページに図を表示する

コードを書かずに、ERDやフローチャートをページに表示することもできます。[閲覧用リンク](playground.md#sharing-and-exporting)を使うと、プレイグラウンドがエディターなしで開きます。これを `iframe` でページに入れます。リンクは、「書き出し」メニューの「閲覧用リンクをコピー」でコピーします。

```html
<iframe src="https://jhzlo.github.io/resin/playground/flow/#flow:..." title="Refund flow"
  allow="clipboard-write" style="width: 100%; height: 480px; border: 0"></iframe>
```

図は、全体がフレームに収まる大きさで表示されます。閲覧者は、拡大と縮小、フローチャートの変更点の順送り、サービスの折りたたみ、図の書き出しができますが、ページに表示する内容そのものは変えられません。`allow="clipboard-write"` を付けると、フレームの中で「画像をコピー」やリンクのコピーを使えます。最初は、閲覧者のシステム設定に合わせてライトかダークのテーマで表示されます。

**コピーを編集**はフレームの中でも使えます。ただし、フレームの中で保存したものは、ブラウザーがプレイグラウンドのページとは別に管理します。コピーを自分のファイルの一覧に残したい閲覧者は、リンクを別のタブで開く必要があります。

リンクには図の内容がそのまま入っているので、図を変更したら、ページのリンクも差し替えます。また、ソース全体も入っているため、ページを開ける人なら誰でも読めます。コンテンツセキュリティポリシーを設定しているページでは、`frame-src` でこのアドレスを許可してください。

## Canvas

| メンバー | 機能 |
|---|---|
| `new Canvas(viewport, options)` | 要素をビューアーとして使う。要素にはクラス `rz-viewer` が付き、図は子要素の `.rz-content` に入る（なければ作る）。オプションは、動かさずに押したときに呼ばれる `onTap(hit, x, y)` と、移動や拡大、縮小のたびに呼ばれる `onView(animate)` |
| `setLook(dark)` | ライトかダークかを決める。ドットのグリッドの色と、`drawOptions()` が返すルックが変わる。変更したら図を描き直す |
| `drawOptions()` | `toSvg` に渡す `look` と `stage`。`look` は `light` か `dark`、`stage` は `false`。ボードはキャンバスが描く（色は図の `background`、ドットのグリッドはCSS）ので、SVGに入るのはカードと接続線だけになる |
| `look()` | `light` か `dark`。キャンバスの表示を静止画として描くときに使うルック（書き出すときは、標準の `stage: true` で描く） |
| `show(drawing, fit)` | `toSvg` の結果か、前に `show` が返した図をキャンバスに表示する。`fit` が true なら全体を収める。表示した図を返すので、描き直さずに後でもう一度表示できる。動かしたカードの位置も残る |
| `focus` | `table(name)`、`row(table, column)`、`clear()`。テーブルかリレーションを残し、ほかを薄くする |
| `focusTable(name)`、`focusService(name)` | テーブルにフォーカスする。サービスが折りたたまれていれば、カードの中の行が対象になる。`focusService` は、1枚のカードになっているサービスにフォーカスする |
| `reveal(name, covered, onlyIfCovered, animate)` | テーブルを、見えている範囲の中央に移す。`covered` は、右端に重なるパネルの幅 |
| `revealElement(el, covered, animate)` | 図の任意の部分に対して同じことをする。すでに見えていれば何もしない |
| `card(name)`、`row(table, column)`、`foldedRow(table)`、`serviceElement(name)` | それぞれが描かれている要素 |
| `view` | 表示位置と倍率。`fit()`、`zoomBy(factor)`、`actualSize()`、`centerOn(x, y, covered)`、`scale` |
| `setGrid(on)`、`destroy()` | `setGrid` はドットのグリッドの表示を切り替える（要素にクラス `is-grid` が付く）。`destroy` は要素、リスナー、図を手放す |

ドットのグリッドは表示に合わせて動きます。ドットは図の原点から24単位ごとに並び、静止画に描かれるグリッドの位置と一致します。移動や拡大、縮小のアニメーションにも滑らかに追従します。大きく縮小すると、5つに1つのドットだけが残ります。

カードの見出しをドラッグすると、表示位置ではなくカードが動きます。接続線（[ライブラリ](library.md)のページにある `moveCard` を使用）とサービスの領域は、カードに合わせて描き直され、`boxes` も更新されます。カードが動いている間は、ビューポートにクラス `is-moving` が付きます。それ以外の場所をドラッグすると、表示位置が動きます。動かさずに押すと、押した場所が通知されます。

押した場所は `hit` として渡されます。`table` は押したカードで、折りたたんだサービスのカードなら `serviceCardId(service)` になります。`column` は押した行、`rowTable` は折りたたんだサービスのカードで押した行のテーブル、`service` は折りたたんだサービスのカードか、サービスの領域のラベルです。`header` は、カードの見出しか領域のラベルを押したことを表します。押されたときに何をするかはページ側で決めます。プレイグラウンドでは、見出しならテーブルのパネル、行ならカラムのポップオーバー、サービスならサービスのパネルを開きます。

## 詳細パネル

`tableDetails(model, table, open, pick, openService, options?)`、`serviceDetails(model, service, open, pick, openService)`、`columnDetails(model, table, column, open)` は、プレイグラウンドのパネルを要素として返します。テーブルのパネルの上部には、小さなリレーションのマップがあります。周りのテーブルを押すと `open` が呼ばれます。周りのテーブルが6つの位置に収まらないときは、現在のテーブルが左に固定され、右側はスクロールできる一覧になります。一覧はテーブル名とカラム名で検索できます。行をクリックすると、その参照がマップの下に固定表示されます。行の右端の矢印を押すと `open` が呼ばれます。

マップの下には4つのタブがあります。カラム（キー、名前、型、説明。どの行も同じ高さで、NULL許容なら名前の後ろに `?` が付く）、インデックス、リレーション（両方のテーブルとカラム、`1 : 1` か `1 : N`、制約名を示すカード）、DDL（コピーボタン付きのコードブロック）です。カラムを押すと `pick` が呼ばれ、パネルの中でそのカラムのページが開きます。ここには、説明の全文、NULL許容、キー、値、参照、そのカラムを含むインデックスが並びます。`options.related(table)` を指定すると、マップの下に「ボードに関連テーブルだけ表示」が加わります。DDLをどのデータベース向けに書くかは `options.dialect` で選びます（標準はMySQL）。

サービスのパネルには、持っているテーブル、依存先、依存元が並びます。`columnDetails` は1つのカラムの内容を示します。モデルにない名前を渡すと、どの関数も `null` を返します。`open`、`pick`、`openService` は、パネルの中のテーブル名、カラム、サービス名がそれぞれ押されたときに呼ばれます。キーは種類ごとに色分けされ、主キーは `--rz-k-pk`、参照は `--rz-fk`、ユニークキーは `--rz-uk` の色になります。返された要素は、クラス `rz-details` の付いた要素の中に入れてください。

## 行の表示項目

`cardParts(hidden, toggle)` は、カードの行に表示する項目を選ぶための、プレイグラウンドと同じ部品を返します。カードの1行を見本（`FK customer_id IX Customer bigint NULL`）として、カードと同じ書体、色、順序で示し、それぞれの上に項目名を付けたものです。カラム名以外の項目は `aria-pressed` 付きのボタンで、隠した項目は薄くなります。ボタンを押すと、項目（`keys`、`tags`、`descriptions`、`types`、`nulls`、`indexes` のどれか）を渡して `toggle` が呼ばれます。隠した項目はページ側で保持し、`hide` として `toSvg` に渡したうえで、部品を作り直してください。

```ts
import { CARD_PARTS, type CardPart } from "@jhzlo/resin";
import { cardParts } from "@jhzlo/resin/viewer";

const picker = document.querySelector("#parts")!;
let hide: CardPart[] = [];
const toggle = (part: CardPart) => {
  hide = CARD_PARTS.filter((p) => (p === part) !== hide.includes(p));
  picker.replaceChildren(cardParts(new Set(hide), toggle));
  // draw again with toSvg(model, elk, { ...options, hide })
};
picker.replaceChildren(cardParts(new Set(hide), toggle));
```

## 言語

パネルは標準では英語です。`setLanguage("ko")` か `setLanguage("ja")` を呼ぶと、それ以降のパネルと、resinが図に書き加える短い語句が、韓国語か日本語になります。すでにページにあるものは変わらないので、最初の図を描く前に呼んでください。`LANGUAGES` は、使える言語と、その言語での呼び名の一覧です。

```ts
import { LANGUAGES, setLanguage } from "@jhzlo/resin/viewer";

const asked = navigator.language.split("-")[0];
if (asked in LANGUAGES) setLanguage(asked as keyof typeof LANGUAGES);
```

## スタイル

`@jhzlo/resin/viewer.css` は、キャンバス、詳細パネル、行の表示項目のスタイルを定めます。色と書体には次のカスタムプロパティを使い、標準ではライトの値が入っています。ページに合わせるには、ダークの値も含めて、`:root` か上位の要素に設定してください。

| プロパティ | 用途 |
|---|---|
| `--rz-ink`、`--rz-muted`、`--rz-faint` | 文字。濃いものから順に並ぶ |
| `--rz-rule`、`--rz-panel`、`--rz-code` | 行の区切り線、パネルの背景、チップ |
| `--rz-accent`、`--rz-accent-soft`、`--rz-active-line` | リンクと選択中の行、ポインターの下の行 |
| `--rz-k-pk`、`--rz-fk`、`--rz-uk`、`--rz-warn` | 詳細パネルの `PK` と `NULL`（標準では琥珀色）、`FK` とSQLのキーワード（青）、`UK` とSQLの文字列（緑）、サービスのパネルの警告 |
| `--rz-k-fk` | 行の表示項目にあるキーのラベル（標準ではグレー） |
| `--rz-stage` | 図の下地。最初の図がボードの色を決めるまで使われる |
| `--rz-font-body`、`--rz-font-mono` | 2つの書体 |
