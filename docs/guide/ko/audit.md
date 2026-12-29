<!-- of 64bc4a52dacb -->
# 감사 테이블

테이블을 닫는 중괄호 뒤에 `audit envers(...)`를 쓰면 Hibernate Envers가 그 테이블의 변경 이력을 남기는 감사 테이블을 선언합니다.

```erd example file=orders.erd "기본으로 접혀 있어서 ENVERS 태그로만 보입니다"
table orders {
  id          bigint    pk
  user_id     bigint
  status      varchar   enum(PENDING, PAID, CANCELED)
  created_at  datetime
  updated_at  datetime
} audit envers(user_id, status)
```

## 만들어지는 테이블

- `orders_aud`에는 기본 키와 `rev`, `revtype`, 그리고 목록에 적은 컬럼이 들어갑니다.
- 목록 없이 `audit envers`만 쓰면 기본 키, `created_at`, `updated_at`을 뺀 모든 컬럼을 감사합니다.
- 감사 대상 테이블이 하나라도 있으면 `revinfo` 테이블을 만들고, 모든 `*_aud` 테이블과 관계로 잇습니다.

`revinfo`와 `<table>_aud`는 resin이 만듭니다. 직접 선언하면 오류입니다. `audit`을 쓰려면 테이블에 기본 키가 있어야 하고, 외부 테이블은 감사할 수 없습니다. 지금 지원하는 방식은 `envers`뿐입니다.

## 다이어그램에서

감사 테이블은 기본으로 접혀 있고, 감사 대상 테이블에 `ENVERS` 태그로만 표시됩니다. `revinfo`와 `*_aud` 테이블까지 그리려면 [명령줄](cli.md)에서 `--expand-audit`을 쓰세요. 플레이그라운드에서는 감사 대상 테이블의 옆 패널에서 둘 중 하나를 열면 됩니다.
