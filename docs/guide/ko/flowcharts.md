<!-- of d97be16dd10a -->
# 플로우차트

resin은 플로우차트도 그립니다. 플로우차트는 `.flow`로 끝나는 별도의 파일에 씁니다. 도형에 뜻이 드러나는 이름을 붙이고 어디로 이어지는지 적으면, resin이 흐름을 검사하고 그립니다.

```flow example file=checkout.flow "답이 두 개인 갈림길. 하나는 앞 단계로 돌아갑니다"
start   cart      "Cart is ready"
step    charge    "Charge the card"
choice  accepted  "Payment accepted?"
end     thanks    "Show the receipt"

cart     -> charge
charge   -> accepted
accepted -> thanks  "yes"
accepted -> charge  "no"
```

문서에는 어떻게 그릴지가 아니라 흐름의 내용을 적습니다. 그래서 그림으로 그릴 뿐 아니라 검사할 수도 있습니다. 도형의 [색](#colors)과 [위치](#layout)처럼 직접 고르는 것은 문서 끝에 별도의 블록으로 적습니다. 그림은 [명령줄](cli.md#flowcharts), [라이브러리](library.md#flowcharts), [플레이그라운드](playground.md#flowcharts)에서 그릴 수 있습니다. 플레이그라운드에서는 보드에 직접 그리고 소스는 resin에 맡겨도 됩니다.

npm 패키지는 1.1.0부터 플로우차트를 읽습니다. 텍스트의 `\n`과 `colors`는 1.2.0부터, 색의 뜻은 1.3.0부터 읽습니다. 레인과 접힌 서비스도 1.3.0부터 그립니다.

## 도형

도형은 종류, 이름, 큰따옴표로 감싼 텍스트 순서로 씁니다. 텍스트를 생략하면 도형에 이름이 나옵니다. 긴 텍스트는 자동으로 줄이 바뀝니다. 원하는 곳에서 줄을 바꾸려면 `end done "Call them back\nand close the case"`처럼 `\n`을 넣으세요. 화살표와 서비스의 텍스트는 문서에 한 줄로 씁니다.

| 종류 | 뜻 | 모양 |
|---|---|---|
| `start` | 흐름이 시작하는 곳 | 속을 채운 알약 |
| `step` | 하는 일 | 카드 |
| `choice` | 질문. 흐름은 답 중 하나로 이어집니다 | 마름모 |
| `store` | 보관하는 데이터. 테이블, 큐, 캐시 등 | 원통 |
| `end` | 흐름이 끝나는 곳 | 테두리가 굵은 알약 |

```flow example file=signup.flow direction=down "종류마다 도형 하나씩"
start   visit    "Sign-up form sent"
choice  fresh    "Is the email new?"
step    create   "Create the account"
store   users
end     welcome  "Show the welcome page"
end     signin   "Ask to sign in"

visit  -> fresh
fresh  -> create  "yes"
fresh  -> signin  "no"
create -> users
create -> welcome
```

이름을 쓰는 방법은 스키마와 같습니다. 영문자, 숫자, 밑줄을 쓸 수 있고, 다른 문자가 들어가면 `` step `send-mail` ``처럼 백틱으로 감쌉니다. 이름은 한 문서에서 한 번만 쓸 수 있습니다. `step`이나 `end` 같은 단어는 도형을 적는 줄의 맨 앞에서만 키워드입니다. 그래서 도형 이름을 `start`로 지어도 되고, `start -> pay`는 연결로 읽습니다. `a -> pass`도 마찬가지로 이름이 `pass`인 도형으로 가는 연결입니다.

`%%`부터 줄 끝까지는 주석입니다.

## 연결

연결은 한 줄에 하나씩 쓰며, 잇는 도형보다 위에 써도 되고 아래에 써도 됩니다.

| 쓰는 법 | 뜻 | 선 |
|---|---|---|
| `a -> b` | `a` 다음에 `b`가 일어납니다 | 실선 |
| `a ~> b` | `a`가 `b`에 넘겨주고 기다리지 않습니다. 메시지, 이벤트, 작업 등 | 점선 |

뒤에 큰따옴표로 붙인 텍스트는 화살표의 라벨입니다. `choice`에서 나가는 화살표에는 답을, 다른 화살표에는 넘겨주는 내용을 적습니다.

```flow example file=upload.flow direction=down "페이지는 섬네일을 기다리지 않습니다"
start  upload  "Photo uploaded"
step   save    "Save the original"
end    done    "Show the photo"
step   resize  "Make thumbnails"
store  photos

upload -> save
save   -> done
save   ~> resize  "photo saved"
resize -> photos
```

연결 하나는 도형 두 개를 잇습니다. 여러 도형을 잇달아 이을 때는 화살표마다 한 줄씩 씁니다. 화살표나 라벨이 다르면 같은 두 도형을 여러 번 연결할 수 있고, 도형을 자기 자신에게 연결할 수도 있습니다.

## 긍정 답과 부정 답

예라고 적힌 화살표는 초록, 아니요라고 적힌 화살표는 빨강으로 그립니다. 라벨도 같은 색입니다. 그래서 일이 잘 풀리는 길을 한눈에 따라갈 수 있습니다. 예나 아니요가 아닌 답이라면 라벨 앞에 `pass`나 `fail`을 써서 좋은 쪽인지 나쁜 쪽인지 알려 주세요.

| 쓰는 법 | 뜻 | 색 |
|---|---|---|
| `a -> b "yes"`, `a -> b pass "in stock"` | 흐름이 순조롭게 이어집니다 | 초록 |
| `a -> b "no"`, `a -> b fail "sold out"` | 순조롭지 않습니다. 무언가 없거나, 거절됐거나, 고장 났습니다 | 빨강 |
| `a -> b "by card"` | 둘 다 아니거나 상관없습니다. 예와 아니요가 아닌 말로 적으세요 | 회색 |

```flow example file=parcel.flow direction=down "여기서는 예가 부정 답입니다"
start   packed   "Parcel is packed"
choice  missing  "Is anything missing?"
choice  address  "Is the address complete?"
end     sent     "Hand it to the courier"
end     hold     "Put it on hold"

packed  -> missing
missing -> address  pass "no"
missing -> hold     fail "yes"
address -> sent     "yes"
address -> hold     "no"
```

예가 좋은 답인지는 질문에 따라 다릅니다. "빠진 것이 있나요?"라는 질문에는 예가 좋은 답이 아닙니다. 이럴 때 앞에 `pass`나 `fail`을 쓰면 라벨의 예나 아니요보다 우선합니다. "모두 들어 있나요?"처럼 질문을 뒤집으면 `pass`와 `fail`을 쓰지 않아도 됩니다.

resin은 영어의 yes와 no, 한국어의 `예`, `네`, `아니오`, `아니요`, 일본어의 `はい`, `いいえ`를 알아봅니다. `"no, too late"`처럼 뒤에 말이 더 있어도 됩니다. `pass`와 `fail`은 어떤 언어에서나 쓸 수 있고, `choice`에서 나가는 화살표가 아니어도 붙일 수 있습니다. 색만으로는 어떤 답인지 알 수 없으므로 라벨도 함께 적어 두세요.

## 서비스

`service name "description" { ... }` 안에는 한 서비스가 맡는 도형을 씁니다. 그림에서는 도형을 둘러싼 영역이 됩니다. 설명은 생략해도 됩니다.

자동 배치는 제목이 들어갈 자리를 비워 둡니다. 영역끼리 겹치면 제목은 위쪽 가장자리의 빈 곳으로 옮겨 갑니다. 긴 제목은 말줄임표로 끝납니다. 보드에서 영역에 포인터를 올리면 이름과 설명을 모두 읽을 수 있습니다.

```flow example file=orders.flow direction=down "서비스 두 개: 주문 서비스는 메일을 기다리지 않습니다"
service orders "Order service" {
  start  placed   "Order placed"
  step   reserve  "Reserve the stock"
  end    ready    "Ready to ship"
}

service mail "Mail service" {
  step   write  "Write the mail"
  end    sent   "Mail sent"
}

placed  -> reserve
reserve -> ready
reserve ~> write  "order confirmed"
write   -> sent
```

연결은 서비스 밖에 씁니다. 가장 중요한 연결은 한 서비스에서 다른 서비스로 넘어가는 연결이기 때문입니다. 서비스 안에 서비스를 넣을 수는 없습니다. 서비스 밖에 쓴 도형은 어느 서비스에도 속하지 않습니다.

### 접힌 서비스

긴 흐름을 서비스 단위로 보려면 서비스를 접으세요. `resin --services`는 서비스마다 카드 하나를 그리고, 카드에 이름, 설명, 도형 수를 적습니다. [플레이그라운드](playground.md#folded-services)에서는 버튼으로 접고 서비스를 하나씩 펼쳐 봅니다. 문서는 바뀌지 않습니다.

접힌 서비스 안의 연결은 그리지 않고, 경계를 넘는 연결은 카드에서 끝납니다. 양 끝이 같은 연결이 여럿이면 선의 종류(실선, 점선)와 답의 종류가 같은 것끼리 화살표 하나로 합칩니다. 합친 화살표에는 `paid / sent`처럼 각각의 라벨을 모두 적습니다. 한 줄에 다 들어가지 않으면 `paid and 3 more`처럼 남은 개수를 적습니다. 한국어 플레이그라운드에서는 `paid 외 3개`로 나옵니다. 서비스 밖의 도형은 그대로 그립니다.

[`layout` 블록](#layout)은 전체 흐름의 위치를 적은 것이므로, 서비스를 접은 흐름은 항상 자동으로 배치합니다.

## 방향

resin은 도형을 왼쪽에서 오른쪽으로 자동 배치합니다. 문서에 적은 순서와 상관없이 흐름에서 앞서는 도형이 앞에 놓입니다. 같은 문서를 위에서 아래로 그릴 수도 있습니다. 흐름이 길거나 페이지가 좁을 때 알맞습니다. 방향은 그릴 때 고르며 문서에는 적지 않습니다. 명령줄에서는 `--down`, 라이브러리에서는 `direction: "down"`, 플레이그라운드에서는 화살표 버튼으로 바꿉니다.

```flow example file=checkout.flow direction=down "첫 예제를 위에서 아래로 그린 그림"
start   cart      "Cart is ready"
step    charge    "Charge the card"
choice  accepted  "Payment accepted?"
end     thanks    "Show the receipt"

cart     -> charge
charge   -> accepted
accepted -> thanks  "yes"
accepted -> charge  "no"
```

```bash
npx resin checkout.flow > checkout.svg
npx resin checkout.flow --down > checkout.down.svg
```

## 레인

여러 서비스를 거치는 흐름에서는 누가 무엇을 하는지만큼 일이 일어나는 순서도 중요합니다. 레인을 켜면 서비스마다 레인이 하나씩 나란히 놓이고, 흐름이 순서대로 레인을 지나갑니다. 흐름이 오른쪽으로 가면 레인은 행이 되고, 아래로 가면 열이 됩니다.

```flow example file=repair.flow direction=down lanes=on "누가 무엇을 언제 하는지"
service counter "Where bikes come in" {
  start  brought  "Bike is brought in"
  end    call     "Owner gets a call"
  end    ready    "Bike is picked up"
}

service workshop {
  step   look     "Look it over"
  choice worth    "Worth repairing?"
  step   repair   "Repair it"
}

service stock {
  step   parts    "Put the parts aside"
  store  shelf    "parts"
}

brought -> look
look    -> worth
worth   -> parts   "yes"
worth   -> call    "no"
parts   -> shelf
parts   -> repair
repair  -> ready
```

레인도 방향처럼 그릴 때 고르며 문서에는 적지 않습니다. 명령줄에서는 `--lanes`, 라이브러리에서는 `lanes: true`, 플레이그라운드에서는 화살표 옆의 버튼을 씁니다.

```bash
npx resin repair.flow --down --lanes > repair.svg
```

- 레인은 문서에 서비스를 쓴 순서대로 놓이고 길이가 모두 같습니다.
- 화살표는 흐름의 방향으로 갑니다. 이전 단계로 돌아가는 화살표만 예외입니다.
- 어느 서비스에도 속하지 않은 도형은 레인 바깥에서 흐름과 만나는 쪽에 놓입니다.
- [접힌 서비스](#folded-services)의 카드는 그 서비스의 레인이 있을 자리에 놓입니다. 서비스를 모두 접으면 레인이 없습니다.
- [현재와 변경 후](#as-is-and-to-be)를 담은 흐름에서 서비스를 옮긴 도형은 새 레인에 놓입니다. 현재 버전의 도형도 새 레인에 놓이고, 원래 어느 서비스에 있는지는 도형에 적힙니다.
- [배치](#layout)가 있으면 도형과 서비스는 거기에 적힌 자리에 그대로 있습니다.

## 색

어떤 도형을 눈에 띄게 하려면 연결 뒤에 `colors` 블록을 추가하세요. 한 줄에 도형 이름과 테두리 색을 하나씩 적습니다. 색은 `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`입니다. 색 이름 뒤에 큰따옴표로 텍스트를 쓰면 그 색의 뜻이 되고, 플로우차트 아래에 범례로 나옵니다.

```flow example file=claim.flow direction=down "사람이 직접 하는 단계는 파랑입니다"
start   claim   "Claim comes in"
step    check   "Check the policy"
choice  large   "Above the limit?"
step    visit   "Visit the customer"
step    decide  "Decide on the claim"
end     paid    "Pay it out"

claim  -> check
check  -> large
large  -> visit   "yes, look at the damage"
large  -> paid    "no"
visit  -> decide
decide -> paid

colors {
  blue    "A person does this"
  visit   blue
  decide  blue
}
```

이 블록을 직접 쓸 일은 드뭅니다. [플레이그라운드](playground.md#flowcharts)에서 도형 위의 선택 막대로 색을 고르고 그 아래에 뜻을 적으면 됩니다.

- 색의 톤은 룩마다 다릅니다. 어느 룩에서나 배경과 구별되는 톤을 씁니다.
- 색의 뜻은 자유롭게 정하세요. resin은 해석하지 않으므로 색이 있든 없든 흐름 검사와 자동 배치의 결과는 같습니다. 모든 사람이 색을 구별할 수 있는 것은 아니므로, 도형의 텍스트는 색 없이도 이해할 수 있어야 합니다.
- 색 하나에는 뜻이 하나만 있습니다. 범례에는 문서에 적은 순서대로 나오고, 그림에 그 색을 쓴 도형이 없으면 빠집니다.
- 이름 뒤에 무엇이 오는지에 따라 뜻이 달라집니다. `blue "By hand"`는 파랑의 뜻을 적은 줄이고, `blue red`는 이름이 `blue`인 도형을 빨강으로 칠하는 줄입니다. 백틱으로 감싼 이름은 언제나 도형입니다.
- 직접 색을 고를 수 있는 것은 도형뿐입니다. 연결선의 색은 [답의 뜻](#good-and-bad-answers)에 따라 정해집니다.

## 배치

도형을 원하는 자리에 두려면 문서 끝에 `layout` 블록을 추가하세요. 한 줄에 도형 이름과 중심의 위치를 적습니다. x는 오른쪽으로, y는 아래쪽으로 커집니다. 음수도 쓸 수 있습니다.

```flow example file=review.flow "모든 도형이 배치에 적은 자리에 있습니다"
start   draft   "Draft is ready"
step    review  "Review it"
choice  good    "Good to go?"
end     live    "Publish"

draft  -> review
review -> good
good   -> live   "yes"
good   -> draft  "no"

layout {
  draft   0,0
  review  240,0
  good    240,144
  live    0,144
}
```

이 블록도 직접 쓸 일은 드뭅니다. [플레이그라운드](playground.md#flowcharts)에서 도형을 끌면 저절로 적힙니다. 흐름과 떨어져 있어서, 도형을 옮겨도 흐름을 적은 줄은 바뀌지 않습니다.

- 위치를 적지 않은 도형은 그 도형으로 이어지는 도형 옆의 빈자리에 놓입니다. 크기를 정한 서비스 영역이 있으면 그 서비스의 첫 도형은 영역 안에 놓입니다.
- 연결선은 도형이 어디에 있든 도형을 피해 갑니다.
- 배치가 있을 때 방향은 위치를 적지 않은 도형을 어느 쪽에 놓을지, 연결선을 어느 면에 붙일지만 정합니다. 레인은 갈림길의 답이 어느 면으로 나갈지만 정합니다.
- 블록을 지우면 resin이 다시 자동으로 배치합니다. 흐름의 내용은 그대로입니다.

### 서비스의 크기

서비스 영역은 도형에 꼭 맞게 그려지고 도형을 따라 움직입니다. 더 넓게 하려면 크기를 적으세요. `service`와 이름을 쓰고 왼쪽 위 모서리의 위치, 너비와 높이를 차례로 적습니다.

```flow example file=desk.flow "앞으로 들어올 도형을 위해 자리를 비워 둔 영역"
service desk "Help desk" {
  start  call   "Call comes in"
  step   note   "Write it down"
}
end      done   "Call them back"

call -> note
note -> done

layout {
  service desk  -78,-66 432,204
  call   0,0
  note   204,0
  done   456,0
}
```

영역이 도형을 자르는 일은 없습니다. 도형이 적어 둔 크기를 벗어나면 영역을 그만큼 넓혀 그립니다. 크기를 적은 서비스는 도형이 아직 없어도 그립니다. 플레이그라운드에서는 숫자를 적는 대신 [가장자리를 끌면](playground.md#services-on-the-board) 됩니다.

## 현재와 변경 후

앞으로 바꿀 흐름은 두 버전을 한 문서에 담을 수 있습니다. 지금의 흐름이 **현재**(as is), 바뀔 흐름이 **변경 후**(to be)입니다. 한 버전에만 있는 줄 앞에 표시를 붙이세요. 나머지는 두 버전에 모두 있으므로 한 번만 씁니다.

| 표시 | 현재 | 변경 후 |
|---|---|---|
| 없음 | 있음 | 있음 |
| `-` | 있음 | 없음 |
| `+` | 없음 | 있음 |

```flow example file=refund.flow direction=down "흐름에 표시한 변경점"
  start  asked    "Refund asked for"
- step   approve  "Wait for the manager"
- step   pay      "Transfer it by hand"
+ step   pay      "Refund the card"
+ store  refunds
  end    done     "Customer has the money"

  asked   -> approve
  approve -> pay
+ asked   -> pay
- pay     -> done     "in 5 days"
+ pay     -> done     "the same day"
+ pay     ~> refunds
```

- **바뀌는 도형**은 같은 이름으로 `-` 줄과 `+` 줄을 한 번씩 씁니다. 두 줄은 텍스트, 종류, 서비스가 서로 달라도 됩니다. 바뀌는 연결도 똑같이 씁니다.
- **삭제한 도형에 이어진 연결**은 도형과 함께 없어집니다. 그래서 위의 `asked -> approve`에는 표시가 필요 없습니다.
- **서비스**에는 표시를 붙이지 않습니다. 서비스는 안에 도형이 있는 버전에만 그려집니다. 도형이 하나도 없는 서비스는 두 버전에 모두 그려집니다.
- **색**과 **위치**, 서비스의 크기는 두 버전에 함께 적용됩니다. 그래서 바뀌지 않는 것은 모양도 자리도 그대로입니다. 색이 있는 도형은 바뀌어도 그 색을 유지하고, 어떻게 바뀌었는지는 배지로 보여 줍니다. 색의 뜻은 `both`로 두 그림을 나란히 그려도 한 번만 나옵니다.

### 그리는 방법 네 가지

| 보기 | 보여 주는 것 |
|---|---|
| `changes` | 두 버전을 겹치고 추가, 삭제, 변경된 곳을 표시합니다. 기본값입니다 |
| `both` | 두 버전을 나란히 놓습니다. 각각 그 버전의 모습대로 그리고, 달라진 곳 뒤에 띠를 깝니다 |
| `as-is` | 현재 흐름만 그립니다 |
| `to-be` | 변경 후의 흐름만 그립니다 |

네 가지 보기는 배치를 함께 씁니다. 도형마다 두 버전 중 더 큰 쪽이 들어갈 자리를 비워 두고, 직접 정한 위치는 그대로 지킵니다.

도형이 `desk`에서 `team`으로 옮겨 가면 `both`는 양쪽 도형에 "In desk"와 "In team"을 각각 적습니다. 한국어 플레이그라운드에서는 "desk 서비스"와 "team 서비스"로 나옵니다. 보드에서 둘 중 하나를 선택하면 어디에서 어디로 옮겼는지 볼 수 있습니다. `changes`에는 "desk → team"이라고 나옵니다.

라벨이 없는 화살표가 `pass`에서 `fail`로 바뀌면 `both`는 화살표에 이 단어를 적습니다. `changes`에서는 이전 답에 취소선을 긋습니다. 라벨이 이미 예와 아니요라면 단어를 따로 적지 않습니다.

```flow example file=refund.flow direction=down view=both "같은 문서의 두 버전을 나란히 놓은 그림"
  start  asked    "Refund asked for"
- step   approve  "Wait for the manager"
- step   pay      "Transfer it by hand"
+ step   pay      "Refund the card"
+ store  refunds
  end    done     "Customer has the money"

  asked   -> approve
  approve -> pay
+ asked   -> pay
- pay     -> done     "in 5 days"
+ pay     -> done     "the same day"
+ pay     ~> refunds
```

보기도 방향처럼 그릴 때 고릅니다. 명령줄에서는 `--view both`, 라이브러리에서는 `view: "both"`, 플레이그라운드에서는 보드 위의 버튼을 씁니다.

```bash
npx resin refund.flow --view both > refund.svg
npx resin refund.flow --markdown
```

`--markdown`은 PR이나 티켓에 붙이기 좋게 변경점을 목록으로 출력합니다.

```text
- \- step `approve` removed: Wait for the manager
- ~ step `pay` changed: text Transfer it by hand → Refund the card
- \+ store `refunds` added
- \- connection `asked -> approve` removed
- \- connection `approve -> pay` removed
- \+ connection `asked -> pay` added
- ~ connection `pay -> done` changed: label in 5 days → the same day
- \+ connection `pay ~> refunds` added
```

표시를 직접 쓰지 않아도 됩니다. [플레이그라운드](playground.md#as-is-and-to-be)에서 흐름을 원하는 모습으로 고치면 바꾼 곳에 표시가 저절로 붙습니다.

파일을 두 개로 나눠도 됩니다. [`resin diff`](diff.md#flowcharts)는 한 `.flow` 파일에서 다른 파일로 바뀐 점을 같은 네 가지 보기로 그립니다.

## 검사

오류가 있으면 그림을 그리지 않습니다. 스키마와 마찬가지로 오류에는 줄 번호, 열 번호, 도움말이 나옵니다.

```text
checkout.flow:7:13: error: no shape is called `acepted`
  |
7 | charge   -> acepted
  |             ^^^^^^^
  = hint: did you mean `accepted`?
```

| 오류 | 해결 방법 |
|---|---|
| 연결에서 나온 ``no shape is called `x` `` | 이름을 바로잡거나 도형을 추가하세요 |
| ``unknown kind of shape `x` `` | 도형의 종류는 `start`, `step`, `choice`, `store`, `end`입니다 |
| ``duplicate shape `x` ``, ``duplicate service `x` `` | 도형끼리, 서비스끼리 이름이 겹치지 않게 하세요. 도형을 바꾸는 것이라면 이전 줄에 `-`, 새 줄에 `+`를 붙이세요 |
| `a connection joins two shapes` | 다음 화살표는 새 줄에 쓰세요 |
| ``service `s` is missing its closing `}` ``, `` `colors` is missing its closing `}` ``, `` `layout` is missing its closing `}` `` | 표시된 줄 앞에 `}`를 추가하세요. 오류가 블록의 첫 줄을 가리키면 블록 끝에 추가합니다 |
| ``unexpected `}` ``, ``unexpected `{` `` | 남는 중괄호를 지우거나 블록의 첫 줄을 제대로 쓰세요 |
| `connections are written outside services` | 서비스를 닫는 `}` 아래로 옮기세요 |
| `services cannot be nested` | 바깥 서비스를 닫은 뒤에 다른 서비스를 여세요 |
| `` `a -> b` is in neither version `` | 한 도형은 현재에만, 다른 도형은 변경 후에만 있습니다. 같은 버전에 있는 도형끼리 연결하세요 |
| `a service has no mark`, `` `colors` has no mark ``, `` `layout` has no mark `` | 안에 있는 도형에 표시를 붙이거나 표시를 지우세요 |
| ``a document has one `colors` ``, ``a document has one `layout` `` | 두 블록의 줄을 하나로 합치세요 |
| ``duplicate color for `x` ``, ``duplicate position for `x` ``, ``duplicate size for `x` ``, ``duplicate meaning for `x` `` | 도형마다 한 줄, 서비스마다 한 줄, 색의 뜻마다 한 줄만 남기세요 |
| ``unknown color `x` `` | 색은 `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`입니다 |
| ``the area of `x` has no size`` | 너비와 높이를 0보다 크게 적거나 줄을 지우세요 |

경고 세 가지는 그림에 영향을 주지 않습니다. 하나는 `the same connection is already there`이고, 나머지 둘은 `colors`나 `layout`의 줄에서 나오는 ``no shape is called `x` ``와 ``no service is called `x` ``입니다.

## 린트 규칙

린트 규칙은 컴파일은 되지만 덜 만든 것처럼 보이는 흐름을 찾습니다. 명령줄에서는 `--lint`로, 라이브러리에서는 `lintFlow`로 검사합니다. 플레이그라운드는 그리는 동안 계속 검사합니다.

| 규칙 | 찾는 것 |
|---|---|
| `choice-exits` | 나가는 길이 둘보다 적은 `choice` |
| `choice-label` | `choice`에서 나가지만 어떤 답인지 적지 않은 화살표 |
| `no-way-in` | 들어오는 화살표가 없는 도형. `start`는 제외합니다 |
| `no-way-out` | 나가는 화살표가 없는 `step`이나 `start`. `end`나 연결이 빠졌습니다 |
| `unused-color` | 뜻을 적었지만 어느 도형에도 쓰지 않은 색 |

```flow
start   cart      "Cart is ready"
step    charge    "Charge the card"
choice  accepted  "Payment accepted?"
step    receipt   "Show the receipt"

cart     -> charge
charge   -> accepted
accepted -> receipt  "yes"
accepted -> charge
```

```text
checkout.flow:4:9: warning: `receipt` leads nowhere [no-way-out]
  |
4 | step    receipt   "Show the receipt"
  |         ^^^^^^^
  = hint: connect it to the next shape, or make it an `end`

checkout.flow:9:1: warning: a way out of `accepted` does not say which answer it is [choice-label]
  |
9 | accepted -> charge
  | ^^^^^^^^^^^^^^^^^^
  = hint: add the answer: `accepted -> charge "no"`
```

[표시](#as-is-and-to-be)가 있는 문서에서는 두 버전을 각각 하나의 흐름으로 검사합니다. 한 버전에서만 나온 지적에는 ``to be, nothing leads to `refunds` ``처럼 어느 버전인지 함께 나옵니다.

## 다이어그램에서

플로우차트의 룩은 스키마와 같습니다. 배경이 없는 `graphite`와 화이트보드인 `light`, `dark`가 있습니다. [기본 SVG 파일](svg.md#looks)은 보는 사람의 밝은 테마나 어두운 테마 설정에 맞춰 선과 글자 색을 바꿉니다. 도형의 크기는 텍스트에 맞추고, 긴 텍스트는 줄을 바꿉니다.

연결선은 도형을 피해 직각으로 꺾입니다. 색이나 종류가 다른 화살표는 되도록 서로 다른 면에 붙습니다. 화살표는 면의 가운데에 닿고, 화살표가 많은 도형에서는 가운데에서 조금씩 떨어져 닿을 수 있습니다.

화살표의 라벨은 선을 끊은 자리에 들어갑니다. 짧은 화살표에서는 라벨이 선 옆에 놓일 수 있습니다. 긴 라벨은 문서에는 한 줄로 쓰지만 그림에서는 줄이 바뀝니다. 라벨 밑을 지나는 다른 선도 그 자리에서 끊어집니다. 자동으로 배치한 흐름과 직접 배치한 흐름을 같은 규칙으로 그립니다. 같은 문서에서는 항상 같은 SVG가 나옵니다.

[색](#colors)의 뜻은 플로우차트 아래에 왼쪽 가장자리부터 나옵니다. 색마다 작은 견본이 있고 옆에 뜻이 적힙니다. 그림의 폭을 넘으면 줄이 바뀝니다. 뜻을 적은 색이 없으면 아무것도 나오지 않습니다.

`changes` 보기는 달라진 곳을 이렇게 표시합니다.

| 달라진 것 | 표시 방법 |
|---|---|
| 추가 | 파란 띠를 깝니다. 도형은 테두리가 파랗고 `+` 배지가 붙습니다 |
| 변경 | 호박색 띠를 깝니다. 도형은 테두리가 호박색이고 `~` 배지가 붙습니다. 이전 텍스트는 취소선을 그어 새 텍스트 위에 둡니다 |
| 삭제 | 띠가 없습니다. 회색으로 흐리게 그리고 취소선을 긋습니다. 도형에는 `-` 배지가 붙고, 화살표도 라벨이 없으면 `-` 배지가 붙습니다 |

초록과 빨강은 변경을 뜻하지 않습니다. 화살표는 추가된 것이라도 모든 보기에서 [답](#good-and-bad-answers)의 색을 씁니다. `changes`에서 삭제된 화살표만 회색입니다. [직접 고른 색](#colors)이 있는 도형은 테두리에 그 색을 그대로 씁니다. `both` 보기에서는 삭제된 것의 **현재** 쪽에 회색 띠를 깔고, 흐리게 하거나 취소선을 긋지 않습니다.

## 문법

```ebnf
document   = { NEWLINE | service | shape | connection | colors | layout }
service    = "service" name [ STRING ] "{" { NEWLINE | shape } "}"
shape      = [ mark ] kind name [ STRING ]
kind       = "start" | "step" | "choice" | "store" | "end"
connection = [ mark ] name ( "->" | "~>" ) name [ outcome ] [ STRING ]
outcome    = "pass" | "fail"
mark       = "-" | "+"
colors     = "colors" "{" { NEWLINE | name color | color STRING } "}"
color      = "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink"
layout     = "layout" "{" { NEWLINE | position | area } "}"
position   = name NUMBER "," NUMBER
area       = "service" name NUMBER "," NUMBER NUMBER "," NUMBER
```

이름, 문자열, 주석의 문법은 [스키마 언어](grammar.md)와 같습니다. 문자열에서는 줄바꿈을 뜻하는 이스케이프 `\n`을 하나 더 쓸 수 있습니다. `n` 앞에 백슬래시를 그대로 적으려면 `\\n`으로 씁니다. 정식 정의는 저장소의 [플로우차트 명세](https://github.com/JHZLO/resin/blob/main/docs/SPEC-FLOW.md)입니다.
