import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const output = execFileSync("npm", ["pack", "--dry-run", "--json"], { encoding: "utf8" });
const report = JSON.parse(output);
assert.equal(report.length, 1, "npm pack debe producir un único informe");
const names = new Set(report[0].files.map((file) => file.path));
for (const required of [
  "dist/index.js",
  "dist/index.d.ts",
  "dist/cjs/index.cjs",
  "dist/cjs/index.d.cts",
  "README.md",
  "API-COMPATIBILIDAD.md",
  "CHANGELOG.md",
]) {
  assert.ok(names.has(required), "El paquete npm debe incluir " + required);
}
console.log("npm pack contents verified:", report[0].files.length, "files");
