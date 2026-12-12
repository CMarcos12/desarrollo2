import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { decodePng, pngInfo } from "../dist/png.js";

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, body, Buffer.alloc(4)]);
}

function png({ width = 1, height = 1, depth = 8, colorType = 2, interlace = 0, raw = Buffer.from([0, 255, 0, 0]), trns = null } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth; ihdr[9] = colorType; ihdr[12] = interlace;
  return Buffer.concat([signature, chunk("IHDR", ihdr), ...(trns ? [chunk("tRNS", trns)] : []), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("decodifica PNG RGB mínimo y conserva dimensiones", () => {
  const image = decodePng(png());
  assert.equal(image.width, 1);
  assert.equal(image.height, 1);
  assert.deepEqual([...image.data], [255, 0, 0]);
  assert.equal(image.alpha, null);
  assert.deepEqual(pngInfo(png()), { width: 1, height: 1, icc: null, dpi: null });
});

test("decodifica PNG Adam7 de un píxel", () => {
  const image = decodePng(png({ interlace: 1 }));
  assert.deepEqual([...image.data], [255, 0, 0]);
});

test("rechaza dimensiones excesivas, chunks truncados y filtros inválidos", () => {
  const huge = png();
  huge.writeUInt32BE(0xffffffff, 16);
  assert.throws(() => decodePng(huge), /dimensiones|píxeles/i);

  const truncated = png();
  truncated.writeUInt32BE(0xffffffff, 33);
  assert.throws(() => decodePng(truncated), /fuera de los límites/i);

  const badFilter = png({ raw: Buffer.from([5, 255, 0, 0]) });
  assert.throws(() => decodePng(badFilter), /filtro de fila/i);
});

test("limita la salida de descompresión de IDAT", () => {
  const bomb = png({ raw: Buffer.alloc(100_000, 1) });
  assert.throws(() => decodePng(bomb), /IDAT inválido|tamaño/i);
});

test("conserva la transparencia tRNS de PNG gris y RGB", () => {
  const gray = decodePng(png({
    colorType: 0,
    raw: Buffer.from([0, 10]),
    trns: Buffer.from([0, 10]),
  }));
  assert.deepEqual([...gray.data], [10]);
  assert.deepEqual([...gray.alpha], [0]);

  const rgb = decodePng(png({
    colorType: 2,
    raw: Buffer.from([0, 10, 20, 30]),
    trns: Buffer.from([0, 10, 0, 20, 0, 30]),
  }));
  assert.deepEqual([...rgb.data], [10, 20, 30]);
  assert.deepEqual([...rgb.alpha], [0]);
});
