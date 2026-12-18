import test from "node:test";
import assert from "node:assert/strict";
import { PdfClassicReader } from "../dist/pdf-file-reader.js";


function makePdfWithObjectStream() {
  const parts = ['%PDF-1.7\n'];
  const offsets = [];
  function add(id, body) { offsets[id] = Buffer.byteLength(parts.join(''), 'latin1'); parts.push(id + ' 0 obj\n' + body + '\nendobj\n'); }
  add(1, '<< /Type /Catalog /Pages 2 0 R >>');
  add(2, '<< /Type /Pages /Count 0 /Kids [] >>');
  const objectBody = '<< /Type /Example /Value 42 >>';
  const objectData = Buffer.from('4 0 ' + objectBody, 'latin1');
  add(3, '<< /Type /ObjStm /N 1 /First 4 /Length ' + objectData.length + ' >>\nstream\n' + objectData.toString('latin1') + '\nendstream');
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
