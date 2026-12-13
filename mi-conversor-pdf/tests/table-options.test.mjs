import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PdfDocument } from "../dist/index.js";

function document() {
  return new PdfDocument({ pageSize: [240, 240], margin: 12 });
}

test("rechaza opciones de tabla con filas inválidas", () => {
  assert.throws(() => document().table({ rows: null }), /arreglo de filas/);
  assert.throws(() => document().table({ rows: [["ok", Number.NaN]] }), /cadenas o números finitos/);
  assert.throws(() => document().table({ rows: [["ok"]], headers: [1] }), /headers/);
});

test("valida pesos y geometría de columnas antes de dibujar", () => {
  assert.throws(() => document().table({ rows: [["a", "b"]], columnWidths: [1] }), /un peso finito/);
  assert.throws(() => document().table({ rows: [["a"]], columnWidths: [0] }), /un peso finito/);
  assert.throws(() => document().table({ rows: [["a"]], columnWidths: [-1] }), /un peso finito/);
  assert.throws(() => document().table({ rows: [["a"]], columnWidths: [Number.NaN] }), /un peso finito/);
  assert.throws(() => document().table({ rows: [["a"]], width: 0 }), /width/);
  assert.throws(() => document().table({ rows: [["a"]], width: Number.POSITIVE_INFINITY }), /width/);
  assert.throws(() => document().table({ rows: [["a"]], x: Number.NaN }), /x/);
  assert.throws(() => document().table({ rows: [["a"]], x: Number.MAX_VALUE, width: Number.MAX_VALUE }), /extremo derecho/);
  assert.throws(() => document().table({ rows: [["a", "b"]], columnWidths: [1e308, 1e308] }), /suma de columnWidths/);
  assert.throws(() => document().table({ rows: [["a"]], padding: -1 }), /padding/);
  assert.throws(() => document().table({ rows: [["a"]], fontSize: 0 }), /fontSize/);
  assert.throws(() => document().table({ rows: [["a"]], width: 8, padding: 4 }), /ancho de cada columna/);
});

test("rechaza alineaciones desconocidas y acepta geometría válida", () => {
  assert.throws(() => document().table({ rows: [["a"]], align: ["middle"] }), /alineaciones válidas/);
  assert.throws(() => document().table({ rows: [["a"]], align: ["left", "right"] }), /alineaciones válidas/);
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({ pageSize: [240, 240], margin: 12, fonts: { regular: font, bold: font } });
  doc.table({ headers: ["A", "B"], rows: [["uno", 2]], columnWidths: [2, 1], align: ["start", "right"] });
  assert.ok(doc.toBuffer().subarray(0, 8).toString("latin1").startsWith("%PDF-"));
});
