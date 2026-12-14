import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodePng } from "../dist/png.js";
import { decodeBmp } from "../dist/bmp.js";
import { decodeGif } from "../dist/gif.js";
import { decodeJpeg, jpegInfo } from "../dist/jpeg.js";
import { IccProfile } from "../dist/icc-profile.js";
import { scriptOf } from "../dist/shape.js";

const fixture = (name) => readFileSync(new URL(`../pruebas/img/${name}`, import.meta.url));

test("decodifica PNG entrelazado y PNG con alfa reales del proyecto", () => {
  for (const name of ["entrelazado.png", "alfa.png"]) {
    const image = decodePng(fixture(name));
    assert.ok(image.width > 0 && image.height > 0, name);
    assert.ok(image.data.length > 0, name);
  }
});

test("decodifica BMP y GIF reales del proyecto", () => {
  const bmp = decodeBmp(fixture("foto.bmp"));
  const gif = decodeGif(fixture("paleta.gif"));
  assert.ok(bmp.width > 0 && bmp.height > 0);
  assert.ok(gif.width > 0 && gif.height > 0);
});

test("decodifica JPEG baseline, progresivo, gris, RGB y CMYK reales", () => {
  for (const name of ["adobe.jpg", "cmyk_fogra.jpg", "gris.jpg", "prog.jpg", "srgb.jpg"]) {
    const image = decodeJpeg(fixture(name));
    assert.ok(image.width > 0 && image.height > 0, name);
    assert.ok([1, 3, 4].includes(image.components), name);
    assert.ok(image.data.length > 0, name);
  }
});

test("analiza el perfil ICC RGB y el ICC opcional del JPEG CMYK", () => {
  const profile = IccProfile.parse(fixture("adobe_test.icc"));
  assert.equal(profile.space, "RGB ");
  const cmykJpeg = jpegInfo(fixture("cmyk_fogra.jpg"));
  assert.equal(cmykJpeg.components, 4);
  if (cmykJpeg.icc) {
    const cmykProfile = IccProfile.parse(cmykJpeg.icc);
    assert.equal(cmykProfile.space, "CMYK");
    const xyz = cmykProfile.toXyz([0, 0, 0, 0], "relative");
    assert.ok(xyz.every(Number.isFinite));
    if (cmykProfile.hasLut("B2A")) {
      const device = cmykProfile.fromXyz([0.9642, 1, 0.8249], "relative");
      assert.equal(device.length, 4);
      assert.ok(device.every(Number.isFinite));
    }
  }
});

test("clasifica danda y doble danda como puntuación devanagari", () => {
  assert.equal(scriptOf("।"), "devanagari");
  assert.equal(scriptOf("॥"), "devanagari");
});
