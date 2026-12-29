<!-- of 9b5cc841fa22 -->
# テーブル制約

複数のカラムにまたがる制約は、テーブルのブロックの中に独立した行として書きます。

```erd example file=order_items.erd
table orders {
  id  bigint  pk
}

table order_items {
  id          bigint  pk
  order_id    bigint  -> orders
  product_id  bigint
  unique(order_id, product_id) as uk_order_product
  index(product_id, order_id)
}
```

| 制約 | 意味 |
|---|---|
| `unique(a, b)`、`unique(a, b) as name` | 複合UNIQUE制約 |
| `index(a, b)`、`index(a, b) as name` | 複合インデックス |
| `foreign(a, b) -> t(x, y)`、`foreign(a, b) -> t(x, y) as name` | [複合参照](references.md#composite-references)。外部キーになり、`~>` なら論理参照になる |

かっこ内に並べるカラムは、すべてそのテーブルにある必要があります。カラムが1つだけなら、カラムの修飾子 `uk`、`index`、`->` を使ってください。カラムを1つだけ書いた場合、`unique` と `index` は警告、`foreign` はエラーになります。

## indexという名前のカラム

制約とみなされるのは、キーワードの直後に `(` が続く場合だけです。そのため、`index int` は `index` という名前のカラムになり、`index(a, b)` は制約になります。

```erd
table jobs {
  id     bigint  pk
  index  int     "Position in the queue"
}
```

resinのキーワードは予約語ではありません。詳しくは[名前とコメント](names.md)を参照してください。
