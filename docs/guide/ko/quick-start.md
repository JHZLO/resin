<!-- of 1e4598e0c54d -->
# 빠른 시작

resin을 가장 빨리 써 보는 방법은 [플레이그라운드](https://jhzlo.github.io/resin/playground/)입니다. 브라우저에서 바로 실행되므로 아무것도 설치하지 않아도 됩니다. 이 페이지에서는 저장소에서 스키마를 관리할 때 쓰도록 내 컴퓨터에 resin을 설치하는 방법을 설명합니다.

## 설치

스키마를 관리하는 프로젝트에 npm으로 `@jhzlo/resin`을 설치합니다. Node 22.18 이상이 필요합니다. 그림을 그리려면 배치 엔진인 [elkjs](https://github.com/kieler/elkjs)도 함께 설치해야 합니다.

```bash
npm install --save-dev @jhzlo/resin elkjs
```

이제 프로젝트에서 `resin` 명령을 `npx resin`으로 실행할 수 있습니다. 반드시 설치한 다음에 실행하세요. 설치하지 않은 프로젝트에서 `npx resin`을 실행하면 이름만 같은 다른 npm 패키지를 받아 옵니다. 코드에서 resin을 쓰기 위한 [라이브러리](library.md)도 같은 패키지에 들어 있습니다.

## 파일 그리기

스키마를 `shop.erd` 파일로 저장합니다.

```erd example file=shop.erd
table customers {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders {
  id           bigint    pk
  customer_id  bigint    -> customers
  placed_at    datetime
}
```

이제 파일을 그립니다. resin은 SVG를 표준 출력으로 내보냅니다.

```bash
npx resin shop.erd > shop.svg
npx resin shop.erd --look dark > shop.dark.svg
```

따로 지정하지 않으면 SVG의 배경은 투명하고, 선과 글자 색은 보는 사람의 밝은 테마나 어두운 테마 설정을 따릅니다. 모든 옵션은 [명령줄](cli.md)에 있습니다.

## 오류가 났을 때

없는 테이블을 참조했다고 해 보겠습니다.

```erd invalid
table orders {
  id           bigint    pk
  customer_id  bigint    -> customer
  placed_at    datetime
}
```

resin은 컴파일러와 같은 형식으로 오류를 알려 줍니다. 줄 번호와 열 번호가 나오고, 문제가 있는 자리를 짚어 줍니다. 대부분은 도움말도 함께 나옵니다.

```text
shop.erd:3:29: error: referenced table `customer` is not in this document
  |
3 |   customer_id  bigint    -> customer
  |                             ^^^^^^^^
  = hint: declare it with `external table` if it lives outside this document
```

오류를 만나도 멈추지 않고 계속 읽으므로 한 번 실행해서 여러 오류를 확인할 수 있습니다. 오류가 하나라도 있으면 다이어그램을 출력하지 않고 종료 코드 1로 끝납니다. 메시지 목록은 [진단](diagnostics.md)에 있습니다.
