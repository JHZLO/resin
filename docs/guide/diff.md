# Comparing versions

`resin diff` compares two versions of a schema and draws the newer one with what changed marked on it, so a change to a `.erd` file can be reviewed as a picture as well as a text diff.

## From the command line

```bash
npx resin diff old.erd new.erd > diff.svg
npx resin diff old.erd new.erd --markdown
```

With these two versions:

```erd
table users {
  id     bigint        pk
  email  varchar(255)
}

table orders {
  id       bigint   pk
  user_id  bigint   -> users  index
  status   varchar  enum(PENDING, PAID)
  memo     text?
}
```

```erd
table users {
  id     bigint        pk
  email  varchar(255)  uk
}

table orders {
  id       bigint   pk
  user_id  bigint   -> users  index
  status   varchar  enum(PENDING, PAID, REFUNDED)
}

table refunds {
  id        bigint  pk
  order_id  bigint  -> orders  index
}
```

`--markdown` prints:

```text
- ~ table `users` changed
  - ~ column `email` changed: now unique
- ~ table `orders` changed
  - ~ column `status` changed: values PENDING, PAID → PENDING, PAID, REFUNDED
  - \- column `memo` removed
- \+ table `refunds` added
```

Without it, the command prints the drawing. The drawing options of the command line apply (`--look`, `--keys`, `--names`, `--curved`, `--down`, `--hide`). An empty file is an empty schema, so comparing with one shows a file that a change adds. When either version has an error, the command prints it and exits with status 1.

## In the drawing

The drawing is the newer version with what is gone put back where it was.

| What | How it is marked |
|---|---|
| A new table | A green border and a `NEW` tag |
| A removed table | A red border and a `REMOVED` tag, drawn faded |
| A changed table | An amber border and a `CHANGED` tag |
| A new, removed or changed column | A bar at the left of its row in the same colors; a removed column is struck through. Its tooltip says what changed: `now NOT NULL`, `type int → bigint` |
| A new, removed or changed connector | Drawn in the same colors, a removed one faded |

In the playground the tags and tooltips are in [the language of the page](playground.md#language).

A column changes when its type, nullability, keys, encryption, enum values, index, reference or description changes. A table changes when one of its columns does, or its description, service, composite constraints or audit. Generated audit tables are not compared on their own.

## On pull requests

resin is also a GitHub Action. On a pull request that changes `.erd` files, it compares the common ancestor of the base and head commits with the head commit. Later changes on the base branch do not appear as removals in the pull request. It keeps one comment up to date: the list of changes, the drawing, and a link that opens both versions in the playground.

The action resolves the common ancestor through GitHub's Compare API, so a shallow checkout works. If it cannot resolve that commit, it fails instead of comparing against a different baseline. Offline runs with `RESIN_DRY_RUN` use `git merge-base` and need the local commit history.

```yaml
name: Schema diff
on:
  pull_request:
concurrency:
  group: resin-diff-${{ github.event.pull_request.number }}
  cancel-in-progress: true
permissions:
  contents: write        # to commit the drawings
  pull-requests: write   # to comment
jobs:
  diff:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: JHZLO/resin@main
```

A comment can only show a picture from an address, so the action commits the drawings to a branch of their own, `resin-diff`, under the pull request's number and full head commit. An identical rerun keeps the existing drawings. If another pull request pushes first, the action retries on the updated branch without replacing its drawings.

Run the workflow on every pull request update, including one that reverts all schema changes. The action then clears the old comparison in its existing comment; it does not create a comment for a pull request with no matching files. It searches every page of comments and only updates one written by the workflow bot or the authenticated personal access token's user. The concurrency group prevents an older run for the same pull request from posting after a newer one.

Files may be added, deleted or renamed. A rename compares the original path with its new path, so a name change alone does not report every table as new. Paths containing spaces, Unicode or punctuation are supported. A failed file read fails the action instead of being treated as an empty schema.

The comparison is also written to the workflow's job summary. If the token cannot write the drawings branch, the comment keeps the list and the playground links. If it cannot write the comment either, the action reports the missing permission and the job summary remains available. Fork pull requests commonly lack both write permissions; they do not receive a comment with the default read-only token.

| Input | What it does | Default |
|---|---|---|
| `files` | Git pathspecs separated by spaces, or one per line in a YAML block for paths containing spaces | `*.erd` |
| `look` | The look of the drawings | `graphite` |
| `branch` | The branch the drawings are committed to | `resin-diff` |
| `playground` | The playground the link opens | resin's own |
| `token` | A token that can write the branch and comment | the workflow's token |

## In the playground

The link in the comment opens the [playground](playground.md) comparing the two versions: the diagram is marked as above, a line under the editor's header counts the tables added, removed and changed, and the side panel says what happened to each column. The editor holds the newer version; edits are compared with the older one as you type. Stop comparing draws the document alone.

## Flowcharts

Two `.flow` files are compared the same way. The drawing puts the two versions over each other with what differs marked, and `--view both` puts them next to each other:

```bash
npx resin diff before.flow after.flow > diff.svg
npx resin diff before.flow after.flow --view both > both.svg
npx resin diff before.flow after.flow --markdown
```

A flowchart can also hold both versions in one file, with a mark on every line that differs. See [As is and to be](flowcharts.md#as-is-and-to-be). Compared with another file, such a flowchart counts as what it is to be. Under the drawing stands [what the colors mean](flowcharts.md#colors) in the newer file, and what only the older one says about a color. The GitHub Action compares schemas only.

## In code

`diff(before, after)` takes two models and returns `{ model, changes }`: the merged model, which `toSvg` draws with the marks, and the list of changes. `diffMarkdown(changes)` writes the list as above. See [Library](library.md).
