# Embedding the viewer

`@jhzlo/resin/viewer` is the playground's diagram, for a page of your own: the canvas that pans, zooms and focuses, moves a card dragged by its header, with a dot grid under the cards, and the panels that describe a table, a service or a column. A page that embeds it shows a schema the way the playground does. It keeps its own controls and layout; the viewer tells it what was pressed.

To show one diagram in a page without code of your own, put [a link in a frame](#a-diagram-in-a-page).

It needs a browser. The language (`@jhzlo/resin`) does not, and a page that only compiles or draws to a file never loads the viewer.

```ts
import ELK from "elkjs/lib/elk.bundled.js";
import { compile, toSvg } from "@jhzlo/resin";
import { Canvas, tableDetails } from "@jhzlo/resin/viewer";
import "@jhzlo/resin/viewer.css";

const { model } = compile(source);
const panel = document.querySelector<HTMLElement>("#panel")!; // marked class="rz-details"

const canvas = new Canvas(document.querySelector<HTMLElement>("#diagram")!, {
  onTap(hit) {
    if (!model) return;
    if (hit.table && hit.header) {
      panel.replaceChildren(tableDetails(model, hit.table, (name) => canvas.reveal(name), () => {}, () => {}) ?? "");
      canvas.focusTable(hit.table);
    } else if (hit.table) canvas.focus?.table(hit.table);
    else canvas.focus?.clear();
  },
});
canvas.setLook(matchMedia("(prefers-color-scheme: dark)").matches);
canvas.setGrid(true);

if (model) canvas.show(await toSvg(model, new ELK(), { ...canvas.drawOptions(), columns: "all" }), true);
```

The element given to `Canvas` is the page's to size; the canvas fills it. Lay out a large schema in a Web Worker so the page stays responsive: `elkjs/lib/elk-api.js` takes a `workerUrl`, and anything with a `layout(graph)` method that returns a promise can be passed to `toSvg`.

## A diagram in a page

A page can also show an ERD or a flowchart without any code: a [reading link](playground.md#sharing-and-exporting) opens the playground without its editor, and an `iframe` puts it in the page. Copy it from the Export menu with Copy reading link:

```html
<iframe src="https://jhzlo.github.io/resin/playground/flow/#flow:..." title="Refund flow"
  allow="clipboard-write" style="width: 100%; height: 480px; border: 0"></iframe>
```

The whole drawing is fitted into the frame. A reader can zoom, step through the changes of a flowchart, fold its services and export the drawing, but not change what the page shows. `allow="clipboard-write"` lets them use Copy image and copy links from the frame. The drawing starts in the light or dark theme of the reader's system.

**Edit a copy** works in the frame too, but browsers keep what a frame stores apart from the playground's own page. To have the copy among their files, a reader opens the link in a tab of its own.

The link holds the diagram itself, so a change in the diagram needs a new link in the page. It also holds the whole source, which anyone who can open the page can read. A page with a content security policy has to allow the address in `frame-src`.

## Canvas

| Member | What it does |
|---|---|
| `new Canvas(viewport, options)` | Takes the element over (it gets the class `rz-viewer`) and puts the drawing in its `.rz-content` child, made when there is none. Options: `onTap(hit, x, y)` for a press that did not move, and `onView(animate)` after every pan or zoom |
| `setLook(dark)` | Light or dark: the color of the dot grid, and the look `drawOptions()` gives. Draw again after changing it |
| `drawOptions()` | The `look` and `stage` to pass to `toSvg`: `light` or `dark`, with `stage: false`. The canvas paints the board itself, its color from the drawing's `background` and the dot grid in CSS, so the SVG carries the cards and the connectors |
| `look()` | `light` or `dark`, the look a still drawing of what the canvas shows has (draw it with the default `stage: true` to export it) |
| `show(drawing, fit)` | Puts a `toSvg` result on the canvas, or a drawing it returned before, and fits it when `fit` is true. Returns the drawing as shown, which can be shown again later without drawing it anew, cards where they were moved included |
| `focus` | `table(name)`, `row(table, column)` and `clear()`: keep a table or a relation and fade the rest |
| `focusTable(name)`, `focusService(name)` | Focus a table, or its row where its service is folded; focus a service where it is one card |
| `reveal(name, covered, onlyIfCovered, animate)` | Brings a table to the middle of what is visible. `covered` is the width of a panel over the right edge |
| `revealElement(el, covered, animate)` | The same for any part of the drawing, unless it is already in plain view |
| `card(name)`, `row(table, column)`, `foldedRow(table)`, `serviceElement(name)` | Where things are drawn |
| `view` | The pan and zoom: `fit()`, `zoomBy(factor)`, `actualSize()`, `centerOn(x, y, covered)` and `scale` |
| `setGrid(on)`, `destroy()` | Shows or hides the dot grid (the class `is-grid` on the element); lets go of the element, its listeners and the drawing |

The dot grid follows the view: a dot sits at the drawing's origin and every 24 units after it, where a still drawing's own grid would be, and it glides with an animated pan or zoom. Zoomed far out, every fifth dot stays.

A drag that starts on a card's header moves the card instead of panning: its connectors are drawn again (`moveCard`, on the [library](library.md) page), and so are the service areas. `boxes` follows the cards. While a card moves, the viewport has the class `is-moving`. A drag anywhere else pans, and a press that does not move reports what it landed on.

A press reports `hit`: `table` (the card pressed, a folded service's card being `serviceCardId(service)`), `column` (the row pressed), `rowTable` (in a folded service's card, the table of the row), `service` (a folded service's card, or the label of a service's area) and `header` (the press was on a card's header or on an area's label). What it does is up to the page; the playground opens the table panel from a header, the column popover from a row, and the service panel from a service.

## Details

`tableDetails(model, table, open, pick, openService, options?)`, `serviceDetails(model, service, open, pick, openService)` and `columnDetails(model, table, column, open)` return the playground's panels as elements. On a small relation map each neighbor calls `open`. When the map needs more than six positions, the current table stays on the left. A scrollable list on the right supports search by table or column. Clicking a row pins its references below the map. The chevron on that row calls `open`.

Below the map are four tabs for its columns (key, name, type, description, one row height each, `?` after a nullable name), its indexes, its relations as cards (both tables and columns, `1 : 1` or `1 : N`, the constraint name) and its DDL in a code block with a copy button. Pressing a column calls `pick` and opens the column's own page in the panel: its full description, nullity, key, values, references and the indexes it is part of. `options.related(table)` adds "Show only these on the board" under the map, and `options.dialect` picks the database the DDL is written for (MySQL by default). A service's panel lists its tables and what it depends on and is used by; `columnDetails` gives one column's facts. They return `null` for a name the model does not have. `open`, `pick` and `openService` are called when a table name, a column or a service name in them is followed. The details color keys by kind: `--rz-k-pk` for a primary key, `--rz-fk` for a reference, `--rz-uk` for a unique key. Put them inside an element with the class `rz-details`.

## Parts of a row

`cardParts(hidden, toggle)` returns the control the playground uses to choose which parts of a row the cards show: one row of a card as a sample (`FK customer_id IX Customer bigint NULL`), in the card's type, colors and order, with the name of each part above it. Each part but the column's name is a button with `aria-pressed`; a part that is hidden fades. Pressing one calls `toggle` with the part (`keys`, `tags`, `descriptions`, `types`, `nulls` or `indexes`); keep the hidden parts, pass them to `toSvg` as `hide`, and build the control again.

```ts
import { CARD_PARTS, type CardPart } from "@jhzlo/resin";
import { cardParts } from "@jhzlo/resin/viewer";

const picker = document.querySelector("#parts")!;
let hide: CardPart[] = [];
const toggle = (part: CardPart) => {
  hide = CARD_PARTS.filter((p) => (p === part) !== hide.includes(p));
  picker.replaceChildren(cardParts(new Set(hide), toggle));
  // draw again with toSvg(model, elk, { ...options, hide })
};
picker.replaceChildren(cardParts(new Set(hide), toggle));
```

## Language

The panels are in English. `setLanguage("ko")` or `setLanguage("ja")` puts them, and the few words resin adds to a drawing, into Korean or Japanese from then on. Call it before you draw the first diagram; what is on the page already does not change. `LANGUAGES` lists the languages with the name each has for itself.

```ts
import { LANGUAGES, setLanguage } from "@jhzlo/resin/viewer";

const asked = navigator.language.split("-")[0];
if (asked in LANGUAGES) setLanguage(asked as keyof typeof LANGUAGES);
```

## Styles

`@jhzlo/resin/viewer.css` styles the canvas, the details and the parts of a row. It reads these custom properties, with light defaults; set them on `:root` or any ancestor, dark values included, to match the page:

| Property | Used for |
|---|---|
| `--rz-ink`, `--rz-muted`, `--rz-faint` | Text, from strongest to faintest |
| `--rz-rule`, `--rz-panel`, `--rz-code` | Rules between rows, the panel's background, chips |
| `--rz-accent`, `--rz-accent-soft`, `--rz-active-line` | Links and the picked row; rows under the pointer |
| `--rz-k-pk`, `--rz-fk`, `--rz-uk`, `--rz-warn` | In the details: `PK` and `NULL` (amber by default), `FK` and SQL keywords (blue), `UK` and SQL strings (green), a warning in the service panel |
| `--rz-k-fk` | The key label in the parts of a row (gray by default) |
| `--rz-stage` | Under the drawing until the first drawing brings its board's color |
| `--rz-font-body`, `--rz-font-mono` | The two typefaces |
