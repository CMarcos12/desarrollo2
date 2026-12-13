import test from "node:test";
import assert from "node:assert/strict";
import { FontCatalog } from "../dist/fontcatalog.js";

const catalog = new FontCatalog();
const cffFont = catalog.fallbackFor("han", "zh-CN", "regular").find((font) => font.ttf.isCff);

test("CFF subset preserves used glyph programs and blanks unused programs", {
  skip: !cffFont && "No se encontró una fuente CFF para caracteres Han en este sistema",
}, () => {
  const font = cffFont.ttf;
  const glyph = font.glyphId(0x6f22);
  assert.ok(glyph > 0, "la fuente CFF debe contener el carácter de prueba");

  const internals = font.cff;
  assert.ok(internals && Array.isArray(internals.csOffsets));
  const { csStart, csOffsets } = internals;
  const usedStart = csStart + csOffsets[glyph];
  const usedEnd = csStart + csOffsets[glyph + 1];
  assert.ok(usedEnd > usedStart, "el glifo utilizado debe tener un charstring");

  const original = Buffer.from(font.table("CFF "));
  const subset = font.subsetCff(new Set([glyph]));
  assert.equal(subset.length, original.length);
  assert.deepEqual(subset.subarray(usedStart, usedEnd), original.subarray(usedStart, usedEnd));

  const unused = csOffsets.findIndex((offset, index) =>
    index > 0 && index < font.numGlyphs && index !== glyph &&
    csOffsets[index + 1] > offset);
  assert.ok(unused > 0, "la fuente debe contener al menos un glifo no utilizado");
  const unusedStart = csStart + csOffsets[unused];
  const unusedEnd = csStart + csOffsets[unused + 1];
  assert.equal(subset[unusedStart], 0x0e, "el charstring no usado debe convertirse en endchar");
  assert.ok(subset.subarray(unusedStart + 1, unusedEnd).every((byte) => byte === 0));
});
