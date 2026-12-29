# resin language reference (v0.2)

resin is a small language for entity-relationship diagrams. It records the facts a schema carries
(nullability, keys, physical and logical references, indexes, encryption, audit tables) **as syntax
rather than as comment conventions**, checks them, and draws them as SVG.

This document is the definition of the language. When the implementation (`src/`) disagrees with
it, the implementation is wrong.

## 1. Overview

```erd
%% Orders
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
  id          bigint    pk
  order_id    bigint    -> orders.id
  product_id  bigint    "Product in the catalog service"
  quantity    int
  created_at  datetime
  unique(order_id, product_id) as uk_order_product
}
```

## 2. Lexical structure

| Element | Form | Notes |
|---|---|---|
| Identifier | `[A-Za-z_][A-Za-z0-9_]*` | Tables, columns, types, names, enum values |
| Backtick identifier | `` `...` `` | Any characters except a backtick or a newline. For hyphens, spaces, Hangul. Never a keyword |
| Number | `[0-9]+` | Only in type arguments and enum values |
| String | `"..."` | Two escapes: `\"` and `\\`. Must end on the same line |
| Comment | `%%` to the end of the line | |
| Punctuation | `{ } ( ) , . ?` | |
| Reference arrows | `->` `~>` | Physical FK / logical reference |
| Newline | `\n` | **Ends a statement.** Ignored inside parentheses |

Keywords (`service` `table` `external` `pk` `uk` `enc` `enum` `index` `unique` `as` `audit`) are
**contextual**: they are not reserved, so a column may be called `index`; the position decides.
A backtick name is never a keyword. `` `users` `` and `users` are the same name.

A name made of non-ASCII letters must be written in backticks (`` `주문` ``); the lexer reports it
once and suggests the backticks.

## 3. Grammar (EBNF)

```ebnf
document    = { NL | service | table } EOF ;
service     = "service" name [ STRING ] "{" { table | NL } "}" ( NL | EOF ) ;
table       = [ "external" ] "table" name [ STRING ] "{" { member | NL } "}" [ audit ] ( NL | EOF ) ;
member      = constraint | foreign | column ;

column      = name type { modifier } ( NL | "}" ) ;   (* "}" is not consumed, for one-line tables *)
type        = IDENT [ "(" NUMBER { "," NUMBER } ")" ] [ "?" ] ;
modifier    = "pk" | "enc"
            | "uk" [ "as" name ]
            | "index" [ "as" name ]
            | "enum" values
            | ( "->" | "~>" ) name [ "." name [ "." name ] ]
            | STRING ;

constraint  = ( "unique" | "index" ) list [ "as" name ] ;  (* only when "(" directly follows the keyword *)
foreign     = "foreign" list ( "->" | "~>" ) name [ "." name ] list [ "as" name ] ;
audit       = "audit" IDENT [ list ] ;
list        = "(" [ name { "," name } [ "," ] ] ")" ;
values      = "(" [ value { "," value } [ "," ] ] ")" ;
value       = name | NUMBER ;
name        = IDENT | QUOTED ;
```

## 4. Semantics

### 4.1 Tables

- `table name ["description"] { ... }`: names are unique within their service, or the unscoped part of a document, external tables
  included. The description is for people.
- `external table name ["description"] { ... }`: a table that lives **outside this document**
  (another service, another database). List only the columns you point at, usually the primary
  key. It receives references and is checked like any other table. Its columns cannot hold
  references (`->`, `~>`), and it cannot have `audit`.

### 4.2 Columns

`name type[?] modifiers...`: the name comes first, as in SQL DDL.

- The **type** is a physical type name, optionally with arguments: `bigint`, `varchar(32)`,
  `decimal(12,2)`. Arguments are kept as written and may be left out.
- **`?`** marks a nullable column (`varchar?`, `varchar(32)?`). No `?` is a positive claim that
  the column is NOT NULL.
- Modifiers come in any order. Writing the same modifier twice is an error.

| Modifier | Meaning |
|---|---|
| `pk` | Primary key. On several columns: a composite primary key. Cannot be combined with `?` |
| `uk` / `uk as name` | Single-column UNIQUE |
| `enc` | Stored encrypted |
| `enum(A, B)` | Allowed values: names or numbers (`enum(0, 1, 2)`). Write only values the schema or its comments support |
| `index` / `index as name` | An index whose first column is this one. Leave out `as` when the name is unknown |
| `-> t.c` | Physical FK: the database declares a `FOREIGN KEY` constraint |
| `~> t.c` | Logical reference: the application treats it as a reference, the database has no constraint |
| `"..."` | A description for people. **Descriptions carry no facts**: anything a modifier can say goes in a modifier |

### 4.3 References and cardinality

- A single-column reference is attached to a column. Composite references use `foreign(a, b) -> target(x, y) as name` inside the child table. Both lists must have at least two distinct columns and the same length. Position pairs the columns; this is one constraint, not several independent foreign keys. `~>` declares a logical composite reference.
- `-> service.table.column` selects an exact service and column. A two-part name remains `table.column`. An unqualified table is resolved in the current service first, then by a unique name across the document. Ambiguous names are errors. A composite target may be `service.table(x, y)`.
- Without `.c`, the reference points at the target's primary key, which must be a single column.
- The target must be a `table` or an `external table` of the same document.
- **How many**: when the referencing column has `uk`, or is the table's only primary key, the
  relation is one-to-one; otherwise one-to-many.
- **Whether a parent must exist**: a NOT NULL referencing column means every child has exactly
  one parent; a `?` column means zero or one.
- When the type name differs from the target column's type name, a warning is reported. Type
  arguments (lengths) are not compared.

### 4.4 Names (`as`)

Index and unique constraint names follow `as`. Parentheses only ever hold lists.

- On a column: `uk as uk_order_no`, `index as idx_user_id`
- On a table constraint: `unique(a, b) as uk_ab`, `index(a, b) as ix_ab`

A name used twice within one table is an error.

### 4.5 Table constraints

Written as a line inside the table block. A constraint starts only when `(` directly follows the
keyword, so `index int` is a column called `index`.

- `unique(a, b)` / `unique(a, b) as name`: composite UNIQUE
- `index(a, b)` / `index(a, b) as name`: composite index

For a single column use the column modifiers `uk` and `index`; a single-column constraint is
reported as a warning.

### 4.6 Audit tables (`audit`)

Declares audit tables in one line. `audit` is followed by a **method**; the only method today is
`envers` (Hibernate Envers).

- `} audit envers(c1, c2)`: `<table>_aud` holds the primary key, `rev`, `revtype` and the listed columns.
- `} audit envers`: every column except the primary key, `created_at` and `updated_at`.
- As soon as one table uses `audit envers`, a `revinfo` table and its relations are generated.
  Declaring `revinfo` or `<table>_aud` yourself is therefore an error.
- Not allowed on tables without a primary key, nor on external tables.

### 4.7 Services (`service`)

resin is written for schemas split across services. `service name ["description"] { tables }` says
that the tables written inside it belong to one service, which owns them and keeps them in its own
database. The description is for people.

- A service holds `table` and `external table` blocks and nothing else. Write the tables of every
  service the document describes in that service's block; an `external table` is a table of a
  service the document does not describe, and putting it in a block names that service.
- Services do not nest, and a table belongs to at most one service. Tables outside every service
  belong to none, as in a document about a single service.
- Service names are unique within a document. They are names of their own: a service may share its
  name with a table.
- Table names are unique within a service. The model uses qualified service and table names as stable identities and keeps the short label separately. References may reach across services.
- **A physical reference (`->`) from a table of one service to a table of another is reported as a
  warning**: a `FOREIGN KEY` ties the data of two services together, and cannot span two databases
  at all. Write `~>`, a logical reference, instead. A reference to or from a table outside every
  service is not checked.
- A service with no tables is reported as a warning.
- When audit tables are drawn, `<table>_aud` belongs to the service of its table; `revinfo` belongs
  to none.

## 5. SVG rendering

`toSvg(model, elk, options)` draws the model itself. Layout uses [ELK](https://eclipse.dev/elk/)'s
layered algorithm. Left to right, the default, there is a port on every column row, so each connector
runs from a foreign key row to the primary key row it points at; top to bottom, see Direction.

- **Cards**: the table name and description in the header, then one row per column: a key label
  (`PK`, `UK` or `FK`) in a gutter, the column name with its tags (`ENUM`, `ENC`, `IX`, and `FK` on a
  primary key) after it in small capitals without a box, its description, and the type in a
  left-aligned column against the right edge. The name and its tags are one column, so the
  descriptions of a card start at one place, and so do its types. A nullable column is marked `NULL`
  after its type, as in DDL, in the same square chip as the header's tag; a card with any nullable
  column keeps a narrow column for it at the right edge, so the types stay aligned. Composite constraints
  are listed under the rows. Corners are small (8 units), the header's tag (`EXTERNAL`, `ENVERS`) is a
  rectangle and the edge is one even line. `hide` leaves parts of the rows out (`keys`, `tags`,
  `descriptions`, `types`, `nulls`); the name always stays and the card narrows to what is left.
- **Connectors**: orthogonal with tight bends. Solid for physical FKs, dashed for logical
  references. Both ends are marked in crow's foot, with the number beside the mark. The primary key
  end says how many parents a referencing row has: two bars and `1` when the referencing column is
  NOT NULL, a bar, a ring and `0..1` when it is nullable. The foreign key end says how many
  referencing rows a parent has: a crow's foot and `N` (one-to-many), or a bar and `1`
  (one-to-one). Left to right, connectors from one primary key row share their first stretch, so a
  row that both NOT NULL and nullable columns reference leaves by two points 12 units apart, the NOT
  NULL ones above. `edges: "curved"` draws S-bends with level ends instead, straight for 18 units out
  of each card, and keeps the routed path, with wide bends, wherever an S-bend would cross another
  card.
- **Direction**: left to right by default, a referenced table to the left of the tables that
  reference it, each connector joining the two rows. `direction: "down"` runs top to bottom instead:
  a referenced table above, each connector from the bottom of its card to the top of the other card,
  because a row has ends only at the sides of its card. The marks then lie across the line below
  the referenced card and above the referencing one, with the numbers to the right of the line, and
  curved connectors have upright ends. A composite reference is one connector, and a connector that crosses
  the top of a service's area breaks behind the service's name.
- **Services** are areas around their tables, laid out by ELK as nodes that hold the cards, so a
  service keeps its tables together and connectors cross from one service to another. Inside a
  service, cards in neighboring layers are at least 48 units apart, room for both ends, and a
  reference to its own table turns 36 units from its card, as it does outside. An area has a faint
  tint, an even edge with corners of 12 units, and its name and description at the top left. The
  tint stops at the cards, so a card is the same color inside an area as outside it. Every look
  draws services in ink alone, with the cards' edge. A service is `g.rz-svc[data-svc]`, its label
  `g.rz-svc-head`.
- **Folded services** (`fold: [names]`, `--services` for every service) are one card each instead
  of an area: the service's name and description in the header, and a row per table with its
  number of columns and its `EXTERNAL` or `ENVERS` tag. A service whose tables are all external is
  dashed and tagged `EXTERNAL`. References inside a folded service are
  counted under its rows (`3 references inside`); a reference that leaves it joins the row of its
  table (top to bottom, its card), once per pair of rows and kind of reference, with no mark or
  number at a row's end because the connector may stand for several references; its primary key end
  says `0..1` when any of them is nullable. The card is `g.rz-t[data-svc]` with `service` and the
  service's name in backticks as `data-t` (`` service `ordering` ``), which no table's identity can
  be, and each row has its table's identity in `data-table`.
- **External tables** have a dashed border and an `EXTERNAL` tag. **Audit tables** are folded into
  an `ENVERS` tag by default; `audit: "expand"` draws `revinfo` and `*_aud` as tables.
- `columns: "keys"` shows only key and reference columns and folds the rest into `+N columns`.
  `columns: "none"` draws the headers alone, sized to the name. Left to right, each connector runs
  between the middles of two headers, and a header shared by several connectors gathers them there.
- **Looks** (`look`), one layout and one card anatomy in different finishes:
  - `graphite` (the default) paints no background. Ink is `currentColor` with a fixed ramp of
    opacities. `standalone: true` adds a `<style>` that picks the
    ink color from `prefers-color-scheme`, for SVG files embedded with `<img>`.
  - `light` and `dark`, a whiteboard: a flat stage (`#F2F2F7` with dots `#C7C7CC`, or `#191919`
    with dots `#38383A`, a dot every 24 units from the drawing's origin), solid cards one step above
    it (`#FFFFFF` edged `#D1D1D6`, or `#262628` edged `#444446`, a 1 unit even edge) and no shadow,
    neutral gray ink stepped so names lead and comments, types and row lines recede, a header band
    with a firm rule under it, the `PK` label in amber, `UK` and `FK` in gray, and gray connectors.
    `toSvg` returns the stage's color as `background` (`null` for graphite).
- **Live canvases**: `stage: false` leaves the stage (its color and dot grid) out and keeps the
  cards, so a page can paint the stage itself (the playground does, with CSS, so the dots follow
  every pan and zoom). `toSvg` returns every card's position as `boxes`. `idPrefix` (default
  `rz-`) prefixes every id, so several drawings can share a page.
- **Hooks for viewers**: a table is `g.rz-t[data-t]`, its header `g.rz-head`, a column row `g.rz-c[data-c]`, a connector
  `g.rz-r` with `data-a`/`data-ac` (primary key side) and `data-b`/`data-bc` (foreign key side). In
  `graphite` a table's shadow (`.rz-s`) carries the same `data-t`, and in a light or dark drawing
  with its stage the dot grid is `.rz-grid`, so a viewer can fade a table or hide the grid with CSS
  alone.
- **Deterministic**: text is never measured. Widths follow fixed rules (monospace: 0.6em per
  cell; proportional: 0.57em per Latin letter, 1em per CJK character), so the same input yields the
  same SVG in a browser and on the command line.
- **Words of resin's own**: the few words that are not in the document, such as `+N columns`,
  `NEW` or what a tooltip says of a change, are in English. After `setLanguage("ko")` or
  `setLanguage("ja")` they are in Korean or Japanese and are measured as such, here, in flowcharts and
  in the Markdown of a diff; a Japanese drawing also names Japanese fonts. The labels that stand for
  syntax or SQL (`PK`, `UK`, `FK`, `IX`, `NULL`, `ENUM`, `ENC`, `EXTERNAL`, `ENVERS`) and the text of
  the document stay as they are, and so do the names in `data-` attributes. The command line does not
  change the language.

## 6. Diagnostics

Every error and warning has a `line:column` position, and most have a hint. The parser skips the
line an error is on and keeps going, **so one run reports several errors**. When there are syntax
errors, semantic checks do not run (they would report bogus follow-up errors). When there is any
error, no model and no output are produced. Messages, hints and notes are in English in every
language; the playground translates them where it shows them.

## 7. Migrating from v0.1

The parser recognizes v0.1 syntax and says how to write it in v0.2.

| v0.1 | v0.2 |
|---|---|
| `erd` on the first line | Delete it |
| `index(idx_name)` | `index as idx_name` |
| `unique name(a, b)` / `index name(a, b)` | `unique(a, b) as name` / `index(a, b) as name` |
| `} audit(a, b)` / `} audit` | `} audit envers(a, b)` / `} audit envers` |
| An outside reference written as a description | Declare an `external table` and use `~>` |
| `group name { ... }`, which lasted a day before 0.2 | `service name { ... }` |

## 8. Importing SQL

`fromSql(sql)` (the playground's paste, `resin --from-sql`) writes SQL DDL as resin. It is part of the
language's definition in the same way as the drawing: these rules say what each SQL fact means in
resin. `fromSchema(schema)` takes the same facts as data (tables, columns with their types as the
database writes them, keys, indexes and foreign keys) and follows the same rules; it can also state a
logical reference (`~>`) and an encrypted column (`enc`), which SQL cannot.

### 8.1 Reading

- One reader takes every dialect: MySQL and MariaDB, PostgreSQL, SQLite, SQL Server and Oracle.
  Names are quoted with `"..."`, `` `...` `` or `[...]`; a `[` that cannot start a name (`text[]`)
  is punctuation. Strings take `''`, and also `\'` when the text uses backticks (MySQL dumps).
  Comments are `--`, `/* */` and `#` at the start of a line. MySQL's `/*!NNNNN ... */` is read as
  code.
- Statements end at `;`, at a line holding only `GO` or `/`, at the delimiter `DELIMITER` sets, and
  before a line that starts with `CREATE` or `ALTER` outside parentheses. psql meta-commands and the
  data of `COPY ... FROM stdin` are skipped.
- Each statement is read on its own. Read are `CREATE TABLE`, `DROP TABLE`, `ALTER TABLE` (`ADD`
  constraints and columns, `ALTER COLUMN ... SET` / `DROP NOT NULL`, `MODIFY`), `CREATE [UNIQUE]
  INDEX`, `COMMENT ON TABLE` / `COLUMN`, `CREATE TYPE ... AS ENUM`, `ALTER TYPE ... ADD VALUE` and
  SQL Server's `sp_addextendedproperty` for `MS_Description`. Every other statement is skipped.
- Tables are resolved in two passes: first `CREATE TABLE`, `DROP TABLE` and enum types, in order;
  then `ALTER TABLE`, `CREATE INDEX` and `COMMENT ON`, in order. References are resolved last.
- Explicitly qualified SQL table names match their exact schema. An absent target becomes an external table; the importer never substitutes a table from another schema. Unqualified targets first use the referencing table's schema and otherwise must be unambiguous. Standard double-quoted names preserve case. The declared spelling is written in resin.
- When the tables come from two or more schemas, each schema's tables are written in a `service`
  named after the schema, as a schema per service is a common way to split one database; in the
  order the schemas first appear, tables of no schema outside. One schema (all `public`, say) makes
  no service. A foreign key from one schema into another stays `->`, as written, so the checker
  warns about it.

### 8.2 Mapping

| SQL | resin |
|---|---|
| `NOT NULL`, or a primary key column | No `?` |
| Any other column | `?` |
| `PRIMARY KEY` (column, table or `ALTER TABLE ADD`) | `pk` on each column |
| A unique constraint or unique index over one column | `uk` / `uk as name`. Left out on a column that is the whole primary key |
| The same over several columns | `unique(...)` / `unique(...) as name`. Left out when it is the primary key |
| An index over one column | `index` / `index as name`; a second index on the same column is left out |
| The same over several columns | `index(...)` / `index(...) as name` |
| A one-column foreign key to `t.c` | `-> t` when `c` is the primary key of `t`, `-> t.c` otherwise |
| A foreign key over several columns | `foreign(a, b) -> t(x, y) as name`, preserving the order of both column lists |
| A foreign key to a table the SQL does not create | `-> t`, and `external table t` with the columns referenced; a lone column is its `pk`. Without a column, the column is taken to be `id` |
| A foreign key to a table in `known` | `-> t` / `-> t.c`, with no external table |
| MySQL `enum('A', ...)` | Type `enum`, `enum(A, ...)` |
| A column whose type is a `CREATE TYPE ... AS ENUM` | That type, `enum(...)` |
| `CHECK (c IN (...))`, `CHECK (c = ANY (ARRAY[...]))`, `CHECK (c = v OR c = w ...)` | `enum(...)` on `c` |
| A column or table comment (`COMMENT`, `COMMENT=`, `COMMENT ON`, `MS_Description`) | The description, on one line |
| `revinfo`, and `<t>_aud` holding `rev` and `revtype` for a table `t` with a primary key | `audit envers` on `t` when `<t>_aud` holds every column `audit envers` would, `audit envers(...)` with the columns it holds otherwise; `revinfo` and `<t>_aud` are not written |
| `CREATE VIEW` of the name of a table created before it | The table is dropped (mysqldump's placeholder) |

- **Types** are lowercased and normalized to one name with number arguments: multi-word names
  (`character varying` → `varchar`, `double precision` → `double`, `timestamp with time zone` →
  `timestamptz`), `serial` types to their integer type, integer display widths and `unsigned`
  dropped, non-number arguments (`max`, `*`) drop the arguments, the schema of a type is dropped,
  arrays get PostgreSQL's `_` prefix (`text[]` → `_text`), and a column with no type is `any`.
- **Names** that are not identifiers, and **enum values** that are neither identifiers nor numbers,
  are written in backticks. Backticks and line breaks inside a name become underscores. If this
  would collide with another name, a numeric suffix makes it distinct. Every renamed name and
  every enum value that cannot be written is reported in the notes. References use the new names.
- **Inferred references** (`inferReferences`) are off by default. A column without a reference
  whose name ends in `_id` or `Id` points with `~>` at the table named by the words before it,
  singular or plural, possibly after up to three leading words, when that table's primary key is
  one column of the same type name. A name with several matching tables is not inferred, even
  when only one has a compatible key; a note lists the ambiguity. The output then starts with a
  comment saying so when at least one reference was inferred.

### 8.3 What is left out

- Not written: defaults, auto-increment and identity, checks other than value lists, `ON DELETE` /
  `ON UPDATE`, collations, storage and partition options, sequences, privileges and data.
- Views, materialized views, triggers, functions and procedures are not written; the first line
  counts them: `%% Skipped: 2 views, 1 trigger`.
- A foreign key whose target or column pairs cannot be resolved, and an expression index, stay
  in their table as a comment, `%% Not converted: ...`. A partial unique index is written as a plain index with the
  comment `%% Partial unique index ...`, because it is unique among some rows only.
- Every comment of this kind, every skipped object and every statement that could not be read is
  also reported as a note with its line and column in the SQL.
- Unclosed SQL quotes, comments and parentheses are reported as notes at their opening position.
  Complete statements before the broken input are still imported; a partial result is not silent.

## 9. Lint

`lint(doc)` checks a document that compiled without errors against rules of schema design. A finding
is a warning that carries the name of its rule; it never stops the output. The command line runs the
rules with `--lint`, and the playground runs them on every change.

An **index of a table** is any of: the primary key (its columns in document order), a `uk`, a
`unique(...)`, a column `index` and an `index(...)`. An index **starts with** a column when the
column is the first in its list.

| Rule | Reported when | Where | Message |
|---|---|---|---|
| `ref-index` | A column of a table (not external) holds a reference (`->` or `~>`) and no index of the table starts with it | The column name | ``reference column `c` has no index`` |
| `no-pk` | A table (not external) has no primary key | The table name | ``table `t` has no primary key`` |
| `unrelated` | The document has two or more tables, and no reference joins this one to another table. A reference of a table to itself does not count | The table name | ``table `t` has no references to or from other tables``; for an external table, ``external table `t` is not referenced`` |
| `type-drift` | Columns of one name appear in two or more tables with different type names (arguments are not compared). The type most of them have is taken as the norm, the first one on a tie, and every other column is reported. A column whose reference already gets the type mismatch warning is left out of the comparison | The type | ``column `c` is int here but bigint in `t1`, `t2` `` (at most three tables, then `and N more`) |
| `dup-index` | An `index` or `index(...)` whose column list is the start of another index's list. When the lists are equal, the later one is reported, unless the other is unique. Also a `uk` or `unique(...)` over exactly the primary key's columns | The `index`, `uk`, `unique` or `index(` keyword | ``the index on (`a`) is covered by `ix_ab` (`a`, `b`)``; ``unique on (`id`) repeats the primary key`` |

Every finding has a hint on how to fix it. In compiler format the rule follows the message in
brackets: ``schema.erd:28:3: warning: reference column `payer_user_id` has no index [ref-index]``.

## 10. Diff

`diff(before, after)` compares two models and returns a **merged model**, which draws what changed,
and the **list of changes**. The command line runs it as `resin diff <before.erd> <after.erd>`; the
playground draws it when a link carries both versions.

### 10.1 What is compared

- Tables by name, columns by name within their table, relations by their child column and parent
  column. Generated audit tables are not compared; a change to them shows as a change to the
  `audit` of their table.
- A column **changes** when any of these differ: type (with its arguments), nullability, primary
  key, unique (and its name), encryption, enum values, index (and its name), reference (target and
  kind), description.
- A table **changes** when one of its columns is added, removed or changed, or when any of these
  differ: external or not, description, service, its `unique(...)` and `index(...)` constraints,
  audit.
- A relation changes when its kind (`->` to `~>`), cardinality (one-to-one or one-to-many), or
  parent requirement (optional or required) changes. Its change details describe each difference.

### 10.2 The merged model

It is the newer model with everything that is gone put back: a removed table after the table that
came before it in the older model, a removed column after the column that came before it, removed
relations after the rest, and the service of a removed table when no newer table keeps it. Every added,
removed or changed table, column and relation carries `change: { kind, details }`, where `details`
says in words what changed (`now NOT NULL`, `type int → bigint`, `values A, B → A, B, C`).

### 10.3 Drawing

`toSvg` marks the changes it finds in a model. Colors: added green, removed red, changed amber, the
same values as the playground's status colors in the light and dark looks, and middle tones that
read on light and dark pages in `graphite`.

- A changed table has a 1.5 unit border in its color and a tag in the header: `NEW`, `REMOVED` or
  `CHANGED`. A removed table is drawn at 60% opacity.
- A changed column row has a bar at its left edge and a faint tint; a removed column is struck
  through and drawn at 55% opacity. Its tooltip ends with what changed.
- An added or changed connector is drawn in its color; a removed one in red at 60% opacity.

### 10.4 The list

In the order of the merged model: each added, removed or changed table, and under a changed table
each added, removed or changed column, with the details. `diffMarkdown(changes)` writes it as a
Markdown list, `+` for added, `-` for removed and `~` for changed.

## 11. Formatting

`format(source)` writes a document in resin's one layout, so that two people who write the same
schema write the same text, and a change to a file shows only the lines it changes. `resin fmt`
and the playground's Format use it.

### 11.1 Guarantees

- Only a document without syntax errors is formatted. With one, `format` returns no text and the
  errors, and the file is left as it is.
- The result parses to the same syntax tree as the source, apart from positions, and keeps every
  comment, in order.
- Formatting a formatted document changes nothing.
- Only layout changes: line breaks, indentation and spaces. Names, strings, backtick names and
  comments are kept exactly as written, and modifiers stay in the order they were written.

### 11.2 The layout

- **One statement per line.** A table written on one line, `table t { id bigint pk }`, is written
  over three. Each `{` ends its line and each `}` starts one.
- **Indentation** is two spaces per block: the members of a table, the tables of a service, and
  four spaces for the members of a table in a service.
- **Columns line up within their table**: names, then types, each padded to the longest of the
  table plus two spaces, then the modifiers, two spaces apart. A wide character (Hangul, CJK)
  counts as two cells, as in a monospace editor. Constraint lines (`unique(...)`, `index(...)`,
  `foreign(...)`) are not padded.
- **Spaces within a statement**: one between words; none after `(` or `.`, nor before `)`, `,`,
  `.` or `?`; `(` follows a name directly (`varchar(32)`, `enum(A, B)`, `unique(a, b)`); one space
  after a comma, except between type arguments (`decimal(12,2)`). `->` and `~>` have a space on
  each side, and `} audit envers(a, b)` keeps its audit on the line of the `}`.
- **Blank lines**: at most one in a row, none at the start of the document or of a block nor
  before a `}`, and one after each table or service that something else follows. Other blank
  lines, such as one between groups of columns, are kept.
- **Comments** stay on their lines. A comment line takes the indentation of its block; a comment
  after a statement follows it after two spaces.
- **A statement over several lines**, possible inside parentheses, keeps its line breaks. Its
  first line is formatted as above; the lines after it are indented two more spaces, and a line
  that starts with `)` lines up with the statement.
- Lines end with `\n`, tabs become spaces, trailing spaces are removed, and a document that is not
  empty ends with exactly one newline.

## 12. Generating SQL

`toSql(model, { dialect, service })` (`resin --to-sql <dialect>`) writes a model as SQL DDL for one
of the five dialects §8 reads: `mysql`, `postgres`, `sqlite`, `sqlserver` and `oracle`. It is §8
run backwards: importing what it writes gives the same document back, apart from what SQL cannot
hold (§12.4).

### 12.1 What is written

| resin | SQL |
|---|---|
| A `table` | `CREATE TABLE`, in document order. External tables are not created: they live elsewhere |
| `audit envers` | `revinfo` and `<t>_aud`, created after the other tables, as Envers creates them |
| A column | Its name and its type as written, then `NOT NULL` unless it has `?` |
| `pk` | `PRIMARY KEY (...)`, its columns in column order |
| `uk`, `unique(...)` | `UNIQUE (...)`, or `CONSTRAINT name UNIQUE (...)` when named |
| `index`, `index(...)` | `CREATE INDEX name ON t (...)` after the table. Without a name: PostgreSQL writes `CREATE INDEX ON t (...)`, MySQL an `INDEX (...)` in the table; SQLite, SQL Server and Oracle need a name, so `ix_<table>_<columns>` is made up and noted |
| `enum(...)` | `CHECK (c IN (...))` on the column: numbers bare, other values as strings |
| `-> t.c`, `foreign(...) -> t(...)` | `FOREIGN KEY (...) REFERENCES t (...)`, with `CONSTRAINT name` when named. Added after every table with `ALTER TABLE ... ADD`, so tables may refer to one another in any order; on SQLite, which cannot add one later, inside `CREATE TABLE` |
| A description | MySQL `COMMENT`, PostgreSQL and Oracle `COMMENT ON`, SQL Server `sp_addextendedproperty` with `MS_Description`; SQLite has none, so an SQL comment |

- **Types** are written as they are in resin, with their arguments. resin does not translate
  types between databases: a document meant for one database names that database's types. Two
  exceptions keep enum types working: MySQL's type `enum` with `enum(A, B)` is written
  `enum('A', 'B')`, and on PostgreSQL a column with `enum(...)` whose type is not a built-in type
  gets `CREATE TYPE type AS ENUM (...)` once, before the first table that uses it, instead of a
  check. On other dialects the type `enum` is written `varchar(255)` with the check, and noted.
- On SQL Server a table outside every schema is written in `dbo`, the schema its descriptions name.
- **Names** are quoted with the dialect's quotes (`` ` `` on MySQL, `[ ]` on SQL Server, `"`
  otherwise) when they are not plain identifiers or are reserved words, and on PostgreSQL also when
  they hold capitals, whose case it would otherwise lose. In strings, `'` is doubled.
- Within a `CREATE TABLE`, names and types line up as in resin. Statements end with `;`. The first
  line is a comment naming the dialect. The output is deterministic.

### 12.2 Services

- **Without `service`**, the whole document is written for one database in which each service is
  a schema: `CREATE SCHEMA` and tables named `service.table`, so foreign keys between services can
  be created. This is how §8 reads a document back. Oracle's schemas are users, so `CREATE SCHEMA`
  is left out and noted. SQLite has no schemas: names are not qualified, and two tables of the same
  name are noted.
- **With `service`**, only that service's tables, its audit tables and, when one of them is
  audited, `revinfo`, with names not qualified: the DDL of the service's own database. A foreign key
  into another service cannot exist there; it is written as a comment and noted. Tables outside
  every service are not written.

### 12.3 Notes

Everything written in an unexpected way, and everything left out, is listed in the notes, one line
each: made-up index names, enum types, foreign keys into other services, unqualified names on
SQLite, schemas on Oracle.

### 12.4 What SQL cannot hold

- Logical references (`~>`) and `enc` have nothing to stand for them in SQL: they are written as an
  SQL comment after the column (`-- ~> users.id`, `-- encrypted`), which importing does not read.
  Importing with `inferReferences` finds most logical references again.
- On SQLite, descriptions are SQL comments, which importing does not read.
- An index whose name was made up comes back with that name.
- An external table that only logical references point at has no foreign key to bring it back.
- From SQLite, services do not come back: it has no schemas to keep them in.
- A document with a single service and tables outside it comes back without the service, since
  one schema is not read as a service.
