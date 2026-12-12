import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as esm from "../dist/index.js";

const require = createRequire(import.meta.url);

test("publica PdfDocument y convertDocx desde ES Modules", () => {
  assert.equal(typeof esm.PdfDocument, "function");
  assert.equal(typeof esm.convertDocx, "function");
});

test("publica PdfDocument y convertDocx desde CommonJS", () => {
  const cjs = require("../dist-cjs/index.js");
  assert.equal(typeof cjs.PdfDocument, "function");
  assert.equal(typeof cjs.convertDocx, "function");
});
