<!-- of 1e4598e0c54d -->
# クイックスタート

いちばん手軽にresinを試せるのは[プレイグラウンド](https://jhzlo.github.io/resin/playground/)です。ブラウザーで動くので、インストールは要りません。このページでは、リポジトリで管理しているスキーマのために、手元の環境にresinを用意する方法を説明します。

## インストール

スキーマを置いているプロジェクトに、npmから `@jhzlo/resin` をインストールします。Node 22.18以降が必要です。図を描くには、配置を計算する[elkjs](https://github.com/kieler/elkjs)も一緒にインストールします。

```bash
npm install --save-dev @jhzlo/resin elkjs
```

これでプロジェクトに `resin` コマンドが入り、`npx resin` で実行できます。必ず先にインストールしてください。インストールしていないプロジェクトで `npx resin` を実行すると、同じ名前の無関係なnpmパッケージが取得されます。コードからresinを使うための[ライブラリ](library.md)も、同じパッケージに入っています。

## ファイルを図にする

スキーマを `shop.erd` として保存します。

```erd example file=shop.erd
table customers {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders {
  id           bigint    pk
  customer_id  bigint    -> customers
  placed_at    datetime
}
```

続いて図を描きます。resinはSVGを標準出力に書き出します。

```bash
npx resin shop.erd > shop.svg
npx resin shop.erd --look dark > shop.dark.svg
```

指定がなければSVGの背景は透明で、線と文字の色は見る人のライト/ダーク設定に合わせて変わります。すべてのオプションは[コマンドライン](cli.md)にあります。

## 間違いがあるとき

存在しないテーブルを参照してしまったとします。

```erd invalid
table orders {
  id           bigint    pk
  customer_id  bigint    -> customer
  placed_at    datetime
}
```

resinはコンパイラーと同じ形式でエラーを報告します。行と列、該当箇所を指す印が付き、ほとんどの場合はヒントも出ます。

```text
shop.erd:3:29: error: referenced table `customer` is not in this document
  |
3 |   customer_id  bigint    -> customer
  |                             ^^^^^^^^
  = hint: declare it with `external table` if it lives outside this document
```

エラーが見つかっても最後まで読み進めるので、1回の実行で複数のエラーがわかります。エラーが1つでもあれば図は出力されず、終了コードは1になります。メッセージの一覧は[診断](diagnostics.md)にあります。
