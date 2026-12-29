<!-- of e60a68048bb7 -->
# バージョンの移行

## v0.2からv0.3へ

v0.3では、リキッドグラスの見た目をやめ、ホワイトボードに変えました。言語は変わっていません。変わったのは、図の見た目とビューアーのキャンバスAPIです。

| v0.2 | v0.3 |
|---|---|
| `look: "aurora-light"`、`"silk-light"`、`"caustic-light"`、`--look aurora-light` など | `look: "light"`、`--look light` |
| `look: "aurora-dark"`、`"silk-dark"`、`"caustic-dark"`、`--look aurora-dark` など | `look: "dark"`、`--look dark` |
| GitHub Actionの `look: aurora-dark` | `look: dark`（または `light`、標準の `graphite`） |
| `canvas.setLook(stage, dark)` | `canvas.setLook(dark)` |
| `aurora-dark` などを返す `canvas.look()` | `canvas.look()` は `light` か `dark` を返す |
| `new Canvas(viewport, { live: false })` | `new Canvas(viewport)`。WebGLを使わなくなったので、無効にする指定は不要 |
| `canvas.refresh()`、`canvas.pause()`、`canvas.glass` | 削除する。SVGとCSS以外では何も描画しない |
| `LiveGlass`、`CANVAS_STAGES`、`CanvasStage` | 廃止。代わりになるものはない |
| `glassOf(look)`（レンダラーの内部用） | 廃止。ボードの色は `toSvg` が `background` として返す |

`drawOptions()` は、常に `{ look, stage: false }` を返すようになりました。`stage: false` で省かれるのはボード（色とドットのグリッド）だけで、カードはSVGに含まれます。ボードはキャンバスが図の下に描きます。色は図の `background` に従い、ドットのグリッドは表示位置に合わせて動きます。ビューアーのカスタムプロパティを自分で設定しているページでは、設定した値がそのまま使われます。`@jhzlo/resin/viewer.css` の標準値は、カードに合わせて変わりました（`--rz-k-pk` は琥珀色、`--rz-k-uk` と `--rz-k-fk` はグレー、`--rz-stage` はライトのボードのグレー）。

## v0.1からv0.2へ

v0.2では、いくつかの書き方が変わりました。パーサーは今もv0.1の書き方をすべて認識し、新しい書き方をヒントに示したエラーを出します。エラーに従って直していけば、ファイルを移行できます。

| v0.1 | v0.2 |
|---|---|
| 1行目の `erd` | 削除する |
| `index(idx_name)` | `index as idx_name` |
| `unique name(a, b)`、`index name(a, b)` | `unique(a, b) as name`、`index(a, b) as name` |
| `} audit(a, b)`、`} audit` | `} audit envers(a, b)`、`} audit envers` |
| 説明の中に書いていた、別のサービスへの参照 | [外部テーブル](external-tables.md)を宣言し、`~>` を使う |
| `group name { ... }`（0.2の直前に1日だけ存在した構文） | `service name { ... }`（[サービス](services.md)を参照） |

保存済みのドキュメントや、その日に作ったリンクを[プレイグラウンド](playground.md)で開くと、`group` は自動で書き換わります。

### 変更の理由

かっこの中には必ずリストが入り、名前は必ず `as` の後ろに来るようになりました。これで、`index(a, b)` は常に複合インデックス、`index as name` は常にインデックスの命名になります。`audit` に方式の名前 `envers` を書くのは、既存のファイルの意味を変えずに、将来ほかの監査方式を追加できるようにするためです。

### サービスごとの識別子と複合参照

別のサービスにあれば、テーブルに同じ名前を付けられるようになりました。既存の参照は、短い名前で参照先が1つに決まる限り、これまでどおり動作します。複数のテーブルに一致するようになった場合は、参照先を `service.table.column` と書いてください。

モデルの `name`、リレーションの両端、SVGの `data-t`、配置のボックスには、`billing.orders` のようにサービス名の付いた識別子が入るようになりました。表示用の短い名前は `ModelTable.label` にあります。検索には識別子を、表示には `label ?? name` を使ってください。テーブルを別のサービスに移すと、比較では削除と追加として表示されます。共有リンクに保存された以前の関連テーブルの表示は、短い名前に一致するテーブルが1つだけなら、新しい識別子に変換されます。

複合参照は1つのリレーションで、配列 `childColumns` と `parentColumns` を持ちます。制約に名前があれば `constraint` に入ります。カラムを1つだけ持つ従来のフィールドには、最初の組が入ります。配列がある場合は、配列のほうを使ってください。
