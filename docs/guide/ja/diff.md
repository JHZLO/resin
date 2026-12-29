<!-- of 5c645db518cc -->
# 版の比較

`resin diff` は、スキーマの2つの版を比較し、新しい版に変更箇所の印を付けて描きます。`.erd` ファイルの変更を、テキストの差分だけでなく図でもレビューできます。

## コマンドラインで比較する

```bash
npx resin diff old.erd new.erd > diff.svg
npx resin diff old.erd new.erd --markdown
```

次の2つの版を比較するとします。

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

`--markdown` を付けると、次のように出力されます。

```text
- ~ table `users` changed
  - ~ column `email` changed: now unique
- ~ table `orders` changed
  - ~ column `status` changed: values PENDING, PAID → PENDING, PAID, REFUNDED
  - \- column `memo` removed
- \+ table `refunds` added
```

付けなければ、図が出力されます。コマンドラインの描画オプション（`--look`、`--keys`、`--names`、`--curved`、`--down`、`--hide`）も使えます。空のファイルは空のスキーマとして扱うので、空のファイルと比較すれば、新しく追加されたファイルの内容を図で確認できます。どちらかの版にエラーがあれば、エラーを表示して終了ステータス1で終わります。

## 図での表示

図に描かれるのは新しい版です。削除されたものも、元の位置に描かれます。

| 対象 | 印 |
|---|---|
| 追加されたテーブル | 緑の枠線と `NEW` タグ |
| 削除されたテーブル | 赤の枠線と `REMOVED` タグ。薄く描かれる |
| 変更されたテーブル | 琥珀色の枠線と `CHANGED` タグ |
| 追加、削除、変更されたカラム | 行の左端に同じ色の縦棒。削除されたカラムには取り消し線も付く。`now NOT NULL` や `type int → bigint` のような変更内容は、ツールチップに表示される |
| 追加、削除、変更された接続線 | 同じ色の線。削除された線は薄く描かれる |

プレイグラウンドでは、タグとツールチップが[ページの言語](playground.md#language)になります。日本語では `追加`、`削除`、`変更`、`NOT NULLに変更`、`型 int → bigint` です。

カラムは、型、NULL許容、キー、暗号化、enumの値、インデックス、参照、説明のどれかが変わると、変更とみなします。テーブルは、カラムのどれかが変わったときのほか、説明、サービス、複合制約、監査が変わったときに変更とみなします。生成された監査テーブルは、個別には比較しません。

## PRで比較する

resinはGitHub Actionとしても使えます。`.erd` ファイルを変更するPRでは、baseとheadの共通の祖先コミットと、headのコミットを比較します。そのため、baseブランチに後から入った変更が、PRでの削除として表示されることはありません。PRには1つのコメントを付け、内容を常に最新に保ちます。コメントに載るのは、変更の一覧、図、2つの版をプレイグラウンドで開くリンクです。

共通の祖先はGitHubのCompare APIで特定するので、shallow checkoutでも動作します。特定できない場合は、別のコミットと比較することはせず、失敗として終了します。`RESIN_DRY_RUN` を設定したオフライン実行では `git merge-base` を使うため、ローカルにコミット履歴が必要です。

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

コメントに画像を表示するには、画像のURLが必要です。そのため、図は専用のブランチ `resin-diff` にコミットし、PR番号とheadの完全なコミットハッシュごとに保存します。同じ内容で再実行した場合は、既存の図をそのまま使います。ほかのPRのpushと重なったときは、更新後のブランチに対して再試行し、先にpushされた図は上書きしません。

ワークフローは、スキーマの変更をすべて取り消す更新も含めて、PRが更新されるたびに実行してください。変更がなくなれば、既存のコメントから古い比較結果が消えます。対象のファイルがないPRに、新しいコメントを付けることはありません。既存のコメントは全ページから探し、ワークフローのボットか、認証に使ったpersonal access tokenのユーザーが書いたものだけを更新します。`concurrency` のグループを設定しておくと、同じPRの古い実行が、新しい実行の後にコメントを書き込むことを防げます。

ファイルの追加、削除、名前の変更にも対応しています。名前を変更したファイルは元のパスと新しいパスを比較するので、名前を変えただけで全テーブルが追加扱いになることはありません。パスには、スペース、Unicode文字、記号を含められます。ファイルを読み込めなかった場合は、空のスキーマとはみなさず、失敗として終了します。

比較結果は、ワークフローのジョブサマリーにも書き込まれます。図を保存するブランチに書き込む権限がトークンになければ、コメントには変更の一覧とプレイグラウンドのリンクだけが載ります。コメントの権限もない場合は、不足している権限を報告し、結果はジョブサマリーで確認できます。フォークからのPRでは、多くの場合どちらの書き込み権限もありません。標準の読み取り専用トークンでは、コメントは付きません。

| 入力 | 内容 | 標準値 |
|---|---|---|
| `files` | Gitのpathspec。スペースで区切る。スペースを含むパスは、YAMLのブロックに1行ずつ書く | `*.erd` |
| `look` | 図のルック | `graphite` |
| `branch` | 図をコミットするブランチ | `resin-diff` |
| `playground` | リンクで開くプレイグラウンド | resin公式のもの |
| `token` | ブランチとコメントに書き込めるトークン | ワークフローのトークン |

## プレイグラウンドで比較する

コメントのリンクを開くと、[プレイグラウンド](playground.md)に2つの版の比較が表示されます。図には上で説明した印が付きます。エディターの見出しの下の行には、追加、削除、変更されたテーブルの件数が、サイドパネルには各カラムの変更内容が表示されます。エディターの内容は新しい版で、編集すると、そのつど以前の版と比較し直されます。「比較を終了」を押すと、編集中のドキュメントだけの図に戻ります。

## フローチャート

2つの `.flow` ファイルも同じように比較できます。標準では2つの版を重ねて描き、違う部分に印を付けます。`--view both` を付けると、2つの版を並べて描きます。

```bash
npx resin diff before.flow after.flow > diff.svg
npx resin diff before.flow after.flow --view both > both.svg
npx resin diff before.flow after.flow --markdown
```

フローチャートでは、違いのある行に印を付けて、1つのファイルに両方の版を書くこともできます。詳しくは[現状と変更後](flowcharts.md#as-is-and-to-be)を参照してください。このようなフローチャートを別のファイルと比較するときは、変更後の版を使います。図の下には、新しいファイルでの[色の意味](flowcharts.md#colors)が並び、古いファイルだけにある意味も加わります。GitHub Actionが比較するのは、スキーマだけです。

## コードで比較する

`diff(before, after)` は2つのモデルを受け取り、`{ model, changes }` を返します。`model` は2つの版を合わせたモデルで、`toSvg` に渡すと印付きで描かれます。`changes` は変更の一覧で、`diffMarkdown(changes)` に渡すと上の例と同じ形式で書き出されます。詳しくは[ライブラリ](library.md)を参照してください。
