<!-- of ba0ffe293675 -->
# NULL 허용 여부

타입 끝에 `?`가 없는 컬럼은 모두 NOT NULL입니다.

```erd example file=users.erd "nickname과 deleted_at은 비어 있을 수 있어 카드에 NULL로 표시됩니다"
table users {
  id          bigint        pk
  email       varchar(255)  uk
  nickname    varchar(50)?  "Shown next to comments"
  deleted_at  datetime?
}
```

`?`가 없다는 것은 표시를 깜빡했다는 뜻이 아니라 NOT NULL이라는 선언입니다. resin은 이런 컬럼을 NOT NULL로 읽고 그리며, 관계를 계산할 때도 NOT NULL로 다룹니다.

## 다이어그램에서

NULL을 허용하는 컬럼에는 DDL처럼 타입 뒤에 `NULL`이 붙습니다. 이런 컬럼이 하나라도 있는 카드는 `NULL`이 들어갈 자리를 좁게 비워 두므로 타입의 줄이 맞습니다. NULL을 허용하는 참조는 연결선에도 나타납니다. 참조되는 테이블 쪽 끝에 고리와 `0..1`이 붙습니다. 플레이그라운드의 옆 패널에서는 NULL을 허용하는 컬럼의 이름 뒤에 `?`가 붙고, 컬럼을 누르면 나오는 화면에 `NULL`이나 `NOT NULL`이 적혀 있습니다.

## 키와 참조

기본 키는 NULL을 허용할 수 없습니다. `?`를 붙이면 resin이 `primary key ... cannot be nullable` 오류를 내고, `?`를 지우라는 도움말을 함께 보여 줍니다.

참조하는 컬럼에 `?`가 있으면 부모가 없는 행도 있을 수 있습니다. [부모가 없을 수 있는 참조](references.md#must-a-parent-exist)를 참고하세요.
