---
name: resin-erd
description: Draw an ERD (entity-relationship diagram) with resin and answer with a link that opens it in the resin playground, where the reader can look around, search and edit it. Use this whenever the user asks for an ERD, a schema or table diagram, or how tables relate, from SQL DDL, migrations, ORM entities or a design that does not exist yet, even if they do not name resin. Also use it to show what a schema change does (as is and to be, before and after, adding a column or a table, reviewing a migration). For steps, conditions and processes use resin-flow.
license: MIT
compatibility: Needs Node.js 22.18 or newer. Checking, importing SQL and drawing fetch the resin command from npm.
---

# ERDs with resin

Answer a request for an ERD with a link to the resin playground, not with a drawing made by hand. The link holds the whole document, so it opens as a finished diagram that the reader can explore and edit.

An ERD is a text file that ends in `.erd`. Write it in a temporary folder unless the user wants to keep it in the project.

## 1. Choose the tables

Take the tables the conversation is about, and the tables they reference or are referenced by. Ask only when nothing says which schema is meant. A diagram of more than about 40 tables is hard to read: split it by service or by subject, and give a link for each.

## 2. Write the document

| The schema is in | Do |
|---|---|
| SQL: DDL, a dump, migrations that create tables | Import it: `--from-sql` |
| Entities in code, or a design that does not exist yet | Write the `.erd` yourself |
| A running database | Ask for a dump of its structure, or make one if you were given access: `mysqldump --no-data`, `pg_dump --schema-only`, `sqlite3 app.db .schema`. Then import it |

```bash
npx -y "@jhzlo/resin@^1.0.0" schema.sql --from-sql --infer-refs > schema.erd
```

The import reads MySQL, PostgreSQL, SQLite, SQL Server and Oracle. It takes one file, so join several migrations into one, oldest first. Go over the result once:

- `--infer-refs` reads `<table>_id` columns as references that only the application keeps, by their name alone. Remove the ones that are wrong, and say in the answer which references are inferred.
- Values listed in a comment, such as `PENDING, PAID`, belong in `enum(...)`.
- A `%% Not converted` comment names something the diagram cannot show; leave it. Default values, `ON DELETE` and auto increment are left out without a comment.
- Of an `ALTER TABLE` it applies `ADD`, `MODIFY` and `SET` or `DROP NOT NULL`. It skips the rest without a message, such as a column or a key that is dropped, renamed or given another type, and `DROP INDEX` as well. Look for those in the SQL and edit the document by hand.

### The language

It reads like DDL:

```erd
service accounts "Accounts service" {
  external table users "People who sign in" {
    id  bigint  pk
  }
}

table orders "Customer orders" {
  id          bigint       pk
  user_id     bigint       ~> users  "Customer"  index as idx_user_id
  order_no    varchar(32)  uk
  buyer_name  varchar?     enc
  status      varchar      enum(PENDING, PAID, CANCELED)
}

table order_items {
  id          bigint  pk
  order_id    bigint  -> orders
  product_id  bigint
  unique(order_id, product_id) as uk_order_product
}
```

- A column is `name type`, then what is true about it. `?` after the type is nullable, and without it the column is NOT NULL.
- A type is one word, with its size if it has one: `bigint unsigned` becomes `bigint`, and `timestamp with time zone` becomes `timestamptz`. Default values have no place in the document.
- `->` is a foreign key the database has. It points at the primary key; for another column, name it: `-> users.email`. `~>` is a reference only the application keeps: write it where the name, the code or a comment shows it.
- `external table` is a table owned elsewhere: list its key and the columns that matter here. Put the tables of another service in `service name { ... }` and reference them with `~>`.
- A key or an index on one column belongs to that column: `uk as uk_email`, `index as idx_status`. What spans several columns goes on a line of its own: `unique(a, b) as name`, `index(a, b) as name`, `foreign(a, b) -> other(x, y)`. For a composite primary key, write `pk` on each of its columns.
- Facts are syntax, not text: use `index`, `uk`, `enum(...)` and `enc`, and keep the strings for what people should read, in the language of the person who asks.

The rest of the language is in the [docs](https://jhzlo.github.io/resin/docs/) and on one page in [Grammar](https://jhzlo.github.io/resin/docs/grammar/).

## 3. Check it

```bash
npx -y "@jhzlo/resin@^1.0.0" schema.erd --lint
```

Fix every error. A lint finding, for which the command also exits with 1, may be true of the schema: then keep the document as it is and mention the finding if it matters. MySQL indexes its foreign keys by itself, so there `ref-index` on a `->` column is no problem.

If you can look at images, look at the drawing as well:

```bash
npx -y -p "@jhzlo/resin@^1.0.0" -p elkjs resin schema.erd --look light > schema.svg
```

If npx cannot fetch resin, read the document through once more yourself, make the link, and tell the user that resin has not checked it. The playground shows any problem under the editor.

## 4. Show a change

For as is and to be, before and after, a proposed change or a migration, make one link that compares two versions. Do not make two links, and do not mark the change with words or comments in the document.

1. Write the schema as it is to `before.erd`, and finish it: whatever you tidy up later in only one of the two files shows as a change.
2. Copy that file to `after.erd` and edit only what changes. For a migration, import the tables it creates and paste them in, and apply its `ALTER TABLE` statements by hand.
3. Compare the list of changes with what you meant to change:

```bash
npx -y "@jhzlo/resin@^1.0.0" diff before.erd after.erd --markdown
```

The diagram is then the new schema with what was added, removed and changed marked on it. resin compares by name, so a renamed table or column shows as one removed and one added: say so in the answer.

If the tables stay the same and only the steps around them change, that is a flow: use resin-flow.

## 5. Make the link

`scripts/link.mjs` is in the same folder as this file. Run it where the document is:

```bash
node <folder of this skill>/scripts/link.mjs schema.erd
node <folder of this skill>/scripts/link.mjs after.erd --base before.erd
```

When resin finds an error in the document, the script prints it and makes no link.

When the user changed the document in the playground, the link you made does not have their changes. Ask for the one that **Share** copies, if you do not have it. Take the document out of that link, into a new file, and go on from there:

```bash
node <folder of this skill>/scripts/link.mjs --read '<link>' shared.erd
```

After `#erd:` a link has only letters, digits, `-` and `_`, so copy no more than that. For a link that compares two versions, add `--base shared-before.erd` to get the older one too.

## 6. Answer

1. Start with the link, as a Markdown link with a short text. The address itself is long, so do not show it.
2. Say in a few lines which tables it shows, where the schema comes from, and which references you added or left out. For a change, list what changes, with what the diagram cannot show, such as a default value or data that is deleted.
3. Give the path of the `.erd` file.

Everything in the document travels inside the link. Nothing is sent to a server, but anyone who gets the link can read it, so say that when the schema is internal.
