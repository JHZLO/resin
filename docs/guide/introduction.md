# Introduction

resin is a small language for entity-relationship diagrams. You describe a schema the way you would read its DDL, and resin checks what you wrote and draws it as an SVG where every reference runs from the column that holds it to the column it points at.

The [16-second demo](https://jhzlo.github.io/resin/#demo) shows the workflow from pasted DDL to an ERD. Its video follows the site's light or dark theme, including your system setting in Auto mode. Changing the theme keeps your playback position.

## A first diagram

```erd example file=first.erd "A foreign key from orders.user_id to users.id, and a nullable memo"
table users "Accounts" {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders "Customer orders" {
  id       bigint  pk
  user_id  bigint  -> users  "Who placed it"
  memo     text?
}
```

Each line inside a table is a column: its name, then its type, then what is true about it. `pk` and `uk` are keys. `->` is a foreign key; without a column after the table name it points at the primary key, `users.id`. `text?` makes `memo` nullable, and every column without `?` is NOT NULL.

## Facts, not comments

A schema diagram usually has no place for nullability, for the difference between a foreign key and a reference only the application keeps, or for indexes, so teams write them into notes that nobody checks.

In resin they are syntax. `varchar?` is nullable, `~>` is a logical reference, `index as idx_user_id` names an index. A reference to a table that does not exist is an error with a line, a column and a hint, not a typo that ships.

> [!NOTE]
> The grammar of schemas is stable since 1.0. Flowcharts are newer, and a minor version may still change theirs.

## Flowcharts

Beside its schemas, a service has flows: what happens between a full cart and a paid order. resin draws those too, from a file of their own, with the same looks and the same kind of checks.

```flow example file=checkout.flow "A question has an answer on every way out"
start   cart    "Cart is ready"
choice  paid    "Payment accepted?"
end     thanks  "Show the receipt"
end     retry   "Ask for another card"

cart -> paid
paid -> thanks  "yes"
paid -> retry   "no"
```

`->` means one thing happens after another, and `~>` hands over without waiting. [Flowcharts](flowcharts.md) has the rest.

## Next steps

- [Quick start](quick-start.md): install resin and draw a file from the command line.
- [Columns and types](columns.md): types, nullability and the modifiers a column can carry.
- [References](references.md): foreign keys, logical references, and how many rows sit on each side.
- The [playground](https://jhzlo.github.io/resin/playground/): try every example on this site in your browser.
