import test from "node:test";
import assert from "node:assert/strict";
import { decodeGif } from "../dist/gif.js";

const transparentGif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAkQBADs=", "base64");

test("decodifica GIF transparente de un píxel", () => {
  const image = decodeGif(transparentGif);
  assert.equal(image.width, 1);
  assert.equal(image.height, 1);
  assert.equal(image.alpha?.[0], 0);
});

test("rechaza GIF con dimensiones excesivas y bloques truncados", () => {
  const huge = Buffer.from(transparentGif);
  huge.writeUInt16LE(0xffff, 6);
  huge.writeUInt16LE(0xffff, 8);
  assert.throws(() => decodeGif(huge), /dimensiones|grande/i);

  const truncated = Buffer.from(transparentGif.subarray(0, transparentGif.length - 2));
  assert.throws(() => decodeGif(truncated), /truncado|fuera de los límites|sin imágenes/i);
});
