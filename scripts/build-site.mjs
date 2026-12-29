// Builds the whole site into site/, for GitHub Pages:
//   site/index.html            the landing page
//   site/docs/...              the docs, one page per file in docs/guide/, with every example drawn by resin,
//                              and the file itself, for the links in llms.txt
//   site/playground/index.html the playground, one self-contained page
//   site/assets/               the landing's and the docs' styles and scripts
//   site/llms.txt              both languages on one page, as a prompt for an AI chat
// An example that does not compile, or compiles with a warning, fails the build: the docs show only
// what resin really accepts.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import ELK from "elkjs";
import { build } from "esbuild";
import { Marked } from "marked";
import { header } from "../playground/header.ts";
import { encode, pack } from "../playground/share.ts";
import { compileFlow, toFlowSvg } from "../src/flow/index.ts";
import { compile, formatDiagnostic, toSvg } from "../src/index.ts";
import { highlightResin } from "../website/highlight.ts";

const SITE = "https://jhzlo.github.io/resin/";
const REPO = "https://github.com/JHZLO/resin";
const elk = new ELK();

/** The docs' table of contents: groups of [file name in docs/guide, title] */
const NAV = [
  ["Getting started", [["introduction", "Introduction"], ["quick-start", "Quick start"], ["playground", "Playground"], ["sql", "Importing SQL"], ["agent-skills", "Agent skills"]]],
  [
    "Language",
    [
      ["tables", "Tables"],
      ["columns", "Columns and types"],
      ["nullability", "Nullability"],
      ["keys", "Keys"],
      ["references", "References"],
      ["indexes", "Indexes"],
      ["enums-and-encryption", "Enums and encryption"],
      ["constraints", "Table constraints"],
      ["external-tables", "External tables"],
      ["services", "Services"],
      ["audit", "Audit tables"],
      ["names", "Names and comments"],
      ["flowcharts", "Flowcharts"],
    ],
  ],
  ["Outputs", [["svg", "SVG"], ["generating-sql", "Generating SQL"], ["diff", "Comparing versions"], ["formatting", "Formatting"], ["cli", "Command line"], ["library", "Library"], ["embedding", "Embedding the viewer"]]],
  ["Reference", [["grammar", "Grammar"], ["diagnostics", "Diagnostics"], ["lint", "Lint"], ["migrating", "Migrating"]]],
];
const PAGES = NAV.flatMap(([group, pages]) => pages.map(([slug, title]) => ({ group, slug, title })));
/** Where a page lives, from the site's root */
const pathOf = (slug) => (slug === "introduction" ? "docs/" : `docs/${slug}/`);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");

// ---- icons and shared pieces ----

const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/><path d="m13.5 10 2.5 2-2.5 2"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M8 7h8M8 11h6"/></svg>',
  github:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>',
  tip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z"/></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17v.01"/></svg>',
};
const THEME_BUTTON = `<button type="button" class="nav-link icon" id="theme" data-mode="auto" aria-label="Theme: auto" title="Theme: auto">
<svg class="i i-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor" stroke="none"/></svg>
<svg class="i i-light" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>
<svg class="i i-dark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>
</button>`;
/** The logo: one SVG file, website/brand/mark.svg. Pages link it as their icon and inline it in the header */
const MARK_FILE = await readFile("website/brand/mark.svg", "utf8");
const MARK = MARK_FILE.replace(/<title>[^<]*<\/title>\s*/, "")
  .replace(/<!--[\s\S]*?-->\s*/g, "")
  .replace(/ width="64" height="64"/, "")
  .replace("<svg ", '<svg aria-hidden="true" focusable="false" ')
  .replace(/>\s+</g, "><")
  .trim();

/**
 * What a chat or a feed shows for a link to a page of the site: website/brand/social.png with the title and description.
 * No og:url: a shared document is in the part of its link after the #, which an address written here would leave out.
 */
const social = (title, description) => `<meta property="og:type" content="website">
<meta property="og:site_name" content="resin">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}assets/social.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="resin: ERDs and flowcharts, written as text. Two tables joined by a key, and a payment as a flowchart.">
<meta name="twitter:card" content="summary_large_image">`;

function head(root, title, description) {
  return `<!doctype html>
<html lang="en" data-root="${root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${social(title, description)}
<meta name="color-scheme" content="dark light">
<link rel="icon" type="image/svg+xml" href="${root}assets/mark.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="${root}assets/site.css">
<script>try{var t=localStorage.getItem("resin.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>`;
}

function siteHead(root, current, docs) {
  const link = (href, label, icon, here) =>
    `<a class="nav-link" href="${href}"${here ? ' aria-current="page"' : ""}>${icon}<span class="label">${label}</span></a>`;
  return `<header class="site-head">
${docs ? `<button type="button" class="nav-link icon menu-btn" aria-label="Menu">${ICON.menu}</button>` : ""}
<a class="logo" href="${root}" aria-label="resin home">${MARK}<span>resin</span>${docs ? "<small>docs</small>" : ""}</a>
<nav class="nav-links">
${link(`${root}docs/`, "Docs", ICON.book, current === "docs")}
${link(`${root}playground/`, "Playground", ICON.play, false)}
${THEME_BUTTON}
<a class="nav-link star" href="${REPO}" target="_blank" rel="noopener" aria-label="Star resin on GitHub" title="Star resin on GitHub">${ICON.github}<span class="star-label">${ICON.star}<span class="label">Star</span></span><span class="star-count" data-stars hidden></span></a>
</nav>
</header>`;
}

// ---- examples: drawn by resin, in both themes ----

/** The kinds of document a fenced block can hold, by its tag. `playground` is the page and link that opens it there */
const LANGUAGES = {
  erd: {
    file: "schema.erd",
    compile,
    draw: (model, look) => toSvg(model, elk, { look, standalone: true }),
    playground: async (code) => `playground/${await encode({ code, columns: "all", audit: "collapse", edges: "angular" })}`,
    highlight: (code) => highlightResin(code),
  },
  flow: {
    file: "chart.flow",
    compile: compileFlow,
    draw: (model, look, { direction, lanes, view }) => toFlowSvg(model, elk, { look, direction, lanes, view, standalone: true }),
    playground: async (code, { file, direction, lanes, view }) => `playground/flow/#flow:${await pack({ v: 1, title: file.replace(/\.flow$/, ""), source: code, direction, lanes, view })}`,
    highlight: (code) => highlightResin(code, true),
  },
};
const languageOf = (info) => LANGUAGES[/^(erd|flow)\b/.exec(info ?? "")?.[1]];

let figures = 0;
async function drawExample(language, code, info, where) {
  const result = language.compile(code);
  if (result.diagnostics.length) {
    const report = result.diagnostics.map((d) => formatDiagnostic(d, code, where)).join("\n\n");
    throw new Error(`an example in ${where} does not compile cleanly:\n\n${report}`);
  }
  const hash = createHash("sha1").update(code + (info.direction ?? "") + (info.lanes ? "lanes" : "") + (info.view ?? "")).digest("hex").slice(0, 10);
  for (const look of ["dark", "light"]) {
    const { svg } = await language.draw(result.model, look, info);
    await writeFile(`site/docs/figures/${hash}.${look}.svg`, svg + "\n");
    figures++;
  }
  return { hash, playground: await language.playground(code, info) };
}

/** `erd example file=orders.erd "A caption"`: the file name and the caption, both optional. A `flow
 *  example` can also say `direction=down`, `lanes=on` and `view=both` */
function parseInfo(info, language) {
  const file = /\bfile=(\S+)/.exec(info)?.[1] ?? language.file;
  const caption = /"([^"]*)"/.exec(info)?.[1] ?? "";
  const direction = /\bdirection=(right|down)\b/.exec(info)?.[1];
  const lanes = /\blanes=on\b/.test(info) || undefined;
  const view = /\bview=(as-is|to-be|both|changes)\b/.exec(info)?.[1];
  return { file, caption, direction, lanes, view };
}

// ---- the prompt for an AI chat ----

/** What a skill says under a heading: the prompt teaches the languages in the same words */
async function skillSection(name, heading) {
  const source = await readFile(`skills/${name}/SKILL.md`, "utf8");
  const text = source.split(`\n${heading}\n`)[1]?.split(/^## /m)[0].trim();
  if (!text) throw new Error(`skills/${name}/SKILL.md has nothing under "${heading}"`);
  return text;
}

let PROMPT = await readFile("website/llms.md", "utf8");
for (const [placeholder, text] of Object.entries({
  "%ERD%": await skillSection("resin-erd", "### The language"),
  "%FLOW%": await skillSection("resin-flow", "## 3. Write the document"),
  "%DOCS%": PAGES.map(({ slug, title }) => `- [${title}](${SITE}docs/${slug}.md)`).join("\n"),
})) {
  if (!PROMPT.includes(placeholder)) throw new Error(`website/llms.md has no ${placeholder} placeholder`);
  PROMPT = PROMPT.replace(placeholder, () => text);
}

// ---- one docs page ----

async function renderPage(page, index) {
  const source = await readFile(`docs/guide/${page.slug}.md`, "utf8");
  const where = `docs/guide/${page.slug}.md`;
  const root = page.slug === "introduction" ? "../" : "../../";
  const examples = {};
  const marked = new Marked({ gfm: true });
  const tokens = marked.lexer(source);

  // Draw every example first (drawing is asynchronous, rendering is not)
  let n = 0;
  const walk = async (list) => {
    for (const t of list) {
      const language = t.type === "code" && languageOf(t.lang);
      if (language) {
        const info = t.lang;
        if (/\bexample\b/.test(info)) {
          const said = parseInfo(info, language);
          const { file, caption } = said;
          const drawn = await drawExample(language, t.text, said, where);
          const id = `ex-${++n}`;
          examples[id] = {
            file,
            code: t.text,
            html: language.highlight(t.text),
            dark: `${root}docs/figures/${drawn.hash}.dark.svg`,
            light: `${root}docs/figures/${drawn.hash}.light.svg`,
            href: `${root}${drawn.playground}`,
            caption,
          };
          t.example = id;
        } else if (!/\binvalid\b/.test(info)) {
          // A plain snippet may show a warning, but not an error, unless it is marked `invalid`
          const errors = language.compile(t.text).diagnostics.filter((d) => d.severity === "error");
          if (errors.length) throw new Error(`a snippet in ${where} does not compile (mark it \`invalid\` if it should not):\n\n${errors.map((d) => formatDiagnostic(d, t.text, where)).join("\n\n")}`);
        }
      }
      if (t.tokens) await walk(t.tokens);
      if (t.items) await walk(t.items);
    }
  };
  await walk(tokens);

  marked.use({
    renderer: {
      code(token) {
        const info = token.lang ?? "";
        if (token.example) {
          const ex = examples[token.example];
          const alt = esc(ex.caption || `The diagram resin draws for ${ex.file}`);
          return `<div class="block glass ex"><div class="block-bar"><span>${esc(ex.file)}</span><span class="sp"></span><button type="button" class="mini-btn" data-copy="${token.example}">${ICON.copy}<span>Copy</span></button><a class="mini-btn" href="${ex.href}">${ICON.play}Open in playground</a></div><pre class="code">${ex.html}</pre><div class="block-fig"><img class="fig on-dark" src="${ex.dark}" alt="${alt}" loading="lazy"><img class="fig on-light" src="${ex.light}" alt="${alt}" loading="lazy"></div></div>\n`;
        }
        const language = languageOf(info);
        if (language) return `<div class="block glass"><pre class="code">${language.highlight(token.text)}</pre></div>\n`;
        // On GitHub this block holds the address of the prompt. Here it is the prompt itself
        if (/\bfile=llms\.txt\b/.test(info)) return `<div class="block glass prompt"><div class="block-bar"><span>llms.txt</span><span class="sp"></span><button type="button" class="mini-btn" data-copy>${ICON.copy}<span>Copy</span></button></div><pre class="code" role="region" tabindex="0" aria-label="The prompt">${esc(PROMPT)}</pre></div>\n`;
        return `<div class="block glass"><pre class="code">${esc(token.text)}</pre></div>\n`;
      },
      heading(token) {
        const text = this.parser.parseInline(token.tokens);
        if (token.depth === 1) return "";
        const id = slugify(token.text);
        return `<h${token.depth} id="${id}">${text}<a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a></h${token.depth}>\n`;
      },
      blockquote(token) {
        const body = this.parser.parse(token.tokens);
        const m = /^<p>\[!(NOTE|TIP|WARNING)\]\s*/.exec(body);
        if (!m) return `<blockquote>${body}</blockquote>\n`;
        const kind = m[1].toLowerCase();
        const label = { note: "Note", tip: "Tip", warning: "Watch out" }[kind];
        return `<div class="callout ${kind}">${ICON[kind]}<div><b>${label}</b>${body.replace(m[0], "<p>")}</div></div>\n`;
      },
      link(token) {
        let href = token.href;
        const text = this.parser.parseInline(token.tokens);
        if (href.startsWith(SITE)) href = root + href.slice(SITE.length);
        const md = /^([a-z0-9-]+)\.md(#.*)?$/.exec(href);
        if (md) {
          if (!PAGES.some((p) => p.slug === md[1])) throw new Error(`${where}: link to a page that does not exist: ${href}`);
          href = root + pathOf(md[1]) + (md[2] ?? "");
        }
        const external = /^https?:/.test(href);
        return `<a href="${esc(href)}"${external ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`;
      },
    },
  });

  // The title, the lead, then one section per h2: the example beside the text follows these sections
  const h1 = tokens.find((t) => t.type === "heading" && t.depth === 1);
  if (!h1 || h1.text !== page.title) throw new Error(`${where}: the page must start with "# ${page.title}"`);
  const rest = tokens.slice(tokens.indexOf(h1) + 1);
  const leadAt = rest.findIndex((t) => t.type !== "space");
  const lead = rest[leadAt]?.type === "paragraph" ? rest.splice(leadAt, 1)[0] : null;
  const chunks = [{ heading: null, tokens: [] }];
  for (const t of rest) {
    if (t.type === "heading" && t.depth === 2) chunks.push({ heading: t, tokens: [t] });
    else chunks.at(-1).tokens.push(t);
  }
  const firstExample = Object.keys(examples)[0] ?? null;
  let current = firstExample;
  const exampleIn = (list) => {
    for (const t of list) {
      if (t.example) return t.example;
      const inner = t.tokens ? exampleIn(t.tokens) : null;
      if (inner) return inner;
    }
    return null;
  };
  const sections = chunks
    .filter((c) => c.tokens.some((t) => t.type !== "space"))
    .map((c) => {
      current = exampleIn(c.tokens) ?? current;
      const id = c.heading ? slugify(c.heading.text) : "overview";
      const list = Object.assign(c.tokens, { links: tokens.links });
      const html = marked.parser(list).replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, "</table></div>");
      return `<section id="${id}"${current ? ` data-example="${current}"` : ""}>\n${html}</section>`;
    });

  const at = PAGES.indexOf(page);
  const prev = PAGES[at - 1];
  const next = PAGES[at + 1];
  const pager = `<nav class="pager" aria-label="Pages">${prev ? `<a class="glass" href="${root}${pathOf(prev.slug)}"><small>Previous</small><b>${esc(prev.title)}</b></a>` : ""}${next ? `<a class="glass next" href="${root}${pathOf(next.slug)}"><small>Next</small><b>${esc(next.title)}</b></a>` : ""}</nav>`;

  const side = NAV.map(
    ([group, pages]) =>
      `<div class="side-group"><h4>${group}</h4><div class="side-links">${pages.map(([slug, title]) => `<a class="side-link" href="${root}${pathOf(slug)}"${slug === page.slug ? ' aria-current="page"' : ""}>${esc(title)}</a>`).join("")}</div></div>`,
  ).join("");

  const first = firstExample ? examples[firstExample] : null;
  const panel = first
    ? `<aside class="example glass" aria-label="Example" data-id="${firstExample}">
<div class="block-bar"><span class="ex-file">${esc(first.file)}</span><span class="sp"></span>
<button type="button" class="mini-btn ex-copy" data-copy="${firstExample}" aria-label="Copy">${ICON.copy}<span>Copy</span></button><a class="mini-btn ex-open" href="${first.href}">${ICON.play}Open</a></div>
<div class="example-body"><pre class="code ex-code">${first.html}</pre><div class="block-fig ex-diagram"><img class="fig on-dark" src="${first.dark}" alt="The diagram resin draws for this example"><img class="fig on-light" src="${first.light}" alt="The diagram resin draws for this example"></div><p class="example-cap">${esc(first.caption)}</p></div>
</aside>`
    : "";

  const leadHtml = lead ? marked.parser(Object.assign([lead], { links: tokens.links })).replace(/^<p>/, '<p class="page-lead">') : "";
  const description = lead ? lead.text.replace(/[`*_[\]]/g, "").replace(/\([^)]*\)/g, "").replace(/^(?=.{161})(.{0,157})\s.*$/s, "$1...") : page.title;
  const html = `${head(root, `${page.title} - resin docs`, description)}
</head>
<body>
<div id="stage"></div>
<div class="page docs">
${siteHead(root, "docs", true)}
<div class="docs-grid">
<nav class="docs-side" aria-label="Docs">
<div class="search" role="search">${ICON.search}<input type="search" placeholder="Search the docs" aria-label="Search the docs" autocomplete="off"><kbd>/</kbd></div>
<ul class="search-results glass" hidden></ul>
${side}
</nav>
<main class="docs-main${first ? "" : " no-examples"}">
<article class="article">
<p class="crumbs"><span>${esc(page.group)}</span><span>${esc(page.title)}</span></p>
<h1>${esc(page.title)}</h1>
${leadHtml}
${sections.join("\n")}
${pager}
<div class="page-meta"><a href="${REPO}/edit/main/docs/guide/${page.slug}.md" target="_blank" rel="noopener">Edit this page on GitHub</a><span>${page.slug === "flowcharts" ? "Flowchart grammar v0.1" : "Grammar v0.2"}</span></div>
</article>
${panel}
</main>
</div>
</div>
<script type="application/json" id="examples">${JSON.stringify(examples).replace(/</g, "\\u003c")}</script>
<script src="${root}assets/site.js" defer></script>
</body>
</html>
`;
  await mkdir(`site/${pathOf(page.slug)}`, { recursive: true });
  await writeFile(`site/${pathOf(page.slug)}index.html`, html);
  await writeFile(`site/docs/${page.slug}.md`, source);

  index.push({ title: page.title, heading: null, url: pathOf(page.slug) });
  for (const c of chunks) if (c.heading) index.push({ title: page.title, heading: c.heading.text.replace(/`/g, ""), url: `${pathOf(page.slug)}#${slugify(c.heading.text)}` });
}

// ---- the landing page ----

/** The version before this line, from the git tags, for the version roll; null without tags (a shallow clone) */
function previousLine(version) {
  try {
    const line = version.split(".").slice(0, 2).join(".");
    const tags = execFileSync("git", ["tag", "--list", "v*", "--sort=-v:refname"], { encoding: "utf8" }).split("\n");
    const older = tags.map((t) => t.trim().slice(1)).find((v) => /^\d+\.\d+\.\d+$/.test(v) && !v.startsWith(`${line}.`));
    return older ?? null;
  } catch {
    return null;
  }
}

async function renderLanding() {
  const code = await readFile("examples/order.erd", "utf8");
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  const from = previousLine(version);
  const lead = "Name your tables or your steps in a few readable lines. resin checks them and draws every key and every arrow to where it leads.";
  const description =
    "resin is a small language for entity-relationship diagrams and flowcharts. Keys, references and nullability are syntax, and so are steps, questions and what changes from as is to to be: resin checks them as you type and draws the diagram.";
  const terminal = ["npx resin order.erd > order.svg", "npx resin refund.flow > refund.svg", "npx resin order.erd --to-sql postgres", "npx resin schema.sql --from-sql"];
  const refund = await readFile("examples/refund.svg", "utf8");
  // Its size keeps its place on the page until it has loaded
  const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(refund);
  // The lines of examples/refund.flow that the picture under them marks on the right
  const change = highlightResin('- step  pay    "Transfer it by hand"\n+ step  pay    "Refund the card"\n\n- pay -> done  "in 5 days"\n+ pay -> done  "the same day"', true);
  const card = (ico, title, text, more) =>
    `<article class="card" tabindex="0" aria-expanded="false"><span class="chev" aria-hidden="true">&#8964;</span><div class="ico" aria-hidden="true">${ico}</div><h3>${title}</h3><p>${text}</p><div class="more"><pre class="code">${more}</pre></div></article>`;
  const title = "resin: ERDs and flowcharts, written as text";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${esc(description)}">
${social(title, description)}
<meta name="color-scheme" content="dark">
<link rel="icon" type="image/svg+xml" href="assets/mark.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="assets/landing.css">
<script>if(location.hash.indexOf("#erd:")===0)location.replace("playground/"+location.hash)</script>
</head>
<body>
<nav class="nav"><a class="brand" href="./" aria-label="resin home">${MARK}resin</a><div class="links" id="links"><span class="hover-pill" id="hp"></span><a href="docs/">Docs</a><a href="playground/">Playground</a><a class="changelog" href="${REPO}/blob/main/CHANGELOG.md" target="_blank" rel="noopener">Changelog</a><a class="gh" href="${REPO}" target="_blank" rel="noopener">${ICON.github}GitHub</a></div></nav>
<main>
<section class="hero">
<span class="pill"><b>v<span class="roll" id="ver"${from ? ` data-from="${esc(from)}"` : ""}>${esc(version)}</span></b> Now with flowcharts</span>
<h1 id="h1"><span class="w">ERDs</span> <span class="w">and</span> <span class="w">flowcharts,</span> <span class="w amber">written</span> <span class="w amber">as</span> <span class="w amber">text</span></h1>
<p id="lede">${lead}</p>
<div class="cta" id="cta"><a class="btn primary" href="playground/">Open the playground</a>
<span class="install"><span aria-hidden="true">$</span><b>npm i @jhzlo/resin</b><button type="button" class="cbtn" id="copy" data-text="npm i @jhzlo/resin" aria-label="Copy the install command"><span class="ic"><svg id="ic-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg><svg id="ic-ok" viewBox="0 0 24 24" fill="none" stroke="var(--uk)" stroke-width="2.4" style="opacity:0" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg></span><span class="lbl"><span id="lbl-in">Copy<br>Copied</span></span></button></span></div>
</section>
<div class="band"><div class="stage"><div class="frame" id="frame"><div class="loading">Loading the playground</div><iframe id="pg" data-src="playground/" title="resin playground"></iframe><div class="progress"><i id="prog"></i></div><div class="shield"></div><svg class="cursor" id="cur" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#111" stroke-width="1.2" stroke-linejoin="round"/></svg><div class="chip"><span class="dot"></span><span id="chip-t">Demo</span><button type="button" id="replay">Replay</button><button type="button" id="mine">Try it yourself</button></div><div class="cover"><button type="button" class="try" id="try"><i></i>Click to try it live</button></div></div></div>
<div class="seg" id="seg" role="tablist" aria-label="Demos"><span class="knob" id="knob"></span><button type="button" role="tab" aria-selected="true" data-cap="Your turn: edit the schema, drag the cards, open a table.">Try it</button><button type="button" role="tab" aria-selected="false" data-cap="Watch: write a flow, then change it and see as is and to be." data-demo="flow">Flowchart</button><button type="button" role="tab" aria-selected="false" data-cap="Watch: paste CREATE TABLE and resin turns it into a schema." data-demo="import">Import DDL</button><button type="button" role="tab" aria-selected="false" data-cap="Watch: focus on a table and follow what it references." data-demo="explore">Explore</button><button type="button" role="tab" aria-selected="false" data-cap="Watch: compare with an older version and see what changed." data-demo="compare">Compare</button></div>
<div class="seg-cap" id="cap" aria-live="polite">Your turn: edit the schema, drag the cards, open a table.</div></div>
<section class="feat" id="feat">
${card("DDL", "Paste DDL, get a diagram", "Import CREATE TABLE from DataGrip or any tool.", '<span class="c">$</span> npx resin schema.sql --from-sql')}
${card("~&gt;", "Logical references", "Relations the database never declared, drawn apart from real keys.", 'user_id  <span class="t">bigint</span>  <span class="m">~&gt;</span> users')}
${card("&#916;", "Compare versions", "Tables added, removed or changed between two schemas.", "Playground: Compare, paste the older version")}
</section>
<section class="split"><div><h2>The flow around<br>the tables</h2><p>A <code>.flow</code> file names the steps and says which leads to which. Mark a line with <code>-</code> or <code>+</code> and one file holds the process as is and to be, with what changes marked in the drawing.</p><a class="btn" href="playground/flow/">Draw a flowchart</a></div>
<pre class="code">${change}</pre>
<div class="board"><img src="assets/refund.svg" width="${width}" height="${height}" alt="A refund as a flowchart, with what changes marked: copying the mail over and waiting for the manager are gone, and the card is refunded the same day" loading="lazy"></div></section>
<section class="split" id="split">
<div><h2>One file,<br>many outputs</h2><p>A <code>.erd</code> file becomes an SVG, SQL for five databases or a live viewer in your own page. A <code>.flow</code> file becomes an SVG of either version, or of what changes.</p><a class="btn" href="docs/">Read the docs</a></div>
<pre class="code term" id="term" data-lines="${esc(JSON.stringify(terminal))}" aria-label="${esc(terminal.join("; "))}"></pre>
</section>
<section class="big"><h2>Start with what you have</h2><a class="btn primary" href="playground/">Paste your DDL</a><a class="btn" href="playground/flow/">Draw a flowchart</a><button type="button" class="btn" id="prompt-copy">Copy a prompt for your AI</button></section>
</main>
<footer class="foot"><span>resin ${esc(version)}</span><span>MIT</span><a href="docs/">Docs</a><a href="${REPO}" target="_blank" rel="noopener">GitHub</a></footer>
<script type="application/json" id="order-erd">${JSON.stringify(code).replace(/</g, "\\u003c")}</script>
<script type="application/json" id="prompt">${JSON.stringify(PROMPT).replace(/</g, "\\u003c")}</script>
<script src="assets/landing.js" defer></script>
</body>
</html>
`;
  await writeFile("site/index.html", html);
  await writeFile("site/assets/refund.svg", refund);
}

// ---- the playground: a self-contained page for schemas, and one for flowcharts ----

async function renderPlayground() {
  const [worker, viewerCss, tokens, headerCss, edgeCss, galleryCss, flowCss] = await Promise.all(["node_modules/elkjs/lib/elk-worker.min.js", "viewer/viewer.css", "playground/tokens.css", "playground/header.css", "playground/edge.css", "playground/gallery.css", "playground/flow/flow.css"].map((path) => readFile(path, "utf8")));
  const analysis = await build({ entryPoints: ["playground/analysis-worker.ts"], bundle: true, format: "iife", minify: true, target: "es2022", write: false });
  const page = async (folder, styles) => {
    const result = await build({
      entryPoints: [`playground/${folder}main.ts`],
      define: { __RESIN_WORKER__: JSON.stringify(worker), __RESIN_ANALYSIS_WORKER__: JSON.stringify(analysis.outputFiles[0].text) },
      bundle: true,
      format: "iife",
      minify: true,
      target: "es2022",
      write: false,
      loader: { ".erd": "text", ".flow": "text" },
      legalComments: "none",
      banner: { js: "/*! resin playground | MIT | includes CodeMirror (MIT) and elkjs (EPL-2.0) */" },
    });
    const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
    let html = await readFile(`playground/${folder}index.html`, "utf8");
    const [, title, description] = /<title>(.*?)<\/title>\s*<meta name="description" content="(.*?)">/.exec(html);
    // The page stays self-contained: its icon is the mark as a data URL
    const parts = { "<!--SOCIAL-->": social(title, description), "<!--HEADER-->": header(folder ? "flow" : "erd"), "/*TOKENS*/": tokens, "/*HEADER-CSS*/": headerCss, "/*EDGE-CSS*/": edgeCss, "/*GALLERY-CSS*/": galleryCss, ...styles, "%MARK%": MARK, "%FAVICON%": "data:image/svg+xml," + encodeURIComponent(MARK_FILE), "<!--APP-->": `<script>${script}</script>` };
    for (const [placeholder, text] of Object.entries(parts)) {
      if (!html.includes(placeholder)) throw new Error(`playground/${folder}index.html has no ${placeholder} placeholder`);
      html = html.replace(placeholder, () => text);
    }
    await mkdir(`site/playground/${folder}`, { recursive: true });
    await writeFile(`site/playground/${folder}index.html`, html);
    return html.length;
  };
  // The canvas and the details are styled by the same sheet a page embedding @jhzlo/resin/viewer imports
  return Promise.all([page("", { "<!--VIEWER-CSS-->": `<style>\n${viewerCss}</style>` }), page("flow/", { "/*FLOW-CSS*/": flowCss })]);
}

// ---- assets ----

async function renderAssets() {
  const result = await build({
    entryPoints: ["website/site.ts"],
    bundle: true,
    format: "iife",
    minify: true,
    target: "es2022",
    write: false,
    legalComments: "none",
  });
  await writeFile("site/assets/site.js", result.outputFiles[0].text);
  await writeFile("site/assets/site.css", await readFile("website/site.css", "utf8"));
  const landing = await build({ entryPoints: ["website/landing.ts"], bundle: true, format: "iife", minify: true, target: "es2022", write: false, legalComments: "none" });
  await writeFile("site/assets/landing.js", landing.outputFiles[0].text);
  await writeFile("site/assets/landing.css", await readFile("website/landing.css", "utf8"));
  await writeFile("site/assets/mark.svg", MARK_FILE);
  await copyFile("website/brand/social.png", "site/assets/social.png");
}

await rm("site/docs", { recursive: true, force: true });
await rm("site/assets", { recursive: true, force: true });
await mkdir("site/docs/figures", { recursive: true });
await mkdir("site/assets", { recursive: true });
const index = [];
for (const page of PAGES) await renderPage(page, index);
await writeFile("site/docs/search.json", JSON.stringify(index));
await writeFile("site/llms.txt", PROMPT);
await renderLanding();
await renderAssets();
const playground = await renderPlayground();
console.log(`site/  landing, ${PAGES.length} docs pages, ${figures} figures, playground ${playground.map((size) => `${(size / 1024).toFixed(0)} KB`).join(" and ")}`);
