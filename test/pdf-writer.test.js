import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { PdfWriter, num, pdfText } from "../dist/pdf.js";

test("PDF number serialization rejects non-finite and exponent-overflow values", () => {
  assert.equal(num(12.3456), "12.346");
  assert.equal(num(-0), "0");
  for (const value of [NaN, Infinity, -Infinity, 1e21, -1e21]) {
    assert.throws(() => num(value), RangeError);
  }
});

test("PDF text serialization escapes delimiters and emits UTF-16BE", () => {
  assert.equal(pdfText("a(b)\\c"), "(a\\(b\\)\\\\c)");
  assert.equal(pdfText("á"), "<feff00e1>");
  assert.throws(() => pdfText("\ud800"), /sustituto UTF-16 alto/);
  assert.throws(() => pdfText("\udc00"), /sustituto UTF-16 bajo/);
});

test("writer creates byte-accurate classic xref entries and a valid trailer", () => {
  const writer = new PdfWriter();
  const catalog = writer.add("<< /Type /Catalog >>");
  const info = writer.add("<< /Producer (MIConversorPDF) >>");
  const id = Buffer.from("00112233445566778899aabbccddeeff", "hex");
  const output = writer.build(catalog, info, id);
  const source = output.toString("latin1");

  assert.ok(source.startsWith("%PDF-1.7\n"));
  const startXref = Number(/startxref\n(\d+)\n%%EOF/.exec(source)?.[1]);
  assert.ok(Number.isSafeInteger(startXref));
  assert.equal(source.slice(startXref, startXref + 4), "xref");
  const objectOffsets = [...source.matchAll(/(\d{10}) 00000 n/g)].map((match) => Number(match[1]));
  assert.equal(objectOffsets.length, 2);
  assert.equal(source.slice(objectOffsets[0], objectOffsets[0] + 7), "1 0 obj");
  assert.equal(source.slice(objectOffsets[1], objectOffsets[1] + 7), "2 0 obj");
  assert.match(source, /\/Root 1 0 R/);
  assert.match(source, /\/Info 2 0 R/);
  assert.match(source, /\/ID \[<00112233445566778899aabbccddeeff> <00112233445566778899aabbccddeeff>\]/);
});

test("writer.add rejects invalid objects without reserving a broken object number", () => {
  const writer = new PdfWriter();
  assert.throws(() => writer.add("texto \u20ac"), /solo caracteres Latin-1/);
  assert.throws(() => writer.add(42), /debe ser texto o Buffer/);

  const catalog = writer.add("<< /Type /Catalog >>");
  const info = writer.add("<< >>");
  assert.equal(catalog, 1, "failed additions must not consume object numbers");
  assert.equal(info, 2);
  const output = writer.build(catalog, info, Buffer.alloc(16, 3));
  assert.match(output.toString("latin1"), /1 0 obj\n<< \/Type \/Catalog >>/);
  assert.match(output.toString("latin1"), /2 0 obj\n<< >>/);
});

test("writer snapshots buffers and records the exact compressed stream length", () => {
  const writer = new PdfWriter();
  const original = Buffer.from("MIConversorPDF - contenido binario");
  const streamObject = writer.addStream("/Type /EmbeddedFile", original, true);
  original.fill(0);
  const catalog = writer.add("<< /Type /Catalog >>");
  const info = writer.add("<< >>");
  const output = writer.build(catalog, info, Buffer.alloc(16, 7));
  const marker = Buffer.from(streamObject + " 0 obj\n", "latin1");
  const start = output.indexOf(marker);
  assert.notEqual(start, -1);
  const streamStart = output.indexOf(Buffer.from("stream\n", "latin1"), start) + 7;
  const streamEnd = output.indexOf(Buffer.from("\nendstream", "latin1"), streamStart);
  const compressed = output.subarray(streamStart, streamEnd);
  const dictionary = output.subarray(start, streamStart).toString("latin1");
  assert.match(dictionary, new RegExp("/Length " + compressed.length + "\\b"));
  assert.equal(inflateSync(compressed).toString(), "MIConversorPDF - contenido binario");
});

test("writer rejects undefined objects, invalid references, ids and versions", () => {
  const id = Buffer.alloc(16);
  const writer = new PdfWriter();
  const root = writer.alloc();
  const info = writer.add("<< >>");
  assert.throws(() => writer.build(root, info, id), /sin definir/);
  writer.set(root, "<< /Type /Catalog >>");
  assert.throws(() => writer.build(0, info, id), /Root/);
  assert.throws(() => writer.build(root, info, Buffer.alloc(15)), /16 bytes/);
  writer.version = "1.8";
  assert.throws(() => writer.build(root, info, id), /Versión PDF no válida/);
});

test("writer.set snapshots binary objects and leaves prior content intact after rejected writes", () => {
  const writer = new PdfWriter();
  const catalog = writer.alloc();
  const info = writer.add("<< >>");
  const original = Buffer.from("<< /Type /Catalog >>");
  writer.set(catalog, original);
  original.fill(0);

  assert.throws(() => writer.set(catalog, "texto \u20ac"), /solo caracteres Latin-1/);
  assert.throws(() => writer.set(0, "<< >>"), /objetos reservados/);
  assert.throws(() => writer.set(3, "<< >>"), /objetos reservados/);

  const output = writer.build(catalog, info, Buffer.alloc(16, 9));
  assert.match(output.toString("latin1"), /1 0 obj\n<< \/Type \/Catalog >>/);
});

test("writer emits uncompressed streams byte-for-byte without a filter", () => {
  const writer = new PdfWriter();
  const payload = Buffer.from([0x00, 0x25, 0xff, 0x0a, 0x00]);
  const streamObject = writer.addStream("/Type /EmbeddedFile", payload, false);
  const catalog = writer.add("<< /Type /Catalog >>");
  const info = writer.add("<< >>");
  const output = writer.build(catalog, info, Buffer.alloc(16, 4));
  const marker = Buffer.from(streamObject + " 0 obj\n", "latin1");
  const start = output.indexOf(marker);
  const streamStart = output.indexOf(Buffer.from("stream\n", "latin1"), start) + 7;
  const streamEnd = output.indexOf(Buffer.from("\nendstream", "latin1"), streamStart);
  const dictionary = output.subarray(start, streamStart).toString("latin1");
  assert.match(dictionary, /\/Length 5\b/);
  assert.doesNotMatch(dictionary, /\/Filter\b/);
  assert.deepEqual(output.subarray(streamStart, streamEnd), payload);
});


test("writer.addStream rejects dictionary breakout, malformed delimiters and conflicting managed keys", () => {
  const writer = new PdfWriter();
  const payload = Buffer.from("payload");
  for (const entries of [
    ">> /Root 1 0 R",
    "/Params << /Size 7",
    "/Name (unterminated",
    "/Name value)",
    "/Array [1 2",
    "/Name (safe) % comment",
    "/Name (line\nbreak)",
    "/Length 7",
  ]) {
    assert.throws(() => writer.addStream(entries, payload), /diccionario|delimitadores|Array|longitud|saltos|comentarios|cadena literal/i, entries);
  }
  assert.throws(() => writer.addStream("/Filter /DCTDecode", payload, true), new RegExp("otro /Filter"));
  assert.throws(() => writer.addStream("/Length 7", payload, false), /longitud del stream/);
  assert.throws(() => writer.addStream("/#4Cength 7", payload, false), /longitud del stream/);
  assert.throws(() => writer.addStream("/#46ilter /DCTDecode", payload, true), /otro \/Filter/);
  assert.throws(() => writer.addStream("/Bad#escape 1", payload, false), /escape hexadecimal/);
});

test("writer.addStream accepts nested dictionaries, arrays, literal and hexadecimal strings", () => {
  const writer = new PdfWriter();
  const catalog = writer.add("<< /Type /Catalog >>");
  const info = writer.add("<< >>");
  const entries = "/Type /EmbeddedFile /Params << /Size 7 /CheckSum <001122> >> /Names [(a) (b\\\\(c\\\\))] /Description (literal /Length and /Filter)";
  const stream = writer.addStream(entries, Buffer.from("payload"), false);
  const output = writer.build(catalog, info, Buffer.alloc(16));
  const source = output.toString("latin1");
  assert.match(source, new RegExp(stream + " 0 obj"));
  assert.ok(source.includes("/Params << /Size 7 /CheckSum <001122> >>"));
  assert.ok(source.includes("/Names [(a) (b\\\\(c\\\\))]"));
  assert.ok(source.includes("/Description (literal /Length and /Filter)"));
});


test("writer.addStream rejects crossed nested delimiters and non-boolean compression flags", () => {
  const writer = new PdfWriter();
  const payload = Buffer.from("x");
  for (const entries of ["[/A << /B 1] >>", "<< /A [1 >> ]", "[<< /A 1] >>", "/CheckSum <GG>"]) {
    assert.throws(() => writer.addStream(entries, payload), /delimitadores|Array|Diccionario|hexadecimal/i, entries);
  }
  assert.throws(() => writer.addStream(">>", payload, "yes"), /booleana/);
  assert.throws(() => writer.addStream(">>", "not a buffer"), /Buffer/);
});
