<!-- of 295700b1e8d7 -->
# 서비스

resin은 여러 서비스로 나뉜 스키마를 그리려고 만든 언어입니다. 서비스는 자기 테이블을 소유하고 자기 데이터베이스에 보관합니다. 그래서 한 서비스에서 다른 서비스로 가는 참조는 외래 키가 될 수 없습니다. `service`로 각 서비스가 소유한 테이블을 적으면, 다이어그램은 그 테이블을 영역으로 둘러쌉니다. 한 서비스에서 다른 서비스로 `->`를 쓰면 resin이 경고합니다.

```erd example file=orders.erd "서비스 두 개: 주문 서비스의 테이블과, 계정 서비스가 소유한 사용자 테이블"
service accounts "Accounts service" {
  external table users {
    id  bigint  pk
  }
}

service ordering "Order service" {
  table orders {
    id       bigint  pk
    user_id  bigint  ~> users  index
  }

  table order_items {
    id        bigint  pk
    order_id  bigint  -> orders  index
  }
}

table shipments {
  id        bigint  pk
  order_id  bigint  ~> orders  index
}
```

## 서비스 쓰기

`service name "description" { ... }` 안에는 `table`과 `external table` 블록만 넣을 수 있습니다. 큰따옴표로 감싼 설명은 사람이 읽는 글이고 생략해도 됩니다. 서비스 안에 쓴 테이블은 그 서비스에 속합니다. 서비스 밖에 쓴 테이블은 어느 서비스에도 속하지 않습니다. 서비스 하나만 다루는 문서라면 이렇게 `service` 없이 쓰면 됩니다.

문서에서 다루는 서비스의 테이블은 각 서비스의 블록에 씁니다. [외부 테이블](external-tables.md)은 문서에서 다루지 않는 서비스의 테이블입니다. 그 서비스의 이름으로 블록을 만들어 넣으면 다이어그램에서 경계를 볼 수 있습니다.

## 서비스 사이의 참조

서비스 안의 참조는 데이터베이스에 있는 그대로 씁니다. 외래 키는 `->`, 애플리케이션이 관리하는 참조는 `~>`입니다. 서비스 사이에는 데이터베이스 제약 조건이 없으므로 참조를 `~>`로 씁니다. 한 서비스의 테이블에서 다른 서비스의 테이블로 `->`를 쓰면 경고가 나옵니다. 다음은 그렇게 쓴 `orders.erd`와 resin이 내는 경고입니다.

```erd
service accounts {
  table users {
    id  bigint  pk
  }
}

service ordering {
  table orders {
    id       bigint  pk
    user_id  bigint  -> users  index
  }
}
```

```text
orders.erd:10:22: warning: foreign key `orders.user_id` crosses from service `ordering` into `accounts`
   |
10 |     user_id  bigint  -> users  index
   |                      ^^
   = hint: a FOREIGN KEY ties the data of two services together; write `~>` for a logical reference
```

어느 한쪽이라도 서비스 밖의 테이블이면 이 검사를 하지 않습니다.

## 규칙

- 서비스 안에 서비스를 넣을 수 없고, 한 테이블이 여러 서비스에 속할 수 없습니다.
- 서비스 이름은 문서 안에서 겹치지 않아야 합니다. 서비스와 테이블의 이름은 같아도 됩니다.
- 테이블 이름은 같은 서비스 안에서 겹치지 않아야 합니다. 서비스 밖의 테이블끼리도 이름이 겹치지 않아야 합니다.
- 서비스 이름 없이 쓴 참조는 먼저 자기 서비스에서 테이블을 찾습니다. 없으면 다른 곳에서 찾고, 이름이 맞는 테이블이 하나뿐일 때 그 테이블을 가리킵니다. 둘 이상이면 `service.table.column`으로 쓰세요.
- 테이블이 없는 서비스에는 경고가 나옵니다.
- 감사 테이블을 펼쳐 그리면 `<table>_aud`는 원래 테이블의 서비스에 들어가고, `revinfo`는 어느 서비스에도 들어가지 않습니다.

## 다이어그램에서

서비스는 색을 옅게 깐 영역으로 그립니다. 테두리의 굵기는 일정하고, 왼쪽 위에 이름과 설명이 있습니다. 한 서비스의 테이블은 모아서 배치하고, 서비스 사이의 연결선은 서비스 안의 연결선과 똑같이 그립니다. 어떤 룩에서든 서비스에는 따로 색을 쓰지 않고 선과 글자의 색만 씁니다.

서비스끼리 어떻게 의존하는지 보려면 서비스를 접으세요. `resin --services`를 쓰거나 플레이그라운드의 보기 옵션에서 **서비스**를 고르면 서비스마다 카드 하나를 그리고 테이블을 한 행씩 보여 줍니다. 서비스 안의 참조는 카드 아래에 개수만 적습니다. 서비스 밖으로 나가는 참조는 테이블의 행에서 대상 테이블의 행으로 이어집니다. `--down`을 쓰면 행이 아니라 카드끼리 잇습니다. [SVG](svg.md#services)를 참고하세요.

[플레이그라운드](playground.md#services)에서는 영역이나 접힌 카드에 있는 서비스 이름을 누르면 옆 패널이 열립니다. 서비스가 소유한 테이블, 사용하는 서비스, 이 서비스를 쓰는 곳을 볼 수 있습니다. 패널에서 **이 서비스만 보기**를 누르면 그 서비스의 테이블을 그리고, 연결된 서비스는 접어서 둘레에 놓습니다. 테이블 패널에는 테이블이 속한 서비스가 나오고, 누르면 그 서비스로 갑니다.

[SQL을 가져올 때](sql.md) 테이블이 둘 이상의 스키마에 나뉘어 있으면, resin은 스키마마다 같은 이름의 서비스를 만들어 그 안에 테이블을 씁니다.

## 서비스마다 이름이 같은 테이블

```erd example file=service-names.erd "두 서비스가 저마다 users 테이블을 가지고 있습니다"
service accounts {
  table users {
    id  bigint  pk
  }
}

service billing {
  table users {
    id  bigint  pk
  }

  table invoices {
    id          bigint  pk
    owner_id    bigint  -> users
    account_id  bigint  ~> accounts.users.id
  }
}
```

`owner_id`는 `billing.users`를 가리킵니다. `account_id`는 서비스 이름까지 써서 `accounts.users`를 가리킵니다. 모델과 다이어그램 데이터의 식별자에는 서비스 이름을 붙이지만, 카드 제목은 `users` 그대로입니다. 백틱으로 감싼 이름 `a.b`는 서비스 `a`의 테이블 `b`와 다른 테이블입니다.
