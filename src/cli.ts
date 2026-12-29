#!/usr/bin/env node
// Command-line entry: `resin <file.erd> [--look <look>] [--curved] [--down] [--hide <parts>] [--keys | --names | --services] [--expand-audit] | --model | --ast | --lint`,
// `resin diff <before.erd> <after.erd> [--markdown]`, `resin fmt <file.erd>... [--check]`, or
// `resin <file.sql> --from-sql [--infer-refs]`, or `resin <file.erd> --to-sql <db> [--service <s>]`.
// A file that ends in .flow is a flowchart: `resin <file.flow> [--look <look>] [--down] [--lanes] [--view <view>] [--services] | --model | --ast | --lint | --markdown`
// or `resin diff <before.flow> <after.flow> [--view <view>] [--services] [--markdown]`.
// Diagnostics go to stderr in compiler format; the result (the SVG, model JSON, syntax tree JSON or,
// from SQL, resin source) goes to stdout. Exits with 1 when there are errors.

import { readFileSync, writeFileSync } from "node:fs";
import { type FlowModel, type FlowView, FLOW_VIEWS, compileFlow, diffFlow, diffFlowMarkdown, lintFlow, toFlowSvg } from "./flow/index.ts";
import { type CardPart, type Diagnostic, type ElkLike, type Model, type SqlDialect, type SvgLook, CARD_PARTS, SQL_DIALECTS, compile, diff, diffMarkdown, format, formatDiagnostic, fromSql, lint, toSql, toSvg } from "./index.ts";

const USAGE = `usage: resin <file.erd> [options]
       resin diff <before.erd> <after.erd> [--markdown] [drawing options]
       resin fmt <file.erd>... [--check]
       resin <file.sql> --from-sql [--infer-refs]
       resin <file.erd> --to-sql <db> [--service <s>]
       resin <file.flow> [--look <look>] [--down] [--lanes] [--view <view>] [--services]
       resin <file.flow> --model | --ast | --lint | --markdown
       resin diff <before.flow> <after.flow> [--markdown] [drawing options]

  (no option)      print the diagram as SVG (needs elkjs)
    --look <look>  graphite (default, no background), light or dark (a
                   whiteboard: solid cards on a dot grid)
    --curved       curved connectors instead of right-angled ones
    --down         stack tables top to bottom, connectors joining the cards
    --hide <parts> leave parts of the rows out of the cards, comma separated:
                   keys, tags, descriptions, types, nulls, indexes
    --keys         show key and reference columns only
    --names        show table names only
    --services     draw each service as one card that lists its tables
    --expand-audit draw audit tables instead of folding them
  --model          print the resolved model as JSON
  --ast            print the syntax tree as JSON
  --lint           check the lint rules too; print only the problems, and
                   exit with 1 when there is an error or a lint finding
  --from-sql       read SQL DDL and print it as resin
    --infer-refs   also read <table>_id columns as logical references (~>)
  --to-sql <db>    print the schema as SQL DDL for mysql, postgres, sqlite,
                   sqlserver or oracle; notes go to stderr
    --service <s>  only the tables of service <s>, for its own database

  diff             draw <after.erd> with what changed since <before.erd>
                   marked: added, removed, changed. The drawing options apply
    --markdown     print the list of changes as Markdown instead

  fmt              rewrite each file in resin's one layout, and print the
                   names of the files it changed
    --check        change nothing: print the files that are not formatted,
                   and exit with 1 when there is one

  <file.flow>      a file with this ending is a flowchart. --look, --model,
                   --ast and --lint do the same for it; --down lays its
                   shapes out top to bottom
    --lanes        one lane for each service, side by side, with the flow
                   running through them in the order of time
    --view <view>  of a flowchart that holds two versions, or of a diff:
                   changes (default, both over each other with what differs
                   marked), both (next to each other), as-is or to-be
    --services     draw each service as one card, with the connections
                   between them only
    --markdown     print the changes between its two versions as Markdown

  --help           print this help and exit
  --               treat the remaining arguments as file names`;

const LOOKS: readonly SvgLook[] = ["graphite", "light", "dark"];

const args = process.argv.slice(2);
const flags = new Set<string>();
const files: string[] = [];
let look = "graphite";
let dialect = "";
let service: string | undefined;
let hide: string[] = [];
let view = "changes";
let positional = false;
const OPTIONS = new Set(["--look", "--curved", "--down", "--hide", "--keys", "--names", "--services", "--expand-audit", "--model", "--ast", "--lint", "--from-sql", "--infer-refs", "--markdown", "--check", "--to-sql", "--service", "--lanes", "--view"]);
function usageError(message: string): number {
  console.error(`resin: ${message}\n\n${USAGE}`);
  return 2;
}

async function run(): Promise<number> {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (positional) files.push(arg);
    else if (arg === "--") positional = true;
    else if (arg === "--help") {
      console.log(USAGE);
      return 0;
    } else if (arg.startsWith("-")) {
      if (!OPTIONS.has(arg)) return usageError(`unknown option ${arg}`);
      if (flags.has(arg)) return usageError(`option ${arg} was given more than once`);
      flags.add(arg);
      if (arg === "--look") {
        if (!args[i + 1] || args[i + 1].startsWith("-")) return usageError("--look needs a look name");
        look = args[++i];
      } else if (arg === "--to-sql") {
        if (!args[i + 1] || args[i + 1].startsWith("-")) return usageError("--to-sql needs a database");
        dialect = args[++i];
      } else if (arg === "--hide") {
        if (!args[i + 1] || args[i + 1].startsWith("-")) return usageError("--hide needs parts of the rows");
        hide = args[++i].split(",");
      } else if (arg === "--service") {
        if (!args[i + 1] || args[i + 1].startsWith("-")) return usageError("--service needs a service name");
        service = args[++i];
      } else if (arg === "--view") {
        if (!args[i + 1] || args[i + 1].startsWith("-")) return usageError("--view needs a view name");
        view = args[++i];
      }
    } else files.push(arg);
  }
  const command = files[0] === "diff" || files[0] === "fmt" ? files[0] : null;
  const file = command ? files[1] : files[0];
  const isFlow = (path: string): boolean => path.endsWith(".flow");
  const flow = files.slice(command ? 1 : 0).some(isFlow);
  if (command === "fmt" && flow) return usageError("fmt reads schemas, not flowcharts");
  if (command === "diff" && flow && !files.slice(1).every(isFlow)) return usageError("diff compares two schemas or two flowcharts, not one with the other");
  const FLOW_OPTIONS = ["--look", "--down", "--lanes", "--view", "--services", "--model", "--ast", "--lint", "--markdown"];
  const schemaOnly = flow ? [...flags].find((flag) => !FLOW_OPTIONS.includes(flag)) : undefined;
  if (schemaOnly) return usageError(`${schemaOnly} is not for flowcharts, which take ${FLOW_OPTIONS.join(", ")}`);
  if (command === "fmt") {
    if (!file) return usageError("fmt needs at least one file");
    if ([...flags].some((flag) => flag !== "--check")) return usageError("fmt accepts --check only");
  } else if (!file || files.length !== (command ? 3 : 1)) return usageError(command ? "diff needs exactly two files" : "expected exactly one file");
  if (command !== "fmt" && flags.has("--check")) return usageError("--check needs the fmt command");
  if (!LOOKS.includes(look as SvgLook)) return usageError(`--look takes ${LOOKS.join(", ")}`);
  if (!FLOW_VIEWS.includes(view as FlowView)) return usageError(`--view takes ${FLOW_VIEWS.join(", ")}`);
  if (flags.has("--view") && !flow) return usageError("--view is for flowcharts");
  if (flags.has("--lanes") && !flow) return usageError("--lanes is for flowcharts");
  if (hide.some((part) => !CARD_PARTS.includes(part as CardPart))) return usageError(`--hide takes ${CARD_PARTS.join(", ")}`);
  const modes = ["--model", "--ast", "--lint", "--from-sql", "--to-sql"].filter((flag) => flags.has(flag));
  if (modes.length > 1) return usageError("choose only one output mode: --model, --ast, --lint, --from-sql or --to-sql");
  if (modes.length && flags.has("--markdown") && !command) return usageError(`choose only one output mode: ${modes[0]} or --markdown`);
  if (flags.has("--to-sql") && !SQL_DIALECTS.includes(dialect as SqlDialect)) return usageError(`--to-sql takes ${SQL_DIALECTS.join(", ")}`);
  if (flags.has("--service") && !flags.has("--to-sql")) return usageError("--service needs --to-sql");
  if (command && modes.length) return usageError("diff accepts --markdown and drawing options only");
  if (!command && !flow && flags.has("--markdown")) return usageError("--markdown needs the diff command");
  if (flags.has("--infer-refs") && !flags.has("--from-sql")) return usageError("--infer-refs needs --from-sql");
  if (["--keys", "--names", "--services"].filter((flag) => flags.has(flag)).length > 1) return usageError("choose one of --keys, --names or --services");
  const drawingFlags = ["--look", "--curved", "--down", "--lanes", "--view", "--hide", "--keys", "--names", "--services", "--expand-audit"];
  if ((modes.length || flags.has("--markdown")) && drawingFlags.some((flag) => flags.has(flag))) return usageError("drawing options need SVG output");

  const drawing = {
    look: look as SvgLook,
    edges: flags.has("--curved") ? ("curved" as const) : ("angular" as const),
    direction: flags.has("--down") ? ("down" as const) : ("right" as const),
    hide: hide as CardPart[],
    standalone: true,
    columns: flags.has("--names") || flags.has("--services") ? ("none" as const) : flags.has("--keys") ? ("keys" as const) : ("all" as const),
    audit: flags.has("--expand-audit") ? ("expand" as const) : ("collapse" as const),
  };

  /** Layout needs elkjs: the core does not depend on it, only this entry point loads it */
  async function loadElk(): Promise<ElkLike> {
    const { default: ELK } = await import("elkjs").catch((error: NodeJS.ErrnoException) => {
      // elkjs is an optional peer of the package, so an npm install of resin alone lacks it
      throw error.code === "ERR_MODULE_NOT_FOUND" ? new Error("drawing needs the elkjs package (npm install elkjs)") : error;
    });
    return new ELK();
  }

  async function draw(model: Model): Promise<string> {
    // Every service folded; a table outside every service keeps its name only
    const fold = flags.has("--services") ? model.services.map((s) => s.name) : undefined;
    return (await toSvg(model, await loadElk(), { ...drawing, fold })).svg + "\n";
  }

  async function drawFlow(model: FlowModel): Promise<string> {
    // A flowchart with a layout of its own, or in lanes, is drawn without elkjs
    const elk: ElkLike = { layout: async (graph) => (await loadElk()).layout(graph) };
    const fold = flags.has("--services") ? model.services.map((s) => s.name) : undefined;
    return (await toFlowSvg(model, elk, { ...drawing, lanes: flags.has("--lanes"), view: view as FlowView, fold })).svg + "\n";
  }

  /** Print what the options ask for, of a schema or a flowchart, and its problems */
  async function print<Doc, Resolved>(source: string, result: { doc: Doc; model: Resolved | null; diagnostics: Diagnostic[] }, check: (doc: Doc) => Diagnostic[], svg: (model: Resolved) => Promise<string>): Promise<number> {
    if (flags.has("--lint")) {
      // Lint needs a document that compiled; with errors there is nothing to lint yet
      const findings = result.model ? check(result.doc) : [];
      const all = [...result.diagnostics, ...findings].sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
      for (const d of all) console.error(formatDiagnostic(d, source, file) + "\n");
      return result.model === null || findings.length > 0 ? 1 : 0;
    }

    for (const d of result.diagnostics) console.error(formatDiagnostic(d, source, file) + "\n");

    if (!result.model) return 1;
    if (flags.has("--ast")) console.log(JSON.stringify(result.doc, null, 2));
    else if (flags.has("--model")) console.log(JSON.stringify(result.model, null, 2));
    else process.stdout.write(await svg(result.model));
    return 0;
  }

  if (command === "fmt") {
    // A file with syntax errors is left as it is: there is no telling where its statements end
    let failed = false;
    for (const path of files.slice(1)) {
      const text = readFileSync(path, "utf8");
      const result = format(text);
      if (result.text === null) {
        for (const d of result.diagnostics) console.error(formatDiagnostic(d, text, path) + "\n");
        failed = true;
      } else if (result.text !== text) {
        if (flags.has("--check")) failed = true;
        else writeFileSync(path, result.text);
        console.log(path);
      }
    }
    return failed ? 1 : 0;
  }

  if (command === "diff") {
    // Both versions must compile; an empty file is an empty document, as for a file a change adds
    const both = <M>(read: (source: string) => { model: M | null; diagnostics: Diagnostic[] }): [M, M] | null => {
      const models = files.slice(1, 3).map((path) => {
        const text = readFileSync(path, "utf8");
        const r = read(text);
        for (const d of r.diagnostics) console.error(formatDiagnostic(d, text, path) + "\n");
        return r.model;
      });
      if (!models[0] || !models[1]) return null;
      return [models[0], models[1]];
    };
    if (flow) {
      const pair = both(compileFlow);
      if (!pair) return 1;
      const changed = diffFlow(...pair);
      process.stdout.write(flags.has("--markdown") ? diffFlowMarkdown(changed) : await drawFlow(changed));
    } else {
      const pair = both(compile);
      if (!pair) return 1;
      const changed = diff(...pair);
      process.stdout.write(flags.has("--markdown") ? diffMarkdown(changed.changes) : await draw(changed.model));
    }
    return 0;
  }

  const source = readFileSync(file, "utf8");

  if (flags.has("--from-sql")) {
    const converted = fromSql(source, { inferReferences: flags.has("--infer-refs") });
    for (const n of converted.notes) console.error(`${file}:${n.line}:${n.col}: note: ${n.message}`);
    if (converted.tables === 0) {
      console.error(`resin: ${file} has no CREATE TABLE to convert`);
      return 1;
    }
    process.stdout.write(converted.source);
    return 0;
  }

  if (flags.has("--to-sql")) {
    const result = compile(source);
    for (const d of result.diagnostics) console.error(formatDiagnostic(d, source, file) + "\n");
    if (!result.model) return 1;
    const ddl = toSql(result.model, { dialect: dialect as SqlDialect, service });
    for (const n of ddl.notes) console.error(`${file}: note: ${n}`);
    process.stdout.write(ddl.sql);
    return 0;
  }

  if (flow) return print(source, compileFlow(source), lintFlow, flags.has("--markdown") ? async (model) => diffFlowMarkdown(model) : drawFlow);
  return print(source, compile(source), lint, draw);
}

// Whoever reads may have enough before the end, as `head` does
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") throw error;
});
try {
  // Let Node finish writing both streams before it exits, even with a slow reader.
  process.exitCode = await run();
} catch (error) {
  console.error(`resin: ${(error as Error).message}`);
  process.exitCode = 1;
}
