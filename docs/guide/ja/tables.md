<!-- of 04dc4a3419d8 -->
# テーブル

テーブルには、名前と説明を付け、カラムを波かっこで囲んで並べます。説明は省略できます。

```erd example file=orders.erd
table orders "Customer orders" {
  id         bigint    pk
  placed_at  datetime
}
```

## 名前と説明

テーブル名は、外部テーブルも含めて、同じ[サービス](services.md)の中で重複できません。サービスの外にあるテーブル同士も同じです。二重引用符で囲む説明は、人が読むためのものです。図とサイドパネルで名前の横に表示されるだけで、resinが内容を解釈することはありません。

短いテーブルは1行で書けます。

```erd
table tags { id bigint pk }
```

[`resin fmt`](formatting.md)をかけると、ほかのテーブルと同じ形になり、3行に分かれます。

## 文は行末で終わる

文は改行で終わるので、カラムは1行に1つずつ書きます。かっこ内の改行は無視されるため、長い `enum(...)` は途中で折り返せます。

```erd example file=payments.erd
table payments {
  id      bigint   pk
  method  varchar  enum(
    CARD,
    BANK_TRANSFER,
  )
}
```

## コメント

`%%` から行末まではコメントです。詳しくは[名前とコメント](names.md)を参照してください。

## そのほかのテーブル

- [外部テーブル](external-tables.md)は、別のサービスや別のデータベースなど、ドキュメントの外にあるテーブルです。
- [監査テーブル](audit.md)は、`audit envers` によって生成されるテーブルです。
