import { readdirSync, renameSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const output = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/cjs");

function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { walk(path); continue; }
    if (entry.name.endsWith(".d.ts")) renameSync(path, path.slice(0, -5) + ".d.cts");
    else if (entry.name.endsWith(".js")) renameSync(path, path.slice(0, -3) + ".cjs");
  }
}
function rewrite(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { rewrite(path); continue; }
    if (!entry.name.endsWith(".cjs") && !entry.name.endsWith(".d.cts")) continue;
    const source = readFileSync(path, "utf8");
    const updated = source.replace(/\.js(?=["'])/g, ".cjs");
    if (updated !== source) writeFileSync(path, updated);
  }
}
walk(output);
rewrite(output);
console.log("CommonJS JavaScript and .d.cts declarations finalized:", output);
