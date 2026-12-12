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
    headers: ["CABECERAUNICA"],
    rows: [["contenido de celda ".repeat(240)]],
    columnWidths: [1],
    fontSize: 10,
    padding: 3,
    repeatHeader: true,
  });

  assert.ok(doc.pages.length >= 4, `se esperaban varias páginas, se obtuvieron ${doc.pages.length}`);
  const headerOp = doc.pages[0].ops.find((op) => op.includes("TJ"));
  assert.ok(headerOp, "la cabecera debe generar texto");
  const headerGlyphs = headerOp.match(/\[(.*?)\]\s*TJ/)?.[1];
  assert.ok(headerGlyphs, "la cabecera debe contener una secuencia de glifos");
  assert.ok(
    doc.pages.slice(1).every((page) => page.ops.some((op) => op.includes(headerGlyphs))),
    "el contenido textual de la cabecera debe repetirse en cada página de continuación",
  );
  const pdf = doc.toBuffer();
  assert.equal(pdf.toString("latin1").split("/Type /Page /Parent").length - 1, doc.pages.length);

  const blank = new PdfDocument({ pageSize: [180, 160], margin: 10, fonts: { regular: font } });
  blank.spacer(135);
  blank.table({ rows: [[""]], padding: 4 });
  assert.equal(blank.pages.length, 2, "una fila vacía también debe pasar a la página siguiente si no cabe");
});
