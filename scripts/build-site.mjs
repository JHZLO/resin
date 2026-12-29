// Builds the whole site into site/, for GitHub Pages:
//   site/index.html            the landing page
//   site/docs/...              the docs, one page per file in docs/guide/, with every example drawn by resin,
//                              and the file itself, for the links in llms.txt
//   site/ko/, site/ja/         the landing page and the docs in Korean and Japanese, from docs/guide/<language>/
//   site/playground/index.html the playground, one self-contained page in all three languages
//   site/assets/               the landing's and the docs' styles and scripts
//   site/llms.txt              both languages on one page, as a prompt for an AI chat
//   site/sitemap.xml           the address of every page, for search engines
// An example that does not compile, or compiles with a warning, fails the build: the docs show only
// what resin really accepts. So does a link to a page or a heading that the site does not have.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import ELK from "elkjs";
import { build } from "esbuild";
import { Marked } from "marked";
import { LANGUAGE_MENU, header } from "../playground/header.ts";
import { LANGUAGE_HEAD, PICK_LANGUAGE } from "../playground/language.ts";
import { encode, pack } from "../playground/share.ts";
import { COMMON } from "../playground/words/common.ts";
import { compileFlow, toFlowSvg } from "../src/flow/index.ts";
import { compile, formatDiagnostic, toSvg } from "../src/index.ts";
import { LANGUAGES, currentLanguage, setLanguage, translator } from "../src/language.ts";
import { highlightResin } from "../website/highlight.ts";
import { FRAME, LANDING, SCRIPT } from "../website/words.ts";
import { translation } from "./translations.ts";

const SITE = "https://jhzlo.github.io/resin/";
const REPO = "https://github.com/JHZLO/resin";
const elk = new ELK();

const WORDS = { ...COMMON, ...SCRIPT, ...FRAME, ...LANDING };
const say = translator(WORDS);
/** The compiler does not check this file, so a text that has no words fails the build */
const t = (text, values) => {
  if (!Object.hasOwn(WORDS, text)) throw new Error(`the site has no words for "${text}"`);
  return say(text, values);
};

/** The docs' table of contents: groups of file names in docs/guide. A page has its title from its file */
const NAV = [
  ["Getting started", ["introduction", "quick-start", "playground", "sql", "agent-skills"]],
  ["Language", ["tables", "columns", "nullability", "keys", "references", "indexes", "enums-and-encryption", "constraints", "external-tables", "services", "audit", "names", "flowcharts"]],
  ["Outputs", ["svg", "generating-sql", "diff", "formatting", "cli", "library", "embedding"]],
  ["Reference", ["grammar", "diagnostics", "lint", "migrating"]],
];
const PAGES = NAV.flatMap(([group, slugs]) => slugs.map((slug) => ({ group, slug })));
/** What people search for, where the heading of a page says it in other words. The page has it as its title in the head */
const SEARCHED = {
  introduction: "What resin is: a language for ERDs and flowcharts",
  sql: "SQL to ERD, from CREATE TABLE statements",
  "generating-sql": "ERD to SQL, as DDL for MySQL, PostgreSQL and more",
  flowcharts: "Write a flowchart as text",
  diff: "Compare two versions of an ERD",
  "agent-skills": "Draw ERDs and flowcharts with Claude Code or Codex",
  embedding: "Embed an ERD in a web page",
};

// ---- addresses: `home` is where the pages of a language start, `root` where the site does ----

const homeOf = (language) => (language === "en" ? "" : `${language}/`);
/** The way up from a path */
const up = (path) => path.replace(/[^/]+\//g, "../");
const rootOf = (path) => up(homeOf(currentLanguage()) + path);

/** Where a page lives, from the start of its language */
const pathOf = (slug) => (slug === "introduction" ? "docs/" : `docs/${slug}/`);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");

/** The pages written so far, by address. Every one is checked for links at the end */
const written = new Map();
async function writePage(path, html) {
  const address = homeOf(currentLanguage()) + path;
  await mkdir(`site/${address}`, { recursive: true });
  await writeFile(`site/${address}index.html`, html);
  written.set(address, html);
}

// ---- icons and shared pieces ----

const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/><path d="m13.5 10 2.5 2-2.5 2"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M8 7h8M8 11h6"/></svg>',
  github:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>',
  tip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z"/></svg>',
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17v.01"/></svg>',
};
const themeButton = () => `<button type="button" class="nav-link icon" id="theme" data-mode="auto" aria-label="${t("Theme: auto")}" title="${t("Theme: auto")}">
<svg class="i i-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor" stroke="none"/></svg>
<svg class="i i-light" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>
<svg class="i i-dark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>
</button>`;
/** The menu for the language: links to the same page in each, which website/language.ts wires */
const languageMenu = (path) => `<span class="menu-wrap"><button type="button" class="nav-link icon" id="language" aria-label="${t("Language")}" title="${t("Language")}" aria-haspopup="menu" aria-expanded="false" aria-controls="language-menu">${ICON.globe}</button><div class="menu" id="language-menu" role="menu" aria-label="${t("Language")}" hidden>
${Object.entries(LANGUAGES).map(([language, name]) => `<a role="menuitemradio" href="${rootOf(path) + homeOf(language) + path || "./"}" lang="${language}" hreflang="${language}" aria-checked="${language === currentLanguage()}">${name}${ICON.check}</a>`).join("\n")}
</div></span>`;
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
 * No og:url, and no canonical link in the playground: a shared document is in the part of its link after the #, which an address written here would leave out.
 */
const social = (title, description) => `<meta property="og:type" content="website">
<meta property="og:site_name" content="resin">
<meta property="og:locale" content="${{ en: "en_US", ko: "ko_KR", ja: "ja_JP" }[currentLanguage()]}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}assets/social.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(t("resin: ERDs and flowcharts, written as text. Two tables joined by a key, and a payment as a flowchart."))}">
<meta name="twitter:card" content="summary_large_image">`;

/**
 * Counts visits with GoatCounter, without cookies, and only on the site itself, not in a copy of it. The counter leaves out
 * what stands after the # of an address, which is a document. The title is from here: a flowchart puts its name in the page's
 */
const counter = (title) => `<script>
  if (self === top && !window.leaving && location.href.indexOf("${SITE}") === 0) try {
    goatcounter = { title: ${JSON.stringify(title)}, referrer: sessionStorage.getItem("resin.from") };
    sessionStorage.removeItem("resin.from");
    var script = document.createElement("script");
    script.src = "https://gc.zgo.at/count.v5.js";
    script.integrity = "sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ";
    script.crossOrigin = "anonymous";
    script.dataset.goatcounter = "https://jhzlo-resin.goatcounter.com/count";
    document.head.append(script);
  } catch (e) {}
</script>`;

/** On an English page: a visitor who chose another language, or whose browser prefers one, goes to the page
 *  in that language before anything loads. The other pages stay as they are, so nothing goes in circles.
 *  Where the browser keeps nothing, English could never be chosen, so the address alone decides.
 *  Links to the playground from the time when it was at the start of the site go on to it.
 *  The next page would only know this one as where the visitor came from, so it is told */
const forward = (path) => `<script>(function(l){function go(to){try{sessionStorage.setItem("resin.from",document.referrer)}catch(e){}window.leaving=true;location.replace(to)}${path ? "" : 'if(location.hash.indexOf("#erd:")===0)go("playground/"+location.hash);else '}if(l!=="en")try{localStorage.length;go("${rootOf(path)}"+l+"/${path}"+location.search+location.hash)}catch(e){}})(${PICK_LANGUAGE})</script>`;

/** What the head of the landing page and of a page of the docs share */
function head(path, title, description, sheet, scheme) {
  const root = rootOf(path);
  const type = currentLanguage() === "ja" ? "JP" : "KR";
  return `<!doctype html>
<html lang="${currentLanguage()}" data-home="${up(path)}">
<head>
<meta charset="utf-8">
${currentLanguage() === "en" ? forward(path) : ""}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${homeOf(currentLanguage())}${path}">
${[...Object.keys(LANGUAGES), "x-default"].map((language) => `<link rel="alternate" hreflang="${language}" href="${SITE}${language === "x-default" ? "" : homeOf(language)}${path}">`).join("\n")}
${social(title, description)}
<meta name="color-scheme" content="${scheme}">
<link rel="icon" type="image/svg+xml" href="${root}assets/mark.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+${type}:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="${root}assets/${sheet}">
${counter(title)}`;
}

function siteHead(path) {
  const [home, root] = [up(path), rootOf(path)];
  const link = (href, label, icon, here) =>
    `<a class="nav-link" href="${href}"${here ? ' aria-current="page"' : ""}>${icon}<span class="label">${label}</span></a>`;
  return `<header class="site-head">
<button type="button" class="nav-link icon menu-btn" aria-label="${t("Menu")}">${ICON.menu}</button>
<a class="logo" href="${home}" aria-label="${t("resin home")}">${MARK}<span>resin</span><small>${t("docs")}</small></a>
<nav class="nav-links">
${link(`${home}docs/`, t("Docs"), ICON.book, true)}
${link(`${root}playground/`, t("Playground"), ICON.play, false)}
${languageMenu(path)}
${themeButton()}
<a class="nav-link star" href="${REPO}" target="_blank" rel="noopener" aria-label="${t("Star resin on GitHub")}" title="${t("Star resin on GitHub")}">${ICON.github}<span class="star-label">${ICON.star}<span class="label">Star</span></span><span class="star-count" data-stars hidden></span></a>
</nav>
</header>`;
}

// ---- examples: drawn by resin, in both themes ----

/** The kinds of document a fenced block can hold, by its tag. `playground` is the page and link that opens it there */
const KINDS = {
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
const kindOf = (info) => KINDS[/^(erd|flow)\b/.exec(info ?? "")?.[1]];

/** What is drawn already. A page has the same examples in every language, and they are drawn for the English one */
const figures = new Set();
async function drawExample(kind, code, info, where) {
  const result = kind.compile(code);
  if (result.diagnostics.length) {
    const report = result.diagnostics.map((d) => formatDiagnostic(d, code, where)).join("\n\n");
    throw new Error(`an example in ${where} does not compile cleanly:\n\n${report}`);
  }
  const hash = createHash("sha1").update(code + (info.direction ?? "") + (info.lanes ? "lanes" : "") + (info.view ?? "")).digest("hex").slice(0, 10);
  for (const look of figures.has(hash) ? [] : ["dark", "light"]) {
    const { svg } = await kind.draw(result.model, look, info);
    await writeFile(`site/docs/figures/${hash}.${look}.svg`, svg + "\n");
  }
  figures.add(hash);
  return { hash, playground: await kind.playground(code, info) };
}

/** `erd example file=orders.erd "A caption"`: the file name and the caption, both optional. A `flow
 *  example` can also say `direction=down`, `lanes=on` and `view=both` */
function parseInfo(info, kind) {
  const file = /\bfile=(\S+)/.exec(info)?.[1] ?? kind.file;
  const caption = /"([^"]*)"/.exec(info)?.[1] ?? "";
  const direction = /\bdirection=(right|down)\b/.exec(info)?.[1];
  const lanes = /\blanes=on\b/.test(info) || undefined;
  const view = /\bview=(as-is|to-be|both|changes)\b/.exec(info)?.[1];
  return { file, caption, direction, lanes, view };
}

const lexer = (source) => new Marked({ gfm: true }).lexer(source);
function headingsOf(tokens) {
  const found = [];
  new Marked().walkTokens(tokens, (token) => void (token.type === "heading" && found.push(token)));
  return found;
}

/** A page of the docs in the current language. Its headings have the ids of the English page, so that a
 *  link to one is the same in every language */
function readPage({ group, slug }) {
  const file = `${homeOf(currentLanguage())}${slug}.md`;
  const source = translation(file);
  const tokens = lexer(source);
  const english = headingsOf(lexer(translation(`${slug}.md`)));
  const headings = headingsOf(tokens);
  if (tokens[0] !== headings[0] || headings[0].depth !== 1) throw new Error(`docs/guide/${file} must start with "# " and its title`);
  if (headings.length !== english.length) throw new Error(`docs/guide/${file} does not have the headings of ${slug}.md`);
  for (const [i, heading] of headings.entries()) heading.id = slugify(english[i].text);
  return { group, slug, file, source, tokens, title: headings[0].text };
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
  "%DOCS%": PAGES.map(({ slug }) => `- [${readPage({ slug }).title}](${SITE}docs/${slug}.md)`).join("\n"),
})) {
  if (!PROMPT.includes(placeholder)) throw new Error(`website/llms.md has no ${placeholder} placeholder`);
  PROMPT = PROMPT.replace(placeholder, () => text);
}

// ---- one docs page ----

async function renderPage(page, pages) {
  const { tokens } = page;
  const where = `docs/guide/${page.file}`;
  const path = pathOf(page.slug);
  const [home, root] = [up(path), rootOf(path)];
  const examples = {};
  const marked = new Marked({ gfm: true });

  // Draw every example first (drawing is asynchronous, rendering is not)
  let n = 0;
  const walk = async (list) => {
    for (const t of list) {
      const kind = t.type === "code" && kindOf(t.lang);
      if (kind) {
        const info = t.lang;
        if (/\bexample\b/.test(info)) {
          const said = parseInfo(info, kind);
          const { file, caption } = said;
          const drawn = await drawExample(kind, t.text, said, where);
          const id = `ex-${++n}`;
          examples[id] = {
            file,
            code: t.text,
            html: kind.highlight(t.text),
            dark: `${root}docs/figures/${drawn.hash}.dark.svg`,
            light: `${root}docs/figures/${drawn.hash}.light.svg`,
            href: `${root}${drawn.playground}`,
            caption,
          };
          t.example = id;
        } else if (!/\binvalid\b/.test(info)) {
          // A plain snippet may show a warning, but not an error, unless it is marked `invalid`
          const errors = kind.compile(t.text).diagnostics.filter((d) => d.severity === "error");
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
          const alt = esc(ex.caption || t("The diagram resin draws for {file}", { file: ex.file }));
          return `<div class="block glass ex"><div class="block-bar"><span>${esc(ex.file)}</span><span class="sp"></span><button type="button" class="mini-btn" data-copy="${token.example}">${ICON.copy}<span>${t("Copy")}</span></button><a class="mini-btn" href="${ex.href}">${ICON.play}<span class="long">${t("Open in playground")}</span><span class="short">${t("Open")}</span></a></div><pre class="code">${ex.html}</pre><div class="block-fig"><img class="fig on-dark" src="${ex.dark}" alt="${alt}" loading="lazy"><img class="fig on-light" src="${ex.light}" alt="${alt}" loading="lazy"></div></div>\n`;
        }
        const kind = kindOf(info);
        if (kind) return `<div class="block glass"><pre class="code">${kind.highlight(token.text)}</pre></div>\n`;
        // On GitHub this block holds the address of the prompt. Here it is the prompt itself
        if (/\bfile=llms\.txt\b/.test(info)) return `<div class="block glass prompt"><div class="block-bar"><span>llms.txt</span><span class="sp"></span><button type="button" class="mini-btn" data-copy>${ICON.copy}<span>${t("Copy")}</span></button></div><pre class="code" role="region" tabindex="0" aria-label="${t("The prompt")}">${esc(PROMPT)}</pre></div>\n`;
        return `<div class="block glass"><pre class="code">${esc(token.text)}</pre></div>\n`;
      },
      heading(token) {
        const text = this.parser.parseInline(token.tokens);
        if (token.depth === 1) return "";
        return `<h${token.depth} id="${token.id}">${text}<a class="anchor" href="#${token.id}" aria-hidden="true" tabindex="-1">#</a></h${token.depth}>\n`;
      },
      blockquote(token) {
        const body = this.parser.parse(token.tokens);
        const m = /^<p>\[!(NOTE|TIP|WARNING)\]\s*/.exec(body);
        if (!m) return `<blockquote>${body}</blockquote>\n`;
        const kind = m[1].toLowerCase();
        const label = t({ note: "Note", tip: "Tip", warning: "Watch out" }[kind]);
        return `<div class="callout ${kind}">${ICON[kind]}<div><b>${label}</b>${body.replace(m[0], "<p>")}</div></div>\n`;
      },
      link(token) {
        let href = token.href;
        const text = this.parser.parseInline(token.tokens);
        if (href.startsWith(SITE)) href = root + href.slice(SITE.length);
        const md = /^([a-z0-9-]+)\.md(#.*)?$/.exec(href);
        if (md) {
          if (!PAGES.some((p) => p.slug === md[1])) throw new Error(`${where}: link to a page that does not exist: ${href}`);
          href = home + pathOf(md[1]) + (md[2] ?? "");
        }
        const external = /^https?:/.test(href);
        return `<a href="${esc(href)}"${external ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`;
      },
    },
  });

  // The title, the lead, then one section per h2: the example beside the text follows these sections
  const rest = tokens.slice(1);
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
      const id = c.heading?.id ?? "overview";
      const list = Object.assign(c.tokens, { links: tokens.links });
      const html = marked.parser(list).replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, "</table></div>");
      return `<section id="${id}"${current ? ` data-example="${current}"` : ""}>\n${html}</section>`;
    });

  const at = pages.indexOf(page);
  const prev = pages[at - 1];
  const next = pages[at + 1];
  const pager = `<nav class="pager" aria-label="${t("Pages")}">${prev ? `<a class="glass" href="${home}${pathOf(prev.slug)}"><small>${t("Previous")}</small><b>${esc(prev.title)}</b></a>` : ""}${next ? `<a class="glass next" href="${home}${pathOf(next.slug)}"><small>${t("Next")}</small><b>${esc(next.title)}</b></a>` : ""}</nav>`;

  const side = NAV.map(
    ([group]) =>
      `<div class="side-group"><h4>${t(group)}</h4><div class="side-links">${pages.filter((p) => p.group === group).map(({ slug, title }) => `<a class="side-link" href="${home}${pathOf(slug)}"${slug === page.slug ? ' aria-current="page"' : ""}>${esc(title)}</a>`).join("")}</div></div>`,
  ).join("");

  const first = firstExample ? examples[firstExample] : null;
  const panel = first
    ? `<aside class="example glass" aria-label="${t("Example")}" data-id="${firstExample}">
<div class="block-bar"><span class="ex-file">${esc(first.file)}</span><span class="sp"></span>
<button type="button" class="mini-btn ex-copy" data-copy="${firstExample}" aria-label="${t("Copy")}">${ICON.copy}<span>${t("Copy")}</span></button><a class="mini-btn ex-open" href="${first.href}">${ICON.play}${t("Open")}</a></div>
<div class="example-body"><pre class="code ex-code">${first.html}</pre><div class="block-fig ex-diagram"><img class="fig on-dark" src="${first.dark}" alt="${t("The diagram resin draws for this example")}"><img class="fig on-light" src="${first.light}" alt="${t("The diagram resin draws for this example")}"></div><p class="example-cap">${esc(first.caption)}</p></div>
</aside>`
    : "";

  const leadHtml = lead ? marked.parser(Object.assign([lead], { links: tokens.links })).replace(/^<p>/, '<p class="page-lead">') : "";
  const said = (lead ?? tokens.find((t) => t.type === "paragraph")).text.replace(/[`*_[\]]/g, "").replace(/\([^)]*\)/g, "");
  // Cut between two words, if the language has a space between them
  const description = said.length > 160 ? `${said.slice(0, 158).replace(/\s\S{0,30}$/, "")}...` : said;
  const html = `${head(path, t("{title} - resin docs", { title: SEARCHED[page.slug] ? t(SEARCHED[page.slug]) : page.title }), description, "site.css", "dark light")}
<script>try{var t=localStorage.getItem("resin.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>
</head>
<body>
<div id="stage"></div>
<div class="page docs">
${siteHead(path)}
<div class="docs-grid">
<nav class="docs-side" aria-label="${t("Docs")}">
<div class="search" role="search">${ICON.search}<input type="search" placeholder="${t("Search the docs")}" aria-label="${t("Search the docs")}" autocomplete="off"><kbd>/</kbd></div>
<ul class="search-results glass" hidden></ul>
${side}
</nav>
<main class="docs-main${first ? "" : " no-examples"}">
<article class="article">
<p class="crumbs"><span>${t(page.group)}</span><span>${esc(page.title)}</span></p>
<h1>${esc(page.title)}</h1>
${leadHtml}
${sections.join("\n")}
${pager}
<div class="page-meta"><a href="${REPO}/edit/main/${where}" target="_blank" rel="noopener">${t("Edit this page on GitHub")}</a><span>${t(page.slug === "flowcharts" ? "Flowchart grammar v0.1" : "Grammar v0.2")}</span></div>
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
  await writePage(path, html);
}

/** The pages of the docs in the current language, and what its search looks through */
async function renderDocs() {
  const pages = PAGES.map(readPage);
  for (const page of pages) await renderPage(page, pages);
  const index = pages.flatMap(({ slug, title, tokens }) => [
    { title, heading: null, url: pathOf(slug) },
    ...tokens.filter((t) => t.type === "heading" && t.depth === 2).map((t) => ({ title, heading: t.text.replace(/`/g, ""), url: `${pathOf(slug)}#${t.id}` })),
  ]);
  await writeFile(`site/${homeOf(currentLanguage())}docs/search.json`, JSON.stringify(index));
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
  const [root, language] = [rootOf(""), currentLanguage()];
  const example = (file) => readFile(`examples/${homeOf(language)}${file}`, "utf8");
  const code = await example("order.erd");
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  const from = previousLine(version);
  const lead = t("Name your tables or your steps in a few readable lines. resin checks them and draws every key and every arrow to where it leads.");
  const description = t(
    "resin is a small language for entity-relationship diagrams and flowcharts. Keys, references and nullability are syntax, and so are steps, questions and what changes from as is to to be: resin checks them as you type and draws the diagram.",
  );
  // Each word of the headline rises in turn
  let amber = "";
  const headline = t("ERDs and flowcharts, <em>written as text</em>").replace(/<(\/?\w+)>|[^\s<]+/g, (word, tag) => {
    if (!tag) return `<span class="w${amber}">${word}</span>`;
    if (tag !== "wbr") amber = tag === "em" ? " amber" : "";
    return "";
  });
  const terminal = ["npx resin order.erd > order.svg", "npx resin refund.flow > refund.svg", "npx resin order.erd --to-sql postgres", "npx resin schema.sql --from-sql"];
  const refund = await example("refund.flow");
  const { svg } = await toFlowSvg(compileFlow(refund).model, elk, { standalone: true });
  const picture = `assets/refund${language === "en" ? "" : `.${language}`}.svg`;
  await writeFile(`site/${picture}`, svg + "\n");
  // Its size keeps its place on the page until it has loaded
  const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  // The lines about the payment, which the picture under them marks on the right
  const [was, is, late, soon] = refund.match(/^[-+] (?:step +pay|pay +->).*$/gm).map((line) => line.replace(/ +"/, '  "'));
  const change = highlightResin(`${was}\n${is}\n\n${late}\n${soon}`, true);
  const card = (ico, title, text, more) =>
    `<article class="card" tabindex="0" aria-expanded="false"><span class="chev" aria-hidden="true">&#8964;</span><div class="ico" aria-hidden="true">${ico}</div><h3>${t(title)}</h3><p>${t(text)}</p><div class="more"><pre class="code">${more}</pre></div></article>`;
  const caps = {
    try: t("Your turn: edit the schema, drag the cards, open a table."),
    flow: t("Watch: write a flow, then change it and see as is and to be."),
    import: t("Watch: paste CREATE TABLE and resin turns it into a schema."),
    explore: t("Watch: focus on a table and follow what it references."),
    compare: t("Watch: compare with an older version and see what changed."),
  };
  const tab = (label, demo) => `<button type="button" role="tab" aria-selected="${demo === "try"}" data-cap="${esc(caps[demo])}"${demo === "try" ? "" : ` data-demo="${demo}"`}>${t(label)}</button>`;
  // Google Search Console asks for the verification tag again and again, so it stays
  const html = `${head("", t("resin: ERDs and flowcharts, written as text"), description, "landing.css", "dark")}
<meta name="google-site-verification" content="I_Ybh5wUOdoV3xqlzdmntiJfhK5-Y2YWYgNFeuyxcOE">
</head>
<body>
<nav class="nav"><a class="brand" href="./" aria-label="${t("resin home")}">${MARK}resin</a><div class="links" id="links"><span class="hover-pill" id="hp"></span><a href="docs/">${ICON.book}${t("Docs")}</a><a href="${root}playground/">${ICON.play}${t("Playground")}</a><a class="changelog" href="${REPO}/blob/main/CHANGELOG.md" target="_blank" rel="noopener">${t("Changelog")}</a><a class="gh" href="${REPO}" target="_blank" rel="noopener">${ICON.github}GitHub</a></div>${languageMenu("")}</nav>
<main>
<section class="hero">
<span class="pill"><b>v<span class="roll" id="ver"${from ? ` data-from="${esc(from)}"` : ""}>${esc(version)}</span></b> ${t("Now with flowcharts")}</span>
<h1 id="h1">${headline}</h1>
<p id="lede">${lead}</p>
<div class="cta" id="cta"><a class="btn primary" href="${root}playground/">${t("Open the playground")}</a>
<span class="install"><span aria-hidden="true">$</span><b>npm i @jhzlo/resin</b><button type="button" class="cbtn" id="copy" data-text="npm i @jhzlo/resin" aria-label="${t("Copy the install command")}"><span class="ic"><svg id="ic-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg><svg id="ic-ok" viewBox="0 0 24 24" fill="none" stroke="var(--uk)" stroke-width="2.4" style="opacity:0" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg></span><span class="lbl"><span id="lbl-in">${t("Copy")}<br>${t("Copied")}</span></span></button></span></div>
</section>
<div class="band"><div class="stage"><div class="frame" id="frame"><div class="loading">${t("Loading the playground")}</div><iframe id="pg" data-src="${root}playground/" title="${t("resin playground")}"></iframe><div class="progress"><i id="prog"></i></div><div class="shield"></div><svg class="cursor" id="cur" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#111" stroke-width="1.2" stroke-linejoin="round"/></svg><div class="chip"><span class="dot"></span><span id="chip-t">${t("Demo")}</span><button type="button" id="replay">${t("Replay")}</button><button type="button" id="mine">${t("Try it yourself")}</button></div><div class="cover"><button type="button" class="try" id="try"><i></i>${t("Click to try it live")}</button></div></div></div>
<div class="seg" id="seg" role="tablist" aria-label="${t("Demos")}"><span class="knob" id="knob"></span>${tab("Try it", "try")}${tab("Flowchart", "flow")}${tab("Import DDL", "import")}${tab("Explore", "explore")}${tab("Compare", "compare")}</div>
<div class="seg-cap" id="cap" aria-live="polite">${caps.try}</div></div>
<section class="feat" id="feat">
${card("DDL", "Paste DDL, get a diagram", "Import CREATE TABLE from DataGrip or any tool.", '<span class="c">$</span> npx resin schema.sql --from-sql')}
${card("~&gt;", "Logical references", "Relations the database never declared, drawn apart from real keys.", 'user_id  <span class="t">bigint</span>  <span class="m">~&gt;</span> users')}
${card("&#916;", "Compare versions", "Tables added, removed or changed between two schemas.", t("Playground: Compare, paste the older version"))}
</section>
<section class="split"><div><h2>${t("The flow around<br>the tables")}</h2><p>${t("A <code>.flow</code> file names the steps and says which leads to which. Mark a line with <code>-</code> or <code>+</code> and one file holds the process as is and to be, with what changes marked in the drawing.")}</p><a class="btn" href="${root}playground/flow/">${t("Draw a flowchart")}</a></div>
<pre class="code">${change}</pre>
<div class="board"><img src="${root}${picture}" width="${width}" height="${height}" alt="${esc(t("A refund as a flowchart, with what changes marked: copying the mail over and waiting for the manager are gone, and the card is refunded the same day"))}" loading="lazy"></div></section>
<section class="split" id="split">
<div><h2>${t("One file,<br>many outputs")}</h2><p>${t("A <code>.erd</code> file becomes an SVG, SQL for five databases or a live viewer in your own page. A <code>.flow</code> file becomes an SVG of either version, or of what changes.")}</p><a class="btn" href="docs/">${t("Read the docs")}</a></div>
<pre class="code term" id="term" data-lines="${esc(JSON.stringify(terminal))}" aria-label="${esc(terminal.join("; "))}"></pre>
</section>
<section class="big"><h2>${t("Start with what you have")}</h2><a class="btn primary" href="${root}playground/">${t("Paste your DDL")}</a><a class="btn" href="${root}playground/flow/">${t("Draw a flowchart")}</a><button type="button" class="btn" id="prompt-copy" data-prompt="${root}llms.txt">${t("Copy a prompt for your AI")}</button></section>
</main>
<footer class="foot"><span>resin ${esc(version)}</span><span>MIT</span><a href="docs/">${t("Docs")}</a><a href="${REPO}" target="_blank" rel="noopener">GitHub</a></footer>
<script type="application/json" id="order-erd">${JSON.stringify(code).replace(/</g, "\\u003c")}</script>
<script type="application/json" id="prompt">${JSON.stringify(PROMPT).replace(/</g, "\\u003c")}</script>
<script src="${root}assets/landing.js" defer></script>
</body>
</html>
`;
  await writePage("", html);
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
    const parts = { "<!--SOCIAL-->": social(title, description), "<!--LANGUAGE-->": LANGUAGE_HEAD, "<!--HEADER-->": header(folder ? "flow" : "erd"), "<!--LANGUAGE-MENU-->": LANGUAGE_MENU, "/*TOKENS*/": tokens, "/*HEADER-CSS*/": headerCss, "/*EDGE-CSS*/": edgeCss, "/*GALLERY-CSS*/": galleryCss, ...styles, "%MARK%": MARK, "%FAVICON%": "data:image/svg+xml," + encodeURIComponent(MARK_FILE), "<!--APP-->": `${counter(title)}\n<script>${script}</script>` };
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
  const menu = await readFile("website/language.css", "utf8");
  for (const sheet of ["site.css", "landing.css"]) await writeFile(`site/assets/${sheet}`, (await readFile(`website/${sheet}`, "utf8")) + menu);
  const landing = await build({ entryPoints: ["website/landing.ts"], bundle: true, format: "iife", minify: true, target: "es2022", write: false, legalComments: "none" });
  await writeFile("site/assets/landing.js", landing.outputFiles[0].text);
  await writeFile("site/assets/mark.svg", MARK_FILE);
  await copyFile("website/brand/social.png", "site/assets/social.png");
}

/** Every link of the pages above leads to a page of the site, and to something on it. What stands after the
 *  # of the playground's address is a document */
async function checkLinks() {
  for (const [address, html] of written) {
    for (const [, href] of html.matchAll(/ href="([^"]*)"/g)) {
      const { origin, pathname, hash } = new URL(href.replace(/&amp;/g, "&"), `https://site/${address}`);
      if (origin !== "https://site") continue;
      const there = written.get(pathname.slice(1));
      const found = there ? !hash || there.includes(` id="${hash.slice(1)}"`) : await access(`site${pathname}${pathname.endsWith("/") ? "index.html" : ""}`).then(() => true, () => false);
      if (!found) throw new Error(`site/${address}index.html: link to something that does not exist: ${href}`);
    }
  }
}

for (const folder of ["docs", "assets", ...Object.keys(LANGUAGES)]) await rm(`site/${folder}`, { recursive: true, force: true });
await mkdir("site/docs/figures", { recursive: true });
await mkdir("site/assets", { recursive: true });
await writeFile("site/llms.txt", PROMPT);
for (const { slug } of PAGES) await copyFile(`docs/guide/${slug}.md`, `site/docs/${slug}.md`);
// English comes first: it draws the examples for all of them
for (const language of Object.keys(LANGUAGES)) {
  setLanguage(language);
  await renderDocs();
  await renderLanding();
}
setLanguage("en");
await renderAssets();
const playground = await renderPlayground();
await checkLinks();
await writeFile("site/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...written.keys(), "playground/", "playground/flow/"].map((address) => `<url><loc>${SITE}${address}</loc></url>`).join("\n")}
</urlset>
`);
console.log(`site/  landing and ${PAGES.length} docs pages in ${Object.keys(LANGUAGES).length} languages, ${figures.size * 2} figures, playground ${playground.map((size) => `${(size / 1024).toFixed(0)} KB`).join(" and ")}`);
