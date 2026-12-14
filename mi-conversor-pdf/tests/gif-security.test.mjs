import test from "node:test";
import assert from "node:assert/strict";
import { decodeGif } from "../dist/gif.js";

function transparentGif() {
  const header = Buffer.from("GIF89a", "latin1");
  const logical = Buffer.from([1, 0, 1, 0, 0x80, 0, 0]);
  const palette = Buffer.from([0, 0, 0, 255, 255, 255]);
  const control = Buffer.from([0x21, 0xf9, 4, 1, 0, 0, 0, 0]);
  const image = Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0]);
  const lzw = Buffer.from([2, 2, 0x44, 0x01, 0, 0x3b]);
  return Buffer.concat([header, logical, palette, control, image, lzw]);
}

test("decodifica GIF transparente de un píxel", () => {
  const image = decodeGif(transparentGif());
  assert.equal(image.width, 1);
  assert.equal(image.height, 1);
  assert.equal(image.alpha?.[0], 0);
});

test("rechaza GIF con dimensiones excesivas y bloques truncados", () => {
  const huge = transparentGif();
  huge.writeUInt16LE(0xffff, 6);
  huge.writeUInt16LE(0xffff, 8);
  assert.throws(() => decodeGif(huge), /dimensiones|grande/i);

  const truncated = transparentGif().subarray(0, transparentGif().length - 2);
  assert.throws(() => decodeGif(truncated), /truncado|fuera de los límites|sin imágenes/i);
});
