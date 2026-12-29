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

A document says what is true about the flow, not how to draw it, so the flow can be checked as well as drawn. What you choose by hand, the [color](#colors) of a shape and [where it stands](#layout), is kept in blocks of its own at the end. Draw it on the [command line](cli.md#flowcharts), with the [library](library.md#flowcharts), or in the [playground](playground.md#flowcharts), where you can also draw by hand and let resin write the text.

The npm package reads flowcharts from version 1.1.0 on, `\n` in their text and `colors` from 1.2.0 on, and what a color means from 1.3.0 on. Lanes and folded services are drawn from 1.3.0 on too.

## Shapes

A shape is its kind, its name and, in double quotes, what it says. Without a string it says its name. Long text wraps by itself; `\n` starts a new line where you want one, as in `end done "Call them back\nand close the case"`. What an arrow or a service says stays on one line in the document.

| Kind | Means | Drawn as |
|---|---|---|
| `start` | Where the flow begins | A filled pill |
| `step` | Something that is done | A card |
| `choice` | A question. The flow leaves by one of its answers | A diamond |
| `store` | Data that is kept: a table, a queue, a cache | A cylinder |
| `end` | Where the flow stops | A pill with a heavy edge |

```flow example file=signup.flow direction=down "One shape of every kind"
start   visit    "Sign-up form sent"
choice  fresh    "Is the email new?"
step    create   "Create the account"
store   users
end     welcome  "Show the welcome page"
end     signin   "Ask to sign in"

visit  -> fresh
fresh  -> create  "yes"
fresh  -> signin  "no"
create -> users
create -> welcome
```

Names work as they do in a schema: letters, digits and underscores, or anything else in backticks, as in `` step `send-mail` ``. Each name is used once in a document. Words such as `step` and `end` are keywords only at the start of a shape's line, so a shape may be called `start`, and `start -> pay` is a connection. In the same way `a -> pass` leads to a shape called `pass`.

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

## Good and bad answers

An arrow that says yes is drawn in green and one that says no in red, together with what they say, so the way that works out can be followed at a glance. For any other answer, write `pass` or `fail` in front of the string to say what it means for the flow.

| You write | It means | Drawn |
|---|---|---|
| `a -> b "yes"`, `a -> b pass "in stock"` | The flow goes on as it should | Green |
| `a -> b "no"`, `a -> b fail "sold out"` | It does not: something is missing, refused or broken | Red |
| `a -> b "by card"` | Neither, or it does not matter. Say it in other words than yes and no | Gray |

```flow example file=parcel.flow direction=down "Here yes is the bad answer"
start   packed   "Parcel is packed"
choice  missing  "Is anything missing?"
choice  address  "Is the address complete?"
end     sent     "Hand it to the courier"
end     hold     "Put it on hold"

packed  -> missing
missing -> address  pass "no"
missing -> hold     fail "yes"
address -> sent     "yes"
address -> hold     "no"
```

Whether yes is good news depends on the question: after "Is anything missing?" it is not. A `pass` or `fail` in front of the string wins over a yes or no in it. Or turn the question around, "Is everything there?", and leave the words out.

resin reads yes and no in English, in Korean (`예`, `네`, `아니오`, `아니요`) and in Japanese (`はい`, `いいえ`), also when more follows, as in `"no, too late"`. `pass` and `fail` work with every language. Any arrow may have one of them, not only those out of a `choice`. Color alone does not say which answer an arrow is, so keep the string next to it.

## Services

`service name "description" { ... }` holds the shapes one service runs, and is drawn as an area around them. The description may be left out.

The automatic layout makes room for the heading. If areas overlap, the heading moves to a clear part of the top edge. Long headings end in an ellipsis. Point at the area on the board to read the full name and description.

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

### Folded services

To see a long flow by its services, fold them: `resin --services` draws each service as one card with its name, its description and the number of shapes in it. In the [playground](playground.md#folded-services) a button does the same, and you open one service at a time. The document does not change.

A connection inside a folded service is not drawn, and one that crosses its border ends at the card. Several between the same two ends are one arrow when they are drawn alike, solid or dashed, and give the same kind of answer. It says what each of them says, as in `paid / sent`. When that is too long for one line it ends in how many more there are, as in `paid and 3 more`. Shapes outside every service stay as they are.

A folded flow is always laid out for you, because a [`layout` block](#layout) is for the whole flow.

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

## Lanes

In a flow through several services the order in time matters as much as who does what. With lanes every service is one lane beside the others, and the flow runs through them in order. Read to the right, a lane is a row; read top to bottom, it is a column.

```flow example file=repair.flow direction=down lanes=on "Who does what, and when"
service counter "Where bikes come in" {
  start  brought  "Bike is brought in"
  end    call     "Owner gets a call"
  end    ready    "Bike is picked up"
}

service workshop {
  step   look     "Look it over"
  choice worth    "Worth repairing?"
  step   repair   "Repair it"
}

service stock {
  step   parts    "Put the parts aside"
  store  shelf    "parts"
}

brought -> look
look    -> worth
worth   -> parts   "yes"
worth   -> call    "no"
parts   -> shelf
parts   -> repair
repair  -> ready
```

Lanes are chosen when you draw, like the direction, and are not part of the document: `--lanes` on the command line, `lanes: true` in the library, or the button next to the arrow in the playground.

```bash
npx resin repair.flow --down --lanes > repair.svg
```

- The lanes stand in the order you write the services, and are all equally long.
- An arrow leads forward unless it closes a loop.
- A shape outside every service stands beside the lanes, on the side where the flow meets it.
- The card of a [folded service](#folded-services) stands where its lane would be. With every service folded there are no lanes.
- In a flow [as is and to be](#as-is-and-to-be) a shape that moves between services stands in its new lane, also as it is today. There it says which service it is in.
- With a [layout](#layout) the shapes and the services stay where that puts them.

## Colors

To make some shapes stand out, add a `colors` block after the connections. Each line is a shape's name and the color of its edge: `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple` or `pink`. A color with a string after it says what the color means, and the drawing lists that under the flowchart.

```flow example file=claim.flow direction=down "The steps a person does by hand are blue"
start   claim   "Claim comes in"
step    check   "Check the policy"
choice  large   "Above the limit?"
step    visit   "Visit the customer"
step    decide  "Decide on the claim"
end     paid    "Pay it out"

claim  -> check
check  -> large
large  -> visit   "yes, look at the damage"
large  -> paid    "no"
visit  -> decide
decide -> paid

colors {
  blue    "A person does this"
  visit   blue
  decide  blue
}
```

You rarely write this block yourself: in the [playground](playground.md#flowcharts) you pick the color in the bar over a shape, and write what it means under the colors.

- Every look has its own tone of each color, one that can be told from its background.
- What a color means is up to you. resin does not read it: the checks of the flow and the automatic layout are the same without it. Not everyone can tell the colors apart, so what a shape says should do without its color.
- A color has one meaning, and the drawing lists the meanings in the order of their lines. It leaves out a color that no shape in it has.
- What follows the name decides. `blue "By hand"` is what blue means, and `blue red` colors a shape called `blue`. A name in backticks is always a shape.
- Only shapes have a color of their own. Connectors have theirs from [what an answer means](#good-and-bad-answers).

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

You rarely write this block yourself either: dragging a shape in the [playground](playground.md#flowcharts) writes it. It stands apart from the flow, so moving a shape never changes a line that says what the flow does.

- A shape without a position goes next to the shape that leads to it, on free ground. The first shape of a service whose area has a size goes into that area.
- Connectors find their way around the shapes, wherever those are.
- With a layout, the direction only decides on which side a shape without a position goes and which sides the connectors prefer. Lanes only decide by which sides the answers of a choice leave.
- Remove the block and resin lays the shapes out for you again. What the flow says stays the same.

### The size of a service

The area of a service is close around its shapes and follows them. To make it larger, give it a size: `service`, its name, where its top left corner is, then its width and its height.

```flow example file=desk.flow "An area with room for what is still to come"
service desk "Help desk" {
  start  call   "Call comes in"
  step   note   "Write it down"
}
end      done   "Call them back"

call -> note
note -> done

layout {
  service desk  -78,-66 432,204
  call   0,0
  note   204,0
  done   456,0
}
```

The area never cuts a shape off: where one of its shapes reaches past that size, it is drawn larger. With a size, a service is drawn even when it has no shape yet. In the playground you [drag its edges](playground.md#services-on-the-board) instead.

## As is and to be

A flow that is going to change can hold both of its versions: the way it works today, **as is**, and the way it is going to work, **to be**. Put a mark in front of a line that is in one of them only. Everything else is in both, and is written once.

| Mark | As is | To be |
|---|---|---|
| none | Yes | Yes |
| `-` | Yes | No |
| `+` | No | Yes |

```flow example file=refund.flow direction=down "What changes, marked on the flow"
  start  asked    "Refund asked for"
- step   approve  "Wait for the manager"
- step   pay      "Transfer it by hand"
+ step   pay      "Refund the card"
+ store  refunds
  end    done     "Customer has the money"

  asked   -> approve
  approve -> pay
+ asked   -> pay
- pay     -> done     "in 5 days"
+ pay     -> done     "the same day"
+ pay     ~> refunds
```

- **A shape that changes** is written twice, once with `-` and once with `+`, under one name. The two may differ in what they say, in their kind and in their service. A connection that changes is written the same way.
- **What leads to a removed shape** is gone with it, so `asked -> approve` above needs no mark.
- **A service** has no mark. It is drawn in the versions that have a shape in it, and in both when it has no shape at all.
- **A color** and **a position** are for both versions, and so is the size of a service: what stays looks the same and does not move. A shape with a color keeps it where it changes, and its badge says how it does. What a color means is listed once, also under the two halves of `both`.

### Four ways to draw it

| View | Shows |
|---|---|
| `changes` | The two over each other, with what is added, removed or changed marked. The default |
| `both` | The two next to each other, each drawn as it is, with a band behind what differs |
| `as-is` | The flow as it is, on its own |
| `to-be` | The flow as it is to be, on its own |

All four views share one layout. It leaves room for the largest version of each shape and keeps any position you set by hand.

If a shape moves from `desk` to `team`, the two halves of `both` say "In desk" and "In team" on the shape. Select either shape on the board to see the move. The `changes` view shows "desk → team".

If an arrow changes from `pass` to `fail` without a label, `both` shows those words on the arrow. In `changes`, the old answer is struck through. When the labels already say yes and no, the labels are enough.

```flow example file=refund.flow direction=down view=both "The same document, the two versions next to each other"
  start  asked    "Refund asked for"
- step   approve  "Wait for the manager"
- step   pay      "Transfer it by hand"
+ step   pay      "Refund the card"
+ store  refunds
  end    done     "Customer has the money"

  asked   -> approve
  approve -> pay
+ asked   -> pay
- pay     -> done     "in 5 days"
+ pay     -> done     "the same day"
+ pay     ~> refunds
```

The view is chosen when you draw, like the direction: `--view both` on the command line, `view: "both"` in the library, or the buttons over the board in the playground.

```bash
npx resin refund.flow --view both > refund.svg
npx resin refund.flow --markdown
```

`--markdown` prints the changes as a list, for a pull request or a ticket:

```text
- \- step `approve` removed: Wait for the manager
- ~ step `pay` changed: text Transfer it by hand → Refund the card
- \+ store `refunds` added
- \- connection `asked -> approve` removed
- \- connection `approve -> pay` removed
- \+ connection `asked -> pay` added
- ~ connection `pay -> done` changed: label in 5 days → the same day
- \+ connection `pay ~> refunds` added
```

You do not have to write the marks yourself. In the [playground](playground.md#as-is-and-to-be) you edit the flow into what it is to be, and the page marks what you change.

Two files work too: [`resin diff`](diff.md#flowcharts) draws what changed from one `.flow` file to another in the same four views.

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
| ``duplicate shape `x` ``, ``duplicate service `x` `` | Give each shape, and each service, its own name. To replace a shape, mark the old line `-` and the new one `+` |
| `a connection joins two shapes` | Write the next arrow on its own line |
| ``service `s` is missing its closing `}` ``, `` `colors` is missing its closing `}` ``, `` `layout` is missing its closing `}` `` | Add `}` before the indicated line, or at the end of the block if the error points to its first line |
| ``unexpected `}` ``, ``unexpected `{` `` | Remove the extra brace or give the block a header |
| `connections are written outside services` | Move it below the service's closing `}` |
| `services cannot be nested` | Close the outer service before opening another |
| `` `a -> b` is in neither version `` | One of its shapes is only as is and the other only to be. Connect it to a shape of its own version |
| `a service has no mark`, `` `colors` has no mark ``, `` `layout` has no mark `` | Mark the shapes in it, or remove the mark |
| ``a document has one `colors` ``, ``a document has one `layout` `` | Put the lines of both blocks into one |
| ``duplicate color for `x` ``, ``duplicate position for `x` ``, ``duplicate size for `x` ``, ``duplicate meaning for `x` `` | Keep one line per shape, one per service, and one that says what a color means |
| ``unknown color `x` `` | A color is `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple` or `pink` |
| ``the area of `x` has no size`` | Give it a width and a height above 0, or remove the line |

Three warnings leave the drawing as it is: `the same connection is already there`, and, for a line of the `colors` or the `layout`, ``no shape is called `x` `` and ``no service is called `x` ``.

## Lint rules

Lint rules point at a flow that compiles but is likely unfinished. The command line checks them with `--lint`, the library with `lintFlow`, and the playground while you draw.

| Rule | Finds |
|---|---|
| `choice-exits` | A `choice` with fewer than two ways out |
| `choice-label` | A way out of a `choice` that does not say which answer it is |
| `no-way-in` | A shape nothing leads to, other than a `start` |
| `no-way-out` | A `step` or a `start` that leads nowhere: an `end` is missing, or a connection is |
| `unused-color` | A line that says what a color means, when no shape has that color |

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

In a document with [marks](#as-is-and-to-be) the rules look at each version as a flow of its own. What they find in one version only says which: ``to be, nothing leads to `refunds` ``.

## In the diagram

A flowchart has the looks of a schema: `graphite`, with no background, and the whiteboard, `light` or `dark`. [Plain SVG files](svg.md#looks) use the reader's light or dark setting for the ink. A shape is as large as its text needs, and long text wraps.

Connectors run at right angles around the shapes. Arrows of different colors or kinds try to use separate sides. They meet the middle of a side. On a busy shape they can stand just apart there.

What an arrow says stands in a gap in its line. On a short arrow the words can stand beside it. Long text wraps in the drawing and stays on one line in the document. Any line that passes under the words leaves a gap. The same rules draw a flow laid out for you and one laid out by hand. The same document always gives the same SVG.

What the [colors](#colors) mean stands under the flowchart, from its left edge: a small swatch for each, and the words next to it. The row wraps where the drawing ends. Nothing is there when no color has a meaning.

The `changes` view marks what differs:

| What differs | Looks like |
|---|---|
| Added | A blue band. A shape has a blue edge and a `+` badge |
| Changed | An amber band. A shape has an amber edge and a `~` badge, with what it said struck through above what it says |
| Removed | No band. Gray, faded and struck through. A shape has a `-` badge, and so has an arrow that says nothing |

Green and red are never about a change. An arrow has the color of [its answer](#good-and-bad-answers) in every view, also an added one. Only a removed one is gray here. A shape with a [color of its own](#colors) keeps that one on its edge. In the `both` view what is removed has a gray band under As is, and nothing is faded or struck through.

## Grammar

```ebnf
document   = { NEWLINE | service | shape | connection | colors | layout }
service    = "service" name [ STRING ] "{" { NEWLINE | shape } "}"
shape      = [ mark ] kind name [ STRING ]
kind       = "start" | "step" | "choice" | "store" | "end"
connection = [ mark ] name ( "->" | "~>" ) name [ outcome ] [ STRING ]
outcome    = "pass" | "fail"
mark       = "-" | "+"
colors     = "colors" "{" { NEWLINE | name color | color STRING } "}"
color      = "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "purple" | "pink"
layout     = "layout" "{" { NEWLINE | position | area } "}"
position   = name NUMBER "," NUMBER
area       = "service" name NUMBER "," NUMBER NUMBER "," NUMBER
```

Names, strings and comments are those of the [schema language](grammar.md), with one more escape in strings: `\n`, a line break. A backslash before an `n` is written `\\n`. The [flowchart specification](https://github.com/JHZLO/resin/blob/main/docs/SPEC-FLOW.md) in the repository is the definition.
