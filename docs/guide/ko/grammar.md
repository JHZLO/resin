<!-- of 08ceef095674 -->
# 문법

resin v0.2의 문법을 한 화면에 모았습니다. 언어를 정의하는 문서는 저장소에 있는 [명세](https://github.com/JHZLO/resin/blob/main/docs/SPEC.md)입니다. 플로우차트는 별개의 언어이고 [문법도 따로](flowcharts.md#grammar) 있습니다.

## 어휘 구조

| 요소 | 형태 | 설명 |
|---|---|---|
| 식별자 | `[A-Za-z_][A-Za-z0-9_]*` | 테이블, 컬럼, 타입, 이름, enum 값 |
| 백틱 식별자 | `` `...` `` | 백틱과 줄바꿈을 뺀 모든 문자. 키워드가 되지 않습니다 |
| 숫자 | `[0-9]+` | 타입 인자와 enum 값에만 씁니다 |
| 문자열 | `"..."` | 이스케이프는 `\"`와 `\\` 두 가지입니다. 시작한 줄에서 끝나야 합니다 |
| 주석 | `%%`부터 줄 끝까지 | |
| 문장 부호 | `{ } ( ) , . ?` | |
| 참조 화살표 | `->` `~>` | 외래 키, 논리 참조 |
| 줄바꿈 | `\n` | 구문을 끝냅니다. 괄호 안에서는 무시합니다 |

키워드는 `service`, `table`, `external`, `pk`, `uk`, `enc`, `enum`, `index`, `unique`, `foreign`, `as`, `audit`입니다. 예약어가 아니므로 쓰인 위치에 따라 키워드인지 이름인지 정해집니다.

## 구문 규칙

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

## 한눈에 보는 예제

```erd example file=orders.erd "언어의 모든 구성 요소"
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
