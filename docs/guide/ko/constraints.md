<!-- of 9b5cc841fa22 -->
# 테이블 제약 조건

여러 컬럼에 걸친 제약 조건은 테이블 블록 안에 따로 한 줄로 씁니다.

```erd example file=order_items.erd
table orders {
  id  bigint  pk
}

table order_items {
  id          bigint  pk
  order_id    bigint  -> orders
  product_id  bigint
  unique(order_id, product_id) as uk_order_product
  index(product_id, order_id)
}
```

| 제약 조건 | 의미 |
|---|---|
| `unique(a, b)`, `unique(a, b) as name` | 복합 UNIQUE |
| `index(a, b)`, `index(a, b) as name` | 복합 인덱스 |
| `foreign(a, b) -> t(x, y)`, `foreign(a, b) -> t(x, y) as name` | [복합 참조](references.md#composite-references). 외래 키이고, `~>`를 쓰면 논리 참조입니다 |

목록에 적은 컬럼은 모두 그 테이블에 있어야 합니다. 컬럼이 하나뿐이면 컬럼 속성인 `uk`, `index`, `->`를 쓰세요. 컬럼을 하나만 적으면 `unique`와 `index`는 경고가 나오고, `foreign`은 오류가 나옵니다.

## 이름이 index인 컬럼

키워드 바로 뒤에 `(`가 올 때만 제약 조건으로 읽습니다. 그래서 `index int`는 이름이 `index`인 컬럼이고, `index(a, b)`는 제약 조건입니다.

```erd
table jobs {
  id     bigint  pk
  index  int     "Position in the queue"
}
```

resin의 키워드는 예약어가 아닙니다. [이름과 주석](names.md)을 참고하세요.
