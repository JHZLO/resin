<!-- of c8c0556a197f -->
# 인덱스

컬럼에 `index`를 쓰면 그 컬럼으로 시작하는 인덱스를 선언합니다. `index as name`으로 이름을 붙일 수 있습니다.

```erd example file=orders.erd
table orders {
  id          bigint    pk
  user_id     bigint    index as idx_orders_user
  status      varchar   index
  created_at  datetime
  index(created_at, status) as idx_orders_time_status
}
```

## 단일 인덱스와 복합 인덱스

`index`는 이 컬럼이 첫 번째인 인덱스를 뜻합니다. 이름을 모르면 `as`를 생략하세요. 여러 컬럼을 묶은 인덱스는 [테이블 제약 조건](constraints.md) `index(a, b)`로 쓰고, 뒤에 `as name`을 붙일 수 있습니다. 컬럼이 하나뿐인 `index(a)`를 쓰면 resin이 경고하고, 컬럼 속성을 쓰라는 도움말을 보여 줍니다.

어떤 인덱스의 컬럼이 다른 인덱스의 앞부분과 같으면 그 인덱스는 필요 없습니다. 예를 들어 `index(status, created_at)`이 있으면 `status`의 `index`가 하는 일을 이미 다 할 수 있습니다. 이런 인덱스는 [린트](lint.md)가 알려 줍니다. 참조 컬럼으로 시작하는 인덱스가 없을 때도 알려 줍니다.

## 이름

인덱스와 유니크 제약 조건의 이름은 보여 주기만 하고, 데이터베이스에 있는 이름인지는 검사하지 않습니다. 다만 한 테이블에서 같은 이름을 두 번 쓰면 무엇을 가리키는지 알 수 없으므로 오류입니다.

## 다이어그램에서

인덱스가 있는 컬럼은 이름 뒤에 `IX` 태그가 붙고, 복합 인덱스는 카드 아래쪽에 나옵니다. 플레이그라운드의 옆 패널에서는 테이블의 모든 인덱스를 이름, 컬럼과 함께 볼 수 있습니다.
