<!-- of 295700b1e8d7 -->
# サービス

resinは、複数のサービスに分かれたスキーマを書くために作られています。各サービスは自分のテーブルを持ち、専用のデータベースに置きます。そのため、サービスをまたぐ参照を外部キーにはできません。`service` ブロックで各サービスが持つテーブルを示すと、図ではサービスがテーブルを囲む領域として描かれます。`->` がサービスの境界を越えていれば、resinが警告します。

```erd example file=orders.erd "2つのサービス。注文サービスのテーブルと、アカウントサービスが持つユーザーテーブル"
service accounts "Accounts service" {
  external table users {
    id  bigint  pk
  }
}

service ordering "Order service" {
  table orders {
    id       bigint  pk
    user_id  bigint  ~> users  index
  }

  table order_items {
    id        bigint  pk
    order_id  bigint  -> orders  index
  }
}

table shipments {
  id        bigint  pk
  order_id  bigint  ~> orders  index
}
```

## サービスの書き方

`service name "description" { ... }` の中に書けるのは、`table` ブロックと `external table` ブロックだけです。二重引用符で囲む説明は人が読むためのもので、省略できます。サービスの中に書いたテーブルはそのサービスに属し、外に書いたテーブルはどのサービスにも属しません。サービスが1つだけのドキュメントなら、`service` を使わなくても構いません。

ドキュメントで扱うサービスのテーブルは、それぞれのサービスのブロックに書きます。[外部テーブル](external-tables.md)は、ドキュメントで扱わないサービスのテーブルです。そのサービスの名前を付けたブロックに入れると、サービスの境界が図に表れます。

## サービス間の参照

サービスの中では、データベースの実態に合わせて参照を書きます。外部キーなら `->`、アプリケーションが守る参照なら `~>` です。サービスの間にはデータベースの制約がないので、参照は `~>` で書きます。あるサービスのテーブルから別のサービスのテーブルへ `->` を書くと、警告が出ます。たとえば `orders.erd` が次の内容だとします。

```erd
service accounts {
  table users {
    id  bigint  pk
  }
}

service ordering {
  table orders {
    id       bigint  pk
    user_id  bigint  -> users  index
  }
}
```

```text
orders.erd:10:22: warning: foreign key `orders.user_id` crosses from service `ordering` into `accounts`
   |
10 |     user_id  bigint  -> users  index
   |                      ^^
   = hint: a FOREIGN KEY ties the data of two services together; write `~>` for a logical reference
```

参照元か参照先のどちらかがサービスに属していなければ、このチェックは行われません。

## 規則

- サービスは入れ子にできません。テーブルが属せるサービスは1つだけです。
- サービス名はドキュメント内で重複できません。テーブルと同じ名前を付けることはできます。
- テーブル名は、同じサービスの中では重複できません。サービスに属さないテーブルの名前は、サービスの中の名前とは別に扱われます。
- サービス名を付けない参照は、まず同じサービスの中のテーブルを探します。なければ、ほかの場所で名前の一致するテーブルを探し、1つだけならそのテーブルを指します。複数あるときは、`service.table.column` と書きます。
- テーブルのないサービスには警告が出ます。
- 監査テーブルを描くと、`<table>_aud` は元のテーブルと同じサービスに入り、`revinfo` はどのサービスにも入りません。

## 図での表示

サービスは、淡く塗られ、均一な線で縁取られた領域になり、左上に名前と説明が付きます。同じサービスのテーブルはまとめて配置されます。接続線は、サービスの間でもサービスの中と同じように引かれます。どのルックでも、サービスに特別な色は使わず、文字と同じ色の濃淡で描かれます。

サービス同士の依存関係を見るには、サービスを折りたたみます。`resin --services` を使うか、プレイグラウンドの表示オプションで「サービス」を選ぶと、各サービスが1枚のカードになり、テーブルが1行ずつ並びます。サービスの中の参照は、カードの下部に件数で示されます。サービスの外への参照は、参照元のテーブルの行から参照先のテーブルの行へ引かれます（`--down` ではカード同士をつなぎます）。詳しくは[SVG](svg.md#services)を参照してください。

[プレイグラウンド](playground.md#services)で、領域や折りたたんだカードにあるサービス名を押すと、サイドパネルが開き、そのサービスが持つテーブル、依存先、依存元を確認できます。パネルの「このサービスだけ」は、そのサービスのテーブルを描き、つながりのあるサービスを折りたたんで周りに置きます。テーブルのパネルには、所属するサービスがリンク付きで表示されます。

2つ以上のスキーマのテーブルを含む[SQLを取り込む](sql.md)と、resinはスキーマごとに同じ名前のサービスを作り、その中にテーブルを書きます。

## 別のサービスにある同名のテーブル

```erd example file=service-names.erd "どちらのサービスもusersテーブルを持っています"
service accounts {
  table users {
    id  bigint  pk
  }
}

service billing {
  table users {
    id  bigint  pk
  }

  table invoices {
    id          bigint  pk
    owner_id    bigint  -> users
    account_id  bigint  ~> accounts.users.id
  }
}
```

`owner_id` は `billing.users` を指します。`account_id` では、参照先を `accounts.users` と明示しています。モデルと図のデータでは、サービス名の付いた名前が識別子になります。カードの見出しは `users` のままです。`a.b` のように `.` を含めてバッククォートで囲んだ名前は、サービス `a` のテーブル `b` とは別のものとして扱われます。
