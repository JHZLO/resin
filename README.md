# resin

[![CI](https://github.com/JHZLO/resin/actions/workflows/ci.yml/badge.svg)](https://github.com/JHZLO/resin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**ERDs and flowcharts, written as text.** You name the tables of a schema or the steps of a process,
and resin checks what you wrote and draws it as an SVG.

**[Playground](https://jhzlo.github.io/resin/playground/)** | [Docs](https://jhzlo.github.io/resin/docs/) | Language reference: [schemas](docs/SPEC.md), [flowcharts](docs/SPEC-FLOW.md) | [Changelog](CHANGELOG.md)

The playground and the docs are in English, [Korean](https://jhzlo.github.io/resin/ko/) and
[Japanese](https://jhzlo.github.io/resin/ja/).

<p><a href="https://jhzlo.github.io/resin/playground/flow/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="website/media/demo.dark.webp">
  <img src="website/media/demo.light.webp" alt="The flowchart page of the playground: a step typed in the text appears in the drawing, and moving one shape and renaming another in the drawing changes the text" width="100%">
</picture></a></p>

On the flowchart page of the playground, the text and the drawing are one document. Edit either, and the
other follows.

<table>
<tr>
<th width="50%">Schema: <code>account.erd</code></th>
<th width="50%">Flowchart: <code>payment.flow</code></th>
</tr>
<tr>
<td valign="top">

```
table users "Accounts" {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders "Customer orders" {
  id       bigint   pk
  user_id  bigint   -> users  index
  status   varchar  enum(PENDING, PAID)
  memo     text?
}
```

</td>
<td valign="top">

```
start   cart    "Cart is ready"
choice  paid    "Payment accepted?"
end     thanks  "Show the receipt"
step    retry   "Ask for another card"

cart  -> paid
paid  -> thanks  "yes"
paid  -> retry   "no"
retry -> paid
```

</td>
</tr>
<tr>
<td>
  <a href="https://jhzlo.github.io/resin/playground/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="examples/account.dark.svg">
    <img src="examples/account.light.svg" alt="The drawing of account.erd: orders.user_id points at users.id" width="100%">
  </picture></a>
</td>
<td>
  <a href="https://jhzlo.github.io/resin/playground/flow/"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="examples/payment.dark.svg">
    <img src="examples/payment.light.svg" alt="The drawing of payment.flow: yes leads to the receipt in green, no to another card in red" width="100%">
  </picture></a>
</td>
</tr>
</table>

In a schema, nullability (`text?`), indexes, enums and encrypted columns are syntax, and a foreign
key (`->`) looks different from a reference that only the application keeps (`~>`). In a
[flowchart](https://jhzlo.github.io/resin/docs/flowcharts/), a line that starts with `-` is only as is
and one with `+` is only to be, so one file holds both and the drawing marks what changes.

## Getting started

resin needs Node 22.18 or newer, and [elkjs](https://github.com/kieler/elkjs) for the layout.

```bash
npm install --save-dev @jhzlo/resin elkjs
```

```bash
npx resin account.erd > account.svg            # draw a schema
npx resin payment.flow > payment.svg           # draw a flowchart
npx resin schema.sql --from-sql > schema.erd   # import DDL
npx resin account.erd --to-sql postgres        # generate DDL
npx resin diff old.erd new.erd > changes.svg   # draw what changed
npx resin account.erd --lint                   # check in CI
```

SQL goes both ways for MySQL, PostgreSQL, SQLite, SQL Server and Oracle. As a
[GitHub Action](https://jhzlo.github.io/resin/docs/diff/), resin comments the drawing of what changed
on every pull request that touches a `.erd` file. All of it is also a
[library](https://jhzlo.github.io/resin/docs/library/), with the ERD playground's canvas as a
[viewer](https://jhzlo.github.io/resin/docs/embedding/) for a page of your own.

## With a coding agent

```bash
npx skills add JHZLO/resin
```

With these [two skills](https://jhzlo.github.io/resin/docs/agent-skills/), Claude Code, Codex, Cursor and
others answer "draw an ERD of these tables" or "show this process as is and to be" with a playground
link that opens the finished diagram. In a chat without skills, paste
[this prompt](https://jhzlo.github.io/resin/llms.txt) first.

## Stability

Since 1.0 the schema grammar, the model and the viewer's API follow semantic versioning. The
flowchart grammar is newer, at 0.1, and a minor version may still change it. Drawings may get visual
refinements in minor versions.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how the project is
laid out. resin is released under the [MIT license](LICENSE).
