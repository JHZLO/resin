<!-- of 5c645db518cc -->
# 버전 비교

`resin diff`는 스키마의 두 버전을 비교해서 새 버전에 달라진 곳을 표시해 그립니다. `.erd` 파일을 고쳤을 때 텍스트뿐 아니라 그림으로도 리뷰할 수 있습니다.

## 명령줄에서

```bash
npx resin diff old.erd new.erd > diff.svg
npx resin diff old.erd new.erd --markdown
```

다음 두 버전을 비교해 보겠습니다.

```erd
table users {
  id     bigint        pk
  email  varchar(255)
}

table orders {
  id       bigint   pk
  user_id  bigint   -> users  index
  status   varchar  enum(PENDING, PAID)
  memo     text?
}
```

```erd
table users {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders {
  id       bigint   pk
  user_id  bigint   -> users  index
  status   varchar  enum(PENDING, PAID, REFUNDED)
}

table refunds {
  id        bigint  pk
  order_id  bigint  -> orders  index
}
```

`--markdown`을 붙이면 이렇게 출력합니다.

```text
- ~ table `users` changed
  - ~ column `email` changed: now unique
- ~ table `orders` changed
  - ~ column `status` changed: values PENDING, PAID → PENDING, PAID, REFUNDED
  - \- column `memo` removed
- \+ table `refunds` added
```

`--markdown`이 없으면 그림을 출력합니다. 명령줄의 그리기 옵션(`--look`, `--keys`, `--names`, `--curved`, `--down`, `--hide`)도 쓸 수 있습니다. 빈 파일은 빈 스키마로 보므로, 새로 추가한 파일은 빈 파일과 비교하면 됩니다. 두 버전 중 하나라도 오류가 있으면 오류를 출력하고 종료 코드 1로 끝납니다.

## 그림에서

새 버전을 그리면서 없어진 것도 원래 자리에 되돌려 놓습니다.

| 달라진 것 | 표시 방법 |
|---|---|
| 새 테이블 | 초록 테두리와 `NEW` 태그 |
| 삭제된 테이블 | 빨간 테두리와 `REMOVED` 태그. 흐리게 그립니다 |
| 변경된 테이블 | 호박색 테두리와 `CHANGED` 태그 |
| 추가, 삭제, 변경된 컬럼 | 행의 왼쪽에 같은 색 막대를 넣고, 삭제된 컬럼에는 취소선을 긋습니다. 툴팁에는 `now NOT NULL`, `type int → bigint`처럼 바뀐 내용이 나옵니다 |
| 추가, 삭제, 변경된 연결선 | 같은 색으로 그리고, 삭제된 연결선은 흐리게 그립니다 |

플레이그라운드에서는 태그와 툴팁이 [페이지의 언어](playground.md#language)로 나옵니다. 한국어로는 `추가`, `삭제`, `변경`, `NOT NULL로 변경`, `타입 int → bigint`입니다.

타입, NULL 허용 여부, 키, 암호화, enum 값, 인덱스, 참조, 설명 중 하나라도 바뀌면 변경된 컬럼입니다. 컬럼이 하나라도 바뀌거나 테이블의 설명, 서비스, 복합 제약 조건, 감사 설정이 바뀌면 변경된 테이블입니다. resin이 만든 감사 테이블은 따로 비교하지 않습니다.

## PR에서

resin은 GitHub Action으로도 쓸 수 있습니다. PR이 `.erd` 파일을 바꾸면 base 커밋과 head 커밋의 공통 조상을 head 커밋과 비교합니다. 그래서 base 브랜치에 나중에 들어온 변경이 PR에서 삭제로 나오지 않습니다. 결과는 댓글 하나에 쓰고 계속 갱신합니다. 댓글에는 변경 목록, 그림, 두 버전을 플레이그라운드에서 여는 링크가 들어갑니다.

공통 조상은 GitHub의 Compare API로 찾으므로 얕은 체크아웃(shallow checkout)에서도 동작합니다. 공통 조상을 찾지 못하면 다른 기준과 비교하지 않고 실패로 끝냅니다. `RESIN_DRY_RUN`으로 오프라인에서 실행할 때는 `git merge-base`를 쓰므로 커밋 기록이 로컬에 있어야 합니다.

```yaml
name: Schema diff
on:
  pull_request:
concurrency:
  group: resin-diff-${{ github.event.pull_request.number }}
  cancel-in-progress: true
permissions:
  contents: write        # to commit the drawings
  pull-requests: write   # to comment
jobs:
  diff:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: JHZLO/resin@main
```

댓글에 그림을 넣으려면 그림의 주소가 있어야 합니다. 그래서 액션은 그림을 `resin-diff`라는 별도 브랜치에 커밋합니다. 경로는 PR 번호와 head 커밋의 전체 해시로 나눕니다. 같은 내용으로 다시 실행하면 있던 그림을 그대로 씁니다. 다른 PR이 먼저 푸시했다면 갱신된 브랜치에서 다시 시도하며, 그 PR의 그림은 건드리지 않습니다.

스키마 변경을 모두 되돌린 커밋까지 포함해, PR이 갱신될 때마다 워크플로를 실행하세요. 변경이 모두 없어지면 액션은 이미 쓴 댓글에서 이전 비교를 지웁니다. 해당하는 파일이 없는 PR에는 댓글을 새로 만들지 않습니다. 액션은 댓글을 끝까지 찾아보고, 워크플로 봇이나 개인 액세스 토큰의 사용자가 쓴 댓글만 고칩니다. 위의 `concurrency` 설정은 같은 PR에서 먼저 시작한 실행이 나중 실행보다 늦게 댓글을 쓰는 일을 막습니다.

파일을 추가하거나 삭제하거나 이름을 바꿔도 됩니다. 이름을 바꾼 파일은 원래 경로의 파일과 비교하므로, 이름만 바꿨을 때 모든 테이블이 새 테이블로 나오지 않습니다. 경로에 공백, 유니코드 문자, 문장 부호가 있어도 됩니다. 파일을 읽지 못하면 빈 스키마로 보지 않고 액션을 실패로 끝냅니다.

비교 결과는 워크플로의 작업 요약(job summary)에도 씁니다. 토큰에 그림 브랜치를 쓸 권한이 없으면 댓글에는 변경 목록과 플레이그라운드 링크만 들어갑니다. 댓글을 쓸 권한도 없으면 어떤 권한이 없는지 알려 주고, 결과는 작업 요약에서 볼 수 있습니다. 포크에서 온 PR에는 보통 두 권한이 모두 없습니다. 기본 읽기 전용 토큰을 쓰면 댓글이 달리지 않습니다.

| 입력 | 하는 일 | 기본값 |
|---|---|---|
| `files` | 공백으로 구분한 Git pathspec. 경로에 공백이 있으면 YAML 블록에 한 줄에 하나씩 씁니다 | `*.erd` |
| `look` | 그림의 룩 | `graphite` |
| `branch` | 그림을 커밋할 브랜치 | `resin-diff` |
| `playground` | 링크가 여는 플레이그라운드 | resin의 플레이그라운드 |
| `token` | 브랜치와 댓글을 쓸 수 있는 토큰 | 워크플로의 토큰 |

## 플레이그라운드에서

댓글의 링크를 열면 [플레이그라운드](playground.md)에서 두 버전을 비교합니다. 다이어그램에는 위와 같은 표시가 붙습니다. 편집기 헤더 아래의 줄에는 추가, 삭제, 변경된 테이블의 수가 나오고, 옆 패널에는 컬럼마다 무엇이 달라졌는지 나옵니다. 편집기에는 새 버전이 들어 있고, 고치면 바로 이전 버전과 비교합니다. **비교 끝내기**를 누르면 지금 문서만 그립니다.

## 플로우차트

`.flow` 파일 두 개도 같은 방법으로 비교합니다. 두 버전을 겹쳐 그리면서 다른 곳을 표시하고, `--view both`를 쓰면 나란히 그립니다.

```bash
npx resin diff before.flow after.flow > diff.svg
npx resin diff before.flow after.flow --view both > both.svg
npx resin diff before.flow after.flow --markdown
```

플로우차트는 파일 하나에 두 버전을 담고 다른 줄마다 표시를 붙일 수도 있습니다. [현재와 변경 후](flowcharts.md#as-is-and-to-be)를 참고하세요. 이런 파일을 다른 파일과 비교할 때는 변경 후의 내용을 씁니다. 그림 아래에는 새 파일에 적힌 [색의 뜻](flowcharts.md#colors)이 나오고, 이전 파일에만 적힌 색의 뜻도 함께 나옵니다. GitHub Action은 스키마만 비교합니다.

## 코드에서

`diff(before, after)`는 모델 두 개를 받아 `{ model, changes }`를 반환합니다. `model`은 두 버전을 합친 모델로, `toSvg`에 넘기면 변경을 표시해 그립니다. `changes`는 변경 목록입니다. `diffMarkdown(changes)`는 이 목록을 위와 같은 Markdown으로 씁니다. [라이브러리](library.md)를 참고하세요.
