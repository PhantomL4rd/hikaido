import assert from "node:assert/strict";
import { readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { parse } from "jsonc-parser";

const output = ".cloudflare/output";
const destination = ".svelte-kit/wrangler";
const workerPath = "v1/workers/default";
const source = `${output}/${workerPath}`;
const target = `${destination}/${workerPath}`;
const config = parse(readFileSync("wrangler.jsonc", "utf8"));
const worker = JSON.parse(readFileSync(`${source}/worker.config.json`, "utf8"));

assert.equal(worker.name, config.name);
assert.equal(worker.compatibilityDate, config.compatibility_date);
assert.deepEqual(worker.compatibilityFlags, config.compatibility_flags);
assert.equal(worker.env.DB.id, config.d1_databases[0].database_id);
assert.equal(worker.env[config.assets.binding].type, "assets");
for (const [name, value] of Object.entries(config.vars)) {
  assert.deepEqual(worker.env[name], { type: "text", value });
}
assert.equal(config.main, `${target}/bundle/${worker.manifest.mainModule}`);
assert.equal(config.assets.directory, `${target}/assets`);
assert(statSync(`${source}/bundle/${worker.manifest.mainModule}`).isFile());
assert(statSync(`${source}/assets`).isDirectory());

rmSync(destination, { recursive: true, force: true });
renameSync(output, destination);
