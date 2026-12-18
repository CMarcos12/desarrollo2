import test from "node:test";
import assert from "node:assert/strict";
import { decodeBmp } from "../dist/bmp.js";

function makeBmp(imageSize) {
  const bmp = Buffer.alloc(58);
  bmp.write("BM", 0, "ascii");
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(1, 18);
  bmp.writeInt32LE(1, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  bmp.writeUInt32LE(0, 30); // BI_RGB
  bmp.writeUInt32LE(imageSize, 34);
  bmp.writeUInt32LE(2835, 38);
  bmp.writeUInt32LE(2835, 42);
  // One BGR pixel followed by one padding byte.
  bmp.set([0x30, 0x20, 0x10, 0], 54);
  return bmp;
}

test("BMP accepts zero or a complete biSizeImage for uncompressed pixels", () => {
  assert.equal(decodeBmp(makeBmp(0)).width, 1);
  assert.equal(decodeBmp(makeBmp(4)).height, 1);
});

test("BMP rejects non-zero biSizeImage smaller than padded pixel rows", () => {
  assert.throws(
    () => decodeBmp(makeBmp(3)),
    /biSizeImage es menor que el tamaño real/,
  );
});
