# Changelog

All notable changes to resin are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Before 1.0, a minor version may change
the grammar; the parser then points old syntax at its new form.

## [Unreleased]

### Added

- Korean and Japanese, for the [landing page](https://jhzlo.github.io/resin/), the docs and both pages of the playground, with its examples and the messages about what you write. They start in the language of your browser, and the globe in the header chooses another one. Your documents stay as they are, so a shared link opens in the language of whoever reads it. See [Language](https://jhzlo.github.io/resin/docs/playground/#language).
- `setLanguage("ko")` and `setLanguage("ja")` in the library and the viewer: the panels, the words resin adds to a drawing and the Markdown of a change are then in Korean or Japanese. Without it everything stays in English. See [Language](https://jhzlo.github.io/resin/docs/embedding/#language).
- `はい` and `いいえ` are answers in a flowchart, in green and red like yes and no. In every language an answer may go on after full-width punctuation, as in `はい、今日中`. The board suggests the first answer of a choice in the language of the flowchart. See [Good and bad answers](https://jhzlo.github.io/resin/docs/flowcharts/#good-and-bad-answers).
- The agent skills go on with a diagram you changed by hand: give the agent the link you get from Share, and it takes the document out of it. They also know the `colors` and the `\n` of a flowchart. See [Agent skills](https://jhzlo.github.io/resin/docs/agent-skills/).
- Hand a drawing to somebody, from the Export menu of both pages of the playground. Copy image puts it on the clipboard as a picture, to paste into a chat or a document. Copy reading link, until now only for ERDs, opens a flowchart without the editor and the tools to draw, also [in a frame of a page](https://jhzlo.github.io/resin/docs/embedding/#a-diagram-in-a-page). See [Keeping and sharing](https://jhzlo.github.io/resin/docs/playground/#keeping-and-sharing).
- What a color means in a flowchart: `blue "A person does this"` in the `colors` block, or the field under the colors in the bar over a shape. The drawing lists it under the flowchart, in every view and in the SVG and the PNG. See [Colors](https://jhzlo.github.io/resin/docs/flowcharts/#colors).
- Fold the services of a flowchart: each one becomes a single card, with only the arrows between them. On the board press the new button in the dock, and then a card to open that service alone. The command line has `--services` and the library `fold`. See [Folded services](https://jhzlo.github.io/resin/docs/flowcharts/#folded-services).
- Lanes for a flowchart with several services: each service is one lane beside the others, and the flow runs through them in the order of time. A button in the dock of the flowchart page, `--lanes` on the command line, `lanes` in the library. See [Lanes](https://jhzlo.github.io/resin/docs/flowcharts/#lanes).
- The site counts its visits, without cookies, and sends nothing from your documents. See [Documents and recovery](https://jhzlo.github.io/resin/docs/playground/#documents-and-recovery).

### Fixed

- In the header of the playground the Docs icon is a whole book: its lower edge was missing. The number of stars stands as far from its line as the word beside it.

## [1.2.0] - 2026-12-29

### Added

- A prompt that teaches an AI chat without skills to write resin, at [llms.txt](https://jhzlo.github.io/resin/llms.txt), with buttons on the site to copy it. See [In a chat without skills](https://jhzlo.github.io/resin/docs/agent-skills/#in-a-chat-without-skills).
- What a shape of a flowchart says can have lines of its own: `\n` in its text starts a new one, and so does Shift + Enter while you write on the board. A backslash before an `n` that is meant as one is now written `\\n`.
- A color for the edge of a shape in a flowchart: the ring in the bar over a selection picks one of eight, for one shape or for several. It is kept in a new `colors` block at the end of the document, apart from the flow and from the layout. See [Colors](https://jhzlo.github.io/resin/docs/flowcharts/#colors).
- Service, a tool in the dock of the flowchart page: drag over the board to draw the area of a new service, and the shapes it covers come into it, except those that are in one already. Until now a service was only made from the bar over selected shapes.
- Open a file in the flowcharts, for `.flow` and text files: from the cards, or dropped on the cards or the board. Each file becomes a flowchart in the browser, and the last one opens. See [Keeping and sharing](https://jhzlo.github.io/resin/docs/playground/#keeping-and-sharing).
- Double-click the name in the header, or press F2 on it, to rename the open file. On both pages of the playground.
- Suggestions while you write a flowchart in the editor: shapes, names, colors and answers. Ctrl + Space opens the list before you type. See [Writing a flowchart](https://jhzlo.github.io/resin/docs/playground/#writing-a-flowchart).
- The list of shortcuts of the flowchart board, with `?` or the keyboard beside Fit. Shift + Tab goes from the board to the bar over the selection.
- Step through a flowchart plan in Changes or Both with the arrows beside the count, or press N for the next change and Shift + N for the previous one. The board brings each change into view and shows where you are in the plan. See [As is and to be](https://jhzlo.github.io/resin/docs/playground/#as-is-and-to-be).
- Put a shape into an arrow on the flowchart board. Place it on the arrow, drag a shape with no connections onto it, or select the arrow and press 1 to 5, then Enter. The first half keeps the answer. See [Drawing](https://jhzlo.github.io/resin/docs/playground/#drawing).
- Duplicate, copy, cut and paste on the flowchart board. The selected shapes keep the arrows between them, and a selected service takes its shapes along. The clipboard holds plain `.flow` text you can paste into another flowchart or a chat. See [Drawing](https://jhzlo.github.io/resin/docs/playground/#drawing).
- Earlier versions under the cards of a flowchart. Pick a drawing to bring back its text, direction and view, even after a reload. The browser keeps up to 20 versions per flowchart. Undo takes you back in one step. See [Keeping and sharing](https://jhzlo.github.io/resin/docs/playground/#keeping-and-sharing).

### Changed

- In a flowchart plan green and red now only say what an answer means. What is added has a blue band behind it, what changes an amber one, and what is removed is gray. An added arrow that says no was green until now. In the library `hue` of a connector in `scene.lines` is `pass`, `fail` or null for the same reason, and `change` says how it differs. See [In the diagram](https://jhzlo.github.io/resin/docs/flowcharts/#in-the-diagram).
- The two pages of the playground have one header, with a new switch between ERD and Flowchart: a pill you press or drag across, with an icon for each. Pressed once more, the switch opens into the files, and shows those of the other page too. See [ERD and Flowchart](https://jhzlo.github.io/resin/docs/playground/#erd-and-flowchart).
- Both pages of the playground show what the browser keeps, documents on the one and flowcharts on the other, as cards with a small drawing each. A card is renamed, duplicated and deleted in its place, also the one that is open, and a deleted one comes back with Undo.
- Both, the view with the two versions of a flowchart next to each other, is edited on the board like the other views. An edit under To be is part of the plan, and one under As is changes the flow as it is today. Until now it was only for looking. See [As is and to be](https://jhzlo.github.io/resin/docs/playground/#as-is-and-to-be).
- On the board of a flowchart, a side of a shape where an arrow arrives has no dot, as long as another side has one. The selected arrow is drawn over the others.
- The playground's recovery history is a tab of Explore, called History, and is also opened by Earlier versions under the documents. Copy reading link is in the Export menu.
- The [landing page](https://jhzlo.github.io/resin/) shows flowcharts beside ERDs, with a demo that writes one and plans a change in it. The README is shorter and shows both.
- Long text on an arrow of a flowchart wraps in the drawing. The document keeps it on one line.
- A second arrow out of a choice is offered the opposite answer in the language of the first, such as `아니요` after `예`.
- The Export menu says how a plain SVG gets its colors: a transparent background, and light or dark with the system.

### Fixed

- The editor is resized by its right edge again, now on the page for flowcharts too. The controls at the bottom of a narrow board move into two rows instead of off the screen.
- A document that is only for reading no longer leaves the editor closed in the documents you open after it.
- Dragging the end of an arrow in a flowchart leads that arrow to another shape. Before, the dot of the shape lay over it and started a new arrow, or the shape itself moved. The arrowhead can be dragged without selecting the arrow first. See [Drawing](https://jhzlo.github.io/resin/docs/playground/#drawing).
- The switch to flowcharts in the landing page's playground no longer opens the flowcharts saved in the browser: like the rest of that playground, it forgets what you try.
- Arrows of a flowchart that say different things no longer lie over each other, also when one comes back to its own shape. Every arrow keeps its head and stays off the text of the others, however close the shapes are.
- A long name of a service stays inside its area, with the full name when you point at it. A shape that gets smaller in a plan keeps room for its old size.
- Both and Changes say when an arrow goes from a good answer to a bad one or back, and when a shape moves to another service.
- What you are still writing on a shape is kept when you open another file, export or close the tab. Two tabs with the same flowchart follow each other, and an edit in both at once is kept as a copy. Opening the same link twice no longer makes a second file.
- Undo in a message goes away with the next edit, so it never undoes something else. Undo after finishing a plan brings back the view as well.
- Text wraps the same way while you write on a shape and after it, and the bar over a selection no longer moves under the pointer when advice appears. Esc brings back the selection from before a Shift drag.
- The playground no longer exports an old drawing of a flowchart while its text has an error. It asks you to repair the text first.
- A flowchart comes into view when you choose another view of its plan before it is drawn. Before, it could end up behind the header.
- One missing or extra brace in a flowchart is one error, with the place to repair, not one for every line after it.
- Comparing flowcharts shows a service that lost all its shapes. Removing a service or the layout keeps the comments in it, and an arrow led onto a connection that is there already leaves the drawing as it was.
- `resin` writes all of a long drawing or error when its output goes to another program.

## [1.1.0] - 2026-12-24

### Added

- Flowcharts, a second kind of document in a `.flow` file: shapes named by what they mean (`start`, `step`, `choice`, `store`, `end`), connections (`->`, and `~>` for what does not wait), services, and a `layout` block for positions and service areas set by hand. See [Flowcharts](https://jhzlo.github.io/resin/docs/flowcharts/).
- One flowchart can hold a flow as is and to be: `-` before a line that is only in the first, `+` before one that is only in the second. It is drawn with its changes marked, with the two next to each other, or one at a time. See [As is and to be](https://jhzlo.github.io/resin/docs/flowcharts/#as-is-and-to-be).
- Good and bad answers in a flowchart, drawn in green and red: a connection that says yes or no, or any other with `pass` or `fail`, as in `stock -> refund fail "sold out"`. See [Good and bad answers](https://jhzlo.github.io/resin/docs/flowcharts/#good-and-bad-answers).
- The command line reads `.flow` files: SVG with `--look`, `--down` and `--view`, `--model`, `--ast`, `--markdown` for the changes, and `--lint` with four rules of their own. `resin diff` compares two of them.
- `@jhzlo/resin/flow` for code: `compileFlow`, `lintFlow`, `diffFlow` and `toFlowSvg`.
- A flowchart page in the playground, at `/playground/flow/`, where the text and a board you draw on are one document. Shapes, connections and the areas of services are moved, resized and changed by hand. It marks what you edit when you plan a change.
- Two agent skills, `resin-erd` and `resin-flow`, with which a coding agent answers a request for a diagram with a playground link: `npx skills add JHZLO/resin`. See [Agent skills](https://jhzlo.github.io/resin/docs/agent-skills/).

## [1.0.11] - 2026-12-15

### Changed

- Crowded relation maps keep the current table on the left and draw arrows to a scrollable list of neighbors. Search by table or column, pin a row to inspect its keys, or use its chevron to open the table.

## [1.0.10] - 2026-12-15

### Fixed

- Table names no longer overlap in crowded relation maps. With more than six neighbors, the panel shows full names grouped by reference direction.

## [1.0.9] - 2026-12-11

### Changed

- The playground's full screen button turns into an exit button, arrows pointing in, while the page is full screen.

## [1.0.8] - 2026-12-10

### Fixed

- Dragging the board in Safari and other WebKit views no longer selects every label on it.

## [1.0.7] - 2026-12-10

### Added

- A copy button next to the table's name in the side panel.

## [1.0.6] - 2026-12-10

### Added

- An Indexes part (`hide: ["indexes"]`, `--hide indexes`, and an Indexes switch in the playground's View options) that leaves out the list of indexes, unique keys and foreign keys under a card's rows.

## [1.0.5] - 2026-12-10

### Added

- A Layout choice in the playground's View options: Right (the default) or Down, which runs
  references top to bottom. It is saved with the document and carried in links as `layout: "down"`,
  so a page that opens the playground can start with a vertical layout.

### Changed

- Selects in the playground show the same list with the amber check in Safari and other WebKit
  views, which have no customizable select, instead of the system menu. Arrows, Enter and Esc work
  in the list.
- The playground's floating controls, sheets, toast and minimap are flat opaque cards, as the rest of
  the whiteboard look, with no blur behind them.

## [1.0.4] - 2026-12-10

### Changed

- Explore in the playground workspace is task-first: choose Focus on a table, Connect two tables or
  Filter services, then set only that task's numbered options. A Result line says what the board
  will show before you apply it, and Saved views sits in its own card.
- Logical relation candidates, existing logical relations and the logical relation editor moved
  from Explore to a new Relations tab (Import, Explore, Relations, Compare).

## [1.0.3] - 2026-12-10

### Fixed

- The workspace sheet (Import, Explore, Compare) sizes to its content in Safari and other WebKit
  views, where it collapsed to its header.

## [1.0.2] - 2026-12-10

### Fixed

- Opening SQL in the playground no longer moves or shrinks the docks: the SQL sheet sits above them,
  so they stay centered with their labels.
- The workspace sheet (Import, Explore, Compare) takes its height from the page, so it is no longer
  cut short in embedded web views.

## [1.0.1] - 2026-12-09

### Fixed

- The relation map in the table panel spaces its tables by their width, so a long table name next to
  a long neighbor no longer squeezes the arrow between them.

## [1.0.0] - 2026-12-09

resin is stable: the grammar, the model and the viewer's API follow semantic versioning from here.

### Changed

- The table panel (`tableDetails`) is rebuilt around tabs. A map at the top shows the tables it refers
  to and is used by; under it, **Columns** (one row height, long descriptions end in an ellipsis),
  **Indexes**, **Relations** (one card per relation, with its marks, `1 : 1` or `1 : N` and the
  constraint name) and **DDL** (the table's statements in a code block with line numbers and a copy
  button). Pressing a column opens its own page in the panel with its full description, key, values,
  references and the indexes it belongs to, and the position it holds in a composite index.
- Keys in the details are colored by kind: primary keys amber, references blue (`--rz-fk`), unique
  keys green (`--rz-uk`).
- The playground fills the window with the canvas. The brand, documents and the editor toggle sit in
  the top left; compare, export, share, theme and the star in the top right. Find, the view options
  and SQL are in a dock at the bottom, zoom, fit and the grid in a second dock beside it. Problems
  show in an island at the top center, even with the editor folded. The editor is a floating panel
  on the left; the details are a floating panel on the right, or centered.

### Added

- `room` option for `toSvg`: `comfy` (the default), `snug` or `tight` sets the space between cards.
- Left to right, two cards placed one above the other are joined by a straight connector between
  their facing edges, both when drawn and when a card is moved there.
- `tableDetails(..., options)`: `related(table)` adds "Show only these on the board" under the map,
  and `dialect` picks the database the DDL tab is written for.

## [0.3.2] - 2026-12-02

### Changed

- The `light` and `dark` cards get a clearer tone ladder: the header band is a step lighter with a
  firm rule under it, row lines fade, and comments, types and the `UK`/`FK` labels sit a shade
  behind the column names. Dark card bodies go a shade deeper (`#262628`, edged `#444446`) so the
  header stands out. `graphite` is unchanged.

## [0.3.1] - 2026-12-02

### Changed

- Cards in the `light` and `dark` looks stand one step above the board, so tables no longer sink
  into it when a large schema is zoomed out. Dark cards are `#2C2C2E` with a `#48484A` edge on the
  `#191919` board; light cards stay white on a `#F2F2F7` board with `#C7C7CC` dots. The viewer's
  `--rz-stage` default follows.

## [0.3.0] - 2026-12-02

The liquid glass is gone: resin's drawings and the canvas are a whiteboard now. This breaks the
`look` values and the viewer's canvas API; [Migrating](https://jhzlo.github.io/resin/docs/migrating/)
lists the replacements.

### Changed

- The `light` and `dark` looks replace the glass themes: a flat white or near-black board with a
  dot every 24 units, solid cards in the board's color with an even gray edge and no shadow, neutral
  gray ink, the `PK` label in amber and `UK` and `FK` in gray, and gray connectors. Services are drawn
  in ink in every look, without hues. `graphite`, the default, is unchanged.
- `stage: false` now leaves out only the board (its color and dot grid); the cards are always drawn
  in the SVG.
- `Canvas.setLook(dark)` takes only light or dark, `look()` returns `light` or `dark`, and
  `drawOptions()` returns that look with `stage: false`. The canvas paints the board itself: the
  drawing's `background` and a CSS dot grid that follows every pan and zoom.
- `@jhzlo/resin/viewer.css` has new light defaults to match the cards: gray ink, an amber accent,
  `--rz-k-pk` amber, `--rz-k-uk` and `--rz-k-fk` gray, and `--rz-stage` white.
- The playground's canvas follows the page theme, light or dark, and the Export menu offers the
  light and dark boards as files.

### Removed

- The `aurora-dark`, `aurora-light`, `silk-dark`, `silk-light`, `caustic-dark` and `caustic-light`
  looks, on the command line (`--look`), in `toSvg` and in the GitHub Action's `look` input.
- From `@jhzlo/resin/viewer`: `LiveGlass`, `CANVAS_STAGES`, the `CanvasStage` type, the `live`
  option of `Canvas`, and `Canvas.glass`, `Canvas.refresh()` and `Canvas.pause()`. The renderer's
  `glassOf` helper and `Glass` type, which the `@jhzlo/resin` entry never exported, are gone too.
- The playground's background picker (Aurora, Silk, Caustic) and the WebGL canvas behind it.

### Added

- Moving a table: on the playground's canvas, and on any page that embeds the viewer, dragging a card
  by its header moves it. Its connectors are drawn again between the sides of the two cards that face
  each other, and a service's area follows its tables. A drag anywhere else still pans. Pages that
  draw for themselves get `moveCard`, and `toSvg` results carry the `scene` it works from.
- Copying a column's name: a button on a column's card and on its row in a table's panel copies the
  name, for pasting into a query.

## [0.2.8] - 2026-11-05

### Changed

- Built with TypeScript 7 and pnpm 12, and the development dependencies are updated, which clears
  the advisories `pnpm audit` reported against the test tools. None of them reached the package: it
  has no runtime dependencies, and the files it ships are the same as in 0.2.7. The GitHub Action
  draws with elkjs 0.12.1.

## [0.2.7] - 2026-11-04

### Changed

- Connector ends are drawn in crow's foot with the number beside each mark: two bars and `1`, or a
  bar, a ring and `0..1` for a nullable reference, at the primary key end; a crow's foot and `N`, or
  a bar and `1`, at the foreign key end. They replace the chevron and the small `N` or `1`, and a
  nullable reference now shows on its connector. Cards inside a service are further apart, a
  reference to its own table turns further from its card, and curved connectors run straight out of
  each card, to make room for the marks.

## [0.2.6] - 2026-10-15

### Changed

- Card rows: `NULL` is a square chip, the same one as a table's tags, instead of bold small capitals.
  The Parts sample in `@jhzlo/resin/viewer` shows it the same way.

## [0.2.5] - 2026-10-15

### Changed

- Card rows: the types are a left-aligned column at the card's right, so a short type starts where a
  long one does. The `NULL` column stays at the right edge.

## [0.2.4] - 2026-10-13

### Added

- Choose the parts of a row the cards show: `hide` in `toSvg` (`keys`, `tags`, `descriptions`,
  `types`, `nulls`, listed in `CARD_PARTS`), `--hide` on the command line, `cardParts` in
  `@jhzlo/resin/viewer` (a sample row to press), and Parts in the playground's view options.

### Changed

- Card rows: tags follow the column's name in small capitals instead of boxes before the type, and
  `NULL` is in the description's ink.

## [0.2.3] - 2026-10-13

### Added

- The command line ships in the npm package: `npm install --save-dev @jhzlo/resin elkjs`, then
  `npx resin schema.erd`. A drawing without elkjs installed says so instead of failing to import it.

## [0.2.2] - 2026-10-13

### Fixed

- Top to bottom drawings: a composite reference is one connector rather than one per pair of
  columns, and a connector that crosses the top of a service's area breaks behind the service's name
  instead of running through it.

## [0.2.1] - 2026-10-13

### Added

- Top to bottom drawings (`direction: "down"`, `--down`): a referenced table above the tables that
  reference it, connectors joining the cards.

## [0.2.0] - 2026-10-13

The first public version of the language, grammar v0.2, and the first release on npm as
`@jhzlo/resin`.

### Performance

- Index table and column resolution, and run source analysis in a background worker.
- Preserve diagrams for comment-only edits and live background changes, with bounded caches for recent views.
- Save changed documents and recovery records asynchronously with transactional conflict detection.
- Index relation focus and use high-degree layout handling for heavily referenced tables.
- Cover full-column load, view reuse, storage migration, rollback, and animation-enabled navigation.

### Fixed

- Keep related-table controls clear of view options and long table names on narrow canvases.
- Preserve qualified SQL targets and quoted names; report ambiguous or unsupported imports.
- Include reference cardinality and optionality changes in schema comparisons.
- Restore shared view options and empty comparison bases, validate saved state, and export the current source.
- Keep table panels open on repeated clicks, reveal folded columns, and restore focus after search.
- Fit large diagrams, handle interrupted touch gestures, and restore the glass canvas after context loss.
- Handle CLI usage errors and make PR comparisons safe to rerun, including renamed files and restricted tokens.
- Compare pull requests from their common ancestor to exclude unrelated base-branch changes.

### Quality checks

- Browser regression tests for Chromium, Firefox and WebKit, plus 10, 100 and 500-table load cases.
- CI checks on Node 22.18 and 24. Browser workflows and source checks must pass before Pages deployment.

### Added

- `@jhzlo/resin/viewer` and `@jhzlo/resin/viewer.css`: the playground's canvas (pan, zoom, focus, live glass) and its table, service and column panels, for a page of your own. The playground is built on it.
- `fromSchema(schema)`: write a schema held as data (what a database introspection reports) as resin, by the same rules as `fromSql`, with logical references and encrypted columns.
- Named local documents, `.erd` and `.sql` files, recovery snapshots, and visible storage failure handling.
- SQL import review with original source, complete notes, service assignment and updates that retain annotations.
- Logical relation suggestions and editing, direction filters, relationship paths, service filters and saved views.
- File comparison with changed tables and neighbors, reading links, and PNG export.
- Cancellable layout in a real Web Worker, retry handling and layout reuse for cosmetic changes.
- Service-scoped table identities and ordered composite foreign-key constraints with coordinated column focus.

- The resin language: tables with `name type[?] modifiers` columns, `pk`, `uk`, `enc`, `enum(...)`,
  `index`, physical (`->`) and logical (`~>`) references, composite `unique(...)` and `index(...)`.
- `external table` for tables owned outside the document.
- `uk as name`, `index as name` and `unique(...) as name` for constraint names.
- Type arguments (`varchar(32)`, `decimal(12,2)`) and backtick names (`` `order-items` ``).
- `audit envers(...)`, which generates Hibernate Envers `*_aud` and `revinfo` tables.
- Diagnostics with line, column and hints; several errors per run.
- A resolved model shared by every output.
- SVG output laid out with ELK, with connectors from each foreign key row to its primary key row.
  A nullable column is marked `NULL` after its type, as in DDL.
- SVG looks: `graphite`, plain ink with no background (the default), and frosted glass in three
  themes, each dark or light: `aurora` (ribbons of light under stars), `silk` and `caustic`.
- A command-line entry (`pnpm resin <file.erd> [--look <look>]`) and a web playground with a
  live glass canvas (WebGL): the background moves with the pointer's light, and a tap sends a ripple.
  Clicking a table name opens a side panel that lists its columns (key, type, NULL or NOT NULL,
  description, enum values), indexes and relations as tables; its left edge resizes it. Clicking a
  column opens a popover with its details. The editor shows problems and the cursor position in a
  status bar, and folds away for a wide diagram (Ctrl or Cmd + `\`). Downloads are plain SVG by
  default, or a still of the glass theme.
- Angular or curved connectors (`edges: "curved"`, `--curved`).
- Comparing versions: `resin diff <before.erd> <after.erd>` draws the newer version with added,
  removed and changed tables, columns and connectors marked, or lists them with `--markdown`
  (`diff`, `diffMarkdown`). A GitHub Action (`uses: JHZLO/resin@main`) keeps a comment on pull
  requests that change `.erd` files, with the list, the drawing and a link that opens both versions
  in the playground, which then compares them.
- Services: `service name "description" { tables }` says which tables a service owns, drawn as a
  tinted area with its name around them; hues follow the order of declaration, and graphite draws
  them in ink. A `->` from one service into another is a warning, as a FOREIGN KEY cannot tie two
  services' databases together; write `~>`. SQL import writes the tables of each schema in a service
  when there are several schemas. The side panel says which service a table is in. (For a day this
  was `group`; the parser points `group` at `service`.)
- Seeing services as a whole: `fold` in `toSvg` and `resin --services` draw a service as one card
  in its hue, a row per table, with references inside it counted and the others joining the rows.
  The playground adds Services to All, Keys and Names, a service panel (opened from a service's
  card or its area's label) with what the service owns, Depends on and Used by, and Service only,
  which draws one service with the services it links to folded around it.
- Exploring a large schema in the playground: All, Keys and Names (table names only, also
  `columns: "none"` and `--names`), Find a table (Ctrl or Cmd + K, over names, descriptions and
  columns), and Related only, which draws a table with its neighbors one or two steps away
  (`neighbors(model, table, steps)`). Links carry the view.
- SQL generation: `toSql(model, { dialect, service })` and `resin --to-sql <db> [--service <s>]`
  write the schema as DDL for MySQL, PostgreSQL, SQLite, SQL Server or Oracle: keys, unique
  constraints, indexes, enum checks, descriptions, foreign keys added at the end, audit tables, a
  schema per service, or one service's own database. Importing it gives the same document back,
  apart from logical references and `enc`, which are SQL comments. In the playground, Export, then
  SQL DDL shows it in the side panel with a choice of database and service, Copy and Download.
- Formatting: `format(source)`, `resin fmt <file.erd>...` and the playground's Format (Shift + Alt +
  F) write a document in resin's one layout: one statement per line, two spaces per block, columns
  lined up within each table, comments kept. Only whitespace changes, and the result is checked to
  parse to the same document. `resin fmt --check` exits with 1 on a file that is not formatted.
- Lint rules for schema design: a reference column without an index (`ref-index`), a table without a
  primary key (`no-pk`), a table no reference joins (`unrelated`), a column name typed two ways
  (`type-drift`) and an index another one covers (`dup-index`). `lint(doc)`, `resin --lint` (exits
  with 1 on a finding, for CI) and the playground, which runs them on every change.
- SQL import: `fromSql`, `resin <file.sql> --from-sql` and pasting into the playground write SQL DDL
  as resin. In the playground a line under the editor's header says that pasting converts, and then
  what the paste became, with its notes and Undo. One reader takes MySQL, PostgreSQL, SQLite, SQL Server and Oracle, dumps included; keys,
  indexes, foreign keys, enum values, comments and Hibernate Envers tables carry over, and what
  resin cannot write stays as a comment. `--infer-refs` reads `<table>_id` columns as logical
  references.
- A website: a landing page, docs for every construct of the language with a diagram for each
  example, and the playground, now at `/playground/`. Links to the old address still open it.
