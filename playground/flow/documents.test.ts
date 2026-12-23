import { describe, expect, it } from "vitest";
import { type FlowFile, FlowFiles } from "./documents.ts";

const setup = () => {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
    clear: () => values.clear(),
  };
  return { values, storage, files: new FlowFiles(storage) };
};
const file = (id: string, more: Partial<FlowFile> = {}): FlowFile => ({ id, title: `Flow ${id}`, source: "step a", direction: "right", at: 1, ...more });

describe("the flowcharts of this browser", () => {
  it("keeps every file on its own, and lists the one that changed last first", () => {
    const { storage, files } = setup();
    const [a, b, c] = [file("a", { at: 10 }), file("b", { at: 30, direction: "down" }), file("c", { at: 20 })];
    for (const f of [a, b, c]) expect(files.save(f)).toBe(true);
    files.save({ ...a, source: "step changed" });
    expect(new FlowFiles(storage).list()).toEqual([b, c, { ...a, source: "step changed" }]);
  });

  it("opens the file that was saved or opened last", () => {
    const { storage, files } = setup();
    expect(files.active()).toBeNull();
    const [a, b] = [file("a"), file("b")];
    files.save(a);
    files.save(b);
    expect(new FlowFiles(storage).active()).toEqual(b);
    files.open(a);
    expect(new FlowFiles(storage).active()).toEqual(a);
    files.remove("a");
    expect(files.active()).toBeNull();
    expect(files.list()).toEqual([b]);
  });

  it("does not write over a file another tab works on", () => {
    const { storage, files } = setup();
    const other = new FlowFiles(storage);
    files.save(file("a", { source: "step mine" }));
    other.save(file("b", { source: "step theirs" }));
    files.save(file("a", { source: "step mine2" }));
    expect(files.list().map((f) => f.source).sort()).toEqual(["step mine2", "step theirs"]);
  });

  it("names the entry another tab changes when it saves a file", () => {
    const { values, files } = setup();
    files.save(file("a"));
    expect(values.has(FlowFiles.key(file("a")))).toBe(true);
  });

  it("passes over entries that are broken or belong to something else", () => {
    const { values, files } = setup();
    files.save(file("a"));
    values.set(FlowFiles.key(file("x")), "{ not json");
    values.set(FlowFiles.key(file("y")), JSON.stringify({ id: "y", title: "No source" }));
    values.set(FlowFiles.key(file("z")), "null");
    values.set("resin.playground", JSON.stringify(file("schema")));
    expect(files.list().map((f) => f.id)).toEqual(["a"]);
    files.open(file("x"));
    expect(files.active()).toBeNull();
  });

  it("reads a file without a known direction to the right", () => {
    const { values, files } = setup();
    values.set(FlowFiles.key(file("a")), JSON.stringify({ ...file("a"), direction: undefined }));
    values.set(FlowFiles.key(file("b")), JSON.stringify({ ...file("b"), direction: "up" }));
    expect(files.list().map((f) => f.direction)).toEqual(["right", "right"]);
  });

  it("keeps the view of a flow as is and to be, and passes over one it does not know", () => {
    const { values, files } = setup();
    files.save(file("a", { view: "both" }));
    values.set(FlowFiles.key(file("b")), JSON.stringify({ ...file("b"), view: "sideways" }));
    expect(files.list().map((f) => f.view)).toEqual(["both", undefined]);
  });

  it("says so when the browser does not keep a file, and leaves the version it has", () => {
    const { storage, files } = setup();
    files.save(file("a", { source: "step kept" }));
    storage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    expect(files.save(file("a", { source: "step lost" }))).toBe(false);
    expect(files.active()!.source).toBe("step kept");
    expect(() => files.open(file("a"))).not.toThrow();
  });

  it("holds on to what the browser does not keep, until it does", () => {
    const { storage, files } = setup();
    files.save(file("a", { source: "step old" }));
    const { setItem } = storage;
    storage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    const [a, b] = [file("a", { source: "step new", at: 5 }), file("b", { at: 9 })];
    expect([files.save(a), files.save(b)]).toEqual([false, false]);
    a.source = "changed since";
    expect(files.list()).toEqual([b, { ...a, source: "step new" }]);
    storage.setItem = setItem;
    expect(files.save(b)).toBe(true);
    files.remove("a");
    expect(files.list()).toEqual([b]);
    expect(new FlowFiles(storage).list()).toEqual([b]);
  });

  it("works without a storage, as long as the page is open", () => {
    const files = new FlowFiles(null);
    expect(files.save(file("a"))).toBe(false);
    expect([files.list(), files.active(), files.free("Untitled")]).toEqual([[file("a")], null, "Untitled"]);
    expect(() => [files.open(file("a")), files.remove("a")]).not.toThrow();
    expect(files.list()).toEqual([]);
  });

  it("finds a title no file has", () => {
    const { files } = setup();
    expect(files.free("Untitled")).toBe("Untitled");
    files.save(file("a", { title: "Untitled" }));
    files.save(file("b", { title: "Untitled 3" }));
    expect(files.free("Untitled")).toBe("Untitled 2");
    files.save(file("c", { title: "Untitled 2" }));
    expect(files.free("Untitled")).toBe("Untitled 4");
  });
});
