# Contributing to resin

Thanks for taking the time. Bug reports, grammar ideas and pull requests are all welcome.

## Setup

You need Node 22.18 or newer and [pnpm](https://pnpm.io). There is no build step while you work:
Node runs the TypeScript sources directly. `pnpm build` writes `dist/` for the npm package only.

```bash
pnpm install
pnpm check                      # typecheck and all tests; must pass before a commit
pnpm test                       # tests only
pnpm test -u                    # update golden files (examples/*.svg) after reviewing the diff
pnpm resin examples/order.erd   # SVG on stdout, diagnostics on stderr
pnpm build:site                 # build the landing page, the docs and the playground into site/
```

## How the code is laid out

```
source ──lex──> tokens ──parse──> syntax tree ──check──> diagnostics
                                        └──lower──> model ──> SVG
```

| File | Role |
|---|---|
| `docs/SPEC.md` | **The definition of the language**: lexical structure, grammar, semantics, SVG rules |
| `docs/SPEC-FLOW.md` | The definition of flowcharts |
| `src/lexer.ts` | Tokens. Keywords are plain idents; the parser decides from context |
| `src/parser.ts` | Hand-written recursive descent parser. Drops a broken line and keeps reading |
| `src/checker.ts` | Semantic checks: missing references, duplicates, nullable keys, audit rules |
| `src/model.ts` | Resolves references, cardinality and audit tables once, for every output |
| `src/sql-lexer.ts`, `src/sql-parser.ts`, `src/sql.ts` | SQL import: one tokenizer for every dialect, a lenient reader per statement, then resolution in two passes and resin output (SPEC §8) |
| `src/words.ts`, `src/language.ts` | What resin itself says in a drawing and of a change, in Korean and Japanese, and the language that is set |
| `src/svg.ts` | SVG output, laid out with ELK: `graphite`, or the whiteboard, `light` or `dark` |
| `src/index.ts` | The public API (`compile`, `toSvg`, ...), published as `@jhzlo/resin` |
| `src/cli.ts` | Command-line entry |
| `src/flow/` | Flowcharts, on the same lexer: their parser, checks, layout, connectors, SVG, and the edits the playground makes to the text, published as `@jhzlo/resin/flow` |
| `viewer/` | `@jhzlo/resin/viewer` and `viewer.css`: the canvas (`canvas.ts`, which paints the dot grid under the cards with CSS) and the table, service and column panels (`details.ts`). The playground is built on it |
| `playground/` | The web playground: the editor, the documents and the controls around the viewer |
| `playground/flow/` | Its flowchart page: the board (`canvas.ts`) and the text are one document, and either edits the other |
| `skills/` | The agent skills people install, one folder each that works on its own, so `scripts/link.mjs` is the same file in both. `.claude-plugin/marketplace.json` offers them as a plugin |
| `docs/guide/` | The docs, one Markdown page each, and under `ko/` and `ja/` the same pages in Korean and Japanese. `` ```erd example `` blocks are drawn by resin when the site is built |
| `website/` | The landing page's and the docs' style and script, the code highlighter, the logo (`brand/mark.svg`), the picture of a shared link (`brand/social.png`), the moving picture of the README (`media/`), and the prompt for AI chats (`llms.md`), which takes both languages from `skills/` |
| `scripts/build-site.mjs` | Builds `site/`: the landing page, the docs and the playground, for GitHub Pages |
| `examples/` | Example schemas and their golden output (the `.light.svg` and `.dark.svg` ones cover the whiteboard; the README shows `account` and `payment`). A new `.erd` file gets golden tests automatically |
| `examples/sql/` | SQL in each dialect and the resin it converts to. A new `.sql` file gets a golden test automatically |

## Changing the grammar

A grammar change goes **spec, then tests, then implementation**, in that order.

1. Update `docs/SPEC.md`: every section it touches (lexical structure, grammar, semantics,
   drawing, diagnostics).
2. Write tests for **valid and invalid input**. For invalid input, pin the message and the span.
3. Implement it: `lexer.ts` → `parser.ts` → `checker.ts` → `model.ts` → `svg.ts`,
   as far as the change reaches.
4. Use the new syntax in an example under `examples/`. Review the golden diff, then `pnpm test -u`.
5. Update the page under `docs/guide/` that covers the construct, with its [translations](#translations),
   and the skill under `skills/` if it teaches it.
6. Make sure `pnpm check` and `pnpm build:site` pass. The site build compiles every example in the
   docs and stops on any that does not compile cleanly.

If a change would break existing files, let the parser recognize the old form and answer it with a
hint (see SPEC §7).

## Translations

The playground, the viewer, the site and the docs are in English, Korean and Japanese. English is
written first, and its text is the key of its translations, so there is no English dictionary.

| Where | What |
|---|---|
| `src/words.ts` | Words resin adds to a drawing, and what changed between two versions |
| `viewer/words.ts` | The panels of the viewer |
| `playground/words/` | Both pages of the playground. `messages.ts` has the messages of the parser, the checks, the lint rules and the SQL import |
| `website/words.ts` | The landing page and the frame of the docs |
| `docs/guide/ko/`, `docs/guide/ja/` | The pages of the docs, one for each English one |
| `examples/ko/`, `examples/ja/` | The examples the playground opens. They have the names and the structure of the English ones |

- **A text on a page or in a drawing** goes through `t("{n} tables", { n })`, and a text without an
  entry does not compile. The texts in the HTML of the playground need no `t`: a test finds the ones
  without an entry. In `src/` and `viewer/` call `t` when something is said, never while a
  module loads: a page may set the language later.
- **A message in `src/`** stays in English, also in the model, on the command line and in tests. Add its
  translation to `playground/words/messages.ts`, with `{0}` for a part that stays as it is and
  `{what}` for a phrase that has an entry of its own. The test beside it reads the messages out of
  the source and prints the ones without an entry, so write a message out where it is reported.
- **A page of the docs** in another language has the headings, lists, tables, links and code of the
  English page, in the same order. After you change an English page, change the other two and run
  `node scripts/translations.ts ko/<page>.md ja/<page>.md`, which marks them as up to date. Without
  arguments it lists the pages that are not, and so do the tests.

## Design principles

Check new syntax against these. If a change bends one of them, open an issue to discuss it first.

- **One fact, one form.** The same fact should not be writable in two ways (a single-column
  `unique(x)` is a warning because `uk` exists).
- **No facts in strings.** Descriptions are for people. Anything a tool needs to know is syntax.
  Encoding facts in comment strings is the problem resin exists to solve.
- **Position decides.** Keywords are contextual, not reserved. A new keyword must not stop an
  existing name (a column called `index`) from working; add a parser test for that case.
- **Read like DDL.** Columns are `name type`, types are physical types. Someone who reads schemas
  should be able to read resin without learning much.
- **Diagnostics point and help.** Every diagnostic has an exact span and, where possible, a hint.
  The parser reports several errors per run. Semantic checks do not run on broken syntax.
- **Deterministic output.** The same input gives byte-identical output. Orders come from the
  document, never from locale-aware sorting or map iteration. Text is never measured.
- **The language leads.** Outputs follow the language, not the other way round: do not shrink the
  language to what one renderer can draw.

## Code style

- Node runs `.ts` files through type stripping, so only erasable syntax is allowed: no `enum`, no
  `namespace`, no constructor parameter properties (`erasableSyntaxOnly` enforces this). Relative
  imports include the `.ts` extension; type-only imports use `import type`.
- The library has **no runtime dependencies**. Development dependencies are fine.
- Comments explain why, not what. Test names describe behavior.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): Subject`, imperative,
capitalized, no trailing period, at most 70 characters. Types: `feat` `fix` `refactor` `perf`
`docs` `test` `build` `ci` `chore` `style`. Scopes are usually a module: `parser`, `checker`,
`svg`, `playground`, `spec`.

## Releasing

Releases go to npm as `@jhzlo/resin`, from GitHub Actions.

1. Set the new version in `package.json` and move the `Unreleased` notes in `CHANGELOG.md` under it.
2. Commit, tag the commit `v<version>` and push `main` with the tag: `git push origin main v<version>`.
3. The `Publish` workflow checks that the tag is on `main` and matches `package.json`, runs
   `pnpm check`, builds `dist/` and publishes. npm trusts the workflow through OIDC (trusted
   publishing), so there is no npm token to keep, and each version it publishes carries provenance
   that points back to its commit.

`npm pack --dry-run` builds `dist/` and lists what a release contains.
