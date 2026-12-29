// The flowcharts kept in this browser: one entry of local storage for each, so two tabs that work on
// two of them never write over each other. A file the browser does not keep stays here as long as the
// page is open.

import { type Direction, FLOW_VIEWS, type FlowView } from "../../src/flow/index.ts";
import { t } from "../words/flow.ts";

export interface FlowFile {
  id: string;
  title: string;
  source: string;
  /** Which way it is read while it is laid out for you */
  direction: Direction;
  /** What is shown of a flow as is and to be. Without one a file with marks shows its changes, and
   *  any other file is one flow */
  view?: FlowView;
  /** One lane for each service, while it is laid out for you */
  lanes?: true;
  /** It came with a link that is for reading: its text stays as it is, and it is not a file to work on */
  reading?: true;
  /** The services drawn as one card each, by name. A name the text no longer has does nothing */
  fold?: string[];
  /** When it last changed, in milliseconds */
  at: number;
}

/** What a link carries */
export type LinkedFlow = Omit<FlowFile, "id" | "at">;

export type Snapshot = Pick<FlowFile, "source" | "direction" | "view" | "lanes" | "at">;

const HISTORY = "resin.flow.history.";
const LIMIT = 20;
const FILE = "resin.flow.file.";
const ACTIVE = "resin.flow.active";

/** A view that was stored or shared, when there is one of that name */
export const viewOf = (view: unknown): FlowView | undefined => FLOW_VIEWS.find((v) => v === view);
/** A setting that is on or off, as it was stored or shared */
export const isOn = (setting: unknown): true | undefined => (setting === true ? true : undefined);

/** The names of folded services that were stored or shared, or undefined without any */
export function foldOf(fold: unknown): string[] | undefined {
  const names = Array.isArray(fold) ? [...new Set(fold.filter((name) => typeof name === "string"))].sort() : [];
  return names.length ? names : undefined;
}
export const sameFold = (a: Pick<FlowFile, "fold">, b: Pick<FlowFile, "fold">): boolean => JSON.stringify(a.fold) === JSON.stringify(b.fold);

/** How a flowchart is shown, as it was stored or shared: only what is understood */
const shownAs = (v: Partial<Record<"direction" | "view" | "lanes", unknown>>): Pick<Snapshot, "direction" | "view" | "lanes"> => ({
  direction: v.direction === "down" ? "down" : "right",
  view: viewOf(v.view),
  lanes: isOn(v.lanes),
});

const isFile = (v: unknown): v is FlowFile => {
  const f = v as Partial<FlowFile> | null;
  return typeof f === "object" && f !== null && typeof f.id === "string" && typeof f.title === "string" && typeof f.source === "string" && typeof f.at === "number";
};

/** The same flowchart, shown the same way */
export const matches = (a: Omit<Snapshot, "at">, b: Omit<Snapshot, "at">) => a.source === b.source && a.direction === b.direction && a.view === b.view && a.lanes === b.lanes;
const same = (a: FlowFile, b: FlowFile) => a.title === b.title && matches(a, b) && sameFold(a, b);

/** The flowchart in a link, or null when there is none. Anyone can write one: only what is understood is read */
export function readLink(value: unknown): LinkedFlow | null {
  const link = value as Record<string, unknown> | null;
  if (typeof link?.source !== "string") return null;
  return {
    title: typeof link.title === "string" ? link.title.slice(0, 120) : t("Shared flowchart"),
    source: link.source,
    ...shownAs(link),
    reading: isOn(link.reading),
    fold: foldOf(link.fold),
  };
}

export class FlowFiles {
  private readonly storage: Storage | null;
  private readonly shown: (file: FlowFile) => FlowFile;
  /** The last state of the files that could not be stored */
  private readonly loose = new Map<string, { file: FlowFile; before: FlowFile }>();
  private readonly last = new Map<string, number>();
  /** `shown`: how a kept file comes out */
  constructor(storage: Storage | null, shown = (file: FlowFile): FlowFile => file) {
    this.storage = storage;
    this.shown = shown;
  }

  /** Every file, the one that changed last first */
  list(): FlowFile[] {
    const files: FlowFile[] = [];
    for (let i = 0; i < (this.storage?.length ?? 0); i++) {
      const key = this.storage!.key(i);
      const file = key?.startsWith(FILE) ? this.read(key) : null;
      if (file && !this.loose.has(file.id)) files.push(file);
    }
    for (const { file } of this.loose.values()) files.push({ ...file });
    return files.sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1));
  }

  private read(key: string): FlowFile | null {
    try {
      const file: unknown = JSON.parse(this.storage!.getItem(key)!);
      return isFile(file) ? this.shown({ ...file, ...shownAs(file), reading: isOn(file.reading), fold: foldOf(file.fold) }) : null;
    } catch {
      return null;
    }
  }

  has(id: string): boolean {
    return this.storage?.getItem(FILE + id) != null;
  }

  /** The file that was open last */
  active(): FlowFile | null {
    const id = this.storage?.getItem(ACTIVE);
    return id ? this.read(FILE + id) : null;
  }

  /** The version another tab kept, if different from this one. */
  changed(file: FlowFile): FlowFile | null {
    const other = this.read(FlowFiles.key(file));
    return other && !same(other, file) ? other : null;
  }

  unsaved(file: FlowFile): boolean {
    return this.loose.has(file.id);
  }

  /** Keep the original for the other tab when both changed the same file. */
  update(file: FlowFile, before: FlowFile): FlowFile {
    const other = this.changed(file);
    const base = this.loose.get(file.id)?.before ?? before;
    if (other && !same(other, base)) {
      this.loose.delete(file.id);
      file = { ...file, id: crypto.randomUUID(), title: this.free(t("{title} copy", { title: file.title })) };
    }
    this.save(file, base);
    return file;
  }

  /** Newest first. Read afresh before adding to what another tab may have kept. */
  versions(id: string): Snapshot[] {
    return this.readVersions(this.storage?.getItem(HISTORY + id) ?? null);
  }

  private readVersions(value: string | null): Snapshot[] {
    if (!value) return [];
    try {
      const raw = JSON.parse(value);
      if (!Array.isArray(raw)) return [];
      return raw.flatMap((v): Snapshot[] => typeof v?.source === "string" && Number.isSafeInteger(v.at) && Number.isFinite(new Date(v.at).getTime())
        ? [{ source: v.source, ...shownAs(v), at: v.at }] : [])
        .sort((a, b) => b.at - a.at).slice(0, LIMIT);
    } catch {
      return [];
    }
  }

  checkpoint(file: FlowFile, automatic = false, now = Date.now()): void {
    const { id, source, direction, view, lanes } = file;
    // An ordinary save inside the interval need not read or write any history.
    if (!this.storage || (automatic && now - (this.last.get(id) ?? -Infinity) < 30_000)) return;
    const versions = this.versions(id);
    const latest = versions[0];
    if (latest) {
      this.last.set(id, latest.at);
      if ((automatic && now - latest.at < 30_000) || matches(latest, file)) return;
    }
    this.storeVersions(id, [{ source, direction, view, lanes, at: Math.max(now, (latest?.at ?? 0) + 1) }, ...versions]);
  }

  /** Two tabs can read the same list before either writes. The storage event carries the other edit. */
  followHistory(key: string | null, value: string | null): void {
    if (!key?.startsWith(HISTORY)) return;
    const id = key.slice(HISTORY.length);
    this.last.delete(id);
    const kept = this.storage?.getItem(key);
    if (!kept || !value || kept === value) return;
    const [other] = this.readVersions(value);
    if (other) this.putBack(id, [other]);
  }

  putBack(id: string, versions: Snapshot[]): void {
    if (!versions.length) return;
    const current = this.versions(id);
    const missing = versions.filter(v => !current.some(c => c.at === v.at && matches(c, v)));
    if (missing.length) this.storeVersions(id, [...current, ...missing].sort((a, b) => b.at - a.at));
  }

  private storeVersions(id: string, versions: Snapshot[]): void {
    try {
      this.write(HISTORY + id, versions.slice(0, LIMIT));
      this.last.set(id, versions[0].at);
    } catch {
      // A snapshot that does not fit must never stop a save.
    }
  }

  private write(key: string, value: string | Snapshot[]): void {
    const storage = this.storage!;
    let refusal: unknown;
    const attempt = () => {
      try {
        storage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
        return true;
      } catch (error) {
        // Firefox has another name for a full store. Any other refusal is not about room
        if (!(error instanceof Error && /quota/i.test(error.name))) throw error;
        refusal = error;
        return false;
      }
    };
    if (attempt()) return;

    // Only a full store pays for reading the histories. Give up the oldest across all files first.
    const histories = new Map<string, Snapshot[]>();
    if (typeof value !== "string") histories.set(key, value);
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith(HISTORY) && k !== key) histories.set(k, this.versions(k.slice(HISTORY.length)));
    }
    const before = [...histories.keys()].flatMap((k) => (k === key ? [] : [[k, storage.getItem(k)!] as const]));
    const oldest = [...histories].flatMap(([k, list]) => list.length ? list.map(v => ({ k, at: v.at })) : [{ k, at: -Infinity }]).sort((a, b) => a.at - b.at);
    for (const { k } of oldest) {
      const list = histories.get(k)!;
      list.pop();
      if (k === key) {
        if (!list.length) break;
      } else if (list.length) storage.setItem(k, JSON.stringify(list));
      else {
        storage.removeItem(k);
        this.last.delete(k.slice(HISTORY.length));
      }
      if (attempt()) return;
    }
    // It does not fit without them either, so they stay
    for (const [k, kept] of before) storage.setItem(k, kept);
    throw refusal;
  }

  /** False when this browser does not keep it: storage is full or turned off */
  save(file: FlowFile, before = file): boolean {
    try {
      this.write(FILE + file.id, JSON.stringify(file));
      this.write(ACTIVE, file.id);
      this.loose.delete(file.id);
      return true;
    } catch {
      this.loose.set(file.id, { file: { ...file }, before: { ...before } });
      return false;
    }
  }

  open(file: FlowFile): void {
    try {
      this.storage?.setItem(ACTIVE, file.id);
    } catch {
      /* the next visit opens the one before it */
    }
  }

  remove(id: string): Snapshot[] {
    const versions = this.versions(id);
    this.loose.delete(id);
    this.last.delete(id);
    this.storage?.removeItem(FILE + id);
    this.storage?.removeItem(HISTORY + id);
    return versions;
  }

  /** The storage key another tab writes when it changes this file */
  static key(file: FlowFile): string {
    return FILE + file.id;
  }

  /** A title no file has: `Untitled`, then `Untitled 2` */
  free(title: string): string {
    const taken = new Set(this.list().map((f) => f.title));
    for (let i = 1; ; i++) {
      const next = i === 1 ? title : `${title} ${i}`;
      if (!taken.has(next)) return next;
    }
  }
}
