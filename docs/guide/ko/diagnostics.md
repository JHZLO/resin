<!-- of d14b7fc222e2 -->
# 진단

모든 오류와 경고에는 줄 번호와 열 번호가 있고, 대부분 고치는 방법을 알려 주는 도움말이 붙습니다.

```text
schema.erd:8:27: error: referenced table `customer` is not in this document
  |
8 |   customer_id  bigint  -> customer
  |                           ^^^^^^^^
  = hint: declare it with `external table` if it lives outside this document
```

## 문제를 알리는 방식

- 파서는 오류가 난 줄을 건너뛰고 계속 읽습니다. 그래서 한 번 실행하면 여러 오류를 볼 수 있습니다.
- 문법 오류가 있으면 의미 검사는 하지 않습니다. 망가진 구문 트리를 검사하면 실제로는 없는 오류가 나오기 때문입니다.
- 오류가 하나라도 있으면 모델도 출력도 만들지 않습니다. 경고는 출력을 막지 않습니다.
- 메시지는 영어입니다. 플레이그라운드에서는 [페이지의 언어](playground.md#language)로 보여 줍니다.

## 오류

| 메시지 | 해결 방법 |
|---|---|
| ``referenced table `x` is not in this document`` | 테이블을 선언하세요. 문서 밖에 있는 테이블이면 `external table`로 선언합니다 |
| ``table `t` has no column `c` `` | 참조, 제약 조건, 감사 목록에 쓴 컬럼 이름을 확인하세요 |
| ``cannot pick a target column: the primary key of `t` is not a single column`` | `-> t.column`처럼 대상 컬럼을 적으세요 |
| ``primary key `c` cannot be nullable`` | 타입 뒤의 `?`를 지우세요 |
| `columns of an external table cannot hold references` | 이 관계를 그리려면 `table`로 선언하세요 |
| ``table `t` is declared twice``, ``column `c` appears twice in table `t` `` | 하나의 이름을 바꾸거나 지우세요 |
| ``name `n` is used twice in table `t` `` | 한 테이블 안에서 인덱스와 유니크의 이름은 서로 달라야 합니다 |
| ``column `c` has no type`` | 컬럼은 `id bigint pk`처럼 `name type` 순서로 씁니다 |
| `duplicate ...` | 한 컬럼에 같은 속성을 두 번 썼습니다. 하나를 지우세요 |
| ``unknown modifier `x` `` | 컬럼에는 `pk`, `uk`, `enc`, `enum`, `index`, `->`, `~>`와 설명을 쓸 수 있습니다 |
| `` `audit` cannot be used on an external table ``, `` `audit` needs a primary key `` | 문서 안의 테이블 중 기본 키가 있는 테이블만 감사할 수 있습니다 |
| ``unknown audit method `x` `` | 쓸 수 있는 방식은 `envers`뿐입니다 |
| `` `revinfo` clashes with a table that `audit` generates `` | 직접 쓴 테이블을 지우고 `audit`이 만들게 하거나, 이름을 바꾸세요 |
| `services cannot be nested` | 바깥 서비스를 닫은 뒤에 다른 서비스를 여세요 |
| ``expected `table` or `external table` in service `s`, found `x` `` | 서비스 안에는 테이블만 넣을 수 있습니다 |
| ``service `s` is missing its closing `}` ``, ``service `s` is declared twice`` | 서비스를 닫으세요. 서비스마다 이름은 달라야 합니다 |
| `` `group` is now `service` `` | `service name { ... }`으로 쓰세요. [버전 올리기](migrating.md)를 참고하세요 |
| `names with non-ASCII letters must be wrapped in backticks` | 이름을 백틱으로 감싸세요 |
| `unterminated string`, `unterminated backtick name` | 같은 줄에서 닫으세요 |

## 경고

| 메시지 | 의미 |
|---|---|
| ``type mismatch: `c` is int but `t.id` is bigint`` | 참조로 이은 두 컬럼의 타입이 다릅니다. 길이는 비교하지 않습니다 |
| `` `unique(...)` over a single column `` | 컬럼 속성 `uk`를 쓰세요. `index(...)`라면 `index`를 씁니다 |
| ``primary key `id` is always part of the audit table`` | `audit envers(...)` 목록에서 빼세요 |
| ``service `s` has no tables`` | 서비스에 테이블을 넣거나 서비스를 지우세요 |
| ``foreign key `t.c` crosses from service `a` into `b` `` | FOREIGN KEY는 두 서비스의 데이터를 묶어 버립니다. 논리 참조 `~>`로 쓰세요. [서비스](services.md)를 참고하세요 |

## 린트

[린트 규칙](lint.md)은 인덱스가 없는 참조 컬럼처럼, 컴파일은 되지만 실수일 가능성이 높은 스키마 설계를 알려 줍니다. 이것도 경고이고, 메시지 뒤에 `[ref-index]`처럼 규칙 이름이 붙습니다. 플레이그라운드는 내용이 바뀔 때마다 검사하고, 명령줄에서는 `--lint`를 쓰면 검사합니다.

## 플로우차트

플로우차트의 문제도 같은 형식으로 알려 줍니다. 오류와 경고의 목록은 [검사](flowcharts.md#checks)에 있습니다. `service`, `colors`, `layout` 블록을 닫는 `}`가 빠지면 파서는 한 번만 알리고, 블록 밖의 첫 구문부터 다시 읽습니다.

## 예전 문법

파서는 v0.1의 문법을 알아보고, ``index names go after `as` since v0.2``처럼 지금은 어떻게 쓰는지 알려 줍니다. [버전 올리기](migrating.md)를 참고하세요.

## 서비스 이름과 복합 참조

짧은 테이블 이름이 여러 테이블에 맞으면 대상 이름이 있는 자리에 ``referenced table `users` is ambiguous`` 오류가 나옵니다. `service.table.column`으로 어느 서비스의 테이블인지 적으세요.

복합 제약 조건은 다음과 같을 때 오류입니다. 두 목록의 컬럼 수가 다를 때, 컬럼이 두 개보다 적을 때, 같은 컬럼을 두 번 썼을 때, 테이블이나 컬럼이 없을 때, 외부 테이블에 제약 조건을 선언했을 때입니다. 컬럼 수가 다르면 `foreign key lists must have the same number of columns` 오류가 `foreign`의 자리에 나옵니다. 타입이 다르거나 외래 키가 서비스 경계를 넘는 것은 여기서도 경고입니다.
