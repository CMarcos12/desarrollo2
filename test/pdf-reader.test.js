import test from "node:test";
import assert from "node:assert/strict";
import { PdfValueParser, parsePdfIndirectObject, parsePdfValue } from "../dist/pdf-reader.js";

test("PDF parser reads primitive values, names and escaped name bytes", () => {
  assert.equal(parsePdfValue("null"), null);
  assert.equal(parsePdfValue("true"), true);
  assert.equal(parsePdfValue("-12.75"), -12.75);
  assert.deepEqual(parsePdfValue("/A#20B"), { type: "name", value: "A B" });
  assert.deepEqual(parsePdfValue("/Name#23Part"), { type: "name", value: "Name#Part" });
});

test("PDF parser reads literal and hexadecimal strings as exact bytes", () => {
  const literal = parsePdfValue("(a\\n(b)\\050c\\051\\\\)");
  assert.equal(literal.type, "string");
  assert.equal(literal.bytes.toString("latin1"), "a\n(b)(c)\\");
  const hex = parsePdfValue("<41 4f f>");
  assert.equal(hex.type, "string");
  assert.deepEqual(hex.bytes, Buffer.from([0x41, 0x4f, 0xf0]));
});

test("PDF parser accepts only PDF whitespace inside hexadecimal strings", () => {
  for (const whitespace of ["\0", "\t", "\n", "\f", "\r", " "]) {
    assert.deepEqual(parsePdfValue("<4" + whitespace + "1>").bytes, Buffer.from([0x41]));
  }
  for (const invalidWhitespace of ["\v", "\u00a0", "\u2003"]) {
    assert.throws(() => parsePdfValue("<4" + invalidWhitespace + "1>"), /carácter no hexadecimal|Latin-1/);
  }
});

test("PDF parser normalizes unescaped CR and CRLF in literal strings", () => {
  const cr = parsePdfValue("(a\rb)");
  const crlf = parsePdfValue("(a\r\nb)");
  const lf = parsePdfValue("(a\nb)");
  assert.equal(cr.bytes.toString("latin1"), "a\nb");
  assert.equal(crlf.bytes.toString("latin1"), "a\nb");
  assert.equal(lf.bytes.toString("latin1"), "a\nb");
});

test("PDF parser reads arrays, nested dictionaries and indirect references", () => {
  const value = parsePdfValue("[1 2.5 7 0 R /Type << /Count 3 /Kids [] >> false]");
  assert.ok(Array.isArray(value));
  assert.deepEqual(value[2], { type: "reference", object: 7, generation: 0 });
  assert.equal(value[3].value, "Type");
  assert.equal(value[4].type, "dictionary");
  assert.equal(value[5], false);
});

test("PDF parser reads indirect object headers and leaves following bytes untouched", () => {
  const source = "  12 3 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\nNEXT";
  const parsed = parsePdfIndirectObject(source);
  assert.equal(parsed.object, 12);
  assert.equal(parsed.generation, 3);
  assert.equal(parsed.value.type, "dictionary");
  assert.equal(source.slice(parsed.endOffset), "\nNEXT");
});

test("PDF parser rejects malformed tokens, delimiters, duplicate keys and bad references", () => {
  for (const input of ["/Bad#x", "(unclosed", "<0G>", "[1 2", "<< /A 1", "<< /A 1 /A 2 >>", ")", "1 0 Rubbish", "999999999999999999999 0 R"]) {
    assert.throws(() => parsePdfValue(input), /PDF inválido|escape|cadena|diccionario|duplicada|referencia|delimitador|token/i, input);
  }
  assert.throws(() => parsePdfIndirectObject("0 0 obj null endobj"), /identificador/);
  assert.throws(() => parsePdfIndirectObject("1 0 obj null"), /endobj/);
});

test("PDF parser enforces a configurable nesting limit", () => {
  assert.throws(() => parsePdfValue("[[[0]]]", 2), /profundidad máxima/);
});

test("PDF parser skips comments and PDF whitespace between values", () => {
  const parser = new PdfValueParser("% comment\r\n[1\t2\f3]");
  assert.deepEqual(parser.parseValue(), [1, 2, 3]);
});

test("PDF indirect-object keywords require exact token boundaries", () => {
  assert.throws(() => parsePdfIndirectObject("1 0 objx null endobj"), /cabecera/);
  assert.throws(() => parsePdfIndirectObject("1 0 obj null endobjx"), /falta endobj/);
});

test("PDF indirect-object headers reject non-PDF whitespace", () => {
  for (const whitespace of ["\\v", "\\u00a0", "\\u2003"]) {
    assert.throws(
      () => parsePdfIndirectObject("1" + whitespace + "0 obj null endobj"),
      /cabecera|Latin-1/
    );
  }
});

test("PDF stream terminator requires an exact token boundary", () => {
  const malformed = "1 0 obj\\n<< /Length 3 >>\\nstream\\nabc\\nendstreamx\\nendobj";
  assert.throws(() => parsePdfIndirectObject(malformed), /falta endstream/);
  const valid = "1 0 obj\\n<< /Length 3 >>\\nstream\\nabc\\nendstream\\nendobj";
  const parsed = parsePdfIndirectObject(valid);
  assert.equal(parsed.value.type, "stream");
  assert.equal(parsed.value.data.toString("latin1"), "abc");
});
