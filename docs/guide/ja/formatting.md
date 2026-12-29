<!-- of aaba596d55fa -->
# フォーマット

resinの書式は1つだけです。`resin fmt` か、プレイグラウンドの「ソースをフォーマット」ボタンを使うと、ドキュメントがこの書式に整います。同じスキーマなら誰が書いても同じテキストになり、ファイルの差分には実際に変えた行だけが表れます。

```bash
npx resin fmt schema.erd
```

たとえば、次のドキュメントがあるとします。

```erd
%% Orders
service ordering "Order service" {
table orders {
id bigint pk
user_id bigint ~> users index as ix_user_id
status varchar enum(PENDING,PAID) %% more to come
total decimal(12, 2)
}
table order_items { id bigint pk
order_id bigint -> orders index }
}
external table users { id bigint pk }
```

フォーマットすると、次のようになります。

```erd
%% Orders
service ordering "Order service" {
  table orders {
    id       bigint         pk
    user_id  bigint         ~> users  index as ix_user_id
    status   varchar        enum(PENDING, PAID)  %% more to come
    total    decimal(12,2)
  }

  table order_items {
    id        bigint  pk
    order_id  bigint  -> orders  index
  }
}

external table users {
  id  bigint  pk
}
```

## 書式

- 1行に1つの文を書きます。1行で書いたテーブルは複数行に分かれます。
- インデントはブロックごとにスペース2つです。サービスの中のテーブルなら、カラムのインデントは4つになります。
- テーブルのカラムは縦にそろえます。名前と型は、それぞれテーブル内でいちばん長いものにスペース2つを加えた幅にそろえ、その後ろに修飾子をスペース2つの間隔で並べます。日本語やハングルのような全角文字は、等幅フォントのエディターと同じく2文字分と数えます。
- 語と語の間はスペース1つです。かっこの内側とドットの前後にはスペースを入れず、`(` は名前の直後に置きます。例は `varchar(32)`、`enum(PENDING, PAID)`、`unique(a, b)`、`-> sales.orders.id` です。型の引数では、`decimal(12,2)` のようにカンマの後ろにもスペースを入れません。
- 空行は連続させず、ブロックの先頭と末尾にも入れません。後ろに何かが続くテーブルとサービスの後には、空行を1つ入れます。カラムのまとまりを分ける空行は残します。
- コメントの位置は変えません。コメントだけの行はブロックのインデントに合わせ、文の後ろのコメントは文との間をスペース2つ空けます。
- 長い `enum(...)` のように複数行に分けて書いたリストは、改行を残します。

名前、文字列、バッククォートで囲んだ名前、コメントの内容は、書かれたまま変わりません。修飾子の順序も保たれます。変わるのは空白だけです。

## 保証

- フォーマットするのは、構文エラーのないドキュメントだけです。エラーのあるファイルは変更せず、エラーを表示します。
- フォーマットしても、ドキュメントの意味は変わりません。resinはファイルに書き込む前に結果をもう一度解析し、コメントも含めて元のソースと一致することを確認します。
- フォーマット済みのドキュメントをもう一度フォーマットしても、何も変わりません。

## CIで使う

`--check` を付けると、ファイルは変更しません。書式の整っていないファイルを表示し、該当するファイルがあれば終了ステータス1で終わります。

```bash
npx resin fmt --check schemas/*.erd
```

## プレイグラウンドで使う

エディターの上部にある「ソースをフォーマット」ボタンか、Shift + Alt + Fで、ドキュメントをフォーマットします。CtrlまたはCmd + Zを1回押せば元に戻ります。

## コードで使う

`format(source)` は `{ text, diagnostics }` を返します。`text` はフォーマットしたドキュメントです。構文エラーがあれば `null` になり、エラーは `diagnostics` に入ります。詳しくは[ライブラリ](library.md)を参照してください。
