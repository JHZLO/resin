// The flowcharts kept in this browser: one entry of local storage for each, so two tabs that work on
// two of them never write over each other. A file the browser does not keep stays here as long as the
// page is open.

import { type Direction, FLOW_VIEWS, type FlowView } from "../../src/flow/index.ts";

export interface FlowFile {
  id: string;
  title: string;
  source: string;
  /** Which way it is read while it is laid out for you */
  direction: Direction;
  /** What is shown of a flow as is and to be. Without one a file with marks shows its changes, and
   *  any other file is one flow */
  view?: FlowView;
  /** When it last changed, in milliseconds */
  at: number;
}

const FILE = "resin.flow.file.";
const ACTIVE = "resin.flow.active";

/** A view that was stored or shared, when there is one of that name */
export const viewOf = (view: unknown): FlowView | undefined => FLOW_VIEWS.find((v) => v === view);

const isFile = (v: unknown): v is FlowFile => {
  const f = v as Partial<FlowFile> | null;
  return typeof f === "object" && f !== null && typeof f.id === "string" && typeof f.title === "string" && typeof f.source === "string" && typeof f.at === "number";
};

const same = (a: FlowFile, b: FlowFile) => a.source === b.source && a.title === b.title && a.direction === b.direction && a.view === b.view;

export class FlowFiles {
  private readonly storage: Storage | null;
  /** The last state of the files that could not be stored */
  private readonly loose = new Map<string, { file: FlowFile; before: FlowFile }>();
  constructor(storage: Storage | null) {
    this.storage = storage;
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
      return isFile(file) ? { ...file, direction: file.direction === "down" ? "down" : "right", view: viewOf(file.view) } : null;
    } catch {
      return null;
    }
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
      file = { ...file, id: crypto.randomUUID(), title: this.free(`${file.title} copy`) };
    }
    this.save(file, base);
    return file;
  }

  /** False when this browser does not keep it: storage is full or turned off */
  save(file: FlowFile, before = file): boolean {
    try {
      this.storage!.setItem(FILE + file.id, JSON.stringify(file));
      this.storage!.setItem(ACTIVE, file.id);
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

  remove(id: string): void {
    this.loose.delete(id);
    this.storage?.removeItem(FILE + id);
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
