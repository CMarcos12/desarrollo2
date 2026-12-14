import test from "node:test";
import assert from "node:assert/strict";
import { buildSrgbProfile } from "../dist/icc.js";
import { Clut, IccProfile, ColorTransform } from "../dist/icc-profile.js";

function grayProfile() {
  const wtpt = Buffer.alloc(20);
  wtpt.write("XYZ ", 0, "latin1");
  wtpt.writeInt32BE(Math.round(0.9642 * 65536), 8);
  wtpt.writeInt32BE(65536, 12);
  wtpt.writeInt32BE(Math.round(0.8249 * 65536), 16);

  const curve = Buffer.alloc(14);
  curve.write("curv", 0, "latin1");
  curve.writeUInt32BE(1, 8);
  curve.writeUInt16BE(563, 12); // gamma 2.1992

  const tableEnd = 132 + 2 * 12;
  const profile = Buffer.alloc(tableEnd + wtpt.length + curve.length);
  profile.writeUInt32BE(profile.length, 0);
  profile.writeUInt32BE(0x02100000, 8);
  profile.write("mntr", 12, "latin1");
  profile.write("GRAY", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  profile.writeInt32BE(Math.round(0.9642 * 65536), 68);
  profile.writeInt32BE(65536, 72);
  profile.writeInt32BE(Math.round(0.8249 * 65536), 76);
  profile.writeUInt32BE(2, 128);

  profile.write("wtpt", 132, "latin1");
  profile.writeUInt32BE(tableEnd, 136);
  profile.writeUInt32BE(wtpt.length, 140);
  wtpt.copy(profile, tableEnd);

  const curveOffset = tableEnd + wtpt.length;
  profile.write("kTRC", 144, "latin1");
  profile.writeUInt32BE(curveOffset, 148);
  profile.writeUInt32BE(curve.length, 152);
  curve.copy(profile, curveOffset);
  return profile;
}

test("valida curvas ICC paramétricas y rechaza TRC no monótonas", () => {
  const validCurves = [
    [0, [2.2]],
    [1, [2.4, 1 / 1.055, 0.055 / 1.055]],
    [2, [2.4, 1, 0, 0.1]],
    [3, [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045]],
    [4, [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045, 0, 0]],
  ];
  for (const [type, params] of validCurves) {
    const profile = new IccProfile(grayProfileWithParametricCurve(type, params));
    const xyz = profile.toXyz([0.5], "relative");
    assert.ok(xyz.every(Number.isFinite));
  }

  assert.throws(
    () => new IccProfile(grayProfileWithParametricCurve(0, [0])),
    /gamma\/a no válidos/i,
  );
  assert.throws(
    () => new IccProfile(grayProfileWithParametricCurve(1, [2.2, 0, 0])),
    /gamma\/a no válidos/i,
  );
  assert.throws(
    () => new IccProfile(grayProfileWithParametricCurve(3, [2.2, 1, 0, 0.5, 2])),
    /umbral d fuera/i,
  );
  assert.throws(
    () => new IccProfile(grayProfileWithParametricCurve(1, [32767, 32767, 0])),
    /no finita o no monótona/i,
  );
});

function grayProfileWithSampledCurve(values) {
  const base = grayProfile();
  const curve = Buffer.alloc(12 + values.length * 2);
  curve.write("curv", 0, "latin1");
  curve.writeUInt32BE(values.length, 8);
  values.forEach((value, i) => curve.writeUInt16BE(value, 12 + i * 2));
  const curveOffset = base.length - 14;
  const out = Buffer.concat([base.subarray(0, curveOffset), curve]);
  out.writeUInt32BE(out.length, 0);
  out.writeUInt32BE(curve.length, 152);
  return out;
}

test("rechaza TRC ICC muestreadas no monótonas y gamma cero", () => {
  assert.throws(
    () => new IccProfile(grayProfileWithSampledCurve([0, 50000, 40000])),
    /tabla de transferencia no monótona/i,
  );
  const zeroGamma = grayProfile();
  zeroGamma.writeUInt16BE(0, 188);
  assert.throws(() => new IccProfile(zeroGamma), /gamma debe ser positivo/i);
});

test("conserva una instantánea del perfil aunque el buffer original cambie", () => {
  const original = grayProfile();
  const parsed = new IccProfile(original);
  const expected = parsed.toXyz([0.5], "relative");
  assert.notEqual(parsed.buf, original);
  original.fill(0);
  assert.deepEqual(parsed.toXyz([0.5], "relative"), expected);
});

test("convierte ICC gris a RGB y RGB a ICC gris", () => {
  const gray = new IccProfile(grayProfile());
  const rgb = new IccProfile(buildSrgbProfile());
  const grayToRgb = new ColorTransform(gray, rgb, { blackPointCompensation: false });
  const rgbToGray = new ColorTransform(rgb, gray, { blackPointCompensation: false });

  const rgbValue = grayToRgb.convertColor([0.5]);
  assert.equal(rgbValue.length, 3);
  assert.ok(rgbValue.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
  assert.ok(Math.abs(rgbValue[0] - rgbValue[1]) < 0.02);
  assert.ok(Math.abs(rgbValue[1] - rgbValue[2]) < 0.02);

  const grayValue = rgbToGray.convertColor([0.5, 0.5, 0.5]);
  assert.equal(grayValue.length, 1);
  assert.ok(grayValue[0] > 0.45 && grayValue[0] < 0.55);

  const rgbBytes = grayToRgb.convertBytes(Uint8Array.from([0, 128, 255]));
  assert.equal(rgbBytes.length, 9);
  assert.ok(rgbBytes[0] < rgbBytes[3] && rgbBytes[3] < rgbBytes[6]);
  const grayBytes = rgbToGray.convertBytes(Uint8Array.from([0, 0, 0, 128, 128, 128, 255, 255, 255]));
  assert.equal(grayBytes.length, 3);
  assert.ok(grayBytes[0] < grayBytes[1] && grayBytes[1] < grayBytes[2]);
});

function grayProfileWithParametricCurve(type, params) {
  const base = grayProfile();
  const curveOffset = base.length - 14;
  const curve = Buffer.alloc(12 + params.length * 4);
  curve.write("para", 0, "latin1");
  curve.writeUInt16BE(type, 8);
  params.forEach((value, i) => curve.writeInt32BE(Math.round(value * 65536), 12 + i * 4));
  const out = Buffer.concat([base.subarray(0, curveOffset), curve]);
  out.writeUInt32BE(out.length, 0);
  out.writeUInt32BE(curve.length, 152);
  return out;
}

test("rechaza buffers ICC con longitud declarada o tabla de etiquetas inválidas", () => {
  const tooLarge = grayProfile();
  tooLarge.writeUInt32BE(tooLarge.length + 1, 0);
  assert.throws(() => new IccProfile(tooLarge), /tamaño declarado/i);

  const tooManyTags = grayProfile();
  tooManyTags.writeUInt32BE(0xffffffff, 128);
  assert.throws(() => new IccProfile(tooManyTags), /tabla de etiquetas/i);

  const badOffset = grayProfile();
  badOffset.writeUInt32BE(badOffset.length + 20, 136);
  assert.throws(() => new IccProfile(badOffset), /fuera de los límites/i);


  const misaligned = grayProfile();
  misaligned.writeUInt32BE(177, 148);
  assert.throws(() => new IccProfile(misaligned), /alineación/i);

  const overlapping = grayProfile();
  overlapping.writeUInt32BE(160, 148);
  assert.throws(() => new IccProfile(overlapping), /solapa/i);

  const truncatedCurve = grayProfile();
  truncatedCurve.writeUInt32BE(8, 152);
  assert.throws(() => new IccProfile(truncatedCurve), /curva ICC truncada/i);
});

test("rechaza buffers de píxeles que no contienen píxeles completos", () => {
  const gray = new IccProfile(grayProfile());
  const rgb = new IccProfile(buildSrgbProfile());
  const transform = new ColorTransform(rgb, gray, { blackPointCompensation: false });
  assert.throws(() => transform.convertBytes(Uint8Array.from([0, 1])), /múltiplos/i);
  assert.throws(() => transform.convertColor([]), /componentes ICC/i);
});

test("valida dimensiones, componentes e intención en conversiones ICC directas", () => {
  const gray = new IccProfile(grayProfile());
  const rgb = new IccProfile(buildSrgbProfile());
  assert.throws(() => rgb.toXyz([0.5], "relative"), /3 componentes ICC/i);
  assert.throws(() => rgb.toXyz([0.5, Number.NaN, 0.5], "relative"), /componentes ICC finitos/i);
  assert.throws(() => rgb.toXyz([0.5, 0.5, 0.5], "invalid"), /intención de renderizado ICC no válida/i);
  assert.throws(() => gray.fromXyz([0.5, 0.5], "relative"), /tres componentes XYZ finitos/i);
  assert.throws(() => gray.fromXyz([0.5, Number.POSITIVE_INFINITY, 0.5], "relative"), /XYZ finitos/i);
  assert.throws(() => gray.fromXyz([0.5, 0.5, 0.5], "invalid"), /intención de renderizado ICC no válida/i);

  const below = rgb.toXyz([-1, 0.5, 2], "relative");
  const clamped = rgb.toXyz([0, 0.5, 1], "relative");
  assert.ok(below.every((v, i) => Math.abs(v - clamped[i]) < 1e-9));
});

function grayProfileWithXyzMft2() {
  const base = grayProfile();
  const wtpt = base.subarray(156, 176);
  const curve = base.subarray(176, 190);
  const mft = Buffer.alloc(80);
  mft.write("mft2", 0, "latin1");
  mft[8] = 1; mft[9] = 3; mft[10] = 2;
  for (let i = 0; i < 9; i++) mft.writeInt32BE(i % 4 === 0 ? 65536 : 0, 12 + i * 4);
  mft.writeUInt16BE(2, 48); mft.writeUInt16BE(2, 50);
  mft.writeUInt16BE(0, 52); mft.writeUInt16BE(65535, 54);
  const clut = [0, 0, 0, 31627, 32768, 27005];
  clut.forEach((v, i) => mft.writeUInt16BE(v, 56 + i * 2));
  for (let c = 0; c < 3; c++) {
    mft.writeUInt16BE(0, 68 + c * 4);
    mft.writeUInt16BE(65535, 70 + c * 4);
  }

  const tableEnd = 132 + 3 * 12;
  const wtptOffset = tableEnd, curveOffset = wtptOffset + wtpt.length;
  const mftOffset = Math.ceil((curveOffset + curve.length) / 4) * 4;
  const out = Buffer.alloc(mftOffset + mft.length);
  base.copy(out, 0, 0, 128);
  out.writeUInt32BE(out.length, 0);
  out.writeUInt32BE(3, 128);
  out.write("wtpt", 132, "latin1");
  out.writeUInt32BE(wtptOffset, 136); out.writeUInt32BE(wtpt.length, 140);
  out.write("kTRC", 144, "latin1");
  out.writeUInt32BE(curveOffset, 148); out.writeUInt32BE(curve.length, 152);
  out.write("A2B0", 156, "latin1");
  out.writeUInt32BE(mftOffset, 160); out.writeUInt32BE(mft.length, 164);
  wtpt.copy(out, wtptOffset); curve.copy(out, curveOffset); mft.copy(out, mftOffset);
  return out;
}

test("interpola CLUT ICC de uno y dos canales", () => {
  const one = new Clut([2], 1, Float32Array.from([0, 1]));
  const oneOut = new Float64Array(1);
  one.eval([0.25], oneOut);
  assert.ok(Math.abs(oneOut[0] - 0.25) < 1e-6);

  const two = new Clut([2, 2], 1, Float32Array.from([0, 1, 1, 2]));
  const twoOut = new Float64Array(1);
  two.eval([0.25, 0.75], twoOut);
  assert.ok(Math.abs(twoOut[0] - 1) < 1e-6);
});

test("interpola CLUT de cuatro dimensiones sin mutar su cuadrícula", () => {
  const clut = Clut.fromFunction(2, 4, 1, (input, output) => {
    output[0] = input.reduce((sum, value) => sum + value, 0) / 4;
  });
  const originalGrid = clut.grid;
  const out = new Float64Array(1);
  clut.eval([0.25, 0.5, 0.75, 1], out);
  assert.ok(Math.abs(out[0] - 0.625) < 1e-6);
  clut.eval([1, 0, 1, 0], out);
  assert.ok(Math.abs(out[0] - 0.5) < 1e-6);
  assert.equal(clut.grid, originalGrid);
  assert.deepEqual(clut.grid, [2, 2, 2, 2]);
});

test("valida datos y buffers públicos de CLUT antes de interpolar", () => {
  assert.throws(() => new Clut([2], 1, Float32Array.from([0, Number.NaN])), /valores finitos/i);
  assert.throws(() => new Clut([2], 1, Float32Array.from([0, Number.POSITIVE_INFINITY])), /valores finitos/i);

  const clut = new Clut([2, 2], 1, Float32Array.from([0, 1, 1, 2]));
  assert.throws(() => clut.eval([0.5], new Float64Array(1)), /componentes de entrada/i);
  assert.throws(() => clut.eval([0.5, Number.NaN], new Float64Array(1)), /no finito/i);
  assert.throws(() => clut.eval([0.5, 0.5], new Float64Array(0)), /buffer de salida/i);
  const out = new Float64Array(1);
  clut.eval([-1, 2], out);
  assert.ok(Math.abs(out[0] - 1) < 1e-6);
});

test("limita la generación de CLUT ICC y exige que fn rellene todos los canales", () => {
  const identity = Clut.fromFunction(2, 2, 2, (input, output) => {
    output[0] = input[0];
    output[1] = input[1];
  });
  const result = new Float64Array(2);
  identity.eval([0.25, 0.75], result);
  assert.ok(Math.abs(result[0] - 0.25) < 1e-6);
  assert.ok(Math.abs(result[1] - 0.75) < 1e-6);

  assert.throws(() => Clut.fromFunction(1, 3, 3, () => {}), /resolución/i);
  assert.throws(() => Clut.fromFunction(2, 0, 3, () => {}), /canales de entrada/i);
  assert.throws(() => Clut.fromFunction(2, 3, 0, () => {}), /canales de salida/i);
  assert.throws(() => Clut.fromFunction(2, 3, 3, null), /fn debe ser una función/i);
  assert.throws(() => Clut.fromFunction(255, 4, 4, () => {}), /64 MiB/i);
  assert.throws(
    () => Clut.fromFunction(2, 1, 2, (_input, output) => { output[0] = 1; }),
    /valor finito para el canal 1/i,
  );
  assert.throws(
    () => Clut.fromFunction(2, 1, 1, (_input, output) => { output[0] = Number.NaN; }),
    /valor finito para el canal 0/i,
  );
});

test("rechaza curvas muestreadas no monótonas dentro de LUT mft2", () => {
  const badInput = grayProfileWithXyzMft2();
  const inputLutOffset = badInput.readUInt32BE(160);
  badInput.writeUInt16BE(50000, inputLutOffset + 52);
  badInput.writeUInt16BE(1000, inputLutOffset + 54);
  assert.throws(
    () => new IccProfile(badInput).toXyz([0.5], "relative"),
    /tabla de transferencia no monótona/i,
  );

  const badOutput = grayProfileWithXyzMft2();
  const outputLutOffset = badOutput.readUInt32BE(160);
  badOutput.writeUInt16BE(60000, outputLutOffset + 68);
  badOutput.writeUInt16BE(1000, outputLutOffset + 70);
  assert.throws(
    () => new IccProfile(badOutput).toXyz([0.5], "relative"),
    /tabla de transferencia no monótona/i,
  );
});

test("interpreta LUT ICC mft2 con PCS XYZ y origen gris", () => {
  const profile = new IccProfile(grayProfileWithXyzMft2());
  const xyz = profile.toXyz([0.5], "relative");
  assert.ok(Math.abs(xyz[0] - 0.4821) < 0.002);
  assert.ok(Math.abs(xyz[1] - 0.5) < 0.002);
  assert.ok(Math.abs(xyz[2] - 0.41245) < 0.002);
});

function grayProfileWithXyzMba() {
  const base = grayProfile();
  const wtpt = base.subarray(156, 176);
  const curve = base.subarray(176, 190);
  const mba = Buffer.alloc(68);
  mba.write("mBA ", 0, "latin1");
  mba[8] = 3; mba[9] = 1;
  mba.writeUInt32BE(32, 24); // CLUT offset relative to mBA tag
  mba[32] = 2; mba[33] = 2; mba[34] = 2;
  mba[48] = 2; // 16-bit CLUT values
  [0, 0, 65535, 65535, 0, 0, 65535, 65535].forEach((v, i) => mba.writeUInt16BE(v, 52 + i * 2));

  const tableEnd = 132 + 3 * 12;
  const wtptOffset = tableEnd, curveOffset = wtptOffset + wtpt.length;
  const mbaOffset = Math.ceil((curveOffset + curve.length) / 4) * 4;
  const out = Buffer.alloc(mbaOffset + mba.length);
  base.copy(out, 0, 0, 128);
  out.writeUInt32BE(out.length, 0);
  out.writeUInt32BE(3, 128);
  out.write("wtpt", 132, "latin1");
  out.writeUInt32BE(wtptOffset, 136); out.writeUInt32BE(wtpt.length, 140);
  out.write("kTRC", 144, "latin1");
  out.writeUInt32BE(curveOffset, 148); out.writeUInt32BE(curve.length, 152);
  out.write("B2A0", 156, "latin1");
  out.writeUInt32BE(mbaOffset, 160); out.writeUInt32BE(mba.length, 164);
  wtpt.copy(out, wtptOffset); curve.copy(out, curveOffset); mba.copy(out, mbaOffset);
  return out;
}

test("rechaza secciones ICC mAB/mBA con desplazamientos duplicados", () => {
  const malformed = grayProfileWithXyzMba();
  const tagOffset = malformed.readUInt32BE(160);
  malformed.writeUInt32BE(32, tagOffset + 12); // offB duplica offC
  assert.throws(
    () => new IccProfile(malformed).fromXyz([0.4, 0.5, 0.3], "relative"),
    /desplazamientos de secciones inválidos o duplicados/i,
  );
});

test("interpreta LUT ICC mBA de tres canales PCS a escala de grises", () => {
  const profile = new IccProfile(grayProfileWithXyzMba());
  const dark = profile.fromXyz([0.1, 0.2, 0.1], "relative");
  const light = profile.fromXyz([0.8, 1.6, 0.8], "relative");
  assert.equal(dark.length, 1);
  assert.equal(light.length, 1);
  assert.ok(dark[0] < light[0]);
});

test("rechaza una LUT ICC cuyo CLUT excede el tamaño declarado de su etiqueta", () => {
  const malformed = grayProfileWithXyzMft2();
  malformed.writeUInt32BE(60, 164); // etiqueta A2B0 demasiado corta para su CLUT y curvas
  const profile = new IccProfile(malformed);
  assert.throws(() => profile.toXyz([0.5], "relative"), /truncad|límites/i);
});

function grayProfileWithDescriptionTag(tag) {
  const base = grayProfile();
  const tableEnd = 132 + 3 * 12;
  const wtptOffset = tableEnd;
  const curveOffset = wtptOffset + 20;
  const descOffset = Math.ceil((curveOffset + 14) / 4) * 4;
  const out = Buffer.alloc(descOffset + tag.length);
  base.copy(out, 0, 0, 128);
  out.writeUInt32BE(out.length, 0);
  out.writeUInt32BE(3, 128);
  out.write("wtpt", 132, "latin1");
  out.writeUInt32BE(wtptOffset, 136); out.writeUInt32BE(20, 140);
  out.write("kTRC", 144, "latin1");
  out.writeUInt32BE(curveOffset, 148); out.writeUInt32BE(14, 152);
  out.write("desc", 156, "latin1");
  out.writeUInt32BE(descOffset, 160); out.writeUInt32BE(tag.length, 164);
  base.copy(out, wtptOffset, 156, 176);
  base.copy(out, curveOffset, 176, 190);
  tag.copy(out, descOffset);
  return out;
}

test("limita la descripción ICC al tamaño de su propia etiqueta", () => {
  const desc = Buffer.alloc(12);
  desc.write("desc", 0, "latin1");
  desc.writeUInt32BE(0xffffffff, 8);
  assert.equal(new IccProfile(grayProfileWithDescriptionTag(desc)).description(), "");
});

test("valida registros y rangos UTF-16 de etiquetas ICC mluc", () => {
  const malformed = Buffer.alloc(28);
  malformed.write("mluc", 0, "latin1");
  malformed.writeUInt32BE(1, 8);
  malformed.writeUInt32BE(12, 12);
  malformed.writeUInt32BE(8, 20);
  malformed.writeUInt32BE(27, 24);
  assert.equal(new IccProfile(grayProfileWithDescriptionTag(malformed)).description(), "");

  const valid = Buffer.alloc(40);
  valid.write("mluc", 0, "latin1");
  valid.writeUInt32BE(1, 8);
  valid.writeUInt32BE(12, 12);
  valid.writeUInt32BE(12, 20);
  valid.writeUInt32BE(28, 24);
  Buffer.from("Prueba", "utf16le").swap16().copy(valid, 28);
  assert.equal(new IccProfile(grayProfileWithDescriptionTag(valid)).description(), "Prueba");
});
