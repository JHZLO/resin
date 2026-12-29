<!-- of 25663b3cd317 -->
# 参照

参照は、参照する側のカラムに書きます。`->` はデータベースが保証する外部キー、`~>` はアプリケーションだけが守る参照です。resinはどちらも、そのカラムから参照先のカラムへの線として描き、両側の行が何対何で対応するかを判定します。

## 外部キーと論理参照

```erd example file=orders.erd "実線は外部キー、破線は別のサービスへの論理参照です"
external table users "Accounts service" {
  id  bigint  pk
}

table orders "Customer orders" {
  id       bigint  pk
  user_id  bigint  ~> users  "Customer"
}

table order_items "Order lines" {
  id        bigint  pk
  order_id  bigint  -> orders.id
}
```

`order_items.order_id` には、データベースに `FOREIGN KEY` 制約があります。そのため `->` で書き、実線で描かれます。`orders.user_id` は制約を作れない別のサービスを参照しているので、`~>` で書き、破線で描かれます。ほかのサービスが持つテーブルは[外部テーブル](external-tables.md)として宣言し、参照先になるカラムだけを書きます。

| 矢印 | 意味 | 線 |
|---|---|---|
| `->` | 外部キー。データベースに制約がある | 実線 |
| `~>` | 論理参照。データベースではなくアプリケーションが守る | 破線 |

## 参照先のカラム

`-> orders.id` のように、参照先のカラムを指定します。カラムを省略すると参照先の主キーを指すので、その主キーは単一カラムでなければなりません。参照先は、同じドキュメントにあるテーブルか外部テーブルに限られます。

> [!TIP]
> `bigint` と `int` のようにカラムの型が異なると、resinが警告します。`varchar(32)` のような長さは比較しません。外部キーでは長さが異なることも多いためです。

## 1件か複数か

```erd example file=payments.erd "order_idはユニークなので、1つの注文に対する支払いは多くて1件です。payments側の端には縦棒と1が付きます"
table orders {
  id  bigint  pk
}

table payments "Payments" {
  id        bigint  pk
  order_id  bigint  uk  -> orders  "One payment per order"
}
```

参照元のカラムがユニークでなければ、参照は1対多です。カラムに `uk` が付いているか、そのカラムだけでテーブルの主キーになっている場合は、1つの親に対する子は多くて1件になり、リレーションは1対1です。図では、参照元の端に、1対多なら鳥の足と `N`、1対1なら縦棒と `1` が付きます。

## 親は必須か

```erd example file=checkout.erd "payer_idはNULL許容で、支払者のいない支払いがありえます。そのため、users側の端には丸と0..1が付きます"
table users {
  id  bigint  pk
}

table payments {
  id        bigint   pk
  payer_id  bigint?  ~> users  "Empty for guest checkout"
}
```

参照元のカラムがNOT NULLなら、どの行にも親がちょうど1件あります。`?` を付けてNULL許容にすると親は任意になり、0件か1件です。図では、その行に `NULL` と表示されます。接続線の参照先の端は、NOT NULLなら縦棒2本と `1`、NULL許容なら縦棒と丸と `0..1` です。

## 複合参照

```erd example file=composite.erd "テナントと商品のIDを組み合わせた1つの外部キー"
table products {
  tenant_id  bigint  pk
  id         bigint  pk
}

table order_items {
  id          bigint  pk
  tenant_id   bigint
  product_id  bigint
  foreign(tenant_id, product_id) -> products(tenant_id, id) as fk_product
  index(tenant_id, product_id)
}
```

2つのリストは、書いた順に対応します。この例では `tenant_id` が `tenant_id` を、`product_id` が `id` を参照します。全体で1つの制約であり、モデルでも1つのリレーションです。どちらのリストにも重複しないカラムが2つ以上必要で、カラムの数もそろえます。複合の論理参照は `~>` で書きます。別のサービスのテーブルを参照するには、`foreign(a, b) ~> service.target(x, y)` と書きます。

図には、対応するカラムの組ごとに線が描かれます。どれか1つのカラムを選択すると、その制約のすべての組が強調されます。詳細パネルでは、制約は1つの参照として表示されます。参照元のカラム全体が主キーまたはユニークキーなら、複合リレーションは1対1です。参照元のカラムに1つでもNULL許容のものがあれば、親は任意になります。
