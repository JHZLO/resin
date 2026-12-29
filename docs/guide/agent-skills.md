# Agent skills

Two skills teach a coding agent, such as Claude Code or Codex, to draw with resin. Ask for an ERD or a flowchart in your own words, and the agent answers with a [playground](playground.md) link that opens the finished diagram.

| Skill | Draws | From |
|---|---|---|
| `resin-erd` | Tables and how they relate, or what a schema change adds, removes and changes | SQL, migrations, entities in code, or a design you describe |
| `resin-flow` | Steps, conditions and their answers, or a flow as is and to be | Code, documents, or what you describe |

## Install

The [`skills`](https://github.com/vercel-labs/skills) command installs them for Claude Code, Codex, Cursor and many other agents. It asks which skills and which agents you want:

```bash
npx skills add JHZLO/resin
```

Add `-g` to have them in all your projects, or `--skill resin-flow` to install one of them.

**Claude Code** can also install both as a plugin:

```text
/plugin install resin --marketplace JHZLO/resin
```

**Codex** reads the same plugin:

```bash
codex plugin marketplace add JHZLO/resin
codex plugin add resin@resin
```

**By hand**, copy a folder from [`skills/`](https://github.com/JHZLO/resin/tree/main/skills) in the repository into the folder your agent reads skills from, such as `~/.claude/skills`. Each folder works on its own.

The skills need Node 22.18 or newer. They fetch resin from npm when they run, so a project does not have to install it. `resin-flow` checks a flowchart with version 1.2.0 or newer of the npm package. When npm cannot provide resin, the link is made without the check, and the agent tells you so.

## Ask for a diagram

The agent picks the skill from what you ask for. You do not have to name resin:

- Draw an ERD of the tables in `db/schema.sql`.
- What does this migration do to the schema?
- Draw a flowchart of when an order can be refunded. Read it from the code.
- We want to refund the card instead of making a transfer. Show the flow as is and to be.
- I moved a few shapes and pressed Share, here is the link. Add a step that emails the receipt.

For a change you get one diagram with both versions in it and what differs marked, not two diagrams to compare by eye: [`resin diff`](diff.md) for a schema, and [marks](flowcharts.md#as-is-and-to-be) for a flowchart.

Before it answers, the agent checks the document with resin. When resin finds an error, there is no link until it is fixed.

## In a chat without skills

An AI chat that cannot install skills can still write resin once it has read about it. Copy the prompt in `llms.txt` into the chat, say what to draw, and paste the answer into a new document in the [playground](https://jhzlo.github.io/resin/playground/), or on [the page for flowcharts](https://jhzlo.github.io/resin/playground/flow/):

```text file=llms.txt
https://jhzlo.github.io/resin/llms.txt
```

A chat that opens web pages needs only the address, <https://jhzlo.github.io/resin/llms.txt>. The chat does not check what it writes. The playground does, and shows any problem under the editor: paste the message back into the chat to have it fixed.

## What a link holds

A link holds the whole document, packed into the part of the address after the `#`. A browser does not send that part to the server, and the playground keeps documents in your browser only. Anyone you give the link to can read what is in it, though, so treat the link to an internal schema like the schema itself.

## Update

```bash
npx skills update
```

A plugin is updated by the agent it is installed in: `claude plugin update resin@resin`, or `codex plugin marketplace upgrade resin`.
