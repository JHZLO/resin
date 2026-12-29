<!-- of d97be16dd10a -->
# フローチャート

resinはフローチャートも描けます。フローチャートは独立したドキュメントで、`.flow` で終わるファイルに書きます。図形に意味のわかる名前を付け、どの図形からどの図形へ進むかを書くと、resinがフローをチェックして図にします。

```flow example file=checkout.flow "答えが2つある分岐。片方は前の手順に戻る"
start   cart      "Cart is ready"
step    charge    "Charge the card"
choice  accepted  "Payment accepted?"
end     thanks    "Show the receipt"

cart     -> charge
charge   -> accepted
accepted -> thanks  "yes"
accepted -> charge  "no"
```

ドキュメントに書くのは、図の描き方ではなくフローの内容です。そのため、図にするだけでなくチェックもできます。図形の[色](#colors)や[位置](#layout)のように手で決めるものは、末尾の専用ブロックに分けて書きます。図は[コマンドライン](cli.md#flowcharts)、[ライブラリ](library.md#flowcharts)、[プレイグラウンド](playground.md#flowcharts)で作れます。プレイグラウンドなら、手で図を描いて、テキストはresinに書かせることもできます。

npmパッケージでは、フローチャートはバージョン1.1.0から、テキスト中の `\n` と `colors` は1.2.0から、色の意味は1.3.0から読み込めます。レーンと、折りたたんだサービスの描画も1.3.0からです。

## 図形

図形は、種類、名前、二重引用符で囲んだテキストの順に書きます。テキストを省略すると、名前がそのまま表示されます。長いテキストは自動で折り返されます。`end done "Call them back\nand close the case"` のように `\n` を書くと、その位置で改行されます。矢印やサービスのテキストは、ドキュメントでは1行で書きます。

| 種類 | 意味 | 図での形 |
|---|---|---|
| `start` | フローの始まり | 塗りつぶしたカプセル形 |
| `step` | 実行する処理 | カード |
| `choice` | 質問。フローは答えのどれか1つから先へ進む | ひし形 |
| `store` | 保存しておくデータ。テーブル、キュー、キャッシュなど | 円柱 |
| `end` | フローの終わり | 枠線の太いカプセル形 |

```flow example file=signup.flow direction=down "すべての種類の図形"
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

名前の規則はスキーマと同じです。使えるのは英字、数字、アンダースコアで、それ以外の文字を含む名前は `` step `send-mail` `` のようにバッククォートで囲みます。同じ名前は、1つのドキュメントで1回しか使えません。`step` や `end` などの語がキーワードになるのは、図形を書く行の先頭だけです。そのため `start` という名前の図形も作れますし、`start -> pay` は接続として読み取られます。同じように、`a -> pass` は `pass` という図形への接続です。

`%%` から行末まではコメントです。

## 接続

接続は、つなぐ図形とは別の行に書きます。図形の行より上でも下でも構いません。

| 書き方 | 意味 | 線 |
|---|---|---|
| `a -> b` | `a` の次に `b` が起きる | 実線 |
| `a ~> b` | `a` が `b` に引き渡し、完了を待たない。メッセージ、イベント、ジョブなど | 破線 |

後ろに文字列を書くと、矢印のラベルになります。`choice` から出る矢印にはその先へ進む答えを、それ以外の矢印には受け渡すものを書きます。

```flow example file=upload.flow direction=down "ページはサムネイルの完成を待たない"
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

1つの接続でつなげるのは2つの図形だけです。3つ以上続く流れは、矢印ごとに1行ずつ書きます。矢印の種類か文字列が違えば、同じ2つの図形の間に接続をいくつ書いても構いません。図形を自分自身につなぐこともできます。

## 肯定の答えと否定の答え

yesを表す矢印は緑、noを表す矢印は赤で描かれ、ラベルも同じ色になります。うまく進む道筋がひと目でわかります。それ以外の答えでは、文字列の前に `pass` か `fail` を書いて、フローにとってどちらの意味なのかを示します。

| 書き方 | 意味 | 色 |
|---|---|---|
| `a -> b "yes"`、`a -> b pass "in stock"` | フローが想定どおりに進む | 緑 |
| `a -> b "no"`、`a -> b fail "sold out"` | 想定どおりに進まない。何かが足りない、断られた、壊れているなど | 赤 |
| `a -> b "by card"` | どちらでもない、または区別する必要がない。yesとno以外の言葉で書く | グレー |

```flow example file=parcel.flow direction=down "ここではyesが否定の答え"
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

yesがよい知らせかどうかは、質問によって変わります。「Is anything missing?」（足りないものはあるか）と尋ねているなら、yesはよい知らせではありません。文字列の前に `pass` か `fail` を書くと、文字列の中のyesやnoより優先されます。「Is everything there?」（すべてそろっているか）のように質問を逆にすれば、`pass` も `fail` も書かずに済みます。

resinがyesとnoとして読み取るのは、英語のほか、韓国語（`예`、`네`、`아니오`、`아니요`）と日本語（`はい`、`いいえ`）です。`"no, too late"` のように後ろに言葉が続いていても読み取ります。`pass` と `fail` は、どの言語でも使えます。`choice` から出る矢印に限らず、どの矢印にも付けられます。色だけではどの答えの矢印なのか伝わらないので、文字列も残しておいてください。

## サービス

`service name "description" { ... }` には、1つのサービスが受け持つ図形をまとめます。図では、図形を囲む領域になります。説明は省略できます。

自動で配置するときは、見出しの場所も確保されます。領域が重なる場合、見出しは上の辺の空いている場所に移ります。長い見出しは「…」で省略されます。ボードで領域にポインターを合わせると、名前と説明の全文を読めます。

```flow example file=orders.flow direction=down "2つのサービス。注文サービスはメールの送信を待たない"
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

接続はサービスの外に書きます。とくに重要なのは、あるサービスから別のサービスへ渡る接続だからです。サービスは入れ子にできません。サービスの外に書いた図形は、どのサービスにも属しません。

### 折りたたんだサービス

長いフローをサービス単位で見るには、サービスを折りたたみます。`resin --services` を付けると、サービスがそれぞれ1枚のカードになり、名前、説明、中にある図形の数が表示されます。[プレイグラウンド](playground.md#folded-services)ではボタンで同じ表示に切り替えられ、サービスを1つずつ展開できます。ドキュメントは変わりません。

折りたたんだサービスの内側の接続は描かれず、境界をまたぐ接続はカードで止まります。同じカードや図形の間に接続がいくつもあるときは、線の種類（実線か破線か）と答えの種類が同じものを1本の矢印にまとめます。まとめた矢印には、`paid / sent` のようにすべてのラベルが並びます。1行に収まらなければ、`paid ほか3件` のように残りの数で終わります。サービスの外にある図形はそのままです。

[`layout` ブロック](#layout)はフロー全体のためのものなので、折りたたんだフローはいつも自動で配置されます。

## 向き

図形は、resinが左から右へ自動で配置します。どの順番で書いても、フローの順に並びます。同じドキュメントを、上から下へ読む図にもできます。長いフローや幅の狭いページにはこちらが向いています。向きは図を描くときに選ぶもので、ドキュメントには含まれません。コマンドラインでは `--down`、ライブラリでは `direction: "down"`、プレイグラウンドでは矢印のボタンで指定します。

```flow example file=checkout.flow direction=down "最初の例を上から下へ"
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

## レーン

いくつものサービスを通るフローでは、誰が何をするかだけでなく、どの順に起きるかも大切です。レーンを使うと、サービスごとのレーンが隣り合って並び、フローはその間を順番に進みます。左から右へ読む図ではレーンが横に、上から下へ読む図では縦に伸びます。

```flow example file=repair.flow direction=down lanes=on "誰が、いつ、何をするか"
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

レーンも向きと同じように、図を描くときに選ぶもので、ドキュメントには含まれません。コマンドラインでは `--lanes`、ライブラリでは `lanes: true`、プレイグラウンドでは矢印のボタンの隣にあるボタンで指定します。

```bash
npx resin repair.flow --down --lanes > repair.svg
```

- レーンはサービスを書いた順に並び、長さはすべて同じです。
- 矢印は先へ進む方向を向きます。逆向きになるのは、前の図形に戻ってループになる矢印だけです。
- サービスの外にある図形は、レーンの外側のうち、フローがつながる側に置かれます。
- [折りたたんだサービス](#folded-services)のカードは、本来そのサービスのレーンがある場所に置かれます。すべてのサービスを折りたたむと、レーンはなくなります。
- [現状と変更後](#as-is-and-to-be)のあるフローで図形が別のサービスに移る場合、現状の図形も移動先のレーンに置かれます。現状の図形には、今どのサービスにあるかが表示されます。
- [位置を指定](#layout)した場合、図形とサービスは指定した場所から動きません。

## 色

特定の図形を目立たせるには、接続の後ろに `colors` ブロックを加えます。1行に1つずつ、図形の名前と枠線の色を書きます。使える色は `red`、`orange`、`yellow`、`green`、`teal`、`blue`、`purple`、`pink` です。色の後ろに文字列を書くとその色の意味になり、フローチャートの下に一覧で表示されます。

```flow example file=claim.flow direction=down "人が手作業で行う手順は青"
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

このブロックを自分で書くことはほとんどありません。[プレイグラウンド](playground.md#flowcharts)では、図形の上に出るバーで色を選び、色の下の欄に意味を書きます。

- 同じ色でもルックごとに色調が異なり、どのルックでも背景と見分けられます。
- 色の意味は自由に決められます。resinは意味を解釈しないので、フローのチェックも自動配置も、色のない場合と同じです。色を見分けにくい人もいるため、図形のテキストは色がなくても伝わるように書いてください。
- 1つの色に付けられる意味は1つです。図には意味を書いた順に並び、どの図形にも使われていない色は省かれます。
- 行の先頭が色の名前のときは、後ろに続くもので意味が決まります。`blue "By hand"` は青の意味で、`blue red` は `blue` という図形の色です。バッククォートで囲んだ名前は、必ず図形として扱われます。
- 色を指定できるのは図形だけです。接続線の色は[答えの意味](#good-and-bad-answers)で決まります。

## 配置

図形を好きな場所に置くには、ドキュメントの末尾に `layout` ブロックを加えます。1行に1つずつ、図形の名前と中心の位置を書きます。xは右へ、yは下へ行くほど大きくなります。負の数も使えます。

```flow example file=review.flow "すべての図形をlayoutで決めた位置に"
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

このブロックも、自分で書くことはほとんどありません。[プレイグラウンド](playground.md#flowcharts)で図形をドラッグすると書き込まれます。フローの内容とは分かれているので、図形を動かしても、フローの動きを書いた行は変わりません。

- 位置を書いていない図形は、フローで1つ前にある図形の隣の、空いた場所に置かれます。大きさを指定したサービスでは、最初の図形はその領域の中に入ります。
- 接続線は、図形がどこにあっても避けて通ります。
- `layout` ブロックがあると、向きで決まるのは、位置を書いていない図形をどちら側に置くかと、接続線がどの辺を優先して使うかだけになります。レーンで決まるのは、分岐の答えをどの辺から出すかだけです。
- ブロックを消すと、resinが再び自動で配置します。フローの内容は変わりません。

### サービスの大きさ

サービスの領域は図形をぴったり囲み、図形が動けば一緒に変わります。広く取りたいときは、大きさを指定します。`service`、名前、左上の角の位置、幅と高さの順に書きます。

```flow example file=desk.flow "これから増える図形のために余裕を取った領域"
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

図形が領域の端で切れることはありません。指定した大きさから図形がはみ出す場合は、その分だけ領域が広く描かれます。大きさを指定したサービスは、図形がまだ1つもなくても描かれます。プレイグラウンドでは、数値を書く代わりに[辺をドラッグ](playground.md#services-on-the-board)します。

## 現状と変更後

これから変えるフローは、2つの版を1つのドキュメントに書けます。今の動きが**現状**、変えた後の動きが**変更後**です。片方の版にしかない行には、先頭に印を付けます。それ以外の行は両方の版に共通で、書くのは1回だけです。

| 印 | 現状 | 変更後 |
|---|---|---|
| なし | あり | あり |
| `-` | あり | なし |
| `+` | なし | あり |

```flow example file=refund.flow direction=down "変わるところに印を付けたフロー"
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

- **変わる図形**は、同じ名前で `-` の行と `+` の行を1つずつ書きます。テキスト、種類、所属するサービスは、2つの行で違っていても構いません。変わる接続も同じように書きます。
- **なくなる図形への接続**は、図形と一緒になくなります。上の例の `asked -> approve` に印が要らないのはこのためです。
- **サービス**には印を付けません。中に図形がある版にだけ描かれ、図形が1つもなければ両方の版に描かれます。
- **色**と**位置**、そしてサービスの大きさは、両方の版に共通です。変わらない部分は、見た目も位置もそのままです。色を付けた図形は変更があっても色を保ち、どう変わるかはバッジで示されます。色の意味の一覧は、2つの版を並べる `both` でも、下に1つだけ表示されます。

### 4つの表示

| 表示 | 内容 |
|---|---|
| `changes` | 2つの版を重ね、追加、削除、変更に印を付ける。標準の表示 |
| `both` | 2つの版をそのまま並べ、違いのある部分に帯を敷く |
| `as-is` | 現状だけ |
| `to-be` | 変更後だけ |

4つの表示はどれも同じ配置を使います。どの図形にも大きいほうの版が収まる場所を取り、手で指定した位置はそのまま使います。

図形が `desk` から `team` に移る場合、`both` では、それぞれの版の図形に「deskサービス」「teamサービス」と表示されます。ボードでどちらかの図形を選ぶと、移動が示されます。`changes` での表示は「desk → team」です。

ラベルのない矢印が `pass` から `fail` に変わる場合、`both` では矢印にその語が表示され、`changes` では元の答えに取り消し線が引かれます。ラベルにyesやnoと書いてあれば、ラベルだけで伝わるので、これらの語は表示されません。

```flow example file=refund.flow direction=down view=both "同じドキュメントの2つの版を並べた図"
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

表示も向きと同じように、図を描くときに選びます。コマンドラインでは `--view both`、ライブラリでは `view: "both"`、プレイグラウンドではボードの上のボタンで指定します。

```bash
npx resin refund.flow --view both > refund.svg
npx resin refund.flow --markdown
```

`--markdown` を付けると、変更点の一覧が出力されます。PRやチケットに貼り付けるためのものです。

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

印を自分で書く必要はありません。[プレイグラウンド](playground.md#as-is-and-to-be)でフローを変更後の形に編集していくと、変えたところに自動で印が付きます。

ファイルが2つに分かれていても比べられます。[`resin diff`](diff.md#flowcharts)は、2つの `.flow` ファイルの違いを、同じ4つの表示で描きます。

## チェック

エラーがあると、図は描かれません。スキーマと同じように、エラーには行と列とヒントが付きます。

```text
checkout.flow:7:13: error: no shape is called `acepted`
  |
7 | charge   -> acepted
  |             ^^^^^^^
  = hint: did you mean `accepted`?
```

| エラー | 直し方 |
|---|---|
| 接続の行での ``no shape is called `x` `` | 名前を直すか、図形を追加する |
| ``unknown kind of shape `x` `` | 図形の種類は `start`、`step`、`choice`、`store`、`end` のどれかにする |
| ``duplicate shape `x` ``、``duplicate service `x` `` | 図形にもサービスにも、重複しない名前を付ける。図形を置き換えるときは、元の行に `-`、新しい行に `+` を付ける |
| `a connection joins two shapes` | 次の矢印は別の行に書く |
| ``service `s` is missing its closing `}` ``、`` `colors` is missing its closing `}` ``、`` `layout` is missing its closing `}` `` | 示された行の前に `}` を加える。エラーがブロックの先頭行を指している場合は、ブロックの末尾に加える |
| ``unexpected `}` ``、``unexpected `{` `` | 余分な波かっこを消すか、ブロックに先頭行を付ける |
| `connections are written outside services` | サービスを閉じる `}` より下に移す |
| `services cannot be nested` | 外側のサービスを閉じてから、次のサービスを書く |
| `` `a -> b` is in neither version `` | つないだ図形の一方は現状だけに、もう一方は変更後だけにある。同じ版の図形につなぐ |
| `a service has no mark`、`` `colors` has no mark ``、`` `layout` has no mark `` | 中の図形に印を付けるか、印を消す |
| ``a document has one `colors` ``、``a document has one `layout` `` | 2つのブロックの行を1つにまとめる |
| ``duplicate color for `x` ``、``duplicate position for `x` ``、``duplicate size for `x` ``、``duplicate meaning for `x` `` | 図形の色と位置、サービスの大きさ、色の意味は、それぞれ1行だけにする |
| ``unknown color `x` `` | 色は `red`、`orange`、`yellow`、`green`、`teal`、`blue`、`purple`、`pink` のどれかにする |
| ``the area of `x` has no size`` | 幅と高さを0より大きくするか、行を消す |

次の3つは警告で、図には影響しません。`the same connection is already there` と、`colors` や `layout` の行に対する ``no shape is called `x` ``、``no service is called `x` `` です。

## リントルール

リントルールは、コンパイルはできるものの、書きかけの可能性が高いフローを指摘します。コマンドラインでは `--lint`、ライブラリでは `lintFlow` でチェックします。プレイグラウンドでは、描いている間、常にチェックされます。

| ルール | 見つけるもの |
|---|---|
| `choice-exits` | 出口が2つ未満の `choice` |
| `choice-label` | どの答えなのかが書かれていない、`choice` からの出口 |
| `no-way-in` | どこからもつながっていない図形（`start` を除く） |
| `no-way-out` | どこにも進まない `step` や `start`。`end` か接続が足りない |
| `unused-color` | 色の意味を書いた行のうち、その色の図形が1つもないもの |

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

[印](#as-is-and-to-be)のあるドキュメントでは、それぞれの版を1つのフローとしてチェックします。片方の版だけで見つかった指摘には、``to be, nothing leads to `refunds` `` のように、どちらの版なのかが付きます。

## 図での見え方

フローチャートのルックはスキーマと同じで、背景のない `graphite` と、ホワイトボードの `light`、`dark` があります。[プレーンのSVGファイル](svg.md#looks)では、線と文字の色が見る人のライト/ダーク設定に合わせて変わります。図形はテキストに必要な大きさになり、長いテキストは折り返されます。

接続線は、図形を避けて縦と横に進みます。色や種類の違う矢印は、できるだけ別々の辺につながります。つながる位置は辺の中央です。矢印が集まる図形では、中央の近くに少しずつ間を空けて並ぶことがあります。

矢印のラベルは、線の途中に隙間を空けて置かれます。矢印が短いときは、線の横に置かれることもあります。長いラベルは図の中では折り返されますが、ドキュメントでは1行のままです。ラベルの下を通る線は、そこだけ途切れます。自動で配置したフローも、手で配置したフローも、同じ規則で描かれます。同じドキュメントからは、いつも同じSVGができます。

[色](#colors)の意味は、フローチャートの下に左端から並びます。色ごとに小さな見本があり、その横に意味が書かれます。図の幅に収まらなければ折り返されます。意味を付けた色がなければ、何も表示されません。

`changes` の表示では、違いのある部分が次のように描かれます。

| 違い | 見た目 |
|---|---|
| 追加 | 青い帯。図形は枠線が青くなり、`+` のバッジが付く |
| 変更 | 琥珀色の帯。図形は枠線が琥珀色になり、`~` のバッジが付く。元のテキストは取り消し線付きで、新しいテキストの上に表示される |
| 削除 | 帯なし。グレーで薄く描かれ、取り消し線が引かれる。図形と、ラベルのない矢印には `-` のバッジが付く |

緑と赤は、変更を表す色としては使いません。追加された矢印も含めて、矢印はどの表示でも[答え](#good-and-bad-answers)の色で描かれ、`changes` でグレーになるのは削除された矢印だけです。[色を指定した](#colors)図形は、枠線の色がそのまま残ります。`both` の表示では、削除される部分に現状の側でグレーの帯が付き、薄くなることも、取り消し線が引かれることもありません。

## 文法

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

名前、文字列、コメントの書き方は[スキーマの言語](grammar.md)と同じですが、文字列で使えるエスケープが1つ増え、`\n` で改行できます。`n` の前にバックスラッシュを置きたいときは `\\n` と書きます。正式な定義は、リポジトリの[フローチャートの仕様書](https://github.com/JHZLO/resin/blob/main/docs/SPEC-FLOW.md)にあります。
