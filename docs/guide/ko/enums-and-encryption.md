<!-- of 194d2ff54cca -->
# enum과 암호화

컬럼에 어떤 값이 들어가고 어떻게 저장되는지를 두 가지 속성으로 나타냅니다.

## enum

`enum(...)`에는 컬럼에 들어갈 수 있는 값을 나열합니다. 값은 이름이나 숫자입니다.

```erd example file=orders.erd
table orders {
  id        bigint   pk
  status    varchar  enum(PENDING, PAID, CANCELED)
  priority  int      enum(0, 1, 2)
}
```

스키마나 스키마의 주석에서 확인할 수 있는 값만 쓰세요. resin의 enum은 데이터가 실제로 그렇다고 밝히는 것이기 때문입니다. 값은 플레이그라운드의 옆 패널과 컬럼 카드에 나오고, 다이어그램에서는 컬럼에 `ENUM` 태그가 붙습니다.

## 암호화

`enc`는 컬럼을 암호화해서 저장한다는 뜻입니다.

```erd example file=members.erd
table members {
  id     bigint        pk
  name   varchar(100)  enc
  phone  varchar(20)?  enc  "Mobile number"
}
```

다이어그램에서는 `ENC` 태그가 붙습니다.
