<!-- of f6fc609f9c23 -->
# 린트

린트 규칙은 컴파일은 되지만 실수일 가능성이 높은 스키마 설계를 찾습니다. 인덱스가 없는 참조 컬럼, 기본 키가 없는 테이블, 어디에도 이어지지 않은 테이블, 이름은 같은데 타입이 다른 컬럼, 다른 인덱스와 겹치는 인덱스가 대상입니다. 지적은 규칙 이름이 붙은 경고이고, 지적이 있어도 그림은 그립니다.

## 실행하기

플레이그라운드는 내용이 바뀔 때마다 규칙을 검사합니다. 상태 표시줄에 지적의 개수가 나오고, 개수를 누르면 목록이 열립니다. 편집기에서는 지적마다 점선 밑줄이 표시됩니다([플레이그라운드](playground.md#lint) 참고). 명령줄에서 `--lint`를 쓰면 파일을 검사해서 문제만 출력하므로 CI 단계로 쓰기 좋습니다.

```bash
npx resin schema.erd --lint
```

```text
schema.erd:8:3: warning: reference column `user_id` has no index [ref-index]
  |
8 |   user_id  bigint  -> users
  |   ^^^^^^^
  = hint: add `index` to the column, or start a composite index with it

schema.erd:9:21: warning: the index on (`status`) is covered by `ix_status_id` (`status`, `id`) [dup-index]
  |
9 |   status   varchar  index
  |                     ^^^^^
  = hint: remove it; the wider index serves lookups on (`status`) too
```

오류나 지적이 있으면 종료 코드 1로, 없으면 0으로 끝납니다. 코드에서는 컴파일한 문서로 `lint(result.doc)`을 실행하세요. [라이브러리](library.md)를 참고하세요.

규칙은 오류가 없는 문서에서만 검사합니다. 참조가 어디를 가리키는지 모두 알아야 하기 때문입니다.

## ref-index

참조(`->`, `~>`)가 있는 컬럼에는 그 컬럼으로 시작하는 인덱스가 필요합니다. 부모와 자식을 조인하거나 부모를 삭제할 때 이 컬럼으로 자식을 찾습니다. 인덱스가 없으면 데이터베이스가 테이블 전체를 읽습니다. PostgreSQL은 외래 키에 이 인덱스를 자동으로 만들어 주지 않습니다.

```erd
table customers {
  id  bigint  pk
}

table orders {
  id           bigint  pk
  customer_id  bigint  -> customers
}
```

``reference column `customer_id` has no index``라는 경고가 나옵니다. 컬럼에 `index`를 붙이거나 그 컬럼으로 시작하는 복합 인덱스를 만드세요. 컬럼에 `uk`가 있을 때, 컬럼이 `index(...)`나 `unique(...)`의 첫 번째일 때, 기본 키의 첫 번째 컬럼일 때도 인덱스가 있는 것으로 봅니다.

## no-pk

문서 안의 테이블에는 기본 키가 있어야 합니다. 없으면 행을 서로 구별할 수 없고, 행을 복제하거나 감사하는 도구가 그 테이블을 받아 주지 않습니다. 외부 테이블은 검사하지 않습니다.

``table `audit_log` has no primary key``라는 경고가 나옵니다. 키가 되는 컬럼에 `pk`를 붙이세요.

## unrelated

테이블이 여러 개인 문서에서 다른 테이블과 참조로 이어지지 않은 테이블을 찾습니다. 참조를 빠뜨렸거나 다른 문서에 있어야 할 테이블인 경우가 많습니다. 카테고리 트리처럼 자기 자신만 가리키는 테이블도 이어지지 않은 것으로 봅니다. 아무도 가리키지 않는 외부 테이블도 알려 줍니다. 외부 테이블은 참조를 받으려고 선언하는 것이기 때문입니다.

``table `settings` has no references to or from other tables``나 ``external table `users` is not referenced``라는 경고가 나옵니다. 다른 테이블과 관계가 있다면 `->`나 `~>`로 이으세요.

## type-drift

이름이 같은 컬럼은 보통 같은 종류의 값을 담으므로 타입도 같아야 합니다. `user_id`가 대부분의 테이블에서 `bigint`인데 한 테이블에서만 `int`이면 그 컬럼을 알려 줍니다.

```erd
table orders {
  id       bigint  pk
  user_id  bigint
}

table carts {
  id       bigint  pk
  user_id  bigint
}

table reviews {
  id       bigint  pk
  user_id  int
}
```

``column `user_id` is int here but bigint in `orders`, `carts` ``라는 경고가 나옵니다. 가장 많은 컬럼이 쓰는 타입을 기준으로 삼습니다. 타입 인자는 비교하지 않으므로 `varchar(20)`과 `varchar(40)`은 같은 타입입니다. 참조에서 이미 타입이 다르다는 경고가 나온 컬럼은 건너뜁니다. 같은 문제를 두 번 알리지 않기 위해서입니다.

## dup-index

어떤 인덱스의 컬럼이 다른 인덱스의 앞부분과 같으면, 더 넓은 인덱스가 같은 조회를 모두 처리합니다. 게다가 인덱스가 하나 늘 때마다 쓰기는 느려집니다.

```erd
table orders {
  id          bigint    pk
  status      varchar   index
  created_at  datetime
  index(status, created_at) as ix_status_time
}
```

``the index on (`status`) is covered by `ix_status_time` (`status`, `created_at`)``라는 경고가 나옵니다. 좁은 인덱스를 지우세요. 컬럼이 똑같은 인덱스가 둘이면 뒤에 있는 인덱스에서 한 번만 알립니다. 기본 키와 컬럼이 똑같은 `uk`나 `unique(...)`는 기본 키와 중복이라고 알립니다.

## 규칙 모아 보기

| 규칙 | 찾는 것 |
|---|---|
| `ref-index` | 그 컬럼으로 시작하는 인덱스가 없는 참조 컬럼 |
| `no-pk` | 기본 키가 없는 테이블 |
| `unrelated` | 다른 테이블과 참조로 이어지지 않은 테이블 |
| `type-drift` | 이름이 같은 다른 컬럼과 타입이 다른 컬럼 |
| `dup-index` | 다른 인덱스에 포함되는 인덱스, 기본 키와 중복되는 유니크 제약 조건 |

## 플로우차트

플로우차트에는 린트 규칙이 따로 있고, 똑같이 `--lint`로 검사합니다. 나가는 길이 둘보다 적거나 답을 쓰지 않은 `choice`, 들어오는 화살표가 없는 도형, 나가는 화살표가 없는 단계, 뜻만 적고 어느 도형에도 쓰지 않은 색을 찾습니다. [현재와 변경 후](flowcharts.md#as-is-and-to-be)를 담은 플로우차트는 두 흐름으로 나눠 검사합니다. [플로우차트](flowcharts.md#lint-rules)를 참고하세요.

## 복합 참조

복합 참조에는 참조하는 컬럼들이 같은 순서로 맨 앞에 오는 인덱스나 유니크 키, 기본 키가 필요합니다. `ref-index` 경고는 제약 조건 전체를 가리킵니다. 테이블이 다른 테이블과 이어졌는지 볼 때는 복합 관계도 셉니다.
