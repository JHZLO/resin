<!-- of 194d2ff54cca -->
# enumと暗号化

カラムに入る値と、その保存方法を表す修飾子が1つずつあります。

## enum

`enum(...)` には、カラムに入る値を並べます。値は名前か数値で書きます。

```erd example file=orders.erd
table orders {
  id        bigint   pk
  status    varchar  enum(PENDING, PAID, CANCELED)
  priority  int      enum(0, 1, 2)
}
```

resinのenumは、実際のデータについての記述です。スキーマやそのコメントで裏付けられる値だけを書いてください。値の一覧は、プレイグラウンドのサイドパネルとカラムのカードに表示されます。図では、カラムに `ENUM` タグが付きます。

## 暗号化

`enc` は、カラムを暗号化して保存していることを表します。

```erd example file=members.erd
table members {
  id     bigint        pk
  name   varchar(100)  enc
  phone  varchar(20)?  enc  "Mobile number"
}
```

図では `ENC` タグが付きます。
