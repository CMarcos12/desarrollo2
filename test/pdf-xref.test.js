import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { findPdfStartXref, parseClassicPdfXref, readClassicPdfXref, parsePdfXrefStream, readPdfXref } from "../dist/pdf-xref.js";
import { PdfClassicReader } from "../dist/pdf-file-reader.js";


function makeXrefStreamPdf({ predictor = 1 } = {}) {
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
  let encoded = bytes;
  let filterDictionary = "";
  if (predictor >= 10 && predictor <= 14) {
    const filtered = Buffer.from(bytes);
    if (predictor === 11) {
      for (let rowIndex = 0; rowIndex < bytes.length / 7; rowIndex++) {
        const rowStart = rowIndex * 7;
        for (let column = 1; column < 7; column++) {
          filtered[rowStart + column] = (bytes[rowStart + column] - bytes[rowStart + column - 1] + 256) & 255;
        }
      }
    }
    encoded = deflateSync(filtered);
    filterDictionary = " /Filter /FlateDecode /DecodeParms << /Predictor " + predictor +
      " /Colors 1 /BitsPerComponent 8 /Columns 7 >>";
  } else if (predictor === 15) {
    const tagged = Buffer.alloc(bytes.length + bytes.length / 7);
    for (let rowIndex = 0; rowIndex < bytes.length / 7; rowIndex++) {
      tagged[rowIndex * 8] = 0;
      bytes.copy(tagged, rowIndex * 8 + 1, rowIndex * 7, rowIndex * 7 + 7);
    }
    encoded = deflateSync(tagged);
    filterDictionary = " /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns 7 >>";
  }
  add(3, "<< /Type /XRef /Size 4 /Root 1 0 R /W [1 4 2] /Index [0 4] /Length " +
    encoded.length + filterDictionary + " >>\nstream\n" + encoded.toString("latin1") + "\nendstream");
  parts.push("startxref\n", String(xrefOffset), "\n%%EOF\n");
  return parts.join("");
}

function makeIncrementalPdf() {
  const original = makePdf();
  const previousXref = findPdfStartXref(original);
  const updatedOffset = Buffer.byteLength(original, "latin1");
  const update = "1 0 obj\n<< /Type /Catalog /Revision 2 >>\nendobj\n";
  const xrefOffset = updatedOffset + Buffer.byteLength(update, "latin1");
  const row = String(updatedOffset).padStart(10, "0") + " 00000 n \n";
  return original + update + "xref\n1 1\n" + row + "trailer\n<< /Size 2 /Root 1 0 R /Prev " + previousXref + " >>\nstartxref\n" + xrefOffset + "\n%%EOF\n";
}

function makeHybridPdf() {
  const parts = ["%PDF-1.7\n"];
  const offsets = [];
  function add(id, body) {
    offsets[id] = Buffer.byteLength(parts.join(""), "latin1");
    parts.push(id + " 0 obj\n" + body + "\nendobj\n");
  }
  add(1, "<< /Type /Catalog /Pages 2 0 R >>");
  add(2, "<< /Type /Pages /Count 0 /Kids [] >>");
  const compressed = Buffer.from("4 0 << /Type /Example /Value 4 >>", "latin1");
  add(3, "<< /Type /ObjStm /N 1 /First 4 /Length " + compressed.length + " >>\nstream\n" + compressed.toString("latin1") + "\nendstream");
  offsets[5] = Buffer.byteLength(parts.join(""), "latin1");
  const row = (type, offset, generation) => [
    type, (offset >>> 24) & 255, (offset >>> 16) & 255,
    (offset >>> 8) & 255, offset & 255, (generation >>> 8) & 255, generation & 255
  ];
  const streamData = Buffer.from([...row(2, 3, 0), ...row(1, offsets[5], 0)]);
  add(5, "<< /Type /XRef /Size 6 /W [1 4 2] /Index [4 2] /Length " + streamData.length + " >>\nstream\n" + streamData.toString("latin1") + "\nendstream");
  const classicOffset = Buffer.byteLength(parts.join(""), "latin1");
  const rows = [
    "0000000000 65535 f \n",
    ...[1, 2, 3].map(id => String(offsets[id]).padStart(10, "0") + " 00000 n \n"),
    "0000000000 00000 f \n",
    String(offsets[5]).padStart(10, "0") + " 00000 n \n"
  ];
  parts.push("xref\n0 6\n", rows.join(""));
  parts.push("trailer\n<< /Size 6 /Root 1 0 R /XRefStm " + offsets[5] + " >>\nstartxref\n" + classicOffset + "\n%%EOF\n");
  return parts.join("");
}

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

test("xref offsets must point to the first byte of an indirect object header", () => {
  const pdf = makePdf();
  const objectOffset = pdf.indexOf("1 0 obj");
  const exact = String(objectOffset).padStart(10, "0") + " 00000 n";
  const precedingWhitespace = String(objectOffset - 1).padStart(10, "0") + " 00000 n";
  const malformed = pdf.replace(exact, precedingWhitespace);
  assert.throws(() => readClassicPdfXref(malformed), /no apunta a su cabecera/);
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

test("xref stream decodes fixed PNG predictors without per-row filter bytes", () => {
  const pdf = makeXrefStreamPdf({ predictor: 10 });
  const parsed = parsePdfXrefStream(pdf, findPdfStartXref(pdf));
  assert.equal(parsed.entries.get(1).offset, pdf.indexOf("1 0 obj"));
  assert.equal(parsed.entries.get(3).inUse, true);
});

test("xref stream applies the fixed PNG Sub predictor without a row tag", () => {
  const pdf = makeXrefStreamPdf({ predictor: 11 });
  const parsed = parsePdfXrefStream(pdf, findPdfStartXref(pdf));
  assert.equal(parsed.entries.get(2).offset, pdf.indexOf("2 0 obj"));
  assert.equal(parsed.entries.get(3).offset, pdf.indexOf("3 0 obj"));
});

test("xref stream decodes PNG predictor 15 with per-row filter bytes", () => {
  const pdf = makeXrefStreamPdf({ predictor: 15 });
  const parsed = parsePdfXrefStream(pdf, findPdfStartXref(pdf));
  assert.equal(parsed.entries.get(2).offset, pdf.indexOf("2 0 obj"));
});

test("xref stream parser rejects malformed widths, data lengths and filters", () => {
  const pdf = makeXrefStreamPdf();
  assert.throws(() => parsePdfXrefStream(pdf.replace("/W [1 4 2]", "/W [1 9 2]"), findPdfStartXref(pdf)), /anchos/);
  assert.throws(() => parsePdfXrefStream(pdf.replace("/Length 28", "/Length 27"), findPdfStartXref(pdf)), /longitud|endstream/);
});
test("readPdfXref merges incremental revisions and gives newest objects precedence", () => {
  const pdf = makeIncrementalPdf();
  const xref = readPdfXref(pdf);
  assert.equal(xref.entries.get(1).offset, pdf.lastIndexOf("1 0 obj"));
  assert.equal(xref.entries.get(0).inUse, false);
  const reader = new PdfClassicReader(pdf);
  assert.equal(reader.getRootObject().object, 1);
  assert.equal(reader.getObject(1).value.entries.get("Revision"), 2);
});

test("readPdfXref rejects cyclic and out-of-range /Prev pointers", () => {
  const pdf = makePdf();
  const xrefOffset = findPdfStartXref(pdf);
  const cyclic = pdf.replace("/Size 2 /Root 1 0 R", "/Size 2 /Root 1 0 R /Prev " + xrefOffset);
  assert.throws(() => readPdfXref(cyclic), /ciclo/);
  const outside = pdf.replace("/Size 2 /Root 1 0 R", "/Size 2 /Root 1 0 R /Prev 999999");
  assert.throws(() => readPdfXref(outside), /Prev/);
});

test("readPdfXref rejects /Prev pointers that move forward in the file", () => {
  const original = makePdf();
  const firstXrefOffset = Buffer.byteLength(original, "latin1");
  const firstSection = "xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 2 /Root 1 0 R /Prev 0000000000 >>\n";
  const secondXrefOffset = firstXrefOffset + Buffer.byteLength(firstSection, "latin1");
  const correctedFirst = firstSection.replace("/Prev 0000000000", "/Prev " + String(secondXrefOffset).padStart(10, "0"));
  const secondSection = "xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 2 /Root 1 0 R >>\n";
  const pdf = original + correctedFirst + secondSection +
    "startxref\n" + firstXrefOffset + "\n%%EOF\n";
  assert.throws(() => readPdfXref(pdf), /Prev debe apuntar a una revisión xref anterior/);
});

test("readPdfXref merges hybrid-reference files with /XRefStm", () => {
  const pdf = makeHybridPdf();
  const xref = readPdfXref(pdf);
  assert.equal(xref.entries.get(4).inUse, true);
  assert.equal(xref.entries.get(4).objectStream, 3);
  assert.equal(xref.entries.get(4).objectIndex, 0);
  const reader = new PdfClassicReader(pdf);
  assert.equal(reader.getObject(4).value.entries.get("Value"), 4);
});

test("readPdfXref rejects invalid hybrid /XRefStm offsets", () => {
  const pdf = makePdf().replace("/Size 2 /Root 1 0 R", "/Size 2 /Root 1 0 R /XRefStm 999999");
  assert.throws(() => readPdfXref(pdf), /XRefStm/);
});

test("readPdfXref rejects a hybrid /XRefStm pointer to a later offset", () => {
  const pdf = makeHybridPdf();
  const classicOffset = findPdfStartXref(pdf);
  const malformed = pdf.replace(/\/XRefStm \d+/, "/XRefStm " + (classicOffset + 1));
  assert.throws(() => readPdfXref(malformed), /XRefStm debe apuntar/);
});

test("readPdfXref follows /Prev when the previous revision uses an xref stream", () => {
  const original = makeXrefStreamPdf();
  const previousXref = findPdfStartXref(original);
  const updatedOffset = Buffer.byteLength(original, "latin1");
  const update = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R /Revision 2 >>\nendobj\n";
  const xrefOffset = updatedOffset + Buffer.byteLength(update, "latin1");
  const row = String(updatedOffset).padStart(10, "0") + " 00000 n \n";
  const pdf = original + update + "xref\n1 1\n" + row +
    "trailer\n<< /Size 4 /Root 1 0 R /Prev " + previousXref + " >>\n" +
    "startxref\n" + xrefOffset + "\n%%EOF\n";
  const reader = new PdfClassicReader(pdf);
  assert.equal(reader.getObject(1).value.entries.get("Revision"), 2);
  assert.equal(reader.getObject(2).value.entries.get("Count"), 0);
  assert.equal(reader.getObject(3).value.type, "stream");
});

test("newer free xref entries override older in-use objects", () => {
  const original = makePdf();
  const previousXref = findPdfStartXref(original);
  const xrefOffset = Buffer.byteLength(original, "latin1");
  const pdf = original +
    "xref\n1 1\n0000000000 00001 f \n" +
    "trailer\n<< /Size 2 /Root 1 0 R /Prev " + previousXref + " >>\n" +
    "startxref\n" + xrefOffset + "\n%%EOF\n";
  const xref = readPdfXref(pdf);
  assert.equal(xref.entries.get(1).inUse, false);
  assert.equal(xref.entries.get(1).generation, 1);
});


test("PDF xref APIs reject strings that cannot represent byte-accurate Latin-1 offsets", () => {
  const classic = makePdf();
  const invalidClassic = classic + "\u0100";
  assert.throws(() => findPdfStartXref(invalidClassic), /Latin-1/);
  assert.throws(() => readPdfXref(invalidClassic), /Latin-1/);
  assert.throws(() => parseClassicPdfXref(invalidClassic, classic.indexOf("xref\n")), /Latin-1/);

  const xrefStream = makeXrefStreamPdf();
  const invalidStream = xrefStream + "\u0100";
  assert.throws(
    () => parsePdfXrefStream(invalidStream, findPdfStartXref(xrefStream)),
    /Latin-1/
  );
  assert.throws(() => new PdfClassicReader(invalidStream), /Latin-1/);
});
