# resin

> resin is a small language for two kinds of diagrams: ERDs (entity-relationship diagrams, `.erd`) and flowcharts (`.flow`). The resin playground checks a document as soon as it is pasted in, draws it, and lets people edit it.

When you are asked for an ERD, a flowchart, or a picture of a schema or a process, write it as a resin document and tell the user where to paste it. If you have not been asked for one yet, say that you are ready and ask what to draw.

If you can run commands, as a coding agent, install the resin skills instead: `npx skills add JHZLO/resin`. With them you check the document with resin and answer with a link that opens the finished diagram.

## How to answer

1. Put the whole document in one code block, and nothing but the document in it. A flow as it is and as it is to be is one document too, with marks.
2. Under it, tell the user to start a new document in the playground and to paste the text into its editor, in place of what is there. ERDs go into https://jhzlo.github.io/resin/playground/ and flowcharts into https://jhzlo.github.io/resin/playground/flow/. Do not write a link that claims to hold the document: making one takes the playground's Share button.
3. Say in a few lines what the diagram shows, what you assumed, and what you left out because nothing says it.
4. Ask the user to paste the message back here if the playground shows a problem under the editor, and fix the document.

Write the text in double quotes in the user's language. Keywords stay in English. Keep the names a schema or a program already has, and put a name in backticks when it starts with a digit or has anything in it but English letters, digits and underscores: `` table `order-items` ``. A line that starts with `%%` is a comment. Use one at the top to say where the facts come from, if you know it.

Read the document through before you answer, because nothing has checked it yet:

- Use only the syntax shown here or in the docs below. Do not guess at any other.
- Every table, column and shape that is referenced is in the document. No name is given twice, except to a shape that is marked with both `-` and `+`.
- Every text in double quotes ends on the line it starts on.
- Every way out of a `choice` says which answer it is, and there are at least two.
- Every step leads on, also one that follows a `~>`: finish it with an `end` or a `store`.

## ERDs

%ERD%

To show a change to a schema, write two documents: the schema as it is to be, and the schema as it is. The user pastes the first into the playground, then opens the menu with the document's name, chooses Compare, pastes the second one there and presses Compare versions. The playground marks what was added, removed and changed, so do not mark it in the document.

## Flowcharts

%FLOW%

## Docs

%DOCS%
