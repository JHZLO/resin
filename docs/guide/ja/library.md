<!-- of 06c8da90147a -->
# ライブラリ

resinの本体はライブラリです。プレイグラウンドもコマンドラインも、このライブラリを使った小さなプログラムです。図も描く場合は、[elkjs](https://github.com/kieler/elkjs)と一緒にnpmからインストールします。

```bash
npm install @jhzlo/resin elkjs
```

パッケージには、JavaScriptと型定義が入っています。プレイグラウンドのように、移動、拡大と縮小、フォーカス、ドットのグリッド、テーブルのパネルを備えた図をページに表示するには、`@jhzlo/resin/viewer` を使います。詳しくは[ビューアーの埋め込み](embedding.md)を参照してください。フローチャートは、別のエントリーポイント `@jhzlo/resin/flow` にあります。[フローチャート](#flowcharts)の節で説明します。

```ts
import { readFile } from "node:fs/promises";
import ELK from "elkjs";
import { compile, formatDiagnostic, toSvg } from "@jhzlo/resin";

const source = await readFile("schema.erd", "utf8");
const result = compile(source);
for (const d of result.diagnostics) console.error(formatDiagnostic(d, source, "schema.erd"));

if (result.model) {
  const { svg } = await toSvg(result.model, new ELK(), { look: "dark" });
  console.log(svg);
}
```

## compile(source)

ドキュメントの解析、チェック、参照の解決をまとめて行い、次の値を返します。

| フィールド | 内容 |
|---|---|
| `doc` | 構文木。すべてのノードが位置情報を持つ |
| `diagnostics` | エラーと警告。ソースに現れる順に並ぶ |
| `model` | 参照を解決したモデル。テーブル、カラム、リレーションが入る。エラーがあれば `null` |

`formatDiagnostic(d, source, file)` は、1つの診断をコンパイラーの形式の文字列にします。`hasErrors(diagnostics)` は、エラーが含まれているかどうかを返します。

## toSvg(model, elk, options)

モデルを図にし、`{ svg, width, height, background, boxes, scene }` に解決されるPromiseを返します。`boxes` は全カードの位置です。ページ側で図に何かを重ねたり、図の中を移動したりするときに使います。`background` はルックの下地の色で、`graphite` では `null` です。`scene` は配置済みの図（カード、接続線、サービスの領域）で、`moveCard` に渡します。`fold` オプションで折りたたんだサービスは、1つのボックスになります。その `table` は `serviceCardId(service)` の値で、`` service `ordering` `` のように、`service` の後ろにサービス名をバッククォートで囲んで付けたものです。オプションの一覧は[SVG](svg.md)のページにあります。

## moveCard(scene, boxes, table, x, y)

図全体を配置し直さずに、1枚のカードを `(x, y)` に移します。カードをドラッグで動かせるページのための関数で、ビューアーのキャンバスも使っています。`boxes` の中のそのカードのボックスを置き換え、描き直しに必要なものを返します。

`box` はカードの新しい位置です。`links` はカードにつながる接続線で、`[n, svg]` の形をとり、図の `n` 番目の `.rz-r` グループの中身を表します。`areas` はサービスの領域（マスクと `.rz-services` グループ）で、サービスのない図では `null` です。`width` と `height` は、移動後の図に必要な大きさです。

つながっている2枚のカードが同じだけ動いた場合、間の接続線は経路を保ちます。それ以外の接続線は、2枚のカードの向かい合う辺を結び、中間で1回折れます。カード同士が並んでいて向かい合う辺を使えないときは、同じ側の辺から出て戻ります。カードが図の上端と左端に寄りすぎることはなく、サービスの領域は、移動後のカードを囲むように変わります。

resin自体には、実行時の依存パッケージがありません。配置に必要な[elkjs](https://github.com/kieler/elkjs)は引数として渡すので、ドキュメントをチェックするだけのコードがelkjsを読み込むことはありません。

## lint(doc)

エラーなしでコンパイルできたドキュメントを[リントルール](lint.md)でチェックし、指摘を返します。指摘は警告としてソースに現れる順に並び、それぞれの `rule` にルール名が入ります。ルールの一覧は `LINT_RULES` にあります。

```ts
const result = compile(source);
const findings = result.model ? lint(result.doc) : [];
```

## diff(before, after)

2つのモデルを比較します。返す `model` は新しいほうのモデルに、削除されたものを戻したものです。追加、削除、変更されたテーブル、カラム、リレーションには `change: { kind, details }` が付き、`toSvg` が色を付けて描きます。`changes` は変更の一覧で、`diffMarkdown(changes)` に渡すとMarkdownになります。詳しくは[版の比較](diff.md)を参照してください。

```ts
const { model, changes } = diff(compile(older).model!, compile(newer).model!);
const { svg } = await toSvg(model, new ELK());
console.log(diffMarkdown(changes));
```

## format(source)

`resin fmt` と同じように、ドキュメントをresinの統一された書式に整えます。書式については[フォーマット](formatting.md)で説明しています。`text` にはフォーマットしたドキュメントが、`diagnostics` には構文エラーが入ります。構文エラーがなければ `diagnostics` は空で、あれば `text` が `null` になります。変わるのは空白だけで、結果を解析すると同じドキュメントになります。

```ts
const { text, diagnostics } = format(source);
if (text !== null) await writeFile("schema.erd", text);
```

## toSql(model, options)

モデルをSQL DDLとして書き出します。内容は[SQLの生成](generating-sql.md)で説明しています。`options.dialect` には、`SQL_DIALECTS` にある方言（`mysql`、`postgres`、`sqlite`、`sqlserver`、`oracle`）のどれかを指定します。`options.service` を指定すると、そのサービスのテーブルだけを、サービス専用のデータベース向けに書き出します。返すのは `sql` と、予想と違うかもしれない形で書いた箇所を知らせる `notes` です。指定したサービスがドキュメントになければ、例外を投げます。

```ts
const { sql, notes } = toSql(compile(source).model!, { dialect: "postgres" });
```

## fromSql(sql, options)

SQL DDLをresinのソースに変換します。プレイグラウンドにSQLを貼り付けたときと同じ変換で、規則は[SQLの取り込み](sql.md)にあります。次の値を返します。

| フィールド | 内容 |
|---|---|
| `source` | resinのソース。SQLがテーブルを1つも作成しなければ空 |
| `notes` | 変換できなかったものと、変換したものの注意が必要なもの。`{ message, line, col }` の形で、位置はSQLでのもの |
| `tables` | 変換したテーブルの数。参照のために追加した外部テーブルは含まない |

| オプション | 機能 |
|---|---|
| `known` | 結果を挿入するドキュメントにすでにあるテーブルの名前。これらのテーブルへの参照はそのテーブルを指し、外部テーブルは追加されない |
| `inferReferences` | 外部キーのない `<table>_id` カラムも、論理参照（`~>`）として読み取る |

`looksLikeSql(text)` は、テキストがテーブルを作成するSQLかどうかを返します。変換するかどうかの判断に使えます。

## fromSchema(schema, options)

`information_schema` やドライバーのメタデータなどから取得済みのスキーマを、resinとして書き出します。`fromSql` と同じ規則に従うので、稼働中のデータベースから読み取っても、同じスキーマのDDLから変換しても、結果は同じresinになります。戻り値の `{ source, notes, tables }` とオプションも同じです。注記の `line` は `tables` の中でのテーブルの順番（1から始まる）、`col` はテーブルの中でのカラムの順番で、テーブル自体についての注記なら0です。

SQLでは表せないことも2つ指定できます。`kind: "logical"` の外部キーは `~>`、`encrypted: true` のカラムは `enc` として書き出されます。

```ts
const { source } = fromSchema({
  tables: [
    {
      name: "orders",
      comment: "Customer orders",
      columns: [
        { name: "id", type: "bigint", nullable: false },
        { name: "user_id", type: "bigint unsigned", nullable: false },
        { name: "status", type: "enum('PENDING','PAID')", nullable: false },
        { name: "buyer_phone", type: "varchar(255)", nullable: true, encrypted: true },
      ],
      primaryKey: ["id"],
      indexes: [{ name: "ix_orders_user", columns: ["user_id"] }],
      foreignKeys: [{ columns: ["user_id"], table: "users", schema: "accounts", kind: "logical" }],
    },
  ],
});
```

| フィールド | 内容 |
|---|---|
| `tables[].name`、`schema`、`comment` | テーブル名、テーブルのあるスキーマ、コメント。2つ以上のスキーマのテーブルがあれば、スキーマごとにサービスに分けて書き出す |
| `columns[]` | `name`、データベースでの表記どおりの `type`（`varchar(255)`、`bigint unsigned`、`enum('A','B')`）、`nullable`。省略できるものは、`comment`、`values`（型に表れない、入力できる値）、`encrypted` |
| `primaryKey` | 主キーのカラム。キーでの順に並べる |
| `indexes[]` | `name`、`columns`、`unique`。主キー自体のインデックスは含めない |
| `foreignKeys[]` | `columns`、参照先の `table`（別のスキーマにあれば `schema` も）、`references`（`columns` と順に対応する参照先のカラム。省略すると主キー）、`name`、`kind`（標準の `physical` か `logical`） |

## neighbors(model, table, steps)

モデルから、1つのテーブルの周りを `steps` の範囲で取り出します。1ならそのテーブル、参照先のテーブル、参照元のテーブルが、2ならさらにその先のテーブルが含まれます。範囲内のテーブル同士のリレーションもすべて残ります。範囲外のテーブルへの参照もカラムには残るので、`toSvg` で描くと外部キーの印が付きます。プレイグラウンドの関連テーブルの表示は、この関数の結果を描いたものです。

```ts
const part = neighbors(result.model, "orders", 1);
const { svg } = await toSvg(part, new ELK());
```

## フローチャート

`@jhzlo/resin/flow` は、[フローチャート](flowcharts.md)をコンパイルして図にします。使い方はスキーマの関数と同じで、`.flow` ファイルのソースを渡します。

```ts
import { readFile } from "node:fs/promises";
import ELK from "elkjs";
import { compileFlow, formatDiagnostic, lintFlow, toFlowSvg } from "@jhzlo/resin/flow";

const source = await readFile("checkout.flow", "utf8");
const { doc, model, diagnostics } = compileFlow(source);
const findings = model ? lintFlow(doc) : [];
for (const d of [...diagnostics, ...findings]) console.error(formatDiagnostic(d, source, "checkout.flow"));

if (model) {
  const { svg } = await toFlowSvg(model, new ELK(), { look: "dark", direction: "down" });
  console.log(svg);
}
```

`compileFlow(source)` は、`compile` と同じく `doc`、`model`、`diagnostics` を返します。モデルには、フローの `shapes`、`connections`、`services` が入ります。`placed` は、ドキュメントに `layout` ブロックがあるかどうかです。接続の `outcome` には、書かれている `pass` か `fail` が入り、書かれていなければ、答えが単なるyesやnoの場合も含めて `null` になります。図形の `color` は[`colors` ブロック](flowcharts.md#colors)で付けた色で、`SHAPE_COLORS` のどれかか `null` です。`legend` は色の意味の一覧で、`{ color, text }` がドキュメントの順に並びます。サービスの `area` は `layout` で指定した大きさで、指定がなければ `null` です。`lintFlow(doc)` は、[フローチャートのリントルール](flowcharts.md#lint-rules)でチェックします。ルールの一覧は `FLOW_LINT_RULES` にあります。

`toFlowSvg(model, elk, options)` は、`{ svg, width, height, scene }` に解決されるPromiseを返します。`scene` には、すべての図形、接続、サービスの領域の位置が入ります。図に添える色の意味の位置も、`scene` の `legend` に入ります。ELKを使うのは、`layout` ブロックのないフローと、折りたたんだサービスのあるフローを配置するときです。レーンに並べるフローでは使いません。レーンに並べるには、折りたたんでいないサービスが1つ以上必要です。

| オプション | 値 | 標準値 |
|---|---|---|
| `look` | `graphite`、`light`、`dark`。[スキーマ](svg.md#looks)と同じ | `graphite` |
| `direction` | `right`、または上から下へ読む `down` | `right` |
| `lanes` | サービスごとに[レーン](flowcharts.md#lanes)を分け、フローがその間を順番に進むようにする | `false` |
| `view` | [現状と変更後](flowcharts.md#as-is-and-to-be)を含むフローの描き方。`changes`、`both`、`as-is`、`to-be` のどれか（一覧は `FLOW_VIEWS`） | `changes` |
| `fold` | [1枚のカードにまとめるサービス](flowcharts.md#folded-services)の名前。フローにない名前は無視する | なし |
| `standalone` | 線と文字の色を閲覧者のテーマに合わせるスタイルを加える。`<img>` で埋め込むファイル向け | `false` |

resinが図に書き加える短い語句は、標準では英語です。たとえば、`both` で描いた2つの版の上に付く見出しです。`setLanguage("ko")` か `setLanguage("ja")` を呼ぶと、以降は韓国語か日本語になります。`toSvg` でも同じです。`diffMarkdown` と `diffFlowMarkdown` が変更を説明する言葉も変わります。ドキュメントに書いた名前やテキストは変わりません。

`parseFlow`、`checkFlow`、`lowerFlow` は、`compileFlow` が内部で実行する各段階の関数です。

現状と変更後を含むフローのモデルでは、違いのある図形と接続に `change` が付きます。`kind`（`added`、`removed`、`changed`）、`details`、そして現状の内容を表す `was` が入っています。このモデルを扱う関数は3つあります。

- `diffFlow(before, after)` は、2つのファイルから作ったモデルなど、2つのモデルを1つにまとめます。
- `flowVersion(model, "as-is")` は、現状の版だけを、変更のない普通のモデルとして取り出します。`"to-be"` を渡すと、変更後の版を取り出します。接続の `index` は、ドキュメントに書かれた接続の中で何番目かを0から数えた値です。まとめたモデルで、同じ内容の `-` の行と `+` の行が1つの接続になっている場合、`index` は `+` の行、`asIsIndex` は `-` の行を指します。
- `diffFlowMarkdown(model)` は、変更の一覧をMarkdownで返します。

`foldFlow(model, names)` は、`fold` オプションと同じ処理をモデルに対して行います。変更の有無は問いません。`names` に挙げたサービスの図形は、サービスごとに `card` を持つ1つの図形に置き換わります。`card` には、`service`、サービスの `description`、図形の数を表す `count` が入ります。この図形の `name` は、`` service `mail` `` のように、`service` の後ろにサービス名をバッククォートで囲んで付けたものです。複数の接続をまとめた接続では、元の接続が `parts` に入ります。

## 低レベルの関数

`parse`、`check`、`lower` は、`compile` が内部で実行する各段階の関数です。構文木だけが必要なエディターや、チェックだけを行うリンターのように、1つの段階だけを使うツールのために公開しています。

## テーブルの識別子と複合リレーション

サービスに属するテーブルは、`billing.orders` のようにサービス名の付いた `name` と、短い `label` を持ちます。リレーションの処理や `neighbors` には `name` を、表示には `label ?? name` を使ってください。サービスに属さないテーブルの名前に `.` が含まれる場合は、サービス名の付いた識別子と重ならないよう、識別子の中でバッククォートに囲まれます。

複合外部キーは、`model.relations` では1つの要素です。`childColumns ?? [childColumn]` と `parentColumns ?? [parentColumn]` を、順に対応する組として読み取ってください。制約に名前があれば `constraint` に入ります。`ModelTable.foreignKeys` は、複合外部キーの宣言の一覧です。
