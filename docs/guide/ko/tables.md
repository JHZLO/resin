<!-- of 04dc4a3419d8 -->
# 테이블

테이블은 이름을 쓰고 중괄호 안에 컬럼을 나열해 만듭니다. 이름 뒤에는 설명을 붙일 수 있습니다.

```erd example file=orders.erd
table orders "Customer orders" {
  id         bigint    pk
  placed_at  datetime
}
```

## 이름과 설명

테이블 이름은 같은 [서비스](services.md) 안에서, 그리고 서비스 밖에 있는 테이블끼리 겹치지 않아야 합니다. 외부 테이블도 마찬가지입니다. 큰따옴표로 감싼 설명은 사람이 읽는 글입니다. 다이어그램과 옆 패널에서 이름 옆에 나올 뿐이고, resin은 그 내용을 해석하지 않습니다.

짧은 테이블은 한 줄에 써도 됩니다.

```erd
table tags { id bigint pk }
```

[`resin fmt`](formatting.md)를 실행하면 이런 테이블도 다른 테이블처럼 세 줄로 풀어 씁니다.

## 구문은 줄 단위로 씁니다

줄이 바뀌면 구문이 끝나므로 컬럼은 한 줄에 하나씩 씁니다. 괄호 안에서는 줄바꿈을 무시합니다. 그래서 긴 `enum(...)`은 여러 줄로 나눠 쓸 수 있습니다.

```erd example file=payments.erd
table payments {
  id      bigint   pk
  method  varchar  enum(
    CARD,
    BANK_TRANSFER,
  )
}
```

## 주석

`%%`부터 줄 끝까지는 주석입니다. [이름과 주석](names.md)을 참고하세요.

## 다른 종류의 테이블

- [외부 테이블](external-tables.md)은 문서 밖에 있는 테이블입니다. 다른 서비스나 다른 데이터베이스에 있습니다.
- [감사 테이블](audit.md)은 `audit envers`를 쓰면 resin이 만들어 주는 테이블입니다.
