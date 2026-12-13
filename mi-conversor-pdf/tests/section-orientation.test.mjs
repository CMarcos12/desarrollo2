import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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


test("las columnas de ancho explícito conservan sus medidas y separaciones", () => {
  const doc = new PdfDocument({ pageSize: [612, 792], margin: 72 });
  doc.setColumnWidths([180, 240], [24]);
  assert.equal(doc.contentWidth, 180);
  assert.equal(doc.margins.left, 72);
  doc.pageBreak();
  assert.equal(doc.contentWidth, 180, "la geometría desigual debe conservarse al crear una página nueva");
  assert.equal(doc.margins.left, 72);
  doc.columnBreak();
  assert.equal(doc.contentWidth, 240);
  assert.equal(doc.margins.left, 276);
  assert.equal(doc.margins.right, 96);
  doc.setColumns(2, 18);
  assert.equal(doc.contentWidth, 225);
  assert.equal(doc.margins.left, 72);
  assert.ok(doc.toBuffer().length > 0);
});

test("rechaza anchos y separaciones explícitos inválidos sin alterar la columna activa", () => {
  const doc = new PdfDocument({ pageSize: [300, 400], margin: 20 });
  doc.setColumns(2, 12);
  const before = { margins: { ...doc.margins }, width: doc.contentWidth };
  for (const widths of [[], [0, 10], [10, Number.NaN], [1000, 1000]]) {
    assert.throws(() => doc.setColumnWidths(widths, [10]), RangeError);
  }
  assert.throws(() => doc.setColumnWidths([100, 100], []), RangeError);
  assert.throws(() => doc.setColumnWidths([100, 100], [-1]), RangeError);
  assert.deepEqual(doc.margins, before.margins);
  assert.equal(doc.contentWidth, before.width);
});

test("columnTop distingue el inicio de una retícula continua del margen superior de página", () => {
  const doc = new PdfDocument({ pageSize: [360, 500], margin: 24 });
  assert.equal(doc.columnTop, 24);
  doc.setColumns(2, 12);
  doc.spacer(120);
  doc.setColumns(2, 12);
  assert.equal(doc.columnTop, 144, "la nueva retícula continua debe comenzar en la posición actual del flujo");
  assert.equal(doc.pageMargins.top, 24, "el margen de página no debe confundirse con el inicio de la retícula");
  doc.pageBreak();
  assert.equal(doc.columnTop, 24, "una página nueva reinicia el inicio de las columnas al margen superior");
  assert.ok(doc.toBuffer().length > 0);
});

test("una sección continua empieza después del contenido de todas las columnas anteriores", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({ pageSize: [360, 500], margin: 24, fonts: { regular: font } });

  doc.setColumns(2, 12);
  doc.paragraph("Contenido extenso de la primera columna. ".repeat(15), { size: 11 });
  const firstColumnBottom = doc.y;
  doc.columnBreak();
  doc.paragraph("Contenido breve de la segunda columna.", { size: 11 });
  assert.ok(doc.y < firstColumnBottom, "la segunda columna debe terminar antes que la primera");

  doc.setColumns(1);
  assert.ok(
    doc.y >= firstColumnBottom,
    "la sección continua de una columna no debe comenzar a la altura de la columna más corta",
  );
  assert.equal(doc.contentWidth, 360 - 48, "la sección de una columna debe recuperar el ancho completo de página");
  assert.equal(doc.pageCount, 1, "el cambio continuo de columnas no debe forzar otra página si queda espacio");
  assert.ok(doc.toBuffer().length > 0);
});
