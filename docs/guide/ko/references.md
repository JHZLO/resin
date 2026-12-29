<!-- of 25663b3cd317 -->
# 참조

참조는 값을 담는 컬럼에 씁니다. `->`는 데이터베이스가 강제하는 외래 키이고, `~>`는 애플리케이션에서만 관리하는 참조입니다. resin은 둘 다 그 컬럼에서 대상 컬럼까지 선을 그리고, 양쪽에 행이 몇 개씩 올 수 있는지 계산합니다.

## 외래 키와 논리 참조

```erd example file=orders.erd "외래 키는 실선, 다른 서비스를 가리키는 논리 참조는 점선"
external table users "Accounts service" {
  id  bigint  pk
}

table orders "Customer orders" {
  id       bigint  pk
  user_id  bigint  ~> users  "Customer"
}

table order_items "Order lines" {
  id        bigint  pk
  order_id  bigint  -> orders.id
}
```

`order_items.order_id`에는 데이터베이스의 `FOREIGN KEY` 제약 조건이 있으므로 `->`를 쓰고 실선으로 그립니다. `orders.user_id`는 다른 서비스를 가리켜서 제약 조건을 걸 수 없습니다. 이럴 때는 `~>`를 쓰고 점선으로 그립니다. 다른 서비스가 관리하는 테이블은 [외부 테이블](external-tables.md)로 선언하고, 참조할 컬럼만 적습니다.

| 화살표 | 의미 | 그리는 방법 |
|---|---|---|
| `->` | 외래 키: 데이터베이스에 제약 조건이 있습니다 | 실선 |
| `~>` | 논리 참조: 애플리케이션이 관리하고 데이터베이스는 검사하지 않습니다 | 점선 |

## 대상 컬럼

`-> orders.id`는 대상 컬럼까지 적은 참조입니다. 컬럼을 생략하면 대상 테이블의 기본 키를 가리킵니다. 이때 기본 키는 컬럼 하나로 되어 있어야 합니다. 대상은 같은 문서에 있는 테이블이나 외부 테이블이어야 합니다.

> [!TIP]
> `bigint`와 `int`처럼 두 컬럼의 타입이 다르면 resin이 경고합니다. `varchar(32)` 같은 길이는 비교하지 않습니다. 외래 키에서는 길이가 서로 다른 경우가 많기 때문입니다.

## 일대일과 일대다

```erd example file=payments.erd "order_id가 유니크라서 주문 하나에 결제는 최대 하나입니다. payments 쪽 끝에 막대와 1이 붙습니다"
table orders {
  id  bigint  pk
}

table payments "Payments" {
  id        bigint  pk
  order_id  bigint  uk  -> orders  "One payment per order"
}
```

참조는 기본적으로 일대다입니다. 참조하는 컬럼이 유니크일 때만 일대일이 됩니다. 컬럼에 `uk`가 있거나 그 컬럼 혼자 테이블의 기본 키이면 부모 하나에 자식이 최대 하나이기 때문입니다. 다이어그램에서는 참조하는 쪽 끝에 까마귀발과 `N`, 또는 막대와 `1`을 붙입니다.

## 부모가 없을 수 있는 참조

```erd example file=checkout.erd "payer_id가 NULL을 허용하므로 결제한 사람이 없을 수 있습니다. users 쪽 끝에 고리와 0..1이 붙습니다"
table users {
  id  bigint  pk
}

table payments {
  id        bigint   pk
  payer_id  bigint?  ~> users  "Empty for guest checkout"
}
```

참조하는 컬럼이 NOT NULL이면 모든 행에 부모가 정확히 하나씩 있습니다. `?`를 붙여 NULL을 허용하면 부모가 없거나 하나입니다. 다이어그램에서 NOT NULL 참조는 참조되는 쪽 끝에 막대 두 개와 `1`이 붙습니다. NULL을 허용하는 참조는 컬럼의 행에 `NULL`이 표시되고, 참조되는 쪽 끝에 막대, 고리, `0..1`이 붙습니다.

## 복합 참조

```erd example file=composite.erd "tenant_id와 product_id가 함께 외래 키 하나를 이룹니다"
table products {
  tenant_id  bigint  pk
  id         bigint  pk
}

table order_items {
  id          bigint  pk
  tenant_id   bigint
  product_id  bigint
  foreign(tenant_id, product_id) -> products(tenant_id, id) as fk_product
  index(tenant_id, product_id)
}
```

두 목록의 컬럼은 순서대로 짝을 이룹니다. 위에서는 `tenant_id`가 `tenant_id`를, `product_id`가 `id`를 참조합니다. 제약 조건도 하나이고 모델의 관계도 하나입니다. 각 목록에는 서로 다른 컬럼이 두 개 이상 있어야 하고, 두 목록의 컬럼 수는 같아야 합니다. 복합 논리 참조에는 `~>`를 씁니다. 다른 서비스의 테이블은 `foreign(a, b) ~> service.target(x, y)`로 가리킵니다.

다이어그램에는 짝을 이룬 컬럼마다 연결선을 그립니다. 그중 컬럼 하나를 선택하면 같은 제약 조건의 모든 쌍을 강조합니다. 옆 패널에서는 제약 조건을 참조 하나로 보여 줍니다. 참조하는 컬럼 전체가 기본 키나 유니크 키이면 복합 관계는 일대일입니다. 참조하는 컬럼 중 하나라도 NULL을 허용하면 부모가 없을 수 있습니다.
