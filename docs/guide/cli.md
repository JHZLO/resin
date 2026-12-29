# Command line

`resin` compiles one file. Installed from npm, it runs as `npx resin`; see [Quick start](quick-start.md) to set it up. In a clone of the repository, `pnpm resin` runs it from the sources.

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

## Output

The result goes to standard output, and problems go to standard error in compiler format, so a redirect keeps them apart:

```bash
npx resin schema.erd > schema.svg
npx resin schema.erd --keys --curved > schema.keys.svg
npx resin schema.erd --down > schema.down.svg
npx resin schema.erd --hide descriptions,tags > schema.compact.svg
npx resin schema.erd --services > schema.services.svg
npx resin schema.erd --model > schema.json
```

The SVG is ready to embed with `<img>`: with the default look it picks its ink color from the reader's light or dark theme.

An error leaves standard output empty, including with `--model` and `--ast`. `--help` prints the usage to standard output and exits successfully without a file. Use `--` before a file name that starts with `-`.

Drawing needs elkjs. Without it, a drawing ends with `resin: drawing needs the elkjs package (npm install elkjs)` and status 1, while the modes that print no SVG still work. So does drawing a flowchart without `--services` when it has a `layout` block, or services to stand in `--lanes`.

Unknown options, extra files and conflicting output modes are errors. Choose one of `--model`, `--ast`, `--lint`, `--from-sql` or `--to-sql`, or omit them for SVG. Drawing options require SVG output; only one of `--keys`, `--names` and `--services` can be given. `--markdown` requires `diff` or a flowchart, `--check` requires `fmt`, `--service` requires `--to-sql`, and `--infer-refs` requires `--from-sql`.

## Lint

`--lint` checks the file against the [lint rules](lint.md) as well, prints nothing but the problems and exits with status 1 when there is an error or a finding, which makes it a CI step:

```bash
npx resin schema.erd --lint
```

## Format

`fmt` rewrites files in resin's one layout and prints the names of the files it changed. With `--check` it changes nothing, prints the files that are not formatted and exits with status 1 when there is one, for CI. A file with syntax errors is left as it is, and its errors are printed. See [Formatting](formatting.md).

```bash
npx resin fmt schema.erd
npx resin fmt --check schemas/*.erd
```

## Diff

`diff` compares two versions of a file and draws the newer one with the changes marked, or lists them with `--markdown`. See [Comparing versions](diff.md).

```bash
npx resin diff old.erd new.erd > diff.svg
```

## From SQL

`--from-sql` reads a SQL file and prints it as resin. What did not convert is listed on standard error, with its line in the SQL:

```bash
npx resin schema.sql --from-sql > schema.erd
```

For the PostgreSQL dump in the repository, `pnpm resin examples/sql/postgres.sql --from-sql` notes, among others:

```text
examples/sql/postgres.sql:59:1: note: table `orders`: partial unique index orders_one_open on (user_id) WHERE (deleted_at IS NULL), drawn as a plain index
examples/sql/postgres.sql:60:1: note: table `users`: not converted: index users_lower_email on (lower((email)::text))
```

[Importing SQL](sql.md) describes what converts.

## To SQL

`--to-sql <db>` prints the schema as SQL DDL for `mysql`, `postgres`, `sqlite`, `sqlserver` or `oracle`, with notes on standard error. `--service <s>` writes only one service's tables, for its own database. See [Generating SQL](generating-sql.md).

```bash
npx resin schema.erd --to-sql postgres > schema.sql
npx resin schema.erd --to-sql mysql --service ordering > ordering.sql
```

## Flowcharts

A file that ends in `.flow` is a [flowchart](flowcharts.md). It is drawn left to right, or top to bottom with `--down`, in any look. `--lanes` gives each service a [lane](flowcharts.md#lanes) of its own. `--model`, `--ast` and `--lint` print its model, its syntax tree and its problems:

```bash
npx resin checkout.flow > checkout.svg
npx resin checkout.flow --down --look dark > checkout.dark.svg
npx resin repair.flow --down --lanes > repair.svg
npx resin checkout.flow --lint
```

`--services` draws each [service](flowcharts.md#folded-services) as one card, with only the connections that lead from one to another. It goes with `--view` and with `diff` too:

```bash
npx resin checkout.flow --services > checkout.services.svg
npx resin diff before.flow after.flow --services > services.changes.svg
```

A flowchart that holds a flow [as is and to be](flowcharts.md#as-is-and-to-be) is drawn with its changes marked. `--view` draws the two next to each other or one of them, and `--markdown` lists the changes. `diff` does the same for two files:

```bash
npx resin refund.flow > refund.changes.svg
npx resin refund.flow --view both > refund.svg
npx resin refund.flow --markdown > refund.md
npx resin diff before.flow after.flow --view both > refund.svg
```

The other options are for schemas. With a flowchart they are an error, and so is `fmt`:

```text
resin: --curved is not for flowcharts, which take --look, --down, --lanes, --view, --services, --model, --ast, --lint, --markdown
```

## Exit status

| Status | When |
|---|---|
| `0` | The file compiled, possibly with warnings, or help was requested |
| `1` | A file could not be read, an error occurred, or rendering failed; standard output is empty. With `--lint`: also a lint finding. With `--from-sql`: the file creates no table |
| `2` | Invalid arguments: missing or extra files, unknown options or looks, conflicting modes, or a schema's option or command with a flowchart |
