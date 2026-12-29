<!-- of 6753041f08fa -->
# カラムと型

カラムはSQLのDDLと同じように、名前、型の順に書きます。その後ろに、キーや制約などの性質を好きな順序で続けます。

```erd example file=products.erd
table products "Catalog" {
  id      bigint         pk
  sku     varchar(32)    uk as uk_products_sku
  name    varchar(200)   "Shown to customers"
  price   decimal(12,2)
  status  varchar        enum(ACTIVE, HIDDEN)  index
  note    text?
}
```

## 型

型には、`bigint`、`varchar(32)`、`decimal(12,2)` のように、データベースでの型名を書きます。引数があれば付けますが、省略しても構いません。resinは型を書かれたとおりに扱い、実際のデータベースにある型かどうかは確認しません。

型の直後に `?` を付けると、カラムはNULL許容になります。詳しくは[NULL許容](nullability.md)を参照してください。

## 修飾子

| 修飾子 | 意味 |
|---|---|
| `pk` | 主キー。詳しくは[キー](keys.md) |
| `uk`、`uk as name` | ユニーク |
| `index`、`index as name` | このカラムから始まるインデックス。詳しくは[インデックス](indexes.md) |
| `enum(A, B)` | カラムに入る値の一覧。詳しくは[enumと暗号化](enums-and-encryption.md) |
| `enc` | 暗号化して保存 |
| `-> table.column` | 外部キー。詳しくは[参照](references.md) |
| `~> table.column` | 論理参照 |
| `"..."` | 人が読むための説明 |

1つのカラムに同じ修飾子を2回書くとエラーになります。

## 事実は説明ではなく修飾子で書く

説明は人が読むためのものです。修飾子で書けることは、修飾子で書いてください。`"indexed"` と説明する代わりに `index`、`"refers to users"` の代わりに `~> users` と書きます。構文で書いた事実はチェックされて図に表れますが、説明に書いた事実はどちらの対象にもなりません。
