// What both playground pages have in their header, which the build puts into each: the menu for the
// language, and the top left corner. That is the way home, the two kinds of diagram with the files of
// each (kinds.ts), the name of the open file, and the button that brings the editor back.

import { LANGUAGES } from "../src/language.ts";
import { ICONS, svg } from "./flow/icons.ts";

type Kind = "erd" | "flow";

/** The button next to the theme's, with the menu language.ts wires. A language has the same name in every language */
export const LANGUAGE_MENU = `<span class="menu-wrap"><button type="button" class="btn ghost icon" id="language" aria-label="Language" title="Language" aria-haspopup="menu" aria-expanded="false" aria-controls="language-menu">${svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5Z"/>')}</button><div class="menu menu-right" id="language-menu" role="menu" aria-label="Language" hidden>
  ${Object.entries(LANGUAGES).map(([language, name]) => `<button type="button" role="menuitemradio" lang="${language}" aria-checked="false"><span class="menu-title">${name}</span>${ICONS.check}</button>`).join("\n  ")}
</div></span>`;

const PLUS = svg('<path d="M12 5.5v13M5.5 12h13"/>');

interface Side {
  name: string;
  label: string;
  icon: string;
  /** The page, from the one for ERDs */
  path: string;
  files: string;
  fresh: string;
  /** Each with the id of its button */
  examples: readonly (readonly [id: string, label: string])[];
}
const SIDES: Record<Kind, Side> = {
  erd: {
    name: "ERD",
    label: "ERD",
    icon: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.8h17M10 9.8v9.7"/>'),
    path: "",
    files: "Documents",
    fresh: "New document",
    examples: [["new-orders", "Orders"], ["new-shop", "Shop <small>With services</small>"]],
  },
  flow: {
    name: "Flowchart",
    label: 'Flow<span class="long">chart</span>',
    icon: svg('<rect x="3" y="3.5" width="8" height="6" rx="1.8"/><path d="M7 9.5v4.2a2 2 0 0 0 2 2h2.3"/><path d="m16.2 10.8 4.9 4.9-4.9 4.9-4.9-4.9Z"/>'),
    path: "flow/",
    files: "Flowcharts",
    fresh: "New flowchart",
    examples: [["new-example", "Checkout <small>One flow</small>"], ["new-plan", "Refund <small>As is and to be</small>"]],
  },
};
const KINDS = Object.keys(SIDES) as Kind[];

export function header(here: Kind): string {
  const root = here === "erd" ? "./" : "../";
  const own = SIDES[here];
  const tab = (kind: Kind) => `${SIDES[kind].icon}<span${kind === here ? "" : ' class="away"'}>${SIDES[kind].label}</span>`;
  const current = ' aria-current="page" aria-haspopup="dialog" aria-expanded="false" aria-controls="files-menu"';
  const files = (kind: Kind) => {
    const { path, files, fresh, examples } = SIDES[kind];
    const mine = kind === here;
    const pick = kind === "flow" ? "Open a .flow or plain text file" : "Open an .erd or .sql file";
    // On the other page the same is a link to the page that has the button
    const start = (id: string, inner: string, attributes = "") => (mine ? `<button type="button" id="${id}"${attributes}>${inner}</button>` : `<a href="${root}${path}#start:${id}"${attributes}>${inner}</a>`);
    return `<div class="files" id="${mine ? "files-menu" : "other-files"}" role="dialog" aria-label="${files}" tabindex="-1" hidden>
      ${mine && kind === "flow" ? `<div class="examples history-bar" hidden>
        <span class="files-more"><button type="button" id="back-to-files">${svg('<path d="m15 6-6 6 6 6"/>')}Back to files</button></span>
        <span id="history-title"></span>
      </div>` : ""}
      <ul class="cards">
        <li class="card">${start("new-file", `<span class="pic">${PLUS}</span>`, ` class="card-open" aria-labelledby="new-${kind}"`)}<span class="card-name" id="new-${kind}">${fresh}</span></li>
      </ul>
      <div class="examples">
        <span>Start from an example</span>
        ${examples.map(([id, label]) => start(id, `<span class="pic"></span><span>${label}</span>`)).join("\n        ")}
        ${mine ? `<span class="files-more">
          <button type="button" id="open-file" title="${pick}, or drop it here">${svg('<path d="M3.5 18V6.5a2 2 0 0 1 2-2h3.6l2.2 2.5h7.2a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>')}Open a file</button>
          <button type="button" id="open-history" title="Go back to an earlier version of the open ${kind === "flow" ? "flowchart" : "document"}">${svg('<path d="M4 5v5h5"/><path d="M4.6 10A8 8 0 1 1 4 13.5M12 8v4.5l3 1.8"/>')}Earlier versions</button>
        </span>
        <input type="file" id="file-pick" ${kind === "flow" ? 'multiple accept=".flow,text/plain"' : 'accept=".erd,.sql,text/plain"'} aria-label="${pick}" hidden>` : ""}
      </div>
    </div>`;
  };
  return `<div class="corner-group corner-left">
  <div class="corner corner-home"><a class="brand" href="${root}../" aria-label="resin home">%MARK%resin</a></div>
  <div class="hub">
    <nav class="kinds" aria-label="Kind of diagram">
      ${KINDS.map((kind) => `<a href="${root}${SIDES[kind].path}" aria-label="${SIDES[kind].name}" title="${kind === here ? own.files : SIDES[kind].name}" draggable="false"${kind === here ? current : ""}>${tab(kind)}</a>`).join("")}
      <span class="kinds-ink" aria-hidden="true">${KINDS.map((kind) => `<span>${tab(kind)}</span>`).join("")}</span>
    </nav>
    <div class="hub-box">${KINDS.map(files).join("\n    ")}</div>
  </div>
  <script>try{const k=JSON.parse(sessionStorage.getItem("resin.kinds"));if(k){const h=document.querySelector(".hub");h.style.cssText=k.look;h.classList.add("is-live")}}catch{}</script>
  <div class="corner corner-file"><button type="button" class="btn doc-pick" id="workspace-open" aria-label="${own.files}" title="${own.files} (double-click to rename, or press F2)" aria-keyshortcuts="F2" aria-haspopup="dialog" aria-expanded="false" aria-controls="files-menu"><span id="document-name">Untitled</span><small><i aria-hidden="true"></i><span id="save-status">Saved locally</span></small>${svg('<path d="m6 9 6 6 6-6"/>', "chev")}</button><button type="button" class="btn" id="edit-copy" hidden>Edit a copy</button></div>
  <div class="corner corner-edit"><button type="button" class="btn icon" id="editor-show" aria-label="Show the editor" title="Show the editor (Ctrl or Cmd + \\)" hidden>${svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M13.5 10l2 2-2 2"/>')}</button></div>
  </div>`;
}
