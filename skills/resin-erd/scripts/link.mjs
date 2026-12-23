#!/usr/bin/env node
// Prints a link that opens a resin document in the playground. The document is packed into the part
// of the address after the #, which a browser does not send to the server.
//
//   link.mjs schema.erd                     an ERD
//   link.mjs after.erd --base before.erd    an ERD with what changed since before.erd marked on it
//   link.mjs refund.flow [--down] [--view changes|both|as-is|to-be] [--title "Refunds"]
//
// resin checks the document first, and there is no link when it finds an error.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { deflateRawSync } from "node:zlib";

const PLAYGROUND = "https://jhzlo.github.io/resin/playground/";
const VIEWS = ["changes", "both", "as-is", "to-be"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

let options;
let files;
try {
  ({ values: options, positionals: files } = parseArgs({
    allowPositionals: true,
    options: { base: { type: "string" }, down: { type: "boolean" }, view: { type: "string" }, title: { type: "string" } },
  }));
} catch (error) {
  fail(error.message);
}
const [file] = files;
if (files.length !== 1) fail("usage: link.mjs <file.erd> [--base <before.erd>] | <file.flow> [--down] [--view <view>] [--title <title>]");
const flow = file.endsWith(".flow");
if (flow && options.base) fail("--base is for schemas. A flowchart holds both versions in one file, with - and + marks");
if (!flow && (options.down || options.view || options.title)) fail("--down, --view and --title are for flowcharts");
if (options.view && !VIEWS.includes(options.view)) fail(`--view takes ${VIEWS.join(", ")}`);

/** The text of a document. It ends here when resin finds an error in it */
function read(path) {
  let source;
  try {
    source = readFileSync(path, "utf8");
  } catch (error) {
    fail(error.message);
  }
  const resin = flow ? "@jhzlo/resin@^1.1.0" : "@jhzlo/resin@^1.0.0";
  const { status, stderr } = spawnSync("npx", ["--yes", resin, path, "--model"], {
    encoding: "utf8",
    stdio: ["ignore", "ignore", "pipe"],
    maxBuffer: Infinity,
    // Without a network npm would try again for more than a minute
    env: { ...process.env, npm_config_fetch_retries: "0" },
  });
  // A failure that does not name a place in the document is npx's own
  const checked = status === 0 || stderr?.includes(`${path}:`);
  if (!checked) console.error(`${path} was not checked: npx could not run ${resin}. Open the link and look at the problem count under the editor.`);
  else {
    process.stderr.write(stderr);
    if (status !== 0) process.exit(1);
  }
  return source;
}

const state = flow
  ? { v: 1, title: options.title ?? basename(file, ".flow"), source: read(file), direction: options.down ? "down" : "right", view: options.view }
  : { code: read(file), base: options.base && read(options.base) };
const packed = deflateRawSync(JSON.stringify(state), { level: 9 }).toString("base64url");
console.log(flow ? `${PLAYGROUND}flow/#flow:${packed}` : `${PLAYGROUND}#erd:${packed}`);
