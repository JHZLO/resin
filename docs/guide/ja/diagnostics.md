<!-- of d14b7fc222e2 -->
# 診断

エラーと警告には必ず行番号と列番号が付き、ほとんどの場合、直し方のヒントも付きます。

```text
schema.erd:8:27: error: referenced table `customer` is not in this document
  |
8 |   customer_id  bigint  -> customer
  |                           ^^^^^^^^
  = hint: declare it with `external table` if it lives outside this document
```

## 報告のしかた

- パーサーは、エラーのある行を飛ばして読み進めます。そのため、1回の実行で複数のエラーを報告できます。
- 構文エラーがあると、意味のチェックは行いません。壊れた構文木をチェックすると、実際にはないエラーまで報告してしまうためです。
- エラーが1つでもあれば、モデルも出力も作られません。警告だけなら、出力は止まりません。
- メッセージは英語です。プレイグラウンドでは、[ページの言語](playground.md#language)で表示されます。

## エラー

| メッセージ | 対処 |
|---|---|
| ``referenced table `x` is not in this document`` | テーブルを宣言する。ドキュメントの外にあるテーブルなら `external table` で宣言する |
| ``table `t` has no column `c` `` | 参照、制約、監査のリストにあるカラム名を確認する |
| ``cannot pick a target column: the primary key of `t` is not a single column`` | `-> t.column` のように、参照先のカラムを指定する |
| ``primary key `c` cannot be nullable`` | 型の後ろの `?` を外す |
| `columns of an external table cannot hold references` | このリレーションを描くには、`table` として宣言する |
| ``table `t` is declared twice``、``column `c` appears twice in table `t` `` | どちらかの名前を変えるか、削除する |
| ``name `n` is used twice in table `t` `` | インデックス名とユニークキー名を、テーブル内で重複しないようにする |
| ``column `c` has no type`` | カラムは `id bigint pk` のように `name type` の順に書く |
| `duplicate ...` | 1つのカラムに同じ修飾子が2回あるので、片方を消す |
| ``unknown modifier `x` `` | カラムに書けるのは `pk`、`uk`、`enc`、`enum`、`index`、`->`、`~>` と説明だけ |
| `` `audit` cannot be used on an external table ``、`` `audit` needs a primary key `` | 監査は、主キーのある自分のテーブルにだけ指定する |
| ``unknown audit method `x` `` | 使える方式は `envers` だけ |
| `` `revinfo` clashes with a table that `audit` generates `` | 宣言を消して `audit` による生成に任せるか、名前を変える |
| `services cannot be nested` | 外側のサービスを閉じてから、次のサービスを始める |
| ``expected `table` or `external table` in service `s`, found `x` `` | サービスの中にはテーブルだけを書く |
| ``service `s` is missing its closing `}` ``、``service `s` is declared twice`` | サービスを閉じる。サービスごとに別の名前を付ける |
| `` `group` is now `service` `` | `service name { ... }` と書く。[バージョンの移行](migrating.md)を参照 |
| `names with non-ASCII letters must be wrapped in backticks` | 名前をバッククォートで囲む |
| `unterminated string`、`unterminated backtick name` | 同じ行で閉じる |

## 警告

| メッセージ | 意味 |
|---|---|
| ``type mismatch: `c` is int but `t.id` is bigint`` | 参照元と参照先のカラムの型が違う。長さは比較しない |
| `` `unique(...)` over a single column `` | カラムの修飾子 `uk` を使う。`index(...)` の場合は `index` を使う |
| ``primary key `id` is always part of the audit table`` | `audit envers(...)` のリストから外す |
| ``service `s` has no tables`` | サービスにテーブルを入れるか、サービスを削除する |
| ``foreign key `t.c` crosses from service `a` into `b` `` | FOREIGN KEYが2つのサービスのデータを結び付けている。論理参照なら `~>` と書く。[サービス](services.md)を参照 |

## リント

[リントルール](lint.md)は、インデックスのない参照カラムのように、コンパイルは通るものの、誤りの可能性が高いスキーマ設計を報告します。これも警告の一種で、メッセージの後ろに `[ref-index]` のようなルール名が付きます。プレイグラウンドでは編集するたびに、コマンドラインでは `--lint` を付けたときにチェックします。

## フローチャート

フローチャートの問題も同じ形式で報告されます。エラーと警告の一覧は、[フローチャートのチェック](flowcharts.md#checks)にあります。`service`、`colors`、`layout` ブロックの閉じ `}` がない場合、パーサーは1回だけ報告し、ブロックの外にある最初の文から読み取りを再開します。

## 古い構文

パーサーはv0.1の構文を認識し、``index names go after `as` since v0.2`` のように、今の書き方を示します。詳しくは[バージョンの移行](migrating.md)を参照してください。

## サービス名と複合参照

短いテーブル名では参照先が1つに決まらない場合、参照先の名前の位置に ``referenced table `users` is ambiguous`` と報告されます。`service.table.column` と書いて、どのサービスのテーブルかを指定してください。

複合制約は、参照元と参照先でカラムの数が違う、カラムが2つに満たない、同じカラムを2回書いている、テーブルやカラムが存在しない、外部テーブルに宣言している、といった場合にエラーになります。カラム数が一致しないときのメッセージは `foreign key lists must have the same number of columns` で、`foreign` の位置を指します。型の違いと、サービスをまたぐ物理参照は、警告にとどまります。
