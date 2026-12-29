<!-- of ff3cdc8052a3 -->
# 에이전트 스킬

Claude Code나 Codex 같은 코딩 에이전트에게 resin으로 그리는 법을 알려 주는 스킬이 두 개 있습니다. 평소 말하듯이 ERD나 플로우차트를 부탁하면, 에이전트가 완성된 다이어그램을 여는 [플레이그라운드](playground.md) 링크로 답합니다.

| 스킬 | 그리는 것 | 바탕이 되는 자료 |
|---|---|---|
| `resin-erd` | 테이블과 테이블 사이의 관계, 또는 스키마를 바꿀 때 추가, 삭제, 변경되는 부분 | SQL, 마이그레이션, 코드의 엔티티, 말로 설명한 설계 |
| `resin-flow` | 단계, 조건과 그 답, 또는 흐름의 현재와 변경 후 | 코드, 문서, 말로 설명한 내용 |

## 설치

[`skills`](https://github.com/vercel-labs/skills) 명령을 쓰면 Claude Code, Codex, Cursor를 비롯한 여러 에이전트에 스킬을 설치할 수 있습니다. 실행하면 어떤 스킬을 어느 에이전트에 설치할지 물어봅니다.

```bash
npx skills add JHZLO/resin
```

모든 프로젝트에서 쓰려면 `-g`를, 스킬 하나만 설치하려면 `--skill resin-flow`처럼 이름을 덧붙이세요.

**Claude Code**에서는 플러그인으로 둘을 한 번에 설치할 수도 있습니다.

```text
/plugin install resin --marketplace JHZLO/resin
```

**Codex**에서도 같은 플러그인을 씁니다.

```bash
codex plugin marketplace add JHZLO/resin
codex plugin add resin@resin
```

**직접 설치**하려면 저장소의 [`skills/`](https://github.com/JHZLO/resin/tree/main/skills)에 있는 폴더를 `~/.claude/skills`처럼 에이전트가 스킬을 읽는 폴더에 복사하세요. 폴더마다 따로 동작하므로 필요한 것만 복사해도 됩니다.

스킬을 쓰려면 Node 22.18 이상이 필요합니다. 실행할 때 npm에서 resin을 받아 오므로 프로젝트에 미리 설치하지 않아도 됩니다. `resin-flow`는 npm 패키지 1.2.0 이상으로 플로우차트를 검사합니다. npm에서 resin을 받지 못하면 검사 없이 링크를 만들고, 에이전트가 그 사실을 알려 줍니다.

## 다이어그램 부탁하기

에이전트는 부탁한 내용을 보고 알맞은 스킬을 고릅니다. resin이라고 말하지 않아도 됩니다.

- `db/schema.sql`에 있는 테이블로 ERD를 그려 줘.
- 이 마이그레이션을 적용하면 스키마가 어떻게 바뀌어?
- 주문을 언제 환불할 수 있는지 플로우차트로 그려 줘. 코드를 읽고 확인해 줘.
- 환불을 계좌 이체 대신 카드 취소로 바꾸려고 해. 현재와 변경 후의 흐름을 보여 줘.
- 도형을 몇 개 옮기고 공유를 눌렀어. 이 링크야. 영수증을 메일로 보내는 단계를 추가해 줘.

무엇이 바뀌는지 물으면 두 버전을 함께 담고 달라진 곳을 표시한 다이어그램 하나를 받습니다. 그림 두 장을 눈으로 비교하지 않아도 됩니다. 스키마에는 [`resin diff`](diff.md)를, 플로우차트에는 [변경 표시](flowcharts.md#as-is-and-to-be)를 씁니다.

에이전트는 답하기 전에 resin으로 문서를 검사합니다. 오류가 나오면 다 고친 뒤에 링크를 줍니다.

## 스킬이 없는 채팅에서

스킬을 설치할 수 없는 AI 채팅도 resin 설명을 읽으면 resin을 쓸 수 있습니다. `llms.txt`의 프롬프트를 채팅에 붙여 넣고 무엇을 그릴지 말하세요. 답은 [플레이그라운드](https://jhzlo.github.io/resin/playground/)나 [플로우차트 페이지](https://jhzlo.github.io/resin/playground/flow/)에서 새 문서를 만들어 붙여 넣으면 됩니다.

```text file=llms.txt
https://jhzlo.github.io/resin/llms.txt
```

웹 페이지를 열 수 있는 채팅에는 <https://jhzlo.github.io/resin/llms.txt> 주소만 줘도 됩니다. 채팅은 자기가 쓴 내용을 검사하지 않습니다. 검사는 플레이그라운드가 하고, 문제가 있으면 편집기 아래에 보여 줍니다. 그 메시지를 채팅에 다시 붙여 넣으면 고쳐 줍니다.

## 링크에 담기는 내용

링크는 문서 전체를 압축해서 주소의 `#` 뒤에 담습니다. 브라우저는 이 부분을 서버로 보내지 않고, 플레이그라운드도 문서를 브라우저에만 보관합니다. 다만 링크를 받은 사람은 누구나 내용을 읽을 수 있습니다. 사내 스키마가 담긴 링크는 스키마 자체와 똑같이 조심해서 다루세요.

## 업데이트

```bash
npx skills update
```

플러그인으로 설치했다면 해당 에이전트에서 업데이트합니다. Claude Code는 `claude plugin update resin@resin`, Codex는 `codex plugin marketplace upgrade resin`을 실행하세요.
