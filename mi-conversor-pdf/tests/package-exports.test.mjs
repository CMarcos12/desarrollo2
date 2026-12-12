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

function smokeDocument(PdfDocument) {
  const doc = new PdfDocument({
    title: "API smoke test",
    author: "MiConversorPDF",
    date: new Date("2026-01-01T00:00:00.000Z"),
  });
  doc.rect(36, 36, 120, 48, { fill: "#336699", stroke: "#000000", lineWidth: 1 });
  doc.line(36, 100, 180, 100, { stroke: "#ff0000", lineWidth: 1 });
  doc.ellipse(100, 150, 24, 12, { stroke: "#008000" });
  doc.pageBreak().rect(48, 48, 60, 30, { fill: "#eeeeee" });
  const pdf = doc.toBuffer();
  assert.ok(Buffer.isBuffer(pdf));
  assert.match(pdf.subarray(0, 8).toString("ascii"), /^%PDF-/);
  assert.ok(pdf.length > 500, "generated PDF should not be empty");
  assert.match(pdf.toString("latin1"), /\/Count\\s+2/, "two pages should be present");
}

test("la API ESM crea un PDF multipágina con formas y vectores", () => {
  smokeDocument(esm.PdfDocument);
});

test("la API CommonJS crea un PDF multipágina con formas y vectores", () => {
  const cjs = require("../dist-cjs/index.js");
  smokeDocument(cjs.PdfDocument);
});

test("rechaza perfiles PDF/X si falta el ICC CMYK de salida", () => {
  assert.throws(() => new esm.PdfDocument({ profile: "pdfx-4" }), /perfil ICC CMYK/i);
});
