# Flowcharts

resin also draws flowcharts. A flowchart is a document of its own, in a file that ends in `.flow`: name each shape by what it means, write which shape leads to which, and resin checks the flow and draws it.

```flow example file=checkout.flow "A choice with two answers, one of which leads back"
start   cart      "Cart is ready"
step    charge    "Charge the card"
choice  accepted  "Payment accepted?"
end     thanks    "Show the receipt"

cart     -> charge
charge   -> accepted
accepted -> thanks  "yes"
accepted -> charge  "no"
```

A document has no colors, sizes or line styles. It says what is true about the flow, so the flow can be checked as well as drawn. Draw it on the [command line](cli.md#flowcharts), with the [library](library.md#flowcharts), or in the [playground](playground.md#flowcharts), where you can also draw by hand and let resin write the text.

The npm package reads flowcharts from version 1.1.0 on.

## Shapes

A shape is its kind, its name and, in double quotes, what it says. Without a string it says its name.

| Kind | Means | Drawn as |
|---|---|---|
| `start` | Where the flow begins | A filled pill |
| `step` | Something that is done | A card |
| `choice` | A question. The flow leaves by one of its answers | A diamond |
| `store` | Data that is kept: a table, a queue, a cache | A cylinder |
| `end` | Where the flow stops | A pill with a heavy edge |

```flow example file=signup.flow direction=down "One shape of every kind"
start   visit    "Sign-up form sent"
choice  known    "Is the email known?"
step    create   "Create the account"
store   users
end     welcome  "Show the welcome page"
end     signin   "Ask to sign in"

visit  -> known
known  -> signin  "yes"
known  -> create  "no"
create -> users
create -> welcome
```

Names work as they do in a schema: letters, digits and underscores, or anything else in backticks, as in `` step `send-mail` ``. Each name is used once in a document. Words such as `step` and `end` are keywords only at the start of a shape's line, so a shape may be called `start`, and `start -> pay` is a connection.

`%%` starts a comment that runs to the end of the line.

## Connections

A connection is on a line of its own, below the shapes it joins or above them:

| You write | It means | Drawn |
|---|---|---|
| `a -> b` | `b` happens after `a` | Solid |
| `a ~> b` | `a` hands over to `b` and does not wait: a message, an event, a job | Dashed |

The string after it is what the arrow says: the answer that leads this way out of a `choice`, or what is passed on.

```flow example file=upload.flow direction=down "The page does not wait for the thumbnails"
start  upload  "Photo uploaded"
step   save    "Save the original"
end    done    "Show the photo"
step   resize  "Make thumbnails"
store  photos

upload -> save
save   -> done
save   ~> resize  "photo saved"
resize -> photos
```

A connection joins two shapes, so a chain is written one line per arrow. Two shapes may be connected more than once when the arrow or the string differs, and a shape may be connected to itself.

## Services

`service name "description" { ... }` holds the shapes one service runs, and is drawn as an area around them. The description may be left out.

```flow example file=orders.flow direction=down "Two services: the order service does not wait for the mail"
service orders "Order service" {
  start  placed   "Order placed"
  step   reserve  "Reserve the stock"
  end    ready    "Ready to ship"
}

service mail "Mail service" {
  step   write  "Write the mail"
  end    sent   "Mail sent"
}

placed  -> reserve
reserve -> ready
reserve ~> write  "order confirmed"
write   -> sent
```

Connections are written outside the services, because the ones that matter most cross from one service into another. Services do not nest, and a shape outside every service belongs to none.

## Direction

resin lays the shapes out for you, left to right. What leads to a shape comes before it, in whatever order you write them. The same document can also be read top to bottom, which suits a long flow or a narrow page. The direction is chosen when you draw and is not part of the document: `--down` on the command line, `direction: "down"` in the library, or the arrow button in the playground.

```flow example file=checkout.flow direction=down "The first example again, top to bottom"
start   cart      "Cart is ready"
step    charge    "Charge the card"
choice  accepted  "Payment accepted?"
end     thanks    "Show the receipt"

cart     -> charge
charge   -> accepted
accepted -> thanks  "yes"
accepted -> charge  "no"
```

```bash
npx resin checkout.flow > checkout.svg
npx resin checkout.flow --down > checkout.down.svg
```

## Layout

To put the shapes where you want them, add a `layout` block at the end of the document. Each line is a shape's name and where its middle is: x to the right, y down. The numbers may be negative.

```flow example file=review.flow "Every shape where the layout puts it"
start   draft   "Draft is ready"
step    review  "Review it"
choice  good    "Good to go?"
end     live    "Publish"

draft  -> review
review -> good
good   -> live   "yes"
good   -> draft  "no"

layout {
  draft   0,0
  review  240,0
  good    240,144
  live    0,144
}
```

You rarely write this block yourself: dragging a shape in the [playground](playground.md#flowcharts) writes it. It is the only part of a document that says how the flow looks, so moving a shape never changes a line that says what the flow does.

- A shape without a position goes next to the shape that leads to it, on free ground.
- Connectors find their way around the shapes, wherever those are.
- With a layout, the direction only decides on which side a shape without a position goes and which sides the connectors prefer.
- Remove the block and resin lays the shapes out for you again. Nothing else depends on it.

## Checks

Errors stop the drawing. They come with a line, a column and a hint, as for a schema:

```text
checkout.flow:7:13: error: no shape is called `acepted`
  |
7 | charge   -> acepted
  |             ^^^^^^^
  = hint: did you mean `accepted`?
```

| Error | What to do |
|---|---|
| ``no shape is called `x` `` in a connection | Correct the name, or add the shape |
| ``unknown kind of shape `x` `` | A shape is `start`, `step`, `choice`, `store` or `end` |
| ``duplicate shape `x` ``, ``duplicate service `x` `` | Give each shape, and each service, its own name |
| `a connection joins two shapes` | Write the next arrow on its own line |
| `connections are written outside services` | Move it below the service's closing `}` |
| `services cannot be nested` | Close the outer service before opening another |
| ``a document has one `layout` ``, ``duplicate position for `x` `` | Keep one block, with one line per shape |

Two warnings leave the drawing as it is: `the same connection is already there`, and ``no shape is called `x` `` for a line of the `layout`.

## Lint rules

Lint rules point at a flow that compiles but is likely unfinished. The command line checks them with `--lint`, the library with `lintFlow`, and the playground while you draw.

| Rule | Finds |
|---|---|
| `choice-exits` | A `choice` with fewer than two ways out |
| `choice-label` | A way out of a `choice` that does not say which answer it is |
| `no-way-in` | A shape nothing leads to, other than a `start` |
| `no-way-out` | A `step` or a `start` that leads nowhere: an `end` is missing, or a connection is |

```flow
start   cart      "Cart is ready"
step    charge    "Charge the card"
choice  accepted  "Payment accepted?"
step    receipt   "Show the receipt"

cart     -> charge
charge   -> accepted
accepted -> receipt  "yes"
accepted -> charge
```

```text
checkout.flow:4:9: warning: `receipt` leads nowhere [no-way-out]
  |
4 | step    receipt   "Show the receipt"
  |         ^^^^^^^
  = hint: connect it to the next shape, or make it an `end`

checkout.flow:9:1: warning: a way out of `accepted` does not say which answer it is [choice-label]
  |
9 | accepted -> charge
  | ^^^^^^^^^^^^^^^^^^
  = hint: add the answer: `accepted -> charge "no"`
```

## In the diagram

A flowchart has the looks of a schema: `graphite`, with no background, and the whiteboard, `light` or `dark`; see [SVG](svg.md#looks). A shape is as large as its text needs, and long text wraps.

Connectors run at right angles around the shapes and leave a shape in the middle of a side. What a connector says stands in a gap cut into its line, so the drawing reads on any background. The same rules draw a flow laid out for you and one laid out by hand. The same document always gives the same SVG.

## Grammar

```ebnf
document   = { NEWLINE | service | shape | connection | layout }
service    = "service" name [ STRING ] "{" { NEWLINE | shape } "}"
shape      = kind name [ STRING ]
kind       = "start" | "step" | "choice" | "store" | "end"
connection = name ( "->" | "~>" ) name [ STRING ]
layout     = "layout" "{" { NEWLINE | position } "}"
position   = name NUMBER "," NUMBER
```

Names, strings and comments are those of the [schema language](grammar.md). The [flowchart specification](https://github.com/JHZLO/resin/blob/main/docs/SPEC-FLOW.md) in the repository is the definition.
