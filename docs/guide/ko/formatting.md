<!-- of aaba596d55fa -->
# 서식 정리

resin의 서식은 하나뿐입니다. `resin fmt`나 플레이그라운드의 **소스 서식 정리** 버튼을 쓰면 문서를 그 서식으로 고쳐 씁니다. 그래서 같은 스키마는 누가 써도 같은 텍스트가 되고, 파일을 고치면 실제로 바뀐 줄만 변경으로 나타납니다.

```bash
npx resin fmt schema.erd
```

예를 들어 다음과 같은 문서가 있습니다.

```erd
%% Orders
service ordering "Order service" {
table orders {
id bigint pk
user_id bigint ~> users index as ix_user_id
status varchar enum(PENDING,PAID) %% more to come
total decimal(12, 2)
}
table order_items { id bigint pk
order_id bigint -> orders index }
}
external table users { id bigint pk }
```

정리하면 이렇게 됩니다.

```erd
%% Orders
service ordering "Order service" {
  table orders {
    id       bigint         pk
    user_id  bigint         ~> users  index as ix_user_id
    status   varchar        enum(PENDING, PAID)  %% more to come
    total    decimal(12,2)
  }

  table order_items {
    id        bigint  pk
    order_id  bigint  -> orders  index
  }
}

external table users {
  id  bigint  pk
}
```

## 서식 규칙

- 한 줄에 구문 하나를 씁니다. 한 줄로 쓴 테이블은 여러 줄로 풀어 씁니다.
- 블록마다 두 칸씩 들여씁니다. 서비스 안에 있는 테이블의 컬럼은 네 칸을 들여씁니다.
- 한 테이블의 컬럼은 세로로 줄을 맞춥니다. 이름과 타입은 테이블에서 가장 긴 것보다 두 칸 넓게 자리를 잡고, 속성은 그 뒤에 두 칸씩 띄워 씁니다. 한글처럼 폭이 넓은 문자는 고정폭 편집기에서처럼 두 칸으로 셉니다.
- 단어 사이는 한 칸 띄웁니다. 괄호 안쪽과 점의 앞뒤에는 공백을 두지 않고, `(`는 이름에 바로 붙입니다. `varchar(32)`, `enum(PENDING, PAID)`, `unique(a, b)`, `-> sales.orders.id`처럼 씁니다. 타입 인자는 `decimal(12,2)`처럼 쉼표 뒤에도 공백을 두지 않습니다.
- 빈 줄은 연달아 두 줄 이상 두지 않고, 블록의 처음과 끝에도 두지 않습니다. 테이블이나 서비스 뒤에 내용이 이어지면 빈 줄을 하나 둡니다. 컬럼 묶음 사이에 넣은 빈 줄은 그대로 둡니다.
- 주석의 자리는 바꾸지 않습니다. 주석만 있는 줄은 블록에 맞춰 들여쓰고, 구문 뒤의 주석은 두 칸 띄워 씁니다.
- 긴 `enum(...)`처럼 여러 줄로 쓴 목록은 줄바꿈을 그대로 둡니다.

이름, 문자열, 백틱 이름, 주석의 내용은 그대로 두고, 속성의 순서도 바꾸지 않습니다. 바뀌는 것은 공백뿐입니다.

## 보장하는 것

- 문법 오류가 없는 문서만 정리합니다. 오류가 있는 파일은 그대로 두고 오류를 출력합니다.
- 정리한 문서의 의미는 원래 문서와 같습니다. resin은 결과를 다시 파싱해서 주석까지 원래 소스와 비교한 뒤에 파일을 씁니다.
- 이미 정리한 문서는 다시 정리해도 바뀌지 않습니다.

## CI에서

`--check`는 파일을 고치지 않습니다. 서식이 맞지 않는 파일의 이름을 출력하고, 그런 파일이 있으면 종료 코드 1로 끝납니다.

```bash
npx resin fmt --check schemas/*.erd
```

## 플레이그라운드에서

편집기 위쪽의 **소스 서식 정리** 버튼을 누르거나 Shift + Alt + F를 누르면 문서를 정리합니다. Ctrl 또는 Cmd + Z를 누르면 한 번에 되돌립니다.

## 코드에서

`format(source)`는 `{ text, diagnostics }`를 반환합니다. `text`는 정리한 문서입니다. 문법 오류가 있으면 `text`는 `null`이고 `diagnostics`에 오류가 들어 있습니다. [라이브러리](library.md)를 참고하세요.
