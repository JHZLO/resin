import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compile, diff } from "../src/index.ts";
import { setLanguage } from "../src/language.ts";
import type { Model, ModelColumn } from "../src/model.ts";
import { columnDetails, serviceDetails, tableDetails } from "./details.ts";
import { VIEWER } from "./words.ts";

/** A DOM boundary for checking generated content and input callbacks without a browser dependency */
class ElementStub extends EventTarget {
  tag: string;
  className = "";
  dataset: Record<string, string> = {};
  children: (ElementStub | string)[] = [];
  scope = "";
  constructor(tag: string) { super(); this.tag = tag; }
  append(...children: (ElementStub | string)[]) { this.children.push(...children); }
  replaceChildren(...children: (ElementStub | string)[]) { this.children = children; }
  style: Record<string, string> = {};
  get firstChild(): ElementStub | string | null { return this.children[0] ?? null; }
  title = "";
  innerHTML = "";
  attributes: Record<string, string> = {};
  classList = { add: () => {}, remove: () => {}, toggle: () => {} };
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
  get textContent(): string { return this.children.map((c) => typeof c === "string" ? c : c.textContent).join(""); }
}

let selected: ElementStub | null;
beforeEach(() => {
  selected = null;
  vi.stubGlobal("document", { createElement: (tag: string) => new ElementStub(tag), createElementNS: (_: string, tag: string) => new ElementStub(tag) });
  vi.stubGlobal("getSelection", () => ({
    isCollapsed: selected === null,
    containsNode: (node: ElementStub) => node === selected,
    toString: () => selected ? "selected text" : "",
  }));
});
afterEach(() => vi.unstubAllGlobals());

const column = (name: string, extra: Partial<ModelColumn> = {}): ModelColumn => ({
  name, type: "bigint", nullable: false, pk: false, uk: false, ukName: null,
  enc: false, enumValues: null, index: null, description: null, ref: null, ...extra,
});
function model(): Model {
  return {
    services: [],
    tables: [
      { name: "parents", description: null, origin: "table", service: null, audit: null,
        columns: [column("tenant", { pk: true }), column("id", { pk: true })], constraints: [] },
      { name: "children", description: null, origin: "table", service: null, audit: null,
        columns: [column("id", { pk: true }), column("tenant"), column("parent_id"), column("status", {
          type: "varchar", nullable: true, enc: true, enumValues: ["ready", "done"], description: "<b>literal</b>",
        })], constraints: [{ kind: "index", name: "ix_parent", columns: ["tenant", "parent_id"] }],
        foreignKeys: [{ columns: ["tenant", "parent_id"], target: "parents", targetColumns: ["tenant", "id"], kind: "physical", name: "fk_parent" }] },
    ],
    relations: [{ parent: "parents", parentColumn: "tenant", parentColumns: ["tenant", "id"],
      child: "children", childColumn: "tenant", childColumns: ["tenant", "parent_id"], kind: "physical", one: false, optional: false, origin: "table" }],
  };
}

const element = (el: HTMLElement | null) => el as unknown as ElementStub;
const descendants = (el: ElementStub): ElementStub[] => [el, ...el.children.flatMap((c) => typeof c === "string" ? [] : descendants(c))];
const click = (el: ElementStub, detail = 1) => el.dispatchEvent(Object.assign(new Event("click"), { detail }));
const tab = (panel: ElementStub, id: string) => click(descendants(panel).find((el) => el.dataset.tab === id)!);
const row = (panel: ElementStub, name: string) => descendants(panel).find((el) => el.tag === "tr" && el.dataset.c === name)!;

describe("table and column details", () => {
  it("lists complete composite references and gives every member an FK key", () => {
    const m = model();
    const panel = element(tableDetails(m, "children", vi.fn(), vi.fn(), vi.fn()));
    const rows = descendants(panel).filter((el) => el.tag === "tr" && ["tenant", "parent_id"].includes(el.dataset.c));
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.textContent.startsWith("FK"))).toBe(true);
    tab(panel, "relations");
    expect(panel.textContent).toContain("parentstenant, idchildrentenant, parent_id");
    expect(panel.textContent).toContain("1 : N");
    const pop = element(columnDetails(m, "children", "parent_id", vi.fn()));
    expect(pop.textContent).toContain("Referencesparents (tenant, id), foreign key");
    const parent = element(columnDetails(m, "parents", "id", vi.fn()));
    expect(parent.textContent).toContain("Referenced bychildren (tenant, parent_id)");
    m.relations = [];
    expect(element(columnDetails(m, "children", "parent_id", vi.fn())).textContent).toMatch(/^FK/);
  });

  it("keeps enum, nullity, encryption, index columns, and literal descriptions in the panel", () => {
    const panel = element(tableDetails(model(), "children", vi.fn(), vi.fn(), vi.fn()));
    tab(panel, "columns"); // the panel keeps the tab the same table was last shown on
    const status = row(panel, "status");
    expect(status.textContent).toContain("status?");
    expect(status.textContent).toContain("<b>literal</b>");
    click(status);
    expect(panel.textContent).toContain("NullNULL");
    expect(panel.textContent).toContain("Valuesready/done");
    expect(panel.textContent).toContain("Storedencrypted");
    tab(panel, "indexes");
    expect(panel.textContent).toContain("ix_parenttenant, parent_id");
    tab(panel, "columns");
    click(row(panel, "parent_id"));
    expect(panel.textContent).toContain("ix_parent2 of 2");
  });

  it("ignores selected text only in the clicked row and lets keyboard picks proceed", () => {
    const pick = vi.fn();
    const panel = element(tableDetails(model(), "parents", vi.fn(), vi.fn(), vi.fn()));
    const picked = element(tableDetails(model(), "children", vi.fn(), pick, vi.fn()));
    void panel;
    const target = row(picked, "parent_id");
    selected = row(picked, "status");
    click(target);
    expect(pick).toHaveBeenLastCalledWith("children", "parent_id", true);
    const again = element(tableDetails(model(), "parents", vi.fn(), pick, vi.fn()));
    const other = row(again, "id");
    selected = other;
    pick.mockClear();
    click(other);
    expect(pick).not.toHaveBeenCalled();
    click(other, 0);
    expect(pick).toHaveBeenLastCalledWith("parents", "id", false);
    return;
  });

  it("copies the table's name from the panel's header", () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const panel = element(tableDetails(model(), "children", vi.fn(), vi.fn(), vi.fn()));
    const button = descendants(panel).find((x) => x.className === "d-copy" && x.title === "Copy table name")!;
    click(button);
    expect(writeText).toHaveBeenLastCalledWith("children");
  });

  it("copies a column's name from its row in the panel and from its popover", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const copyIn = (el: ElementStub) => descendants(el).find((x) => x.className === "d-copy" && x.title === "Copy column name")!;
    const panel = element(tableDetails(model(), "orphans", vi.fn(), vi.fn(), vi.fn()) ?? tableDetails(model(), "children", vi.fn(), vi.fn(), vi.fn()));
    click(row(panel, "parent_id"));
    const button = copyIn(panel);
    expect(button.title).toBe("Copy column name");
    click(button);
    expect(writeText).toHaveBeenLastCalledWith("parent_id");
    await Promise.resolve();
    expect(button.attributes["aria-label"]).toBe("Copied");
    writeText.mockImplementationOnce(() => Promise.reject(new Error("denied")));
    click(button);
    await Promise.resolve();
    await Promise.resolve();
    expect(button.attributes["aria-label"]).toBe("Copying is blocked in this browser");
    click(copyIn(element(columnDetails(model(), "parents", "tenant", vi.fn()))));
    expect(writeText).toHaveBeenLastCalledWith("tenant");
  });

  it("passes immediate motion for keyboard reference links", () => {
    const open = vi.fn();
    const pop = element(columnDetails(model(), "children", "parent_id", open));
    const link = descendants(pop).find((el) => el.tag === "button" && el.textContent === "parents")!;
    click(link, 0);
    expect(open).toHaveBeenLastCalledWith("parents", false);
    click(link);
    expect(open).toHaveBeenLastCalledWith("parents", true);
  });
});

describe("service details", () => {
  const ref = (child: string, childColumn: string, parent: string, kind: "physical" | "logical", one = false) =>
    ({ parent, parentColumn: "id", child, childColumn, kind, one, optional: false, origin: "table" as const });
  const services = (): Model => ({
    services: [{ name: "ordering", description: "Order service" }, { name: "accounts", description: "Accounts service" }],
    tables: [
      { name: "ordering.orders", label: "orders", description: "Orders", origin: "table", service: "ordering", audit: { method: "envers", columns: [] },
        columns: [column("id", { pk: true }), column("user_id"), column("owner_id")], constraints: [] },
      { name: "ordering.items", label: "items", description: null, origin: "table", service: "ordering", audit: null,
        columns: [column("id", { pk: true }), column("order_id")], constraints: [] },
      { name: "accounts.users", label: "users", description: null, origin: "external", service: "accounts", audit: null, columns: [column("id", { pk: true })], constraints: [] },
      { name: "shipments", description: null, origin: "table", service: null, audit: null, columns: [column("id", { pk: true }), column("order_id")], constraints: [] },
    ],
    relations: [
      ref("ordering.orders", "user_id", "accounts.users", "logical"),
      ref("ordering.orders", "owner_id", "accounts.users", "physical"),
      ref("ordering.items", "order_id", "ordering.orders", "physical"),
      ref("shipments", "order_id", "ordering.orders", "physical"),
    ],
  });

  it("answers what the service owns, what it depends on and what uses it", () => {
    const panel = element(serviceDetails(services(), "ordering", vi.fn(), vi.fn(), vi.fn()));
    expect(panel.textContent).toContain("Tables2Depends onaccountsUsed byshipments (no service)");
    expect(panel.textContent).toContain("TableColumnsDescriptionordersENVERS3Ordersitems2");
    // The reference inside the service is left to the panels of its tables
    expect(panel.textContent).not.toContain("items.order_id");
    expect(panel.textContent).toContain("accountsAccounts service2 references");
    expect(panel.textContent).toContain("orders.user_id~>users.idmany-to-one");
    expect(panel.textContent).toContain("No service1 reference");
    expect(panel.textContent).toContain("shipments.order_id->orders.idone-to-many");
  });

  it("marks a foreign key across services, which the checker warns about", () => {
    const panel = element(serviceDetails(services(), "ordering", vi.fn(), vi.fn(), vi.fn()));
    const arrows = descendants(panel).filter((el) => el.className.startsWith("t-arrow"));
    expect(arrows.map((el) => [el.textContent, el.className])).toEqual([
      ["~>", "t-arrow"],
      ["->", "t-arrow is-warn"],
      ["->", "t-arrow"],
    ]);
  });

  it("opens a table, a service, or the referencing column from the rows and names", () => {
    const open = vi.fn();
    const openService = vi.fn();
    const pick = vi.fn();
    const panel = element(serviceDetails(services(), "ordering", open, pick, openService));
    const rows = descendants(panel).filter((el) => el.tag === "tr");
    click(rows.find((el) => el.textContent.startsWith("items"))!);
    expect(open).toHaveBeenLastCalledWith("ordering.items", true);
    click(rows.find((el) => el.textContent.startsWith("orders.owner_id"))!, 0);
    expect(pick).toHaveBeenLastCalledWith("ordering.orders", "owner_id", false);
    click(descendants(panel).find((el) => el.tag === "button" && el.textContent === "accounts")!);
    expect(openService).toHaveBeenLastCalledWith("accounts", true);
    expect(serviceDetails(services(), "missing", vi.fn(), vi.fn(), vi.fn())).toBeNull();
  });
});

describe("the language of the panels", () => {
  afterEach(() => setLanguage("en"));

  /** Every text and label of the panels of `children`, tab by tab */
  function said(): string[] {
    const m = model();
    m.services = [{ name: "family", description: null }];
    for (const t of m.tables) t.service = "family";
    const table = element(tableDetails(m, "children", vi.fn(), vi.fn(), vi.fn(), { related: vi.fn() }));
    const seen: string[] = [];
    const read = (panel: ElementStub) => {
      for (const el of descendants(panel)) seen.push(el.title, el.attributes["aria-label"] ?? "", ...el.children.filter((c) => typeof c === "string"));
    };
    for (const id of ["columns", "indexes", "relations", "ddl"]) {
      tab(table, id);
      read(table);
    }
    tab(table, "columns");
    click(row(table, "status"));
    read(table);
    read(element(columnDetails(m, "children", "parent_id", vi.fn())));
    read(element(serviceDetails(m, "family", vi.fn(), vi.fn(), vi.fn())));
    return seen;
  }

  it.each([["ko", 0], ["ja", 1]] as const)("has no English left in %s, set after the panels have loaded", (language, at) => {
    const english = said().filter((text) => Object.hasOwn(VIEWER, text));
    expect(english.length).toBeGreaterThan(30);
    setLanguage(language);
    const texts = said();
    expect(texts.filter((text) => Object.hasOwn(VIEWER, text) && text !== "NULL")).toEqual([]);
    for (const text of english) expect(texts).toContain(VIEWER[text as keyof typeof VIEWER][at]);
  });

  it("says what changed in a column as the drawing does", () => {
    const table = (type: string) => compile(`table t {\n  id bigint pk\n  name ${type}\n}\n`).model!;
    setLanguage("ko");
    const panel = element(tableDetails(diff(table("varchar(20)"), table("varchar(32)")).model, "t", vi.fn(), vi.fn(), vi.fn()));
    tab(panel, "columns");
    click(row(panel, "name"));
    expect(panel.textContent).toContain("변경: 타입 varchar(20) → varchar(32)");
  });
});
