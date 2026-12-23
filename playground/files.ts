// Reading a file, and saving what a page made to one

export function saveFile(contents: BlobPart, name: string, type = "text/plain"): void {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** The text of a file a person picked. What it throws is said to them */
export async function readFile(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose a file smaller than 10 MB.");
  try { return await file.text(); } catch { throw new Error("The file could not be read. Try opening it again."); }
}
export const fileName = (title: string) => (title.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/^[-.]+/, "") || "schema").replace(/\.(?:erd|flow)$/, "");

/** An SVG as a PNG at twice its size, or as large as a canvas may be */
export async function svgToPng(svg: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const scale = Math.min(2, 8192 / Math.max(img.width, img.height), Math.sqrt(32_000_000 / (img.width * img.height)));
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("PNG export is unavailable");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("PNG export failed")), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}
