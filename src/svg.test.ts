import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ELK from "elkjs";
import { describe, expect, it } from "vitest";
import { compile } from "./index.ts";
import { type CardPart, moveCard, toSvg } from "./svg.ts";

const EXAMPLES = join(import.meta.dirname, "../examples");
const elk = new ELK();

const modelOf = (src: string) => {
  const r = compile(src);
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.model!;
};
const count = (svg: string, needle: string) => svg.split(needle).length - 1;
const widthOf = (svg: string) => Number(/viewBox="0 0 (\d+)/.exec(svg)![1]);

const ORDER = readFileSync(join(EXAMPLES, "order.erd"), "utf8");

describe("toSvg", () => {
  it("draws a card per table and a connector per relation, folding audit tables by default", async () => {
    const { svg, width, height } = await toSvg(modelOf(ORDER), elk);
    expect(count(svg, 'class="rz-t"')).toBe(4);
    expect(count(svg, 'class="rz-r"')).toBe(4);
    expect(count(svg, ">ENVERS</text>")).toBe(2);
    expect(count(svg, ">EXTERNAL</text>")).toBe(1);
    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
  });

  it("marks nullable columns NULL after the type, and keeps the types of a card aligned", async () => {
    const src = "table t {\n id bigint pk\n note varchar?\n}\ntable u {\n id bigint pk\n}";
    const { svg } = await toSvg(modelOf(src), elk);
    expect(count(svg, ">NULL</text>")).toBe(1);
    expect(svg).not.toContain(">?<");
    // In t, both types start at one place left of the NULL column; u has no nullable column and keeps none
    const [t, u] = svg.split('class="rz-t"').slice(1);
    const typeStarts = (card: string) => [...card.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-family="[^"]+" font-size="11"/g)].map((m) => Number(m[1]));
    const [idStart, noteStart] = typeStarts(t);
    expect(idStart).toBe(noteStart);
    // NULL is a tag chip at the right edge, after the types
    expect(idStart).toBeLessThan(Number(/<g transform="translate\(([\d.]+),[\d.]+\)"><rect[^>]*\/><text[^>]*>NULL</.exec(t)![1]));
    expect(typeStarts(u)[0]).toBeGreaterThan(0);
    // Left-aligned: a type is never anchored at its end
    expect(svg).not.toMatch(/text-anchor="end" font-family="[^"]+" font-size="11"/);
    expect(count(u, ">NULL</text>")).toBe(0);
    // The row's tooltip says it in words either way
    expect(svg).toContain("<title>note varchar NULL</title>");
    expect(svg).toContain("<title>id bigint NOT NULL</title>");
  });

  it("draws revinfo and *_aud when audit tables are expanded", async () => {
    const { svg } = await toSvg(modelOf(ORDER), elk, { audit: "expand" });
    expect(count(svg, 'class="rz-t"')).toBe(7);
    expect(count(svg, 'class="rz-r"')).toBe(6);
    expect(svg).toContain('data-t="payments_aud"');
  });

  it("collapses non-key columns into +N when showing keys only", async () => {
    const { svg } = await toSvg(modelOf(ORDER), elk, { columns: "keys" });
    expect(svg).toContain(">+4 columns</text>");
    expect(svg).not.toContain('data-c="buyer_name"');
  });

  it("dashes logical references and marks both ends in crow's foot, the number beside each mark", async () => {
    const { svg } = await toSvg(modelOf("table a {\n id bigint pk\n}\ntable b {\n id bigint pk\n a_id bigint uk ~> a\n c_id bigint? -> a\n}"), elk);
    const rels = svg.split('<g class="rz-r"').slice(1).map((r) => r.slice(0, r.indexOf("</g>")));
    // The primary key end, then the foreign key end: a NOT NULL one-to-one, a nullable one-to-many
    expect(rels.map((r) => [r.includes("stroke-dasharray"), [...r.matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1])])).toEqual([
      [true, ["1", "1"]],
      [false, ["0..1", "N"]],
    ]);
    // Zero or one is a bar and a ring; many is a crow's foot, three points meeting on the line
    const crowsFoot = (r: string) => [...r.matchAll(/<path d="([^"]+)"/g)].some((m) => /^M\S+ L\S+ L\S+$/.test(m[1]));
    expect(rels.map((r) => [r.includes("<circle"), crowsFoot(r)])).toEqual([
      [false, false],
      [true, true],
    ]);
  });

  it("leaves a primary key row by two points when both NOT NULL and nullable columns reference it", async () => {
    const starts = async (src: string) =>
      (await toSvg(modelOf(src), elk)).svg.split('<g class="rz-r"').slice(1).map((r) => Number(/<path d="M[\d.]+,([\d.]+)/.exec(r)![1]));
    // The NOT NULL ones leave above, the nullable ones below
    const both = await starts("table a {\n id bigint pk\n}\ntable b {\n id bigint pk\n x bigint -> a\n y bigint? -> a\n}");
    expect(both[1] - both[0]).toBe(12);
    const same = await starts("table a {\n id bigint pk\n}\ntable b {\n id bigint pk\n x bigint -> a\n y bigint -> a\n}");
    expect(same[1]).toBe(same[0]);
  });

  it("keeps room for both ends between the columns of cards in a service", async () => {
    const { boxes } = await toSvg(modelOf("service s {\n  table a {\n    id  bigint  pk\n  }\n  table b {\n    id    bigint  pk\n    a_id  bigint  -> a\n  }\n}"), elk);
    const [a, b] = ["s.a", "s.b"].map((t) => boxes.find((x) => x.table === t)!);
    expect(b.x - (a.x + a.w)).toBeGreaterThanOrEqual(48);
  });

  it("paints no background: ink is currentColor, and only standalone output picks colors", async () => {
    const inline = await toSvg(modelOf(ORDER), elk);
    expect(inline.svg).not.toContain("<style>");
    expect(inline.svg).not.toMatch(/fill="#/);
    const file = await toSvg(modelOf(ORDER), elk, { standalone: true });
    expect(file.svg).toContain("prefers-color-scheme:dark");
  });

  it("draws light and dark on a flat stage with a dot grid, solid cards above it and no shadows", async () => {
    for (const [look, base, panel] of [["light", "#F2F2F7", "#FFFFFF"], ["dark", "#191919", "#262628"]] as const) {
      const r = await toSvg(modelOf(ORDER), elk, { look });
      expect(r.background).toBe(base);
      expect(r.svg).toContain('class="rz-stage"');
      expect(r.svg).toContain('fill="url(#rz-grid)"');
      expect(r.svg).toContain(`<rect width="${r.boxes[0].w}" height="${r.boxes[0].h}" rx="8" fill="${panel}"/>`);
      expect(r.svg).not.toContain('class="rz-s"');
      expect(r.svg).not.toContain("filter=");
    }
    expect((await toSvg(modelOf(ORDER), elk)).background).toBeNull();
  });

  it("marks the primary key in amber and the other keys in gray", async () => {
    const { svg } = await toSvg(modelOf(ORDER), elk, { look: "light" });
    expect(svg).toMatch(/fill="#C27A1C">PK</);
    expect(svg).toMatch(/fill="#7C7C80">FK</);
    expect(svg).toMatch(/fill="#7C7C80">UK</);
  });

  it("prefixes every id so several drawings can share a page", async () => {
    const { svg } = await toSvg(modelOf(ORDER), elk, { look: "light", idPrefix: "a1-" });
    const ids = [...svg.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    const refs = [...svg.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] ?? m[2]);
    expect(ids.every((i) => i.startsWith("a1-"))).toBe(true);
    expect(refs.every((r) => ids.includes(r))).toBe(true);
  });

  it("leaves the stage to a live canvas, keeps the cards, and says where every card is", async () => {
    const { svg, boxes, background } = await toSvg(modelOf(ORDER), elk, { look: "dark", stage: false });
    expect(svg).not.toContain("rz-stage");
    expect(svg).not.toContain('class="rz-s"');
    expect(count(svg, 'class="rz-t"')).toBe(4);
    expect(count(svg, 'fill="#262628"/>')).toBe(4);
    expect(background).toBe("#191919");
    expect(boxes.map((b) => b.table)).toEqual(["accounts.users", "orders", "order_items", "payments"]);
    expect(boxes.every((b) => b.w >= 200 && b.h > 0)).toBe(true);
  });

  it("makes every table header one clickable group", async () => {
    const { svg } = await toSvg(modelOf(ORDER), elk);
    expect(count(svg, 'class="rz-head"')).toBe(4);
  });

  it("curves connectors into S-bends, and follows the route around a card that would be in the way", async () => {
    const angular = await toSvg(modelOf(ORDER), elk);
    const curved = await toSvg(modelOf(ORDER), elk, { edges: "curved" });
    const lines = (svg: string) => svg.split('<g class="rz-r"').slice(1).map((r) => /<path d="([^"]+)"/.exec(r)![1]);
    expect(lines(angular.svg).some((d) => d.includes(" C"))).toBe(false);
    // users.id → payments.payer_user_id would cut through orders, so it keeps the route with wide bends
    expect(lines(curved.svg).map((d) => (d.includes(" C") ? "bend" : "route"))).toEqual(["bend", "bend", "bend", "route"]);
    expect(curved.width).toBe(angular.width);
  });

  it("stacks tables top to bottom with direction down, each connector from the bottom of one card to the top of the other", async () => {
    const { svg, boxes } = await toSvg(modelOf(ORDER), elk, { direction: "down" });
    const box = new Map(boxes.map((b) => [b.table, b]));
    const groups = svg.split('<g class="rz-r"').slice(1);
    expect(groups).toHaveLength(4);
    for (const g of groups) {
      const a = box.get(/data-a="([^"]+)"/.exec(g)![1])!;
      const b = box.get(/data-b="([^"]+)"/.exec(g)![1])!;
      const [line, mark] = [...g.matchAll(/<path d="([^"]+)"/g)].map((m) => [...m[1].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((p) => ({ x: Number(p[1]), y: Number(p[2]) })));
      const [start, end] = [line[0], line[line.length - 1]];
      expect(a.y + a.h).toBeLessThan(b.y);
      expect(start.y).toBeCloseTo(a.y + a.h, 0);
      expect(start.x).toBeGreaterThan(a.x);
      expect(start.x).toBeLessThan(a.x + a.w);
      expect(end.y).toBeCloseTo(b.y, 0);
      expect(end.x).toBeGreaterThan(b.x);
      expect(end.x).toBeLessThan(b.x + b.w);
      // The primary key end's mark lies across the line below the referenced card
      expect(mark.every((p) => p.y > start.y)).toBe(true);
    }
  });

  it("draws a composite reference as one connector top to bottom, and one per pair of columns left to right", async () => {
    const model = modelOf(readFileSync(join(EXAMPLES, "composite.erd"), "utf8"));
    const right = await toSvg(model, elk);
    const down = await toSvg(model, elk, { direction: "down" });
    expect(count(right.svg, 'class="rz-r"')).toBe(2);
    expect(count(down.svg, 'class="rz-r"')).toBe(1);
    expect(down.svg).toContain(`data-acs="${'["tenant_id","id"]'.replace(/"/g, "&quot;")}"`);
  });

  it("breaks top to bottom connectors behind a service's name, where they cross the top of its area", async () => {
    const shop = modelOf(readFileSync(join(EXAMPLES, "shop.erd"), "utf8"));
    const { svg } = await toSvg(shop, elk, { direction: "down" });
    const heads = [...svg.matchAll(/<g class="rz-svc-head"><rect class="rz-hit" (x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+")/g)].map((m) => m[1]);
    const names = /<mask id="rz-names"[^>]*>([\s\S]*?)<\/mask>/.exec(svg)![1];
    expect(heads).toHaveLength(4);
    for (const at of heads) expect(names).toContain(`<rect ${at} fill="black"/>`);
    expect(svg).toContain('<g class="rz-rels" mask="url(#rz-names)">');
    // Left to right, connectors come in from the sides and nothing is masked
    expect((await toSvg(shop, elk)).svg).not.toContain("rz-names");
  });

  it("curves top to bottom connectors with upright ends, straight out of each card before the bend", async () => {
    const { svg } = await toSvg(modelOf(ORDER), elk, { direction: "down", edges: "curved" });
    const bends = svg.split('<g class="rz-r"').slice(1).map((r) => /<path d="([^"]+)"/.exec(r)![1]).filter((d) => d.includes(" C"));
    expect(bends.length).toBeGreaterThan(0);
    for (const d of bends) {
      const points = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((p) => ({ x: Number(p[1]), y: Number(p[2]) }));
      const [first, last] = [points[0], points[points.length - 1]];
      const [s, c1, c2, e] = points.slice(-5, -1);
      expect(c1.x).toBe(s.x);
      expect(c2.x).toBe(e.x);
      // The ends run straight, so the marks and numbers there sit on a level line
      expect(s.x).toBe(first.x);
      expect(e.x).toBe(last.x);
      expect(last.y - e.y).toBe(18);
    }
  });

  it("writes a row's tags after its name without a box, and NULL as a tag chip", async () => {
    const { svg } = await toSvg(modelOf(ORDER), elk, { look: "dark" });
    const row = (name: string) => svg.split(`data-c="${name}"`)[1].split("</g>")[0];
    // The tags are in the name's text, so they follow the name whatever its width
    expect(row("status")).toMatch(/>status<tspan dx="7"[^>]*>ENUM<\/tspan><tspan dx="6"[^>]*>IX<\/tspan><\/text>/);
    expect(row("status")).not.toContain('rx="3"');
    // NULL is the same square chip as a table's tags (EXTERNAL, ENVERS)
    expect(row("buyer_name")).toMatch(/<rect width="[\d.]+" height="14" rx="3"[^>]*\/><text[^>]*fill="#98989D">NULL</);
  });

  it("leaves the parts it is told to hide out of the rows, keeps the names, and narrows the cards", async () => {
    const some = await toSvg(modelOf(ORDER), elk, { hide: ["descriptions", "types"] });
    const none = await toSvg(modelOf(ORDER), elk, { hide: ["keys", "tags", "descriptions", "types", "nulls"] });
    // A card as wide as its rows (a short header), so each part left out shows in its width
    const wide = 'table u {\n  id bigint pk\n}\ntable t {\n  id bigint pk\n  customer_id bigint -> u "The customer who placed the order" index\n  note varchar(200)? "A long note about the order"\n}';
    const cardWidth = async (hide: CardPart[]) => (await toSvg(modelOf(wide), elk, { hide })).boxes.find((b) => b.table === "t")!.w;
    const widths = [await cardWidth([]), await cardWidth(["descriptions"]), await cardWidth(["descriptions", "types"]), await cardWidth(["keys", "tags", "descriptions", "types", "nulls"])];
    // Narrower with each part left out, down to the narrowest card there is (200)
    expect(widths[0]).toBeGreaterThan(widths[1]);
    expect(widths[1]).toBeGreaterThan(widths[2]);
    expect(widths[3]).toBeLessThanOrEqual(widths[2]);
    expect(widths[3]).toBe(200);
    expect(some.svg).not.toContain(">Order number<");
    expect(some.svg).not.toContain(">varchar(32)<");
    expect(some.svg).toContain(">order_no<");
    expect(some.svg).toContain(">NULL<");
    for (const gone of [">PK<", ">UK<", ">FK<", ">ENUM<", ">IX<", ">NULL<", ">bigint<", ">Customer<"]) expect(none.svg).not.toContain(gone);
    for (const name of [">id<", ">user_id", ">status<", ">created_at<"]) expect(none.svg).toContain(name);
    // Indexes leaves out the list of indexes and keys under the rows
    const idx = 'table t {\n  id bigint pk\n  a int\n  b int\n  index(a, b) as idx_ab\n}';
    expect((await toSvg(modelOf(idx), elk)).svg).toContain("idx_ab (a, b)");
    expect((await toSvg(modelOf(idx), elk, { hide: ["indexes"] })).svg).not.toContain("idx_ab");
    // A hidden key label gives its room to the name
    expect(none.svg).toMatch(/<text x="16" y="[\d.]+" font-size="12.5"[^>]*>order_no</);
  });

  it("measures Hangul as double width", async () => {
    const latin = await toSvg(modelOf('table t "abcdefghijklmnopqrstuvwxyz abcdefghij" {\n id bigint pk\n}'), elk);
    const hangul = await toSvg(modelOf('table t "주문 주문 주문 주문 주문 주문 주문 주문 주문 주문" {\n id bigint pk\n}'), elk);
    expect(widthOf(hangul.svg)).toBeGreaterThan(widthOf(latin.svg));
  });

  it("draws self references", async () => {
    const { svg } = await toSvg(modelOf("table c {\n id bigint pk\n parent_id bigint? -> c\n}"), elk);
    expect(count(svg, 'class="rz-r"')).toBe(1);
  });

  it("is deterministic in every look", async () => {
    for (const look of ["graphite", "light", "dark"] as const) {
      const a = await toSvg(modelOf(ORDER), elk, { look });
      const b = await toSvg(modelOf(ORDER), new ELK(), { look });
      expect(a.svg).toBe(b.svg);
    }
  });
});

// Golden files: examples/<name>.erd → examples/<name>.svg (graphite, standalone), plus two of them in
// light and dark: the README shows the account example. Changing the drawing breaks these; open the SVG, check
// it by eye and update with `pnpm test -u` only when the change is intended.
describe("table names only", () => {
  it("draws headers alone, with every connector between them", async () => {
    const { svg, boxes } = await toSvg(modelOf(ORDER), elk, { columns: "none" });
    expect(count(svg, 'class="rz-t"')).toBe(4);
    expect(count(svg, 'class="rz-c"')).toBe(0);
    expect(count(svg, 'class="rz-r"')).toBe(4);
    expect(boxes.every((b) => b.h === 44)).toBe(true);
    // Nothing under the header: no column count, no constraints
    expect(svg).not.toContain("columns</text>");
    expect(svg).not.toContain("uk_order_product");
  });

  it("is narrower than the full drawing", async () => {
    const all = await toSvg(modelOf(ORDER), elk);
    const names = await toSvg(modelOf(ORDER), elk, { columns: "none" });
    expect(names.width * names.height).toBeLessThan((all.width * all.height) / 2);
  });
});

describe("a part of a model", () => {
  it("keeps a column a foreign key when the table it points at is left out", async () => {
    const m = modelOf("table a {\n id bigint pk\n}\ntable b {\n id bigint pk\n a_id bigint -> a index\n}");
    const part = { tables: m.tables.filter((t) => t.name === "b"), relations: [], services: [] };
    const { svg } = await toSvg(part, elk);
    expect(svg).toMatch(/>FK<\/text><text[^>]*>a_id</);
  });
});

describe("services", () => {
  const SRC = `service ordering "Order service" {
  table orders {
    id       bigint  pk
    user_id  bigint  ~> users  index
  }
}
service accounts "Accounts service" {
  external table users {
    id  bigint  pk
  }
}
table shipments {
  id        bigint  pk
  order_id  bigint  -> orders  index
}`;

  it("draws an area around each service, with its name, and keeps the cards inside it", async () => {
    const { svg, boxes } = await toSvg(modelOf(SRC), elk, { look: "light" });
    expect(count(svg, 'class="rz-svc"')).toBe(2);
    expect(svg).toContain('data-svc="ordering"');
    expect(svg).toContain(">ordering<tspan");
    // Every service in ink: a faint wash, masked out where the cards are, and the cards' edge
    expect(svg).toMatch(/data-svc="ordering"><rect[^>]*fill="#1D1D1F" fill-opacity="0.03" mask="url\(#rz-areas\)"/);
    expect(svg).toMatch(/data-svc="accounts"><rect[^>]*fill="#1D1D1F" fill-opacity="0.03"/);
    expect(svg).toMatch(/data-svc="ordering"><rect[^>]*\/><rect[^>]*stroke="#D1D1D6"\/>/);
    const area = /data-svc="ordering"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)!.slice(1).map(Number);
    const orders = boxes.find((b) => b.table === "ordering.orders")!;
    expect(orders.x).toBeGreaterThan(area[0]);
    expect(orders.y).toBeGreaterThan(area[1]);
    expect(orders.x + orders.w).toBeLessThan(area[0] + area[2]);
    expect(orders.y + orders.h).toBeLessThan(area[1] + area[3]);
    expect(count(svg, 'class="rz-r"')).toBe(2);
  });

  it("draws services in ink alone in graphite, and leaves out a service with no drawn table", async () => {
    const m = modelOf(SRC);
    const { svg } = await toSvg(m, elk);
    expect(svg).toMatch(/data-svc="ordering"><rect[^>]*fill="currentColor"/);
    const part = { ...m, tables: m.tables.filter((t) => t.name !== "accounts.users"), relations: m.relations.filter((r) => r.parent !== "accounts.users") };
    expect(count((await toSvg(part, elk)).svg, 'class="rz-svc"')).toBe(1);
  });

  it("gives a service's label a hit area of its own", async () => {
    const { svg } = await toSvg(modelOf(SRC), elk);
    expect(svg).toMatch(/data-svc="ordering">(?:<rect[^>]*>){2}<g class="rz-svc-head"><rect class="rz-hit"[^>]*\/><text[^>]*>ordering</);
  });
});

describe("folded services", () => {
  const SRC = `service ordering "Order service" {
  table orders {
    id        bigint  pk
    user_id   bigint  ~> users  index
    buyer_id  bigint  ~> users  index
  }

  table order_items {
    id        bigint  pk
    order_id  bigint  -> orders  index
  }
}
service accounts "Accounts service" {
  external table users {
    id  bigint  pk
  }
}
table shipments {
  id        bigint  pk
  order_id  bigint  -> orders  index
}`;
  const cardOf = (svg: string, id: string) => svg.split('<g class="rz-t" ').find((x) => x.startsWith(`data-t="${id}"`))!;

  it("draws each folded service as one card with a row per table, and counts the references inside it", async () => {
    const { svg, boxes } = await toSvg(modelOf(SRC), elk, { columns: "none", fold: ["ordering", "accounts"] });
    expect(boxes.map((b) => b.table)).toEqual(["service `ordering`", "service `accounts`", "shipments"]);
    const ordering = cardOf(svg, "service `ordering`");
    expect(ordering).toContain('data-svc="ordering"');
    expect(ordering).toContain('<g class="rz-c" data-c="orders" data-table="ordering.orders">');
    expect(ordering).toContain('<g class="rz-c" data-c="order_items" data-table="ordering.order_items">');
    expect(ordering).toContain(">3 columns</text>");
    expect(ordering).toContain(">1 reference inside</text>");
    expect(ordering).toContain("<title>orders\n3 columns</title>");
    // A row is a table, not a key: no PK, UK or FK in its gutter
    expect(ordering).not.toMatch(/>(PK|UK|FK)<\/text>/);
    // Every table of accounts lives elsewhere, so the card is external
    expect(cardOf(svg, "service `accounts`")).toContain(">EXTERNAL</text>");
    expect(cardOf(svg, "service `accounts`")).toContain('stroke-dasharray="5 4"');
    expect(count(svg, 'class="rz-svc"')).toBe(0);
  });

  it("joins the rows of the tables a reference crosses between, once per pair of rows", async () => {
    const { svg } = await toSvg(modelOf(SRC), elk, { columns: "none", fold: ["ordering", "accounts"] });
    // user_id and buyer_id both reach users: one connector. shipments, outside every service, keeps its own
    expect(count(svg, 'class="rz-r"')).toBe(2);
    const users = /<g class="rz-r" data-a="service `accounts`" data-ac="users" data-b="service `ordering`" data-bc="orders">[\s\S]*?<\/g>/.exec(svg)![0];
    // A connector into a row may stand for several references, so its row end has no mark or number
    expect([...users.matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1])).toEqual(["1"]);
    const shipments = /<g class="rz-r" data-a="service `ordering`" data-ac="orders" data-b="shipments" data-bc="order_id">[\s\S]*?<\/g>/.exec(svg)![0];
    expect(shipments).toContain(">N</text>");
  });

  it("says 0..1 at the primary key end of a joined connector when any reference it stands for is nullable", async () => {
    const { svg } = await toSvg(modelOf(SRC.replace("buyer_id  bigint  ~> users", "buyer_id  bigint? ~> users")), elk, { columns: "none", fold: ["ordering", "accounts"] });
    const users = /<g class="rz-r" data-a="service `accounts`" data-ac="users" data-b="service `ordering`" data-bc="orders">[\s\S]*?<\/g>/.exec(svg)![0];
    expect([...users.matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1])).toEqual(["0..1"]);
    expect(users).toContain("<circle");
  });

  it("names and edges a folded card like any other card", async () => {
    const dark = cardOf((await toSvg(modelOf(SRC), elk, { look: "dark", fold: ["ordering"] })).svg, "service `ordering`");
    expect(dark).toMatch(/letter-spacing="-0\.01em" fill="#F5F5F7">ordering</);
    expect(dark).toMatch(/fill="none" stroke="#444446"\/>/);
    const live = cardOf((await toSvg(modelOf(SRC), elk, { look: "light", stage: false, fold: ["ordering"] })).svg, "service `ordering`");
    expect(live).toMatch(/fill="none" stroke="#D1D1D6"\/>/);
  });

  it("gives a folded card an id no table's identity can have", async () => {
    const src = "service `a.b` {\n  table t {\n    id  int  pk\n  }\n}\ntable `a.b` {\n  id    int  pk\n  t_id  int  ~> t\n}";
    const { boxes } = await toSvg(modelOf(src), elk, { fold: ["a.b"] });
    expect(boxes.map((b) => b.table)).toEqual(["service `a.b`", "`a.b`"]);
  });

  it("draws the tables of the services it does not fold as they are, around the folded cards", async () => {
    const { svg } = await toSvg(modelOf(SRC), elk, { fold: ["accounts"] });
    expect(count(svg, 'class="rz-svc"')).toBe(1);
    expect(svg).toContain('data-t="ordering.orders"');
    // The column keeps its key and the connector its N: it is one reference
    const users = /<g class="rz-r" data-a="service `accounts`" data-ac="users" data-b="ordering.orders" data-bc="user_id">[\s\S]*?<\/g>/.exec(svg)![0];
    expect(users).toContain(">N</text>");
    expect(cardOf(svg, "ordering.orders")).toMatch(/>FK<\/text><text[^>]*>user_id</);
  });
});

describe("moveCard", () => {
  const PAIR = "table a {\n id bigint pk\n}\ntable b {\n id bigint pk\n a_id bigint? -> a index\n}";
  const SERVICES = "service ordering {\n table orders {\n  id bigint pk\n  user_id bigint ~> users index\n }\n}\nservice accounts {\n external table users {\n  id bigint pk\n }\n}\ntable shipments {\n id bigint pk\n order_id bigint -> orders index\n}";
  const inner = (svg: string) => [...svg.matchAll(/<g class="rz-r"[^>]*>(.*?)<\/g>/g)].map((m) => m[1]);
  const start = (link: string) => /^<path d="M([-\d.]+),([-\d.]+)/.exec(link)!.slice(1).map(Number);

  it("draws a moved card's connectors again between the sides that face each other", async () => {
    const r = await toSvg(modelOf(PAIR), elk);
    const [a, b] = r.boxes;
    const moved = moveCard(r.scene, r.boxes, "a", b.x + b.w + 200, b.y)!;
    expect(r.boxes[0]).toEqual(moved.box);
    expect(moved.links.map(([n]) => n)).toEqual([0]);
    const link = moved.links[0][1];
    // a is now right of b: the connector leaves a's left side and enters b's right side
    expect(start(link)[0]).toBe(moved.box.x);
    expect(link).toContain(`L${b.x + b.w},`);
    expect(link).toMatch(/text-anchor="end"[^>]*>0\.\.1</);
    expect(link).toMatch(/text-anchor="start"[^>]*>N</);
    expect(moved.width).toBe(Math.ceil(moved.box.x + a.w + 40));
    expect(moved.height).toBe(r.height);
    expect(moved.areas).toBeNull();
  });

  it("draws a card moved back where it was as it was laid out, curved connectors too", async () => {
    for (const edges of ["angular", "curved"] as const) {
      const r = await toSvg(modelOf(ORDER), elk, { edges });
      const was = inner(r.svg);
      const { table, x, y } = r.boxes[1];
      moveCard(r.scene, r.boxes, table, x + 300, y + 120);
      const back = moveCard(r.scene, r.boxes, table, x, y)!;
      expect(back.links.length).toBeGreaterThan(0);
      for (const [n, link] of back.links) expect(link).toBe(was[n]);
      expect([back.width, back.height]).toEqual([r.width, r.height]);
    }
  });

  it("keeps the route of a reference to its own table, which moves with its card", async () => {
    const r = await toSvg(modelOf("table t {\n id bigint pk\n parent_id bigint? -> t index\n}"), elk);
    const [x0, y0] = start(inner(r.svg)[0]);
    const moved = moveCard(r.scene, r.boxes, "t", r.boxes[0].x + 100, r.boxes[0].y + 50)!;
    expect(start(moved.links[0][1])).toEqual([x0 + 100, y0 + 50]);
  });

  it("keeps a card clear of the edges, inside a service clear of its name, and moves the area with its cards", async () => {
    const r = await toSvg(modelOf(SERVICES), elk);
    const area = (svg: string) => /<g class="rz-svc" data-svc="ordering"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)!.slice(1).map(Number);
    const was = area(r.svg);
    const corner = moveCard(r.scene, r.boxes, "ordering.orders", -50, -50)!;
    expect([corner.box.x, corner.box.y]).toEqual([24, 52]);
    const low = moveCard(r.scene, r.boxes, "ordering.orders", 24, r.height + 100)!;
    // As laid out, the area held its one card with the same room around it
    expect(area(low.areas!)).toEqual([0, low.box.y - 52, was[2], was[3]]);
    expect(low.height).toBe(Math.ceil(low.box.y + low.box.h + 40));
    // The area keeps a hole in its tint where every card is now
    expect(low.areas).toContain(`<rect x="${low.box.x}" y="${low.box.y}" width="${low.box.w}"`);
  });

  it("draws a top to bottom connector out of the top of a card moved below the other", async () => {
    const r = await toSvg(modelOf(PAIR), elk, { direction: "down" });
    const [a, b] = r.boxes;
    const moved = moveCard(r.scene, r.boxes, "a", a.x, b.y + b.h + 200)!;
    const [sx, sy] = start(moved.links[0][1]);
    expect(sy).toBe(moved.box.y);
    expect(sx).toBe(moved.box.x + r.scene.links[0].from.x);
    expect(moved.links[0][1]).toContain(`,${b.y + b.h}"`);
  });
});

describe("golden svg", () => {
  for (const file of readdirSync(EXAMPLES).filter((f) => f.endsWith(".erd")).sort()) {
    it(file, async () => {
      const { svg } = await toSvg(modelOf(readFileSync(join(EXAMPLES, file), "utf8")), elk, { standalone: true });
      await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, file.replace(/\.erd$/, ".svg")));
    });
  }
  for (const look of ["light", "dark"] as const) {
    it(`account.erd (${look})`, async () => {
      const { svg } = await toSvg(modelOf(readFileSync(join(EXAMPLES, "account.erd"), "utf8")), elk, { look });
      await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, `account.${look}.svg`));
    });
    it(`order.erd (${look})`, async () => {
      const { svg } = await toSvg(modelOf(ORDER), elk, { look });
      await expect(svg + "\n").toMatchFileSnapshot(join(EXAMPLES, `order.${look}.svg`));
    });
  }
});

it("routes a high-degree hub deterministically without dropping endpoints", async () => {
  const source = Array.from({ length: 40 }, (_, i) => `table t${i} {\n id int pk\n${i ? " parent_id int -> t0.id index\n" : ""}}`).join("\n");
  const model = modelOf(source);
  const first = await toSvg(model, elk);
  const next = await toSvg(model, elk);
  expect(next.svg).toBe(first.svg);
  expect(first.boxes).toHaveLength(40);
  expect(count(first.svg, 'class="rz-r"')).toBe(39);
  expect(first.svg).not.toMatch(/NaN|undefined/);
  for (const box of first.boxes) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(first.width);
    expect(box.y + box.h).toBeLessThanOrEqual(first.height);
  }
});
