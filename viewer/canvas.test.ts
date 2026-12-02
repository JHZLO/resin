import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Canvas, hitOf } from "./canvas.ts";

/** An element of the drawing: its classes and data, inside a parent */
interface Fake {
  classes: string[];
  dataset: Record<string, string>;
  parent: Fake | null;
}
const fake = (classes: string[], dataset: Record<string, string> = {}, parent: Fake | null = null): Fake => ({ classes, dataset, parent });
/** `closest` for single-class selectors, which is all hitOf asks */
function target(el: Fake): Element {
  const closest = (selector: string): unknown => {
    const wanted = selector.slice(1);
    for (let at: Fake | null = el; at; at = at.parent) if (at.classes.includes(wanted)) return wrap(at);
    return null;
  };
  const wrap = (at: Fake): unknown => ({ dataset: at.dataset, closest: (s: string) => target(at).closest(s) });
  return { closest } as unknown as Element;
}

describe("hitOf", () => {
  const card = fake(["rz-t"], { t: "orders" });
  const head = fake(["rz-head"], {}, card);
  const row = fake(["rz-c"], { c: "user_id" }, card);

  it("tells a table's header from its rows and its body", () => {
    expect(hitOf(target(head))).toEqual({ table: "orders", column: null, rowTable: null, service: null, header: true });
    expect(hitOf(target(row))).toEqual({ table: "orders", column: "user_id", rowTable: null, service: null, header: false });
    expect(hitOf(target(card))).toEqual({ table: "orders", column: null, rowTable: null, service: null, header: false });
  });

  it("reads a folded service's card as the service, and its rows as tables", () => {
    const folded = fake(["rz-t"], { t: "service `ordering`", svc: "ordering" });
    const folderRow = fake(["rz-c"], { c: "orders", table: "ordering.orders" }, folded);
    expect(hitOf(target(fake(["rz-head"], {}, folded)))).toMatchObject({ service: "ordering", header: true });
    expect(hitOf(target(folderRow))).toMatchObject({ service: "ordering", rowTable: "ordering.orders", header: false });
  });

  it("reads the label of a service's area as that service", () => {
    const area = fake(["rz-svc"], { svc: "billing" });
    expect(hitOf(target(fake(["rz-svc-head"], {}, area)))).toEqual({ table: null, column: null, rowTable: null, service: "billing", header: true });
    expect(hitOf(target(fake(["rz-grid"])))).toEqual({ table: null, column: null, rowTable: null, service: null, header: false });
  });
});

class Surface extends EventTarget {
  clientWidth = 1000;
  clientHeight = 800;
  props = new Map<string, string>();
  style = { transition: "", transform: "", backgroundColor: "", setProperty: (name: string, value: string) => this.props.set(name, value) };
  classes = new Set<string>();
  classList = {
    add: (name: string) => this.classes.add(name),
    remove: (name: string) => this.classes.delete(name),
    toggle: (name: string, on: boolean) => (on ? this.classes.add(name) : this.classes.delete(name)),
  };
  content = Object.assign(new EventTarget(), { style: { transition: "", transform: "" }, replaceChildren: () => {}, querySelector: () => null });
  querySelector(selector: string) { return selector === ":scope > .rz-content" ? this.content : null; }
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("CSS", { escape: (s: string) => s });
});
afterEach(() => vi.unstubAllGlobals());

function setup() {
  const viewport = new Surface();
  const canvas = new Canvas(viewport as unknown as HTMLElement);
  return { viewport, canvas };
}

describe("Canvas", () => {
  it("takes the viewport over and leaves the stage out of the drawing, light or dark", () => {
    const { viewport, canvas } = setup();
    expect(viewport.classes.has("rz-viewer")).toBe(true);
    expect(canvas.look()).toBe("light");
    expect(canvas.drawOptions()).toEqual({ look: "light", stage: false });
    expect(viewport.props.get("--rz-grid-dot")).toBe("#C7C7CC");
    canvas.setLook(true);
    expect(canvas.look()).toBe("dark");
    expect(canvas.drawOptions()).toEqual({ look: "dark", stage: false });
    expect(viewport.props.get("--rz-grid-dot")).toBe("#38383A");
  });

  it("keeps a dot of the grid at the drawing's origin as the view pans and zooms", () => {
    const { viewport, canvas } = setup();
    expect([...["size", "x", "y"].map((k) => viewport.props.get(`--rz-grid-${k}`))]).toEqual(["24px", "-12px", "-12px"]);
    canvas.view.zoomBy(2, 100, 50);
    // Twice the size: a 48px tile whose dot, in its middle, lands where the drawing's origin now is
    const { x, y, scale } = canvas.view;
    expect(scale).toBe(2);
    expect(viewport.props.get("--rz-grid-size")).toBe("48px");
    expect(viewport.props.get("--rz-grid-x")).toBe(`${x - 24}px`);
    expect(viewport.props.get("--rz-grid-y")).toBe(`${y - 24}px`);
    expect(viewport.props.get("--rz-grid-ms")).toBe("0ms");
    canvas.view.zoomBy(0.75, undefined, undefined, true);
    expect(viewport.props.get("--rz-grid-ms")).toBe("200ms");
    // Far out, every fifth dot stays
    canvas.view.zoomBy(0.1);
    expect(canvas.view.scale).toBeCloseTo(0.15);
    expect(viewport.props.get("--rz-grid-size")).toBe(`${24 * canvas.view.scale * 5}px`);
  });

  it("brings a table clear of a panel over the right edge, and leaves one already clear where it is", () => {
    const { canvas } = setup();
    canvas.view.setSize(2000, 1000);
    canvas.boxes = [{ table: "orders", x: 1500, y: 400, w: 200, h: 100 }];
    const center = vi.spyOn(canvas.view, "centerOn");
    canvas.reveal("orders", 400, true, false);
    expect(center).toHaveBeenCalledWith(1600, 450, 400, false);
    center.mockClear();
    canvas.boxes = [{ table: "orders", x: 10, y: 10, w: 200, h: 100 }];
    canvas.reveal("orders", 400, true, false);
    expect(center).not.toHaveBeenCalled();
  });

  it("shows and hides the dot grid", () => {
    const { viewport, canvas } = setup();
    canvas.setGrid(true);
    expect(viewport.classes.has("is-grid")).toBe(true);
    canvas.setGrid(false);
    expect(viewport.classes.has("is-grid")).toBe(false);
  });
});
