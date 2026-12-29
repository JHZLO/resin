<!-- of 08ceef095674 -->
# 文法

resin v0.2の文法です。言語の正式な定義はリポジトリの[仕様書](https://github.com/JHZLO/resin/blob/main/docs/SPEC.md)にあり、このページではその文法を1画面にまとめています。フローチャートは別の言語で、[独自の文法](flowcharts.md#grammar)があります。

## 字句構造

| 要素 | 形式 | 補足 |
|---|---|---|
| 識別子 | `[A-Za-z_][A-Za-z0-9_]*` | テーブル、カラム、型、名前、enumの値 |
| バッククォート識別子 | `` `...` `` | バッククォートと改行以外の任意の文字。キーワードにはならない |
| 数値 | `[0-9]+` | 型の引数とenumの値でのみ使用 |
| 文字列 | `"..."` | エスケープは `\"` と `\\` の2つ。同じ行で閉じる |
| コメント | `%%` から行末まで | |
| 区切り記号 | `{ } ( ) , . ?` | |
| 参照の矢印 | `->` `~>` | 外部キー、論理参照 |
| 改行 | `\n` | 文の終わり。かっこ内では無視 |

キーワードの `service`、`table`、`external`、`pk`、`uk`、`enc`、`enum`、`index`、`unique`、`foreign`、`as`、`audit` は予約語ではありません。キーワードかどうかは、書かれた位置で決まります。

## 構文

```ebnf
document    = { NL | service | table } EOF ;
service     = "service" name [ STRING ] "{" { table | NL } "}" ( NL | EOF ) ;
table       = [ "external" ] "table" name [ STRING ] "{" { member | NL } "}" [ audit ] ( NL | EOF ) ;
member      = constraint | foreign | column ;

column      = name type { modifier } ( NL | "}" ) ;   (* "}" is not consumed, for one-line tables *)
type        = IDENT [ "(" NUMBER { "," NUMBER } ")" ] [ "?" ] ;
modifier    = "pk" | "enc"
            | "uk" [ "as" name ]
            | "index" [ "as" name ]
            | "enum" values
            | ( "->" | "~>" ) name [ "." name [ "." name ] ]
            | STRING ;

constraint  = ( "unique" | "index" ) list [ "as" name ] ;  (* only when "(" directly follows the keyword *)
foreign     = "foreign" list ( "->" | "~>" ) name [ "." name ] list [ "as" name ] ;
audit       = "audit" IDENT [ list ] ;
list        = "(" [ name { "," name } [ "," ] ] ")" ;
values      = "(" [ value { "," value } [ "," ] ] ")" ;
value       = name | NUMBER ;
name        = IDENT | QUOTED ;
```

## すべての構文を使った例

```erd example file=orders.erd "この言語のすべての構文"
%% Orders
service accounts "Accounts service" {
  external table users "People who sign in" {
    id  bigint  pk
  }
}

table orders "Customer orders" {
  id          bigint       pk
  user_id     bigint       ~> users  "Customer"  index as idx_user_id
  order_no    varchar(32)  uk as uk_order_no  "Order number"
  buyer_name  varchar?     enc  "Buyer name"
  status      varchar      enum(PENDING, PAID, CANCELED)  index as idx_status
  created_at  datetime
  updated_at  datetime
} audit envers(user_id, status)

external table offers "Products in the catalog service" {
  product_id  bigint  pk
  seller_id   bigint  pk
}

table order_items "Order lines" {
  id          bigint    pk
  order_id    bigint    -> orders.id
  product_id  bigint
  seller_id   bigint
  quantity    int
  created_at  datetime
  foreign(product_id, seller_id) ~> offers(product_id, seller_id)
  unique(order_id, product_id) as uk_order_product
  index(product_id, seller_id)
}
```
