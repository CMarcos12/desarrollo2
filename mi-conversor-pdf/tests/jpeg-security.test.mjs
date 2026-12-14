import test from "node:test";
import assert from "node:assert/strict";
import { jpegInfo } from "../dist/jpeg.js";

function jpegHeader({ width = 1, height = 1, components = 1 } = {}) {
  const sof = Buffer.alloc(6 + components * 3);
  sof[0] = 8;
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  sof[5] = components;
  for (let i = 0; i < components; i++) {
    sof[6 + i * 3] = i + 1;
    sof[7 + i * 3] = 0x11;
    sof[8 + i * 3] = 0;
  }
  const segmentLength = sof.length + 2;
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xc0, segmentLength >> 8, segmentLength & 255]);
  return Buffer.concat([head, sof, Buffer.from([0xff, 0xd9])]);
}

test("lee dimensiones y componentes de una cabecera JPEG válida", () => {
  const info = jpegInfo(jpegHeader({ width: 320, height: 240, components: 3 }));
  assert.equal(info.width, 320);
  assert.equal(info.height, 240);
  assert.equal(info.components, 3);
});

test("rechaza segmentos JPEG truncados y dimensiones excesivas", () => {
  const truncated = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0xff, 0xff]);
  assert.throws(() => jpegInfo(truncated), /segmento fuera de los límites/i);

  const huge = jpegHeader();
  huge.writeUInt16BE(0xffff, 7);
  huge.writeUInt16BE(0xffff, 9);
  assert.throws(() => jpegInfo(huge), /dimensiones|grande/i);

  assert.throws(() => jpegInfo(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), /sin cabecera SOF/i);
});
