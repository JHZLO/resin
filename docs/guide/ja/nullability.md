<!-- of ba0ffe293675 -->
# NULL許容

型の末尾に `?` がなければ、カラムはNOT NULLです。

```erd example file=users.erd "nicknameとdeleted_atは空でもよいカラムで、カードではNULLと表示されます"
table users {
  id          bigint        pk
  email       varchar(255)  uk
  nickname    varchar(50)?  "Shown next to comments"
  deleted_at  datetime?
}
```

`?` がないことは、書き忘れではなく「NOT NULLである」という宣言です。resinはそのとおりに読み取って図に描き、リレーションの判定にも使います。

## 図での表示

NULL許容のカラムには、DDLと同じように型の後ろに `NULL` と表示されます。NULL許容のカラムが1つでもあるカードには、この表示のための細い列ができるので、型の位置はそろったままです。参照を持つカラムがNULL許容なら、接続線にも表れ、参照先のテーブル側の端に丸と `0..1` が付きます。プレイグラウンドのサイドパネルでは、NULL許容のカラム名の後ろに `?` が付き、カラムごとの画面には `NULL` か `NOT NULL` と表示されます。

## キーと参照

主キーはNULL許容にできません。`?` を付けると、resinは `primary key ... cannot be nullable` というエラーを出し、`?` を外すようヒントを示します。

参照を持つカラムに `?` を付けると、親は任意になり、親のない行があってもよいことになります。詳しくは[親は必須か](references.md#must-a-parent-exist)を参照してください。
