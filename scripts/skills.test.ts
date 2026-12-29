import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { decode, unpack } from "../playground/share.ts";
import { compileFlow, lintFlow } from "../src/flow/index.ts";
import { compile, lint } from "../src/index.ts";

const names = readdirSync("skills");
const skill = (name: string): string => readFileSync(`skills/${name}/SKILL.md`, "utf8");
const link = (name: string): string => resolve(`skills/${name}/scripts/link.mjs`);

// The script checks a document with npx. Here npx is this repository's command line, not the one on npm
const dir = mkdtempSync(join(tmpdir(), "resin-skills-"));
afterAll(() => rmSync(dir, { recursive: true }));
writeFileSync(join(dir, "npx"), `#!/bin/sh\nshift 2\nexec "${process.execPath}" "${resolve("src/cli.ts")}" "$@"\n`, { mode: 0o755 });
const run = (...args: string[]) => spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8", env: { ...process.env, PATH: dir + delimiter + process.env.PATH } });
const hash = (stdout: string): string => new URL(stdout.trim()).hash;

const ERD = "table users {\n  id  bigint  pk\n}\n";
const FLOW = '  start  a  "Here"\n- end    b  "There"\n+ end    b  "There, sooner"\n\n  a -> b\n';
writeFileSync(join(dir, "after.erd"), ERD);
writeFileSync(join(dir, "before.erd"), "table users {\n  id  int  pk\n}\n");
writeFileSync(join(dir, "broken.erd"), "table orders {\n  user_id  bigint  -> users\n}\n");
writeFileSync(join(dir, "move.flow"), FLOW);

describe("the agent skills", () => {
  it.each(names)("%s is named after its folder and says when to use it", (name) => {
    const head = /^---\n([\s\S]*?)\n---\n/.exec(skill(name))?.[1] ?? "";
    expect(/^name: (.*)$/m.exec(head)?.[1]).toBe(name);
    const description = /^description: (.*)$/m.exec(head)?.[1] ?? "";
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(1024);
  });

  it.each(names)("%s teaches documents that have no problems", (name) => {
    const examples = [...skill(name).matchAll(/^```(erd|flow)\n([\s\S]*?)^```$/gm)];
    expect(examples.length).toBeGreaterThan(0);
    for (const [, language, source] of examples) {
      if (language === "erd") {
        const { doc, diagnostics } = compile(source);
        expect([...diagnostics, ...lint(doc)]).toEqual([]);
      } else {
        const { doc, diagnostics } = compileFlow(source);
        expect([...diagnostics, ...lintFlow(doc)]).toEqual([]);
      }
    }
  });

  it("carry the same link script, and the plugin offers all of them", () => {
    expect(new Set(names.map((name) => readFileSync(link(name), "utf8"))).size).toBe(1);
    const { plugins } = JSON.parse(readFileSync(".claude-plugin/marketplace.json", "utf8")) as { plugins: { skills: string[] }[] };
    expect(plugins[0].skills).toEqual(names.map((name) => `./${name}`));
  });
});

describe("link.mjs", () => {
  it("links to a schema, and to what changed in it", async () => {
    expect((await decode(hash(run(link("resin-erd"), "after.erd").stdout)))?.code).toBe(ERD);
    expect(await decode(hash(run(link("resin-erd"), "after.erd", "--base", "before.erd").stdout))).toMatchObject({ code: ERD, base: expect.stringContaining("int") });
  });

  it("links to a flowchart with its title, direction and view", async () => {
    const { stdout } = run(link("resin-flow"), "move.flow", "--down", "--view", "both", "--title", "The move");
    expect(stdout).toContain("/playground/flow/#flow:");
    expect(await unpack(hash(stdout).slice("#flow:".length))).toEqual({ v: 1, title: "The move", source: FLOW, direction: "down", view: "both" });
    expect(await unpack(hash(run(link("resin-flow"), "move.flow").stdout).slice("#flow:".length))).toEqual({ v: 1, title: "move", source: FLOW, direction: "right" });
  });

  it("takes the document of a link back into a file, with the options for the same link", () => {
    const flow = run(link("resin-flow"), "move.flow", "--down", "--view", "both", "--title", "It's $(moved)").stdout.trim();
    const read = run(link("resin-flow"), "--read", `${flow}).`, "again.flow");
    expect(read.stdout).toBe("--down --view both --title='It'\\''s $(moved)'\n");
    expect(readFileSync(join(dir, "again.flow"), "utf8")).toBe(FLOW);

    const erd = run(link("resin-erd"), "after.erd", "--base", "before.erd").stdout.trim();
    run(link("resin-erd"), "--read", erd, "again.erd", "--base", "older.erd");
    expect(readFileSync(join(dir, "again.erd"), "utf8")).toBe(ERD);
    expect(readFileSync(join(dir, "older.erd"), "utf8")).toContain("int");
  });

  it("reads no link that is cut off or has no document, or into a file of the other language", () => {
    const flow = run(link("resin-flow"), "move.flow").stdout.trim();
    expect(run(link("resin-flow"), "--read", flow.split("#")[0], "none.flow")).toMatchObject({ status: 1, stderr: expect.stringContaining("no document in this link") });
    expect(run(link("resin-flow"), "--read", flow.slice(0, -20), "cut.flow")).toMatchObject({ status: 1, stderr: "the link is not complete\n" });
    expect(run(link("resin-flow"), "--read", flow, "wrong.erd")).toMatchObject({ status: 1, stderr: "the document of this link belongs in a .flow file\n" });
  });

  it("prints the problem, and no link, for a document with an error", () => {
    const { status, stdout, stderr } = run(link("resin-erd"), "broken.erd");
    expect(status).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("broken.erd:2:23: error: referenced table `users` is not in this document");
  });

  it("still links when npm cannot provide resin, and says that nothing was checked", () => {
    const offline = join(dir, "offline");
    mkdirSync(offline);
    writeFileSync(join(offline, "npx"), "#!/bin/sh\necho 'npm error code ETARGET' >&2\nexit 1\n", { mode: 0o755 });
    const { status, stdout, stderr } = spawnSync(process.execPath, [link("resin-flow"), "move.flow"], { cwd: dir, encoding: "utf8", env: { ...process.env, PATH: offline } });
    expect(status).toBe(0);
    expect(stdout).toContain("/playground/flow/#flow:");
    expect(stderr).toContain("move.flow was not checked");
  });
});
