<!-- of 4e6008f2f481 -->
# 뷰어 넣기

`@jhzlo/resin/viewer`를 쓰면 플레이그라운드의 다이어그램을 직접 만든 페이지에 넣을 수 있습니다. 화면을 움직이고, 확대/축소하고, 테이블을 강조하고, 헤더를 끌어 카드를 옮길 수 있습니다. 카드 아래에는 점 격자가 깔립니다. 테이블, 서비스, 컬럼을 설명하는 패널도 들어 있어서 스키마가 플레이그라운드와 똑같이 보입니다. 조작 버튼과 화면 구성은 페이지의 몫이고, 뷰어는 무엇을 눌렀는지 알려 줍니다.

코드 없이 다이어그램 하나만 보여 주려면 [링크를 프레임에](#a-diagram-in-a-page) 넣으세요.

뷰어는 브라우저에서만 동작합니다. 언어(`@jhzlo/resin`)에는 브라우저가 필요 없습니다. 컴파일만 하거나 파일로 그리기만 하는 페이지는 뷰어를 불러오지 않습니다.

```ts
import ELK from "elkjs/lib/elk.bundled.js";
import { compile, toSvg } from "@jhzlo/resin";
import { Canvas, tableDetails } from "@jhzlo/resin/viewer";
import "@jhzlo/resin/viewer.css";

const { model } = compile(source);
const panel = document.querySelector<HTMLElement>("#panel")!; // marked class="rz-details"

const canvas = new Canvas(document.querySelector<HTMLElement>("#diagram")!, {
  onTap(hit) {
    if (!model) return;
    if (hit.table && hit.header) {
      panel.replaceChildren(tableDetails(model, hit.table, (name) => canvas.reveal(name), () => {}, () => {}) ?? "");
      canvas.focusTable(hit.table);
    } else if (hit.table) canvas.focus?.table(hit.table);
    else canvas.focus?.clear();
  },
});
canvas.setLook(matchMedia("(prefers-color-scheme: dark)").matches);
canvas.setGrid(true);

if (model) canvas.show(await toSvg(model, new ELK(), { ...canvas.drawOptions(), columns: "all" }), true);
```

`Canvas`에 넘긴 요소의 크기는 페이지가 정하고, 캔버스는 그 요소를 가득 채웁니다. 큰 스키마는 페이지가 멈추지 않도록 Web Worker에서 배치하세요. `elkjs/lib/elk-api.js`는 `workerUrl`을 받습니다. Promise를 반환하는 `layout(graph)` 메서드가 있는 객체라면 무엇이든 `toSvg`에 넘길 수 있습니다.

## 페이지에 다이어그램 넣기

ERD나 플로우차트를 코드 없이 페이지에 넣을 수도 있습니다. [읽기 전용 링크](playground.md#sharing-and-exporting)는 플레이그라운드를 편집기 없이 여는 링크입니다. **내보내기** 메뉴에서 **읽기 전용 링크 복사**를 누른 다음, 복사한 링크를 `iframe`에 넣으세요.

```html
<iframe src="https://jhzlo.github.io/resin/playground/flow/#flow:..." title="Refund flow"
  allow="clipboard-write" style="width: 100%; height: 480px; border: 0"></iframe>
```

그림 전체가 프레임에 맞춰집니다. 보는 사람은 확대/축소하고, 플로우차트의 변경을 차례로 넘겨 보고, 서비스를 접고, 그림을 내보낼 수 있습니다. 페이지에 넣은 내용은 바꿀 수 없습니다. `allow="clipboard-write"`가 있으면 프레임 안에서 **이미지 복사**와 링크 복사를 쓸 수 있습니다. 그림은 보는 사람의 시스템 설정에 따라 밝은 테마나 어두운 테마로 열립니다.

**사본 편집**도 프레임 안에서 동작합니다. 하지만 브라우저는 프레임이 저장한 내용을 플레이그라운드 페이지와 따로 보관합니다. 사본을 자기 파일 목록에 두려면 링크를 새 탭에서 열어야 합니다.

링크에는 다이어그램 자체가 들어 있습니다. 그래서 다이어그램을 고치면 페이지의 링크도 바꿔야 합니다. 링크에는 소스 전체도 들어 있어서, 페이지를 열 수 있는 사람은 누구나 소스를 읽을 수 있습니다. 콘텐츠 보안 정책(CSP)이 있는 페이지라면 `frame-src`에 이 주소를 허용하세요.

## 캔버스

| 멤버 | 하는 일 |
|---|---|
| `new Canvas(viewport, options)` | 요소를 넘겨받아 `rz-viewer` 클래스를 붙이고, 그 안의 `.rz-content`에 그림을 넣습니다. `.rz-content`가 없으면 만듭니다. 옵션은 두 가지입니다. `onTap(hit, x, y)`는 움직이지 않고 눌렀다 뗐을 때, `onView(animate)`는 화면을 움직이거나 확대/축소할 때마다 부릅니다 |
| `setLook(dark)` | 밝은 룩과 어두운 룩 중 하나를 고릅니다. 점 격자의 색과 `drawOptions()`가 반환하는 룩이 바뀝니다. 바꾼 뒤에는 다시 그리세요 |
| `drawOptions()` | `toSvg`에 넘길 `look`과 `stage`를 반환합니다. `look`은 `light`나 `dark`이고 `stage`는 `false`입니다. 보드는 캔버스가 직접 칠하므로(그림의 `background` 색, CSS로 그린 점 격자) SVG에는 카드와 연결선만 들어갑니다 |
| `look()` | 지금 캔버스와 같은 모습으로 그림을 따로 그릴 때 쓸 룩: `light`나 `dark`. 내보낼 때는 `stage`의 기본값인 `true`로 그리세요 |
| `show(drawing, fit)` | `toSvg`의 결과나 전에 `show`가 반환한 그림을 캔버스에 올립니다. `fit`이 참이면 화면에 맞춥니다. 화면에 올린 그림을 반환하므로, 나중에 새로 그리지 않고 다시 올릴 수 있습니다. 옮긴 카드의 위치도 그대로입니다 |
| `focus` | `table(name)`, `row(table, column)`, `clear()`: 테이블이나 관계 하나를 강조하고 나머지는 흐리게 합니다 |
| `focusTable(name)`, `focusService(name)` | 테이블을 강조합니다. 서비스가 접혀 있으면 그 테이블의 행을 강조합니다. `focusService`는 카드 하나로 접힌 서비스를 강조합니다 |
| `reveal(name, covered, onlyIfCovered, animate)` | 테이블을 보이는 영역의 가운데로 옮깁니다. `covered`는 오른쪽을 가린 패널의 너비입니다 |
| `revealElement(el, covered, animate)` | 그림의 어느 부분이든 같은 방법으로 옮깁니다. 이미 잘 보이면 그대로 둡니다 |
| `card(name)`, `row(table, column)`, `foldedRow(table)`, `serviceElement(name)` | 카드, 컬럼의 행, 접힌 서비스에서 테이블의 행, 서비스가 그림의 어디에 있는지 알려 줍니다 |
| `view` | 화면 이동과 확대/축소: `fit()`, `zoomBy(factor)`, `actualSize()`, `centerOn(x, y, covered)`, `scale` |
| `setGrid(on)`, `destroy()` | `setGrid`는 점 격자를 켜고 끕니다(요소의 `is-grid` 클래스). `destroy`는 요소와 이벤트 리스너, 그림을 모두 해제합니다 |

점 격자는 화면을 따라 움직입니다. 그림의 원점에서 시작해 24단위마다 점이 하나씩 있고, 이 자리는 따로 그린 그림의 격자와 같습니다. 화면이 부드럽게 움직일 때는 격자도 함께 움직입니다. 많이 축소하면 점을 다섯 개마다 하나만 남깁니다.

카드의 헤더를 끌면 화면 대신 카드가 움직입니다. 연결선은 [라이브러리](library.md) 페이지에 있는 `moveCard`로 다시 그리고, 서비스 영역도 다시 그립니다. `boxes`에도 카드의 새 위치가 들어갑니다. 카드를 옮기는 동안 요소에는 `is-moving` 클래스가 붙습니다. 다른 곳을 끌면 화면이 움직이고, 움직이지 않고 누르면 무엇을 눌렀는지 알려 줍니다.

누른 것은 `hit`에 들어 있습니다. `table`은 누른 카드이고, 접힌 서비스의 카드라면 `serviceCardId(service)`입니다. `column`은 누른 행입니다. `rowTable`은 접힌 서비스의 카드에서 누른 행의 테이블입니다. `service`는 접힌 서비스의 카드나 서비스 영역의 라벨을 눌렀을 때 그 서비스입니다. `header`는 카드의 헤더나 영역의 라벨을 눌렀는지를 나타냅니다. 눌렀을 때 무엇을 할지는 페이지가 정합니다. 플레이그라운드는 헤더를 누르면 테이블 패널을, 행을 누르면 컬럼 카드를, 서비스를 누르면 서비스 패널을 엽니다.

## 세부 정보

`tableDetails(model, table, open, pick, openService, options?)`, `serviceDetails(model, service, open, pick, openService)`, `columnDetails(model, table, column, open)`은 플레이그라운드의 패널을 요소로 반환합니다. 테이블 패널의 맨 위에는 관계 지도가 있습니다. 지도가 작으면 이웃을 눌렀을 때 `open`을 부릅니다. 표시할 테이블이 여섯 칸을 넘으면 현재 테이블은 왼쪽에 두고, 오른쪽에는 스크롤되는 목록을 놓습니다. 이 목록은 테이블이나 컬럼으로 검색할 수 있습니다. 행을 클릭하면 그 참조를 지도 아래에 고정하고, 행의 꺾쇠를 누르면 `open`을 부릅니다.

지도 아래에는 탭이 네 개 있습니다. 컬럼 탭에는 키, 이름, 타입, 설명이 한 줄씩 나오고, NULL을 허용하는 컬럼은 이름 뒤에 `?`가 붙습니다. 인덱스 탭이 그다음이고, 관계 탭에는 관계가 카드로 나옵니다. 카드에는 양쪽 테이블과 컬럼, `1 : 1`이나 `1 : N`, 제약 조건의 이름이 있습니다. DDL 탭에는 복사 버튼이 달린 코드 블록이 있습니다. 컬럼을 누르면 `pick`을 부르고, 패널에 그 컬럼의 페이지를 엽니다. 여기에는 설명 전문, NULL 허용 여부, 키, 값, 참조, 컬럼이 속한 인덱스가 나옵니다.

`options.related(table)`을 주면 지도 아래에 **보드에 관련 테이블만 보기**가 생기고, `options.dialect`로는 어느 데이터베이스의 DDL을 보여 줄지 고릅니다(기본값은 MySQL). 서비스 패널에는 서비스의 테이블, 사용하는 서비스, 이 서비스를 쓰는 곳이 나옵니다. `columnDetails`에는 컬럼 하나의 정보가 나옵니다. 모델에 없는 이름을 주면 `null`을 반환합니다. 패널에서 테이블 이름을 누르면 `open`을, 컬럼을 누르면 `pick`을, 서비스 이름을 누르면 `openService`를 부릅니다. 키는 종류마다 색이 다릅니다. 기본 키는 `--rz-k-pk`, 참조는 `--rz-fk`, 유니크 키는 `--rz-uk`를 씁니다. 패널은 `rz-details` 클래스가 있는 요소 안에 넣으세요.

## 행의 표시 항목

`cardParts(hidden, toggle)`은 카드의 행에 무엇을 보여 줄지 고르는 컨트롤을 반환합니다. 플레이그라운드에서 쓰는 것과 같습니다. 카드의 행 하나를 견본으로 보여 주고(`FK customer_id IX Customer bigint NULL`), 글꼴과 색, 순서는 카드와 같습니다. 항목 위에는 이름이 있습니다. 컬럼 이름을 뺀 나머지 항목은 모두 `aria-pressed`가 있는 버튼이고, 숨긴 항목은 흐려집니다. 항목을 누르면 그 항목(`keys`, `tags`, `descriptions`, `types`, `nulls`, `indexes`)을 넣어 `toggle`을 부릅니다. 숨긴 항목을 기억해 두었다가 `toSvg`에 `hide`로 넘기고, 컨트롤을 다시 만드세요.

```ts
import { CARD_PARTS, type CardPart } from "@jhzlo/resin";
import { cardParts } from "@jhzlo/resin/viewer";

const picker = document.querySelector("#parts")!;
let hide: CardPart[] = [];
const toggle = (part: CardPart) => {
  hide = CARD_PARTS.filter((p) => (p === part) !== hide.includes(p));
  picker.replaceChildren(cardParts(new Set(hide), toggle));
  // draw again with toSvg(model, elk, { ...options, hide })
};
picker.replaceChildren(cardParts(new Set(hide), toggle));
```

## 언어

패널은 영어로 나옵니다. `setLanguage("ko")`나 `setLanguage("ja")`를 부르면 그다음부터 한국어나 일본어로 나옵니다. resin이 그림에 직접 넣는 몇 마디도 함께 바뀝니다. 이미 페이지에 있는 것은 바뀌지 않으므로 첫 다이어그램을 그리기 전에 부르세요. `LANGUAGES`에는 쓸 수 있는 언어가 그 언어로 쓴 이름과 함께 있습니다.

```ts
import { LANGUAGES, setLanguage } from "@jhzlo/resin/viewer";

const asked = navigator.language.split("-")[0];
if (asked in LANGUAGES) setLanguage(asked as keyof typeof LANGUAGES);
```

## 스타일

`@jhzlo/resin/viewer.css`는 캔버스, 세부 정보, 행의 표시 항목에 스타일을 입힙니다. 스타일은 다음 CSS 변수로 바꿉니다. 기본값은 밝은 테마에 맞춰져 있습니다. 페이지에 어울리도록 `:root`나 상위 요소에 값을 설정하고, 어두운 테마의 값도 여기에 함께 설정하세요.

| 변수 | 쓰는 곳 |
|---|---|
| `--rz-ink`, `--rz-muted`, `--rz-faint` | 글자. 진한 것부터 흐린 것 순서입니다 |
| `--rz-rule`, `--rz-panel`, `--rz-code` | 행 사이의 선, 패널의 배경, 칩 |
| `--rz-accent`, `--rz-accent-soft`, `--rz-active-line` | 링크와 고른 행, 포인터 아래의 행 |
| `--rz-k-pk`, `--rz-fk`, `--rz-uk`, `--rz-warn` | 세부 정보의 `PK`와 `NULL`(기본값은 호박색), `FK`와 SQL 키워드(파란색), `UK`와 SQL 문자열(초록색), 서비스 패널의 경고 |
| `--rz-k-fk` | 행의 표시 항목에 있는 키 라벨(기본값은 회색) |
| `--rz-stage` | 첫 그림이 보드의 색을 가져오기 전까지 깔리는 바탕 |
| `--rz-font-body`, `--rz-font-mono` | 글꼴 두 가지 |
