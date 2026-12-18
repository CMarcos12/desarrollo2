import test from "node:test";
import assert from "node:assert/strict";
import { findPdfStartXref, parseClassicPdfXref, readClassicPdfXref, parsePdfXrefStream, readPdfXref } from "../dist/pdf-xref.js";
import { PdfClassicReader } from "../dist/pdf-file-reader.js";


function makeXrefStreamPdf() {
  const parts = ["%PDF-1.7\n"];
  const offsets = [];
  function add(id, body) {
    offsets[id] = Buffer.byteLength(parts.join(""), "latin1");
    parts.push(id + " 0 obj\n" + body + "\nendobj\n");
  }
  add(1, "<< /Type /Catalog /Pages 2 0 R >>");
  add(2, "<< /Type /Pages /Count 0 /Kids [] >>");
  const xrefOffset = Buffer.byteLength(parts.join(""), "latin1");
  offsets[3] = xrefOffset;
  const row = (type, field2, field3) => [
    type,
    (field2 >>> 24) & 255, (field2 >>> 16) & 255, (field2 >>> 8) & 255, field2 & 255,
    (field3 >>> 8) & 255, field3 & 255
  ];
  const bytes = Buffer.from([
    ...row(0, 0, 65535),
    ...row(1, offsets[1], 0),
    ...row(1, offsets[2], 0),
    ...row(1, offsets[3], 0)
  ]);
  add(3, "<< /Type /XRef /Size 4 /Root 1 0 R /W [1 4 2] /Index [0 4] /Length " + bytes.length + " >>\nstream\n" + bytes.toString("latin1") + "\nendstream");
  parts.push("startxref\n", String(xrefOffset), "\n%%EOF\n");
  return parts.join("");
}

\nfunction makeIncrementalPdf() {\n  const original = makePdf();\n  const previousXref = findPdfStartXref(original);\n  const updatedOffset = Buffer.byteLength(original, 'latin1');\n  const update = '1 0 obj\n<< /Type /Catalog /Revision 2 >>\nendobj\n';\n  const xrefOffset = updatedOffset + Buffer.byteLength(update, 'latin1');\n  const row = String(updatedOffset).padStart(10, '0') + ' 00000 n \n';\n  return original + update + 'xref\n1 1\n' + row + 'trailer\n<< /Size 2 /Root 1 0 R /Prev ' + previousXref + ' >>\nstartxref\n' + xrefOffset + '\n%%EOF\n';\n}\n
function makePdf({ wrongOffset = false, duplicate = false } = {}) {
  const parts = ["%PDF-1.7\n"];
  const offsets = [0, parts.join("").length];
  parts.push("1 0 obj\n<< /Type /Catalog >>\nendobj\n");
  const xrefOffset = parts.join("").length;
  const first = wrongOffset ? offsets[1] + 1 : offsets[1];
  const rows = [
    "0000000000 65535 f \n",
    String(first).padStart(10, "0") + " 00000 n \n"
  ];
  parts.push("xref\n0 2\n", rows.join(""));
  if (duplicate) parts.push("1 1\n", rows[1]);
  parts.push("trailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n", String(xrefOffset), "\n%%EOF\n");
  return parts.join("");
}

test("findPdfStartXref resolves the final classic xref pointer", () => {
  const pdf = makePdf();
  assert.equal(findPdfStartXref(pdf), pdf.indexOf("xref\n"));
  assert.equal(readClassicPdfXref(pdf).offset, pdf.indexOf("xref\n"));
});

test("classic xref parser reads free and in-use entries and trailer", () => {
  const pdf = makePdf();
  const parsed = parseClassicPdfXref(pdf, pdf.indexOf("xref\n"));
  assert.equal(parsed.entries.size, 2);
  assert.deepEqual(parsed.entries.get(0), { object: 0, generation: 65535, offset: 0, inUse: false });
  assert.deepEqual(parsed.entries.get(1), { object: 1, generation: 0, offset: pdf.indexOf("1 0 obj"), inUse: true });
  assert.equal(parsed.trailer.entries.get("Size"), 2);
  assert.deepEqual(parsed.trailer.entries.get("Root"), { type: "reference", object: 1, generation: 0 });
});

test("xref parser rejects a pointer that does not address its declared object", () => {
  const pdf = makePdf({ wrongOffset: true });
  assert.throws(() => readClassicPdfXref(pdf), /no apunta a su cabecera/);
});

test("xref parser rejects duplicate object entries and malformed subsections", () => {
  const duplicate = makePdf({ duplicate: true });
  assert.throws(() => readClassicPdfXref(duplicate), /duplicado/);
  const malformed = makePdf().replace("0 2\n", "0 x\n");
  assert.throws(() => readClassicPdfXref(malformed), /cantidad de entradas/);
});

test("xref parser validates /Size and rejects missing trailer or bad startxref", () => {
  const badSize = makePdf().replace("/Size 2", "/Size 0");
  assert.throws(() => readClassicPdfXref(badSize), /Size/);
  const noTrailer = makePdf().replace("trailer\n", "notrailer\n");
  assert.throws(() => readClassicPdfXref(noTrailer), /trailer/);
  assert.throws(() => findPdfStartXref("%PDF-1.7\n%%EOF"), /startxref/);
  assert.throws(() => findPdfStartXref("%PDF-1.7\nstartxref\n99999\n%%EOF"), /fuera del archivo/);
});

test("xref parser rejects a non-xref offset and malformed entry rows", () => {
  const pdf = makePdf();
  assert.throws(() => parseClassicPdfXref(pdf, 0), /se esperaba xref/);
  const activeOffset = String(pdf.indexOf("1 0 obj")).padStart(10, "0") + " 00000 n";
  const bad = pdf.replace(activeOffset, "9999999999 00000 n");
  assert.throws(() => readClassicPdfXref(bad), /offset inválido/);
});

test("xref stream parser reads binary entries and the reader resolves its catalog", () => {
  const pdf = makeXrefStreamPdf();
  const offset = findPdfStartXref(pdf);
  const parsed = parsePdfXrefStream(pdf, offset);
  assert.equal(parsed.entries.get(1).offset, pdf.indexOf("1 0 obj"));
  assert.equal(parsed.entries.get(2).inUse, true);
  assert.equal(parsed.entries.get(0).inUse, false);
  assert.equal(parsed.trailer.entries.get("Size"), 4);
  const reader = new PdfClassicReader(pdf);
  assert.equal(reader.getRootObject().object, 1);
  assert.equal(reader.resolve(reader.getRootObject().value.entries.get("Pages")).type, "dictionary");
});

test("xref stream parser rejects malformed widths, data lengths and filters", () => {
  const pdf = makeXrefStreamPdf();
  assert.throws(() => parsePdfXrefStream(pdf.replace("/W [1 4 2]", "/W [1 9 2]"), findPdfStartXref(pdf)), /anchos/);
  assert.throws(() => parsePdfXrefStream(pdf.replace("/Length 28", "/Length 27"), findPdfStartXref(pdf)), /longitud|endstream/);
});
\ntest('readPdfXref merges incremental revisions and gives newest objects precedence', () => {\n  const pdf = makeIncrementalPdf();\n  const xref = readPdfXref(pdf);\n  assert.equal(xref.entries.get(1).offset, pdf.indexOf('1 0 obj'));\n  assert.equal(xref.entries.get(0).inUse, false);\n  assert.equal(xref.trailer.entries.get('Prev'), findPdfStartXref(pdf.slice(0, pdf.indexOf('1 0 obj', 10))));\n  const reader = new PdfClassicReader(pdf);\n  assert.equal(reader.getRootObject().object, 1);\n  assert.equal(reader.getObject(1).value.entries.get('Revision'), 2);\n});\n\ntest('readPdfXref rejects cyclic and out-of-range /Prev pointers', () => {\n  const pdf = makePdf();\n  const xrefOffset = findPdfStartXref(pdf);\n  const cyclic = pdf.replace('/Size 2 /Root 1 0 R', '/Size 2 /Root 1 0 R /Prev ' + xrefOffset);\n  assert.throws(() => readPdfXref(cyclic), /ciclo/);\n  const outside = pdf.replace('/Size 2 /Root 1 0 R', '/Size 2 /Root 1 0 R /Prev 999999');\n  assert.throws(() => readPdfXref(outside), /Prev/);\n});\n