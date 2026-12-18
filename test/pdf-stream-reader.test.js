import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { PdfClassicReader } from "../dist/pdf-file-reader.js";

function packLzwCodes(codes, width = 9) {
  const bits = [];
  for (const code of codes) {
    for (let bit = width - 1; bit >= 0; bit--) bits.push((code >> bit) & 1);
  }
  const output = Buffer.alloc(Math.ceil(bits.length / 8));
  bits.forEach((bit, index) => { output[index >> 3] |= bit << (7 - (index & 7)); });
  return output;
}

function pdfWithStream({ indirectLength = false, circularLength = false, filter = true, filterName = "FlateDecode", corruptLength = false, rawData, encodedData, decodeParms = "" } = {}) {
  const payload = Buffer.from("MIConversorPDF: stream de prueba\n", "latin1");
  const sourceData = rawData ?? payload;
  const encoded = encodedData ?? (filter ? (filterName === "FlateDecode" ? deflateSync(sourceData) : sourceData) : sourceData);
  const parts = ["%PDF-1.7\n"];
  const offsets = [];
  function addObject(id, body) {
    offsets[id] = Buffer.byteLength(parts.join(""), "latin1");
    parts.push(id + " 0 obj\n", body, "\nendobj\n");
  }
  addObject(1, "<< /Type /Catalog /Data 2 0 R >>");
  const length = encoded.length + (corruptLength ? 2 : 0);
  const lengthEntry = circularLength ? "/Length 2 0 R" : (indirectLength ? "/Length 3 0 R" : "/Length " + length);
  const filterEntry = (filter ? "/Filter " + (Array.isArray(filterName) ? "[" + filterName.map(name => "/" + name).join(" ") + "] " : "/" + filterName + " ") : "") + decodeParms;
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
  assert.throws(() => new PdfClassicReader(unsupported).getStream(2), /Filtro PDF no soportado/);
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

test("classic reader decodes FlateDecode predictors", () => {
  const fixture = pdfWithStream({
    rawData: Buffer.from([1, 1, 1, 1]),
    decodeParms: "/DecodeParms << /Predictor 11 /Colors 1 /BitsPerComponent 8 /Columns 4 >> "
  });
  assert.deepEqual(new PdfClassicReader(fixture.source).getStream(2), Buffer.from([1, 2, 3, 4]));
});

test("classic reader decodes PNG Sub and Up predictors", () => {
  const sub = pdfWithStream({
    rawData: Buffer.from([1, 1, 1, 1]),
    decodeParms: "/DecodeParms << /Predictor 11 /Colors 1 /BitsPerComponent 8 /Columns 4 >> "
  });
  assert.deepEqual(new PdfClassicReader(sub.source).getStream(2), Buffer.from([1, 2, 3, 4]));
  const up = pdfWithStream({
    rawData: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]),
    decodeParms: "/DecodeParms << /Predictor 12 /Colors 1 /BitsPerComponent 8 /Columns 4 >> "
  });
  assert.deepEqual(new PdfClassicReader(up.source).getStream(2), Buffer.from([1, 2, 3, 4, 6, 8, 10, 12]));
});

test("classic reader decodes tagged PNG Paeth predictor and TIFF predictor", () => {
  const png = pdfWithStream({
    rawData: Buffer.from([4, 10, 20, 30, 40]),
    decodeParms: "/DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns 4 >> "
  });
  assert.deepEqual(new PdfClassicReader(png.source).getStream(2), Buffer.from([10, 30, 60, 100]));
  const tiff = pdfWithStream({
    rawData: Buffer.from([10, 10, 10, 10]),
    decodeParms: "/DecodeParms << /Predictor 2 /Colors 1 /BitsPerComponent 8 /Columns 4 >> "
  });
  assert.deepEqual(new PdfClassicReader(tiff.source).getStream(2), Buffer.from([10, 20, 30, 40]));
});

test("classic reader rejects invalid predictor rows and invalid TIFF bit depths", () => {
  const invalid = pdfWithStream({
    rawData: Buffer.from([1, 2, 3]),
    decodeParms: "/DecodeParms << /Predictor 11 /Colors 1 /BitsPerComponent 8 /Columns 4 >> "
  });
  assert.throws(() => new PdfClassicReader(invalid.source).getStream(2), /filas del predictor PNG/);
  const unsupported = pdfWithStream({
    rawData: Buffer.from([1, 2, 3, 4]),
    decodeParms: "/DecodeParms << /Predictor 2 /Colors 1 /BitsPerComponent 3 /Columns 8 >> "
  });
  assert.throws(() => new PdfClassicReader(unsupported.source).getStream(2), /TIFF predictor 2/);
});

test("classic reader applies PNG Sub predictor to packed 1, 2 and 4-bit rows", () => {
  const cases = [
    { bits: 1, columns: 16, raw: [0x55, 0x22], expected: [0x55, 0x77] },
    { bits: 2, columns: 8, raw: [0x12, 0x22], expected: [0x12, 0x34] },
    { bits: 4, columns: 4, raw: [0x12, 0x22], expected: [0x12, 0x34] }
  ];
  for (const item of cases) {
    const pdf = pdfWithStream({
      rawData: Buffer.from([1, ...item.raw]),
      decodeParms: "/DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent " +
        item.bits + " /Columns " + item.columns + " >> "
    });
    assert.deepEqual(new PdfClassicReader(pdf.source).getStream(2), Buffer.from(item.expected));
  }
});

test("classic reader decodes packed TIFF predictor samples at 1, 2 and 4 bits", () => {
  const cases = [
    { bits: 1, columns: 8, encoded: [0b11011001], expected: [0b10010001] },
    { bits: 2, columns: 4, encoded: [0b01011011], expected: [0b01100011] },
    { bits: 4, columns: 4, encoded: [0x12, 0x34], expected: [0x13, 0x6a] }
  ];
  for (const item of cases) {
    const pdf = pdfWithStream({
      rawData: Buffer.from(item.encoded),
      decodeParms: "/DecodeParms << /Predictor 2 /Colors 1 /BitsPerComponent " +
        item.bits + " /Columns " + item.columns + " >> "
    });
    assert.deepEqual(new PdfClassicReader(pdf.source).getStream(2), Buffer.from(item.expected));
  }
});

test("classic reader decodes packed TIFF predictor with multiple color components", () => {
  const pdf = pdfWithStream({
    rawData: Buffer.from([0x11, 0x22]),
    decodeParms: "/DecodeParms << /Predictor 2 /Colors 2 /BitsPerComponent 4 /Columns 2 >> "
  });
  assert.deepEqual(new PdfClassicReader(pdf.source).getStream(2), Buffer.from([0x11, 0x33]));
});

test("classic reader decodes ASCIIHex, ASCII85 and RunLength filters", () => {
  const hex = pdfWithStream({ filterName: "ASCIIHexDecode", rawData: Buffer.from("414243>", "ascii") });
  assert.deepEqual(new PdfClassicReader(hex.source).getStream(2), Buffer.from("ABC"));
  const ascii85 = pdfWithStream({ filterName: "ASCII85Decode", rawData: Buffer.from("9jqo^~>", "ascii") });
  assert.deepEqual(new PdfClassicReader(ascii85.source).getStream(2), Buffer.from("Man "));
  const runLength = pdfWithStream({ filterName: "RunLengthDecode", rawData: Buffer.from([2, 65, 66, 67, 128]) });
  assert.deepEqual(new PdfClassicReader(runLength.source).getStream(2), Buffer.from("ABC"));
});

test("classic reader rejects ASCIIHex and ASCII85 streams without mandatory EOD markers", () => {
  const hex = pdfWithStream({ filterName: "ASCIIHexDecode", rawData: Buffer.from("414243", "ascii") });
  assert.throws(() => new PdfClassicReader(hex.source).getStream(2), /Falta el marcador EOD/);

  const ascii85 = pdfWithStream({ filterName: "ASCII85Decode", rawData: Buffer.from("9jqo^", "ascii") });
  assert.throws(() => new PdfClassicReader(ascii85.source).getStream(2), /Falta el marcador EOD/);
});

test("classic reader applies chained filters in PDF order", () => {
  const compressedHex = deflateSync(Buffer.from("ABC")).toString("hex") + ">";
  const chain = pdfWithStream({
    filterName: ["ASCIIHexDecode", "FlateDecode"],
    encodedData: Buffer.from(compressedHex, "ascii")
  });
  assert.deepEqual(new PdfClassicReader(chain.source).getStream(2), Buffer.from("ABC"));
});

test("classic reader decodes LZW streams and the KwKwK dictionary case", () => {
  const basic = pdfWithStream({
    filterName: "LZWDecode",
    encodedData: packLzwCodes([256, 65, 66, 67, 257])
  });
  assert.deepEqual(new PdfClassicReader(basic.source).getStream(2), Buffer.from("ABC"));
  const kwkwk = pdfWithStream({
    filterName: "LZW",
    encodedData: packLzwCodes([256, 65, 258, 257])
  });
  assert.deepEqual(new PdfClassicReader(kwkwk.source).getStream(2), Buffer.from("AAA"));
});

test("classic reader validates LZW EarlyChange, EOD and output limits", () => {
  const invalidEarlyChange = pdfWithStream({
    filterName: "LZWDecode",
    encodedData: packLzwCodes([256, 65, 257]),
    decodeParms: "/DecodeParms << /EarlyChange 2 >> "
  });
  assert.throws(() => new PdfClassicReader(invalidEarlyChange.source).getStream(2), /EarlyChange debe ser 0 o 1/);
  const missingEod = pdfWithStream({
    filterName: "LZWDecode",
    encodedData: packLzwCodes([256, 65])
  });
  assert.throws(() => new PdfClassicReader(missingEod.source).getStream(2), /Falta el marcador EOD/);
  const limited = pdfWithStream({
    filterName: "LZWDecode",
    encodedData: packLzwCodes([256, 65, 66, 67, 257])
  });
  assert.throws(() => new PdfClassicReader(limited.source).getStream(2, 2), /límite configurado/);
});

test("classic reader preserves original DCT/JPEG stream bytes without decoding", () => {
  const jpegLike = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
  const pdf = pdfWithStream({ filterName: "DCTDecode", encodedData: jpegLike });
  const reader = new PdfClassicReader(pdf.source);
  const raw = reader.getRawStream(2);
  assert.equal(raw.type, "stream");
  assert.deepEqual(raw.data, jpegLike);
  assert.equal(raw.dictionary.entries.get("Filter").value, "DCTDecode");
  assert.throws(() => reader.getStream(2), /DCTDecode/);
});

test("classic reader rejects raw stream access for non-stream objects", () => {
  const pdf = pdfWithStream({ filter: false });
  const reader = new PdfClassicReader(pdf.source);
  assert.throws(() => reader.getRawStream(1), /no contiene un stream/);
});

test("classic reader rejects TIFF predictor dimensions that overflow safe arithmetic", () => {
  const pdf = pdfWithStream({
    rawData: Buffer.from([0]),
    decodeParms: "/DecodeParms << /Predictor 2 /Colors 1000000000 /BitsPerComponent 16 /Columns 1000000000 >> "
  });
  assert.throws(() => new PdfClassicReader(pdf.source).getStream(2), /Tamaño de fila TIFF predictor inválido/);
});

test("classic reader rejects PNG predictor dimensions that overflow safe arithmetic", () => {
  const pdf = pdfWithStream({
    rawData: Buffer.from([0]),
    decodeParms: "/DecodeParms << /Predictor 15 /Colors 1000000000 /BitsPerComponent 16 /Columns 1000000000 >> "
  });
  assert.throws(() => new PdfClassicReader(pdf.source).getStream(2), /Dimensiones PNG predictor fuera de rango/);
});

test("classic reader validates image XObject metadata and preserves encoded bytes", () => {
  const imageBytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const pdf = pdfWithStream({
    filterName: "DCTDecode",
    encodedData: imageBytes,
    decodeParms: "/Subtype /Image /Width 2 /Height 3 /BitsPerComponent 8 /ColorSpace /DeviceRGB "
  });
  const image = new PdfClassicReader(pdf.source).getImageStream(2);
  assert.equal(image.width, 2);
  assert.equal(image.height, 3);
  assert.equal(image.bitsPerComponent, 8);
  assert.equal(image.imageMask, false);
  assert.equal(image.colorSpace.type, "name");
  assert.equal(image.colorSpace.value, "DeviceRGB");
  assert.deepEqual(image.stream.data, imageBytes);
});

test("classic reader accepts one-bit image masks without an explicit color space", () => {
  const pdf = pdfWithStream({
    filter: false,
    rawData: Buffer.from([0xaa]),
    decodeParms: "/Subtype /Image /Width 8 /Height 1 /ImageMask true "
  });
  const image = new PdfClassicReader(pdf.source).getImageStream(2);
  assert.equal(image.bitsPerComponent, 1);
  assert.equal(image.imageMask, true);
  assert.equal(image.colorSpace, undefined);
});

test("classic reader rejects image XObjects above the configured pixel budget", () => {
  const pdf = pdfWithStream({
    filter: false,
    rawData: Buffer.from([0]),
    decodeParms: "/Subtype /Image /Width 10 /Height 10 /BitsPerComponent 8 /ColorSpace /DeviceGray "
  });
  assert.throws(() => new PdfClassicReader(pdf.source).getImageStream(2, 99), /supera el límite de píxeles/);
});

test("classic reader rejects malformed image XObject metadata", () => {
  const pdf = pdfWithStream({
    filter: false,
    rawData: Buffer.from([0]),
    decodeParms: "/Subtype /Image /Width 0 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceGray "
  });
  assert.throws(() => new PdfClassicReader(pdf.source).getImageStream(2), /Width inválido/);
});

test("classic reader rejects image masks with invalid bit depth or color space", () => {
  const wrongDepth = pdfWithStream({
    filter: false,
    rawData: Buffer.from([0]),
    decodeParms: "/Subtype /Image /Width 1 /Height 1 /ImageMask true /BitsPerComponent 8 "
  });
  assert.throws(() => new PdfClassicReader(wrongDepth.source).getImageStream(2), /BitsPerComponent inválido/);

  const withColorSpace = pdfWithStream({
    filter: false,
    rawData: Buffer.from([0]),
    decodeParms: "/Subtype /Image /Width 1 /Height 1 /ImageMask true /ColorSpace /DeviceGray "
  });
  assert.throws(() => new PdfClassicReader(withColorSpace.source).getImageStream(2), /ColorSpace/);
});

test("classic reader extracts JPEG frame metadata from a DCT image XObject", () => {
  const jpeg = Buffer.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x03, 0x00, 0x02, 0x01,
    0x01, 0x11, 0x00,
    0xff, 0xd9
  ]);
  const pdf = pdfWithStream({
    filterName: "DCTDecode",
    encodedData: jpeg,
    decodeParms: "/Subtype /Image /Width 2 /Height 3 /BitsPerComponent 8 /ColorSpace /DeviceGray "
  });
  const info = new PdfClassicReader(pdf.source).getJpegFrameInfo(2);
  assert.equal(info.width, 2);
  assert.equal(info.height, 3);
  assert.equal(info.components, 1);
  assert.equal(info.frameMarker, 0xc0);
});

test("classic reader rejects JPEG frame dimensions that disagree with the PDF image dictionary", () => {
  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x03, 0x00, 0x02, 0x01,
    0x01, 0x11, 0x00,
    // La prueba de RGB también consulta la cabecera SOS; no debe terminar antes de ella.
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0xff, 0xd9
  ]);
  const pdf = pdfWithStream({
    filterName: "DCTDecode",
    encodedData: jpeg,
    decodeParms: "/Subtype /Image /Width 4 /Height 3 /BitsPerComponent 8 /ColorSpace /DeviceGray "
  });
  const reader = new PdfClassicReader(pdf.source);
  assert.throws(() => reader.getJpegFrameInfo(2), /no coinciden/);
  assert.throws(() => reader.getJpegBaselineRgbImage(2, "gray"), /no coinciden/);
});

test("classic reader decodes baseline JPEG DCT image data into component planes", () => {
  const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 3, 0, 2, 1, 1, 0x11, 0];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0, ...Array(64).fill(1)];
  const dht = descriptor => [0xff, 0xc4, 0x00, 0x14, descriptor, 1, ...Array(15).fill(0), 0];
  const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0];
  const jpeg = Buffer.from([
    0xff, 0xd8, ...dqt, ...dht(0), ...dht(0x10), ...sof, ...sos, 0x3f, 0xff, 0xd9
  ]);
  const pdf = pdfWithStream({
    filterName: "DCTDecode",
    encodedData: jpeg,
    decodeParms: "/Subtype /Image /Width 2 /Height 3 /BitsPerComponent 8 /ColorSpace /DeviceGray "
  });
  const decoded = new PdfClassicReader(pdf.source).getJpegBaselineScan(2);
  assert.equal(decoded.blocksDecoded, 1);
  assert.equal(decoded.planes[0].componentId, 1);
  assert.deepEqual(Array.from(decoded.planes[0].data), Array(6).fill(128));
  const rgb = new PdfClassicReader(pdf.source).getJpegBaselineRgbImage(2, "gray");
  assert.equal(rgb.width, 2);
  assert.equal(rgb.height, 3);
  assert.deepEqual(Array.from(rgb.data), Array(18).fill(128));
});

test("classic reader reconstructs baseline JPEG components spread across separate SOS scans", () => {
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, 0, 3, 0, 2, 3,
    1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0, ...Array(64).fill(1)];
  const dht = descriptor => [0xff, 0xc4, 0x00, 0x14, descriptor, 1, ...Array(15).fill(0), 0];
  const scans = [1, 2, 3].flatMap(component => [
    0xff, 0xda, 0x00, 0x08, 1, component, 0, 0, 63, 0, 0x3f
  ]);
  const jpeg = Buffer.from([
    0xff, 0xd8, ...dqt, ...dht(0), ...dht(0x10), ...sof, ...scans, 0xff, 0xd9
  ]);
  const pdf = pdfWithStream({
    filterName: "DCTDecode",
    encodedData: jpeg,
    decodeParms: "/Subtype /Image /Width 2 /Height 3 /BitsPerComponent 8 /ColorSpace /DeviceRGB "
  });
  const decoded = new PdfClassicReader(pdf.source).getJpegBaselineRgbImage(2, "ycbcr");
  assert.equal(decoded.width, 2);
  assert.equal(decoded.height, 3);
  assert.deepEqual(Array.from(decoded.data), Array(18).fill(128));
});

test("classic reader rejects baseline JPEG sequences with a missing component scan", () => {
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, 0, 3, 0, 2, 3,
    1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0, ...Array(64).fill(1)];
  const dht = descriptor => [0xff, 0xc4, 0x00, 0x14, descriptor, 1, ...Array(15).fill(0), 0];
  const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0];
  const jpeg = Buffer.from([
    0xff, 0xd8, ...dqt, ...dht(0), ...dht(0x10), ...sof, ...sos, 0x3f, 0xff, 0xd9
  ]);
  const pdf = pdfWithStream({
    filterName: "DCTDecode",
    encodedData: jpeg,
    decodeParms: "/Subtype /Image /Width 2 /Height 3 /BitsPerComponent 8 /ColorSpace /DeviceRGB "
  });
  assert.throws(() => new PdfClassicReader(pdf.source).getJpegBaselineRgbImage(2, "ycbcr"), /no reconstruye todos/);
});

test("classic reader exposes JPEG quantization and Huffman tables from DCT image streams", () => {
  const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 3, 0, 2, 1, 1, 0x11, 0];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0, ...Array(64).fill(1)];
  const dht = (descriptor) => [0xff, 0xc4, 0x00, 0x14, descriptor, 1, ...Array(15).fill(0), 0];
  const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0];
  const jpeg = Buffer.from([0xff, 0xd8, ...dqt, ...dht(0), ...dht(0x10), ...sof, ...sos, 0x00, 0xff, 0xd9]);
  const pdf = pdfWithStream({
    filterName: "DCTDecode",
    encodedData: jpeg,
    decodeParms: "/Subtype /Image /Width 2 /Height 3 /BitsPerComponent 8 /ColorSpace /DeviceGray "
  });
  const info = new PdfClassicReader(pdf.source).getJpegScanInfo(2);
  assert.equal(info.quantizationTables.length, 1);
  assert.equal(info.huffmanTables.length, 2);
  assert.equal(info.components[0].componentId, 1);
});
