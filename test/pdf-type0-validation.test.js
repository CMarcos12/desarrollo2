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

function writeSfntTableChecksums(data) {
  const count = data.readUInt16BE(4);
  for (let index = 0; index < count; index++) {
    const entry = 12 + index * 16;
    const tag = data.toString("ascii", entry, entry + 4);
    const offset = data.readUInt32BE(entry + 8);
    const length = data.readUInt32BE(entry + 12);
    let checksum = 0;
    for (let position = 0; position < Math.ceil(length / 4) * 4; position += 4) {
      let word = 0;
      for (let byte = 0; byte < 4; byte++) {
        const relative = position + byte;
        const value = relative < length && !(tag === "head" && relative >= 8 && relative < 12)
          ? data[offset + relative] : 0;
        word = (word * 256 + value) >>> 0;
      }
      checksum = (checksum + word) >>> 0;
    }
    data.writeUInt32BE(checksum >>> 0, entry + 4);
  }
  return data;
}

function makeSfntWithAdditionalTables(base, additions) {
  const tableCount = base.readUInt16BE(4);
  const tables = [];
  for (let index = 0; index < tableCount; index++) {
    const entry = 12 + index * 16;
    const tag = base.toString("ascii", entry, entry + 4);
    const offset = base.readUInt32BE(entry + 8);
    const length = base.readUInt32BE(entry + 12);
    tables.push([tag, Buffer.from(base.subarray(offset, offset + length))]);
  }
  tables.push(...additions.map(([tag, bytes]) => [tag, Buffer.from(bytes)]));
  tables.sort((left, right) => left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0);
  const count = tables.length;
  const power = 2 ** Math.floor(Math.log2(count));
  let offset = 12 + count * 16;
  const entries = tables.map(([tag, bytes]) => {
    offset = Math.ceil(offset / 4) * 4;
    const entry = { tag, bytes, offset };
    offset += bytes.length;
    return entry;
  });
  const data = Buffer.alloc(offset);
  data.writeUInt32BE(base.readUInt32BE(0), 0);
  data.writeUInt16BE(count, 4);
  data.writeUInt16BE(power * 16, 6);
  data.writeUInt16BE(Math.log2(power), 8);
  data.writeUInt16BE(count * 16 - power * 16, 10);
  for (let index = 0; index < entries.length; index++) {
    const item = entries[index];
    const at = 12 + index * 16;
    data.write(item.tag, at, "ascii");
    data.writeUInt32BE(item.offset, at + 8);
    data.writeUInt32BE(item.bytes.length, at + 12);
    item.bytes.copy(data, item.offset);
  }
  return writeSfntTableChecksums(data);
}

function makeSfntProgram(signature = Buffer.from([0, 1, 0, 0])) {
  const data = Buffer.alloc(106);
  signature.copy(data, 0);
  data.writeUInt16BE(2, 4);
  data.writeUInt16BE(32, 6);
  data.writeUInt16BE(1, 8);
  data.writeUInt16BE(0, 10);
  data.write("head", 12, "ascii");
  data.writeUInt32BE(44, 20);
  data.writeUInt32BE(54, 24);
  data.write("maxp", 28, "ascii");
  data.writeUInt32BE(100, 36);
  data.writeUInt32BE(6, 40);
  data.writeUInt32BE(0x00010000, 44);
  data.writeUInt32BE(0x5f0f3cf5, 56);
  data.writeUInt16BE(1000, 62);
  data.writeInt16BE(0, 94);
  data.writeUInt32BE(0x00005000, 100);
  data.writeUInt16BE(1, 104);
  return writeSfntTableChecksums(data);
}

function makeMinimalCmapFormat4() {
  const cmap = Buffer.alloc(36);
  cmap.writeUInt16BE(0, 0);
  cmap.writeUInt16BE(1, 2);
  cmap.writeUInt16BE(3, 4);
  cmap.writeUInt16BE(1, 6);
  cmap.writeUInt32BE(12, 8);
  cmap.writeUInt16BE(4, 12);
  cmap.writeUInt16BE(24, 14);
  cmap.writeUInt16BE(2, 18);
  cmap.writeUInt16BE(2, 20);
  cmap.writeUInt16BE(0, 22);
  cmap.writeUInt16BE(0, 24);
  cmap.writeUInt16BE(0xffff, 26);
  cmap.writeUInt16BE(0, 28);
  cmap.writeUInt16BE(0xffff, 30);
  cmap.writeInt16BE(1, 32);
  cmap.writeUInt16BE(0, 34);
  return cmap;
}

function makeSfntProgramWithCmap(cmap, numGlyphs = 2) {
  const head = Buffer.alloc(54);
  head.writeUInt32BE(0x00010000, 0);
  head.writeUInt32BE(0x5f0f3cf5, 12);
  head.writeUInt16BE(1000, 18);
  head.writeInt16BE(0, 50);
  const maxp = Buffer.alloc(6);
  maxp.writeUInt32BE(0x00005000, 0);
  maxp.writeUInt16BE(numGlyphs, 4);
  const directoryEnd = 60;
  const cmapOffset = directoryEnd;
  const headOffset = Math.ceil((cmapOffset + cmap.length) / 4) * 4;
  const maxpOffset = Math.ceil((headOffset + head.length) / 4) * 4;
  const data = Buffer.alloc(maxpOffset + maxp.length);
  data.writeUInt32BE(0x00010000, 0);
  data.writeUInt16BE(3, 4);
  data.writeUInt16BE(32, 6);
  data.writeUInt16BE(1, 8);
  data.writeUInt16BE(16, 10);
  data.write("cmap", 12, "ascii");
  data.writeUInt32BE(cmapOffset, 20);
  data.writeUInt32BE(cmap.length, 24);
  data.write("head", 28, "ascii");
  data.writeUInt32BE(headOffset, 36);
  data.writeUInt32BE(head.length, 40);
  data.write("maxp", 44, "ascii");
  data.writeUInt32BE(maxpOffset, 52);
  data.writeUInt32BE(maxp.length, 56);
  cmap.copy(data, cmapOffset);
  head.copy(data, headOffset);
  maxp.copy(data, maxpOffset);
  return writeSfntTableChecksums(data);
  return data;
}

function makeCmapFormat4Segments(segments) {
  const subLength = 16 + segments.length * 8;
  const cmap = Buffer.alloc(12 + subLength);
  cmap.writeUInt16BE(0, 0);
  cmap.writeUInt16BE(1, 2);
  cmap.writeUInt16BE(3, 4);
  cmap.writeUInt16BE(1, 6);
  cmap.writeUInt32BE(12, 8);
  cmap.writeUInt16BE(4, 12);
  cmap.writeUInt16BE(subLength, 14);
  cmap.writeUInt16BE(segments.length * 2, 18);
  const endCodes = 26;
  const startCodes = 28 + segments.length * 2;
  const deltas = 28 + segments.length * 4;
  const rangeOffsets = 28 + segments.length * 6;
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    cmap.writeUInt16BE(segment.end, endCodes + index * 2);
    cmap.writeUInt16BE(segment.start, startCodes + index * 2);
    cmap.writeUInt16BE((segment.delta ?? 1) & 0xffff, deltas + index * 2);
    cmap.writeUInt16BE(segment.rangeOffset ?? 0, rangeOffsets + index * 2);
  }
  return cmap;
}

function makeSingleRecordCmap(subtable, format, platform = 3, encoding = 1) {
  const cmap = Buffer.alloc(12 + subtable.length);
  cmap.writeUInt16BE(0, 0);
  cmap.writeUInt16BE(1, 2);
  cmap.writeUInt16BE(platform, 4);
  cmap.writeUInt16BE(encoding, 6);
  cmap.writeUInt32BE(12, 8);
  subtable.copy(cmap, 12);
  return cmap;
}

function makeCmapFormat0(glyph = 1) {
  const sub = Buffer.alloc(262);
  sub.writeUInt16BE(0, 0);
  sub.writeUInt16BE(262, 2);
  sub[6 + 0x41] = glyph;
  return makeSingleRecordCmap(sub, 0);
}

function makeCmapFormat6(glyph = 1) {
  const sub = Buffer.alloc(12);
  sub.writeUInt16BE(6, 0);
  sub.writeUInt16BE(12, 2);
  sub.writeUInt16BE(0x41, 6);
  sub.writeUInt16BE(1, 8);
  sub.writeUInt16BE(glyph, 10);
  return makeSingleRecordCmap(sub, 6);
}

function makeCmapFormat10(glyph = 1, firstCode = 0x41) {
  const sub = Buffer.alloc(22);
  sub.writeUInt16BE(10, 0);
  sub.writeUInt32BE(22, 4);
  sub.writeUInt32BE(firstCode, 12);
  sub.writeUInt32BE(1, 16);
  sub.writeUInt16BE(glyph, 20);
  return makeSingleRecordCmap(sub, 10, 3, 10);
}

function makeMinimalCmapFormat12() {
  const cmap = Buffer.alloc(40);
  cmap.writeUInt16BE(0, 0);
  cmap.writeUInt16BE(1, 2);
  cmap.writeUInt16BE(3, 4);
  cmap.writeUInt16BE(10, 6);
  cmap.writeUInt32BE(12, 8);
  cmap.writeUInt16BE(12, 12);
  cmap.writeUInt32BE(28, 16);
  cmap.writeUInt32BE(1, 24);
  cmap.writeUInt32BE(0x20, 28);
  cmap.writeUInt32BE(0x7e, 32);
  cmap.writeUInt32BE(1, 36);
  return cmap;
}

function makeMinimalCmapFormat14() {
  const cmap = Buffer.alloc(50);
  cmap.writeUInt16BE(0, 0);
  cmap.writeUInt16BE(1, 2);
  cmap.writeUInt16BE(0, 4);
  cmap.writeUInt16BE(5, 6);
  cmap.writeUInt32BE(12, 8);
  cmap.writeUInt16BE(14, 12);
  cmap.writeUInt32BE(38, 14);
  cmap.writeUInt32BE(1, 18);
  cmap.writeUIntBE(0xfe0f, 22, 3);
  cmap.writeUInt32BE(21, 25);
  cmap.writeUInt32BE(29, 29);
  cmap.writeUInt32BE(1, 33);
  cmap.writeUIntBE(0x41, 37, 3);
  cmap[40] = 0;
  cmap.writeUInt32BE(1, 41);
  cmap.writeUIntBE(0x42, 45, 3);
  cmap.writeUInt16BE(1, 48);
  return cmap;
}

function makeSfntProgramWithGlyphTables(loca, glyf, numGlyphs = 1) {
  const head = Buffer.alloc(54);
  head.writeUInt32BE(0x00010000, 0);
  head.writeUInt32BE(0x5f0f3cf5, 12);
  head.writeUInt16BE(1000, 18);
  head.writeInt16BE(0, 50);
  const maxp = Buffer.alloc(32);
  maxp.writeUInt32BE(0x00010000, 0);
  maxp.writeUInt16BE(numGlyphs, 4);
  maxp.writeUInt16BE(0xffff, 6);
  maxp.writeUInt16BE(0x7fff, 8);
  maxp.writeUInt16BE(0xffff, 10);
  maxp.writeUInt16BE(0x7fff, 12);
  maxp.writeUInt16BE(2, 14);
  // Keep unrelated glyph-record fixtures permissive; dedicated tests lower this field.
  maxp.writeUInt16BE(0xffff, 26);
  maxp.writeUInt16BE(0xffff, 28);
  maxp.writeUInt16BE(0xffff, 30);
  const tables = [
    ["cmap", makeMinimalCmapFormat4()],
    ["glyf", glyf],
    ["head", head],
    ["loca", loca],
    ["maxp", maxp]
  ];
  const directoryEnd = 12 + tables.length * 16;
  let offset = directoryEnd;
  const entries = tables.map(([tag, bytes]) => {
    offset = Math.ceil(offset / 4) * 4;
    const entry = { tag, bytes, offset };
    offset += bytes.length;
    return entry;
  });
  const data = Buffer.alloc(offset);
  data.writeUInt32BE(0x00010000, 0);
  data.writeUInt16BE(tables.length, 4);
  data.writeUInt16BE(64, 6);
  data.writeUInt16BE(2, 8);
  data.writeUInt16BE(tables.length * 16 - 64, 10);
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const at = 12 + index * 16;
    data.write(entry.tag, at, "ascii");
    data.writeUInt32BE(entry.offset, at + 8);
    data.writeUInt32BE(entry.bytes.length, at + 12);
    entry.bytes.copy(data, entry.offset);
  }
  return writeSfntTableChecksums(data);
}

function makeMinimalCff() {
  return Buffer.from([
    1, 0, 4, 4,
    0, 1, 1, 1, 2, 65,
    0, 1, 1, 1, 2, 0,
    0, 0,
    0, 0
  ]);
}

function makeMinimalCff2() {
  return Buffer.from([2, 0, 5, 0, 1, 0, 0, 0, 0, 0]);
}

function makeFontStream(bytes, subtype) {
  const subtypeEntry = subtype ? " /Subtype /" + subtype : "";
  return "<< /Length " + bytes.length + subtypeEntry + " >>\nstream\n" +
    bytes.toString("latin1") + "\nendstream";
}

function makeType0Reader(fontDictionary, extraObjects = {}, content = "BT /F1 10 Tf <0041> Tj ET") {
  const objects = { ...extraObjects };
  for (const [id, body] of Object.entries(objects)) {
    if (typeof body === "string" && /\/Subtype\s+\/CIDFontType(?:0|2)\b/.test(body) &&
      !/\/FontDescriptor\b/.test(body)) {
      objects[id] = body.replace(/>>\s*$/, "/FontDescriptor 11 0 R >>");
    }
  }
  if (objects[11] === undefined) {
    objects[11] = "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 >>";
  }
  return new PdfClassicReader(makePdfWithObjects({
    1: "<< /Type /Catalog /Pages 2 0 R >>",
    2: "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 100 100] >>",
    3: "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    4: "<< /Length " + Buffer.byteLength(content, "latin1") + " >>\nstream\n" + content + "\nendstream",
    5: fontDictionary,
    ...objects
  }), { validateFontStructures: true });
}



test("CIDFontType2 validates embedded TrueType FontFile2 SFNT directories", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const valid = makeSfntProgram();
  const reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(valid)
  });
  assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
});

test("CID font rejects truncated and malformed embedded SFNT programs", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    { bytes: Buffer.from("not-a-font"), expected: /cabecera SFNT/ },
    { bytes: makeSfntProgram(Buffer.from("BAD!")), expected: /firma SFNT no válida/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt32BE(0xfffffff0, 20); return b; })(), expected: /fuera de los límites/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt16BE(16, 6); return b; })(), expected: /searchRange\/entrySelector\/rangeShift incoherentes/ }
  ];
  const adjustmentOnly = makeSfntProgram();
  adjustmentOnly.writeUInt32BE(0x12345678, 52);
  const adjustmentReader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(adjustmentOnly)
  });
  assert.equal(adjustmentReader.getPageTextRuns(adjustmentReader.getPages()[0]).length, 1);
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(item.bytes)
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("CIDFontType0 validates embedded CFF FontFile3 headers", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType0 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
    12: makeFontStream(makeMinimalCff(), "CIDFontType0C")
  });
  assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
});

test("CID font rejects incompatible embedded font stream keys and subtypes", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid0 = "/Type /Font /Subtype /CIDFontType0 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const reader = makeType0Reader(type0, {
    6: "<< " + cid0 + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(makeSfntProgram())
  });
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /FontFile2 solo es válido para \/CIDFontType2/);
});


test("CIDFontType2 validates OpenType FontFile3 SFNT tables", () => {
  const cff = makeMinimalCff();
  const data = Buffer.alloc(28 + cff.length);
  data.write("OTTO", 0, "ascii");
  data.writeUInt16BE(1, 4);
  data.writeUInt16BE(16, 6);
  data.writeUInt16BE(0, 8);
  data.writeUInt16BE(0, 10);
  data.write("CFF ", 12, "ascii");
  data.writeUInt32BE(28, 20);
  data.writeUInt32BE(cff.length, 24);
  cff.copy(data, 28);
  writeSfntTableChecksums(data);
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
      12: makeFontStream(data, "OpenType")
    }
  );
  assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
});

test("CID font rejects unaligned and overlapping SFNT table data", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    {
      bytes: (() => { const data = makeSfntProgram(); data.writeUInt32BE(45, 20); return data; })(),
      expected: /sin alineación de 4 bytes/
    },
    {
      bytes: (() => { const data = makeSfntProgram(); data.writeUInt32BE(44, 36); return data; })(),
      expected: /tablas SFNT solapadas/
    },
    {
      bytes: (() => {
        const data = Buffer.alloc(124);
        data.writeUInt32BE(0x00010000, 0);
        data.writeUInt16BE(3, 4);
        data.writeUInt16BE(32, 6);
        data.writeUInt16BE(1, 8);
        data.writeUInt16BE(16, 10);
        data.write("cmap", 12, "ascii");
        data.writeUInt32BE(72, 20);
        data.writeUInt32BE(4, 24);
        data.write("head", 28, "ascii");
        data.writeUInt32BE(60, 36);
        data.writeUInt32BE(64, 40);
        data.write("maxp", 44, "ascii");
        data.writeUInt32BE(64, 52);
        data.writeUInt32BE(6, 56);
        data.writeUInt16BE(1, 122);
        return data;
      })(),
      expected: /tablas SFNT solapadas/
    }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(item.bytes)
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("TrueType cmap formats 0, 4, 6 and 10 reject nonexistent glyphs", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    { cmap: makeCmapFormat0(1), expected: null },
    { cmap: makeCmapFormat0(2), expected: /GID \/cmap formato 0 inexistente/ },
    { cmap: makeCmapFormat6(1), expected: null },
    { cmap: makeCmapFormat6(2), expected: /GID \/cmap formato 6 inexistente/ },
    { cmap: (() => { const b = makeCmapFormat6(1); b.writeUInt16BE(0xd800, 18); return b; })(), expected: /array \/cmap formato 6 fuera de los límites Unicode/ },
    { cmap: (() => { const b = makeCmapFormat6(1); b.writeUInt16BE(0xffff, 18); b.writeUInt16BE(2, 20); return b; })(), expected: /array \/cmap formato 6 fuera de los límites Unicode/ },
    { cmap: makeCmapFormat10(1), expected: null },
    { cmap: makeCmapFormat10(2), expected: /GID \/cmap formato 10 inválido/ },
    { cmap: makeCmapFormat10(1, 0xd800), expected: /GID \/cmap formato 10 inválido/ },
    { cmap: (() => { const b = makeCmapFormat10(1, 0x10ffff); b.writeUInt32BE(2, 28); return b; })(), expected: /array \/cmap formato 10 fuera de los límites Unicode/ },
    { cmap: makeCmapFormat4Segments([{ start: 0x41, end: 0x41, delta: 0xffc0 }, { start: 0xffff, end: 0xffff, delta: 1 }]), expected: null },
    { cmap: makeCmapFormat4Segments([{ start: 0x41, end: 0x41, delta: 0xffc1 }, { start: 0xffff, end: 0xffff, delta: 1 }]), expected: /GID \/cmap formato 4 inexistente/ },
    { cmap: makeCmapFormat4Segments([{ start: 0x41, end: 0x41, delta: 0, rangeOffset: 2 }, { start: 0xffff, end: 0xffff, delta: 1 }]), expected: /idRangeOffset \/cmap fuera de los límites o solapa sus arrays/ }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithCmap(item.cmap))
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});

test("TrueType cmap format 12 validates Unicode groups", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    { cmap: makeMinimalCmapFormat12(), expected: null },
    { cmap: (() => { const b = makeMinimalCmapFormat12(); b.writeUInt32BE(2, 24); return b; })(), expected: /grupos \/cmap fuera de los límites/ },
    { cmap: (() => { const b = makeMinimalCmapFormat12(); b.writeUInt32BE(0x110000, 32); return b; })(), expected: /grupos \/cmap formato 12 inválidos/ },
    { cmap: (() => { const b = makeMinimalCmapFormat12(); b.writeUInt32BE(0x10fffe, 28); b.writeUInt32BE(0x10ffff, 32); b.writeUInt32BE(0xffffffff, 36); return b; })(), expected: /grupos \/cmap formato 12 inválidos/ },
    { cmap: (() => { const b = makeMinimalCmapFormat12(); b.writeUInt32BE(0xd7ff, 28); b.writeUInt32BE(0xe000, 32); return b; })(), expected: /grupos \/cmap formato 12 inválidos/ },
    { cmap: (() => { const b = makeMinimalCmapFormat12(); b.writeUInt32BE(128, 36); return b; })(), expected: /referencias a glifos inexistentes/ },
    { cmap: (() => { const b = makeMinimalCmapFormat12(); b.writeUInt16BE(13, 12); return b; })(), expected: null },
    { cmap: (() => { const b = makeMinimalCmapFormat12(); b.writeUInt16BE(13, 12); b.writeUInt32BE(128, 36); return b; })(), expected: /referencias a glifos inexistentes/ }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithCmap(item.cmap, 128))
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});

test("TrueType simple glyphs reject reserved point flags and invalid bounding boxes", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makeGlyph = (flag, xMin = 0, xMax = 0) => {
    const glyph = Buffer.alloc(16);
    glyph.writeInt16BE(1, 0);
    glyph.writeInt16BE(xMin, 2);
    glyph.writeInt16BE(0, 4);
    glyph.writeInt16BE(xMax, 6);
    glyph.writeInt16BE(0, 8);
    glyph.writeUInt16BE(0, 10);
    glyph.writeUInt16BE(0, 12);
    glyph[14] = flag;
    glyph[15] = 0;
    return glyph;
  };
  const cases = [
    { glyph: makeGlyph(0x40), expected: /bits reservados en flags de puntos \/glyf/ },
    { glyph: makeGlyph(0x80), expected: /bits reservados en flags de puntos \/glyf/ },
    { glyph: makeGlyph(0x06, 5, -5), expected: /caja delimitadora \/glyf invertida/ }
  ];
  for (const item of cases) {
    const loca = Buffer.from([0, 0, 0, 8]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithGlyphTables(loca, item.glyph))
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("TrueType maxp limits constrain simple and composite glyph data", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const glyph = Buffer.alloc(16);
  glyph.writeInt16BE(1, 0);
  glyph.writeUInt16BE(0, 10);
  glyph.writeUInt16BE(0, 12);
  glyph[14] = 0x30;
  const font = makeSfntProgramWithGlyphTables(Buffer.from([0, 0, 0, 8]), glyph);
  const maxpOffset = font.readUInt32BE(12 + 4 * 16 + 8);
  font.writeUInt16BE(0, maxpOffset + 6);
  const reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(font)
  });
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /excede maxPoints declarado en \/maxp/);
});

test("TrueType simple glyph point flags and coordinates stay inside glyph records", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makeGlyph = (bytes) => {
    const glyph = Buffer.alloc(Math.ceil((bytes.length + 14) / 2) * 2);
    glyph.writeInt16BE(1, 0);
    glyph.writeUInt16BE(0, 10);
    glyph.writeUInt16BE(0, 12);
    Buffer.from(bytes).copy(glyph, 14);
    return glyph;
  };
  const cases = [
    { glyph: makeGlyph([0x06, 0x10, 0x20]), expected: null },
    { glyph: makeGlyph([0x0e, 0x02, 0x20]), expected: /repetición de flags \/glyf excesiva/ },
    { glyph: makeGlyph([0x06, 0x10]), expected: /coordenadas Y \/glyf truncadas/ }
  ];
  for (const item of cases) {
    const glyph = item.glyph;
    const end = glyph.length;
    const loca = Buffer.from([0, 0, (end / 2) >> 8, (end / 2) & 0xff]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithGlyphTables(loca, glyph))
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});

test("TrueType maxp constrains aggregate points and contours in composites", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const simple = Buffer.alloc(16);
  simple.writeInt16BE(1, 0);
  simple.writeUInt16BE(0, 10);
  simple.writeUInt16BE(0, 12);
  simple[14] = 0x30;
  const composite = Buffer.alloc(16);
  composite.writeInt16BE(-1, 0);
  composite.writeUInt16BE(0, 10);
  composite.writeUInt16BE(0, 12);
  const cases = [
    { field: 10, expected: /excede maxCompositePoints declarado en \/maxp/ },
    { field: 12, expected: /excede maxCompositeContours declarado en \/maxp/ }
  ];
  for (const item of cases) {
    const font = makeSfntProgramWithGlyphTables(
      Buffer.from([0, 0, 0, 8, 0, 16]),
      Buffer.concat([simple, composite]),
      2
    );
    const maxpOffset = font.readUInt32BE(12 + 4 * 16 + 8);
    font.writeUInt16BE(0, maxpOffset + item.field);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("TrueType maxp enforces composite nesting depth", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const base = Buffer.alloc(12);
  const firstComposite = Buffer.alloc(16);
  firstComposite.writeInt16BE(-1, 0);
  firstComposite.writeUInt16BE(0, 10);
  firstComposite.writeUInt16BE(0, 12);
  const secondComposite = Buffer.from(firstComposite);
  secondComposite.writeUInt16BE(1, 12);
  const glyf = Buffer.concat([base, firstComposite, secondComposite]);
  const loca = Buffer.from([0, 0, 0, 6, 0, 14, 0, 22]);
  const font = makeSfntProgramWithGlyphTables(loca, glyf, 3);
  const maxpOffset = font.readUInt32BE(12 + 4 * 16 + 8);
  font.writeUInt16BE(1, maxpOffset + 30);
  const reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(font)
  });
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /excede maxComponentDepth declarado en \/maxp/);
});

test("TrueType maxp rejects invalid zone and composite component limits", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    {
      glyph: Buffer.alloc(12),
      loca: Buffer.from([0, 0, 0, 6]),
      mutate: (font, maxpOffset) => font.writeUInt16BE(0, maxpOffset + 14),
      expected: /maxZones inválido en \/maxp/
    },
    {
      glyph: (() => { const b = Buffer.alloc(16); b.writeInt16BE(-1, 0); b.writeUInt16BE(0, 10); b.writeUInt16BE(0, 12); return b; })(),
      loca: Buffer.from([0, 0, 0, 8]),
      mutate: (font, maxpOffset) => font.writeUInt16BE(0, maxpOffset + 28),
      expected: /excede maxComponentElements declarado en \/maxp/
    }
  ];
  for (const item of cases) {
    const font = makeSfntProgramWithGlyphTables(item.loca, item.glyph);
    const maxpOffset = font.readUInt32BE(12 + 4 * 16 + 8);
    item.mutate(font, maxpOffset);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("TrueType composite glyph flags reject reserved and conflicting transforms", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const invalidFlags = [0x2000, 0x0048, 0x1820];
  for (const flags of invalidFlags) {
    const composite = Buffer.alloc(16);
    composite.writeInt16BE(-1, 0);
    composite.writeUInt16BE(flags, 10);
    composite.writeUInt16BE(0, 12);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithGlyphTables(Buffer.from([0, 0, 0, 8]), composite))
    });
    assert.throws(
      () => reader.getPageTextRuns(reader.getPages()[0]),
      /flags de transformación compuesta \/glyf incompatibles/
    );
  }
});

test("TrueType composite glyph references reject cycles", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const composite = Buffer.alloc(16);
  composite.writeInt16BE(-1, 0);
  composite.writeUInt16BE(0, 10);
  composite.writeUInt16BE(0, 12);
  const loca = Buffer.from([0, 0, 0, 8]);
  const reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(makeSfntProgramWithGlyphTables(loca, composite))
  });
  assert.throws(
    () => reader.getPageTextRuns(reader.getPages()[0]),
    /referencias cíclicas entre glifos compuestos \/glyf/
  );
});

test("OpenType OS/2 table validates versions and typographic metrics", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makeOs2 = (version = 0) => {
    const length = version === 0 ? 78 : version === 1 ? 86 : version <= 4 ? 96 : 100;
    const table = Buffer.alloc(length);
    table.writeUInt16BE(version, 0);
    table.writeUInt16BE(400, 4);
    table.writeUInt16BE(5, 6);
    table.writeUInt16BE(0, 64);
    table.writeUInt16BE(0xffff, 66);
    if (version >= 2) {
      table.writeInt16BE(500, 86);
      table.writeInt16BE(700, 88);
    }
    if (version === 5) {
      table.writeUInt16BE(80, 96);
      table.writeUInt16BE(120, 98);
    }
    return table;
  };
  const cases = [
    { table: makeOs2(0), expected: null },
    { table: makeOs2(1), expected: null },
    { table: makeOs2(2), expected: null },
    { table: makeOs2(5), expected: null },
    { table: (() => { const b = makeOs2(); b.writeUInt16BE(0, 4); return b; })(), expected: /campos \/OS\/2 fuera de rango/ },
    { table: (() => { const b = makeOs2(); b.writeUInt16BE(10, 6); return b; })(), expected: /campos \/OS\/2 fuera de rango/ },
    { table: (() => { const b = makeOs2(); b.writeUInt16BE(0xffff, 64); b.writeUInt16BE(0, 66); return b; })(), expected: /campos \/OS\/2 fuera de rango/ },
    { table: (() => { const b = makeOs2(); b.writeUInt16BE(6, 0); return b; })(), expected: /versión \/OS\/2 no admitida/ },
    { table: makeOs2(5).subarray(0, 96), expected: /tabla \/OS\/2 truncada para su versión/ },
    { table: (() => { const b = makeOs2(2); b.writeInt16BE(-1, 86); return b; })(), expected: /xHeight\/capHeight \/OS\/2 negativas/ },
    { table: (() => { const b = makeOs2(5); b.writeUInt16BE(121, 96); return b; })(), expected: /límites ópticos \/OS\/2 invertidos/ }
  ];
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 2);
  for (const item of cases) {
    const font = makeSfntWithAdditionalTables(base, [["OS/2", item.table]]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});

test("OpenType name table validates directory records and string storage", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makeName = (format = 0) => {
    const table = Buffer.alloc(format === 0 ? 20 : 28);
    table.writeUInt16BE(format, 0);
    table.writeUInt16BE(1, 2);
    table.writeUInt16BE(format === 0 ? 18 : 24, 4);
    table.writeUInt16BE(3, 6);
    table.writeUInt16BE(1, 8);
    table.writeUInt16BE(0x0409, 10);
    table.writeUInt16BE(1, 12);
    table.writeUInt16BE(2, 14);
    table.writeUInt16BE(0, 16);
    if (format === 1) {
      table.writeUInt16BE(1, 18);
      table.writeUInt16BE(4, 20);
      table.writeUInt16BE(0, 22);
    }
    table[format === 0 ? 18 : 24] = 0;
    table[format === 0 ? 19 : 25] = 65;
    if (format === 1) {
      table[26] = 0;
      table[27] = 101;
    }
    return table;
  };
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 2);
  const cases = [
    { name: makeName(), expected: null },
    { name: makeName(1), expected: null },
    { name: (() => { const b = makeName(); b.writeUInt16BE(2, 0); return b; })(), expected: /formato \/name no admitido/ },
    { name: (() => { const b = makeName(); b.writeUInt16BE(0xffff, 2); return b; })(), expected: /directorio \/name o stringOffset fuera de los límites/ },
    { name: (() => { const b = makeName(); b.writeUInt16BE(17, 4); return b; })(), expected: /directorio \/name o stringOffset fuera de los límites/ },
    { name: (() => { const b = makeName(); b.writeUInt16BE(1, 14); return b; })(), expected: /cadena UTF-16BE \/name de longitud impar/ },
    { name: (() => { const b = makeName(1); b.writeUInt16BE(3, 18); return b; })(), expected: /registros de idioma \/name fuera de los límites/ },
    { name: (() => { const b = makeName(1); b.writeUInt16BE(3, 20); return b; })(), expected: /etiqueta de idioma \/name inválida/ },
    { name: (() => { const b = makeName(1); b.writeUInt16BE(0x8001, 10); return b; })(), expected: /referencia a idioma \/name inexistente/ }
  ];
  for (const item of cases) {
    const font = makeSfntWithAdditionalTables(base, [["name", item.name]]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});

test("TrueType horizontal and vertical metric tables are internally consistent", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makeMetrics = (headerTag, metricsTag, headerChanges = () => {}, metrics = Buffer.from([1, 244, 0, 0, 0, 0])) => {
    const header = Buffer.alloc(36);
    header.writeUInt32BE(0x00010000, 0);
    header.writeUInt16BE(500, 10);
    header.writeUInt16BE(1, 34);
    headerChanges(header);
    return [[headerTag, header], [metricsTag, metrics]];
  };
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 2);
  const cases = [
    { additions: makeMetrics("hhea", "hmtx"), expected: null },
    { additions: [["hhea", Buffer.alloc(36)]], expected: /debe contener conjuntamente las tablas \/hhea y \/hmtx/ },
    { additions: makeMetrics("hhea", "hmtx", header => header.writeUInt16BE(3, 34)), expected: /campos \/hhea inválidos/ },
    { additions: makeMetrics("hhea", "hmtx", header => header.writeUInt16BE(2, 34), Buffer.from([1, 244, 0, 0])), expected: /tabla \/hmtx truncada/ },
    { additions: makeMetrics("hhea", "hmtx", header => header.writeUInt16BE(400, 10)), expected: /advanceWidthMax inferior/ },
    { additions: makeMetrics("hhea", "hmtx", header => header.writeInt16BE(1, 24)), expected: /campos reservados \/hhea no nulos/ },
    { additions: makeMetrics("vhea", "vmtx"), expected: null },
    { additions: [["vmtx", Buffer.from([1, 244, 0, 0, 0, 0])]], expected: /debe contener conjuntamente las tablas \/vhea y \/vmtx/ }
  ];
  for (const item of cases) {
    const font = makeSfntWithAdditionalTables(base, item.additions);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
  const cff2Metrics = makeSfntWithAdditionalTables(base, [
    ...makeMetrics("hhea", "hmtx"),
    ["CFF2", makeMinimalCff2()]
  ]);
  cff2Metrics.writeUInt32BE(0x4f54544f, 0);
  const cff2Reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
    12: makeFontStream(cff2Metrics, "OpenType")
  });
  assert.equal(cff2Reader.getPageTextRuns(cff2Reader.getPages()[0]).length, 1);
  const brokenCff2Metrics = makeSfntWithAdditionalTables(base, [
    ...makeMetrics("hhea", "hmtx", header => header.writeUInt16BE(3, 34)),
    ["CFF2", makeMinimalCff2()]
  ]);
  brokenCff2Metrics.writeUInt32BE(0x4f54544f, 0);
  const brokenCff2Reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
    12: makeFontStream(brokenCff2Metrics, "OpenType")
  });
  assert.throws(() => brokenCff2Reader.getPageTextRuns(brokenCff2Reader.getPages()[0]), /campos \/hhea inválidos/);
});

test("TrueType loca and glyf tables validate offsets and glyph records", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const validGlyph = Buffer.alloc(12);
  validGlyph.writeInt16BE(0, 0);
  const cases = [
    { loca: Buffer.from([0, 0, 0, 6]), glyf: validGlyph, expected: null },
    { loca: Buffer.from([0, 0, 0, 10]), glyf: validGlyph, expected: /offsets \/loca desordenados o fuera de \/glyf/ },
    { loca: Buffer.from([0, 0]), glyf: validGlyph, expected: /tabla \/loca truncada/ },
    { loca: Buffer.from([0, 0, 0, 4]), glyf: validGlyph, expected: /registro de glifo \/glyf truncado/ },
    { loca: Buffer.from([0, 0, 0, 8]), glyf: (() => { const b = Buffer.alloc(16); b.writeInt16BE(-1, 0); b.writeUInt16BE(0, 10); b.writeUInt16BE(1, 12); return b; })(), expected: /referencia a glifo compuesto fuera de \/maxp/ },
    { loca: Buffer.from([0, 0, 0, 7]), glyf: (() => { const b = Buffer.alloc(14); b.writeInt16BE(1, 0); b.writeUInt16BE(0, 10); b.writeUInt16BE(1, 12); return b; })(), expected: /instrucciones \/glyf truncadas/ }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithGlyphTables(item.loca, item.glyf))
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});

test("TrueType cmap format 4 validates directory, lengths and segment bounds", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const valid = makeSfntProgramWithCmap(makeMinimalCmapFormat4());
  const reader = makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(valid)
  });
  assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  const cases = [
    { cmap: (() => { const b = makeMinimalCmapFormat4(); b.writeUInt32BE(0xfffffff0, 8); return b; })(), expected: /offset \/cmap fuera de los límites/ },
    { cmap: (() => { const b = makeMinimalCmapFormat4(); b.writeUInt16BE(23, 14); return b; })(), expected: /arrays \/cmap formato 4 inválidos/ },
    { cmap: (() => { const b = makeMinimalCmapFormat4(); b.writeUInt16BE(0, 26); return b; })(), expected: /segmentos \/cmap formato 4 desordenados/ },
    { cmap: makeCmapFormat4Segments([{ start: 0x0041, end: 0x0041, delta: 0, rangeOffset: 0xfffe }, { start: 0xffff, end: 0xffff, delta: 1 }]), expected: /idRangeOffset \/cmap fuera de los límites/ },
    { cmap: (() => { const b = makeMinimalCmapFormat4(); b.writeUInt16BE(3, 18); return b; })(), expected: /segCountX2 \/cmap inválido/ }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithCmap(item.cmap))
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("TrueType cmap format 4 rejects overlapping, surrogate and invalid terminal segments", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makeReader = (cmap) => makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(makeSfntProgramWithCmap(cmap, 128))
  });

  const valid = makeCmapFormat4Segments([
    { start: 0x0041, end: 0x0050 },
    { start: 0xffff, end: 0xffff }
  ]);
  const validReader = makeReader(valid);
  assert.doesNotThrow(() => validReader.getPageTextRuns(validReader.getPages()[0]));

  const invalidCases = [
    {
      cmap: makeCmapFormat4Segments([
        { start: 0x0041, end: 0x0050 },
        { start: 0x0050, end: 0x0060 },
        { start: 0xffff, end: 0xffff }
      ]),
      expected: /segmentos \/cmap formato 4 desordenados o solapados/
    },
    {
      cmap: makeCmapFormat4Segments([
        { start: 0xd7ff, end: 0xe000 },
        { start: 0xffff, end: 0xffff }
      ]),
      expected: /incluye sustitutos Unicode/
    },
    {
      cmap: makeCmapFormat4Segments([
        { start: 0x0041, end: 0x0050 },
        { start: 0xfffe, end: 0xffff }
      ]),
      expected: /segmento sentinel \/cmap formato 4 inválido/
    },
    {
      cmap: makeCmapFormat4Segments([
        { start: 0x0041, end: 0x0050 },
        { start: 0xffff, end: 0xffff, delta: 2 }
      ]),
      expected: /segmento sentinel \/cmap formato 4 inválido/
    },
    {
      cmap: makeCmapFormat4Segments([
        { start: 0x0041, end: 0x0050 },
        { start: 0xffff, end: 0xffff, rangeOffset: 2 }
      ]),
      expected: /segmento sentinel \/cmap formato 4 inválido/
    }
  ];
  for (const item of invalidCases) {
    const reader = makeReader(item.cmap);
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("TrueType SFNT requires ordered tags and valid head/maxp core fields", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    { bytes: (() => { const b = makeSfntProgram(); b.write("maxp", 12, "ascii"); b.write("head", 28, "ascii"); return b; })(), expected: /etiquetas SFNT fuera de orden/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt32BE(0, 56); return b; })(), expected: /head con versión o magicNumber inválidos/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt16BE(15, 62); return b; })(), expected: /métricas \/head fuera de los límites/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeInt16BE(1, 80); return b; })(), expected: /campos \/head inválidos/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeInt16BE(3, 92); return b; })(), expected: /campos \/head inválidos/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeInt16BE(1, 96); return b; })(), expected: /campos \/head inválidos/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt32BE(0x00020000, 100); return b; })(), expected: /tabla TrueType \/maxp inválida/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt32BE(0x00010000, 100); return b; })(), expected: /tabla TrueType \/maxp inválida/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeInt16BE(2, 94); return b; })(), expected: /métricas \/head fuera de los límites/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt16BE(0, 104); return b; })(), expected: /tabla TrueType \/maxp inválida/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt16BE(2, 104); return b; })(), expected: /checksum SFNT inválido en la tabla maxp/ },
    { bytes: (() => { const b = makeSfntProgram(); b.writeUInt32BE((b.readUInt32BE(32) + 1) >>> 0, 32); return b; })(), expected: /checksum SFNT inválido en la tabla maxp/ }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(item.bytes)
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("CID font rejects duplicate SFNT table tags", () => {
  const data = makeSfntProgram();
  data.write("head", 28, "ascii");
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(data)
    }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /tabla SFNT duplicada/);
});

test("CIDFontType0 rejects an invalid CFF FontFile3 header", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
      12: makeFontStream(Buffer.from([0, 0, 4, 4]), "CIDFontType0C")
    }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /cabecera CFF 1.x válida/);
});


test("OpenType CFF tables reject invalid nested CFF headers", () => {
  const data = Buffer.alloc(32);
  data.write("OTTO", 0, "ascii");
  data.writeUInt16BE(1, 4);
  data.writeUInt16BE(16, 6);
  data.writeUInt16BE(0, 8);
  data.writeUInt16BE(0, 10);
  data.write("CFF ", 12, "ascii");
  data.writeUInt32BE(28, 20);
  data.writeUInt32BE(4, 24);
  data.set([0, 0, 4, 4], 28);
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
      12: makeFontStream(data, "OpenType")
    }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /cabecera CFF 1.x válida/);
});

test("CFF 1.x validates all INDEX offset arrays and object bounds", () => {
  const valid = makeMinimalCff();
  assert.doesNotThrow(() => {
    const reader = makeType0Reader(
      "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
      {
        6: "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
        11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
        12: makeFontStream(valid, "CIDFontType0C")
      }
    );
    reader.getPageTextRuns(reader.getPages()[0]);
  });
  const malformed = [
    { bytes: (() => { const b = Buffer.from(valid); b[7] = 2; return b; })(), expected: /offsets INDEX no crecientes o inválidos/ },
    { bytes: valid.subarray(0, 10), expected: /Top DICT INDEX/ },
    { bytes: (() => { const b = Buffer.from(valid); b[14] = 1; return b; })(), expected: /offsets INDEX no crecientes o inválidos/ },
    { bytes: (() => { const b = Buffer.from(valid); b[10] = 0; b[11] = 0; return b; })(), expected: /Top DICT INDEX no puede estar vacío/ }
  ];
  for (const item of malformed) {
    const reader = makeType0Reader(
      "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
      {
        6: "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
        11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
        12: makeFontStream(item.bytes, "CIDFontType0C")
      }
    );
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("OpenType CFF2 validates Top DICT bounds and Global Subr INDEX", () => {
  const cff2 = makeMinimalCff2();
  const data = Buffer.alloc(28 + cff2.length);
  data.write("OTTO", 0, "ascii");
  data.writeUInt16BE(1, 4);
  data.writeUInt16BE(16, 6);
  data.writeUInt16BE(0, 8);
  data.writeUInt16BE(0, 10);
  data.write("CFF2", 12, "ascii");
  data.writeUInt32BE(28, 20);
  data.writeUInt32BE(cff2.length, 24);
  cff2.copy(data, 28);
  writeSfntTableChecksums(data);
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
      12: makeFontStream(data, "OpenType")
    }
  );
  assert.doesNotThrow(() => reader.getPageTextRuns(reader.getPages()[0]));

  const invalid = Buffer.from(cff2);
  invalid.writeUInt16BE(100, 3);
  const broken = Buffer.alloc(28 + invalid.length);
  broken.write("OTTO", 0, "ascii");
  broken.writeUInt16BE(1, 4);
  broken.writeUInt16BE(16, 6);
  broken.writeUInt16BE(0, 8);
  broken.writeUInt16BE(0, 10);
  broken.write("CFF2", 12, "ascii");
  broken.writeUInt32BE(28, 20);
  broken.writeUInt32BE(invalid.length, 24);
  invalid.copy(broken, 28);
  const badReader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
      12: makeFontStream(broken, "OpenType")
    }
  );
  assert.throws(() => badReader.getPageTextRuns(badReader.getPages()[0]), /Top DICT CFF2 vacío o fuera de los límites/);

  const truncatedGlobalSubr = Buffer.from([2, 0, 5, 0, 1, 0, 0, 0, 0, 1]);
  const truncatedFont = Buffer.alloc(28 + truncatedGlobalSubr.length);
  truncatedFont.write("OTTO", 0, "ascii");
  truncatedFont.writeUInt16BE(1, 4);
  truncatedFont.writeUInt16BE(16, 6);
  truncatedFont.writeUInt16BE(0, 8);
  truncatedFont.writeUInt16BE(0, 10);
  truncatedFont.write("CFF2", 12, "ascii");
  truncatedFont.writeUInt32BE(28, 20);
  truncatedFont.writeUInt32BE(truncatedGlobalSubr.length, 24);
  truncatedGlobalSubr.copy(truncatedFont, 28);
  const truncatedReader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile3 12 0 R >>",
      12: makeFontStream(truncatedFont, "OpenType")
    }
  );
  assert.throws(() => truncatedReader.getPageTextRuns(truncatedReader.getPages()[0]), /Global Subr INDEX CFF2 carece de offSize/);
});

test("CIDFontType2 accepts /CIDToGIDMap /Identity and bounded even-length streams", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const base = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const identity = makeType0Reader(type0, {
    6: "<< " + base + " /CIDToGIDMap /Identity >>"
  });
  assert.equal(identity.getPageTextRuns(identity.getPages()[0]).length, 1);

  const mapBytes = Buffer.from([0, 0, 0, 1, 0, 2]);
  const stream = makeType0Reader(type0, {
    6: "<< " + base + " /CIDToGIDMap 12 0 R >>",
    12: "<< /Length 6 >>\nstream\n" + mapBytes.toString("latin1") + "\nendstream"
  });
  assert.equal(stream.getPageTextRuns(stream.getPages()[0]).length, 1);
});

test("CIDFontType2 accepts an indirect /Identity CIDToGIDMap name", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /CIDToGIDMap 12 0 R >>",
      12: "/Identity"
    }
  );
  assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
});

test("CIDFontType2 rejects malformed /CIDToGIDMap values and odd stream lengths", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const base = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    { objects: { 6: "<< " + base + " /CIDToGIDMap /Unknown >>" }, expected: /debe ser \/Identity o una referencia a stream/ },
    {
      objects: {
        6: "<< " + base + " /CIDToGIDMap 12 0 R >>",
        12: "<< /Length 3 >>\nstream\n" + Buffer.from([0, 1, 2]).toString("latin1") + "\nendstream"
      },
      expected: /pares de bytes GID/
    }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, item.objects);
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("CIDFontType0 rejects the CIDFontType2-only /CIDToGIDMap entry", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /CIDToGIDMap /Identity >>"
    }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /solo es válido para \/CIDFontType2/);
});

test("Type0 font resources require exactly one descendant CID font", () => {
  const missing = makeType0Reader("<< /Type /Font /Subtype /Type0 /Encoding /Identity-H >>");
  assert.throws(
    () => missing.getPageTextRuns(missing.getPages()[0]),
    /debe declarar \/DescendantFonts/
  );

  const empty = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [] >>"
  );
  assert.throws(
    () => empty.getPageTextRuns(empty.getPages()[0]),
    /exactamente una fuente CID/
  );

  const multiple = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R 7 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 >>",
      7: "<< /Type /Font /Subtype /CIDFontType2 >>"
    }
  );
  assert.throws(
    () => multiple.getPageTextRuns(multiple.getPages()[0]),
    /exactamente una fuente CID/
  );
});

test("Type0 font accepts one supported descendant CID font", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    { 6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>" }
  );
  const runs = reader.getPageTextRuns(reader.getPages()[0]);
  assert.equal(runs.length, 1);
  assert.deepEqual([...runs[0].bytes], [0, 0x41]);
  assert.deepEqual(runs[0].cidCodes, [0x41]);
  assert.equal(runs[0].unicode, undefined);
});

test("Type0 font rejects a descendant dictionary without /Type /Font", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    { 6: "<< /Type /Example /Subtype /CIDFontType2 >>" }
  );
  assert.throws(
    () => reader.getPageTextRuns(reader.getPages()[0]),
    /debe declarar \/Type \/Font/
  );
});

test("Type0 font requires CID BaseFont and a complete CIDSystemInfo dictionary", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const validTail = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo";
  const cases = [
    {
      dictionary: "<< /Type /Font /Subtype /CIDFontType2 /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
      expected: /debe declarar un \/BaseFont/
    },
    {
      dictionary: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example >>",
      expected: /debe declarar \/CIDSystemInfo/
    },
    {
      dictionary: "<< " + validTail + " << /Ordering (Identity) /Supplement 0 >> >>",
      expected: /\/CIDSystemInfo \/Registry debe ser una cadena no vacía/
    },
    {
      dictionary: "<< " + validTail + " << /Registry (Adobe) /Ordering () /Supplement 0 >> >>",
      expected: /\/CIDSystemInfo \/Ordering debe ser una cadena no vacía/
    },
    {
      dictionary: "<< " + validTail + " << /Registry (Adobe) /Ordering (Identity) /Supplement -1 >> >>",
      expected: /\/CIDSystemInfo \/Supplement debe ser un entero no negativo/
    },
    {
      dictionary: "<< " + validTail + " << /Registry (Adobe) /Ordering (Identity) /Supplement 1.5 >> >>",
      expected: /\/CIDSystemInfo \/Supplement debe ser un entero no negativo/
    }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, { 6: item.dictionary });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
  }
});

test("Type0 font accepts indirect CIDSystemInfo values", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo 7 0 R >>",
      7: "<< /Registry 8 0 R /Ordering 9 0 R /Supplement 10 0 R >>",
      8: "(Adobe)",
      9: "(Identity)",
      10: "0"
    }
  );
  assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
});


test("Type0 Identity-H and Identity-V decode two-byte CIDs without guessing Unicode", () => {
  for (const encoding of ["Identity-H", "Identity-V"]) {
    const reader = makeType0Reader(
      "<< /Type /Font /Subtype /Type0 /Encoding /" + encoding +
        " /DescendantFonts [6 0 R] >>",
      { 6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>" }
    );
    const [run] = reader.getPageTextRuns(reader.getPages()[0]);
    assert.deepEqual(run.cidCodes, [0x41]);
    assert.equal(run.unicode, undefined);
  }
});

test("Type0 custom CID encoding CMap integrates with ToUnicode extraction", () => {
  const encodingCMap = "begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 begincidchar <0041> 9 endcidchar\nendcmap";
  const unicodeCMap = "begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 beginbfchar <0041> <03A9> endbfchar\nendcmap";
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding 8 0 R /ToUnicode 9 0 R /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
      8: "<< /Length " + Buffer.byteLength(encodingCMap, "latin1") + " >>\nstream\n" + encodingCMap + "\nendstream",
      9: "<< /Length " + Buffer.byteLength(unicodeCMap, "latin1") + " >>\nstream\n" + unicodeCMap + "\nendstream"
    }
  );
  const [run] = reader.getPageTextRuns(reader.getPages()[0]);
  assert.deepEqual(run.cidCodes, [9]);
  assert.equal(run.unicode, "Ω");
});

test("Type0 CID encoding resolves /UseCMap streams and inherits base mappings", () => {
  const baseCMap = "begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 begincidchar <0041> 4 endcidchar\nendcmap";
  const childCMap = "begincmap\n1 begincidchar <0042> 5 endcidchar\nendcmap";
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding 8 0 R /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
      8: "<< /Length " + Buffer.byteLength(childCMap, "latin1") + " /UseCMap 10 0 R >>\nstream\n" + childCMap + "\nendstream",
      10: "<< /Length " + Buffer.byteLength(baseCMap, "latin1") + " >>\nstream\n" + baseCMap + "\nendstream"
    },
    "BT /F1 10 Tf <00410042> Tj ET"
  );
  const [run] = reader.getPageTextRuns(reader.getPages()[0]);
  assert.deepEqual(run.cidCodes, [4, 5]);
});

test("Type0 CID encoding resolves predefined Identity-H from a CMap usecmap operator", () => {
  const cmap = "/Identity-H usecmap\nbegincmap\nendcmap";
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding 8 0 R /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
      8: "<< /Length " + Buffer.byteLength(cmap, "latin1") + " >>\nstream\n" + cmap + "\nendstream"
    },
    "BT /F1 10 Tf <0000004100FF> Tj ET"
  );
  const [run] = reader.getPageTextRuns(reader.getPages()[0]);
  assert.deepEqual(run.cidCodes, [0, 65, 255]);
});

test("Type0 CID encoding resolves /UseCMap /Identity-V from the stream dictionary", () => {
  const cmap = "begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 begincidchar <0041> 7 endcidchar\nendcmap";
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding 8 0 R /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
      8: "<< /Length " + Buffer.byteLength(cmap, "latin1") + " /UseCMap /Identity-V >>\nstream\n" + cmap + "\nendstream"
    },
    "BT /F1 10 Tf <0041> Tj ET"
  );
  const [run] = reader.getPageTextRuns(reader.getPages()[0]);
  assert.deepEqual(run.cidCodes, [7]);
});

test("Type0 CID encoding rejects unknown predefined /UseCMap names", () => {
  const cmap = "begincmap\nendcmap";
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding 8 0 R /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 7 >> >>",
      8: "<< /Length " + Buffer.byteLength(cmap, "latin1") + " /UseCMap /Adobe-Japan1 >>\nstream\n" + cmap + "\nendstream"
    }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /otros nombres predefinidos no están soportados/);
});

test("Type0 CID encoding rejects circular /UseCMap stream chains", () => {
  const cmap = "begincmap\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n1 begincidchar <0041> 4 endcidchar\nendcmap";
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding 8 0 R /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>",
      8: "<< /Length " + Buffer.byteLength(cmap, "latin1") + " /UseCMap 10 0 R >>\nstream\n" + cmap + "\nendstream",
      10: "<< /Length " + Buffer.byteLength(cmap, "latin1") + " /UseCMap 8 0 R >>\nstream\n" + cmap + "\nendstream"
    }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /Cadena circular de \/UseCMap/);
});

test("Type0 Identity-H rejects odd-length character byte sequences", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    { 6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>" },
    "BT /F1 10 Tf (A) Tj ET"
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /cantidad par de bytes/);
});

test("Type0 extraction rejects unsupported predefined encoding names instead of guessing CIDs", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /UniJIS-UTF16-H /DescendantFonts [6 0 R] >>",
    { 6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 7 >> >>" }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /CMap predefinido/);
});


test("CID FontDescriptor validates required metrics and bbox geometry", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const validDescendant = "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>";
  const malformedDescriptors = [
    "<< /Type /Example /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 >>",
    "<< /Type /FontDescriptor /FontName (Example) /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 >>",
    "<< /Type /FontDescriptor /FontName /Example /Flags -1 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 >>",
    "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 >>",
    "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [1000 0 0 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 >>",
    "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV -1 >>"
  ];
  for (const descriptor of malformedDescriptors) {
    const reader = makeType0Reader(type0, {
      6: validDescendant,
      11: descriptor
    });
    assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /descriptor CID|Descriptor CID/);
  }
});

test("CID FontDescriptor rejects conflicting embedded font streams", () => {
  const reader = makeType0Reader(
    "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>",
    {
      6: "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile 12 0 R /FontFile2 13 0 R >>",
      12: "<< /Length 0 >>\\nstream\\n\\nendstream",
      13: "<< /Length 0 >>\\nstream\\n\\nendstream"
    }
  );
  assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), /más de un stream FontFile/);
});


test("TrueType cmap format 14 validates variation selector records", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const cases = [
    { cmap: makeMinimalCmapFormat14(), expected: null },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUIntBE(0x41, 22, 3); return b; })(), expected: /selectores de variación \/cmap formato 14 inválidos/ },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUInt32BE(0xfffffff0, 25); return b; })(), expected: /offset de secuencia default \/cmap formato 14 fuera de los límites/ },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUIntBE(0xd800, 37, 3); return b; })(), expected: /rangos Unicode \/cmap formato 14 inválidos/ },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUInt32BE(4, 33); return b; })(), expected: /registros de secuencia default \/cmap formato 14 truncados/ },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUIntBE(0xd7ff, 37, 3); b[40] = 1; return b; })(), expected: /rangos Unicode \/cmap formato 14 inválidos/ },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUIntBE(0x41, 45, 3); return b; })(), expected: /asignaciones predeterminadas y no predeterminadas \/cmap formato 14 solapadas/ },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUInt16BE(2, 48); return b; })(), expected: /GID inexistente en \/cmap formato 14/ },
    { cmap: (() => { const b = makeMinimalCmapFormat14(); b.writeUInt32BE(20, 25); return b; })(), expected: /offset de secuencia default \/cmap formato 14 fuera de los límites/ }
  ];
  for (const item of cases) {
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(makeSfntProgramWithCmap(item.cmap))
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});


test("OpenType post table validates versions and glyph-name records against maxp", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makePost = (version, mutate = () => {}) => {
    const length = version === 0x00020000 ? 42
      : version === 0x00025000 ? 36
      : version === 0x00040000 ? 36
      : 32;
    const table = Buffer.alloc(length);
    table.writeUInt32BE(version, 0);
    if (version === 0x00020000) {
      table.writeUInt16BE(2, 32);
      table.writeUInt16BE(0, 34);
      table.writeUInt16BE(258, 36);
      table[38] = 3;
      table.write("foo", 39, "ascii");
    } else if (version === 0x00025000) {
      table.writeUInt16BE(2, 32);
      table.writeInt8(0, 34);
      table.writeInt8(0, 35);
    } else if (version === 0x00040000) {
      table.writeUInt16BE(0x41, 32);
      table.writeUInt16BE(0xffff, 34);
    }
    mutate(table);
    return table;
  };
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 2);
  const cases = [
    { table: makePost(0x00010000), expected: null },
    { table: makePost(0x00020000), expected: null },
    { table: makePost(0x00025000), expected: null },
    { table: makePost(0x00030000), expected: null },
    { table: makePost(0x00040000), expected: null },
    { table: makePost(0x00060000), expected: /versión \/post no admitida/ },
    { table: Buffer.alloc(31), expected: /tabla \/post truncada/ },
    { table: makePost(0x00020000, table => table.writeUInt16BE(1, 32)), expected: /número de glifos \/post distinto de \/maxp/ },
    { table: makePost(0x00020000, table => table.writeUInt16BE(259, 36)), expected: /nombres personalizados \/post truncados/ },
    { table: makePost(0x00020000, table => { table[40] = 0x2d; }), expected: /caracteres no permitidos en un nombre personalizado \/post/ },
    { table: makePost(0x00020000, table => { table[38] = 0; }), expected: /nombre personalizado \/post vacío/ },
    { table: (() => { const b = Buffer.alloc(103); b.writeUInt32BE(0x00020000, 0); b.writeUInt16BE(2, 32); b.writeUInt16BE(0, 34); b.writeUInt16BE(258, 36); b[38] = 64; b.fill(0x61, 39); return b; })(), expected: /nombre personalizado \/post que excede 63 caracteres/ },
    { table: makePost(0x00025000, table => table.writeInt8(-2, 34)), expected: /índice de nombre \/post formato 2\.5 fuera de rango/ },
    { table: makePost(0x00025000, table => table.writeUInt16BE(1, 32)), expected: /número de glifos \/post distinto de \/maxp/ },
    { table: (() => { const b = Buffer.alloc(35); b.writeUInt32BE(0x00025000, 0); b.writeUInt16BE(2, 32); b.writeInt8(0, 34); return b; })(), expected: /offsets de glifo \/post formato 2\.5 truncados/ },
    { table: makePost(0x00040000, table => table.writeUInt16BE(0xd800, 32)), expected: null },
    { table: (() => { const b = Buffer.alloc(33); b.writeUInt32BE(0x00025000, 0); return b; })(), expected: /tabla \/post formato 2\.5 truncada/ },
    { table: (() => { const b = Buffer.alloc(35); b.writeUInt32BE(0x00040000, 0); return b; })(), expected: /códigos de glifo \/post formato 4 truncados/ }
  ];
  for (const item of cases) {
    const font = makeSfntWithAdditionalTables(base, [["post", item.table]]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});


test("OpenType post 2.5 validates its embedded glyph count while format 4 uses maxp", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 2);
  for (const [version, table] of [
    [0x00025000, (() => { const b = Buffer.alloc(36); b.writeUInt32BE(0x00025000, 0); b.writeUInt16BE(2, 32); b.writeInt8(0, 34); b.writeInt8(0, 35); return b; })()],
    [0x00040000, (() => { const b = Buffer.alloc(36); b.writeUInt32BE(0x00040000, 0); b.writeUInt16BE(0x41, 32); b.writeUInt16BE(0xffff, 34); return b; })()]
  ]) {
    const font = makeSfntWithAdditionalTables(base, [["post", table]]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1, "post version " + (version >>> 16));
  }
});


test("TrueType gasp validates versions, sorted PPEM ranges, flags, and final sentinel", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 2);
  const makeGasp = (version, ranges) => {
    const table = Buffer.alloc(4 + ranges.length * 4);
    table.writeUInt16BE(version, 0);
    table.writeUInt16BE(ranges.length, 2);
    ranges.forEach(([ppem, flags], index) => {
      table.writeUInt16BE(ppem, 4 + index * 4);
      table.writeUInt16BE(flags, 6 + index * 4);
    });
    return table;
  };
  const cases = [
    { table: makeGasp(0, [[0xffff, 0x0003]]), expected: null },
    { table: makeGasp(1, [[8, 0x000a], [16, 0x0005], [0xffff, 0x000f]]), expected: null },
    { table: makeGasp(2, [[0xffff, 0]]), expected: /versión \/gasp no admitida/ },
    { table: makeGasp(1, []), expected: /número de rangos \/gasp inválido/ },
    { table: makeGasp(1, [[0xffff, 0]]).subarray(0, 7), expected: /rangos \/gasp truncados/ },
    { table: makeGasp(1, [[16, 1], [8, 2], [0xffff, 3]]), expected: /rangos \/gasp desordenados/ },
    { table: makeGasp(1, [[8, 1], [16, 2]]), expected: /sentinel final 0xFFFF en \/gasp/ },
    { table: makeGasp(0, [[0xffff, 4]]), expected: /flags \/gasp reservados/ },
    { table: makeGasp(1, [[0xffff, 0x0010]]), expected: /flags \/gasp reservados/ },
    { table: Buffer.concat([makeGasp(1, [[0xffff, 0]]), Buffer.from([0])]), expected: /bytes sobrantes en la tabla \/gasp/ }
  ];
  for (const item of cases) {
    const font = makeSfntWithAdditionalTables(base, [["gasp", item.table]]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});


test("TrueType kern format 0 validates pair ordering, glyph ids, and binary-search fields", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 2);
  const makeKern = (pairs, mutate = () => {}) => {
    const table = Buffer.alloc(4 + 6 + 8 + pairs.length * 6);
    table.writeUInt16BE(0, 0);
    table.writeUInt16BE(1, 2);
    table.writeUInt16BE(0, 4);
    table.writeUInt16BE(14 + pairs.length * 6, 6);
    table.writeUInt16BE(1, 8);
    table.writeUInt16BE(pairs.length, 10);
    const power = pairs.length === 0 ? 0 : 2 ** Math.floor(Math.log2(pairs.length));
    table.writeUInt16BE(power * 6, 12);
    table.writeUInt16BE(power === 0 ? 0 : Math.log2(power), 14);
    table.writeUInt16BE((pairs.length - power) * 6, 16);
    pairs.forEach(([left, right, value], index) => {
      const at = 18 + index * 6;
      table.writeUInt16BE(left, at);
      table.writeUInt16BE(right, at + 2);
      table.writeInt16BE(value, at + 4);
    });
    mutate(table);
    return table;
  };
  const cases = [
    { table: makeKern([[0, 1, -20]]), expected: null },
    { table: makeKern([[0, 1, -20], [0xffff, 0xffff, 0]]), expected: null },
    { table: makeKern([[1, 0, -20], [0, 1, -10]]), expected: /pares \/kern formato 0 desordenados/ },
    { table: makeKern([[0, 1, -20], [0, 1, -10]]), expected: /pares \/kern formato 0 desordenados/ },
    { table: makeKern([[0, 2, -20]]), expected: /GID inexistente en \/kern formato 0/ },
    { table: makeKern([[0, 1, -20]], table => table.writeUInt16BE(12, 12)), expected: /campos de búsqueda \/kern formato 0 incoherentes/ },
    { table: makeKern([[0, 1, -20]], table => table.writeUInt16BE(19, 6)), expected: /pares \/kern formato 0 truncados/ },
    { table: makeKern([[0, 1, -20]], table => table.writeUInt16BE(0x0011, 8)), expected: /bits reservados en coverage \/kern/ },
    { table: makeKern([[0, 1, -20]], table => table.writeUInt16BE(21, 6)), expected: /longitud inválidas/ },
    { table: Buffer.from([0, 0, 0, 0]), expected: /sin subtablas/ }
  ];
  for (const item of cases) {
    const font = makeSfntWithAdditionalTables(base, [["kern", item.table]]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});


test("TrueType maxp maxSizeOfInstructions bounds simple and composite glyph programs", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const makeReader = (font) => makeType0Reader(type0, {
    6: "<< " + cid + " /FontDescriptor 11 0 R >>",
    11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
    12: makeFontStream(font)
  });
  const setInstructionLimit = (font, limit) => {
    for (let index = 0; index < font.readUInt16BE(4); index++) {
      const entry = 12 + index * 16;
      if (font.toString("ascii", entry, entry + 4) === "maxp") {
        font.writeUInt16BE(limit, font.readUInt32BE(entry + 8) + 26);
        return writeSfntTableChecksums(font);
      }
    }
    throw new Error("maxp fixture table missing");
  };
  const simple = Buffer.alloc(18);
  simple.writeInt16BE(1, 0);
  simple.writeUInt16BE(0, 10);
  simple.writeUInt16BE(2, 12);
  simple[14] = 0;
  simple[15] = 0;
  simple[16] = 0x30;
  const simpleLoca = Buffer.from([0, 0, 0, 9]);
  const simpleFont = makeSfntProgramWithGlyphTables(simpleLoca, simple);
  const simpleInvalid = makeReader(setInstructionLimit(Buffer.from(simpleFont), 1));
  assert.throws(
    () => simpleInvalid.getPageTextRuns(simpleInvalid.getPages()[0]),
    /excede maxSizeOfInstructions declarado en \/maxp/
  );
  const simpleValid = makeReader(setInstructionLimit(Buffer.from(simpleFont), 2));
  assert.equal(simpleValid.getPageTextRuns(simpleValid.getPages()[0]).length, 1);

  const composite = Buffer.alloc(20);
  composite.writeInt16BE(-1, 0);
  composite.writeUInt16BE(0x0100, 10);
  composite.writeUInt16BE(0, 12);
  composite.writeUInt16BE(2, 16);
  composite[18] = 0;
  composite[19] = 0;
  const compositeGlyf = Buffer.concat([Buffer.alloc(0), composite]);
  const compositeLoca = Buffer.from([0, 0, 0, 0, 0, 10]);
  const compositeFont = makeSfntProgramWithGlyphTables(compositeLoca, compositeGlyf, 2);
  const compositeInvalid = makeReader(setInstructionLimit(Buffer.from(compositeFont), 1));
  assert.throws(
    () => compositeInvalid.getPageTextRuns(compositeInvalid.getPages()[0]),
    /excede maxSizeOfInstructions declarado en \/maxp/
  );
  const compositeValid = makeReader(setInstructionLimit(Buffer.from(compositeFont), 2));
  assert.equal(compositeValid.getPageTextRuns(compositeValid.getPages()[0]).length, 1);
});


test("TrueType hdmx validates device record sizing, PPEM order, widths, and padding", () => {
  const type0 = "<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [6 0 R] >>";
  const cid = "/Type /Font /Subtype /CIDFontType2 /BaseFont /Example /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >>";
  const base = makeSfntProgramWithCmap(makeMinimalCmapFormat4(), 3);
  const makeHdmx = (records, recordSize = 8, mutate = () => {}) => {
    const table = Buffer.alloc(8 + records.length * recordSize);
    table.writeUInt16BE(0, 0);
    table.writeUInt16BE(records.length, 2);
    table.writeUInt32BE(recordSize, 4);
    records.forEach((record, index) => {
      const at = 8 + index * recordSize;
      Buffer.from(record).copy(table, at);
    });
    mutate(table);
    return table;
  };
  const validRecord12 = [12, 8, 8, 4, 2, 0, 0, 0];
  const validRecord16 = [16, 9, 9, 6, 3, 0, 0, 0];
  const cases = [
    { table: makeHdmx([validRecord12]), expected: null },
    { table: makeHdmx([validRecord12, validRecord16]), expected: null },
    { table: makeHdmx([validRecord12], 8, table => table.writeUInt16BE(1, 0)), expected: /versión \/hdmx no admitida/ },
    { table: Buffer.alloc(7), expected: /cabecera \/hdmx truncada/ },
    { table: makeHdmx([validRecord12], 4), expected: /sizeDeviceRecord \/hdmx incoherente/ },
    { table: makeHdmx([validRecord12], 8, table => table.writeUInt16BE(2, 2)), expected: /registros \/hdmx truncados/ },
    { table: makeHdmx([validRecord12], 8, table => table[8] = 0), expected: /PPEM inválido/ },
    { table: makeHdmx([validRecord16, validRecord12]), expected: /registros \/hdmx desordenados/ },
    { table: makeHdmx([[12, 7, 8, 4, 2, 0, 0, 0]]), expected: /maxWidth \/hdmx incoherente/ },
    { table: makeHdmx([[12, 8, 8, 4, 2, 1, 0, 0]]), expected: /padding \/hdmx distinto de cero/ },
    { table: Buffer.concat([makeHdmx([validRecord12]), Buffer.from([0])]), expected: /bytes sobrantes en \/hdmx/ }
  ];
  for (const item of cases) {
    const font = makeSfntWithAdditionalTables(base, [["hdmx", item.table]]);
    const reader = makeType0Reader(type0, {
      6: "<< " + cid + " /FontDescriptor 11 0 R >>",
      11: "<< /Type /FontDescriptor /FontName /Example /Flags 4 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /StemV 80 /FontFile2 12 0 R >>",
      12: makeFontStream(font)
    });
    if (item.expected) assert.throws(() => reader.getPageTextRuns(reader.getPages()[0]), item.expected);
    else assert.equal(reader.getPageTextRuns(reader.getPages()[0]).length, 1);
  }
});
