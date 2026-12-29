<!-- of 8b1750982ee7 -->
# キー

主キーには `pk`、ユニークなカラムには `uk` を付けます。

```erd example file=accounts.erd
table accounts {
  id     bigint        pk
  email  varchar(255)  uk as uk_accounts_email
  phone  varchar(20)?  uk
}
```

## 主キー

主キーのカラムに `pk` を付けます。複合主キーにするには、該当するすべてのカラムに付けます。

```erd example file=enrollments.erd "複合主キー。どちらのカラムも外部キーを兼ねています"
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

主キーのインデックスは `student_id` から始まるので、学生からの検索にはそのまま使えます。一方、`course_id` には専用の `index` を付けています。付けないと、ある講座の受講者を探すたびにテーブル全体を読むことになるためです。参照を持つカラムから始まるインデックスがないと、[リント](lint.md)が指摘します。

主キーはNULL許容にできません。また、参照先のカラムを省略した参照は主キーを指すので、参照先のテーブルには単一カラムの主キーが必要です。

## ユニークなカラム

`uk` を付けると、1つのカラムがユニークになります。制約に名前を付けるには、`uk as uk_accounts_email` のように `as` を使います。複数のカラムの組み合わせをユニークにするには、[テーブル制約](constraints.md)の `unique(a, b)` を使います。

別のテーブルを参照するカラムがユニークなら、リレーションは1対1になります。詳しくは[1件か複数か](references.md#one-or-many)を参照してください。

## 図での表示

キーの種類は、カラム名の左の欄に `PK`、`UK`、参照なら `FK` と表示されます。プレイグラウンドのサイドパネルでは、インデックスだけを持つカラムのこの欄に `IX` と表示されます。
