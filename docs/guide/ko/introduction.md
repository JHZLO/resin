<!-- of 037e7a89dc2a -->
# 소개

resin은 ERD와 [플로우차트](#flowcharts)를 그리는 작은 언어입니다. DDL을 읽는 순서대로 스키마를 적으면 resin이 내용을 검사한 뒤 SVG로 그립니다. 모든 참조선은 참조하는 컬럼에서 시작해 참조되는 컬럼에 정확히 이어집니다.

## 첫 다이어그램

```erd example file=first.erd "orders.user_id에서 users.id로 가는 외래 키와 NULL을 허용하는 memo"
table users "Accounts" {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders "Customer orders" {
  id       bigint  pk
  user_id  bigint  -> users  "Who placed it"
  memo     text?
}
```

테이블 안의 한 줄이 컬럼 하나입니다. 이름, 타입, 그 컬럼의 특징을 차례로 적습니다. `pk`와 `uk`는 키이고 `->`는 외래 키입니다. 테이블 이름 뒤에 컬럼을 적지 않으면 기본 키를 가리키므로 여기서는 `users.id`를 참조합니다. `text?`로 적은 `memo`는 NULL을 허용하고, `?`가 없는 컬럼은 모두 NOT NULL입니다.

## 주석이 아니라 문법으로

스키마 다이어그램에는 보통 NULL 허용 여부나 인덱스를 적을 자리가 없습니다. 외래 키와 애플리케이션에서만 관리하는 참조를 구분할 방법도 없습니다. 그래서 팀마다 메모로 남겨 두지만, 그 메모가 맞는지는 아무도 확인하지 않습니다.

resin에서는 이런 정보가 모두 문법입니다. `varchar?`는 NULL을 허용한다는 뜻이고, `~>`는 논리 참조이며, `index as idx_user_id`는 인덱스에 이름을 붙입니다. 없는 테이블을 참조하면 줄 번호와 열 번호, 도움말이 담긴 오류가 납니다. 오타가 그대로 배포되는 일이 없습니다.

> [!NOTE]
> 스키마 문법은 1.0부터 안정 버전입니다. 플로우차트는 나중에 나온 기능이라 마이너 버전에서 문법이 바뀔 수 있습니다.

## 플로우차트

서비스에는 스키마뿐 아니라 흐름도 있습니다. 장바구니를 채운 뒤 결제가 끝날 때까지 일어나는 일이 그 예입니다. resin은 흐름도 그립니다. 파일은 따로 쓰지만 룩은 스키마와 같고 검사하는 방식도 같습니다.

```flow example file=checkout.flow "질문에서 나가는 화살표마다 답이 있습니다"
start   cart    "Cart is ready"
choice  paid    "Payment accepted?"
end     thanks  "Show the receipt"
end     retry   "Ask for another card"

cart -> paid
paid -> thanks  "yes"
paid -> retry   "no"
```

`->`는 앞의 일이 끝나고 뒤의 일이 일어난다는 뜻이고, `~>`는 넘겨주기만 하고 기다리지 않는다는 뜻입니다. 나머지는 [플로우차트](flowcharts.md)에서 설명합니다.

## 다음에 읽을 문서

- [빠른 시작](quick-start.md): resin을 설치하고 명령줄에서 파일을 그립니다.
- [컬럼과 타입](columns.md): 타입과 NULL 허용 여부, 컬럼에 붙일 수 있는 속성을 설명합니다.
- [참조](references.md): 외래 키와 논리 참조, 양쪽에 올 수 있는 행의 수를 설명합니다.
- [플레이그라운드](https://jhzlo.github.io/resin/playground/): 이 사이트의 모든 예제를 브라우저에서 바로 써 볼 수 있습니다.
