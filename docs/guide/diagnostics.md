# Diagnostics

Every error and warning has a line and a column, and most have a hint on how to fix it.

```text
schema.erd:8:27: error: referenced table `customer` is not in this document
  |
8 |   customer_id  bigint  -> customer
  |                           ^^^^^^^^
  = hint: declare it with `external table` if it lives outside this document
```

## How resin reports

- The parser skips the line an error is on and keeps reading, so one run reports several errors.
- When there are syntax errors, the semantic checks do not run: on a broken tree they would report errors that are not real.
- When there is any error, there is no model and no output. Warnings never stop the output.
- Messages are in English. The playground shows them in [the language of the page](playground.md#language).

## Errors

| Message | What to do |
|---|---|
| ``referenced table `x` is not in this document`` | Declare the table, or declare it with `external table` if it lives elsewhere |
| ``table `t` has no column `c` `` | Check the column name in the reference, constraint or audit list |
| ``cannot pick a target column: the primary key of `t` is not a single column`` | Name the target column, as in `-> t.column` |
| ``primary key `c` cannot be nullable`` | Remove the `?` after the type |
| `columns of an external table cannot hold references` | Declare it as `table` to draw this relation |
| ``table `t` is declared twice``, ``column `c` appears twice in table `t` `` | Rename or remove one of them |
| ``name `n` is used twice in table `t` `` | Index and unique names must differ within a table |
| ``column `c` has no type`` | A column is written `name type`, as in `id bigint pk` |
| `duplicate ...` | A modifier appears twice on one column |
| ``unknown modifier `x` `` | A column accepts `pk`, `uk`, `enc`, `enum`, `index`, `->`, `~>` and a description |
| `` `audit` cannot be used on an external table ``, `` `audit` needs a primary key `` | Audit only tables of your own that have a primary key |
| ``unknown audit method `x` `` | The only method is `envers` |
| `` `revinfo` clashes with a table that `audit` generates `` | Remove it and let `audit` generate it, or rename it |
| `services cannot be nested` | Close the outer service before opening another |
| ``expected `table` or `external table` in service `s`, found `x` `` | A service holds tables only |
| ``service `s` is missing its closing `}` ``, ``service `s` is declared twice`` | Close it; give each service its own name |
| `` `group` is now `service` `` | Write `service name { ... }`; see [Migrating](migrating.md) |
| `names with non-ASCII letters must be wrapped in backticks` | Write the name in backticks |
| `unterminated string`, `unterminated backtick name` | Close it on the same line |

## Warnings

| Message | What it means |
|---|---|
| ``type mismatch: `c` is int but `t.id` is bigint`` | A reference joins columns of different types. Lengths are not compared |
| `` `unique(...)` over a single column `` | Use the column modifier `uk`, or `index` for `index(...)` |
| ``primary key `id` is always part of the audit table`` | Drop it from the `audit envers(...)` list |
| ``service `s` has no tables`` | Put tables inside it, or remove it |
| ``foreign key `t.c` crosses from service `a` into `b` `` | A FOREIGN KEY ties two services' data together; write `~>` for a logical reference. See [Services](services.md) |

## Lint

[Lint rules](lint.md) report schema design that compiles but is likely a mistake, such as a reference column without an index. They are warnings too, with the rule's name after the message, as in `[ref-index]`. The playground runs them on every change; on the command line `--lint` does.

## Flowcharts

A flowchart is reported on in the same format. Its errors and warnings are listed with [its checks](flowcharts.md#checks). If a `service`, `colors` or `layout` block is missing its closing `}`, the parser reports it once and resumes at the first statement outside the block.

## Old syntax

The parser recognizes the syntax of v0.1 and says how to write it now, as in ``index names go after `as` since v0.2``. See [Migrating](migrating.md).

## Service names and composite references

An ambiguous short table name reports ``referenced table `users` is ambiguous`` at the target name. Use `service.table.column` to select its owner.

Composite constraints report errors for unequal source and target lengths, fewer than two columns, repeated columns, missing tables or columns, and a constraint declared on an external table. The list-size error is `foreign key lists must have the same number of columns` and points at `foreign`. Type differences and physical references crossing services remain warnings.
