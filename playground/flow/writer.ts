// Writing on the board: a text field that stands exactly where the text it changes is, with its type
// and its place, so a shape seems to be written on directly.

import type { FlowPoint } from "../../src/flow/index.ts";

/** How writing ended. "tab" goes on to the next shape */
export type Ending = "enter" | "tab" | "blur" | "escape";

export interface Page {
  /** The middle of the text; its left end for `align: "left"` */
  at: FlowPoint;
  /** Where the text wraps */
  width: number;
  text: string;
  /** Shown while there is no text */
  hint: string;
  /** What the field is called to a screen reader */
  label: string;
  look: "shape" | "solid" | "line" | "service";
  align?: "left";
}

export class Writer {
  private readonly box = document.createElement("label");
  private readonly field = document.createElement("textarea");
  private readonly input: (text: string) => void;
  private readonly done: (text: string, how: Ending) => void;
  /** The keyboard is here */
  open = false;
  /** What is written now is for a shape that is still being laid out; and how that writing ended */
  private early: { how: Ending | null } | null = null;
  /** The text can have lines of its own */
  private lines = true;
  private shift = false;

  constructor(content: HTMLElement, input: (text: string) => void, done: (text: string, how: Ending) => void) {
    this.input = input;
    this.done = done;
    this.box.className = "fl-write";
    this.box.hidden = true;
    this.field.rows = 1;
    this.field.spellcheck = false;
    this.field.setAttribute("autocomplete", "off");
    this.box.append(this.field);
    content.append(this.box);
    this.field.addEventListener("input", () => {
      this.grow();
      this.input(this.text);
    });
    this.field.addEventListener("keydown", (e) => {
      e.stopPropagation();
      this.shift = e.shiftKey;
      // The key that ends a composition is for the input method, not for the field
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter" && e.shiftKey && this.lines) return;
      if (e.key === "Enter" || e.key === "Tab" || e.key === "Escape") {
        e.preventDefault();
        this.end(e.key.toLowerCase() as Ending);
      }
    });
    // An Enter that ends a composition can still reach the field: a line break takes Shift
    this.field.addEventListener("beforeinput", (e) => {
      if (e.inputType === "insertLineBreak" && !this.shift) e.preventDefault();
    });
    this.field.addEventListener("blur", () => this.end("blur"));
  }

  /** What is drawn: the drawing breaks a line where it needs to, and only a shape has lines of its own */
  private get text(): string {
    const { value } = this.field;
    return this.lines ? value : value.replace(/\s+/g, " ").trim();
  }

  /** Take what is typed from now on, for a shape that comes in a moment */
  ready(): void {
    if (this.early) return;
    this.early = { how: null };
    this.lines = true;
    this.open = true;
    this.box.hidden = false;
    this.box.classList.add("is-early");
    this.field.value = "";
    this.field.focus({ preventScroll: true });
  }

  /** The shape does not come after all */
  rest(): void {
    if (this.early) this.close();
  }

  start(page: Page): void {
    const { early } = this;
    this.early = null;
    this.lines = page.look === "shape" || page.look === "solid";
    this.open = true;
    this.box.hidden = false;
    this.box.classList.remove("is-early");
    this.box.dataset.look = page.look;
    this.box.dataset.align = page.align ?? "center";
    this.box.style.left = `${page.at.x}px`;
    this.box.style.top = `${page.at.y}px`;
    this.box.style.setProperty("--w", `${page.width}px`);
    const typed = early !== null && this.field.value !== "";
    if (!typed) this.field.value = page.text;
    this.field.placeholder = page.hint;
    this.field.setAttribute("aria-label", page.label);
    this.grow();
    if (document.activeElement !== this.field) this.field.focus({ preventScroll: true });
    if (typed) this.input(this.text);
    else this.field.select();
    if (early?.how) this.end(early.how);
  }

  /** The file is going away. Even a field waiting for layout has to finish now. */
  commit(): void {
    this.early = null;
    this.end("blur");
  }

  private end(how: Ending): void {
    if (this.early) {
      if (how === "blur") return;
      this.early.how = how;
      this.field.readOnly = true;
      return;
    }
    if (!this.open) return;
    const text = this.text.trim();
    this.close();
    this.done(text, how);
  }

  private close(): void {
    this.open = false;
    this.early = null;
    this.box.hidden = true;
    this.field.readOnly = false;
  }

  private grow(): void {
    this.field.style.height = "0";
    this.field.style.height = `${this.field.scrollHeight}px`;
  }
}
