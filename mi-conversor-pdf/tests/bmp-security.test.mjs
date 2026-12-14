import test from "node:test";
import assert from "node:assert/strict";
import { decodeBmp } from "../dist/bmp.js";

function bmp24() {
  const b = Buffer.alloc(58);
  b.write("BM", 0, "latin1");
  b.writeUInt32LE(b.length, 2);
  b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14);
  b.writeInt32LE(1, 18); b.writeInt32LE(1, 22);
  b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  b.writeUInt32LE(0, 30); b.writeUInt32LE(4, 34);
  b[54] = 0; b[55] = 0; b[56] = 255;
  return b;
}

test("decodifica BMP 24 bits de un píxel", () => {
  const image = decodeBmp(bmp24());
  assert.equal(image.width, 1);
  assert.equal(image.height, 1);
  assert.deepEqual([...image.data], [255, 0, 0]);
});

test("rechaza BMP con dimensiones excesivas o píxeles truncados", () => {
  const huge = bmp24();
  huge.writeInt32LE(0x7fffffff, 18);
  assert.throws(() => decodeBmp(huge), /demasiado grande|límites/i);

  const truncated = bmp24().subarray(0, 56);
  assert.throws(() => decodeBmp(truncated), /BMP|truncado/i);
});
