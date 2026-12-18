import test from "node:test";
import assert from "node:assert/strict";
import { parseJpegFrameInfo, parseJpegScanInfo, parseJpegScansInfo, buildJpegHuffmanLookup, decodeJpegHuffmanSymbol, JpegEntropyBitReader, extendJpegMagnitude, decodeJpegBaselineBlock, dequantizeJpegBlock, inverseJpegDctBlock, reconstructJpegBaselineBlock, JPEG_ZIGZAG_TO_NATURAL, prepareJpegBaselineComponent, decodeAndReconstructJpegBaselineBlock, convertJpegYCbCrToRgb, decodeJpegBaselineScan, calculateJpegMcuLayout, createJpegComponentPlane, writeJpegBlockToPlane, upsampleJpegComponentPlane, renderJpegRgbImage } from "../dist/pdf-jpeg.js";

function jpegFrame(marker = 0xc0, width = 32, height = 16, components = 3) {
  const segmentLength = 8 + 3 * components;
  const segment = [0xff, marker, segmentLength >> 8, segmentLength & 0xff, 8,
    height >> 8, height & 0xff, width >> 8, width & 0xff, components];
  for (let i = 0; i < components; i++) {
    segment.push(i + 1, i === 0 && components > 1 ? 0x22 : 0x11, i);
  }
  return Buffer.from([0xff, 0xd8, ...segment, 0xff, 0xd9]);
}

test("JPEG parser reads baseline dimensions, precision, and component sampling", () => {
  const info = parseJpegFrameInfo(jpegFrame());
  assert.equal(info.width, 32);
  assert.equal(info.height, 16);
  assert.equal(info.precision, 8);
  assert.equal(info.components, 3);
  assert.deepEqual(info.componentIds, [1, 2, 3]);
  assert.deepEqual(info.samplingFactors[0], { horizontal: 2, vertical: 2, quantizationTable: 0 });
  assert.equal(info.progressive, false);
});

test("JPEG parser identifies progressive frame markers", () => {
  const info = parseJpegFrameInfo(jpegFrame(0xc2));
  assert.equal(info.progressive, true);
  assert.equal(info.frameMarker, 0xc2);
});

test("JPEG parser skips length-delimited application segments and marker fill bytes", () => {
  const frame = jpegFrame();
  const app = Buffer.from([0xff, 0xe1, 0x00, 0x06, 1, 2, 3, 4]);
  const data = Buffer.concat([frame.subarray(0, 2), app, Buffer.from([0xff, 0xff]), frame.subarray(2)]);
  assert.equal(parseJpegFrameInfo(data).width, 32);
});

test("JPEG parser rejects missing SOI, truncated segments, and invalid dimensions", () => {
  assert.throws(() => parseJpegFrameInfo(Buffer.from([0, 1, 2])), /SOI/);
  assert.throws(() => parseJpegFrameInfo(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 20])), /longitud|truncado/);
  assert.throws(() => parseJpegFrameInfo(jpegFrame(0xc0, 0, 16)), /dimensiones/);
});

test("JPEG parser rejects invalid component descriptors and unsupported precision", () => {
  const duplicate = jpegFrame();
  duplicate[15] = duplicate[12];
  assert.throws(() => parseJpegFrameInfo(duplicate), /componente/);
  const precision = jpegFrame();
  precision[6] = 16;
  assert.throws(() => parseJpegFrameInfo(precision), /precisión/);
});

test("JPEG parser requires SOF before SOS or EOI", () => {
  assert.throws(() => parseJpegFrameInfo(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2])), /SOS antes/);
  assert.throws(() => parseJpegFrameInfo(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), /EOI antes/);
});



function jpegWithTables() {
  const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 3, 0, 2, 1, 1, 0x11, 0];
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0, ...Array(64).fill(1)];
  const dht = (descriptor) => [0xff, 0xc4, 0x00, 0x14, descriptor, 1, ...Array(15).fill(0), 0];
  const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0];
  return Buffer.from([0xff, 0xd8, ...dqt, ...dht(0), ...dht(0x10), ...sof, ...sos, 0x3f, 0xff, 0xd9]);
}

test("JPEG scan parser reads quantization, Huffman tables, and SOS selectors", () => {
  const info = parseJpegScanInfo(jpegWithTables());
  assert.equal(info.frame.width, 2);
  assert.equal(info.quantizationTables.length, 1);
  assert.equal(info.quantizationTables[0].values.length, 64);
  assert.equal(info.quantizationTables[0].values[0], 1);
  assert.deepEqual(info.huffmanTables.map(table => table.tableClass), ["dc", "ac"]);
  assert.deepEqual(info.components, [{ componentId: 1, dcTable: 0, acTable: 0 }]);
  assert.equal(info.spectralStart, 0);
  assert.equal(info.spectralEnd, 63);
  assert.equal(info.entropyDataOffset, jpegWithTables().length - 3);
  assert.equal(info.restartInterval, 0);
  const entropy = new JpegEntropyBitReader(jpegWithTables(), info.entropyDataOffset);
  assert.equal(entropy.readBit(), 0);
});

test("JPEG scan parser rejects malformed quantization tables", () => {
  const data = jpegWithTables();
  const dqtValueOffset = 2 + 5;
  data[dqtValueOffset] = 0;
  assert.throws(() => parseJpegScanInfo(data), /cero/);
});

test("JPEG scan parser rejects oversubscribed Huffman tables", () => {
  const data = jpegWithTables();
  const dhtCountsOffset = 2 + 69 + 5;
  data[dhtCountsOffset] = 3;
  assert.throws(() => parseJpegScanInfo(data), /sobreasignada/);
});

test("JPEG scan parser rejects SOS components absent from the frame", () => {
  const data = jpegWithTables();
  data[data.length - 8] = 9;
  assert.throws(() => parseJpegScanInfo(data), /Selector de componente/);
});


test("JPEG canonical Huffman lookup decodes short canonical codes", () => {
  const table = buildJpegHuffmanLookup({
    tableClass: "dc",
    tableId: 0,
    codeCounts: [1, 1, ...Array(14).fill(0)],
    symbols: [7, 9]
  });
  const bits = [0];
  let position = 0;
  assert.equal(decodeJpegHuffmanSymbol(table, () => bits[position++]), 7);
  position = 0;
  bits[0] = 1;
  bits[1] = 0;
  assert.equal(decodeJpegHuffmanSymbol(table, () => bits[position++]), 9);
});

test("JPEG canonical Huffman lookup rejects all-ones codes and truncated paths", () => {
  assert.throws(() => buildJpegHuffmanLookup({
    tableClass: "ac", tableId: 0,
    codeCounts: [2, ...Array(15).fill(0)], symbols: [0, 1]
  }), /reservado/);
  const table = buildJpegHuffmanLookup({
    tableClass: "ac", tableId: 0,
    codeCounts: [1, ...Array(15).fill(0)], symbols: [0]
  });
  assert.throws(() => decodeJpegHuffmanSymbol(table, () => 1), /no definido/);
});

test("JPEG Huffman lookup rejects symbol-count mismatches", () => {
  assert.throws(() => buildJpegHuffmanLookup({
    tableClass: "dc", tableId: 0,
    codeCounts: [1, ...Array(15).fill(0)], symbols: []
  }), /dimensiones/);
});


test("JPEG entropy reader handles ordinary bytes and FF00 byte stuffing", () => {
  const reader = new JpegEntropyBitReader(Buffer.from([0xa5, 0xff, 0x00, 0x7e]), 0);
  assert.equal(reader.readBits(8), 0xa5);
  assert.equal(reader.readBits(8), 0xff);
  assert.equal(reader.readBits(8), 0x7e);
});

test("JPEG entropy reader consumes the expected restart marker and byte-aligns", () => {
  const reader = new JpegEntropyBitReader(Buffer.from([0x7f, 0xff, 0xd3, 0x55]), 0);
  assert.equal(reader.readBit(), 0);
  reader.readRestartMarker(3);
  assert.equal(reader.readBits(8), 0x55);
});

test("JPEG entropy reader rejects unexpected markers, truncation, and wrong restart sequence", () => {
  assert.throws(() => {
    const reader = new JpegEntropyBitReader(Buffer.from([0x7e, 0xff, 0xd0]), 0);
    reader.readBit();
    reader.readRestartMarker(0);
  }, /relleno JPEG/);

  assert.throws(() => new JpegEntropyBitReader(Buffer.from([0xff, 0xd9]), 0).readBit(), /Marcador JPEG inesperado/);
  assert.throws(() => new JpegEntropyBitReader(Buffer.from([]), 0).readBit(), /truncado/);
  assert.throws(() => new JpegEntropyBitReader(Buffer.from([0xff, 0xd1]), 0).readRestartMarker(0), /inesperado/);
  assert.throws(() => new JpegEntropyBitReader(Buffer.from([0xff]), 0).readBit(), /truncado/);
});

test("JPEG signed magnitude extension follows RECEIVE category rules", () => {
  assert.equal(extendJpegMagnitude(0, 0), 0);
  assert.equal(extendJpegMagnitude(0, 1), -1);
  assert.equal(extendJpegMagnitude(1, 1), 1);
  assert.equal(extendJpegMagnitude(3, 3), -4);
  assert.equal(extendJpegMagnitude(7, 3), 7);
  assert.throws(() => extendJpegMagnitude(4, 2), /fuera de rango/);
});


test("JPEG baseline block decoder reconstructs DC differences and AC run-size values", () => {
  const dc = buildJpegHuffmanLookup({
    tableClass: "dc", tableId: 0,
    codeCounts: [1, ...Array(15).fill(0)], symbols: [1]
  });
  const ac = buildJpegHuffmanLookup({
    tableClass: "ac", tableId: 0,
    codeCounts: [1, 1, ...Array(14).fill(0)], symbols: [0x01, 0x00]
  });
  const reader = new JpegEntropyBitReader(Buffer.from([0x48]), 0);
  const block = decodeJpegBaselineBlock(reader, dc, ac, 0);
  assert.equal(block.dcPredictor, 1);
  assert.equal(block.coefficientsInZigZagOrder[0], 1);
  assert.equal(block.coefficientsInZigZagOrder[1], -1);
  assert.equal(block.coefficientsInZigZagOrder.slice(2).every(value => value === 0), true);
});

test("JPEG baseline block decoder rejects wrong table classes and invalid AC categories", () => {
  const dc = buildJpegHuffmanLookup({
    tableClass: "dc", tableId: 0,
    codeCounts: [1, ...Array(15).fill(0)], symbols: [0]
  });
  const ac = buildJpegHuffmanLookup({
    tableClass: "ac", tableId: 0,
    codeCounts: [1, ...Array(15).fill(0)], symbols: [0x0f]
  });
  const reader = new JpegEntropyBitReader(Buffer.from([0x00]), 0);
  assert.throws(() => decodeJpegBaselineBlock(reader, ac, ac, 0), /tabla DC/);
  const reader2 = new JpegEntropyBitReader(Buffer.from([0x00]), 0);
  assert.throws(() => decodeJpegBaselineBlock(reader2, dc, ac, 0), /Categoría AC/);
});


test("JPEG dequantization maps zigzag coefficients into natural 8x8 order", () => {
  const coefficients = Array(64).fill(0);
  const quantizers = Array(64).fill(1);
  coefficients[2] = 3;
  quantizers[2] = 7;
  const natural = dequantizeJpegBlock(coefficients, quantizers);
  assert.equal(natural[JPEG_ZIGZAG_TO_NATURAL[2]], 21);
  assert.equal(natural[1], 0);
  assert.equal(natural.length, 64);
});

test("JPEG IDCT reconstructs constant blocks from DC and applies sample clipping", () => {
  const dc = Array(64).fill(0);
  dc[0] = 80;
  const samples = inverseJpegDctBlock(dc);
  assert.deepEqual(samples, Array(64).fill(138));
  dc[0] = 4096;
  assert.deepEqual(inverseJpegDctBlock(dc), Array(64).fill(255));
  dc[0] = -4096;
  assert.deepEqual(inverseJpegDctBlock(dc), Array(64).fill(0));
});

test("JPEG block reconstruction combines DQT and IDCT and supports 12-bit output", () => {
  const coefficients = Array(64).fill(0);
  const quantizers = Array(64).fill(1);
  coefficients[0] = 8;
  quantizers[0] = 2;
  assert.deepEqual(reconstructJpegBaselineBlock(coefficients, quantizers), Array(64).fill(130));
  const samples12 = inverseJpegDctBlock(Array(64).fill(0), 12);
  assert.deepEqual(samples12, Array(64).fill(2048));
});

test("JPEG dequantization and IDCT reject malformed blocks and quantizers", () => {
  assert.throws(() => dequantizeJpegBlock([1], Array(64).fill(1)), /64 enteros/);
  const quantizers = Array(64).fill(1);
  quantizers[4] = 0;
  assert.throws(() => dequantizeJpegBlock(Array(64).fill(0), quantizers), /DQT/);
  assert.throws(() => inverseJpegDctBlock(Array(63).fill(0)), /64 enteros/);
});


test("JPEG baseline block decoder applies ZRL without overrunning the 63 AC positions", () => {
  const dc = buildJpegHuffmanLookup({
    tableClass: "dc", tableId: 0,
    codeCounts: [1, ...Array(15).fill(0)], symbols: [0]
  });
  const ac = buildJpegHuffmanLookup({
    tableClass: "ac", tableId: 0,
    codeCounts: [1, 1, ...Array(14).fill(0)], symbols: [0xf0, 0x00]
  });
  const block = decodeJpegBaselineBlock(new JpegEntropyBitReader(Buffer.from([0x08]), 0), dc, ac, 0);
  assert.equal(block.coefficientsInZigZagOrder.length, 64);
  assert.equal(block.coefficientsInZigZagOrder.every(value => value === 0), true);
});

test("JPEG IDCT output remains within the selected sample precision", () => {
  const coefficients = Array(64).fill(0);
  coefficients[1] = 1000;
  const samples8 = inverseJpegDctBlock(coefficients, 8);
  const samples12 = inverseJpegDctBlock(coefficients, 12);
  assert.equal(samples8.every(value => value >= 0 && value <= 255), true);
  assert.equal(samples12.every(value => value >= 0 && value <= 4095), true);
});


test("JPEG baseline component preparation resolves its DQT and DC/AC Huffman tables", () => {
  const scan = parseJpegScanInfo(jpegWithTables());
  const prepared = prepareJpegBaselineComponent(scan, 1);
  assert.equal(prepared.componentId, 1);
  assert.equal(prepared.quantizationValuesInZigZagOrder.length, 64);
  assert.equal(prepared.dcTable.tableClass, "dc");
  assert.equal(prepared.acTable.tableClass, "ac");
});

test("JPEG baseline component preparation rejects out-of-range DC and illegal AC symbols", () => {
  const scan = parseJpegScanInfo(jpegWithTables());
  const invalidDc = {
    ...scan,
    huffmanTables: scan.huffmanTables.map(table =>
      table.tableClass === "dc" ? { ...table, symbols: [12] } : table
    )
  };
  assert.throws(() => prepareJpegBaselineComponent(invalidDc, 1), /DC contiene categorías/);

  const invalidAc = {
    ...scan,
    huffmanTables: scan.huffmanTables.map(table =>
      table.tableClass === "ac" ? { ...table, symbols: [0x10] } : table
    )
  };
  assert.throws(() => prepareJpegBaselineComponent(invalidAc, 1), /AC contiene símbolos/);
});

test("JPEG baseline component preparation rejects missing components and progressive scans", () => {
  const scan = parseJpegScanInfo(jpegWithTables());
  assert.throws(() => prepareJpegBaselineComponent(scan, 9), /no pertenece/);
  const progressive = { ...scan, frame: { ...scan.frame, frameMarker: 0xc2 } };
  assert.throws(() => prepareJpegBaselineComponent(progressive, 1), /baseline/);
});


test("JPEG baseline component pipeline decodes coefficients through IDCT samples", () => {
  const scan = parseJpegScanInfo(jpegWithTables());
  const tables = prepareJpegBaselineComponent(scan, 1);
  const result = decodeAndReconstructJpegBaselineBlock(
    new JpegEntropyBitReader(Buffer.from([0x00]), 0),
    tables,
    0
  );
  assert.equal(result.dcPredictor, 0);
  assert.deepEqual(result.samples, Array(64).fill(128));
});


test("JPEG YCbCr conversion maps neutral chroma to grayscale RGB", () => {
  assert.deepEqual(convertJpegYCbCrToRgb(128, 128, 128), {
    red: 128, green: 128, blue: 128
  });
  assert.deepEqual(convertJpegYCbCrToRgb(2048, 2048, 2048, 12), {
    red: 2048, green: 2048, blue: 2048
  });
});

test("JPEG YCbCr conversion applies chroma and clips output to precision", () => {
  const red = convertJpegYCbCrToRgb(128, 128, 255);
  assert.equal(red.red, 255);
  assert.equal(red.green, 37);
  assert.equal(red.blue, 128);
  const blue = convertJpegYCbCrToRgb(128, 255, 128);
  assert.equal(blue.red, 128);
  assert.equal(blue.green, 84);
  assert.equal(blue.blue, 255);
  assert.throws(() => convertJpegYCbCrToRgb(256, 128, 128), /fuera del rango/);
});


test("JPEG MCU geometry calculates 4:2:0 component planes and padded block grids", () => {
  const frame = parseJpegFrameInfo(jpegFrame(0xc0, 33, 17, 3));
  const layout = calculateJpegMcuLayout(frame);
  assert.equal(layout.mcuColumns, 3);
  assert.equal(layout.mcuRows, 2);
  assert.equal(layout.totalMcus, 6);
  assert.deepEqual(
    layout.components.map(component => [component.width, component.height, component.blockColumns, component.blockRows]),
    [[33, 17, 6, 4], [17, 9, 3, 2], [17, 9, 3, 2]]
  );
});

test("JPEG component plane assembly writes 8x8 blocks and clips MCU padding", () => {
  const layout = calculateJpegMcuLayout(parseJpegFrameInfo(jpegFrame(0xc0, 9, 9, 1)));
  const plane = createJpegComponentPlane(layout.components[0]);
  writeJpegBlockToPlane(plane, 0, 0, Array(64).fill(31));
  writeJpegBlockToPlane(plane, 1, 0, Array(64).fill(63));
  writeJpegBlockToPlane(plane, 0, 1, Array(64).fill(95));
  writeJpegBlockToPlane(plane, 1, 1, Array(64).fill(127));
  assert.equal(plane.data.length, 81);
  assert.equal(plane.data[0], 31);
  assert.equal(plane.data[8], 63);
  assert.equal(plane.data[8 * 9], 95);
  assert.equal(plane.data[8 * 9 + 8], 127);
  assert.throws(() => writeJpegBlockToPlane(plane, 2, 0, Array(64).fill(1)), /Posición/);
});

test("JPEG nearest-neighbor upsampling expands 4:2:0 chroma to frame dimensions", () => {
  const layout = calculateJpegMcuLayout(parseJpegFrameInfo(jpegFrame(0xc0, 32, 16, 3)));
  const chromaLayout = layout.components[1];
  const chroma = createJpegComponentPlane(chromaLayout);
  chroma.data.fill(100);
  chroma.data[0] = 10;
  chroma.data[1] = 20;
  const expanded = upsampleJpegComponentPlane(
    chroma, 1, 1, 2, 2, layout.frameWidth, layout.frameHeight
  );
  assert.equal(expanded.length, 512);
  assert.equal(expanded[0], 10);
  assert.equal(expanded[2], 20);
  assert.equal(expanded[expanded.length - 1], 100);
  assert.throws(() => upsampleJpegComponentPlane(chroma, 1, 1, 2, 2, 1000, 1000, 100), /inválidos/);
});


test("JPEG MCU layout accepts legal sampling ratios that are not integer divisors", () => {
  const parsed = parseJpegFrameInfo(jpegFrame(0xc0, 31, 16, 3));
  const frame = {
    ...parsed,
    samplingFactors: [
      { horizontal: 3, vertical: 1, quantizationTable: 0 },
      { horizontal: 2, vertical: 1, quantizationTable: 1 },
      { horizontal: 1, vertical: 1, quantizationTable: 1 }
    ]
  };
  const layout = calculateJpegMcuLayout(frame);
  assert.equal(layout.maximumHorizontalSampling, 3);
  assert.equal(layout.components[1].width, 21);
  assert.equal(layout.mcuColumns, 2);
});


test("JPEG RGB renderer composes grayscale component planes into interleaved RGB", () => {
  const frame = parseJpegFrameInfo(jpegFrame(0xc0, 9, 7, 1));
  const layout = calculateJpegMcuLayout(frame);
  const plane = createJpegComponentPlane(layout.components[0]);
  plane.data.fill(73);
  const rgb = renderJpegRgbImage(frame, [plane], "gray");
  assert.equal(rgb.length, 9 * 7 * 3);
  assert.deepEqual(Array.from(rgb.slice(0, 6)), [73, 73, 73, 73, 73, 73]);
});

test("JPEG RGB renderer upsamples chroma planes and composes neutral YCbCr", () => {
  const frame = parseJpegFrameInfo(jpegFrame(0xc0, 32, 16, 3));
  const layout = calculateJpegMcuLayout(frame);
  const planes = layout.components.map(component => {
    const plane = createJpegComponentPlane(component);
    plane.data.fill(128);
    return plane;
  });
  const rgb = renderJpegRgbImage(frame, planes, "ycbcr");
  assert.equal(rgb.length, 32 * 16 * 3);
  assert.deepEqual(Array.from(rgb.slice(0, 3)), [128, 128, 128]);
  assert.deepEqual(Array.from(rgb.slice(-3)), [128, 128, 128]);
  assert.throws(() => renderJpegRgbImage(frame, planes.slice(0, 2), "ycbcr"), /componentes/);
});


function jpegInterleavedWithRestart() {
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0, ...Array(64).fill(1)];
  const dht = descriptor => [0xff, 0xc4, 0x00, 0x14, descriptor, 1, ...Array(15).fill(0), 0];
  const sof = [
    0xff, 0xc0, 0x00, 0x11, 8, 0, 16, 0, 17, 3,
    1, 0x22, 0, 2, 0x11, 0, 3, 0x11, 0
  ];
  const dri = [0xff, 0xdd, 0x00, 0x04, 0x00, 0x01];
  const sos = [0xff, 0xda, 0x00, 0x0c, 3,
    1, 0, 2, 0, 3, 0, 0, 63, 0];
  return Buffer.from([
    0xff, 0xd8, ...dqt, ...dht(0), ...dht(0x10), ...sof, ...dri, ...sos,
    0x00, 0x0f, 0xff, 0xd0, 0x00, 0x0f, 0xff, 0xd9
  ]);
}

test("JPEG baseline single-component scan reconstructs its complete component plane", () => {
  const data = jpegWithTables();
  const scan = parseJpegScanInfo(data);
  const decoded = decodeJpegBaselineScan(data, scan);
  assert.equal(decoded.mcusDecoded, 1);
  assert.equal(decoded.blocksDecoded, 1);
  assert.equal(decoded.planes.length, 1);
  assert.deepEqual(Array.from(decoded.planes[0].data), Array(6).fill(128));
  assert.equal(data[decoded.nextMarkerOffset], 0xff);
  assert.equal(data[decoded.nextMarkerOffset + 1], 0xd9);
});

test("JPEG baseline interleaved scan traverses 4:2:0 MCUs and restart intervals", () => {
  const data = jpegInterleavedWithRestart();
  const scan = parseJpegScanInfo(data);
  assert.equal(scan.restartInterval, 1);
  const decoded = decodeJpegBaselineScan(data, scan);
  assert.equal(decoded.mcusDecoded, 2);
  assert.equal(decoded.blocksDecoded, 12);
  assert.deepEqual(decoded.planes.map(plane => [plane.width, plane.height]), [[17, 16], [9, 8], [9, 8]]);
  const rgb = renderJpegRgbImage(scan.frame, decoded.planes, "ycbcr");
  assert.equal(rgb.length, 17 * 16 * 3);
  assert.deepEqual(Array.from(rgb.slice(0, 3)), [128, 128, 128]);
  assert.deepEqual(Array.from(rgb.slice(-3)), [128, 128, 128]);
  assert.equal(data[decoded.nextMarkerOffset], 0xff);
  assert.equal(data[decoded.nextMarkerOffset + 1], 0xd9);
});


test("JPEG geometry and component plane allocation reject invalid and oversized dimensions", () => {
  const frame = parseJpegFrameInfo(jpegFrame());
  assert.throws(() => calculateJpegMcuLayout({ ...frame, width: 65536 }), /Geometría/);
  const layout = calculateJpegMcuLayout(frame);
  assert.throws(() => createJpegComponentPlane({
    ...layout.components[0], paddedWidth: 1
  }), /presupuesto/);
});


function jpegBaselineThreeComponentScans() {
  const dqt = [0xff, 0xdb, 0x00, 0x43, 0, ...Array(64).fill(1)];
  const dht = descriptor => [0xff, 0xc4, 0x00, 0x14, descriptor, 1, ...Array(15).fill(0), 0];
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, 0, 3, 0, 2, 3,
    1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0];
  const scans = [1, 2, 3].flatMap(component => [
    0xff, 0xda, 0x00, 0x08, 1, component, 0, 0, 63, 0, 0x3f
  ]);
  return Buffer.from([0xff, 0xd8, ...dqt, ...dht(0), ...dht(0x10), ...sof, ...scans, 0xff, 0xd9]);
}

test("JPEG parser indexes separate baseline SOS scans and carries table state forward", () => {
  const data = jpegBaselineThreeComponentScans();
  const scans = parseJpegScansInfo(data);
  assert.equal(scans.length, 3);
  assert.deepEqual(scans.map(scan => scan.components[0].componentId), [1, 2, 3]);
  assert.ok(scans.every(scan => scan.quantizationTables.length === 1 && scan.huffmanTables.length === 2));
  assert.equal(parseJpegScanInfo(data, 2).components[0].componentId, 3);
  assert.throws(() => parseJpegScanInfo(data, 3), /terminó antes/);
});

test("JPEG scan sequence marker search skips stuffed bytes and restart markers", () => {
  const data = jpegBaselineThreeComponentScans();
  const scans = parseJpegScansInfo(data);
  const withEntropyMarkers = Buffer.concat([
    data.subarray(0, scans[0].entropyDataOffset),
    Buffer.from([0xff, 0x00, 0xff, 0xd0]),
    data.subarray(scans[0].entropyDataOffset)
  ]);
  assert.equal(parseJpegScansInfo(withEntropyMarkers).length, 3);
  const truncated = data.subarray(0, scans[0].entropyDataOffset + 1);
  assert.throws(() => parseJpegScansInfo(truncated), /no se encontró marcador/);
});
