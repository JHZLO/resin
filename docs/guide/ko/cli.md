<!-- of c4efa56daaee -->
# 명령줄

`resin`은 파일 하나를 컴파일합니다. npm으로 설치했다면 `npx resin`으로 실행합니다. 설치 방법은 [빠른 시작](quick-start.md)에 있습니다. 저장소를 복제했다면 `pnpm resin`으로 소스에서 바로 실행합니다.

```text
usage: resin <file.erd> [options]
       resin diff <before.erd> <after.erd> [--markdown] [drawing options]
       resin fmt <file.erd>... [--check]
       resin <file.sql> --from-sql [--infer-refs]
       resin <file.erd> --to-sql <db> [--service <s>]
       resin <file.flow> [--look <look>] [--down] [--lanes] [--view <view>] [--services]
       resin <file.flow> --model | --ast | --lint | --markdown
       resin diff <before.flow> <after.flow> [--markdown] [drawing options]

  (no option)      print the diagram as SVG (needs elkjs)
    --look <look>  graphite (default, no background), light or dark (a
                   whiteboard: solid cards on a dot grid)
    --curved       curved connectors instead of right-angled ones
    --down         stack tables top to bottom, connectors joining the cards
    --hide <parts> leave parts of the rows out of the cards, comma separated:
                   keys, tags, descriptions, types, nulls, indexes
    --keys         show key and reference columns only
    --names        show table names only
    --services     draw each service as one card that lists its tables
    --expand-audit draw audit tables instead of folding them
  --model          print the resolved model as JSON
  --ast            print the syntax tree as JSON
  --lint           check the lint rules too; print only the problems, and
                   exit with 1 when there is an error or a lint finding
  --from-sql       read SQL DDL and print it as resin
    --infer-refs   also read <table>_id columns as logical references (~>)
  --to-sql <db>    print the schema as SQL DDL for mysql, postgres, sqlite,
                   sqlserver or oracle; notes go to stderr
    --service <s>  only the tables of service <s>, for its own database

  diff             draw <after.erd> with what changed since <before.erd>
                   marked: added, removed, changed. The drawing options apply
    --markdown     print the list of changes as Markdown instead

  fmt              rewrite each file in resin's one layout, and print the
                   names of the files it changed
    --check        change nothing: print the files that are not formatted,
                   and exit with 1 when there is one

  <file.flow>      a file with this ending is a flowchart. --look, --model,
                   --ast and --lint do the same for it; --down lays its
                   shapes out top to bottom
    --lanes        one lane for each service, side by side, with the flow
                   running through them in the order of time
    --view <view>  of a flowchart that holds two versions, or of a diff:
                   changes (default, both over each other with what differs
                   marked), both (next to each other), as-is or to-be
    --services     draw each service as one card, with the connections
                   between them only
    --markdown     print the changes between its two versions as Markdown

  --help           print this help and exit
  --               treat the remaining arguments as file names
```

## 출력

결과는 표준 출력으로 나오고, 문제는 컴파일러 형식으로 표준 오류에 나옵니다. 그래서 결과만 파일로 저장할 수 있습니다.

```bash
npx resin schema.erd > schema.svg
npx resin schema.erd --keys --curved > schema.keys.svg
npx resin schema.erd --down > schema.down.svg
npx resin schema.erd --hide descriptions,tags > schema.compact.svg
npx resin schema.erd --services > schema.services.svg
npx resin schema.erd --model > schema.json
```

SVG는 `<img>`에 바로 쓸 수 있습니다. 기본 룩에서는 선과 글자 색이 보는 사람의 밝은 테마나 어두운 테마 설정을 따릅니다.

오류가 있으면 표준 출력에 아무것도 쓰지 않습니다. `--model`과 `--ast`도 같습니다. `--help`는 파일 없이 실행해도 사용법을 표준 출력에 쓰고 정상 종료합니다. 파일 이름이 `-`로 시작하면 앞에 `--`를 쓰세요.

그림을 그리려면 elkjs가 필요합니다. 없으면 `resin: drawing needs the elkjs package (npm install elkjs)`를 출력하고 종료 코드 1로 끝납니다. SVG를 출력하지 않는 기능은 elkjs 없이도 됩니다. 플로우차트도 `layout` 블록이 있거나 `--lanes`로 나눌 서비스가 있으면 elkjs 없이 그립니다. 단, `--services`를 함께 쓰면 elkjs가 필요합니다.

알 수 없는 옵션, 필요 이상의 파일, 함께 쓸 수 없는 출력 옵션은 오류입니다. `--model`, `--ast`, `--lint`, `--from-sql`, `--to-sql`은 하나만 고르고, SVG를 출력하려면 모두 생략합니다. 그리기 옵션은 SVG를 출력할 때만 쓸 수 있습니다. `--keys`, `--names`, `--services`도 하나만 쓸 수 있습니다. 다음 옵션은 짝이 되는 명령이나 옵션, 파일이 있어야 합니다. `--markdown`은 `diff`나 플로우차트 파일, `--check`는 `fmt`, `--service`는 `--to-sql`, `--infer-refs`는 `--from-sql`과 함께 씁니다.

## 린트

`--lint`는 [린트 규칙](lint.md)까지 검사하고 문제만 출력합니다. 오류나 지적이 있으면 종료 코드 1로 끝나므로 CI 단계로 쓸 수 있습니다.

```bash
npx resin schema.erd --lint
```

## 서식 정리

`fmt`는 파일을 resin의 정해진 서식으로 고쳐 쓰고, 바뀐 파일의 이름을 출력합니다. `--check`를 붙이면 파일을 고치지 않습니다. 서식이 맞지 않는 파일의 이름만 출력하고, 그런 파일이 있으면 종료 코드 1로 끝납니다. CI에서 쓰는 옵션입니다. 문법 오류가 있는 파일은 그대로 두고 오류를 출력합니다. [서식 정리](formatting.md)를 참고하세요.

```bash
npx resin fmt schema.erd
npx resin fmt --check schemas/*.erd
```

## 버전 비교

`diff`는 파일의 두 버전을 비교해서 새 버전에 변경을 표시해 그립니다. `--markdown`을 붙이면 변경 목록을 출력합니다. [버전 비교](diff.md)를 참고하세요.

```bash
npx resin diff old.erd new.erd > diff.svg
```

## SQL 가져오기

`--from-sql`은 SQL 파일을 읽어 resin으로 출력합니다. 변환하지 못한 내용은 SQL의 줄 번호와 함께 표준 오류에 나옵니다.

```bash
npx resin schema.sql --from-sql > schema.erd
```

저장소에 있는 PostgreSQL 덤프로 `pnpm resin examples/sql/postgres.sql --from-sql`을 실행하면 다음과 같은 메모가 나옵니다.

```text
examples/sql/postgres.sql:59:1: note: table `orders`: partial unique index orders_one_open on (user_id) WHERE (deleted_at IS NULL), drawn as a plain index
examples/sql/postgres.sql:60:1: note: table `users`: not converted: index users_lower_email on (lower((email)::text))
```

무엇을 어떻게 변환하는지는 [SQL 가져오기](sql.md)에서 설명합니다.

## SQL 만들기

`--to-sql <db>`는 스키마를 `mysql`, `postgres`, `sqlite`, `sqlserver`, `oracle` 중 하나의 SQL DDL로 출력하고, 메모를 표준 오류에 씁니다. `--service <s>`를 붙이면 그 서비스의 데이터베이스에 쓸 수 있도록 서비스 하나의 테이블만 출력합니다. [SQL 만들기](generating-sql.md)를 참고하세요.

```bash
npx resin schema.erd --to-sql postgres > schema.sql
npx resin schema.erd --to-sql mysql --service ordering > ordering.sql
```

## 플로우차트

이름이 `.flow`로 끝나는 파일은 [플로우차트](flowcharts.md)입니다. 왼쪽에서 오른쪽으로 그리고, `--down`을 붙이면 위에서 아래로 그립니다. 모든 룩을 쓸 수 있습니다. `--lanes`는 서비스마다 [레인](flowcharts.md#lanes)을 하나씩 만듭니다. `--model`, `--ast`, `--lint`는 각각 모델, 구문 트리, 문제를 출력합니다.

```bash
npx resin checkout.flow > checkout.svg
npx resin checkout.flow --down --look dark > checkout.dark.svg
npx resin repair.flow --down --lanes > repair.svg
npx resin checkout.flow --lint
```

`--services`는 [서비스](flowcharts.md#folded-services)마다 카드 하나를 그리고, 서비스 사이의 연결만 남깁니다. `--view`나 `diff`와도 함께 쓸 수 있습니다.

```bash
npx resin checkout.flow --services > checkout.services.svg
npx resin diff before.flow after.flow --services > services.changes.svg
```

[현재와 변경 후](flowcharts.md#as-is-and-to-be)를 함께 담은 플로우차트는 변경을 표시해서 그립니다. `--view`를 쓰면 둘을 나란히 그리거나 한쪽만 그릴 수 있고, `--markdown`을 쓰면 변경 목록을 출력합니다. 파일이 둘로 나뉘어 있으면 `diff`를 쓰세요.

```bash
npx resin refund.flow > refund.changes.svg
npx resin refund.flow --view both > refund.svg
npx resin refund.flow --markdown > refund.md
npx resin diff before.flow after.flow --view both > refund.svg
```

나머지 옵션은 스키마에만 쓸 수 있습니다. 플로우차트에 쓰면 오류이고, `fmt`도 마찬가지입니다.

```text
resin: --curved is not for flowcharts, which take --look, --down, --lanes, --view, --services, --model, --ast, --lint, --markdown
```

## 종료 코드

| 코드 | 의미 |
|---|---|
| `0` | 컴파일했습니다(경고가 있을 수 있습니다). 또는 도움말을 출력했습니다 |
| `1` | 파일을 읽지 못했거나, 오류가 있거나, 그리지 못했습니다. 표준 출력은 비어 있습니다. `--lint`를 쓰면 린트 지적이 있을 때도, `--from-sql`을 쓰면 테이블을 만드는 SQL이 없을 때도 1입니다 |
| `2` | 인자가 잘못되었습니다. 파일을 주지 않았거나 너무 많이 준 경우, 알 수 없는 옵션이나 룩을 쓴 경우, 함께 쓸 수 없는 옵션을 쓴 경우, 플로우차트에 스키마용 옵션이나 명령을 쓴 경우입니다 |
