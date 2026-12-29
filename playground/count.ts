// What visitors do in the playground, for the numbers of the site (scripts/build-site.mjs loads the counter).
// Only the names below are sent, once for each opening of a page, and nothing of a document.

declare global {
  interface Window {
    goatcounter?: { count?(event: { path: string; event: true }): void };
  }
}

const counted = new Set<string>();

export function countUse(what: "edit" | "share" | "export"): void {
  if (counted.has(what) || !window.goatcounter?.count) return;
  counted.add(what);
  try {
    window.goatcounter.count({ path: `${location.pathname.includes("/flow/") ? "flow" : "erd"}-${what}`, event: true });
  } catch {
    /* the counter reads localStorage, which can throw: what the visitor does goes on */
  }
}
