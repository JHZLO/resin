// The edges that are dragged to resize what they belong to: the editor's on both pages of the
// playground, and the side panel's on the page for ERDs.

/** `wider`: 1 if it gets wider to the right, -1 to the left. `keep` is false during a drag and true at its end */
export function edge(handle: HTMLElement, wider: 1 | -1, width: () => number, set: (width: number, keep: boolean) => void, reset: () => void): void {
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add("is-dragging");
    document.body.classList.add("is-resizing");
    const start = width();
    let last: number | null = null;
    const move = (m: PointerEvent) => set((last = start + (m.clientX - e.clientX) * wider), false);
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      handle.classList.remove("is-dragging");
      document.body.classList.remove("is-resizing");
      if (last !== null) set(last, true);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  });
  handle.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    set(width() + (e.key === "ArrowRight" ? 24 : -24) * wider, true);
  });
  handle.addEventListener("dblclick", reset);
}

const STORE = "resin.editor.width";
const LEAST = 320;
/** Left for the board, with the 14px around the editor */
const BOARD = 380;

/** The editor's right edge. Its width is kept for both pages; without one, each has its own (`--pane`) */
export function editorEdge(): void {
  const handle = document.getElementById("pane-edge")!;
  const pane = document.getElementById("source")!;
  // Each gets the width itself: from the body it would restyle the whole drawing on every move
  const placed = document.querySelectorAll<HTMLElement>(".pane-source, .pane-edge, .pane-diagram, .pane-board, .toast");
  let wanted: number | null = null;
  const apply = () => {
    const most = Math.max(LEAST, innerWidth - BOARD);
    for (const { style } of placed) {
      if (wanted === null) style.removeProperty("--pane");
      else style.setProperty("--pane", `${Math.round(Math.min(most, Math.max(LEAST, wanted)))}px`);
    }
    handle.setAttribute("aria-valuemin", String(LEAST));
    handle.setAttribute("aria-valuemax", String(most));
    handle.setAttribute("aria-valuenow", String(pane.offsetWidth));
  };
  const set = (width: number | null, keep: boolean) => {
    wanted = width;
    apply();
    if (!keep) return;
    try {
      if (width === null) localStorage.removeItem(STORE);
      else localStorage.setItem(STORE, String((wanted = pane.offsetWidth)));
    } catch {
      /* the width lasts for this visit */
    }
  };
  try {
    wanted = Number(localStorage.getItem(STORE)) || null;
  } catch {
    /* as wide as the page has it */
  }
  edge(handle, 1, () => pane.offsetWidth, set, () => set(null, true));
  window.addEventListener("resize", apply);
  apply();
}
