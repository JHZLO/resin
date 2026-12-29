<!-- of c4efa56daaee -->
# コマンドライン

`resin` コマンドは、ファイルを1つコンパイルします。npmでインストールした場合は `npx resin` で実行します。準備の手順は[クイックスタート](quick-start.md)を参照してください。リポジトリをクローンした場合は、`pnpm resin` でソースから直接実行できます。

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

## 出力

結果は標準出力に、問題は標準エラー出力にコンパイラーの形式で出力されます。そのため、リダイレクトすれば結果だけをファイルに保存できます。

```bash
npx resin schema.erd > schema.svg
npx resin schema.erd --keys --curved > schema.keys.svg
npx resin schema.erd --down > schema.down.svg
npx resin schema.erd --hide descriptions,tags > schema.compact.svg
npx resin schema.erd --services > schema.services.svg
npx resin schema.erd --model > schema.json
```

SVGはそのまま `<img>` で埋め込めます。標準のルックでは、線や文字の色が閲覧者のライト/ダークのテーマに合わせて変わります。

エラーがあると、`--model` や `--ast` を指定した場合も含めて、標準出力には何も出ません。`--help` はファイルを指定しなくても使い方を標準出力に表示し、正常終了します。`-` で始まるファイル名の前には `--` を付けます。

描画にはelkjsが必要です。elkjsがない状態で図を描こうとすると、`resin: drawing needs the elkjs package (npm install elkjs)` と表示して終了ステータス1で終わります。SVGを出力しないモードは、elkjsがなくても動きます。フローチャートも、`layout` ブロックがある場合や、`--lanes` でレーンに並べるサービスがある場合は、`--services` を付けない限りelkjsなしで描けます。

存在しないオプション、余分なファイル、同時に使えない出力モードはエラーになります。`--model`、`--ast`、`--lint`、`--from-sql`、`--to-sql` は、どれか1つだけ指定できます。どれも指定しなければSVGを出力します。描画オプションはSVGを出力するときにだけ使え、`--keys`、`--names`、`--services` は同時に指定できません。`--markdown` は `diff` かフローチャート、`--check` は `fmt`、`--service` は `--to-sql`、`--infer-refs` は `--from-sql` と組み合わせて使います。

## リント

`--lint` を付けると、[リントルール](lint.md)もチェックします。出力は問題だけで、エラーか指摘があれば終了ステータス1で終わるので、そのままCIのステップに使えます。

```bash
npx resin schema.erd --lint
```

## フォーマット

`fmt` は、ファイルをresinの統一された書式に書き直し、変更したファイルの名前を表示します。`--check` を付けると、ファイルは変更せず、書式の整っていないファイルを表示します。該当するファイルがあれば終了ステータス1で終わるので、CIで使えます。構文エラーのあるファイルは変更せず、エラーを表示します。詳しくは[フォーマット](formatting.md)を参照してください。

```bash
npx resin fmt schema.erd
npx resin fmt --check schemas/*.erd
```

## 比較

`diff` は、ファイルの2つの版を比較し、新しい版に変更箇所の印を付けて描きます。`--markdown` を付けると、変更を一覧で出力します。詳しくは[版の比較](diff.md)を参照してください。

```bash
npx resin diff old.erd new.erd > diff.svg
```

## SQLからの変換

`--from-sql` は、SQLファイルを読み込み、resinとして出力します。変換できなかったものは、SQLでの行番号付きで標準エラー出力に表示されます。

```bash
npx resin schema.sql --from-sql > schema.erd
```

たとえば、リポジトリにあるPostgreSQLのダンプに対して `pnpm resin examples/sql/postgres.sql --from-sql` を実行すると、次のような注記が出ます。

```text
examples/sql/postgres.sql:59:1: note: table `orders`: partial unique index orders_one_open on (user_id) WHERE (deleted_at IS NULL), drawn as a plain index
examples/sql/postgres.sql:60:1: note: table `users`: not converted: index users_lower_email on (lower((email)::text))
```

何が変換されるかは、[SQLの取り込み](sql.md)で説明しています。

## SQLへの変換

`--to-sql <db>` は、スキーマを `mysql`、`postgres`、`sqlite`、`sqlserver`、`oracle` のいずれかのSQL DDLとして出力します。注記は標準エラー出力に出ます。`--service <s>` を付けると、指定したサービスのテーブルだけを、そのサービス専用のデータベース向けに出力します。詳しくは[SQLの生成](generating-sql.md)を参照してください。

```bash
npx resin schema.erd --to-sql postgres > schema.sql
npx resin schema.erd --to-sql mysql --service ordering > ordering.sql
```

## フローチャート

`.flow` で終わるファイルは[フローチャート](flowcharts.md)です。左から右へ、`--down` を付ければ上から下へ描かれます。ルックはどれでも使えます。`--lanes` を付けると、サービスごとに[レーン](flowcharts.md#lanes)が分かれます。`--model`、`--ast`、`--lint` は、それぞれモデル、構文木、問題を出力します。

```bash
npx resin checkout.flow > checkout.svg
npx resin checkout.flow --down --look dark > checkout.dark.svg
npx resin repair.flow --down --lanes > repair.svg
npx resin checkout.flow --lint
```

`--services` は、各[サービス](flowcharts.md#folded-services)を1枚のカードにまとめ、サービス間の接続だけを描きます。`--view` や `diff` とも組み合わせられます。

```bash
npx resin checkout.flow --services > checkout.services.svg
npx resin diff before.flow after.flow --services > services.changes.svg
```

[現状と変更後](flowcharts.md#as-is-and-to-be)の両方を含むフローチャートは、変更箇所に印を付けて描かれます。`--view` を使うと、2つを並べるか、どちらか一方だけを描けます。`--markdown` は変更の一覧を出力します。2つのファイルに対しては、`diff` で同じことができます。

```bash
npx resin refund.flow > refund.changes.svg
npx resin refund.flow --view both > refund.svg
npx resin refund.flow --markdown > refund.md
npx resin diff before.flow after.flow --view both > refund.svg
```

ほかのオプションはスキーマ専用で、フローチャートに指定するとエラーになります。`fmt` も同じです。

```text
resin: --curved is not for flowcharts, which take --look, --down, --lanes, --view, --services, --model, --ast, --lint, --markdown
```

## 終了ステータス

| ステータス | 条件 |
|---|---|
| `0` | コンパイルに成功した（警告がある場合も含む）、またはヘルプを表示した |
| `1` | ファイルを読み込めない、エラーがある、または描画に失敗した。標準出力は空になる。`--lint` ではリントの指摘がある場合、`--from-sql` ではファイルがテーブルを1つも作成しない場合も含む |
| `2` | 引数が正しくない。ファイルが足りない、または余分にある。オプションやルックが存在しない。同時に使えないモードを指定した。スキーマ専用のオプションやコマンドをフローチャートに使った |
