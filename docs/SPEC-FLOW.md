# resin flowchart language specification (v0.1)

A resin flowchart is a separate kind of document, kept in a `.flow` file. It shares the lexical rules,
the names, the comments and the diagnostics of the schema language ([SPEC.md](SPEC.md)), and has its
own statements: shapes, connections, services, colors and a layout.

The rule behind the language is the one behind resin: **state what is true, not how it looks**. A shape
is named by what it means (`choice`, not "diamond"), so a flow can be checked as well as drawn. What a
document says about looks is what a person chose by hand: the color of a shape and what that color
stands for, where it was put and how large an area was made. That is kept apart from the flow, in two
blocks at the end.

## 1. Goals

- A flow reads as a list of steps and a list of arrows. No styling, no ports, no coordinates needed.
- Everything a person can do on a canvas is a small, readable change to the text, and the other way
  around.
- Moving or coloring a shape never touches the lines that say what the flow does.
- A flow and what it is to become are one document: what differs is marked, and the rest is written once.

Not goals: free drawing, styling beyond the color of a shape, text boxes, images, sequence diagrams.

## 2. Lexical rules

As in SPEC.md §2: `%%` starts a comment, a name is `[A-Za-z_][A-Za-z0-9_]*` or anything in backticks,
a string is on one line with `\"` and `\\` as escapes, and a statement ends at the end of its line.
A flowchart has one more escape, `\n`, a line break. It starts a new line in what a shape says (§4.1);
anywhere else it reads as a space.

Numbers appear in `layout` only. There they may be negative: `-` directly followed by a digit.

Keywords are contextual: `service`, `colors`, `layout`, `start`, `step`, `choice`, `store`, `end`, after
the second shape of a connection `pass` and `fail`, and in `colors` the names of the colors, after a
name or in front of a string. A shape may be called `start` (`step start`), and `start -> pay` is a
connection.

## 3. Grammar

```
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

## 4. Meaning

### 4.1 Shapes

| Kind | Means | Outline |
| --- | --- | --- |
| `start` | where the flow begins | filled pill |
| `step` | something that is done | card |
| `choice` | a question; the flow leaves by one of its answers | diamond |
| `store` | data that is kept: a table, a queue, a cache | cylinder |
| `end` | where the flow stops | heavy pill |

The string is what the shape says. Without one it says its name. Long text wraps by itself, and `\n`
starts a new line where the writer wants one. Automatic wrapping breaks at spaces, or inside a
word that cannot fit on a line of its own. Only explicit line breaks are part of the string.

### 4.2 Connections

`a -> b` means **b happens after a**. `a ~> b` means **a hands over to b and does not wait**: a
message, an event, a job. It is drawn dashed.

The string is what the arrow says: the answer that leads this way out of a `choice`, or what is passed
on. Both ends must be shapes of the document. Two shapes may be connected more than once, as long as
the connections differ in arrow or string. A shape may be connected to itself.

`pass` and `fail` in front of the string say what the answer means for the flow: `pass`, it goes on as
it should; `fail`, it does not. Any connection may have one: a step can fail as well as an answer. An
outcome is not an answer, so it does not stand in for the string.

A plain yes or no needs neither: without one of the two words, yes is drawn as `pass` and no as `fail`.
These are the strings `yes`, `예`, `네` and `はい`, and `no`, `아니오`, `아니요` and `いいえ`, in either
case, alone or followed by `,` `.` `:` `;` or `(`, also in their full-width forms `，` `、` `．` `。` `：`
`；` and `（`. A word that is written wins, because `yes` is good news after "Payment accepted?" and bad
news after "Anything missing?". The model keeps what is written.

On the board, the first arrow from a choice starts with a yes. After a plain yes or no the second arrow
starts with the opposite in the same language. For the first one, the text of the shapes and arrows
decides: it is Korean when some of it is in Hangul, Japanese when some is in kana, and English when all
its letters are Latin. Text with Chinese characters only, or no text yet, does not say: then it is the
language that is set (`setLanguage`). The names the board gives to new shapes, such as `step1`, do not
count. The suggestions are editable labels, and the hint of `choice-label` suggests the same ones.

Connections are written outside services, because most of what matters in them crosses a border.

### 4.3 Services

`service payments "Charges cards" { ... }` holds the shapes one service runs, and is drawn as an area
around them. Services do not nest.

The automatic layout reserves up to 360 units of width for the name and description. The heading
uses the clear part of the top of the area. If the text is too long, the drawing shortens it with
an ellipsis and keeps the full text in an SVG `title`. If there is no room even for an ellipsis,
only the `title` remains. This also applies to areas placed by hand.

### 4.4 Layout

Without a `layout` block the shapes are laid out for you, along the direction the drawing is asked for.
What leads comes before what it leads to, in whatever order they are written; a connection that closes
a loop leads back.

The drawing can be asked for in lanes: one area for each service that has shapes, side by side in the
order the services are written, all equally long, with the flow running through them. A shape stands
farther along than what leads to it, whatever lane that is in, unless the connection closes a loop.
Shapes outside every service stand before the first lane or after the last one, where the flow meets
them, without an area, and the card of a folded service (§7) stands where its lane would be. Like the
direction, lanes are not part of the document, and a `layout` block keeps its places with them and
without them. A flow without services, or with every one folded, is laid out as usual.

With a `layout` block, each entry is where the **middle** of a shape is, in drawing units, x to the
right and y down. A shape without an entry is put next to the shape that leads to it, on free ground.
There is at most one block, by convention at the end of the document.

The area of a service is close around its shapes. `service payments -60,-90 360,240` gives it a size of
its own: where its top left corner is, then its width and its height. The area still holds all of its
shapes: where one reaches past that rectangle, it is drawn larger. A service without shapes is drawn
only when its area has a size, and its first shape without an entry goes into that area. Of two areas
that lie on each other, the smaller one is on top.

Removing the block gives the flow back to the automatic layout. What the flow says stays the same.

### 4.5 Colors

Each entry of a `colors` block gives a shape the color its edge is drawn in: `colors { pay blue }`. The
color is one of eight names, and each look has its own tone for it, so it can be told from the
background in every one of them. A shape without an entry looks like every other of its kind. There is
at most one block, by convention after the connections and before the `layout`.

What a color is for is up to the writer, and a color in front of a string says it:

```
colors {
  blue   "A person does this"
  close  blue
  adjust blue
}
```

What follows decides: `blue "..."` is the meaning of blue, and `blue red` colors a shape called `blue`. A
name in backticks is always a shape. Each color has at most one meaning, and an empty string is none. The
drawing lists the meanings under the flowchart, in the order they are written (§7).

A color and its meaning say nothing about the flow. The rules for a flow do not look at them, a
comparison does not report them, and the automatic layout is the same with them and without them.

### 4.6 As is and to be

A document can hold two versions of a flow: the way it works today, **as is**, and the way it is going
to work, **to be**. A mark in front of a shape or a connection says which one it is in:

| Mark | As is | To be |
| --- | --- | --- |
| none | yes | yes |
| `-` | yes | no |
| `+` | no | yes |

A name stands for one shape in each version. A shape that changes is written twice, once with `-` as
it is and once with `+` as it is to be; the two may differ in kind, in what they say and in service.

A connection is in a version when its mark allows it and both of its shapes are in that version, so
what leads to a removed shape is gone with it, marked or not. Between the same two shapes, a `-`
connection and a `+` connection are one connection that changes. If the two say the same thing,
there is no change to report. Each marked line still belongs to its own version.

Services, the `colors` and the `layout` have no mark. A color means the same in both versions. A
service is drawn in the versions that have a shape in it, and in both when it has no shape at all. A
shape has one color and one position and an area one size, so what stays looks the same and does not
move from one version to the other. A position chosen by the layout leaves room for the widest and
tallest drawing of that shape across all views. Positions set by hand stay as written.

A document can be drawn in four ways: `as-is` and `to-be` show one version as a flow of its own,
`both` shows them next to each other, and `changes`, the default, draws them over each other with what
differs marked. Without a mark in the document all but `both` are the same drawing.

Two documents compare by what each is to be: the older one is then as is, the newer one to be. A color
means what the newer one says it does, and where that says nothing, what the older one says.

## 5. Diagnostics

Errors stop the drawing. The parser reports independent syntax errors together. When there is a syntax
error, checks on the meaning of the document do not run.

If a block has no closing `}`, the parser resumes at the first statement that belongs outside it.
The error points there, or to the block header if the file ends first. A connection in a closed
service still has its own error.

- a missing or extra brace, with a hint on where to add or remove it
- a line that is not a statement, with a hint for the statements it looks like
- two shapes, or two services, with one name; two shapes only when they share a version
- a connection to a name that is not a shape
- a connection written inside a service, a service inside a service
- a second `colors` or `layout` block, a second color or position for one shape, a second meaning for one
  color, or a second size for one area
- a color that is not one of the eight
- an area without a width or a height
- a mark on anything but a shape or a connection
- a connection that is in neither version: its shapes never meet, or its mark rules out the one where
  they do

Warnings do not.

- the same connection twice
- a color or a position for a name that is not a shape, a size for one that is not a service

## 6. Lint rules

Checked on request, on a document without errors, like the rules of SPEC.md §9.

| Rule | Finds |
| --- | --- |
| `choice-exits` | a `choice` with fewer than two ways out |
| `choice-label` | a way out of a `choice` that does not say which answer it is |
| `no-way-in` | a shape nothing leads to, other than a `start` |
| `no-way-out` | a `step` or a `start` that leads nowhere: an `end` is missing, or a connection is |
| `unused-color` | a meaning for a color that no shape of the document has |

In a document with marks the rules look at each version as a flow of its own. What they find in only
one of them says which: `to be, nothing leads to ...`.

## 7. Drawing

The middles of shapes laid out for you stand on a 12 unit grid. A shape's size follows from what it
says. Shapes whose middles line up are joined by a straight line when there is room for the arrowhead.

Connectors run at right angles around the shapes. They meet the middle of a side and prefer separate
sides for different colors, changes or dash patterns. When all four sides of a shape are taken, two
arrows can meet a side just apart. Moving a shape changes the connectors at that shape and those
that have to make way for it.

What a connector says stands in its line or beside it when the line is too short. Long text can wrap
in the drawing and stays on one line in the model. Every line that passes under the words is cut for
them. In a plain SVG file the background is transparent and the ink follows the reader's
`prefers-color-scheme` setting.

A `pass` connector is green, a `fail` one red, and so is what they say. How two versions differ never
has these colors, so a connector keeps its own in every view, and loses it only in `changes` when it is
removed. When the outcome reverses and the words alone do not show it, `both` spells out each outcome
and `changes` strikes through the old one before the new one.

In `changes` what is added has a blue band behind it and what changes an amber one, both shapes and
connectors. An added shape also has a blue edge and a `+` badge, a changed one an amber edge and a `~`
badge, with what it said struck through above what it says. What is removed steps back: it is gray and
faded, and struck through. A removed shape has a `-` badge, and so has a removed connector that says
nothing. In `both` the version on the left, or above, is the one as is. What is removed has a gray band
there and is not faded or struck through, because each version is drawn as it is.

A shape that moves between services names its service in each half of `both`. In `changes` it shows
the old and new services with an arrow between them. A move into or out of a service uses
"No service" for the other side. In lanes it stands in its new lane in every view, and names its
service in `as-is` too.

A **folded service** (`fold: [names]`, `--services` for every service) is one card in the place of its
shapes: the name and the description of the service as a heading, and below it how many shapes it has.
Connections inside it are not drawn, and those that cross its border end at the card. Connections with
the same two ends, the same arrow and the same meaning are one there, which says each text once, or the
first ones and how many more there are when that is too long for a line. A flow with a folded service is
laid out anew, whatever its `layout` says. In `changes` a card has the mark of a shape: `+` or `-` when
all its shapes are in one version only, `~` when anything else in it differs. It counts the shapes of
the version it shows, and `changes` shows both numbers when they are not the same.

A shape with a color of its own has it on its edge, a `store` also on its lid. It keeps that color where
it differs between two versions, faded where it is removed: its badge says how it differs.

What the colors mean stands under the flowchart, from its left edge: for each meaning a small swatch with
an edge in that color, and the words. The row wraps where the drawing ends, and so does a long meaning.
Only the colors of shapes in the drawing are listed, so a version leaves out a color that only the other
one has, and `both` has one list for its two halves. The list is part of the drawing and of its size, but
it is not a shape: no connector goes around it and nothing makes room for it.

What resin itself says in a drawing, such as "As is" or "No service", is in the language that is set
([SPEC.md §5](SPEC.md#5-svg-rendering)).
