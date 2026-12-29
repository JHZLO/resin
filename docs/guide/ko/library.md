<!-- of 06c8da90147a -->
# 라이브러리

resin의 본체는 라이브러리입니다. 플레이그라운드와 명령줄은 라이브러리를 감싼 작은 프로그램입니다. npm으로 설치하고, 그림을 그리려면 [elkjs](https://github.com/kieler/elkjs)도 함께 설치합니다.

```bash
npm install @jhzlo/resin elkjs
```

패키지에는 JavaScript와 타입 선언이 들어 있습니다. 화면 이동, 확대/축소, 강조, 점 격자, 테이블 패널까지 플레이그라운드처럼 보여 주는 페이지를 만들려면 `@jhzlo/resin/viewer`를 쓰세요. [뷰어 넣기](embedding.md)에서 설명합니다. 플로우차트는 `@jhzlo/resin/flow`에 따로 있습니다. 아래 [플로우차트](#flowcharts)를 참고하세요.

```ts
import { readFile } from "node:fs/promises";
import ELK from "elkjs";
import { compile, formatDiagnostic, toSvg } from "@jhzlo/resin";

const source = await readFile("schema.erd", "utf8");
const result = compile(source);
for (const d of result.diagnostics) console.error(formatDiagnostic(d, source, "schema.erd"));

if (result.model) {
  const { svg } = await toSvg(result.model, new ELK(), { look: "dark" });
  console.log(svg);
}
```

## compile(source)

문서를 파싱하고, 검사하고, 참조가 가리키는 곳까지 찾는 일을 한 번에 합니다. 반환값은 다음과 같습니다.

| 필드 | 내용 |
|---|---|
| `doc` | 구문 트리. 모든 노드에 위치가 있습니다 |
| `diagnostics` | 오류와 경고. 소스에 나온 순서입니다 |
| `model` | 참조까지 찾은 모델: 테이블, 컬럼, 관계. 오류가 있으면 `null`입니다 |

`formatDiagnostic(d, source, file)`은 진단 하나를 컴파일러 형식의 문자열로 만듭니다. `hasErrors(diagnostics)`는 그중에 오류가 있는지 알려 줍니다.

## toSvg(model, elk, options)

모델을 그리고 `{ svg, width, height, background, boxes, scene }`을 Promise로 반환합니다. `boxes`에는 모든 카드의 위치가 있어서 그림을 꾸미거나 그림 안을 이동하는 페이지에서 쓸 수 있습니다. `background`는 룩의 바탕색이고, `graphite`에서는 `null`입니다. `scene`은 배치가 끝난 그림(카드, 연결선, 서비스 영역)으로, `moveCard`에 넘깁니다. `fold` 옵션으로 접힌 서비스는 상자가 하나이고, 그 상자의 `table`은 `serviceCardId(service)`입니다. `` service `ordering` ``처럼 `service` 뒤에 백틱으로 감싼 서비스 이름이 오는 값입니다. 옵션은 [SVG](svg.md) 페이지에 있습니다.

## moveCard(scene, boxes, table, x, y)

그림을 다시 배치하지 않고 카드 하나를 `(x, y)`로 옮깁니다. 뷰어의 캔버스처럼 카드를 끌어서 옮기는 페이지에서 씁니다. `boxes`에 있는 카드의 상자를 새 상자로 바꾸고, 다시 그려야 할 것을 반환합니다. `box`는 카드의 새 위치입니다. `links`는 카드에 붙은 연결선이고 `[n, svg]` 형태입니다. `svg`는 그림의 `n`번째 `.rz-r` 그룹에 들어갈 내용입니다. `areas`는 서비스 영역(영역의 마스크와 `.rz-services` 그룹)이고, 영역이 없는 그림에서는 `null`입니다. `width`와 `height`는 이제 그림에 필요한 크기입니다. 양쪽 카드가 같은 만큼 움직인 연결선은 경로를 그대로 유지합니다. 카드의 나머지 연결선은 두 카드의 마주 보는 변을 잇고 가운데에서 한 번 꺾입니다. 두 카드가 나란히 있으면 같은 쪽 변에서 나갔다가 되돌아옵니다. 카드는 그림의 위쪽과 왼쪽 가장자리에 닿지 않고, 서비스 영역은 카드의 새 위치에 맞춰 다시 감쌉니다.

resin 자체에는 런타임 의존성이 없습니다. 배치에 필요한 [elkjs](https://github.com/kieler/elkjs)는 직접 넘겨주는 방식이므로, 문서를 검사하기만 하는 코드는 elkjs를 불러오지 않습니다.

## lint(doc)

오류 없이 컴파일한 문서를 [린트 규칙](lint.md)으로 검사하고 지적을 반환합니다. 지적은 소스에 나온 순서대로 담긴 경고이고, `rule`에 규칙 이름이 있습니다. 모든 규칙은 `LINT_RULES`에 있습니다.

```ts
const result = compile(source);
const findings = result.model ? lint(result.doc) : [];
```

## diff(before, after)

두 모델을 비교해서 `model`과 `changes`를 반환합니다. `model`은 새 모델에 없어진 것을 되돌려 놓은 모델입니다. 추가, 삭제, 변경된 테이블과 컬럼, 관계마다 `change: { kind, details }`가 있고, `toSvg`가 이것을 색으로 표시합니다. `changes`는 변경 목록이고, `diffMarkdown(changes)`는 이 목록을 Markdown으로 씁니다. [버전 비교](diff.md)를 참고하세요.

```ts
const { model, changes } = diff(compile(older).model!, compile(newer).model!);
const { svg } = await toSvg(model, new ELK());
console.log(diffMarkdown(changes));
```

## format(source)

`resin fmt`처럼 문서를 resin의 서식으로 고쳐 씁니다. 서식은 [서식 정리](formatting.md)에서 설명합니다. 반환값은 정리한 문서인 `text`와 `diagnostics`입니다. 문법 오류가 있으면 `text`는 `null`이고 `diagnostics`에 오류가 들어 있습니다. 오류가 없으면 `diagnostics`는 비어 있습니다. 바뀌는 것은 공백뿐이고, 결과를 파싱하면 같은 문서가 나옵니다.

```ts
const { text, diagnostics } = format(source);
if (text !== null) await writeFile("schema.erd", text);
```

## toSql(model, options)

모델을 SQL DDL로 씁니다. [SQL 만들기](generating-sql.md)에서 설명합니다. `options.dialect`에는 `SQL_DIALECTS`에 있는 값(`mysql`, `postgres`, `sqlite`, `sqlserver`, `oracle`) 중 하나를 씁니다. `options.service`를 주면 그 서비스의 데이터베이스에 쓸 수 있도록 서비스 하나의 테이블만 씁니다. 반환값은 `sql`과 `notes`이고, `notes`에는 예상과 다르게 쓴 부분을 알리는 줄이 들어 있습니다. 문서에 없는 서비스를 지정하면 예외를 던집니다.

```ts
const { sql, notes } = toSql(compile(source).model!, { dialect: "postgres" });
```

## fromSql(sql, options)

SQL DDL을 resin 소스로 바꿉니다. 플레이그라운드에 SQL을 붙여 넣을 때와 같습니다. 변환 규칙은 [SQL 가져오기](sql.md)에 있습니다. 반환값은 다음과 같습니다.

| 필드 | 내용 |
|---|---|
| `source` | resin 소스. 테이블을 만드는 SQL이 없으면 비어 있습니다 |
| `notes` | 변환하지 못했거나, 변환했지만 주의할 점이 있는 내용: `{ message, line, col }`. 위치는 SQL을 기준으로 합니다 |
| `tables` | 변환한 테이블의 수. 참조 때문에 추가한 외부 테이블은 세지 않습니다 |

| 옵션 | 하는 일 |
|---|---|
| `known` | 결과를 넣을 문서에 이미 있는 테이블의 이름. 이 테이블로 가는 참조는 외부 테이블을 추가하지 않고 있는 테이블을 가리킵니다 |
| `inferReferences` | 외래 키가 없는 `<table>_id` 컬럼도 논리 참조(`~>`)로 읽습니다 |

`looksLikeSql(text)`는 텍스트가 테이블을 만드는 SQL인지 알려 줍니다. 변환할지 말지 정할 때 쓰세요.

## fromSchema(schema, options)

`information_schema`나 드라이버의 메타데이터에서 얻은 것처럼, 이미 데이터로 가지고 있는 스키마를 resin으로 씁니다. `fromSql`과 같은 규칙을 따르므로, 실제 데이터베이스에서 읽은 스키마든 같은 스키마의 DDL이든 똑같은 resin이 됩니다. 반환값 `{ source, notes, tables }`와 옵션도 같습니다. 메모의 `line`은 `tables`에서 그 테이블이 몇 번째인지(1부터), `col`은 테이블에서 그 컬럼이 몇 번째인지를 나타냅니다. 테이블 자체에 대한 메모이면 `col`은 0입니다.

SQL로는 나타낼 수 없는 것도 두 가지 적을 수 있습니다. `kind: "logical"`인 외래 키는 `~>`로, `encrypted: true`인 컬럼은 `enc`로 씁니다.

```ts
const { source } = fromSchema({
  tables: [
    {
      name: "orders",
      comment: "Customer orders",
      columns: [
        { name: "id", type: "bigint", nullable: false },
        { name: "user_id", type: "bigint unsigned", nullable: false },
        { name: "status", type: "enum('PENDING','PAID')", nullable: false },
        { name: "buyer_phone", type: "varchar(255)", nullable: true, encrypted: true },
      ],
      primaryKey: ["id"],
      indexes: [{ name: "ix_orders_user", columns: ["user_id"] }],
      foreignKeys: [{ columns: ["user_id"], table: "users", schema: "accounts", kind: "logical" }],
    },
  ],
});
```

| 필드 | 내용 |
|---|---|
| `tables[].name`, `schema`, `comment` | 테이블 이름, 테이블이 있는 스키마, 주석. 테이블이 둘 이상의 스키마에 나뉘어 있으면 스키마마다 서비스로 씁니다 |
| `columns[]` | `name`, 데이터베이스에서 쓰는 그대로의 `type`(`varchar(255)`, `bigint unsigned`, `enum('A','B')`), `nullable`. 필요하면 `comment`, `values`(타입에 드러나지 않는 허용 값), `encrypted`도 적습니다 |
| `primaryKey` | 기본 키의 컬럼. 키의 순서대로 적습니다 |
| `indexes[]` | `name`, `columns`, `unique`. 기본 키의 인덱스는 넣지 마세요 |
| `foreignKeys[]` | `columns`, 대상 `table`(다른 스키마에 있으면 `schema`도), `references`(순서대로 짝을 이루는 대상 컬럼. 생략하면 기본 키), `name`, `kind`(`physical`이 기본값이고 `logical`도 됩니다) |

## neighbors(model, table, steps)

모델에서 한 테이블과 `steps`번 안에 참조로 이어지는 부분만 꺼냅니다. 1이면 그 테이블과, 그 테이블이 참조하는 테이블, 그 테이블을 참조하는 테이블입니다. 2이면 그 이웃의 이웃까지 들어갑니다. 꺼낸 테이블 사이의 관계도 모두 들어 있습니다. 빠진 테이블로 가는 참조는 컬럼에 남아 있으므로 `toSvg`가 여전히 외래 키로 표시합니다. 플레이그라운드의 관련 테이블 보기가 이 함수를 씁니다.

```ts
const part = neighbors(result.model, "orders", 1);
const { svg } = await toSvg(part, new ELK());
```

## 플로우차트

`@jhzlo/resin/flow`는 [플로우차트](flowcharts.md)를 컴파일하고 그립니다. `.flow` 파일의 소스를 받는다는 점만 빼면 스키마 함수와 똑같이 씁니다.

```ts
import { readFile } from "node:fs/promises";
import ELK from "elkjs";
import { compileFlow, formatDiagnostic, lintFlow, toFlowSvg } from "@jhzlo/resin/flow";

const source = await readFile("checkout.flow", "utf8");
const { doc, model, diagnostics } = compileFlow(source);
const findings = model ? lintFlow(doc) : [];
for (const d of [...diagnostics, ...findings]) console.error(formatDiagnostic(d, source, "checkout.flow"));

if (model) {
  const { svg } = await toFlowSvg(model, new ELK(), { look: "dark", direction: "down" });
  console.log(svg);
}
```

`compileFlow(source)`는 `compile`처럼 `doc`, `model`, `diagnostics`를 반환합니다. 모델에는 흐름의 `shapes`, `connections`, `services`가 있습니다. `placed`는 문서에 `layout` 블록이 있는지를 나타냅니다. 연결의 `outcome`은 소스에 쓴 `pass`나 `fail`이고, 쓰지 않았으면 `null`입니다. 라벨이 그냥 yes나 no인 연결도 `null`입니다. 도형의 `color`는 [`colors` 블록](flowcharts.md#colors)에서 준 색으로, `SHAPE_COLORS`에 있는 값 중 하나이거나 `null`입니다. `legend`에는 색의 뜻이 문서에 나온 순서대로 `{ color, text }`로 들어 있습니다. 서비스의 `area`는 `layout`에서 준 크기이거나 `null`입니다. `lintFlow(doc)`은 [플로우차트의 린트 규칙](flowcharts.md#lint-rules)을 검사하고, 규칙은 `FLOW_LINT_RULES`에 있습니다.

`toFlowSvg(model, elk, options)`는 `{ svg, width, height, scene }`을 Promise로 반환합니다. `scene`에는 모든 도형, 연결선, 서비스 영역의 위치가 있고, `scene`의 `legend`에는 그림에 나온 색의 뜻이 어디에 있는지 들어 있습니다. ELK는 `layout` 블록이 없는 흐름과 접힌 서비스가 있는 흐름을 배치할 때 씁니다. 레인으로 나눈 흐름에서는 ELK를 부르지 않습니다. 레인으로 나누려면 접지 않은 서비스가 하나 이상 있어야 합니다.

| 옵션 | 값 | 기본값 |
|---|---|---|
| `look` | `graphite`, `light`, `dark`. [스키마](svg.md#looks)와 같습니다 | `graphite` |
| `direction` | `right`, 또는 위에서 아래로 읽는 `down` | `right` |
| `lanes` | 서비스마다 [레인](flowcharts.md#lanes)을 하나씩 만들고, 흐름이 레인을 순서대로 지나가게 합니다 | `false` |
| `view` | [현재와 변경 후](flowcharts.md#as-is-and-to-be)를 담은 흐름의 보기: `changes`, `both`, `as-is`, `to-be`. `FLOW_VIEWS`에 있습니다 | `changes` |
| `fold` | [카드 하나로 접어 그릴 서비스](flowcharts.md#folded-services)의 이름. 흐름에 없는 이름은 무시합니다 | 없음 |
| `standalone` | 선과 글자 색이 보는 사람의 테마를 따르도록 스타일을 넣습니다. `<img>`로 넣는 파일에 씁니다 | `false` |

`both`에서 두 버전 위에 붙는 제목처럼 resin이 그림에 직접 넣는 말은 영어입니다. `setLanguage("ko")`나 `setLanguage("ja")`를 부르면 그다음부터 한국어나 일본어로 나옵니다. `toSvg`도 마찬가지입니다. `diffMarkdown`과 `diffFlowMarkdown`이 변경을 설명하는 말도 바뀝니다. 문서에 적은 이름과 텍스트는 그대로입니다.

`parseFlow`, `checkFlow`, `lowerFlow`는 `compileFlow`가 차례로 실행하는 단계입니다.

현재와 변경 후를 담은 흐름의 모델에서는 달라진 도형과 연결에 `change`가 있습니다. `change`에는 `kind`(`added`, `removed`, `changed`), `details`, 그리고 현재의 모습인 `was`가 들어 있습니다. 이런 모델을 다루는 함수는 세 가지입니다.

- `diffFlow(before, after)`는 모델 두 개를 합쳐 이런 모델 하나로 만듭니다. 파일 두 개를 비교할 때 씁니다.
- `flowVersion(model, "as-is")`는 한쪽 버전만 꺼내 변경 표시가 없는 모델로 만듭니다. `"to-be"`를 주면 다른 쪽을 꺼냅니다. 연결의 `index`는 문서의 연결 목록에서 몇 번째 줄인지를 0부터 센 값입니다. 내용이 같은 `-` 줄과 `+` 줄이 합친 모델에서 연결 하나가 되면, `index`는 `+` 줄을, `asIsIndex`는 `-` 줄을 가리킵니다.
- `diffFlowMarkdown(model)`은 변경 목록을 Markdown으로 씁니다.

`foldFlow(model, names)`는 `fold` 옵션이 모델에 하는 일을 직접 합니다. 변경이 있는 모델에도 쓸 수 있습니다. `names`에 있는 서비스마다 도형들이 없어지고 `card`가 있는 도형 하나가 들어갑니다. `card`에는 `service`와 `description`, 도형의 수인 `count`가 있습니다. 도형의 `name`은 `` service `mail` ``처럼 `service` 뒤에 백틱으로 감싼 서비스 이름이 오는 값입니다. 여러 연결을 대신하는 연결에는 원래 연결이 `parts`에 들어 있습니다.

## 단계별 함수

`parse`, `check`, `lower`는 `compile`이 차례로 실행하는 단계입니다. 구문 트리가 필요한 편집기나 검사만 하는 린터처럼 한 단계만 필요한 도구를 위해 따로 내보냅니다.

## 테이블 식별자와 복합 관계

서비스에 속한 테이블의 `name`에는 `billing.orders`처럼 서비스 이름이 붙어 있고, 짧은 이름은 `label`에 있습니다. 관계나 `neighbors`에는 `name`을, 화면에 보여 줄 때는 `label ?? name`을 쓰세요. 서비스 밖에 있고 이름에 점이 들어간 테이블은 식별자를 따옴표로 감쌉니다. 서비스에 속한 테이블의 식별자와 겹치지 않게 하기 위해서입니다.

복합 외래 키도 `model.relations`에서는 항목 하나입니다. `childColumns ?? [childColumn]`과 `parentColumns ?? [parentColumn]`을 순서대로 짝지어 읽으세요. 이름이 있으면 `constraint`에 있습니다. `ModelTable.foreignKeys`에는 선언한 복합 외래 키가 모두 있습니다.
