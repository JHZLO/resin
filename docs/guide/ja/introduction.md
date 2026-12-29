<!-- of 037e7a89dc2a -->
# 紹介

resinは、ER図（ERD）と[フローチャート](#flowcharts)を書くための小さな言語です。DDLを読むときと同じ感覚でスキーマを書くと、resinが内容をチェックし、SVGの図にします。参照は、参照元のカラムから参照先のカラムまで、1本ずつ線で描かれます。

## 最初の図

```erd example file=first.erd "orders.user_idからusers.idへの外部キーと、NULL許容のmemo"
table users "Accounts" {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders "Customer orders" {
  id       bigint  pk
  user_id  bigint  -> users  "Who placed it"
  memo     text?
}
```

テーブルの中では、1行が1つのカラムです。名前、型の順に書き、その後ろにカラムの性質を続けます。`pk` と `uk` はキーです。`->` は外部キーで、テーブル名の後ろのカラムを省略すると主キーを指すので、ここでは `users.id` への参照になります。`memo` は `text?` と書いたのでNULL許容です。`?` のないカラムは、すべてNOT NULLになります。

## 事実はコメントではなく構文で書く

スキーマの図にはたいてい、NULLを許すかどうか、外部キーなのかアプリケーションだけが守る参照なのか、どんなインデックスがあるのかを書く場所がありません。そこで注釈として書き添えることになりますが、注釈が正しいかどうかは誰もチェックしません。

resinでは、どれも構文として書きます。`varchar?` はNULL許容、`~>` は論理参照、`index as idx_user_id` は名前を付けたインデックスです。存在しないテーブルを参照すると、行と列とヒントの付いたエラーになるので、書き間違いがそのまま残ることはありません。

> [!NOTE]
> スキーマの文法は1.0から安定しています。フローチャートは新しい機能なので、マイナーバージョンでも文法が変わることがあります。

## フローチャート

サービスにはスキーマのほかに、処理の流れがあります。たとえば、カートの準備ができてから注文の支払いが済むまでに何が起きるか、といった流れです。resinはこうしたフローも、専用のファイルから図にします。見た目もチェックの仕組みもスキーマと同じです。

```flow example file=checkout.flow "分岐から出る矢印には、どれにも答えが付いている"
start   cart    "Cart is ready"
choice  paid    "Payment accepted?"
end     thanks  "Show the receipt"
end     retry   "Ask for another card"

cart -> paid
paid -> thanks  "yes"
paid -> retry   "no"
```

`->` は次に起きることを、`~>` は完了を待たずに引き渡すことを表します。詳しくは[フローチャート](flowcharts.md)を参照してください。

## 次のステップ

- [クイックスタート](quick-start.md): resinをインストールして、コマンドラインから図を作ります。
- [カラムと型](columns.md): 型、NULL許容、カラムに付けられる修飾子を説明します。
- [参照](references.md): 外部キーと論理参照、そして両側の行が何対何で対応するかを説明します。
- [プレイグラウンド](https://jhzlo.github.io/resin/playground/): このサイトの例を、どれもブラウザーで試せます。
