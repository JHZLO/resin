<!-- of 64bc4a52dacb -->
# 監査テーブル

テーブルの閉じ波かっこの後ろに `audit envers(...)` と書くと、Hibernate Enversがそのテーブルに対して作る監査テーブルを宣言できます。

```erd example file=orders.erd "標準では折りたたまれ、監査の対象にはENVERSタグが付きます"
table orders {
  id          bigint    pk
  user_id     bigint
  status      varchar   enum(PENDING, PAID, CANCELED)
  created_at  datetime
  updated_at  datetime
} audit envers(user_id, status)
```

## 生成されるもの

- `orders_aud` には、主キー、`rev`、`revtype` と、かっこ内に並べたカラムが入ります。
- カラムを並べずに `audit envers` とだけ書くと、主キー、`created_at`、`updated_at` を除くすべてのカラムが監査の対象になります。
- 監査するテーブルが1つでもあれば `revinfo` テーブルが生成され、すべての `*_aud` テーブルとリレーションで結ばれます。

`revinfo` と `<table>_aud` はresinが生成するので、自分で宣言するとエラーになります。`audit` には主キーが必要です。また、外部テーブルは監査できません。指定できる方式は、今のところ `envers` だけです。

## 図での表示

標準では、監査テーブルは対象テーブルの `ENVERS` タグに折りたたまれます。`revinfo` と `*_aud` テーブルを描くには、[コマンドライン](cli.md)で `--expand-audit` を指定します。プレイグラウンドでは、対象テーブルのサイドパネルからどちらかを開きます。
