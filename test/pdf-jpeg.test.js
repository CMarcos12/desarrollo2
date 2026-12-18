import test from "node:test";
import assert from "node:assert/strict";
import { parseJpegFrameInfo } from "../dist/pdf-jpeg.js";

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
  precision[10] = 16;
  assert.throws(() => parseJpegFrameInfo(precision), /precisión/);
});

test("JPEG parser requires SOF before SOS or EOI", () => {
  assert.throws(() => parseJpegFrameInfo(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2])), /SOS antes/);
  assert.throws(() => parseJpegFrameInfo(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), /EOI antes/);
});
