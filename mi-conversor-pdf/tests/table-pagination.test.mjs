import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PdfDocument } from "../dist/index.js";

test("divide una fila de tabla muy alta entre páginas y repite la cabecera", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({
    pageSize: [180, 160],
    margin: 10,
    fonts: { regular: font },
  });

  doc.table({
    headers: ["ENCABEZADO"],
    rows: [["contenido de celda ".repeat(240)]],
    columnWidths: [1],
    fontSize: 10,
    padding: 3,
    repeatHeader: true,
  });

  assert.ok(doc.pages.length >= 4, `se esperaban varias páginas, se obtuvieron ${doc.pages.length}`);
  assert.ok(
    doc.pages.every((page) => page.ops.some((op) => op.includes("Tj"))),
    "cada página debe contener texto de la fila o la cabecera repetida",
  );
  const pdf = doc.toBuffer();
  assert.equal((pdf.toString("latin1").match(/\\/Type \\/Page\\b/g) ?? []).length, doc.pages.length);
});
