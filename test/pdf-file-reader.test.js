import test from "node:test";
import assert from "node:assert/strict";
import { PdfClassicReader } from "../dist/pdf-file-reader.js";



function makePdfWithObjects(objects) {
  const parts = ["%PDF-1.7\n"];
  const offsets = [];
  for (const [id, body] of Object.entries(objects).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    offsets[Number(id)] = Buffer.byteLength(parts.join(""), "latin1");
    parts.push(id + " 0 obj\n" + body + "\nendobj\n");
  }
  const size = Math.max(...Object.keys(objects).map(Number)) + 1;
  const xref = Buffer.byteLength(parts.join(""), "latin1");
  parts.push("xref\n0 " + size + "\n", "0000000000 65535 f \n");
  for (let id = 1; id < size; id++) {
    parts.push(offsets[id] === undefined ? "0000000000 00000 f \n" :
      String(offsets[id]).padStart(10, "0") + " 00000 n \n");
  }
  parts.push("trailer\n<< /Size " + size + " /Root 1 0 R >>\nstartxref\n" +
    xref + "\n%%EOF\n");
  return parts.join("");
}

function makePdfWithObjectStream(objectData = Buffer.from('4 0 << /Type /Example /Value 42 >>', 'latin1'), first = 4, count = 1) {
  const parts = ['%PDF-1.7\n'];
  const offsets = [];
  function add(id, body) { offsets[id] = Buffer.byteLength(parts.join(''), 'latin1'); parts.push(id + ' 0 obj\n' + body + '\nendobj\n'); }
  add(1, '<< /Type /Catalog /Pages 2 0 R >>');
  add(2, '<< /Type /Pages /Count 0 /Kids [] >>');
  add(3, '<< /Type /ObjStm /N ' + count + ' /First ' + first + ' /Length ' + objectData.length + ' >>\nstream\n' + objectData.toString('latin1') + '\nendstream');
  const xrefOffset = Buffer.byteLength(parts.join(''), 'latin1');
  offsets[5] = xrefOffset;
  const row = (type, field2, field3) => [type, (field2 >>> 24) & 255, (field2 >>> 16) & 255, (field2 >>> 8) & 255, field2 & 255, (field3 >>> 8) & 255, field3 & 255];
  const data = Buffer.from([...row(0, 0, 65535), ...row(1, offsets[1], 0), ...row(1, offsets[2], 0), ...row(1, offsets[3], 0), ...row(2, 3, 0), ...row(1, offsets[5], 0)]);
  add(5, '<< /Type /XRef /Size 6 /Root 1 0 R /W [1 4 2] /Index [0 6] /Length ' + data.length + ' >>\nstream\n' + data.toString('latin1') + '\nendstream');
  parts.push('startxref\n', String(xrefOffset), '\n%%EOF\n');
  return parts.join('');
}

function makePdf() {
  const parts = ["%PDF-1.7\n"];
  const offsets = [0];
  offsets[1] = parts.join("").length;
  parts.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  offsets[2] = parts.join("").length;
  parts.push("2 0 obj\n<< /Type /Pages /Count 0 /Kids [] >>\nendobj\n");
  const xref = parts.join("").length;
  parts.push("xref\n0 3\n");
  parts.push("0000000000 65535 f \n");
  parts.push(String(offsets[1]).padStart(10, "0") + " 00000 n \n");
  parts.push(String(offsets[2]).padStart(10, "0") + " 00000 n \n");
  parts.push("trailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n", String(xref), "\n%%EOF\n");
  return parts.join("");
}

test("classic file reader resolves the catalog and referenced page tree", () => {
  const reader = new PdfClassicReader(makePdf());
  const catalog = reader.getRootObject();
  assert.equal(catalog.object, 1);
  assert.equal(catalog.value.type, "dictionary");
  const pagesRef = catalog.value.entries.get("Pages");
  assert.equal(pagesRef.type, "reference");
  const pages = reader.resolve(pagesRef);
  assert.equal(pages.type, "dictionary");
  assert.equal(pages.entries.get("Count"), 0);
});

test("classic file reader checks generations and rejects free or missing objects", () => {
  const reader = new PdfClassicReader(makePdf());
  assert.throws(() => reader.getObject({ type: "reference", object: 1, generation: 2 }), /Generación incorrecta/);
  assert.throws(() => reader.getObject(3), /no tiene una entrada xref activa/);
  assert.throws(() => reader.getObject(0), /entero positivo/);
});

test("classic file reader rejects trailer without a valid root reference", () => {
  const pdf = makePdf().replace("/Root 1 0 R", "/Root /Catalog");
  assert.throws(() => new PdfClassicReader(pdf).getRootObject(), /Root válida/);
});

test("PDF reader extracts compressed objects from /ObjStm using xref stream type 2", () => {
  const reader = new PdfClassicReader(makePdfWithObjectStream());
  const compressed = reader.getObject(4);
  assert.equal(compressed.generation, 0);
  assert.equal(compressed.value.type, "dictionary");
  assert.equal(compressed.value.entries.get("Value"), 42);
});

test("PDF reader rejects malformed object-stream offsets and trailing object syntax", () => {
  const nonzeroFirstOffset = makePdfWithObjectStream(Buffer.from("4 1<< /Type /Example /Value 42 >>", "latin1"), 4);
  assert.throws(() => new PdfClassicReader(nonzeroFirstOffset).getObject(4), /Offsets no crecientes|Offset fuera de rango/);

  const trailingSyntax = makePdfWithObjectStream(Buffer.from("4 0 << /Type /Example /Value 42 >> junk", "latin1"), 4);
  assert.throws(
    () => new PdfClassicReader(trailingSyntax).getObject(4),
    /Contenido residual en la cabecera del object stream|contenido adicional/
  );
});

test("PDF reader accepts PDF comments and whitespace in an object-stream header", () => {
  const header = "4 0 % object stream header comment\r\n";
  const objectData = Buffer.from(header + "<< /Type /Example /Value 42 >>", "latin1");
  const reader = new PdfClassicReader(
    makePdfWithObjectStream(objectData, Buffer.byteLength(header, "latin1"))
  );
  assert.equal(reader.getObject(4).value.entries.get("Value"), 42);
});

test("PDF reader rejects non-whitespace syntax left in an object-stream header", () => {
  const malformedHeader = makePdfWithObjectStream(
    Buffer.from("4 0 junk<< /Type /Example /Value 42 >>", "latin1"),
    8
  );
  assert.throws(
    () => new PdfClassicReader(malformedHeader).getObject(4),
    /Contenido residual en la cabecera del object stream/
  );
});

test("PDF reader rejects duplicate object numbers in an object-stream header", () => {
  const duplicateNumbers = makePdfWithObjectStream(
    Buffer.from("4 0 4 1 << /Type /Example /Value 42 >>", "latin1"),
    8,
    2
  );
  assert.throws(() => new PdfClassicReader(duplicateNumbers).getObject(4), /Número de objeto duplicado/);
});


test("page tree resolves pages and inherits MediaBox, Resources and Rotate", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 612 792] /Resources 5 0 R /Rotate 90 >>",
    3: "<< /Type /Page /Parent 2 0 R >>",
    4: "<< /Type /Page /Parent 2 0 R /CropBox [10 20 600 780] >>",
    5: "<< /Font << >> >>"
  });
  const pages = new PdfClassicReader(pdf).getPages();
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[0].mediaBox, [0, 0, 612, 792]);
  assert.deepEqual(pages[0].cropBox, [0, 0, 612, 792]);
  assert.equal(pages[0].rotate, 90);
  assert.equal(pages[1].rotate, 90);
  assert.deepEqual(pages[1].cropBox, [10, 20, 600, 780]);
  assert.equal(pages[0].resources.type, "dictionary");
});

test("page tree validates /Count against actual descendant page count", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 2 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R >>"
  });
  assert.throws(() => new PdfClassicReader(pdf).getPages(), /Count no coincide/);
});

test("page tree rejects duplicate nodes and cyclic references", () => {
  const duplicate = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R 3 0 R] /Count 2 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R >>"
  });
  assert.throws(() => new PdfClassicReader(duplicate).getPages(), /ciclo o un nodo duplicado/);

  const cycle = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [2 0 R] /Count 0 /MediaBox [0 0 100 100] >>"
  });
  assert.throws(() => new PdfClassicReader(cycle).getPages(), /ciclo o un nodo duplicado/);
});

test("page tree rejects inconsistent parents, invalid boxes and non-right-angle rotation", () => {
  const wrongParent = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 4 0 R >>",
    4: "<< /Type /Pages /Kids [] /Count 0 >>"
  });
  assert.throws(() => new PdfClassicReader(wrongParent).getPages(), /Parent/);

  const invalidBox = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 0 100] >>",
    3: "<< /Type /Page /Parent 2 0 R >>"
  });
  assert.throws(() => new PdfClassicReader(invalidBox).getPages(), /MediaBox/);

  const invalidRotate = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] /Rotate 45 >>",
    3: "<< /Type /Page /Parent 2 0 R >>"
  });
  assert.throws(() => new PdfClassicReader(invalidRotate).getPages(), /Rotate/);
});

test("page tree enforces page-count and recursion budgets", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R >>"
  });
  const reader = new PdfClassicReader(pdf);
  assert.throws(() => reader.getPages(0), /límite de páginas/);
  assert.throws(() => reader.getPages(1, 0), /profundidad máxima/);
  const nested = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Pages /Parent 2 0 R /Kids [4 0 R] /Count 1 >>",
    4: "<< /Type /Page /Parent 3 0 R >>"
  });
  assert.throws(() => new PdfClassicReader(nested).getPages(1, 1), /profundidad máxima/);
});


test("page tree clips inherited or local CropBox to MediaBox", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /CropBox [-10 10 120 90] >>"
  });
  const [page] = new PdfClassicReader(pdf).getPages();
  assert.deepEqual(page.cropBox, [0, 10, 100, 90]);
});

test("page tree rejects a CropBox with no visible intersection with MediaBox", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /CropBox [110 110 120 120] >>"
  });
  assert.throws(() => new PdfClassicReader(pdf).getPages(), /intersección visible/);
});

test("page tree enforces the configured maximum number of pages", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R >>",
    4: "<< /Type /Page /Parent 2 0 R >>"
  });
  assert.throws(() => new PdfClassicReader(pdf).getPages(1), /límite de páginas configurado/);
});


test("page content reader returns referenced content streams in PDF order", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents [4 0 R 5 0 R] >>",
    4: "<< /Length 4 >>\nstream\nq Q\nendstream",
    5: "<< /Length 4 >>\nstream\nQ q\nendstream"
  });
  const reader = new PdfClassicReader(pdf);
  const [page] = reader.getPages();
  const streams = reader.getPageContentStreams(page);
  assert.equal(streams.length, 2);
  assert.equal(streams[0].toString("latin1"), "q Q\n");
  assert.equal(streams[1].toString("latin1"), "Q q\n");
});

test("page content reader accepts an indirect array and an indirect single stream", () => {
  const arrayPdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "[5 0 R 6 0 R]",
    5: "<< /Length 2 >>\nstream\nq\nendstream",
    6: "<< /Length 2 >>\nstream\nQ\nendstream"
  });
  const arrayReader = new PdfClassicReader(arrayPdf);
  assert.deepEqual(arrayReader.getPageContentStreams(arrayReader.getPages()[0]).map(x => x.toString()), ["q\n", "Q\n"]);

  const streamPdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length 2 >>\nstream\nq\nendstream"
  });
  const streamReader = new PdfClassicReader(streamPdf);
  assert.equal(streamReader.getPageContentStreams(streamReader.getPages()[0])[0].toString(), "q\n");
});

test("page content reader handles empty contents and enforces decoded-byte budgets", () => {
  const emptyPdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R >>"
  });
  const emptyReader = new PdfClassicReader(emptyPdf);
  assert.deepEqual(emptyReader.getPageContentStreams(emptyReader.getPages()[0]), []);
  assert.throws(() => emptyReader.getPageContentStreams(emptyReader.getPages()[0], 0), /límite de contenido/);

  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents [4 0 R 5 0 R] >>",
    4: "<< /Length 4 >>\nstream\nq Q\nendstream",
    5: "<< /Length 4 >>\nstream\nQ q\nendstream"
  });
  const reader = new PdfClassicReader(pdf);
  assert.throws(() => reader.getPageContentStreams(reader.getPages()[0], 7), /límite de memoria/);
});

test("page content reader rejects non-reference content entries and missing streams", () => {
  const direct = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents [42] >>"
  });
  assert.throws(() => new PdfClassicReader(direct).getPageContentStreams(new PdfClassicReader(direct).getPages()[0]), /referencia indirecta/);

  const missing = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 9 0 R >>"
  });
  const missingReader = new PdfClassicReader(missing);
  assert.throws(() => missingReader.getPageContentStreams(missingReader.getPages()[0]), /no tiene una entrada xref activa/);
});


test("page content operations parse text, graphics, arrays and keep stream boundaries", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents [4 0 R 5 0 R] >>",
    4: "<< /Length 25 >>\nstream\nBT /F1 12 Tf (Hola) Tj ET\nendstream",
    5: "<< /Length 20 >>\nstream\nq 1 0 0 1 10 20 cm Q\nendstream"
  });
  const reader = new PdfClassicReader(pdf);
  const operations = reader.getPageContentOperations(reader.getPages()[0]);
  assert.deepEqual(operations.map(x => [x.streamIndex, x.operator]), [
    [0, "BT"], [0, "Tf"], [0, "Tj"], [0, "ET"],
    [1, "q"], [1, "cm"], [1, "Q"]
  ]);
  assert.equal(operations[1].operands[0].type, "name");
  assert.equal(operations[1].operands[1], 12);
  assert.equal(operations[2].operands[0].type, "string");
  assert.equal(operations[2].operands[0].bytes.toString("latin1"), "Hola");
  assert.deepEqual(operations[5].operands, [1, 0, 0, 1, 10, 20]);
});

test("page content operations reject dangling operands, inline images and operation overflows", () => {
  const dangling = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length 2 >>\nstream\n42\nendstream"
  });
  const danglingReader = new PdfClassicReader(dangling);
  assert.throws(() => danglingReader.getPageContentOperations(danglingReader.getPages()[0]), /operandos sin operador/);

  const inline = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length 15 >>\nstream\nBI /W 1 ID x EI\nendstream"
  });
  const inlineReader = new PdfClassicReader(inline);
  assert.throws(() => inlineReader.getPageContentOperations(inlineReader.getPages()[0]), /Inline images/);

  const limited = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length 8 >>\nstream\nq Q q Q\nendstream"
  });
  const limitedReader = new PdfClassicReader(limited);
  assert.throws(() => limitedReader.getPageContentOperations(limitedReader.getPages()[0], { maxOperations: 2 }), /límite de operaciones/);
});


test("page text runs preserve string bytes for Tj, TJ and quote text-show operators", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length 63 >>\nstream\nBT (Hola) Tj [( mundo) 120 (!)] TJ (línea) ' 20 30 (final) \" ET\nendstream"
  });
  const reader = new PdfClassicReader(pdf);
  const runs = reader.getPageTextRuns(reader.getPages()[0]);
  assert.deepEqual(runs.map(x => [x.operator, x.partIndex, x.bytes.toString("latin1")]), [
    ["Tj", 0, "Hola"],
    ["TJ", 0, " mundo"],
    ["TJ", 2, "!"],
    ["'", 0, "línea"],
    ["\"", 0, "final"]
  ]);
});

test("page text runs reject malformed text-show operands instead of coercing them", () => {
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length 11 >>\nstream\nBT 42 Tj ET\nendstream"
  });
  const reader = new PdfClassicReader(pdf);
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /no es cadena PDF/);
});


test("page text runs recursively extract text from Form XObjects using inherited page resources", () => {
  const pageContent = "BT /F1 10 Tf (PAGE) Tj ET /Fm1 Do";
  const formContent = "BT /F1 10 Tf (FORM) Tj ET";
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 6 0 R >> /XObject << /Fm1 5 0 R >> >> /Contents 4 0 R >>",
    4: "<< /Length " + Buffer.byteLength(pageContent, "latin1") + " >>\nstream\n" + pageContent + "\nendstream",
    5: "<< /Type /XObject /Subtype /Form /BBox [0 0 100 100] /Length " +
      Buffer.byteLength(formContent, "latin1") + " >>\nstream\n" + formContent + "\nendstream",
    6: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
  });
  const reader = new PdfClassicReader(pdf);
  const runs = reader.getPageTextRuns(reader.getPages()[0]);
  assert.deepEqual(runs.map(run => [run.bytes.toString("latin1"), run.unicode]), [
    ["PAGE", "PAGE"],
    ["FORM", "FORM"]
  ]);
  assert.notEqual(runs[0].streamIndex, runs[1].streamIndex);
  assert.throws(
    () => reader.getPageTextRuns(reader.getPages()[0], {
      maxDecodedBytes: Buffer.byteLength(pageContent, "latin1") + Buffer.byteLength(formContent, "latin1") - 1
    }),
    /límite de memoria configurado|límite configurado|presupuesto de bytes decodificados/
  );
});

test("page text runs reject recursive Form XObject cycles and enforce nesting limits", () => {
  const content = "/Fm1 Do";
  const pdf = makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Fm1 5 0 R >> >> /Contents 4 0 R >>",
    4: "<< /Length " + Buffer.byteLength(content, "latin1") + " >>\nstream\n" + content + "\nendstream",
    5: "<< /Type /XObject /Subtype /Form /BBox [0 0 100 100] /Length " +
      Buffer.byteLength(content, "latin1") + " >>\nstream\n" + content + "\nendstream"
  });
  const reader = new PdfClassicReader(pdf);
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /Referencia circular entre Form XObjects/);
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0], { maxFormDepth: 0 }), /anidación de Form XObjects/);
});


test("page text extraction enforces balanced BT/ET text objects", () => {
  const makeReader = (content) => new PdfClassicReader(makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length " + Buffer.byteLength(content, "latin1") + " >>\nstream\n" + content + "\nendstream"
  }));
  const outside = makeReader("(outside) Tj");
  assert.throws(() => outside.getPageTextRuns(outside.getPages()[0]),
    /dentro de un objeto de texto/);
  const nested = makeReader("BT BT (x) Tj ET ET");
  assert.throws(() => nested.getPageTextRuns(nested.getPages()[0]), /No se permite anidar operadores BT/);
  const unmatched = makeReader("ET");
  assert.throws(() => unmatched.getPageTextRuns(unmatched.getPages()[0]), /no tiene un BT correspondiente/);
  const unclosed = makeReader("BT (x) Tj");
  assert.throws(() => unclosed.getPageTextRuns(unclosed.getPages()[0]), /termina sin cerrar el objeto de texto/);
});


test("page text extraction rejects graphics-state and XObject operators inside BT/ET", () => {
  const makeReader = (content) => new PdfClassicReader(makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>",
    4: "<< /Length " + Buffer.byteLength(content, "latin1") + " >>\nstream\n" + content + "\nendstream"
  }));
  for (const operator of ["q", "Q", "/Fm1 Do"]) {
    const reader = makeReader("BT " + operator + " ET");
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]),
      /no está permitido dentro de un objeto de texto BT\/ET/);
  }
  for (const content of ["1 q", "1 Q"]) {
    const reader = makeReader(content);
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /no admite operandos/);
  }
});


test("page text extraction decodes Type0 Identity-H fonts through ToUnicode and validates CID descendants", () => {
  const content = "BT /F0 12 Tf <0001> Tj ET";
  const cmap = "begincmap\\n1 begincodespacerange <0000> <FFFF> endcodespacerange\\n1 beginbfchar <0001> <0041> endbfchar\\nendcmap";
  const makeType0Pdf = (fontDictionary, descendant = "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>") =>
    makePdfWithObjects({
      1: "<< /Type /Catalog /Pages 2 0 R >>",
      2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
      3: "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F0 6 0 R >> >> /Contents 4 0 R >>",
      4: "<< /Length " + Buffer.byteLength(content, "latin1") + " >>\\nstream\\n" + content + "\\nendstream",
      5: "<< /Length " + Buffer.byteLength(cmap, "latin1") + " >>\\nstream\\n" + cmap + "\\nendstream",
      6: fontDictionary,
      7: descendant
    });
  const valid = makeType0Pdf("<< /Type /Font /Subtype /Type0 /BaseFont /Example /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 5 0 R >>");
  const reader = new PdfClassicReader(valid);
  const runs = reader.getPageTextRuns(reader.getPages()[0]);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].bytes.toString("hex"), "0001");
  assert.equal(runs[0].unicode, "A");

  const missingDescendant = makeType0Pdf("<< /Type /Font /Subtype /Type0 /BaseFont /Example /Encoding /Identity-H /ToUnicode 5 0 R >>");
  const invalidReader = new PdfClassicReader(missingDescendant);
  assert.throws(() => invalidReader.getPageTextRuns(invalidReader.getPages()[0]), /DescendantFonts.*exactamente una fuente CID/);

  const invalidCidFont = makeType0Pdf(
    "<< /Type /Font /Subtype /Type0 /BaseFont /Example /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Example >>"
  );
  const invalidCidReader = new PdfClassicReader(invalidCidFont);
  assert.throws(() => invalidCidReader.getPageTextRuns(invalidCidReader.getPages()[0]), /CIDFontType0.*CIDFontType2/);
});
