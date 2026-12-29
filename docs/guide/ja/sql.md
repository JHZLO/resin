<!-- of e9cac182823f -->
# SQLの取り込み

既存のスキーマのDDLから、ER図（ERD）を作れます。resinがSQLを読み取り、resinのドキュメントとして書き出します。`CREATE TABLE` のスクリプトをプレイグラウンドに貼り付けるか、コマンドラインでファイルを変換します。反対に、resinからDDLを作る方法は[SQLの生成](generating-sql.md)で説明しています。

## SQLからresinへ

次のMySQLのスクリプトを取り込んでみます。

```sql
CREATE TABLE users (
  id     bigint       NOT NULL AUTO_INCREMENT,
  email  varchar(255) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_email (email)
) COMMENT='People who sign in';

CREATE TABLE orders (
  id          bigint    NOT NULL AUTO_INCREMENT,
  user_id     bigint    NOT NULL COMMENT 'Who placed it',
  coupon_id   bigint,
  status      enum('PENDING','PAID','CANCELED') NOT NULL DEFAULT 'PENDING',
  memo        text,
  created_at  datetime  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_user_status (user_id, status),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_orders_coupon FOREIGN KEY (coupon_id) REFERENCES coupons (id)
) COMMENT='Customer orders';

CREATE VIEW paid_orders AS SELECT * FROM orders WHERE status = 'PAID';
```

resinは、これを次のように書き換えます。

```erd example file=orders.erd "couponsはスクリプトにないので、外部テーブルになります"
%% Skipped: 1 view

external table coupons {
  id  bigint  pk
}

table users "People who sign in" {
  id     bigint        pk
  email  varchar(255)  uk as uk_email
}

table orders "Customer orders" {
  id          bigint    pk
  user_id     bigint    -> users  "Who placed it"
  coupon_id   bigint?   -> coupons
  status      enum      enum(PENDING, PAID, CANCELED)
  memo        text?
  created_at  datetime
  index(user_id, status) as ix_user_status
}
```

SQLでは `NOT NULL` のないカラムは空でもよいので、`?` が付きます。カラムの下に並んでいたキーとインデックスは対象のカラムに移り、外部キーは `->` に、コメントは説明になります。`AUTO_INCREMENT` と `DEFAULT` は図に表れないので省かれます。`coupons` は参照されているのに、このスクリプトでは作成されていません。そのため、参照先のカラム1つだけを持つ[外部テーブル](external-tables.md)として宣言されます。

## 貼り付ける場所

[プレイグラウンド](playground.md)では、エディターにSQLを貼り付けるとresinに変換されます。エディターの見出しの下の行には、変換したテーブルの件数が表示され、そこから変換時の注記へ移動できます。エディターが空のときや、サンプルを変更せずに開いているときは、ドキュメント全体が置き換わります。自分のドキュメントでは、貼り付けた位置に入ります。すでにあるテーブルへの参照はそのテーブルを指し、外部テーブルは追加されません。CtrlまたはCmd + Zを1回押すと、貼り付けたままのSQLに戻ります。

コマンドラインでは、`--from-sql` を使います。変換結果は標準出力に、変換できなかったものはSQLでの行番号付きで標準エラー出力に出ます。

```bash
npx resin schema.sql --from-sql > schema.erd
```

コードでは、`fromSql(sql)` が `{ source, notes, tables }` を返します。稼働中のデータベースからスキーマを読み取るツールなら、代わりに `fromSchema(schema)` を使って、スキーマをデータのまま渡せます。変換の規則は同じです。詳しくは[ライブラリ](library.md)を参照してください。

## 方言

方言を選ぶ必要はありません。MySQLとMariaDB（`mysqldump` のファイルを含む）、PostgreSQL（`pg_dump` のプレーン形式のダンプを含む）、SQLite、SQL Server（`GO` を使うスクリプト）、Oracleを、すべて同じ仕組みで読み取ります。名前の囲み方やコメントの書き方が、方言の間でぶつかることはほとんどないためです。名前は `"..."`、`` `...` ``、`[...]` のどれで囲んでも構いません。コメントは `--` の後ろ、`/* */` の中、行頭の `#` の後ろのどれも認識します。

文は1つずつ読み取るので、読み取れない文があっても、ほかの文には影響しません。先にテーブルをすべて集め、テーブルについての記述はその後で処理します。そのため、キー、インデックス、コメントが、ダンプの中でテーブルの前と後のどちらにあっても構いません。`CREATE` や `ALTER` で始まる行は、前の文にセミコロンがなくても新しい文の始まりとみなします。データベースツールからコピーしたDDLを読み取るときに役立ちます。

引用符、コメント、かっこが閉じられていなければ、開いた位置に注記が出ます。壊れた部分より前にある完全な文は、そのまま取り込まれます。結果を使う前に、注記を確認してください。

## 変換の対応

| SQL | resin |
|---|---|
| `NOT NULL`、または主キーの一部 | `?` なし |
| どちらでもない | `?` |
| カラム、テーブル、`ALTER TABLE` のいずれかに書かれた `PRIMARY KEY` | 該当する各カラムに `pk` |
| 1つのカラムの `UNIQUE`、`UNIQUE KEY n (a)`、`CREATE UNIQUE INDEX n ON t (a)` | `a` に `uk as n` |
| 複数のカラムにまたがる場合 | `unique(a, b) as n` |
| `KEY n (a)`、`INDEX n (a)`、`CREATE INDEX n ON t (a)` | `a` に `index as n` |
| 複数のカラムにまたがる場合 | `index(a, b) as n` |
| `REFERENCES t (c)`、`FOREIGN KEY (a) REFERENCES t (c)`。`ALTER TABLE` の中でも同じ | `c` が `t` の主キーなら `-> t`、それ以外なら `-> t.c` |
| `FOREIGN KEY (a, b) REFERENCES t (x, y)` | `foreign(a, b) -> t(x, y)`。両側のカラムの順序と制約名を保つ |
| SQLで作成していないテーブルへの参照 | 参照先のカラムを持つ `external table` |
| MySQLの `enum('A', 'B')` | 型 `enum` と `enum(A, B)` |
| PostgreSQLの `CREATE TYPE s AS ENUM ('A', 'B')` | 型 `s` と `enum(A, B)` |
| `CHECK (c IN ('A', 'B'))`、およびpg_dumpやSQL Serverが出力する同じ意味の形式 | `enum(A, B)` |
| `COMMENT '...'`、`COMMENT='...'`、`COMMENT ON TABLE` と `COLUMN`、SQL Serverの `MS_Description` | 説明 |
| `revinfo` と `<table>_aud`（Hibernate Envers） | `<table>` に `audit envers(...)` |

テーブルが2つ以上のスキーマに分かれている場合は、スキーマごとに同じ名前の[サービス](services.md)を作り、その中にテーブルを書きます。1つのデータベースをサービスごとのスキーマに分ける構成はよくあるためです。図ではスキーマが領域として表れます。`public` だけのようにスキーマが1つなら、サービスは作りません。スキーマをまたぐ外部キーは、SQLに書かれているとおり `->` のままにするので、resinの警告が出ます。

スキーマ名が書かれていれば、そのスキーマのテーブルだけを指します。たとえば `sales.items` が `stock.items` を指すことはありません。スキーマ名のない参照は、まず参照元のテーブルと同じスキーマを探します。見つからなければ全テーブルから探し、一致するテーブルが1つだけならそのテーブルを指します。1つに決まらない場合は参照を省き、コメントと注記を残します。二重引用符で囲まれた名前は大文字と小文字を区別するので、PostgreSQLの `"Users"` と `users` は別の名前です。囲まれていない名前と、バッククォートや角かっこで囲まれた名前では区別しません。

名前は `CREATE TABLE` での表記のまま書きます。そのまま書けない名前は、`` `Order Details` `` のようにバッククォートで囲みます。2つのスキーマに同じ名前のテーブルがある場合は、どちらも `` `sales.items` `` のようにスキーマ名を残します。名前の中のバッククォートと改行はアンダースコアに置き換えます。ほかの名前と重なる場合は末尾に番号を付け、変更した名前はすべて注記に載せます。参照も、変更後のテーブル名とカラム名に合わせます。

## 型

型は、小文字の名前1つと数値の引数で表します。

| SQL | resin |
|---|---|
| `character varying(20)`、`double precision` | `varchar(20)`、`double` |
| `timestamp with time zone`、`timestamp without time zone` | `timestamptz`、`timestamp` |
| `serial`、`bigserial` | `integer`、`bigint` |
| `int(11)`、`bigint(20) unsigned` | `int`、`bigint`。表示幅と `unsigned` は型を変えない |
| `text[]` | `_text`。PostgreSQLが内部で使う配列型の名前 |
| `nvarchar(max)`、`varchar2(30 byte)` | `nvarchar`、`varchar2(30)` |
| `public.order_status` | `order_status` |
| 型のないSQLiteのカラム | `any` |

## 省かれるもの

DDLの内容のうち、図に表れないものは省かれます。対象は、デフォルト値、`AUTO_INCREMENT` とIDENTITY、値の一覧以外のCHECK制約、`ON DELETE` と `ON UPDATE`、照合順序、ストレージとパーティションのオプション、シーケンス、権限、データです。ビュー、トリガー、関数、プロシージャも描かれず、先頭のコメントに件数だけが残ります。

図に描くべきものでも、resinでまだ書けないものは、テーブルの中に `%%` のコメントとして残り、注記にも載ります。

```erd
table order_items {
  order_id  bigint   pk  -> orders
  line      integer  pk
  shop_id   bigint?
  sku       text?
  %% Not converted: reference shop_id -> shops.code, shops has no column code
}

table orders {
  id  bigint  pk
}
```

該当するのは、参照先が決まらない参照、式に対するインデックス（`lower(email)`）、部分ユニークインデックス（`WHERE deleted_at IS NULL`）です。部分ユニークインデックスは、一部の行の中でだけユニークなので、通常のインデックスとして描かれます。複数のカラムにまたがる外部キーは、カラムの組を順に並べた1つの `foreign(...)` リレーションになります。enumの値のうち、空の値と、バッククォートや改行を含む値は書けません。省いた値はすべて注記に載ります。

## 論理参照

参照をアプリケーションだけで管理し、`FOREIGN KEY` を付けていないスキーマは多くあります。コマンドラインで `--infer-refs`、コードで `inferReferences: true` を指定すると、カラム名から参照を推測し、[論理参照](references.md)（`~>`）として書き出します。

外部キーのない `<name>_id` や `<name>Id` というカラムは、その名前のテーブルを指すとみなします。テーブル名は単数形でも複数形でも構いませんが、同じ型の単一カラムの主キーが必要です。たとえば `user_id` は `users` を、`categoryId` は `categories` を指します。前に付いた1、2語は役割とみなすので、`buyer_user_id` も `users` を指します。名前に一致するテーブルが複数あれば推測はせず、理由を注記に残します。参照を推測したことは、出力の1行目に書かれます。名前からの推測は確実ではないので、指定したときだけ行います。
