<!-- of e9cac182823f -->
# SQL 가져오기

이미 가지고 있는 스키마의 DDL로 ERD를 그릴 수 있습니다. resin이 SQL을 읽어 resin으로 옮겨 씁니다. `CREATE TABLE` 스크립트를 플레이그라운드에 붙여 넣거나, 명령줄에서 파일을 변환하세요. 반대로 resin을 DDL로 바꾸는 방법은 [SQL 만들기](generating-sql.md)에 있습니다.

## SQL에서 resin으로

다음과 같은 MySQL 스크립트가 있습니다.

```sql
CREATE TABLE users (
  id     bigint       NOT NULL AUTO_INCREMENT,
  email  varchar(255) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_email (email)
) COMMENT='People who sign in';

CREATE TABLE orders (
  id          bigint    NOT NULL AUTO_INCREMENT,
  user_id     bigint    NOT NULL COMMENT 'Who placed it',
  coupon_id   bigint,
  status      enum('PENDING','PAID','CANCELED') NOT NULL DEFAULT 'PENDING',
  memo        text,
  created_at  datetime  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_user_status (user_id, status),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_orders_coupon FOREIGN KEY (coupon_id) REFERENCES coupons (id)
) COMMENT='Customer orders';

CREATE VIEW paid_orders AS SELECT * FROM orders WHERE status = 'PAID';
```

resin은 이렇게 씁니다.

```erd example file=orders.erd "coupons는 스크립트에 없으므로 외부 테이블이 됩니다"
%% Skipped: 1 view

external table coupons {
  id  bigint  pk
}

table users "People who sign in" {
  id     bigint        pk
  email  varchar(255)  uk as uk_email
}

table orders "Customer orders" {
  id          bigint    pk
  user_id     bigint    -> users  "Who placed it"
  coupon_id   bigint?   -> coupons
  status      enum      enum(PENDING, PAID, CANCELED)
  memo        text?
  created_at  datetime
  index(user_id, status) as ix_user_status
}
```

SQL에서 `NOT NULL`이 없는 컬럼은 비어 있을 수 있으므로 `?`를 붙입니다. 컬럼 아래에 따로 적힌 키와 인덱스는 해당하는 컬럼으로 옮기고, 외래 키는 `->`로, 주석은 설명으로 바꿉니다. `AUTO_INCREMENT`와 `DEFAULT`는 다이어그램에 나타나지 않으므로 뺍니다. `coupons`는 참조만 있고 이 스크립트에서 만들지는 않습니다. 그래서 참조가 가리키는 컬럼 하나만 넣어 [외부 테이블](external-tables.md)로 선언합니다.

## 붙여 넣는 곳

[플레이그라운드](playground.md)에서는 편집기에 SQL을 붙여 넣으세요. 바로 resin으로 바뀝니다. 편집기 헤더 아래의 줄에 변환한 테이블의 수가 나오고, 여기에서 변환 중에 남긴 메모로 갈 수 있습니다. 편집기가 비어 있거나 예제를 고치지 않은 상태이면 문서 전체를 바꿉니다. 직접 쓴 문서이면 붙여 넣은 자리에 들어갑니다. 이때 이미 있는 테이블로 가는 참조는 외부 테이블을 추가하지 않고 그 테이블을 가리킵니다. 실행 취소(Ctrl 또는 Cmd + Z)를 한 번 하면 붙여 넣은 SQL이 그대로 돌아옵니다.

명령줄에서 `--from-sql`을 쓰면 resin은 표준 출력으로 나오고, 변환하지 못한 내용은 SQL의 줄 번호와 함께 표준 오류로 나옵니다.

```bash
npx resin schema.sql --from-sql > schema.erd
```

코드에서는 `fromSql(sql)`이 `{ source, notes, tables }`를 반환합니다. 실제 데이터베이스에서 스키마를 읽는 도구라면 `fromSchema(schema)`에 데이터로 넘겨도 됩니다. 변환 규칙은 같습니다. [라이브러리](library.md)를 참고하세요.

## 데이터베이스 종류

어떤 데이터베이스의 SQL인지 고르지 않아도 됩니다. MySQL과 MariaDB(`mysqldump` 파일 포함), PostgreSQL(`pg_dump`의 일반 텍스트 덤프 포함), SQLite, SQL Server(`GO`가 있는 스크립트), Oracle을 모두 같은 파서로 읽습니다. 이름을 감싸고 주석을 쓰는 방법이 서로 충돌하는 일이 드물기 때문입니다. 이름은 `"..."`, `` `...` ``, `[...]`로 감싼 것을 읽습니다. 주석은 `--` 뒤, `/* */` 안, 그리고 줄 맨 앞에 온 `#` 뒤를 읽습니다.

구문은 하나씩 읽으므로, 읽지 못한 구문이 있어도 그 구문만 빠집니다. 먼저 테이블을 모두 모은 다음 나머지 내용을 붙입니다. 그래서 덤프에서 키와 인덱스, 주석이 테이블보다 먼저 나오든 나중에 나오든 상관없습니다. 앞 구문에 세미콜론이 없어도 `CREATE`나 `ALTER`로 시작하는 줄은 새 구문으로 봅니다. 데이터베이스 도구에서 복사한 DDL을 읽을 때 도움이 됩니다.

닫지 않은 따옴표, 주석, 괄호가 있으면 여는 자리에 메모를 남깁니다. 그 앞에 있는 온전한 구문은 그대로 가져옵니다. 결과가 일부만 나왔을 때는 이 메모를 먼저 확인하세요.

## 무엇이 어떻게 바뀌나

| SQL | resin |
|---|---|
| `NOT NULL`이 있거나 기본 키에 속한 컬럼 | `?` 없음 |
| 둘 다 아닌 컬럼 | `?` |
| 컬럼이나 테이블에 쓰거나 `ALTER TABLE`로 추가한 `PRIMARY KEY` | 해당하는 컬럼마다 `pk` |
| 컬럼 하나의 `UNIQUE`, `UNIQUE KEY n (a)`, `CREATE UNIQUE INDEX n ON t (a)` | `a`에 `uk as n` |
| 여러 컬럼에 쓴 같은 구문 | `unique(a, b) as n` |
| `KEY n (a)`, `INDEX n (a)`, `CREATE INDEX n ON t (a)` | `a`에 `index as n` |
| 여러 컬럼에 쓴 같은 구문 | `index(a, b) as n` |
| `REFERENCES t (c)`나 `FOREIGN KEY (a) REFERENCES t (c)`. `ALTER TABLE`에 쓴 것도 포함 | `c`가 `t`의 기본 키이면 `-> t`, 아니면 `-> t.c` |
| `FOREIGN KEY (a, b) REFERENCES t (x, y)` | `foreign(a, b) -> t(x, y)`. 양쪽 컬럼의 순서와 제약 조건의 이름을 유지합니다 |
| SQL에서 만들지 않는 테이블로 가는 참조 | 참조가 가리키는 컬럼을 넣은 `external table` |
| MySQL의 `enum('A', 'B')` | 타입 `enum`에 `enum(A, B)` |
| PostgreSQL의 `CREATE TYPE s AS ENUM ('A', 'B')` | 타입 `s`에 `enum(A, B)` |
| `CHECK (c IN ('A', 'B'))`. pg_dump와 SQL Server가 쓰는 형태도 포함 | `enum(A, B)` |
| `COMMENT '...'`, `COMMENT='...'`, `COMMENT ON TABLE`과 `COLUMN`, SQL Server의 `MS_Description` | 설명 |
| `revinfo`와 `<table>_aud`(Hibernate Envers) | `<table>`에 `audit envers(...)` |

테이블이 둘 이상의 스키마에 나뉘어 있으면 스키마마다 같은 이름의 [서비스](services.md)를 만들어 테이블을 넣습니다. 데이터베이스 하나를 서비스별 스키마로 나누어 쓰는 일이 흔하기 때문입니다. 다이어그램에서는 스키마가 영역으로 보입니다. `public`처럼 스키마가 하나뿐이면 서비스를 만들지 않습니다. 스키마 사이의 외래 키는 SQL에 있는 대로 `->`로 쓰므로 resin이 경고합니다.

스키마를 적은 참조는 그 스키마만 봅니다. `sales.items`가 `stock.items`를 가리키는 일은 없습니다. 스키마를 적지 않은 참조는 먼저 참조하는 테이블의 스키마에서 찾습니다. 없으면 전체 테이블에서 이름이 맞는 테이블이 하나뿐일 때 그 테이블을 가리킵니다. 어느 테이블인지 정할 수 없으면 참조를 빼고 주석과 메모를 남깁니다. 큰따옴표로 감싼 이름은 대소문자를 구별하므로, PostgreSQL의 `"Users"`와 `users`는 다른 테이블입니다. 아무것도 감싸지 않은 이름과 백틱이나 대괄호로 감싼 이름은 대소문자를 구별하지 않습니다.

이름은 `CREATE TABLE`에 쓴 그대로 옮깁니다. resin에서 그냥 쓸 수 없는 이름은 `` `Order Details` ``처럼 백틱으로 감쌉니다. 두 스키마에 이름이 같은 테이블이 있으면 둘 다 `` `sales.items` ``처럼 스키마 이름을 붙입니다. 이름 안의 백틱과 줄바꿈은 밑줄로 바꿉니다. 다른 이름과 겹치면 뒤에 숫자를 붙입니다. 이름을 바꿀 때마다 메모에 남기고, 참조도 바뀐 이름을 따라갑니다.

## 타입

타입은 소문자 이름 하나와 숫자 인자로 바뀝니다.

| SQL | resin |
|---|---|
| `character varying(20)`, `double precision` | `varchar(20)`, `double` |
| `timestamp with time zone`, `timestamp without time zone` | `timestamptz`, `timestamp` |
| `serial`, `bigserial` | `integer`, `bigint` |
| `int(11)`, `bigint(20) unsigned` | `int`, `bigint`. 표시 폭과 `unsigned`가 있어도 같은 타입으로 봅니다 |
| `text[]` | `_text`. PostgreSQL이 배열 타입에 붙이는 이름입니다 |
| `nvarchar(max)`, `varchar2(30 byte)` | `nvarchar`, `varchar2(30)` |
| `public.order_status` | `order_status` |
| 타입이 없는 SQLite 컬럼 | `any` |

## 빠지는 것

DDL의 내용 중 다이어그램에 나타나지 않는 것은 뺍니다. 기본값, `AUTO_INCREMENT`와 identity, 값 목록이 아닌 `CHECK`, `ON DELETE`와 `ON UPDATE`, 콜레이션, 스토리지와 파티션 옵션, 시퀀스, 권한, 데이터입니다. 뷰, 트리거, 함수, 프로시저도 그리지 않습니다. 대신 몇 개를 뺐는지 맨 위에 주석으로 적습니다.

다이어그램에 보여야 하지만 아직 resin으로 쓸 수 없는 내용은 해당 테이블에 `%%` 주석으로 남기고, 메모에도 적습니다.

```erd
table order_items {
  order_id  bigint   pk  -> orders
  line      integer  pk
  shop_id   bigint?
  sku       text?
  %% Not converted: reference shop_id -> shops.code, shops has no column code
}

table orders {
  id  bigint  pk
}
```

대상을 찾을 수 없는 참조, `lower(email)` 같은 식에 건 인덱스, `WHERE deleted_at IS NULL` 같은 조건이 붙은 부분 유니크 인덱스가 여기에 해당합니다. 부분 유니크 인덱스는 일부 행에서만 유니크이므로 일반 인덱스로 그립니다. 여러 컬럼을 묶은 외래 키는 컬럼을 순서대로 짝지은 `foreign(...)` 관계 하나가 됩니다. 비어 있거나 백틱이나 줄바꿈이 들어간 enum 값은 쓸 수 없습니다. 이렇게 빠진 값은 모두 메모에 나옵니다.

## 논리 참조

`FOREIGN KEY` 없이 애플리케이션에서만 참조를 관리하는 스키마가 많습니다. 명령줄에서 `--infer-refs`를, 코드에서 `inferReferences: true`를 쓰면 컬럼 이름을 보고 이런 참조를 찾아 [논리 참조](references.md)(`~>`)로 씁니다.

외래 키가 없고 이름이 `<name>_id`나 `<name>Id`인 컬럼은 같은 이름의 테이블을 가리키는 것으로 봅니다. 테이블 이름은 단수형이든 복수형이든 됩니다. 단, 그 테이블의 기본 키가 타입이 같은 컬럼 하나여야 합니다. 예를 들어 `user_id`는 `users`를, `categoryId`는 `categories`를 가리킵니다. 앞에 붙은 한두 단어는 역할로 보므로 `buyer_user_id`도 `users`를 가리킵니다. 이름이 맞는 테이블이 여러 개이면 참조를 만들지 않고 메모에 이유를 남깁니다. 결과의 첫 줄에는 참조를 추론했다고 적습니다. 이름만 보고 짐작한 것이므로 따로 켜야만 동작합니다.
