<!-- of f6fc609f9c23 -->
# リント

リントルールは、コンパイルは通るものの、誤りの可能性が高いスキーマ設計を指摘します。たとえば、インデックスのない参照カラム、主キーのないテーブル、どこともつながらないテーブル、同じ名前で型の違うカラム、別のインデックスで足りるインデックスです。指摘はルール名の付いた警告で、図の描画を止めることはありません。

## 実行方法

プレイグラウンドでは、編集するたびにルールをチェックします。ステータスバーに指摘の件数が表示され、件数を押すと一覧が開きます。エディターでは、該当箇所に点線の下線が付きます（[プレイグラウンド](playground.md#lint)を参照）。コマンドラインでは、`--lint` でファイルをチェックします。問題だけを出力するので、CIのステップに向いています。

```bash
npx resin schema.erd --lint
```

```text
schema.erd:8:3: warning: reference column `user_id` has no index [ref-index]
  |
8 |   user_id  bigint  -> users
  |   ^^^^^^^
  = hint: add `index` to the column, or start a composite index with it

schema.erd:9:21: warning: the index on (`status`) is covered by `ix_status_id` (`status`, `id`) [dup-index]
  |
9 |   status   varchar  index
  |                     ^^^^^
  = hint: remove it; the wider index serves lookups on (`status`) too
```

エラーか指摘があれば終了ステータス1、問題がなければ0で終わります。コードから使うには、コンパイルに成功したドキュメントに対して `lint(result.doc)` を呼び出します。詳しくは[ライブラリ](library.md)を参照してください。

ルールは参照先が確定していることを前提とするため、エラーのないドキュメントでだけ実行されます。

## ref-index

参照（`->` または `~>`）を持つカラムには、そのカラムから始まるインデックスが必要です。親と子を結合するときも、親を削除するときも、このカラムで子を検索します。インデックスがなければ、データベースはテーブル全体を読むことになります。PostgreSQLは、外部キーを作ってもこのインデックスを自動では作りません。

```erd
table customers {
  id  bigint  pk
}

table orders {
  id           bigint  pk
  customer_id  bigint  -> customers
}
```

この例では ``reference column `customer_id` has no index`` と指摘されます。カラムに `index` を付けるか、このカラムから始まる複合インデックスを作ってください。カラムの `uk`、このカラムを先頭に書いた `index(...)` や `unique(...)`、このカラムを先頭とする主キーも、インデックスとして数えます。

## no-pk

自分のテーブルには主キーが必要です。主キーがないと行を区別できず、レプリケーションや監査のツールにも受け付けられません。外部テーブルは対象外です。

``table `audit_log` has no primary key`` と指摘されたら、キーになるカラムに `pk` を付けます。

## unrelated

複数のテーブルがあるドキュメントで、どのテーブルとも参照で結ばれていないテーブルは、参照の書き忘れか、別のドキュメントに置くべきテーブルであることがよくあります。カテゴリーのツリーのように自分自身だけを参照するテーブルも、結ばれていないとみなします。外部テーブルは参照を受け取るためだけに書くものなので、どこからも参照されていなければ指摘します。

メッセージは ``table `settings` has no references to or from other tables`` や ``external table `users` is not referenced`` です。別のテーブルと関係があるなら、`->` か `~>` でつなぎます。

## type-drift

同じ名前のカラムにはたいてい同じ種類の値が入るので、型もそろっているはずです。`user_id` がほとんどのテーブルで `bigint` なのに、1つだけ `int` なら、その1つを指摘します。

```erd
table orders {
  id       bigint  pk
  user_id  bigint
}

table carts {
  id       bigint  pk
  user_id  bigint
}

table reviews {
  id       bigint  pk
  user_id  int
}
```

この例では ``column `user_id` is int here but bigint in `orders`, `carts` `` と指摘されます。いちばん多く使われている型を基準とします。型の引数は比較しないので、`varchar(20)` と `varchar(40)` は同じ型とみなします。参照の型の不一致で警告が出ているカラムは、同じ問題を二重に報告しないよう対象から外します。

## dup-index

カラムの並びが別のインデックスの先頭部分と同じインデックスは、カラムの多いほうだけで検索をまかなえるため、役に立ちません。しかも、インデックスが増えるほど書き込みは遅くなります。

```erd
table orders {
  id          bigint    pk
  status      varchar   index
  created_at  datetime
  index(status, created_at) as ix_status_time
}
```

この例では ``the index on (`status`) is covered by `ix_status_time` (`status`, `created_at`)`` と指摘されます。カラムの少ないほうを削除してください。まったく同じカラムのインデックスが2つある場合は、後に書いたほうを1回だけ指摘します。主キーとまったく同じカラムに付けた `uk` や `unique(...)` も、主キーとの重複として指摘します。

## ルールの一覧

| ルール | 見つけるもの |
|---|---|
| `ref-index` | そのカラムから始まるインデックスがない参照カラム |
| `no-pk` | 主キーのないテーブル |
| `unrelated` | ほかのテーブルと参照で結ばれていないテーブル |
| `type-drift` | 同じ名前のほかのカラムと型が違うカラム |
| `dup-index` | 別のインデックスで足りるインデックス、または主キーと重複するユニーク制約 |

## フローチャート

フローチャートには専用のリントルールがあり、同じ `--lint` でチェックします。対象は、出口が2つ未満の `choice`、答えの書かれていない出口がある `choice`、どこからも矢印が来ない図形、行き先のない手順、どの図形にも使われていない色の意味です。[現状と変更後](flowcharts.md#as-is-and-to-be)を含むフローは、2つのフローとしてチェックします。詳しくは[フローチャート](flowcharts.md#lint-rules)を参照してください。

## 複合参照

複合参照には、先頭のカラムが参照元のリストと同じ順序で並ぶインデックス、ユニークキー、主キーのいずれかが必要です。`ref-index` の警告は制約全体の位置を指します。テーブルがほかと結ばれているかを判定するときは、複合リレーションも数えます。
