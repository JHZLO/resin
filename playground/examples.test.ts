import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compileFlow } from "../src/flow/index.ts";
import { compile, format } from "../src/index.ts";

const NAMES = ["checkout.flow", "order.erd", "refund.flow", "shop.erd"] as const;
const read = (path: string) => readFileSync(new URL(`../examples/${path}`, import.meta.url), "utf8");
const compiled = (name: string, source: string) => (name.endsWith(".flow") ? compileFlow(source) : compile(source));

const ANSWERS: Record<string, string> = { yes: "yes", 예: "yes", はい: "yes", no: "no", 아니요: "no", いいえ: "no" };
/** A model without its texts, but for what an answer means */
const structure = (model: unknown) =>
  JSON.parse(JSON.stringify(model, (key, value) => (key === "details" ? value.length : /^(label|description)$/.test(key) && value ? (ANSWERS[value] ?? "text") : value)));

describe.each(["ko", "ja"])("examples/%s", (language) => {
  it.each(NAMES)("%s says what the English example says", (name) => {
    const [english, source] = [read(name), read(`${language}/${name}`)];
    const { model, diagnostics } = compiled(name, source);
    expect(diagnostics).toEqual([]);
    expect(structure(model)).toEqual(structure(compiled(name, english).model));
    // Only comments and texts are in the language of the reader
    const code = (text: string) => text.replace(/%%.*/g, "%%").replace(/"[^"]*"/g, '""');
    expect(code(source)).toBe(code(english));
    if (name.endsWith(".erd")) expect(format(source).text).toBe(source);
  });
});

describe("the examples of a page", async () => {
  const bundle = await build({
    entryPoints: [new URL("examples.ts", import.meta.url).pathname],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "examples",
    loader: { ".erd": "text", ".flow": "text" },
  });
  const load = (lang: string): typeof import("./examples.ts") => {
    vi.stubGlobal("document", { documentElement: { lang } });
    return new Function(`${bundle.outputFiles[0].text}; return examples;`)();
  };
  afterEach(() => vi.unstubAllGlobals());

  it.each([["en", ""], ["ko", "ko/"], ["ja", "ja/"]])("are in its language: %s", (language, folder) => {
    const { inThisLanguage, ...own } = load(language);
    expect(own).toEqual(Object.fromEntries(NAMES.map((name) => [name.split(".")[0], read(folder + name)])));
    for (const name of NAMES) {
      for (const from of ["", "ko/", "ja/"]) expect(inThisLanguage(read(from + name))).toBe(read(folder + name));
      expect(inThisLanguage(`${read(name)}%% changed`)).toBeNull();
    }
  });
});
