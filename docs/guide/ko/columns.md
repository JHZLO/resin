<!-- of 6753041f08fa -->
# 컬럼과 타입

컬럼은 SQL DDL처럼 이름을 먼저 쓰고 타입을 씁니다. 그 뒤에 컬럼의 속성을 붙이는데, 속성의 순서는 상관없습니다.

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

## 타입

타입에는 `bigint`, `varchar(32)`, `decimal(12,2)`처럼 데이터베이스에서 쓰는 타입 이름을 적습니다. 인자가 있으면 함께 적고, 생략해도 됩니다. resin은 타입을 적은 그대로 두고, 데이터베이스에 있는 타입인지는 검사하지 않습니다.

타입 바로 뒤에 `?`를 붙이면 NULL을 허용하는 컬럼이 됩니다. [NULL 허용 여부](nullability.md)를 참고하세요.

## 속성

| 속성 | 의미 |
|---|---|
| `pk` | 기본 키. [키](keys.md) 참고 |
| `uk`, `uk as name` | 유니크 |
| `index`, `index as name` | 이 컬럼으로 시작하는 인덱스. [인덱스](indexes.md) 참고 |
| `enum(A, B)` | 컬럼에 들어갈 수 있는 값. [enum과 암호화](enums-and-encryption.md) 참고 |
| `enc` | 암호화해서 저장 |
| `-> table.column` | 외래 키. [참조](references.md) 참고 |
| `~> table.column` | 논리 참조 |
| `"..."` | 사람이 읽는 설명 |

한 컬럼에 같은 속성을 두 번 쓰면 오류입니다.

## 사실은 설명이 아니라 속성으로

설명은 사람이 읽는 글입니다. 속성으로 쓸 수 있는 내용은 속성으로 쓰세요. `"indexed"` 대신 `index`를, `"refers to users"` 대신 `~> users`를 씁니다. 속성으로 쓴 사실은 resin이 검사하고 그림에도 나타냅니다. 설명에 쓴 사실은 검사하지 않고 글로만 보여 줍니다.
