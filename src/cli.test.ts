import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const dir = mkdtempSync(join(tmpdir(), "resin-cli-test-"));
const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));
const valid = join(dir, "schema.erd");
const invalid = join(dir, "broken.erd");
const empty = join(dir, "empty.erd");
const sql = join(dir, "empty.sql");
const lint = join(dir, "lint.erd");
const flow = join(dir, "pay.flow");
const brokenFlow = join(dir, "broken.flow");
writeFileSync(valid, "table users {\n  id bigint pk\n}\n");
writeFileSync(invalid, "table broken {\n  id bigint pk\n");
writeFileSync(empty, "");
writeFileSync(sql, "SELECT 1;\n");
writeFileSync(lint, "table users {\n  name varchar\n}\n");
writeFileSync(flow, 'start  cart  "Cart is ready"\nstep   pay   "Charge the card"\nend    done\n\ncart -> pay\npay ~> done  "receipt"\n');
writeFileSync(brokenFlow, "start cart\n\ncart -> pay\n");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", cwd: dir, env: { ...process.env, NODE_NO_WARNINGS: "1" } });

describe("the command line", () => {
  it("prints help successfully without a file, exactly as documented", () => {
    const result = run("--help");
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    const docs = readFileSync(new URL("../docs/guide/cli.md", import.meta.url), "utf8");
    expect(result.stdout.trim()).toBe(/```text\n([\s\S]*?)\n```/.exec(docs)![1]);
  });

  it("finishes writing the usage message to a pipe before exiting with two", () => {
    const result = run("--" + "x".repeat(100_000));
    expect(result.status).toBe(2);
    expect(result.stderr.endsWith("treat the remaining arguments as file names\n")).toBe(true);
  });

  it.each([[], [valid, "--unknown"], [valid, "--look"], [valid, "--look", "wrong"], [valid, "extra.erd"], ["diff", valid], [valid, "--model", "--ast"], [valid, "--keys", "--names"], [valid, "--names", "--services"], [valid, "--services", "--model"], [valid, "--infer-refs"], [valid, "--markdown"], [valid, "--from-sql", "--curved"], ["diff", valid, valid, "--lint"], [valid, "--look", "graphite", "--look", "dark"], ["fmt"], ["fmt", valid, "--model"], ["fmt", valid, "--curved"], [valid, "--check"], ["diff", valid, valid, "--check"], [valid, "--to-sql"], [valid, "--to-sql", "db2"], [valid, "--service", "a"], [valid, "--to-sql", "mysql", "--curved"], [valid, "--to-sql", "mysql", "--model"], ["fmt", valid, "--to-sql", "mysql"], [flow, "--look", "wrong"], [flow, "--model", "--lint"], [flow, "--model", "--down"], [flow, flow], [flow, "--view"], [flow, "--view", "before"], [flow, "--view", "both", "--model"], [flow, "--services", "--model"], [flow, "--services", "--markdown"], [flow, "--markdown", "--lint"], [flow, "--markdown", "--view", "as-is"], [valid, "--view", "both"], ["diff", valid, valid, "--view", "both"], ["diff", flow, flow, "--lint"]])("rejects invalid arguments: %j", (...args) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("usage: resin");
  });

  it.each([[], ["--model"], ["--ast"], ["--lint"], ["--to-sql", "postgres"]])("keeps stdout empty on compile errors: %j", (...args) => {
    const result = run(invalid, ...args);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("error:");
  });

  it("reports a missing file without printing a stack or output", () => {
    const result = run(join(dir, "missing.erd"), "--model");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("ENOENT");
    expect(result.stderr).not.toContain("at ");
  });

  it("prints valid model and syntax tree JSON", () => {
    for (const flag of ["--model", "--ast"]) {
      const result = run(valid, flag);
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout).tables).toHaveLength(1);
    }
  });

  it("supports file names that look like options after the separator", () => {
    writeFileSync(join(dir, "--model"), readFileSync(valid));
    const result = run("--model", "--", "--model");
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).tables[0].name).toBe("users");
  });

  it("reports lint findings on stderr and exits with one", () => {
    const result = run(lint, "--lint");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("[no-pk]");
  });

  it("does not emit a conversion when SQL creates no table", () => {
    const result = run(sql, "--from-sql");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("no CREATE TABLE");
  });

  it("compares an empty schema and rejects errors in either version", () => {
    const added = run("diff", empty, valid, "--markdown");
    expect(added.status).toBe(0);
    expect(added.stdout).toContain("table `users` added");
    for (const paths of [[invalid, valid], [valid, invalid]]) {
      const result = run("diff", ...paths, "--markdown");
      expect(result.status).toBe(1);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("error:");
    }
  });

  it("rewrites files in the layout, prints the ones it changed, and leaves formatted ones alone", () => {
    const messy = join(dir, "messy.erd");
    const tidy = join(dir, "tidy.erd");
    writeFileSync(messy, "table users {\nid bigint pk\n  name varchar(80)\n}");
    writeFileSync(tidy, "table users {\n  id  bigint  pk\n}\n");
    const first = run("fmt", messy, tidy);
    expect(first.status).toBe(0);
    expect(first.stderr).toBe("");
    expect(first.stdout).toBe(`${messy}\n`);
    expect(readFileSync(messy, "utf8")).toBe("table users {\n  id    bigint       pk\n  name  varchar(80)\n}\n");
    const again = run("fmt", messy);
    expect(again.status).toBe(0);
    expect(again.stdout).toBe("");
  });

  it("checks the layout without writing, and exits with one when a file is not formatted", () => {
    const messy = join(dir, "check.erd");
    const tidy = join(dir, "check-tidy.erd");
    writeFileSync(messy, "table users { id bigint pk }\n");
    writeFileSync(tidy, "table users {\n  id  bigint  pk\n}\n");
    const result = run("fmt", "--check", tidy, messy);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe(`${messy}\n`);
    expect(readFileSync(messy, "utf8")).toBe("table users { id bigint pk }\n");
    expect(run("fmt", tidy, "--check").status).toBe(0);
  });

  it("leaves a file with syntax errors as it is and reports them", () => {
    const before = readFileSync(invalid, "utf8");
    const result = run("fmt", invalid);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("error: table `broken` is missing its closing `}`");
    expect(readFileSync(invalid, "utf8")).toBe(before);
  });

  it("prints SQL DDL for a database, with notes on stderr", () => {
    const result = run(valid, "--to-sql", "postgres");
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toBe("-- Generated by resin for PostgreSQL\n\nCREATE TABLE users (\n  id  bigint  NOT NULL,\n  PRIMARY KEY (id)\n);\n");
    const indexed = join(dir, "indexed.erd");
    writeFileSync(indexed, "table users {\n  id    bigint   pk\n  name  varchar  index\n}\n");
    const sqlite = run(indexed, "--to-sql", "sqlite");
    expect(sqlite.status).toBe(0);
    expect(sqlite.stderr).toBe(`${indexed}: note: the index on users (name) has no name, which SQLite needs: named ix_users_name\n`);
    expect(sqlite.stdout).toContain("CREATE INDEX ix_users_name ON users (name);");
  });

  it("leaves the parts of the rows named in --hide out of the cards, and refuses other names", () => {
    const described = join(dir, "described.erd");
    writeFileSync(described, 'table t {\n  id    int          pk\n  name  varchar(20)  "Display name"\n}\n');
    const shown = run(described);
    const hidden = run(described, "--hide", "descriptions,types");
    expect(hidden.status).toBe(0);
    expect(shown.stdout).toContain(">Display name<");
    expect(hidden.stdout).not.toContain(">Display name<");
    expect(hidden.stdout).not.toContain(">varchar(20)<");
    const wrong = run(described, "--hide", "colors");
    expect(wrong.status).toBe(2);
    expect(wrong.stderr).toContain("--hide takes keys, tags, descriptions, types, nulls");
  });

  it("stacks the tables top to bottom with --down", () => {
    const pair = join(dir, "pair.erd");
    writeFileSync(pair, "table a {\n  id  int  pk\n}\n\ntable b {\n  id    int  pk\n  a_id  int  -> a\n}\n");
    const size = (stdout: string) => /viewBox="0 0 (\d+) (\d+)"/.exec(stdout)!.slice(1).map(Number);
    const right = run(pair);
    const down = run(pair, "--down");
    expect(down.status).toBe(0);
    expect(down.stderr).toBe("");
    const [rw, rh] = size(right.stdout);
    const [dw, dh] = size(down.stdout);
    expect(rw).toBeGreaterThan(rh);
    expect(dh).toBeGreaterThan(dw);
  });

  it("draws each service as one card with --services", () => {
    const services = join(dir, "folded.erd");
    writeFileSync(services, "service a {\n  table t {\n    id  int  pk\n  }\n}\n\ntable u {\n  id    int  pk\n  t_id  int  ~> t\n}\n");
    const result = run(services, "--services");
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain('<g class="rz-t" data-t="service `a`" data-svc="a"');
    expect(result.stdout).toContain('data-c="t" data-table="a.t"');
    // A table outside every service keeps its name only
    expect(result.stdout).not.toContain('data-c="t_id"');
  });

  it("writes one service, and refuses a service the document does not have", () => {
    const services = join(dir, "services.erd");
    writeFileSync(services, "service a {\n  table t {\n    id  int  pk\n  }\n}\n\nservice b {\n  table u {\n    id  int  pk\n  }\n}\n");
    const one = run(services, "--to-sql", "mysql", "--service", "b");
    expect(one.status).toBe(0);
    expect(one.stdout).toContain("CREATE TABLE u (");
    expect(one.stdout).not.toContain("CREATE TABLE t");
    const missing = run(services, "--to-sql", "mysql", "--service", "c");
    expect(missing.status).toBe(1);
    expect(missing.stdout).toBe("");
    expect(missing.stderr).toContain("there is no service `c`");
  });
});

describe("flowcharts on the command line", () => {
  const size = (stdout: string) => /viewBox="0 0 (\d+) (\d+)"/.exec(stdout)!.slice(1).map(Number);

  it("draws a .flow file to the right, or top to bottom with --down, in the look asked for", () => {
    const right = run(flow, "--look", "dark");
    expect(right.status).toBe(0);
    expect(right.stderr).toBe("");
    expect(right.stdout).toMatch(/^<svg [^>]*class="rz rz-dark"/);
    expect(right.stdout).toContain(">Charge the card<");
    const down = run(flow, "--down");
    expect(down.stdout).toContain('class="rz rz-graphite"');
    const [rw, rh] = size(right.stdout);
    const [dw, dh] = size(down.stdout);
    expect(rw).toBeGreaterThan(rh);
    expect(dh).toBeGreaterThan(dw);
  });

  it("prints the model and the syntax tree of a flowchart as JSON", () => {
    const model = run(flow, "--model");
    expect(model.status).toBe(0);
    expect(JSON.parse(model.stdout).connections).toEqual([{ from: "cart", to: "pay", async: false, outcome: null, label: null, index: 0 }, { from: "pay", to: "done", async: true, outcome: null, label: "receipt", index: 1 }]);
    const ast = run(flow, "--ast");
    expect(ast.status).toBe(0);
    expect(JSON.parse(ast.stdout).nodes).toHaveLength(3);
  });

  it("lints a flowchart: nothing for a clean one, the findings and status one otherwise", () => {
    const clean = run(flow, "--lint");
    expect([clean.status, clean.stdout, clean.stderr]).toEqual([0, "", ""]);
    const loose = join(dir, "loose.flow");
    writeFileSync(loose, "start cart\nstep pay\n");
    const result = run(loose, "--lint");
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(`${loose}:2:6: warning: nothing leads to \`pay\` [no-way-in]`);
  });

  it.each([[], ["--model"], ["--ast"], ["--lint"]])("keeps stdout empty when a flowchart has an error: %j", (...args) => {
    const result = run(brokenFlow, ...args);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("broken.flow:3:9: error: no shape is called `pay`");
  });

  it.each([["--curved"], ["--keys"], ["--names"], ["--hide", "types"], ["--expand-audit"], ["--from-sql"], ["--to-sql", "mysql"], ["--check"]])("says that a schema option is not for flowcharts: %j", (...args) => {
    const result = run(flow, ...args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(`resin: ${args[0]} is not for flowcharts, which take --look, --down, --lanes, --view, --services, --model, --ast, --lint, --markdown\n`);
  });

  it("does not format a flowchart", () => {
    const before = readFileSync(flow, "utf8");
    const result = run("fmt", flow);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch("resin: fmt reads schemas, not flowcharts\n");
    expect(readFileSync(flow, "utf8")).toBe(before);
  });

  const names = (svg: string) => [...svg.matchAll(/data-name="(\w+)"/g)].map((m) => m[1]);
  const plan = join(dir, "plan.flow");
  writeFileSync(plan, 'start cart\n- step pay "By hand"\n+ step pay "By card"\n- end done\n\ncart -> pay\npay -> done\n');

  it("draws the version asked for of a flowchart that holds two", () => {
    expect(names(run(plan).stdout)).toEqual(["cart", "pay", "done"]);
    expect(run(plan).stdout).toBe(run(plan, "--view", "changes").stdout);
    expect(names(run(plan, "--view", "as-is").stdout)).toEqual(["cart", "pay", "done"]);
    expect(names(run(plan, "--view", "to-be").stdout)).toEqual(["cart", "pay"]);
    expect(names(run(plan, "--view", "both", "--look", "light").stdout)).toEqual(["cart", "pay", "done", "cart", "pay"]);
  });

  it("draws one lane for each service, and only of a flowchart", () => {
    const lanes = join(dir, "lanes.flow");
    writeFileSync(lanes, "service shop {\n  start cart\n  end done\n}\nservice bank { step pay }\ncart -> pay\npay -> done\n");
    const heights = (svg: string) => [...svg.matchAll(/data-service="\w+".*?height="(\d+)"/gs)].map((m) => m[1]);
    const drawn = run(lanes, "--down", "--lanes");
    expect(drawn.status).toBe(0);
    expect(heights(drawn.stdout)).toHaveLength(2);
    expect(new Set(heights(drawn.stdout)).size).toBe(1);
    expect(new Set(heights(run(lanes, "--down").stdout)).size).toBe(2);
    expect(run("diff", lanes, lanes, "--down", "--lanes").stdout).toBe(drawn.stdout);
    for (const args of [[valid, "--lanes"], [lanes, "--lanes", "--model"]]) {
      const refused = run(...args);
      expect([refused.status, refused.stdout]).toEqual([2, ""]);
    }
  });

  it("draws the old service after its last shape moves to a new service", () => {
    const before = join(dir, "intake.flow");
    const after = join(dir, "review.flow");
    writeFileSync(before, "service intake { step verify }\n");
    writeFileSync(after, "service review { step verify }\n");
    const services = (view: string) => [...run("diff", before, after, "--view", view).stdout.matchAll(/data-service="(\w+)"/g)].map((m) => m[1]);
    expect(services("as-is")).toEqual(["intake"]);
    expect(services("both")).toEqual(["intake", "review"]);
    expect(services("to-be")).toEqual(["review"]);
  });

  it("draws each service as one card with --services, also of two files and without the layout of the document", () => {
    const before = join(dir, "till.flow");
    const after = join(dir, "till2.flow");
    writeFileSync(before, "start visit\nservice till {\n  step pay\n  step print\n}\nvisit -> pay\npay -> print\nlayout {\n  visit  0,0\n  pay  300,0\n  print  300,120\n}\n");
    writeFileSync(after, "start visit\nservice till {\n  step pay\n}\nservice mail {\n  step send\n}\nvisit -> pay\npay ~> send\n");
    const cards = (svg: string) => [...svg.matchAll(/data-name="([^"]+)"/g)].map((m) => m[1]);
    const one = run(before, "--services");
    expect([one.status, one.stderr]).toEqual([0, ""]);
    expect(cards(one.stdout)).toEqual(["visit", "service `till`"]);
    expect(one.stdout).toContain(">2 shapes<");
    const both = run("diff", before, after, "--services");
    expect(cards(both.stdout)).toEqual(["visit", "service `till`", "service `mail`"]);
    expect(both.stdout).toContain(">2 → 1 shape<");
    expect(cards(run("diff", before, after, "--services", "--view", "as-is").stdout)).toEqual(["visit", "service `till`"]);
  });

  it("writes the whole diff to a pipe even when it exceeds the pipe buffer", () => {
    const many = join(dir, "many.flow");
    const blank = join(dir, "blank.flow");
    writeFileSync(blank, "");
    writeFileSync(many, Array.from({ length: 800 }, (_, i) => `step n${i} "Send the refund confirmation number ${i}"\n`).join("") + "layout {\n" + Array.from({ length: 800 }, (_, i) => `  n${i} ${i * 360},0\n`).join("") + "}\n");
    const result = run("diff", blank, many);
    expect(result.status).toBe(0);
    expect(result.stdout.endsWith("</svg>\n")).toBe(true);
    expect(names(result.stdout)).toHaveLength(800);
  });

  it("ends quietly when the reader has enough", () => {
    const many = join(dir, "enough.flow");
    writeFileSync(many, Array.from({ length: 800 }, (_, i) => `step n${i} "Send the refund confirmation number ${i}"\n`).join(""));
    const result = spawnSync("sh", ["-c", '("$0" "$1" "$2"; echo "exit $?" >&2) | head -c 10', process.execPath, cli, many], { encoding: "utf8" });
    expect(result.stderr).toBe("exit 0\n");
  });

  it("lists what changes between the two versions, and between two files", () => {
    const own = run(plan, "--markdown");
    expect([own.status, own.stderr]).toEqual([0, ""]);
    expect(own.stdout).toBe("- ~ step `pay` changed: text By hand → By card\n- \\- end `done` removed\n- \\- connection `pay -> done` removed\n");
    const after = join(dir, "after.flow");
    writeFileSync(after, 'start cart\nstep pay "Charge the card"\n\ncart ~> pay\n');
    expect(run("diff", flow, after, "--markdown").stdout).toBe("- ~ start `cart` changed: text Cart is ready → cart\n- \\- end `done` removed\n- ~ connection `cart ~> pay` changed: now does not wait\n- \\- connection `pay ~> done` removed: receipt\n");
    expect(names(run("diff", flow, after).stdout)).toEqual(["cart", "pay", "done"]);
    expect(names(run("diff", flow, after, "--view", "to-be").stdout)).toEqual(["cart", "pay"]);
  });

  it("reads an empty file as an empty flowchart, and compares nothing when one has an error", () => {
    const nothing = join(dir, "empty.flow");
    writeFileSync(nothing, "");
    expect(run("diff", nothing, flow, "--markdown").stdout).toContain("- \\+ start `cart` added: Cart is ready\n");
    const broken = run("diff", flow, brokenFlow);
    expect([broken.status, broken.stdout]).toEqual([1, ""]);
    expect(broken.stderr).toContain("broken.flow:3:9: error: no shape is called `pay`");
  });

  it("does not compare a flowchart with a schema", () => {
    const result = run("diff", valid, flow);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch("resin: diff compares two schemas or two flowcharts, not one with the other\n");
  });
});
