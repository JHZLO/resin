import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../src/language.ts";
import { Documents, WORKSPACE_KEY } from "./documents.ts";
import { readState } from "./share.ts";
const initial = readState({ code: "table a { id int pk }" })!;
function setup() {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  let time = 1000;
  let id = 0;
  return { values, storage, clock: () => ++time, id: () => String(++id) };
}
describe("local documents", () => {
  afterEach(() => setLanguage("en"));
  it("migrates the old document and keeps it when an example opens", () => {
    const s = setup();
    s.values.set("resin.playground", JSON.stringify({ ...initial, code: "table saved { id int pk }" }));
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    const first = docs.active;
    docs.create("Example", initial);
    const restored = new Documents(s.storage, initial);
    expect(restored.list()).toHaveLength(2);
    expect(restored.open(first.id)!.state.code).toContain("saved");
  });
  it("recovers a previous edit and also keeps the replaced version", () => {
    const s = setup();
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    docs.update({ ...initial, code: "new text" });
    const old = docs.active.revisions[0];
    expect(docs.restore(old.at)!.state.code).toBe(initial.code);
    expect(docs.active.revisions.some(r => r.code === "new text")).toBe(true);
  });
  it("retains the last persisted version on a quota error", () => {
    const s = setup();
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    docs.update(initial);
    const persisted = s.values.get(WORKSPACE_KEY);
    s.storage.setItem = () => { throw new Error("QuotaExceededError"); };
    expect(docs.update({ ...initial, code: "unsaved" })).toBe(false);
    expect(docs.active.state.code).toBe("unsaved");
    expect(docs.error).toContain("Download");
    expect(s.values.get(WORKSPACE_KEY)).toBe(persisted);
  });
  it("does not overwrite corrupt storage or another tab's changes", () => {
    const s = setup();
    s.values.set(WORKSPACE_KEY, "invalid json");
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    expect(docs.update(initial)).toBe(false);
    expect(s.values.get(WORKSPACE_KEY)).toBe("invalid json");
    s.values.delete(WORKSPACE_KEY);
    const a = new Documents(s.storage, initial, s.clock, s.id);
    a.update(initial);
    const b = new Documents(s.storage, initial, s.clock, s.id);
    a.rename(a.active.id, "Changed in another tab");
    expect(b.update({ ...initial, code: "tab b" })).toBe(false);
    expect(b.error).toContain("Another tab");
  });
  it("copies, renames and removes a document that is not open, and puts it back as it was", () => {
    const s = setup();
    const docs = new Documents(s.storage, { ...initial, reading: true }, s.clock, s.id);
    const first = docs.active;
    docs.saveView("Keys", { ...initial, columns: "keys" });
    docs.update({ ...initial, code: "edited", reading: true });
    const second = docs.create("Second", initial);
    const twin = docs.copy(first.id);
    docs.rename(first.id, "First");
    expect(docs.active.id).toBe(second.id);
    const copied = docs.list().find(d => d.id === twin)!;
    expect(copied).toMatchObject({ title: "Untitled copy", state: { code: "edited" }, revisions: [], views: [{ name: "Keys" }] });
    // A copy is there to be worked on
    expect(copied.state.reading).toBeUndefined();
    const before = docs.list();
    const gone = docs.remove(first.id)!;
    expect(new Documents(s.storage, initial).list().map(d => d.id)).not.toContain(first.id);
    docs.putBack(gone);
    expect(docs.list()).toEqual(before);
    expect(new Documents(s.storage, initial).list()).toEqual(before);
  });
  it("says so when a copy or a removal is not kept", () => {
    const s = setup();
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    const first = docs.active;
    docs.create("Second", initial);
    let said: string | null = null;
    docs.onChange = () => { said = docs.error; };
    s.storage.setItem = () => { throw new Error("QuotaExceededError"); };
    docs.copy(first.id);
    expect(said).toContain("could not be saved");
    said = null;
    docs.remove(first.id);
    expect(said).toContain("could not be saved");
  });
  it("does not remove the open document", () => {
    const s = setup();
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    expect(docs.remove(docs.active.id)).toBeNull();
    expect(docs.list()).toHaveLength(1);
  });
  it("keeps the time of the last change when a document is opened or looked at another way", () => {
    const s = setup();
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    const first = docs.active;
    docs.create("Second", initial);
    docs.open(first.id);
    docs.update({ ...first.state, columns: "keys" });
    expect(docs.active.updated).toBe(first.updated);
    docs.update({ ...first.state, code: "edited" });
    expect(docs.active.updated).toBeGreaterThan(first.updated);
  });
  it("saves a view without replacing the document when it is loaded", () => {
    const s = setup();
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    docs.saveView("Keys", { ...initial, columns: "keys" });
    docs.update({ ...initial, code: "updated" });
    expect(docs.active.views[0].state).not.toHaveProperty("code");
    expect(docs.active.state.code).toBe("updated");
  });
  it("puts an example nobody has changed into the language of the page, and leaves every other document alone", () => {
    const s = setup();
    const docs = new Documents(s.storage, initial, s.clock, s.id);
    const [shop, korean] = ["table shop { id int pk }", 'table shop "쇼핑몰" { id int pk }'];
    docs.create("Shop", { ...initial, code: `${shop} %% mine` });
    docs.create("Shop", { ...initial, code: shop, base: initial.code });
    const renamed = docs.create("My shop", { ...initial, code: shop });
    const untouched = docs.create("Shop", { ...initial, code: shop });
    const [before, saved] = [docs.list(), s.values.get(WORKSPACE_KEY)];
    setLanguage("ko");
    docs.translateExamples((source) => (source === shop ? korean : null));
    expect(s.values.get(WORKSPACE_KEY)).toBe(saved);
    expect(docs.list()).toEqual(before.map((d) => ({
      ...d,
      title: d.id === untouched.id ? "쇼핑몰" : d.title,
      state: [untouched.id, renamed.id].includes(d.id) ? { ...d.state, code: korean } : d.state,
    })));
  });
});
