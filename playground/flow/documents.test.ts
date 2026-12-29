import { describe, expect, it } from "vitest";
import { versionTime } from "../gallery.ts";
import { type FlowFile, FlowFiles, readLink } from "./documents.ts";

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

  it("reads the lanes of a file and of its versions, and nothing else in their place", () => {
    const { files, storage } = setup();
    const both = file("a", { source: "step b", lanes: true });
    files.save(both);
    files.checkpoint(both, false, 1);
    files.checkpoint(file("a", { source: "step b" }), false, 2);
    storage.setItem(FlowFiles.key(file("b")), JSON.stringify({ ...file("b"), lanes: "yes" }));
    expect(new FlowFiles(storage).list().map((f) => [f.id, f.lanes])).toEqual([["a", true], ["b", undefined]]);
    expect(files.versions("a").map((v) => v.lanes)).toEqual([undefined, true]);
    expect(files.changed(file("a", { source: "step b" }))?.lanes).toBe(true);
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

  it("keeps which file is only for reading, and takes nothing else for it", () => {
    const { values, files } = setup();
    files.save(file("a", { reading: true }));
    values.set(FlowFiles.key(file("b")), JSON.stringify({ ...file("b"), reading: "yes" }));
    expect(files.list().map((f) => f.reading)).toEqual([true, undefined]);
  });

  it("keeps which services are folded, and passes over what is no list of names", () => {
    const { values, files } = setup();
    files.save(file("a", { fold: ["mail", "orders"] }));
    values.set(FlowFiles.key(file("b")), JSON.stringify({ ...file("b"), fold: ["orders", 7, null, "mail", "orders"] }));
    for (const [id, fold] of Object.entries({ c: "orders", d: { 0: "orders" }, e: [], f: [{}] })) values.set(FlowFiles.key(file(id)), JSON.stringify({ ...file(id), fold }));
    expect(Object.fromEntries(files.list().map((f) => [f.id, f.fold]))).toEqual({ a: ["mail", "orders"], b: ["mail", "orders"], c: undefined, d: undefined, e: undefined, f: undefined });
  });

  it("tells files apart by their folded services, which are no part of the earlier versions", () => {
    const { storage, files } = setup();
    files.save(file("a"));
    files.checkpoint(file("a"), false, 10);
    files.save(file("a", { fold: ["orders"] }));
    files.checkpoint(file("a", { fold: ["orders"] }), false, 20);
    expect(new FlowFiles(storage).active()!.fold).toEqual(["orders"]);
    expect(files.changed(file("a"))).not.toBeNull();
    expect(files.changed(file("a", { fold: ["orders"] }))).toBeNull();
    expect(files.versions("a").map((v) => v.at)).toEqual([10]);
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

describe("a link to a flowchart", () => {
  it("carries the flowchart, how it is shown, and whether it is for reading", () => {
    const link = { title: "Refund", source: "step a", direction: "down", view: "both", reading: true };
    expect(readLink({ v: 1, ...link })).toEqual(link);
  });

  it("opens when it was made before it carried a view or was for reading", () => {
    expect(readLink({ v: 1, title: "Refund", source: "step a", direction: "right" })).toEqual({ title: "Refund", source: "step a", direction: "right" });
  });

  it("reads only what it understands", () => {
    const link = { title: 5, source: "step a", direction: "up", view: "sideways", reading: "yes", id: "x", at: 1, more: "?" };
    expect(readLink(link)).toEqual({ title: "Shared flowchart", source: "step a", direction: "right" });
    expect(readLink({ source: "step a", title: "a".repeat(200) })!.title).toHaveLength(120);
    for (const nothing of [null, 5, "step a", [], {}, { source: 5 }]) expect(readLink(nothing)).toBeNull();
  });
});

describe("earlier versions of a flowchart", () => {
  it("names the day in local time, including midnight and the year before this one", () => {
    const now = new Date(2026, 0, 1, 0, 7).getTime();
    expect(versionTime(new Date(2026, 0, 1, 0, 0).getTime(), now)).toBe("Today 00:00");
    expect(versionTime(new Date(2025, 11, 31, 23, 59).getTime(), now)).toBe("Yesterday 23:59");
    expect(versionTime(new Date(2025, 11, 30, 9, 8).getTime(), now)).toBe("Dec 30, 2025 09:08");
  });

  it("keeps the source and its settings apart from the file, and skips an unchanged version", () => {
    const { files, storage, values } = setup();
    const original = file("a", { source: "%% old\r\nservice `Web shop` { step pay }\r\n+ end done\r\n", direction: "down", view: "both" });
    files.save(original);
    files.checkpoint(original, true, 100);
    files.checkpoint({ ...original, title: "Orders" }, false, 101);
    // A page from before history still writes the file.
    storage.setItem(FlowFiles.key(original), JSON.stringify(file("a")));
    expect(new FlowFiles(storage).versions("a")).toEqual([{ at: 100, source: original.source, direction: "down", view: "both" }]);
    expect(values.size).toBe(3);
    expect(files.list()).toEqual([file("a")]);
    files.save({ ...original, id: "copy" });
    expect(files.versions("copy")).toEqual([]);
  });

  it("waits 30 seconds between automatic versions, even after a reload, and always keeps what a restore replaces", () => {
    const { files, storage } = setup();
    files.checkpoint(file("a"), true, 10);
    const again = new FlowFiles(storage);
    const changed = file("a", { source: "end done" });
    again.checkpoint(changed, true, 30_009);
    expect(again.versions("a")).toHaveLength(1);
    again.checkpoint(changed, true, 30_010);
    again.checkpoint(file("a"), false, 30_010);
    expect(again.versions("a").map(v => [v.at, v.source])).toEqual([[30_011, "step a"], [30_010, "end done"], [10, "step a"]]);
  });

  it("keeps the newest 20 in order when two tabs take turns, including changes of direction and view", () => {
    const { files, storage } = setup();
    const other = new FlowFiles(storage);
    for (let i = 1; i <= 22; i++) (i % 2 ? files : other).checkpoint(file("a", { source: `step n${i}` }), false, i);
    files.checkpoint(file("a", { source: "step n22", direction: "down" }), false, 23);
    other.checkpoint(file("a", { source: "step n22", direction: "down", view: "as-is" }), false, 24);
    expect(files.versions("a").map(v => v.at)).toEqual(Array.from({ length: 20 }, (_, i) => 24 - i));
    expect(other.versions("a")).toEqual(files.versions("a"));
  });

  it("recovers two simultaneous writes with the same timestamp without reviving a deleted history", () => {
    const { storage, files } = setup();
    const other = new FlowFiles(storage);
    const key = "resin.flow.history.a";
    // Both tabs saw an empty history before either write arrived.
    files.checkpoint(file("a"), false, 10);
    const sent = storage.getItem(key);
    storage.removeItem(key);
    other.checkpoint(file("a", { source: "end done" }), false, 10);
    other.followHistory(key, sent);
    other.followHistory(key, sent);
    expect(files.versions("a").map(v => v.source).sort()).toEqual(["end done", "step a"]);
    files.remove("a");
    other.followHistory(key, sent);
    expect(files.versions("a")).toEqual([]);
  });

  it("deletes and brings back the snapshots with their file", () => {
    const { files, storage, values } = setup();
    const a = file("a");
    files.save(a);
    files.checkpoint(a);
    const before = files.versions("a");
    const gone = files.remove("a");
    expect(new FlowFiles(storage).versions("a")).toEqual([]);
    expect(values.size).toBe(1);
    files.save(a);
    files.putBack(a.id, gone);
    expect(new FlowFiles(storage).versions("a")).toEqual(before);
  });

  it("makes room for the file by giving up the oldest snapshots first, across files", () => {
    const { files, storage, values } = setup();
    const a = file("a"), b = file("b");
    files.save(a);
    files.save(b);
    files.checkpoint(a, false, 1);
    files.checkpoint(b, false, 2);
    files.checkpoint({ ...a, source: "step next" }, false, 3);
    const { setItem } = storage;
    storage.setItem = (k, v) => {
      if (k === FlowFiles.key(b) && files.versions("a").length + files.versions("b").length > 1) throw new DOMException("Full", "QuotaExceededError");
      setItem(k, v);
    };
    const changed = { ...b, source: "step paid" };
    expect(files.save(changed)).toBe(true);
    expect(files.unsaved(changed)).toBe(false);
    expect(files.active()).toEqual(changed);
    expect(files.versions("a").map(v => v.at)).toEqual([3]);
    expect(files.versions("b")).toEqual([]);
    expect(values.get(FlowFiles.key(a))).toEqual(JSON.stringify(a));
  });

  it("keeps every snapshot when the file does not fit without them either", () => {
    const { files, storage } = setup();
    const a = file("a"), b = file("b");
    files.save(a);
    files.checkpoint(a, false, 1);
    files.checkpoint({ ...a, source: "step next" }, false, 2);
    files.checkpoint(b, false, 3);
    const before = [files.versions("a"), files.versions("b")];
    const { setItem } = storage;
    storage.setItem = (k, v) => {
      if (k === FlowFiles.key(a)) throw new DOMException("Full", "QuotaExceededError");
      setItem(k, v);
    };
    expect(files.save({ ...a, source: "step huge" })).toBe(false);
    expect([files.versions("a"), files.versions("b")]).toEqual(before);
  });

  it("keeps every snapshot when the browser refuses to store anything", () => {
    const { files, storage } = setup();
    files.checkpoint(file("a"), false, 1);
    storage.setItem = () => {
      throw new DOMException("Denied", "SecurityError");
    };
    expect(files.save(file("a"))).toBe(false);
    expect(files.versions("a")).toHaveLength(1);
  });

  it("drops old versions if a new one does not fit, and keeps the file when no history fits", () => {
    const { files, storage } = setup();
    const { setItem } = storage;
    const a = file("a");
    files.save(a);
    files.checkpoint(a);
    storage.setItem = (k, v) => {
      if (k.startsWith("resin.flow.history.") && JSON.parse(v).length > 1) throw new DOMException("Full", "QuotaExceededError");
      setItem(k, v);
    };
    files.checkpoint({ ...a, source: "step next" });
    expect(files.versions("a").map(v => v.source)).toEqual(["step next"]);
    storage.setItem = (k, v) => {
      if (files.versions("a").length) throw new DOMException("Full", "QuotaExceededError");
      setItem(k, v);
    };
    expect(files.save(a)).toBe(true);
    expect(files.versions("a")).toEqual([]);
  });

  it("ignores broken history and works without storage", () => {
    const { files, values } = setup();
    values.set("resin.flow.history.a", "{");
    expect(files.versions("a")).toEqual([]);
    values.set("resin.flow.history.a", JSON.stringify([null, {}, { at: 1e100, source: "" }, { source: "step ship", at: 5, view: "else" }]));
    expect(files.versions("a")).toEqual([{ at: 5, source: "step ship", direction: "right" }]);
    const off = new FlowFiles(null);
    off.checkpoint(file("a"));
    expect(off.versions("a")).toEqual([]);
  });
});
