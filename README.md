# resin

[![CI](https://github.com/JHZLO/resin/actions/workflows/ci.yml/badge.svg)](https://github.com/JHZLO/resin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**A small language for entity-relationship diagrams. Stable since 1.0.**

Write a schema the way you read DDL: columns, keys, nullability, physical and logical references,
indexes, enums, encrypted columns, audit tables. resin checks it and draws it as an SVG where every
foreign key row is wired to the key it points at.

**[Try it in the playground](https://jhzlo.github.io/resin/playground/)** | [Docs](https://jhzlo.github.io/resin/docs/) | [Language reference](docs/SPEC.md) | [Changelog](CHANGELOG.md)

<table>
<tr>
<td width="50%" valign="top"><b>Paste SQL</b><br>Drop in DDL and the diagram draws itself.<br><a href="https://jhzlo.github.io/resin/playground/"><img src="website/media/features/paste.webp" alt="Pasting CREATE TABLE statements into the playground editor draws the diagram" width="100%"></a></td>
<td width="50%" valign="top"><b>Inspect</b><br>Click a column for its details, a table name for the full panel.<br><a href="https://jhzlo.github.io/resin/playground/"><img src="website/media/features/inspect.webp" alt="Clicking a column opens its popover, clicking a table name opens the table panel" width="100%"></a></td>
</tr>
<tr>
<td width="50%" valign="top"><b>View</b><br>Show every column, only keys, or just table names.<br><a href="https://jhzlo.github.io/resin/playground/"><img src="website/media/features/view.webp" alt="Switching the View popover between all columns, keys and names" width="100%"></a></td>
<td width="50%" valign="top"><b>SQL</b><br>Generate DDL for MySQL, PostgreSQL, SQLite, SQL Server or Oracle.<br><a href="https://jhzlo.github.io/resin/playground/"><img src="website/media/features/sql.webp" alt="The SQL dock switching between MySQL and PostgreSQL DDL" width="100%"></a></td>
</tr>
<tr>
<td width="50%" valign="top"><b>Explore</b><br>Narrow the board to a table and its neighbors.<br><a href="https://jhzlo.github.io/resin/playground/"><img src="website/media/features/explore.webp" alt="Explore shows only the tables related to accounts.users" width="100%"></a></td>
<td width="50%" valign="top"><b>Find</b><br>Press Cmd+K, type a few letters, jump to the table.<br><a href="https://jhzlo.github.io/resin/playground/"><img src="website/media/features/find.webp" alt="Cmd+K search jumps to the payments table and opens it" width="100%"></a></td>
</tr>
</table>

<details>
<summary>Example schema and diagram</summary>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="examples/order.dark.svg">
    <img src="examples/order.light.svg" alt="An ERD drawn by resin as cards on a dotted whiteboard: orders, order items and payments, with an external users table" width="820">
  </picture>
</p>

```erd
service accounts "Accounts service" {
  external table users "People who sign in" {
    id  bigint  pk
  }
}

table orders "Customer orders" {
  id          bigint       pk
  user_id     bigint       ~> users  "Customer"  index as idx_user_id
  order_no    varchar(32)  uk as uk_order_no  "Order number"
  buyer_name  varchar?     enc  "Buyer name"
  status      varchar      enum(PENDING, PAID, CANCELED)  index as idx_status
  created_at  datetime
  updated_at  datetime
} audit envers(user_id, status)

table order_items "Order lines" {
  id          bigint  pk
  order_id    bigint  -> orders.id
  product_id  bigint
  quantity    int
  unique(order_id, product_id) as uk_order_product
}
```

</details>

## Why

A diagram usually loses what the schema knows: which columns may be empty, whether a reference is a
real `FOREIGN KEY` or one only the application keeps, which columns are indexed, unique or
encrypted. resin makes those facts syntax, so they are checked (a reference to a missing table is an
error, not a typo in a note) and drawn precisely.

## What you get

| | |
|---|---|
| **Checked schemas** | Missing tables and columns, nullable keys, duplicates and type mismatches, each with a line, a column and a hint |
| **Exact drawings** | Connectors run row to row. Byte-identical output for the same input, three looks (`graphite`, `light`, `dark`), and no runtime dependencies |
| **SQL both ways** | Import DDL from MySQL, PostgreSQL, SQLite, SQL Server or Oracle, dumps included. Generate DDL for any of the five |
| **Reviews as pictures** | `resin diff` draws what changed between two versions. As a GitHub Action it comments that drawing on every pull request touching a `.erd` file |
| **Services** | Group tables by the service that owns them, reference across with `external table`, or draw only the dependencies between services |
| **Lint and format** | Unindexed references, tables without keys, inconsistent names, redundant indexes. One canonical layout with `resin fmt`; both fail CI with `--lint` and `--check` |
| **Playground** | A full-window canvas: paste DDL, explore a table's neighbors, compare versions, open any table's columns, indexes, relations and DDL, export SVG, SQL or `.erd` |

## Getting started

Needs Node 22.18 or newer, and [elkjs](https://github.com/kieler/elkjs) for layout.

```bash
npm install --save-dev @jhzlo/resin elkjs
```

```bash
npx resin schema.erd > schema.svg                # draw
npx resin schema.erd --look dark --curved > dark.svg
npx resin schema.sql --from-sql > schema.erd      # import DDL
npx resin schema.erd --to-sql postgres            # generate DDL
npx resin diff old.erd new.erd > changes.svg      # review a change
npx resin schema.erd --lint                       # lint for CI
npx resin fmt schema.erd                          # format in place
```

Errors come out in compiler format:

```text
schema.erd:3:26: error: referenced table `user` is not in this document
  |
3 |   user_id     bigint  ~> user
  |                          ^^^^
  = hint: declare it with `external table` if it lives outside this document
```

## Using the library

```ts
import ELK from "elkjs";
import { compile, formatDiagnostic, toSvg } from "@jhzlo/resin";

const result = compile(source);
for (const d of result.diagnostics) console.error(formatDiagnostic(d, source, "schema.erd"));

if (result.model) {
  const { svg } = await toSvg(result.model, new ELK(), { look: "dark", room: "snug" });
}
```

`compile` returns the syntax tree, diagnostics and the resolved model. `toSvg` draws it, with options
for look, connector style, direction and spacing. `diff`, `toSql`, `fromSql` and `neighbors` are the
same functions the playground uses. `@jhzlo/resin/viewer` is the playground's canvas and table panel
for a page of your own; see [Embedding the viewer](https://jhzlo.github.io/resin/docs/embedding/) and
the [library reference](https://jhzlo.github.io/resin/docs/library/).

## The language at a glance

| You write | It means |
|---|---|
| `name varchar(32)?` | A nullable column. Without `?` it is NOT NULL |
| `pk`, `uk`, `uk as uk_name` | Primary key, single-column unique (optionally named) |
| `-> table.column`, `~> table` | Physical foreign key; logical reference (defaults to the primary key) |
| `index`, `index as ix_name` | An index starting at this column |
| `enum(A, B)`, `enc` | Allowed values; stored encrypted |
| `unique(a, b) as uk_ab`, `index(a, b)` | Composite constraints |
| `external table t { ... }` | A table owned elsewhere that you can reference |
| `service s "Order service" { tables }` | The tables one service owns, drawn as an area |
| `} audit envers(a, b)` | Hibernate Envers audit tables for the listed columns |
| `` `order-items` `` | A name with characters outside `[A-Za-z0-9_]` |

The [docs](https://jhzlo.github.io/resin/docs/) walk through each construct with a diagram. The
full grammar and the cardinality rules are in the [language reference](docs/SPEC.md).

## Flowcharts

resin is for schemas first, and it draws the flows around them too. A `.flow` file names shapes by
what they mean and says which leads to which. It is checked, linted and drawn by the same command
line, and the [flowchart page](https://jhzlo.github.io/resin/playground/flow/) of the playground
lets you draw by hand and writes the text for you. See
[Flowcharts](https://jhzlo.github.io/resin/docs/flowcharts/).

```flow
start   cart    "Cart is ready"
choice  paid    "Payment accepted?"
end     thanks  "Show the receipt"
end     retry   "Ask for another card"

cart -> paid
paid -> thanks  "yes"
paid -> retry   "no"
```

An arrow that says yes is drawn in green and one that says no in red. For any other answer, `pass` and
`fail` in front of it do the same.

One file can hold a flow as it is and as it is to be: `-` marks a line that is only in the first, `+`
one that is only in the second. resin draws the two over each other with what changes marked, next to
each other, or one at a time.

```flow
  start  asked  "Refund asked for"
- step   pay    "Transfer it by hand"
+ step   pay    "Refund the card"
  end    done   "Customer has the money"

  asked -> pay
- pay   -> done  "in 5 days"
+ pay   -> done  "the same day"
```

## Agent skills

Two skills let a coding agent answer "draw an ERD of these tables" or "show this process as a
flowchart, as is and to be" with a playground link that opens the finished diagram. Install them for
Claude Code, Codex, Cursor and others:

```bash
npx skills add JHZLO/resin
```

or in Claude Code as a plugin:

```text
/plugin install resin --marketplace JHZLO/resin
```

They live in [skills/](skills). For an AI chat without skills there is a prompt to paste,
[llms.txt](https://jhzlo.github.io/resin/llms.txt). See
[Agent skills](https://jhzlo.github.io/resin/docs/agent-skills/).

## Stability

From 1.0.0 the grammar, the model and the viewer's API follow semantic versioning: breaking changes
wait for 2.0. Drawings may get visual refinements in minor versions. Flowcharts are newer: their
grammar is at 0.1, and a minor version may still change it. See the [changelog](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how the project
is laid out and how a grammar change goes from the spec to the implementation.

## License

[MIT](LICENSE)
