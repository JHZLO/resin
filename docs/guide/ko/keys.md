<!-- of 8b1750982ee7 -->
# 키

기본 키에는 `pk`를, 유니크 컬럼에는 `uk`를 씁니다.

```erd example file=accounts.erd
table accounts {
  id     bigint        pk
  email  varchar(255)  uk as uk_accounts_email
  phone  varchar(20)?  uk
}
```

## 기본 키

기본 키 컬럼에 `pk`를 씁니다. 여러 컬럼에 쓰면 복합 기본 키가 됩니다.

```erd example file=enrollments.erd "복합 기본 키. 두 컬럼 모두 외래 키이기도 합니다"
table students {
  id  bigint  pk
}

table courses {
  id  bigint  pk
}

table enrollments {
  student_id   bigint    pk  -> students
  course_id    bigint    pk  -> courses  index
  enrolled_at  datetime
}
```

기본 키의 인덱스는 `student_id`로 시작하므로 학생으로 찾을 때 쓸 수 있습니다. 하지만 강의로 찾을 때는 쓸 수 없습니다. 그대로 두면 한 강의의 수강 내역을 찾을 때 테이블 전체를 읽으므로, `course_id`에 `index`를 따로 붙였습니다. 참조 컬럼으로 시작하는 인덱스가 없으면 [린트](lint.md)가 알려 줍니다.

기본 키는 NULL을 허용할 수 없습니다. 참조에서 대상 컬럼을 생략하면 대상 테이블의 기본 키를 가리킵니다. 이때 그 기본 키는 컬럼 하나로 되어 있어야 합니다.

## 유니크 컬럼

`uk`를 쓰면 그 컬럼 하나가 유니크가 됩니다. 제약 조건의 이름은 `uk as uk_accounts_email`처럼 `as` 뒤에 씁니다. 여러 컬럼을 묶어 유니크로 만들려면 [테이블 제약 조건](constraints.md) `unique(a, b)`를 쓰세요.

다른 테이블을 참조하는 컬럼이 유니크이면 두 테이블은 일대일 관계입니다. [일대일과 일대다](references.md#one-or-many)를 참고하세요.

## 다이어그램에서

키는 컬럼 이름 앞의 좁은 칸에 `PK`, `UK`로 표시하고, 참조는 `FK`로 표시합니다. 플레이그라운드의 옆 패널에서는 인덱스만 있는 컬럼에 `IX`가 표시됩니다.
