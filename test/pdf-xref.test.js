import test from "node:test";
import assert from "node:assert/strict";
import { findPdfStartXref, parseClassicPdfXref, readClassicPdfXref } from "../dist/pdf-xref.js";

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
