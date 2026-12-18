import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { PdfClassicReader } from "../dist/pdf-file-reader.js";

function pdfWithStream({ indirectLength = false, circularLength = false, filter = true, corruptLength = false } = {}) {
  const payload = Buffer.from("MIConversorPDF: stream de prueba\n", "latin1");
  const encoded = filter ? deflateSync(payload) : payload;
  const parts = ["%PDF-1.7\n"];
  const offsets = [];
  function addObject(id, body) {
    offsets[id] = Buffer.byteLength(parts.join(""), "latin1");
    parts.push(id + " 0 obj\n", body, "\nendobj\n");
  }
  addObject(1, "<< /Type /Catalog /Data 2 0 R >>");
  const length = encoded.length + (corruptLength ? 2 : 0);
  const lengthEntry = circularLength ? "/Length 2 0 R" : (indirectLength ? "/Length 3 0 R" : "/Length " + length);
  const filterEntry = filter ? "/Filter /FlateDecode " : "";
  offsets[2] = Buffer.byteLength(parts.join(""), "latin1");
  parts.push("2 0 obj\n<< " + lengthEntry + " " + filterEntry + ">>\nstream\n");
  parts.push(encoded.toString("latin1"), "\nendstream\nendobj\n");
  if (indirectLength) addObject(3, String(length));
  const xref = Buffer.byteLength(parts.join(""), "latin1");
  const size = indirectLength ? 4 : 3;
  parts.push("xref\n0 " + size + "\n", "0000000000 65535 f \n");
  for (let i = 1; i < size; i++) {
    parts.push(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  }
  parts.push("trailer\n<< /Size " + size + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return { source: parts.join(""), payload, encoded };
}

test("classic reader extracts a stream with direct /Length and FlateDecode", () => {
  const fixture = pdfWithStream();
  const reader = new PdfClassicReader(fixture.source);
  assert.deepEqual(reader.getStream(2), fixture.payload);
});

test("classic reader resolves an indirect stream /Length", () => {
  const fixture = pdfWithStream({ indirectLength: true });
  const reader = new PdfClassicReader(fixture.source);
  assert.deepEqual(reader.getStream(2), fixture.payload);
});

test("classic reader returns unfiltered stream bytes unchanged", () => {
  const fixture = pdfWithStream({ filter: false });
  const reader = new PdfClassicReader(fixture.source);
  assert.deepEqual(reader.getStream(2), fixture.payload);
});

test("classic reader enforces decoded stream size and rejects unsupported filters", () => {
  const fixture = pdfWithStream();
  const reader = new PdfClassicReader(fixture.source);
  assert.throws(() => reader.getStream(2, 4), /límite configurado/);
  const unsupported = fixture.source.replace("/FlateDecode", "/DCTDecode  ");
  assert.throws(() => new PdfClassicReader(unsupported).getStream(2), /únicamente \/FlateDecode/);
});

test("classic reader rejects an incorrect declared stream length", () => {
  const fixture = pdfWithStream({ corruptLength: true });
  const reader = new PdfClassicReader(fixture.source);
  assert.throws(() => reader.getObject(2), /falta endstream/);
});

test("classic reader rejects circular indirect stream length references", () => {
  const fixture = pdfWithStream({ circularLength: true });
  assert.throws(() => new PdfClassicReader(fixture.source).getObject(2), /Referencia circular/);
});

test("classic reader rejects FlateDecode predictors until implemented", () => {
  const fixture = pdfWithStream();
  const withPredictor = fixture.source.replace("/Filter /FlateDecode", "/Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 4 >>");
  assert.throws(() => new PdfClassicReader(withPredictor).getStream(2), /predictores aún no están implementados/);
});
