# Library

resin is a library first: the playground and the command line are both small programs around it. Install it from npm, with [elkjs](https://github.com/kieler/elkjs) for drawing:

```bash
npm install @jhzlo/resin elkjs
```

It is published as JavaScript with type declarations. A page that shows diagrams the way the playground does (pan, zoom, focus, the dot grid and the table panel) uses `@jhzlo/resin/viewer`; see [Embedding the viewer](embedding.md). Flowcharts have an entry of their own, `@jhzlo/resin/flow`; see [Flowcharts](#flowcharts).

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

Parses, checks and resolves a document in one step. It returns:

| Field | What it holds |
|---|---|
| `doc` | The syntax tree, with a position on every node |
| `diagnostics` | Errors and warnings, in source order |
| `model` | The resolved model: tables, columns and relations. `null` when there is an error |

`formatDiagnostic(d, source, file)` prints one diagnostic in compiler format, and `hasErrors(diagnostics)` tells whether any of them is an error.

## toSvg(model, elk, options)

Draws a model and resolves to `{ svg, width, height, background, boxes, scene }`. `boxes` gives every card's position, for pages that decorate or navigate the drawing; `background` is the look's base color, or `null` for `graphite`; `scene` is the drawing as laid out (its cards, connectors and service areas), for `moveCard`. A service drawn folded (the `fold` option) has one box, whose `table` is `serviceCardId(service)`: `service` and the service's name in backticks, as in `` service `ordering` ``. The options are listed on the [SVG](svg.md) page.

## moveCard(scene, boxes, table, x, y)

Moves a card of a drawing to `(x, y)` without laying it out again, for a page that lets the cards be dragged (the viewer's canvas does). It replaces the card's box in `boxes` and returns what to draw again: `box`, the card's new place; `links`, its connectors as `[n, svg]`, the content of the drawing's `n`th `.rz-r` group; `areas`, the service areas (their masks and the `.rz-services` group) or `null` when the drawing has none; and `width` and `height`, the size the drawing now needs. A connector between two cards moved by as much keeps its route. Any other connector of the card runs between the sides of the two cards that face each other, with one turn halfway, or out of the same side and back when the cards are side by side. A card stays clear of the drawing's top and left edges, and a service's area wraps its cards where they are now.

resin itself has no runtime dependencies. Layout needs [elkjs](https://github.com/kieler/elkjs), which you pass in, so code that only checks a document never loads it.

## lint(doc)

Checks a document that compiled without errors against the [lint rules](lint.md) and returns their findings: warnings, in source order, each with the name of its rule in `rule`. `LINT_RULES` lists the rules.

```ts
const result = compile(source);
const findings = result.model ? lint(result.doc) : [];
```

## diff(before, after)

Compares two models. Returns `model`, the newer model with what is gone put back and every added, removed or changed table, column and relation marked with `change: { kind, details }`, which `toSvg` draws in color; and `changes`, the list of them. `diffMarkdown(changes)` writes the list as Markdown. See [Comparing versions](diff.md).

```ts
const { model, changes } = diff(compile(older).model!, compile(newer).model!);
const { svg } = await toSvg(model, new ELK());
console.log(diffMarkdown(changes));
```

## format(source)

Writes a document in resin's one layout, as `resin fmt` does; [Formatting](formatting.md) describes it. Returns `text`, the formatted document, and `diagnostics`, empty unless the source has syntax errors, in which case `text` is `null`. Only whitespace changes, and the result parses to the same document.

```ts
const { text, diagnostics } = format(source);
if (text !== null) await writeFile("schema.erd", text);
```

## toSql(model, options)

Writes a model as SQL DDL; [Generating SQL](generating-sql.md) describes it. `options.dialect` is one of `SQL_DIALECTS` (`mysql`, `postgres`, `sqlite`, `sqlserver`, `oracle`), and `options.service` limits it to one service's tables, for that service's own database. Returns `sql` and `notes`, the lines that say what was written in an unexpected way. Throws when the document has no such service.

```ts
const { sql, notes } = toSql(compile(source).model!, { dialect: "postgres" });
```

## fromSql(sql, options)

Converts SQL DDL to resin source, as the playground does on paste; [Importing SQL](sql.md) lists the rules. It returns:

| Field | What it holds |
|---|---|
| `source` | The resin source. Empty when the SQL creates no table |
| `notes` | What did not convert, or converted with a caveat: `{ message, line, col }`, positions in the SQL |
| `tables` | How many tables were converted, not counting the external tables added for references |

| Option | What it does |
|---|---|
| `known` | Names of tables already in the document the result goes into. References to them point at them instead of adding external tables |
| `inferReferences` | Also read `<table>_id` columns without a foreign key as logical references (`~>`) |

`looksLikeSql(text)` tells whether a text is SQL that creates a table, for deciding when to convert.

## fromSchema(schema, options)

Writes a schema you already hold as data, such as what `information_schema` or a driver's metadata reports, as resin. It goes through the same rules as `fromSql`, so a schema read from a live database and the same schema as DDL come out as the same resin, and it returns the same `{ source, notes, tables }` and takes the same options. A note's `line` is the table's place in `tables` (from 1) and its `col` the column's place in that table, or 0 for the table itself.

It can also say two things SQL cannot: a foreign key with `kind: "logical"` is written `~>`, and a column with `encrypted: true` is written `enc`.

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

| Field | What it holds |
|---|---|
| `tables[].name`, `schema`, `comment` | The table, the schema it is in, and its comment. Tables from two or more schemas are written in a service each |
| `columns[]` | `name`, `type` as the database writes it (`varchar(255)`, `bigint unsigned`, `enum('A','B')`), `nullable`, and optionally `comment`, `values` (allowed values the type does not carry) and `encrypted` |
| `primaryKey` | The primary key's columns, in key order |
| `indexes[]` | `name`, `columns` and `unique`. Leave the primary key's own index out |
| `foreignKeys[]` | `columns`, the target `table` (with its `schema` when it is in another one), `references` (the target columns, pair by pair; left out, the primary key), `name`, and `kind`: `physical` (the default) or `logical` |

## neighbors(model, table, steps)

The part of a model within `steps` references of one table: that table, the tables it references and the ones referencing it (one step), their neighbors too (two steps), and every relation among them. Columns keep their references to the tables left out, so `toSvg` still marks them as foreign keys. The playground's related view draws this.

```ts
const part = neighbors(result.model, "orders", 1);
const { svg } = await toSvg(part, new ELK());
```

## Flowcharts

`@jhzlo/resin/flow` compiles and draws [flowcharts](flowcharts.md). It works as the schema's functions do, on the source of a `.flow` file:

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

`compileFlow(source)` returns `doc`, `model` and `diagnostics`, like `compile`. The model lists the flow's `shapes`, `connections` and `services`; `placed` tells whether the document has a `layout` block. A connection's `outcome` is the `pass` or `fail` that is written, or `null`, also for a plain yes or no. A shape's `color` is the one the [`colors` block](flowcharts.md#colors) gives it, one of `SHAPE_COLORS`, or `null`; `legend` lists what the colors mean, as `{ color, text }` in the order of the document. A service's `area` is the size it was given in the `layout`, or `null`. `lintFlow(doc)` checks the [lint rules for flowcharts](flowcharts.md#lint-rules), which `FLOW_LINT_RULES` lists.

`toFlowSvg(model, elk, options)` resolves to `{ svg, width, height, scene }`, where `scene` has the place of every shape, connector and service area. Its `legend` has the same for what the colors in the drawing mean. ELK lays out a flow without a `layout` block, and one with a folded service. It is never called for a flow that stands in lanes, which takes at least one service that is not folded.

| Option | Values | Default |
|---|---|---|
| `look` | `graphite`, `light` or `dark`, as for a [schema](svg.md#looks) | `graphite` |
| `direction` | `right`, or `down` to read the flow top to bottom | `right` |
| `lanes` | One [lane](flowcharts.md#lanes) for each service, with the flow running through them in order | `false` |
| `view` | For a flow [as is and to be](flowcharts.md#as-is-and-to-be): `changes`, `both`, `as-is` or `to-be`, which `FLOW_VIEWS` lists | `changes` |
| `fold` | Names of [services to draw as one card each](flowcharts.md#folded-services); names the flow does not have are ignored | none |
| `standalone` | Adds a style that picks the ink color from the reader's theme, for files embedded with `<img>` | `false` |

The few words resin adds to a drawing, such as the titles over the two versions of `both`, are in English. After `setLanguage("ko")` or `setLanguage("ja")` they are in Korean or Japanese, here and in `toSvg`. So is what `diffMarkdown` and `diffFlowMarkdown` say of a change; the names and texts of the document stay as they are.

`parseFlow`, `checkFlow` and `lowerFlow` are the steps `compileFlow` runs.

In the model of a flow as is and to be, a shape or a connection that differs has a `change`: its `kind` (`added`, `removed` or `changed`), the `details`, and `was`, the way it is today. Three functions work with it:

- `diffFlow(before, after)` makes one such model of two, for example of two files.
- `flowVersion(model, "as-is")` takes one version out of it, as a model without changes. `"to-be"` gives the other one. A connection's `index` points to its line in the document's list of connections, starting at zero. When identical `-` and `+` lines share one connection in the combined model, `index` points to the `+` line and `asIsIndex` to the `-` line.
- `diffFlowMarkdown(model)` lists the changes in Markdown.

`foldFlow(model, names)` is what the `fold` option does to the model, with or without changes. In place of the shapes of each service in `names` there is one shape with a `card`: the `service`, its `description` and the `count` of its shapes. The shape's `name` is `service` and the service's name in backticks, as in `` service `mail` ``. A connection that stands for several has them in `parts`.

## Lower-level steps

`parse`, `check` and `lower` are the steps `compile` runs, exported for tools that need one of them on its own: an editor that wants the syntax tree, say, or a linter that only checks.

## Table identities and composite relations

A service-owned table has a qualified `name`, such as `billing.orders`, and a short `label`. Use `name` for relationships and `neighbors`, and `label ?? name` for display. Unscoped names containing a dot are quoted in their identity to avoid colliding with a service-qualified table.

A composite FK remains one entry in `model.relations`. Read `childColumns ?? [childColumn]` and `parentColumns ?? [parentColumn]` as ordered pairs. `constraint` stores its optional name. `ModelTable.foreignKeys` lists the composite declarations.
