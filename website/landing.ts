// The landing page's motion: one spring per animated value, and demos that drive the real playground
// in the stage. The playground there runs on in-memory storage, so neither a demo nor a visitor's
// edits ever touch the documents saved by the real playground.

import { LANGUAGE_STORE, translator } from "../playground/language.ts";
import { languageMenu } from "./language.ts";
import { DEMOS as WORDS } from "./words.ts";

const t = translator(WORDS);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

interface Spring {
  x: number;
  v: number;
  t: number;
  k: number;
  c: number;
  raf: number;
  on: ((s: Spring) => void) | null;
  to(target: number, on?: (s: Spring) => void): void;
}

/** A spring with stiffness k and damping c, stepped by semi-implicit Euler in 1/240 s steps */
function spring(k: number, c: number, x = 0): Spring {
  const s: Spring = {
    x,
    v: 0,
    t: x,
    k,
    c,
    raf: 0,
    on: null,
    to(target, on) {
      s.t = target;
      if (on) s.on = on;
      if (reduce) {
        s.x = target;
        s.on?.(s);
        return;
      }
      if (s.raf) return;
      let last = performance.now();
      const step = (now: number) => {
        let dt = Math.min(0.25, (now - last) / 1000);
        last = now;
        while (dt > 0) {
          const h = Math.min(dt, 1 / 240);
          s.v += (-s.k * (s.x - s.t) - s.c * s.v) * h;
          s.x += s.v * h;
          dt -= h;
        }
        s.on?.(s);
        if (Math.abs(s.v) < 0.01 && Math.abs(s.x - s.t) < 0.001) {
          s.x = s.t;
          s.on?.(s);
          s.raf = 0;
          return;
        }
        s.raf = requestAnimationFrame(step);
      };
      s.raf = requestAnimationFrame(step);
    },
  };
  return s;
}

// ---- hero: words rise in turn (300/26), then the lede and the buttons ----

document.querySelectorAll<HTMLElement>("#h1 .w").forEach((w, i) =>
  setTimeout(() => {
    spring(300, 26).to(1, (s) => {
      w.style.opacity = String(Math.min(1, s.x));
      w.style.translate = `0 ${(1 - s.x) * 18}px`;
      w.style.filter = `blur(${Math.max(0, (1 - s.x) * 6)}px)`;
    });
  }, 120 + i * 90),
);
for (const [id, t] of [["lede", 520], ["cta", 640]] as const) {
  setTimeout(() => {
    const el = byId(id);
    spring(300, 26).to(1, (s) => {
      el.style.opacity = String(Math.min(1, s.x));
      el.style.translate = `0 ${(1 - s.x) * 10}px`;
    });
  }, t);
}

// The version rolls from the line before to this one (260/20)
{
  const roll = byId("ver");
  const from = roll.dataset.from;
  if (from && from !== roll.textContent) {
    const to = roll.textContent ?? "";
    setTimeout(() => {
      roll.replaceChildren();
      const inner = document.createElement("span");
      inner.append(from, document.createElement("br"), to);
      roll.append(inner);
      spring(260, 20).to(1, (s) => (inner.style.transform = `translateY(${-s.x * 1.2}em)`));
    }, 900);
  }
}

// ---- nav: one pill follows the pointer, the leading edge firm (620/40), the trailing soft (170/19) ----

{
  const links = byId("links");
  const pill = byId("hp");
  const L = spring(620, 40);
  const R = spring(620, 40);
  let lastX = 0;
  const draw = () => {
    pill.style.left = `${L.x}px`;
    pill.style.width = `${Math.max(0, R.x - L.x)}px`;
  };
  links.querySelectorAll<HTMLElement>("a").forEach((a) =>
    a.addEventListener("pointerenter", () => {
      const l = a.offsetLeft;
      const r = l + a.offsetWidth;
      if (!pill.style.width) {
        L.x = l;
        R.x = r;
      }
      const right = l > lastX;
      lastX = l;
      [R.k, R.c, L.k, L.c] = right ? [620, 40, 170, 19] : [170, 19, 620, 40];
      L.to(l, draw);
      R.to(r, draw);
    }),
  );
}

languageMenu();

// ---- install: the icon spins out, a check pops in (420/18), the label rolls (260/20) ----

{
  const button = byId("copy");
  const icon = byId("ic-copy");
  const ok = byId("ic-ok");
  const label = byId("lbl-in");
  const a = spring(420, 18);
  const b = spring(260, 20);
  const drawA = (s: Spring) => {
    icon.style.transform = `rotate(${-40 * s.x}deg) scale(${1 - 0.5 * s.x})`;
    icon.style.opacity = String(Math.max(0, 1 - s.x * 1.6));
    ok.style.opacity = String(Math.min(1, s.x));
    ok.style.transform = `scale(${0.4 + 0.6 * s.x})`;
  };
  const drawB = (s: Spring) => (label.style.transform = `translateY(${-16 * s.x}px)`);
  button.addEventListener("click", () => {
    void navigator.clipboard?.writeText(button.dataset.text ?? "").catch(() => {});
    a.to(1, drawA);
    b.to(1, drawB);
    setTimeout(() => {
      a.to(0);
      b.to(0);
    }, 1600);
  });
}

// ---- the prompt for an AI chat ----

{
  const button = byId("prompt-copy");
  const label = button.textContent;
  const prompt = JSON.parse(byId("prompt").textContent ?? '""') as string;
  let restore = 0;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // The clipboard is blocked here: show the prompt instead
      location.href = button.dataset.prompt!;
      return;
    }
    button.textContent = t("Copied. Paste it into your chat");
    clearTimeout(restore);
    restore = window.setTimeout(() => (button.textContent = label), 2400);
  });
}

// ---- the stage lies back at 16 degrees and stands up as it scrolls into place ----

const frame = byId("frame");
const pg = byId<HTMLIFrameElement>("pg");
{
  const tilt = () => {
    const r = frame.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, 1 - (r.top - 80) / (innerHeight * 0.7)));
    frame.style.transform = reduce ? "" : `rotateX(${(1 - p) * 16}deg) scale(${0.94 + 0.06 * p})`;
  };
  addEventListener("scroll", tilt, { passive: true });
  addEventListener("resize", tilt, { passive: true });
  tilt();
}

// ---- the playground in the stage, on in-memory storage ----

/** Runs in the frame before the playground: storage lives in memory and holds the language of this page, and the
 *  address never changes. A link from the one page of the playground to the other is handed to this page: following
 *  it would bring back the real storage, and so would another language, so the frame has no button for that */
const SANDBOX = `<style>#language{display:none!important}</style><script>(function(){var m={"${LANGUAGE_STORE}":"${document.documentElement.lang}"};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}};
try{Object.defineProperty(window,"localStorage",{value:s,configurable:true})}catch(e){}
try{Object.defineProperty(window,"indexedDB",{value:{open:function(){throw new Error("no storage in the demo")}},configurable:true})}catch(e){}
history.replaceState=function(){};history.pushState=function(){};
addEventListener("click",function(e){var a=e.target.closest(".hub a");if(a&&!e.defaultPrevented){e.preventDefault();frameElement.dispatchEvent(new CustomEvent("kind",{detail:a.href}))}})})()</script>`;
const pages: Record<string, Promise<string>> = {};
let load = 0;
/** Without an address, the playground for ERDs */
async function loadPlayground(address = new URL(pg.dataset.src!, location.href).href): Promise<void> {
  const id = ++load;
  // After the `#` is what to start with there
  const [page, start] = address.split("#");
  pages[page] ??= fetch(page)
    .then((r) => {
      if (!r.ok) throw new Error(`playground: ${r.status}`);
      return r.text();
    })
    .catch((e) => {
      delete pages[page];
      throw e;
    });
  const html = await pages[page];
  // Another page was asked for while this one was on its way
  if (id !== load) return;
  const loaded = new Promise((resolve) => pg.addEventListener("load", resolve, { once: true }));
  pg.srcdoc = html.replace(/<head>/i, `<head><base href="${page}">${SANDBOX}`);
  await loaded;
  if (start) pg.contentWindow!.location.hash = start;
}
pg.addEventListener("kind", (e) => void loadPlayground((e as CustomEvent<string>).detail).catch(() => {}));

// ---- the segmented control under the stage: the knob slides (300/20) and stretches with speed ----

const seg = byId("seg");
{
  const knob = byId("knob");
  const cap = byId("cap");
  const KX = spring(300, 20);
  const KW = spring(300, 20);
  const drawK = () => {
    const sp = Math.min(0.22, Math.abs(KX.v) / 1400);
    knob.style.left = `${KX.x}px`;
    knob.style.width = `${KW.x}px`;
    knob.style.transform = `scale(${1 + sp},${1 - sp / 2})`;
  };
  const first = seg.querySelector<HTMLElement>("button")!;
  KX.x = first.offsetLeft;
  KW.x = first.offsetWidth;
  drawK();
  cap.style.transition = "opacity .15s";
  seg.querySelectorAll<HTMLElement>("button").forEach((b) =>
    b.addEventListener("click", () => {
      seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      KX.to(b.offsetLeft, drawK);
      KW.to(b.offsetWidth, drawK);
      cap.style.opacity = "0";
      setTimeout(() => {
        cap.textContent = b.dataset.cap ?? "";
        cap.style.opacity = "1";
      }, 150);
      void runDemo(b.dataset.demo ?? null);
    }),
  );
}

// ---- feature cards: rise in turn when seen (300/26), a spotlight follows the pointer, press to expand (300/23) ----

{
  const cards = [...document.querySelectorAll<HTMLElement>(".card")];
  new IntersectionObserver(
    (entries, o) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        o.disconnect();
        cards.forEach((c, i) =>
          setTimeout(() => {
            spring(300, 26).to(1, (s) => {
              c.style.opacity = String(Math.min(1, s.x));
              c.style.translate = `0 ${(1 - s.x) * 24}px`;
            });
          }, (60 + i * 40) * 2),
        );
      }),
    { threshold: 0.3 },
  ).observe(byId("feat"));
  cards.forEach((c) => {
    c.addEventListener("pointermove", (e) => {
      const r = c.getBoundingClientRect();
      c.style.setProperty("--mx", `${e.clientX - r.left}px`);
      c.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
    const more = c.querySelector<HTMLElement>(".more")!;
    const h = spring(300, 23);
    const toggle = () => {
      const open = c.classList.toggle("open");
      c.setAttribute("aria-expanded", String(open));
      h.to(open ? more.scrollHeight : 0, (s) => (more.style.height = `${Math.max(0, s.x)}px`));
    };
    c.addEventListener("click", toggle);
    c.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
  });
}

// ---- the terminal types itself when it comes into view ----

{
  const term = byId("term");
  const lines = JSON.parse(term.dataset.lines ?? "[]") as string[];
  const pause = (ms: number) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  new IntersectionObserver(
    (entries, o) =>
      entries.forEach(async (e) => {
        if (!e.isIntersecting) return;
        o.disconnect();
        let out = "";
        for (const line of lines) {
          out += '<span class="c">$</span> ';
          for (const ch of line) {
            out += esc(ch);
            term.innerHTML = `${out}<span class="cur"></span>`;
            await pause(22);
          }
          out += "\n";
          await pause(240);
        }
        term.innerHTML = `${out}<span class="c">$</span> <span class="cur"></span>`;
      }),
    { threshold: 0.5 },
  ).observe(byId("split"));
}

// ---- demos: a cursor glides (260/24) to each control in the playground before pressing it ----

const cursor = byId("cur");
const prog = byId("prog");
const chip = byId("chip-t");
const ORDER = JSON.parse(byId("order-erd").textContent ?? '""') as string;
let run = 0;
let current: string | null = null;
const CX = spring(260, 24, 40);
const CY = spring(260, 24, 40);
const drawC = () => (cursor.style.transform = `translate(${CX.x}px,${CY.x}px)`);

const wait = (ms: number) =>
  new Promise<void>((resolve, reject) => {
    const id = run;
    setTimeout(() => (id === run ? resolve() : reject("stop")), reduce ? Math.min(ms, 60) : ms);
  });
const doc = () => pg.contentDocument!;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => doc().querySelector<T>(sel);
/** A part of the open tab of the workspace: a field by its place, or the button for what the tab is there for */
const part = <T extends HTMLElement = HTMLElement>(sel: string, nth = 0) => doc().querySelectorAll<T>(`#workspace-body ${sel}`)[nth];
async function until<T>(fn: () => T | null | undefined, ms = 6000): Promise<T> {
  const t0 = performance.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (performance.now() - t0 > ms) throw "timeout";
    await wait(80);
  }
}
async function moveTo(el: Element) {
  const r = el.getBoundingClientRect();
  CX.to(r.left + r.width / 2, drawC);
  CY.to(r.top + r.height / 2, drawC);
  await wait(650);
}
async function press(el: HTMLElement | null) {
  if (!el) throw "missing";
  await moveTo(el);
  cursor.classList.remove("down");
  void cursor.getBoundingClientRect();
  cursor.classList.add("down");
  await wait(160);
  el.click();
  await wait(350);
}
/** A double press on the board, which listens to the pointer and not to clicks */
async function twice(el: HTMLElement) {
  await moveTo(el);
  const r = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  for (let i = 0; i < 2; i++) {
    el.dispatchEvent(new PointerEvent("pointerdown", { ...at, buttons: 1 }));
    el.dispatchEvent(new PointerEvent("pointerup", at));
    await wait(90);
  }
}
async function type(el: HTMLTextAreaElement | HTMLInputElement, text: string, chunk = 3) {
  await moveTo(el);
  el.focus({ preventScroll: true });
  el.value = "";
  for (let i = 0; i < text.length; i += chunk) {
    el.value = text.slice(0, i + chunk);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(28);
  }
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
async function choose(el: HTMLSelectElement, value: string) {
  await press(el);
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("input", { bubbles: true }));
  await wait(300);
}
function step(label: keyof typeof WORDS, i: number, n: number) {
  chip.textContent = t(label);
  prog.style.width = `${(i / n) * 100}%`;
}
/** A fresh playground for each demo: its storage is in memory, so reloading it starts over */
async function fresh() {
  await loadPlayground();
  await until(() => q(".rz-t"));
  await wait(500);
}

const SQL = `CREATE TABLE customers (
  id BIGINT PRIMARY KEY,
  email VARCHAR(120) NOT NULL UNIQUE
);
CREATE TABLE invoices (
  id BIGINT PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers(id),
  total DECIMAL(12,2) NOT NULL
);`;
const FLOW = [
  `start   cart    "${t("Cart is ready")}"`,
  `choice  paid    "${t("Payment accepted?")}"`,
  `end     thanks  "${t("Show the receipt")}"`,
  `step    retry   "${t("Ask for another card")}"`,
  "",
  "cart  -> paid",
  `paid  -> thanks  "${t("yes")}"`,
  `paid  -> retry   "${t("no")}"`,
  "retry -> paid",
];
const DEMOS: Record<string, () => Promise<void>> = {
  async flow() {
    const n = 5;
    step("Switch to flowcharts", 1, n);
    await press(q(".kinds a:not([aria-current])"));
    await until(() => q(".fl-node"));
    await press(q("#workspace-open"));
    await press(q("#new-file"));
    step("Write a line, get a shape", 2, n);
    const text = await until(() => q(".cm-content"));
    await moveTo(text);
    text.focus({ preventScroll: true });
    for (const line of FLOW) {
      // Firefox hands no data over in a ClipboardEvent made by a script
      const paste = new Event("paste", { bubbles: true, cancelable: true });
      text.dispatchEvent(Object.assign(paste, { clipboardData: { getData: () => `${line}\n` } }));
      await wait(320);
    }
    await wait(700);
    step("Plan a change", 3, n);
    await press(q("#plan"));
    step("Write on a shape", 4, n);
    await twice(await until(() => q('.fl-node[data-name="retry"] .fl-shape')));
    const field = await until(() => q<HTMLTextAreaElement>(".fl-write:not([hidden]) textarea"));
    await type(field, t("Offer a bank transfer"), 1);
    await wait(300);
    field.blur();
    await wait(1100);
    // Nothing selected, so that only the change stands out
    q("#viewport")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    q("#viewport")!.dispatchEvent(new PointerEvent("pointerleave"));
    step("As is, to be, changes", 5, n);
    for (const view of ["as-is", "to-be", "changes"]) {
      await press(q(`[data-view="${view}"]`));
      await wait(900);
    }
  },
  async import() {
    const n = 5;
    step("Open the workspace", 1, n);
    await press(q("#explore-open"));
    await press(await until(() => q("#workspace-tab-import")));
    step("Paste CREATE TABLE", 2, n);
    await type(await until(() => part<HTMLTextAreaElement>("textarea")), SQL, 4);
    step("Preview the import", 3, n);
    await press(part("button:not(.primary)"));
    await wait(700);
    step("Apply it", 4, n);
    await press(await until(() => part("button.primary:enabled")));
    await wait(900);
    step("A diagram from your DDL", 5, n);
  },
  async explore() {
    const n = 5;
    step("Open Explore", 1, n);
    await press(q("#explore-open"));
    step("Focus on a table", 2, n);
    await press(await until(() => q(".ws-task")));
    await choose(await until(() => part<HTMLSelectElement>("select")), "orders");
    step("Follow what it references", 3, n);
    await choose(await until(() => part<HTMLSelectElement>("select", 1)), "outgoing");
    step("Read the result, then show it", 4, n);
    await moveTo(await until(() => q(".ws-result")));
    await wait(600);
    await press(part("button.primary"));
    await wait(900);
    step("orders and the tables it points at", 5, n);
  },
  async compare() {
    const n = 4;
    const older = ORDER.replace(/table payments[\s\S]*?\n}\s*(audit[^\n]*)?\n?/, "");
    step("Open Compare", 1, n);
    await press(q("#explore-open"));
    await press(await until(() => q("#workspace-tab-compare")));
    step("Paste the older version", 2, n);
    const ta = await until(() => part<HTMLTextAreaElement>("textarea"));
    await moveTo(ta);
    ta.value = older;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(500);
    step("Compare versions", 3, n);
    await press(part("button.primary"));
    await wait(900);
    step("payments was added since then", 4, n);
  },
};

async function runDemo(name: string | null): Promise<void> {
  const id = ++run;
  current = name;
  frame.classList.remove("live");
  if (!name) {
    frame.classList.remove("demo");
    prog.style.width = "0";
    await fresh().catch(() => {});
    if (id === run) frame.classList.add("live");
    return;
  }
  frame.classList.add("demo");
  prog.style.width = "0";
  chip.textContent = t("Getting ready");
  try {
    await fresh();
    if (id !== run) return;
    await DEMOS[name]();
    prog.style.width = "100%";
  } catch (e) {
    if (e !== "stop" && id === run) chip.textContent = t("Demo stopped");
  }
}

byId("try").addEventListener("click", () => frame.classList.add("live"));
byId("replay").addEventListener("click", () => void runDemo(current));
byId("mine").addEventListener("click", () => {
  if (current !== "flow" || !q("#plan")) return seg.querySelector<HTMLElement>("button")!.click();
  // What the demo drew so far is for the visitor to go on with
  run++;
  prog.style.width = "0";
  byId("cap").textContent = t("Your turn: drag a shape, connect it, edit the text.");
  frame.classList.remove("demo");
  frame.classList.add("live");
});

// The playground loads once the stage is near, not with the page
new IntersectionObserver(
  (entries, o) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    o.disconnect();
    void loadPlayground().catch(() => {});
  },
  { rootMargin: "400px" },
).observe(frame);
