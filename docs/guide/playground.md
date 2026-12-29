# Playground

The [playground](https://jhzlo.github.io/resin/playground/) is an editor on the left and the diagram on the right. Source changes are compiled and checked in a background worker. Problems show up in the editor and in a list under it, and the diagram keeps the last valid drawing until the source compiles again.

Drag the editor's right edge to make it wider or narrower. Both pages of the playground keep the width, and a double-click on the edge resets it.

Flowcharts have [a page of their own](#flowcharts). Both pages have the same header.

## Language

The playground is in English, Korean and Japanese. It starts in the language of your browser. Press the globe in the header to choose another one: the page starts again in it with the same diagram, and this browser remembers it for the playground and for these docs. Where the browser blocks local storage there is no globe, and the page stays in the browser's language.

Only the page changes. Your documents keep the words you wrote, resin itself is the same in every language, and a link you share opens in the language of whoever opens it. What the page itself writes in a drawing is in the language of the page, also in what you export: how many columns are folded, what changed, the titles over the two versions of a flowchart.

## ERD and Flowchart

The switch in the header says which kind of diagram you are on. Press the other kind to go to its page, or drag the pill onto it.

Press the kind you are on, and the switch opens into its files. From there the other kind shows its files too, without leaving the diagram you have open. Press one to open it on its own page, or start a new one there, empty or from an example. A file is renamed, duplicated and deleted on the page of its own kind. Esc, or a press outside, closes the files.

Click the file name in the header to open the cards. Double-click it to rename the open file, or focus the name and press F2. The name is saved as you type. Press Enter or click away to finish, or Esc to bring the old name back. On a touch screen, use Rename on the card.

## Large diagrams

Comment-only edits keep the current drawing while updating diagnostic positions. Changing between light and dark draws the diagram again in that look's ink. Recent layouts and diagram views are cached with memory limits, so returning from Names or a related view can reuse the previous drawing.

Source analysis and layout run outside the editor thread. Cancel stops pending work, and Retry starts it again. Very large diagrams still take time to mount in the browser. Use Keys, Names, or a related view to reduce the amount on screen. Diagrams with heavily referenced tables use ELK's high-degree layout handling. Search, composite-key focus, and exported files keep the full schema information.

## Pasting SQL

Paste a `CREATE TABLE` script into the editor and it comes in as resin: keys, indexes, foreign keys, enum values and comments carry over. A line under the editor's header says so until you first use it. In an empty editor, or over an example you have not changed, the SQL takes the whole document; into a document of your own it goes where you paste it.

After a paste the same line says how many tables were converted. Review import opens the original SQL and every conversion note, with its SQL line and column. This includes statements that did not produce a table, such as `CREATE TABLE ... AS SELECT`. Undo, on the line or with Ctrl or Cmd + Z, brings back the SQL exactly as you pasted it. See [Importing SQL](sql.md) for what converts and what is left out.

## Documents and recovery

Press the document's name, or [ERD](#erd-and-flowchart) next to it, to see every document of this browser as a card with a small drawing, the one that changed last first. Press a card to open it, and use its buttons to rename, duplicate or delete it. Right after you delete one, Undo brings it back with its history, and so does Ctrl or Cmd + Z while the cards are open.

A new document starts there too: empty, from an example, or from an `.erd` or `.sql` file, which you pick with Open a file or drop on the cards. An `.sql` file opens together with [its import](#importing-and-updating-ddl). An example starts a document of its own. A shared link reopens a matching schema when it can. If you have changed the source, it keeps your edits and opens the linked source separately.

Edits are saved asynchronously in this browser. The status shows Saving while a write is pending and Saved locally after it commits. Wait for Saved locally before closing or reloading. IndexedDB stores changed documents and recovery records separately; older local documents migrate automatically and the original localStorage data is retained. Browsers that block IndexedDB on first use fall back to localStorage. After migration, blocked storage shows an error so an older backup cannot silently replace newer work. Earlier versions, under the cards, is the recovery history of the open document. It keeps up to 20 source snapshots, at most one automatic snapshot per 30 seconds of editing, plus checkpoints before imports, relation edits and document switches. Restoring a snapshot also keeps the version it replaces. Opening a document starts a fresh Undo history.

If browser storage is full, unavailable, corrupt, or changed in another tab, an on-screen message explains the problem. Unsaved work stays in the current session and can be downloaded. Download it before closing, then reload to read the latest stored documents. Browser storage is not a backup. Keep an `.erd` file of work you need: choose resin source in the Export menu.

This site counts its visits with [GoatCounter](https://www.goatcounter.com/help/privacy), without cookies. It records the page, where the visitor came from, the browser and operating system, the size of the screen, the country or region, and whether something was edited, shared or exported. It does not get your documents, their names, or the part of a link after the `#`.

## Importing and updating DDL

The Import tab of Explore accepts pasted SQL or a `.sql` file. Preview import shows the converted source and all notes before applying. Choose a new document, add new tables, or update the last import. An optional service name places a single-schema import in that service. Multi-schema SQL retains its existing service blocks.

Updating an import matches table and column identities. It retains existing descriptions when the new DDL has none, encryption annotations, enum annotations and logical references. Manual service assignment stays with the table. Removed imported tables are removed from the preview; unrelated tables stay. If a retained reference points at a removed table or column, fix the editable preview before applying. Existing comments are retained in a preamble when source is rewritten.

## Lint

The playground runs the [lint rules](lint.md) on every change. The status bar under the editor counts the findings next to the compiler's own problems, as in `3 lint findings`; press the count to list them under the editor, and again to close the list. The playground remembers whether it was open. In the editor a finding has a dotted underline and a dot in the gutter; hover over it for the message, the hint and the rule. Errors and warnings of the compiler open the list by themselves.

## Reading a diagram

Click a table's name for a side panel that lists its columns, indexes and references as tables. Its left edge resizes it. Click a column on the diagram for a small card with its details; its text can be selected and copied. Click one in the panel, and its details open there. A column that holds or receives a reference also highlights that reference. The copy button next to a column's name, on the card and in the panel, copies that name, and the one next to the table's name copies the table's name.

In the relation map at the top of the panel, arrows point to the referenced table. On a small map, click a neighbor to open it. When the map needs more than six positions, the current table stays on the left while you scroll through its neighbors on the right. Search by table name or by a column on either end of a reference.

Hover over a row or focus it to see both ends of each reference below the map. Click the row to pin those details and click again to release them. The chevron on the right opens that table. A neighbor appears once even if several keys connect it. Arrows at both ends mean the tables reference each other. A dashed line means all references to that neighbor are logical.

A service's name, on its area or on its card in the Services view, opens the service in the side panel instead (see [Services](#services)).

Clicking the same table name again keeps the panel open. Close it with its Close button or Esc. Selecting a column from the panel reveals it even when Keys or Names has hidden it. For a composite reference, selecting any member highlights the complete set of column pairs.

The wheel zooms around the pointer, dragging pans, and a double click fits the drawing to the screen.

Dragging a table by its header moves it. Its connectors are drawn again between the sides of the two cards that face each other, and a service's area follows its tables. A moved table stays where you put it while you look; editing the document, or changing how it is drawn (All, Keys, Names, Services, Angular or Curved, Right or Down, Room, the parts of a row), lays the diagram out again.

## Finding a table

Find a table, in the dock at the bottom of the board, or Ctrl or Cmd + K opens a search over the tables. It matches table names first, then descriptions, then column names; a table found by a column shows which one. Up and Down move through the results, Enter goes to the table and opens its side panel, and Shift Enter shows the table with only its related tables. Esc closes the search.

## Related tables only

**Show only these on the board** in the side panel draws just that table and its neighbors, laid out again to fit. A pill at the top of the canvas names the table, says how many tables are with it and switches between 1 step (the tables it references and the ones referencing it) and 2 steps (their neighbors too). Show all, or Esc once the panel is closed, brings every table back.

On narrow screens long table names shorten with an ellipsis so the step controls and Show all remain visible.

Following a reference in the side panel to a table the view leaves out moves the view to that table, so you can walk a large schema one table at a time. The status bar under the editor counts what is shown, as in `7 of 13 tables`.

## Services

When the document has services, the view options add Services to All, Keys and Names. It draws each service as one card, with a row per table and its number of columns, and counts the references inside the service under the rows. A reference that leaves a service runs from the row of its table, so the connectors show where the services depend on each other. Tables outside every service keep their name only. The status bar counts services and tables, as in `4 services, 13 tables`.

Click a service's card header, or a service's label on its area in the other views, for the service panel. Its header names what the service owns and the services on either side of it: Tables, Depends on and Used by. Below, Tables lists the service's tables with their number of columns, and Depends on and Used by list the references that cross the service's edge, under a row for each service on the other side, written as resin writes them (`carts.user_id ~> users.id`). A foreign key across services, which the compiler warns about, has its arrow in the warning color. References inside the service are in the panels of its tables.

Rows are pressed as a whole. A table's row, in the panel or on a folded card, opens that table's panel; a reference's row highlights the reference on the diagram. Service names are links to their own panel, and a table's panel links back to its service.

Service only, in the service panel's header, draws the service's tables at the current level (in full from the Services view) and folds the services they reference or are referenced by into cards around them. The status bar counts the tables drawn in full, as in `6 of 13 tables`. A pill at the top of the canvas names the service; Show all, or Esc once the panel is closed, brings every table back, and so does choosing Services, which shows the whole schema by service. SQL, next to it, opens the [SQL view](#sharing-and-exporting) with the service already chosen.

## Exploration tools

Explore starts from what you want to see. It opens with a headline and three cards, each with a small picture of what stays on the board:

- **Focus on a table**: choose the table, which way to follow its references (both ways, what it references, what references it) and how far (1 or 2 steps).
- **Connect two tables**: choose the two tables to see the shortest chain of references between them.
- **Filter services**: tick the services to keep. Tables outside every service stay visible. The card is unavailable when the document has no services.

Choosing a card shows only that task's options, numbered in order, and a Result line that says in plain words what the board will show, as in `orders + users, order_items (3 of 4 tables)`. Show related, Show path or Apply service filter narrows the board; Show all brings every table back. Nothing in the source changes.

Saved views, beside the options, saves the current view by name and loads it later without replacing the source. Each saved view says what it narrows to.

Relations, the next tab, holds the logical references (`~>`) the database never declared:

- Review logical relation candidates from matching `*_id` names and primary-key types. Select the candidates to add as `~>` references. Ambiguous targets require a choice.
- See the existing single-column logical references and remove one.
- Add, edit or remove a single-column logical reference using explicit source and target selectors. Physical foreign keys remain in the source.

A reading view hides Relations, like Import and History, because it changes the source.

A filter bar identifies path, service and comparison filters. Reset view returns to the whole diagram. Layout runs in a Web Worker, so large layouts do not block the editor. A pending layout can be cancelled or retried. New edits cancel obsolete layout work. Cosmetic changes reuse the last layout when the graph is unchanged.

## Comparing versions

The Compare tab of Explore opens an older `.erd` or `.sql` file, or accepts its source. Compare versions lists changes and marks them on the diagram. Show changed tables and their neighbors narrows the drawing to the affected area.

A link can carry two versions of a document, as the one in a [pull request comment](diff.md#on-pull-requests) does. The playground then marks on the diagram what changed since the older one, a line under the editor's header counts the tables added, removed and changed, and the side panel tags each table and says what happened to each column. The editor holds the newer version, and edits are compared as you type. Stop comparing, on that line, draws the document alone.

## View options

| Option | What it does |
|---|---|
| All, Keys, Names | Every column; only key and reference columns, folding the rest into `+N columns`; or the table names alone, with the connectors between them |
| Services | Each service as one card with a row per table; shown when the document has services (see [Services](#services)) |
| Angular, Curved | Right-angled connectors, or S-bends |
| Layout: Right, Down | References run left to right (the default), or top to bottom. In a link's state this is `layout: "down"`; leave it out for Right |
| Room: Comfy, Snug, Tight | The gaps between the cards: wide (the default), smaller, or close together |
| Parts of a row | A switch for each part (type, null marks, key labels, tags, descriptions): off leaves it out of the cards. The column's name always stays, and the side panel still lists everything. Indexes turns the list of indexes and keys under the rows on or off |
| Grid | The dot grid |

## Sharing and exporting

Share copies a link with the document, column visibility, audit setting, connector style, layout direction, room, the parts of a row left out, related view, one service's view, path, service filter and comparison base in the address. Theme, grid, zoom and panel size remain local browser preferences. A link with an unchanged document can still apply different view options.

Copy reading link, in the Export menu, copies a link that opens with the source editor hidden. Recipients can explore the diagram and use Edit a copy to work on their own local document. The link contains the source, and anyone with the link can read it. It can also be [part of a page](embedding.md#a-diagram-in-a-page).

Copy image, first in the Export menu, copies the diagram as it is shown, in the current theme, to paste into a chat or a document. If the browser does not allow it, save the PNG image instead. Copy SVG copies the plain drawing as SVG code, for a file or a web page: a chat shows it as text.

The Export menu exports the current document with its display filters, related view and comparison included: plain, or on the light or dark board with its dots. [Plain SVG](svg.md#looks) has a transparent background and its ink follows the reader's system theme. The image and the PNG have the current theme and up to 2x resolution, with a maximum side of 8192 pixels and 32 million pixels total. Export checks the current source. If it has errors, correct them before exporting the drawing.

SQL DDL, at the end of the Export menu, shows the document as SQL over the board: choose the database (MySQL, PostgreSQL, SQLite, SQL Server or Oracle) and, when the document has services, all of them or one, then Copy. The SQL follows your edits while it is open, and the notes under it say what was written in an unexpected way. The playground remembers the database. See [Generating SQL](generating-sql.md).

## Keyboard

| Keys | Action |
|---|---|
| Ctrl or Cmd + `\` | Hide or show the editor |
| Shift + Alt + F | Format the document, as `resin fmt` does ([Formatting](formatting.md)) |
| Ctrl or Cmd + K | Find a table |
| Up, Down, Enter, Shift Enter | In the search: move, go to the table, show it with its related tables only |
| Esc | Close the search, the column card, the side panel, then the related view or the one service's view |
| Arrow keys, Enter, Esc | In the documents: go from card to card, open one, close them |
| Ctrl or Cmd + Z, in the documents, right after deleting one | Bring it back |
| Ctrl or Cmd + Z, right after pasting SQL | Undo the conversion, keeping the SQL as pasted |
| Left or Right on the editor's edge | Resize the editor |

## Flowcharts

[The flowchart page](https://jhzlo.github.io/resin/playground/flow/) has the text on the left and a board on the right, and both are one [flowchart](flowcharts.md). What you draw is written as text, and what you write is drawn. While the text has an error, the board keeps the last valid drawing and waits.

### Writing a flowchart

Start a word to see suggestions, or press Ctrl + Space to open the list before typing. At the start of a line the editor offers shape kinds, `service`, `colors`, `layout` and the names of your shapes. Inside a service it offers shape kinds.

After `->` or `~>`, choose a shape by name. Type the name without backticks and the editor adds them when needed. After the target, type `p` for `pass` or `f` for `fail`. In `layout` and `colors` the list offers shape names, then the eight colors after a name in `colors`. At the start of a line there it also offers the colors that do not say what they mean yet.

Use Up or Down to choose, Tab or Enter to accept, and Esc to close the list. After a complete word such as the target in `cart -> pay`, Enter starts a new line. Suggestions stay out of quoted text and comments.

### Drawing

- **Add a shape**: drag it out of the dock, or click it there and then click the board. Double-click the board for a step.
- **Connect**: hover over a shape and pull one of its dots onto another shape. Pull it onto the empty board to make a new step there, or press the dot for the next step. A side where an arrow arrives has no dot, as long as another side has one. In a service that is selected, click the shape first: until then the edges of the service take the place of the dots.
- **Insert a shape** by placing it on an arrow. You can also drag a single shape with no connections onto the arrow. When the arrow lights up, let go. Both halves keep the arrow style. The first keeps the label and outcome. With automatic layout, the flow makes room and the shape joins the service the two ends share.
- **Reconnect**: drag an arrow by its head onto another shape. To lead its start elsewhere, click the arrow first, then drag the ring at that end. Dropped on the empty board, it goes back. It also goes back if a connection in that direction already has the same arrow and label. Different labels can share a route. On a touch screen, tap the arrow before you drag either end.
- **Write**: double-click a shape, or select it and press Enter. Shift + Enter starts a new line in a shape, which the text keeps as `\n`. A connection takes a label the same way, on one line. If the label is off the screen, the board brings it into view when you start writing.
- **Keep going**: with a shape selected, Tab adds the next step and lets you write it.
- **Answer a choice** by drawing its first arrow. The page suggests `yes`, or the word for it in the language of the flowchart if that is Korean or Japanese. If the first arrow says yes or no, the second gets the opposite in the same language.
- **Select several**: hold Shift and drag around them.
- **Duplicate** with Ctrl or Cmd + D. The copies stay selected, ready to drag or duplicate again. They keep their text, colors, services and the arrows between them. Select a service by its area to make a new service with its shapes. Automatic layout stays on. With a `layout`, the copies go down and to the right.
- **Copy, cut and paste** with Ctrl or Cmd + C, X and V. The clipboard holds one flow as plain `.flow` text, with its positions and without comments or plan marks. Paste it into the editor, a chat or another flowchart. On the board, paste gives the shapes free names and writes their positions. From a flowchart with a plan it takes the flow as it is to be. A copy from another file or out of sight goes in the middle of the view. Paste again to put the next copy a step farther.
- **Change your mind**: press Esc while you drag, and everything goes back to where it was.

The bar over a selection changes what is selected: the kind of a shape, its color, the service it belongs to, or whether a connection is solid (`->`) or dashed (`~>`). The check and the cross make a connection a [good or a bad answer](flowcharts.md#good-and-bad-answers), in green or red. Press the same one again to take the color off. A connection that says yes or no has its color from the start. The check or the cross overrides it, and pressing that one again brings its own color back.

The ring in the bar gives the edge of a shape one of eight colors, or takes its color off. Select several shapes to color them together. The menu stays open while you try one after the other, and the arrow keys walk through it; press Esc or click anywhere else to close it. The page writes the color into a [`colors` block](flowcharts.md#colors), so the layout stays as it is.

Under the colors you write what the chosen one means. Press Enter, or click anywhere else, to keep it; empty the field to take it away. It then stands under the flowchart, also in the SVG and the PNG you export, and in the tooltip of that color, so you can pick the same color for the same thing. With the keyboard, Tab goes from the colors to the field and Esc goes back.

### Services on the board

There are two ways to add a service. You can type its name right away.

- **Draw it**: take Service in the dock and drag over the board. The shapes the area covers come into the service, except those that are in one already. A click, or dragging Service out of the dock, puts down an area of the usual size, which may be empty.
- **Put it around shapes**: select them and choose New service in their bar. The area stays close around them.

Click an area, anywhere between its shapes, to select it.

- **Move it**: drag it, or press the arrow keys. Its shapes come along. With a finger, drag it by its name, or select it first; otherwise the board moves.
- **Resize it**: drag an edge or a corner. It stops at its shapes, and a shape outside every service that it now covers comes in. Fit to its shapes, in its bar, makes it follow them again.
- **Rename it**: double-click its name, or press Enter.
- **Remove it**: its bar removes the area and keeps the shapes. Delete takes the shapes too. In a plan the shapes stay as they are, but the area loses its size.
- **Put a shape in or take it out**: drop it on the area, or drag it off. An area you have not resized grows with a shape at first, and lets go of it once it is well away from the others.
- **Put one on another**: the smaller area is on top, so you can still select it. The two stay services of their own.

### Folded services

**Fold every service to one box**, in the dock after the lanes, shows a long flow by its services: [each is one card](flowcharts.md#folded-services), with only the arrows that lead from one to another. Press a card, or select it and press Enter, to see that service in full while the others stay folded. **Fold to one box**, in the bar of a selected service, folds it again. That button also folds a single service when none is folded. Press the button in the dock once more to open them all.

While a service is folded the board is for looking: the tools rest, and when you try to draw, a message offers to open every service. The text can still be edited, and the drawing follows it. Folding never changes the text, so there is nothing to undo, and a flow you laid out by hand is back as it was when every service is open.

In a [plan](#as-is-and-to-be) a card is marked when anything in its service differs. It counts as one change when you step through them, and its bar says what differs inside. Open it to step through each change.

### As is and to be

Press the plan button in the dock to plan a change to the flow. From then on the flow [as it is](flowcharts.md#as-is-and-to-be) stays, and what you edit on the board is the flow as it is to be: a shape you add is marked `+`, one you delete stays as `-`, and one you change is kept as it was next to what it becomes. The text shows the same marks; what you type there you mark yourself.

- **Look at it** with the buttons over the board: As is, To be, Both next to each other, or Changes, over each other with what differs [marked](flowcharts.md#in-the-diagram). An edit in To be or Changes is part of the plan. An edit in As is changes an unmarked line in both versions. If an arrow has separate `-` and `+` lines, As is edits the `-` line even when both say the same thing.
- **Step through the changes** in Changes or Both with the arrows beside the count. The board selects each change in reading order and brings it into view. Pick a change yourself to continue from there. After the last one you return to the first. In Both, each change counts once. The board visits removals under As is and the rest under To be.
- **Edit them side by side**: in Both, each drawing is edited as the version it shows, so a shape you add under To be is marked `+`, and one you add under As is comes into both. A shape has one position for the two versions: move it in one drawing, and it moves in the other. A connection joins shapes of one version, and a selection is of one version too.
- **Take a change back**: select what changed and press the arrow in its bar.
- **Finish**: the menu at the end of the buttons copies the changes as Markdown, makes what is to be the flow, or drops the changes. Undo brings back the marks and the view you chose. Undo the first change too and you can still edit the plan.

Share and Export keep the view you look at. The files menu has an example to start from.

### Layout

A new flowchart is laid out for you. The first time you drag a shape or a service, the page writes a [`layout` block](flowcharts.md#layout) with the position of every shape, so the others stay where they are. Lay out again removes the block and the sizes of services. The button next to it does the same in the other direction, left to right or top to bottom. Comments stay in the document when a layout or a service goes away. The layout buttons are disabled while the text has errors, and while a service is folded in a flow with a `layout` block.

The button after the direction gives each service a [lane](flowcharts.md#lanes) of its own, and takes the lanes away again. While they are laid out for you, the dots at the sides of a shape add a step in the lane beside it, and a shape you put into an arrow between two lanes goes into the one under the pointer. When you drag a shape, the layout the page writes has the lanes too. Lay out again brings them back to how they were laid out for you.

If a layout you type or paste would put every shape out of sight, the board brings the drawing back into view. Pan or zoom while the editor updates and the board keeps your view.

A drag on the board, a change of direction, the lanes and a word in the text are steps in one Undo history. The Undo button in a message about an edit goes away when you edit again, undo, redo or open another file.

### Keeping and sharing

Flowcharts are kept in this browser, apart from the schemas. Press the flowchart's name, or [Flowchart](#erd-and-flowchart) next to it, to see all of them as cards, each with a small drawing, the one that changed last first. Press a card to open it, and use its buttons to rename, duplicate or delete it. Right after you delete one, Undo brings it back with its history, and so does Ctrl or Cmd + Z while the cards are open. A new one starts there too, empty or from an example. A copy starts with a history of its own.

Choose **Earlier versions** under the cards to see the open flowchart as it was, with a drawing and a time on each card, newest first. Press a card to restore its text, direction, lanes and view. Undo takes you back in one step. **Back to files** shows all the flowcharts again.

The browser keeps up to 20 snapshots per flowchart, at most one automatic snapshot per 30 seconds of editing. It also keeps a snapshot before you replace the source by pasting, lay the flow out again, finish a plan, switch files or restore an earlier version. If space runs short, the oldest snapshots go first. Opening a file starts a fresh Undo history.

Choose **Open a file** under the cards, or drop a `.flow` file on the cards or the board. You can also open a flowchart saved as plain text. Each file opens as a new flowchart in this browser. If you open several at once, the board shows the last one. A `.flow` file with errors opens so you can fix them.

Leaving the page or opening another file finishes what you are writing on a shape. If you see **Not saved** under or beside the file name, download the source before leaving. The browser keeps those edits only while the page is open. Keep a `.flow` backup of work you need.

Open the same file in two tabs and each follows what the other saves. If you edit both before they catch up, the first save keeps the original name. The other tab continues in a copy.

Share copies a link that carries the whole flowchart. Anyone with the link can read it. Opening it again reuses a file with the same source, direction, lanes, view and folded services, even if you renamed it. If none matches, the link starts a new file and leaves your edits in place.

**Copy reading link**, in the Export menu, copies a link that opens the flowchart without the editor and the tools to draw. A reader can choose As is, To be, Both or Changes, step through the changes, fold and open services, zoom, change the theme and export, but not change the flowchart. **Edit a copy** makes a file of their own to edit. The flowchart is kept beside their own files, and the same link opens it again. The link carries the whole source, comments and both versions of a plan included, and anyone with the link can read it. It can also be [part of a page](embedding.md#a-diagram-in-a-page).

**Copy image**, first in the Export menu, copies the drawing as it is shown, in the current theme, to paste into a chat or a document. If the browser does not allow it, save the PNG image instead. Copy SVG copies the plain drawing as SVG code: a chat shows it as text.

Export also saves a PNG, an SVG (plain, light or dark) or the source as a `.flow` file. [Plain SVG](svg.md#looks) has a transparent background and its ink follows the reader's system theme. A drawing shows folded services as the board does. Fix errors in the text before exporting a drawing. You can always download or copy the source.

### Keys on the board

Press `?` on the board or click **Keyboard shortcuts** next to Fit to see the keys. Press `?` again, press Esc or click outside to close the list. Phones hide the list.

| Keys | Action |
|---|---|
| 1 to 5 | Take a start, step, choice, store or end; the next click places it |
| 1 to 5, then Enter | Insert the chosen shape into the selected arrow |
| 6 | Take a service; drag to draw its area, or click for one of the usual size |
| V | Return to Select |
| N / Shift + N | Go to the next or previous change in Changes or Both |
| Shift + click | Add a shape to the selection or take it out |
| Shift + drag | Select shapes in an area |
| Tab | Add the next step after the selected shape |
| Shift + Tab | Focus the selection bar. Tab moves through its buttons, in Safari Option + Tab. Esc closes a menu first, then returns to the selection |
| Enter | Place a shape or service, start writing on the selection, open a folded service, or finish writing |
| Shift + Enter | While you write in a shape: start a new line |
| Arrow keys | Move the selected shapes or service; with Shift, farther; with Alt, go to the next shape instead |
| Delete or Backspace | Delete what is selected, a service with its shapes |
| Ctrl or Cmd + A | Select every shape |
| Ctrl or Cmd + D | Duplicate the selected shapes or service |
| Ctrl or Cmd + C | Copy the selection as `.flow` text |
| Ctrl or Cmd + X | Cut the selection |
| Ctrl or Cmd + V | Paste a flowchart from text |
| Ctrl or Cmd + Z | Undo; with Shift, redo |
| Esc | Stop what is under way, or clear the selection |
| Ctrl or Cmd + `\` | Hide or show the editor |
| Left or Right on the editor's edge | Resize the editor |
