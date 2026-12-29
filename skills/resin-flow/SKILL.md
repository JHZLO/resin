---
name: resin-flow
description: Draw a flowchart with resin and answer with a link that opens it in the resin playground, where the reader can look around and edit it. Use this whenever the user asks for a flowchart, a flow or process diagram, a decision tree, or wants to see conditions, branches, steps or a procedure as a picture, even if they do not name resin. Also use it to show how a flow works today and how it is going to work (as is and to be, before and after, what a change does to a process). For tables, columns and their relations use resin-erd.
license: MIT
compatibility: Needs Node.js 22.18 or newer. Checking and drawing a flowchart fetch the resin command from npm.
---

# Flowcharts with resin

Answer a request for a flowchart with a link to the resin playground, not with a drawing made by hand. The link holds the whole document, so it opens as a finished picture that the reader can edit.

A flowchart is a text file that ends in `.flow`. Write it in a temporary folder unless the user wants to keep it in the project.

## 1. Collect the facts

Read the code, the document or the conversation the flow comes from before drawing. Every question, answer and result on the chart must come from there. If something is not known, leave it out and say so.

- Draw one flow per document, and name its start, its questions and its ends the way the people who use it would.
- Write the texts in the language of the person who asks, and the names of the shapes in Latin letters, which need no backticks.
- Begin the file with a `%%` comment that says where the facts come from: the file, the commit or the date.
- Above about 25 shapes, split the flow at a natural border, such as one document per service, and give a link for each.

## 2. Choose one version or two

| The user wants to see | Write |
|---|---|
| How it works, or how a new flow should work | One version, without marks |
| As is and to be, before and after, a proposal, what a pull request changes | One document with `-` and `+` marks |
| Only one side of a change | The document with marks, opened with `--view as-is` or `--view to-be` |

Keep the two versions in one document, not in two files or two links. For how to show them, use `changes` when most of the flow stays, which is the default, and `both` when so much moves that the two are easier to read next to each other, or when the user asks to see them that way.

## 3. Write the document

```flow
%% Refunds, from src/refunds/service.ts at 3f2a91c
start   asked     "Refund asked for"
choice  recent    "Paid less than 30 days ago?"
end     refused   "Tell the customer no"

service payments "Payment service" {
  step   refund   "Refund the card"
  store  ledger
}

end     done      "Customer has the money"

asked   -> recent
recent  -> refund   "yes"
recent  -> refused  "no"
refund  -> ledger
refund  -> done
```

- **Shapes**: `start` where it begins, `step` something that is done, `choice` a question, `store` data that is kept, `end` where it stops. Each is `kind name "text"`. A name is letters, digits and underscores, or anything else in backticks. Long text wraps by itself. Where a line has to end, write `\n` in the text of a shape.
- **Connections**: `a -> b "text"` means `b` happens after `a`. `a ~> b` hands over without waiting: a message, an event, a job. One arrow per line.
- **Answers**: every way out of a `choice` says which answer it is. An arrow that says "yes" is drawn in green and one that says "no" in red, so ask the question in such a way that yes lets the flow go on: "Is everything there?", not "Is anything missing?". resin reads yes and no in English, in Korean (`예`, `아니오`) and in Japanese (`はい`, `いいえ`), also with more after a comma. For any other answer, write `pass` before the text when the flow goes on as it should and `fail` when something is missing, refused or broken. Either word wins over a yes or no in the text, for a question that has to keep its wording. An answer that is neither good nor bad, such as a detour, gets no such word and says something other than yes or no: "member" and "guest".
- **Services**: `service name "text" { ... }` holds the shapes one service, team or phase owns. Connections are written outside of it.
- **Colors**: a block `colors { ... }` after the connections, with a line `name color` for each shape that gets one, sets the color of its edge. Use it only for a difference that neither the kind of a shape nor its service shows, such as what a person does by hand, and say in your answer what the color stands for. Take one or two of `blue`, `purple`, `teal` and `pink`: green and red already mean a good and a bad answer. Do not add colors to a flow in two versions, where they mix with the marks of what changes.

For a flow in two versions, mark the lines that are only in one of them. `-` is only as is, `+` is only to be, and a line without a mark is in both:

```flow
  start  asked    "Refund asked for"
- step   approve  "Wait for the manager"
- step   pay      "Transfer it by hand"
+ step   pay      "Refund the card"
  end    done     "Customer has the money"

  asked   -> approve
  approve -> pay
+ asked   -> pay
- pay     -> done  "in 5 days"
+ pay     -> done  "the same day"
```

- A shape or a connection that changes is written twice under the same name, once with `-` and once with `+`.
- A shape that moves to another service is written in both blocks, with `-` in the one it leaves and `+` in the one it comes to. The drawing then names the move, as in "desk → team". The blocks themselves have no mark.
- A connection of a shape that is in one version only is in that version only, and needs no mark.
- Do not show a change with words such as "new" or "removed" in the text. The marks do that.

The rest of the language is in [Flowcharts](https://jhzlo.github.io/resin/docs/flowcharts/).

## 4. Check it and look at it

```bash
npx -y "@jhzlo/resin@^1.2.0" refund.flow --lint
npx -y -p "@jhzlo/resin@^1.2.0" -p elkjs resin refund.flow --down --look light > refund.svg
```

1. Fix every problem `--lint` prints. Beside errors it finds a `choice` with fewer than two ways out, a way out without its answer, a shape nothing leads to, and a step that leads nowhere. The last one goes for what follows a `~>` too: finish it with an `end` or a `store`.
2. For two versions, run `npx -y "@jhzlo/resin@^1.2.0" refund.flow --markdown`, which lists the changes. Compare the list with what you meant to change.
3. If you can look at images, look at the drawing, with the `--view` the link is going to have. Choose the direction that reads better: `--down` for a long flow, left to right for a short one.

If npx cannot fetch resin, check the document yourself for what `--lint` finds, make the link, and tell the user that resin has not checked it. The playground shows any problem under the editor.

When arrows cross or labels crowd each other in the drawing, place the shapes yourself with a `layout` block at the end of the document. Each line is the middle of a shape, x to the right and y down:

```flow
start   sent     "Form sent"
choice  fresh    "Is the email new?"
end     welcome  "Create the account"
end     signin   "Ask to sign in"

sent  -> fresh
fresh -> welcome  "yes"
fresh -> signin   "no"

layout {
  sent     0,0
  fresh    0,144
  welcome  0,312
  signin   -288,144
}
```

Put the way that works out in one straight column, and what ends early in a column next to it. Rows 144 to 168 apart and columns 264 to 312 apart leave room for the labels.

## 5. Make the link

`scripts/link.mjs` is in the same folder as this file. Run it where the document is:

```bash
node <folder of this skill>/scripts/link.mjs refund.flow --down --title "Refunds"
node <folder of this skill>/scripts/link.mjs refund.flow --view both --title "Refunds"
```

`--down` lays the flow out top to bottom, `--view` opens a flow in two versions as `changes`, `both`, `as-is` or `to-be`, and `--title` is the name it gets in the playground. When resin finds an error in the document, the script prints it and makes no link.

When the user changed the drawing by hand, their changes are only in the link that **Share** in the playground copies. Ask for it if you do not have it. Take the document out of that link, into a new file, and change only what they ask for:

```bash
node <folder of this skill>/scripts/link.mjs --read '<link>' shared.flow
```

After `#flow:` a link has only letters, digits, `-` and `_`, so copy no more than that. The script prints the options for the new link. When the document is still the one you made, the link is your own: ask the user to press Share and give you that one.

Keep the names, the `colors` and the places in the `layout`. If there is a `layout`, give a shape you add a place there too, and when it goes between others, move the ones after it along.

## 6. Answer

1. Start with the link, as a Markdown link with a short text. The address itself is long, so do not show it.
2. Say in a few lines what the flow shows and what you left out or could not confirm. For two versions, list what changes, and say that pressing N in the playground goes from one change to the next.
3. Give the path of the `.flow` file.

Everything in the document travels inside the link. Nothing is sent to a server, but anyone who gets the link can read it, so say that when the flow describes something internal.
