import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as esm from "mi-conversor-pdf";
const require = createRequire(import.meta.url);
const commonjs = require("mi-conversor-pdf");
for (const name of ["PdfDocument", "FontCatalog", "convertDocx", "appendDocx", "readDocx", "renderDocx"]) {
  assert.equal(typeof esm[name], typeof commonjs[name], name + " debe estar disponible en ESM y CommonJS");
  assert.equal(typeof commonjs[name], "function", name + " debe exportar una función/constructor");
}
assert.equal(typeof commonjs.buildSrgbProfile, "function");
assert.equal(typeof commonjs.IccProfile, "function");
const document = new commonjs.PdfDocument();
assert.equal(typeof document.toBuffer, "function");
const bytes = document.toBuffer();
assert.ok(Buffer.isBuffer(bytes));
assert.equal(bytes.subarray(0, 8).toString("ascii"), "%PDF-1.7");
console.log("ESM/CommonJS package self-reference interoperability passed.");
