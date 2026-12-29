<!-- of e60a68048bb7 -->
# 버전 올리기

## v0.2에서 v0.3으로

0.3에서는 유리 질감의 룩이 화이트보드로 바뀌었습니다. 언어는 그대로입니다. 바뀐 것은 그림의 모양과 뷰어의 캔버스 API입니다.

| v0.2 | v0.3 |
|---|---|
| `look: "aurora-light"`, `"silk-light"`, `"caustic-light"`, `--look aurora-light` 등 | `look: "light"`, `--look light` |
| `look: "aurora-dark"`, `"silk-dark"`, `"caustic-dark"`, `--look aurora-dark` 등 | `look: "dark"`, `--look dark` |
| GitHub Action의 `look: aurora-dark` | `look: dark`(또는 `light`나 기본값 `graphite`) |
| `canvas.setLook(stage, dark)` | `canvas.setLook(dark)` |
| `aurora-dark` 같은 값을 반환하던 `canvas.look()` | `canvas.look()`은 `light`나 `dark`를 반환합니다 |
| `new Canvas(viewport, { live: false })` | `new Canvas(viewport)`. WebGL이 없어져서 끌 것도 없습니다 |
| `canvas.refresh()`, `canvas.pause()`, `canvas.glass` | 지우세요. SVG와 CSS 밖에서는 아무것도 그리지 않습니다 |
| `LiveGlass`, `CANVAS_STAGES`, `CanvasStage` | 없어졌고, 대신할 것도 없습니다 |
| 렌더러 내부에서 쓰던 `glassOf(look)` | 없어졌습니다. 보드의 색은 `toSvg`가 `background`로 반환합니다 |

`drawOptions()`는 이제 항상 `{ look, stage: false }`를 반환합니다. `stage: false`는 보드의 색과 점 격자만 빼고, 카드는 SVG에 그대로 있습니다. 보드는 캔버스가 카드 아래에 칠합니다. 그림의 `background` 색을 쓰고, 점 격자는 화면을 따라 움직입니다. 뷰어의 CSS 변수를 직접 설정한 페이지에서는 그 값을 그대로 씁니다. `@jhzlo/resin/viewer.css`의 기본값은 카드에 맞춰 바뀌었습니다. `--rz-k-pk`는 호박색, `--rz-k-uk`와 `--rz-k-fk`는 회색, `--rz-stage`는 밝은 보드의 회색입니다.

## v0.1에서 v0.2로

0.2에서는 문법 몇 가지가 바뀌었습니다. 파서는 v0.1의 문법을 여전히 모두 알아보고, 새로 쓰는 방법을 도움말에 담아 오류를 냅니다. 오류를 하나씩 따라 고치면 파일을 새 문법으로 옮길 수 있습니다.

| v0.1 | v0.2 |
|---|---|
| 첫 줄의 `erd` | 지우세요 |
| `index(idx_name)` | `index as idx_name` |
| `unique name(a, b)`, `index name(a, b)` | `unique(a, b) as name`, `index(a, b) as name` |
| `} audit(a, b)`, `} audit` | `} audit envers(a, b)`, `} audit envers` |
| 설명에 적은 다른 서비스 참조 | [외부 테이블](external-tables.md)을 선언하고 `~>`를 쓰세요 |
| 0.2가 나오기 전 하루 동안만 있던 `group name { ... }` | `service name { ... }`([서비스](services.md) 참고) |

그날 저장했거나 그날 만든 링크로 연 문서라면 `group`은 [플레이그라운드](playground.md)가 알아서 바꿉니다.

### 바꾼 이유

이제 괄호 안에는 목록만 들어가고, 이름은 항상 `as` 뒤에 옵니다. 그래서 `index(a, b)`는 언제나 복합 인덱스이고, `index as name`은 언제나 인덱스에 이름을 붙입니다. `audit`에는 `envers`라는 방식을 함께 씁니다. 나중에 다른 감사 방식이 생겨도 지금 있는 파일의 의미는 바뀌지 않습니다.

### 서비스별 식별자와 복합 참조

서비스가 다르면 테이블 이름이 같아도 됩니다. 짧은 이름이 테이블 하나만 가리킨다면 지금까지 쓴 참조는 그대로 동작합니다. 이제 짧은 이름이 여러 테이블에 맞는다면 대상을 `service.table.column`으로 쓰세요.

모델의 `name`, 관계의 양 끝, SVG의 `data-t`, 배치 상자에는 이제 `billing.orders`처럼 서비스 이름을 붙인 식별자를 씁니다. 화면에 보여 줄 짧은 이름은 `ModelTable.label`에 있습니다. 테이블을 찾을 때는 식별자를, 보여 줄 때는 `label ?? name`을 쓰세요. 테이블을 다른 서비스로 옮기면 버전 비교에는 삭제와 추가로 나옵니다. 예전에 공유한 관련 테이블 보기는 짧은 이름에 맞는 테이블이 하나뿐이면 새 식별자로 바뀝니다.

복합 참조는 관계 하나에 `childColumns`와 `parentColumns` 배열로 들어 있고, 이름이 있으면 `constraint`에 있습니다. 예전부터 있던 단수형 컬럼 필드에는 첫 번째 쌍이 들어 있습니다. 배열이 있으면 배열을 쓰세요.
