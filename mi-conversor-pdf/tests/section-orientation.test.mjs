import test from "node:test";
import assert from "node:assert/strict";
import { PdfDocument } from "../dist/index.js";

test("una sección conserva la orientación anterior si no declara landscape", () => {
  const doc = new PdfDocument({ pageSize: "A4", landscape: true, margin: 24 });
  const landscape = { width: doc.pageWidth, height: doc.pageHeight };

  assert.ok(landscape.width > landscape.height);
  doc.section({ margin: 20 });
  assert.equal(doc.pageWidth, landscape.width);
  assert.equal(doc.pageHeight, landscape.height);
  assert.deepEqual(doc.margins, { top: 20, right: 20, bottom: 20, left: 20 });

  doc.section({ landscape: false });
  const portrait = { width: doc.pageWidth, height: doc.pageHeight };
  assert.ok(portrait.width < portrait.height);

  // Una sección posterior que solo cambia márgenes debe seguir en vertical.
  doc.section({ margin: { top: 30, right: 25, bottom: 30, left: 25 } });
  assert.equal(doc.pageWidth, portrait.width);
  assert.equal(doc.pageHeight, portrait.height);

  // La orientación se puede cambiar explícitamente de nuevo.
  doc.section({ landscape: true });
  assert.equal(doc.pageWidth, landscape.width);
  assert.equal(doc.pageHeight, landscape.height);
});

test("rechaza configuraciones de columnas inválidas sin alterar el diseño", () => {
  const doc = new PdfDocument({ pageSize: [300, 400], margin: 20 });
  const before = { margins: { ...doc.margins }, width: doc.contentWidth, pages: doc.pageCount };

  for (const count of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => doc.setColumns(count), RangeError);
  }
  for (const gap of [-1, Number.NaN, Number.POSITIVE_INFINITY, 1000]) {
    assert.throws(() => doc.setColumns(2, gap), RangeError);
  }

  assert.deepEqual(doc.margins, before.margins);
  assert.equal(doc.contentWidth, before.width);
  assert.equal(doc.pageCount, before.pages);

  doc.setColumns(2, 12);
  assert.equal(doc.contentWidth, (300 - 40 - 12) / 2);
});
