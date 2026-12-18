import test from "node:test";
import assert from "node:assert/strict";
import { Clut, ColorTransform, IccProfile } from "../dist/icc-profile.js";

test("CLUT: constructor valida dimensiones, longitud y muestras normalizadas", () => {
  assert.doesNotThrow(() => new Clut([2, 2], 1, new Float32Array([0, 0.25, 0.5, 1])));
  const sparseGrid = new Array(2);
  assert.throws(() => new Clut(sparseGrid, 1, new Float32Array(1)), /dimensiones de rejilla/);
  for (const grid of [[], [1], [34], [2, 2, 2, 2, 2], [2.5]]) {
    assert.throws(() => new Clut(grid, 1, new Float32Array(1)), /CLUT ICC/);
  }
  assert.throws(() => new Clut([2], 0, new Float32Array(2)), /canales de salida/);
  assert.throws(() => new Clut([2], 5, new Float32Array(10)), /canales de salida/);
  assert.throws(() => new Clut([2], 1, new Float32Array(1)), /longitud incoherente/);
  assert.throws(() => new Clut([2], 1, new Float32Array(1024)), /longitud incoherente/);
  assert.throws(() => new Clut([2], 1, [0, 1]), /longitud incoherente/);
  assert.throws(() => new Clut([2], 1, new Float32Array([0, NaN])), /finitos/);
  assert.throws(() => new Clut([2], 1, new Float32Array([0, Infinity])), /finitos/);
  assert.throws(() => new Clut([2], 1, new Float32Array([-0.01, 1])), /rango normalizado/);
  assert.throws(() => new Clut([2], 1, new Float32Array([0, 1.01])), /rango normalizado/);
});

test("CLUT: rechaza buffers sobredimensionados antes de copiarlos", () => {
  // A tiny grid requires exactly two samples. The oversized caller-owned buffer
  // must be rejected by its length before the constructor makes a defensive copy.
  const oversized = new Float32Array(1_000_000);
  assert.throws(
    () => new Clut([2], 1, oversized),
    /longitud incoherente/,
  );
});

test("CLUT: valida longitud y finitud de entradas/salidas antes de escribir", () => {
  const clut = new Clut([2, 2], 1, new Float32Array([0, 0.25, 0.5, 1]));
  const output = new Float64Array([0.125]);
  for (const input of [[0.5], [0.5, 0.5, 0.5], [NaN, 0.5], [Infinity, 0.5]]) {
    assert.throws(() => clut.eval(input, output), /Entrada CLUT ICC/);
    assert.equal(output[0], 0.125);
  }
  assert.throws(() => clut.eval([0.5, 0.5], new Float64Array(0)), /Salida CLUT ICC/);
  assert.equal(clut.eval([0.5, 0.5], output), undefined);
  assert.ok(Math.abs(output[0] - 0.4375) < 1e-7);
});

test("CLUT: interpolación de cuatro dimensiones no muta la rejilla compartida", () => {
  const clut = Clut.fromFunction(2, 4, 1, (input, output) => {
    output[0] = input[0];
  });
  const result = new Float64Array(1);
  for (const value of [0, 0.125, 0.5, 0.875, 1]) {
    clut.eval([value, 0.2, 0.7, 0.9], result);
    assert.ok(Math.abs(result[0] - value) < 1e-6);
    assert.deepEqual(clut.grid, [2, 2, 2, 2]);
  }
});

test("CLUT: 4D multilinear interpolation preserves every channel and boundary", () => {
  const clut = Clut.fromFunction(3, 4, 2, (input, output) => {
    const [a, b, c, d] = input;
    output[0] = (a + 2 * b + 3 * c + 4 * d) / 10;
    output[1] = (4 * a + 3 * b + 2 * c + d) / 10;
  });
  const result = new Float64Array(2);
  for (const input of [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0.125, 0.375, 0.625, 0.875],
    [0.9, 0.1, 0.4, 0.7],
  ]) {
    clut.eval(input, result);
    const expected0 = (input[0] + 2 * input[1] + 3 * input[2] + 4 * input[3]) / 10;
    const expected1 = (4 * input[0] + 3 * input[1] + 2 * input[2] + input[3]) / 10;
    assert.ok(Math.abs(result[0] - expected0) < 1e-6);
    assert.ok(Math.abs(result[1] - expected1) < 1e-6);
  }
});

test("CLUT: 4D anisotropic grids preserve channel strides and clamp endpoints", () => {
  const grid = [2, 3, 4, 5];
  const outCh = 2;
  const data = new Float32Array(grid.reduce((n, size) => n * size, outCh));
  let offset = 0;
  for (let a = 0; a < grid[0]; a++) {
    for (let b = 0; b < grid[1]; b++) {
      for (let c = 0; c < grid[2]; c++) {
        for (let d = 0; d < grid[3]; d++) {
          const input = [a / (grid[0] - 1), b / (grid[1] - 1), c / (grid[2] - 1), d / (grid[3] - 1)];
          data[offset++] = (input[0] + 2 * input[1] + 3 * input[2] + 4 * input[3]) / 10;
          data[offset++] = (4 * input[0] + 3 * input[1] + 2 * input[2] + input[3]) / 10;
        }
      }
    }
  }
  const clut = new Clut(grid, outCh, data);
  const result = new Float64Array(outCh);
  for (const input of [
    [0.17, 0.29, 0.43, 0.61],
    [0.91, 0.08, 0.72, 0.36],
    [-1, 0, 1, 2],
    [2, 1, 0, -1],
  ]) {
    clut.eval(input, result);
    const clamped = input.map((value) => Math.min(1, Math.max(0, value)));
    const expected0 = (clamped[0] + 2 * clamped[1] + 3 * clamped[2] + 4 * clamped[3]) / 10;
    const expected1 = (4 * clamped[0] + 3 * clamped[1] + 2 * clamped[2] + clamped[3]) / 10;
    assert.ok(Math.abs(result[0] - expected0) < 1e-6);
    assert.ok(Math.abs(result[1] - expected1) < 1e-6);
  }
});



test("CLUT: 4D multilinear interpolation preserves nonlinear cross-channel interactions", () => {
  const clut = Clut.fromFunction(2, 4, 2, (input, output) => {
    const [c, m, y, k] = input;
    output[0] = c * m * y * k;
    output[1] = (c * m + y * k) / 2;
  });
  const result = new Float64Array(2);
  for (const input of [
    [0.2, 0.3, 0.4, 0.5],
    [0.75, 0.125, 0.875, 0.625],
    [0.91, 0.08, 0.72, 0.36],
  ]) {
    clut.eval(input, result);
    assert.ok(Math.abs(result[0] - input.reduce((product, value) => product * value, 1)) < 1e-7);
    assert.ok(Math.abs(result[1] - (input[0] * input[1] + input[2] * input[3]) / 2) < 1e-7);
  }
});

test("CLUT: copia los buffers de entrada para evitar mutaciones externas", () => {
  const grid = [2, 2];
  const samples = new Float32Array([0, 0.25, 0.5, 1]);
  const clut = new Clut(grid, 1, samples);
  grid[0] = 33;
  samples.fill(0.75);
  assert.deepEqual(clut.grid, [2, 2]);
  assert.equal(Object.isFrozen(clut.grid), true);
  assert.throws(() => { clut.grid[0] = 33; }, TypeError);
  assert.deepEqual(clut.grid, [2, 2]);
  assert.deepEqual(Array.from(clut.data), [0, 0.25, 0.5, 1]);
  const output = new Float64Array(1);
  clut.eval([0.5, 0.5], output);
  assert.ok(Math.abs(output[0] - 0.4375) < 1e-7);
});

test("CLUT: el getter data devuelve una copia defensiva", () => {
  const clut = new Clut([2, 2], 1, new Float32Array([0, 0.25, 0.5, 1]));
  const exposed = clut.data;
  exposed.fill(0);
  assert.deepEqual(Array.from(clut.data), [0, 0.25, 0.5, 1]);
  const output = new Float64Array(1);
  clut.eval([0.5, 0.5], output);
  assert.ok(Math.abs(output[0] - 0.4375) < 1e-7);
});

test("CLUT: muestreo funcional limita la rejilla y rechaza salidas no finitas o fuera de rango", () => {
  const identity = Clut.fromFunction(2, 2, 2, (input, output) => {
    output[0] = input[0];
    output[1] = input[1];
  });
  const result = new Float64Array(2);
  identity.eval([0.25, 0.75], result);
  assert.ok(Math.abs(result[0] - 0.25) < 1e-6);
  assert.ok(Math.abs(result[1] - 0.75) < 1e-6);
  for (const args of [
    [1, 1, 1], [34, 1, 1], [2, 0, 1], [2, 5, 1], [2, 1, 0], [2, 1, 5], [2.5, 1, 1],
  ]) {
    assert.throws(() => Clut.fromFunction(args[0], args[1], args[2], () => {}), /CLUT ICC/);
  }
  assert.throws(() => Clut.fromFunction(2, 1, 1, () => { throw new Error("callback"); }), /callback/);
  assert.throws(() => Clut.fromFunction(2, 1, 1, (_input, output) => { output[0] = NaN; }), /finitos/);
  assert.throws(() => Clut.fromFunction(2, 1, 1, (_input, output) => { output[0] = 2; }), /rango normalizado/);
  assert.throws(() => Clut.fromFunction(2, 1, 2, (_input, output) => { output[0] = 0.5; }), /finitos/);
});


function mABIdentityWithMatrix(isBtoA, shareIndividualCurves = false) {
  // In the shared case M aliases the full B set, A[0] and A[1]
  // alias B[1] and B[2] exactly, and A[2] is stored independently.
  const tag = Buffer.alloc(shareIndividualCurves ? 128 : 116);
  tag.write(isBtoA ? "mBA " : "mAB ", 0, "latin1");
  tag[8] = 3;
  tag[9] = 3;
  tag.writeUInt32BE(80, 12); // B curves
  tag.writeUInt32BE(32, 16); // 3x3 matrix plus three offsets
  tag.writeUInt32BE(shareIndividualCurves ? 80 : 0, 20); // M curves may alias B exactly
  tag.writeUInt32BE(0, 24);  // CLUT
  tag.writeUInt32BE(shareIndividualCurves ? 92 : 80, 28); // A curves alias individual B records
  const matrix = [1,0,0, 0,1,0, 0,0,1, 0.1,0.05,0.025];
  matrix.forEach((value, index) => tag.writeInt32BE(Math.round(value * 65536), 32 + index * 4));
  for (const offset of [80, 92, 104, ...(shareIndividualCurves ? [116] : [])]) {
    tag.write("curv", offset, "latin1");
    tag.writeUInt32BE(0, offset + 8); // identity curve
  }
  return tag;
}

function profileWithMabMbaTags() {
  const a2b = mABIdentityWithMatrix(false);
  const b2a = mABIdentityWithMatrix(true);
  const a2bOffset = 156;
  const b2aOffset = a2bOffset + a2b.length;
  const profile = Buffer.alloc(b2aOffset + b2a.length);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("RGB ", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(2, 128);
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(a2bOffset, 136);
  profile.writeUInt32BE(a2b.length, 140);
  profile.write("B2A0", 144, "latin1");
  profile.writeUInt32BE(b2aOffset, 148);
  profile.writeUInt32BE(b2a.length, 152);
  a2b.copy(profile, a2bOffset);
  b2a.copy(profile, b2aOffset);
  return profile;
}


function mABClut(inCh, outCh, isBtoA) {
  const cells = 2 ** inCh;
  const tag = Buffer.alloc(52 + cells * outCh * 2);
  tag.write(isBtoA ? "mBA " : "mAB ", 0, "latin1");
  tag[8] = inCh;
  tag[9] = outCh;
  tag.writeUInt32BE(32, 24);
  for (let dimension = 0; dimension < inCh; dimension++) tag[32 + dimension] = 2;
  tag[48] = 2;
  let position = 52;
  for (let cell = 0; cell < cells; cell++) {
    const coordinates = new Array(inCh);
    let remainder = cell;
    for (let dimension = inCh - 1; dimension >= 0; dimension--) {
      coordinates[dimension] = remainder % 2;
      remainder = Math.floor(remainder / 2);
    }
    const values = outCh === 3
      ? coordinates.slice(0, 3)
      : [coordinates[0], coordinates[1], coordinates[2], coordinates[0]];
    for (const value of values) {
      tag.writeUInt16BE(Math.round(value * 65535), position);
      position += 2;
    }
  }
  return tag;
}

function profileWithCmykMabCluts() {
  const a2b = mABClut(4, 3, false);
  const b2a = mABClut(3, 4, true);
  const a2bOffset = 156;
  const b2aOffset = a2bOffset + a2b.length;
  const profile = Buffer.alloc(b2aOffset + b2a.length);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("prtr", 12, "latin1");
  profile.write("CMYK", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(2, 128);
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(a2bOffset, 136);
  profile.writeUInt32BE(a2b.length, 140);
  profile.write("B2A0", 144, "latin1");
  profile.writeUInt32BE(b2aOffset, 148);
  profile.writeUInt32BE(b2a.length, 152);
  a2b.copy(profile, a2bOffset);
  b2a.copy(profile, b2aOffset);
  return profile;
}


function buildMbaBMatrixOrderProfile() {
  const tag = Buffer.alloc(32 + 48 + 48 + 48 + 148 + 48);
  tag.write("mBA ", 0, "latin1");
  tag[8] = 3;
  tag[9] = 3;
  const bOffset = 32;
  const matrixOffset = bOffset + 48;
  const mOffset = matrixOffset + 48;
  const clutOffset = mOffset + 48;
  const aOffset = clutOffset + 148;
  tag.writeUInt32BE(bOffset, 12);
  tag.writeUInt32BE(matrixOffset, 16);
  tag.writeUInt32BE(mOffset, 20);
  tag.writeUInt32BE(clutOffset, 24);
  tag.writeUInt32BE(aOffset, 28);

  const writeCurves = (offset, halfFirstChannel) => {
    for (let channel = 0; channel < 3; channel++) {
      const position = offset + channel * 16;
      tag.write("curv", position, "latin1");
      tag.writeUInt32BE(2, position + 8);
      tag.writeUInt16BE(0, position + 12);
      tag.writeUInt16BE(halfFirstChannel && channel === 0 ? 32768 : 65535, position + 14);
    }
  };
  writeCurves(bOffset, true);
  writeCurves(mOffset, false);
  writeCurves(aOffset, false);

  // B-curve channel 0 halves 0.8 to 0.4; the following matrix
  // doubles it to 0.8. If matrix and B curves are reversed, clipping
  // makes the result 0.5 instead. Other channels are identity.
  const matrix = [2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  matrix.forEach((value, index) =>
    tag.writeInt32BE(Math.round(value * 65536), matrixOffset + index * 4),
  );

  for (let dimension = 0; dimension < 3; dimension++) tag[clutOffset + dimension] = 2;
  tag[clutOffset + 16] = 2;
  let sampleOffset = clutOffset + 20;
  for (let cell = 0; cell < 8; cell++) {
    const x = (cell >> 2) & 1;
    const y = (cell >> 1) & 1;
    const z = cell & 1;
    for (const value of [x, y, z]) {
      tag.writeUInt16BE(value ? 65535 : 0, sampleOffset);
      sampleOffset += 2;
    }
  }

  const profile = Buffer.alloc(156 + tag.length);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("RGB ", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(1, 128);
  profile.write("B2A0", 132, "latin1");
  profile.writeUInt32BE(156, 136);
  profile.writeUInt32BE(tag.length, 140);
  tag.copy(profile, 156);
  return profile;
}

test("ICC mBA: aplica curvas B antes de la matriz y no invierte la secuencia", () => {
  const profile = IccProfile.parse(buildMbaBMatrixOrderProfile());
  const scale = 65535 / 32768;
  const xyz = [0.8 * scale, 0.25 * scale, 0.75 * scale];
  const device = profile.fromXyz(xyz, "relative");
  const expected = [0.8, 0.25, 0.75];
  device.forEach((value, channel) =>
    assert.ok(Math.abs(value - expected[channel]) < 0.0002,
      `mBA B-curves/matrix order channel ${channel}: ${value} != ${expected[channel]}`),
  );
});

test("ICC mAB/mBA: aplica curvas compartidas y matriz afín en ambas direcciones", () => {
  const profile = IccProfile.parse(profileWithMabMbaTags());
  const xyz = profile.toXyz([0.2, 0.4, 0.6], "relative");
  const scale = 65535 / 32768;
  const expectedXyz = [0.3 * scale, 0.45 * scale, 0.625 * scale];
  xyz.forEach((value, index) => assert.ok(Math.abs(value - expectedXyz[index]) < 0.0001));

  const device = profile.fromXyz(xyz, "relative");
  const expectedDevice = [0.4, 0.5, 0.65];
  device.forEach((value, index) => assert.ok(Math.abs(value - expectedDevice[index]) < 0.0001));
});

test("ICC mAB/mBA: permite alias exactos de curvas individuales entre conjuntos", () => {
  for (const isBtoA of [false, true]) {
    const tag = mABIdentityWithMatrix(isBtoA, true);
    const profileBytes = profileWithMabMbaTags();
    const profileTagOffset = profileBytes.readUInt32BE(isBtoA ? 148 : 136);
    // Replace only the selected LUT tag with the variant whose A curves
    // reuse two individual B-curve records at exact boundaries.
    const selectedSizeField = isBtoA ? 152 : 140;
    const selectedOldSize = profileBytes.readUInt32BE(selectedSizeField);
    const delta = tag.length - selectedOldSize;
    const rebuilt = Buffer.alloc(profileBytes.length + delta);
    profileBytes.copy(rebuilt, 0, 0, profileTagOffset);
    tag.copy(rebuilt, profileTagOffset);
    profileBytes.copy(rebuilt, profileTagOffset + tag.length, profileTagOffset + selectedOldSize);
    rebuilt.writeUInt32BE(rebuilt.length, 0);
    rebuilt.writeUInt32BE(tag.length, selectedSizeField);
    if (!isBtoA) rebuilt.writeUInt32BE(profileTagOffset + tag.length, 148);
    const profile = IccProfile.parse(rebuilt);
    const xyz = profile.toXyz([0.2, 0.4, 0.6], "relative");
    const scale = 65535 / 32768;
    const expectedXyz = [0.3 * scale, 0.45 * scale, 0.625 * scale];
    xyz.forEach((value, index) => assert.ok(Math.abs(value - expectedXyz[index]) < 0.0001));
    const device = profile.fromXyz(xyz, "relative");
    device.forEach((value, index) => assert.ok(Math.abs(value - [0.4, 0.5, 0.65][index]) < 0.0001));
  }
});

test("ICC mAB: limita la salida de la matriz a [0,1] antes de las curvas B", () => {
  const profileBytes = profileWithMabMbaTags();
  const a2bOffset = profileBytes.readUInt32BE(136);
  const matrix = [2, 0, 0, 0, 2, 0, 0, 0, 2, -0.5, -1, 0.5];
  matrix.forEach((value, index) =>
    profileBytes.writeInt32BE(Math.round(value * 65536), a2bOffset + 32 + index * 4),
  );
  const profile = IccProfile.parse(profileBytes);
  const xyz = profile.toXyz([0.2, 0.4, 0.6], "relative");
  const scale = 65535 / 32768;
  const expected = [0, 0, scale];
  xyz.forEach((value, index) =>
    assert.ok(Math.abs(value - expected[index]) < 0.0001,
      `matrix channel ${index} must be clipped before B curves: ${value} != ${expected[index]}`),
  );
});

test("ICC mAB/mBA: rechaza offsets que comienzan dentro del payload de una curva", () => {
  const malformed = profileWithMabMbaTags();
  const a2bOffset = malformed.readUInt32BE(136);
  malformed.writeUInt32BE(84, a2bOffset + 28); // A curves start inside the second B curve
  const profile = IccProfile.parse(malformed);
  assert.throws(() => profile.toXyz([0.2, 0.4, 0.6], "relative"), /Curva ICC desconocida/);
});



function profileWithAsymmetricCmykMabClut(grid) {
  const inputChannels = 4, outputChannels = 3;
  const cells = grid.reduce((product, size) => product * size, 1);
  const tag = Buffer.alloc(52 + cells * outputChannels * 2);
  tag.write("mAB ", 0, "latin1");
  tag[8] = inputChannels;
  tag[9] = outputChannels;
  tag.writeUInt32BE(32, 24);
  grid.forEach((size, index) => { tag[32 + index] = size; });
  tag[48] = 2;
  let position = 52;
  for (let cell = 0; cell < cells; cell++) {
    const coordinates = new Array(inputChannels);
    let remainder = cell;
    for (let dimension = inputChannels - 1; dimension >= 0; dimension--) {
      coordinates[dimension] = (remainder % grid[dimension]) / (grid[dimension] - 1);
      remainder = Math.floor(remainder / grid[dimension]);
    }
    const [c, m, y, k] = coordinates;
    const outputs = [
      0.05 + 0.20 * c + 0.10 * m + 0.05 * y + 0.10 * k,
      0.10 + 0.05 * c + 0.20 * m + 0.10 * y + 0.05 * k,
      0.15 + 0.10 * c + 0.05 * m + 0.20 * y + 0.10 * k,
    ];
    for (const value of outputs) {
      tag.writeUInt16BE(Math.round(value * 65535), position);
      position += 2;
    }
  }
  const tagOffset = 144;
  const profile = Buffer.alloc(tagOffset + tag.length);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("CMYK", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(1, 128);
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tag.length, 140);
  tag.copy(profile, tagOffset);
  return profile;
}

test("ICC transform: same profile is an exact identity without sampled CLUT", () => {
  const profile = IccProfile.parse(profileWithAsymmetricCmykMabClut([3, 4, 5, 6]));
  const transform = new ColorTransform(profile, profile, {
    intent: "relative",
    blackPointCompensation: true,
  });
  const input = [0.13, 0.37, 0.61, 0.89];
  const converted = transform.convertColor(input);
  assert.deepEqual(converted, input);
  assert.notEqual(converted, input, "identity conversion must return an independent array");

  const bytes = new Uint8Array([0, 17, 128, 255, 255, 128, 17, 0]);
  const output = transform.convertBytes(bytes);
  assert.deepEqual([...output], [...bytes]);
  assert.notEqual(output, bytes, "identity byte conversion must return an independent buffer");
});

test("ICC transform: convertBytes cachea colores no contiguos y resuelve colisiones por clave completa", () => {
  const profileBytes = profileWithCmykMabCluts();
  const source = IccProfile.parse(profileBytes);
  const destination = IccProfile.parse(profileBytes);
  const transform = new ColorTransform(source, destination, {
    intent: "relative",
    blackPointCompensation: false,
  });
  const pixels = new Uint8Array([
    10, 40, 90, 160,
    220, 180, 130, 70,
    10, 40, 90, 160,
    0, 0, 0, 0,
    0, 1, 0, 0, // misma ranura (key % 1024) que [0,0,0,0], distinta clave completa
    0, 0, 0, 0,
    255, 255, 255, 255,
    220, 180, 130, 70,
  ]);
  const packedKey = (values) => values.reduce((key, value) => key * 256 + value, 0);
  assert.notEqual(packedKey([0, 0, 0, 0]), packedKey([0, 1, 0, 0]));
  assert.equal(packedKey([0, 0, 0, 0]) % 1024, packedKey([0, 1, 0, 0]) % 1024,
    "the fixture must exercise a real direct-mapped cache collision");
  const originalPixels = new Uint8Array(pixels);
  const actual = transform.convertBytes(pixels);
  const secondPass = transform.convertBytes(pixels);
  assert.deepEqual(pixels, originalPixels, "conversion must not mutate the caller's input buffer");
  assert.deepEqual(actual, secondPass, "cache state must not leak across conversion calls");
  assert.notEqual(actual, secondPass, "each conversion returns an independent output buffer");
  const expected = [];
  for (let offset = 0; offset < pixels.length; offset += 4) {
    expected.push(...transform.convertColor(Array.from(pixels.subarray(offset, offset + 4), value => value / 255))
      .map(value => Math.round(value * 255)));
  }
  assert.deepEqual([...actual], expected);
});

test("ICC transform byte cache: full tuple comparison remains exact above six channels", () => {
  // ICC permits device color spaces with more than six channels. A Float64
  // packed key aliases these two 7-channel values because the final low bit is
  // below the mantissa precision; the cache must never reuse the wrong color.
  const fake = Object.create(ColorTransform.prototype);
  Object.assign(fake, { inCh: 7, outCh: 1, identity: false, link: null });
  fake.exact = (input, output) => { output[0] = input[6]; };
  const pixels = new Uint8Array([
    255, 255, 255, 255, 255, 255, 0,
    255, 255, 255, 255, 255, 255, 1,
    255, 255, 255, 255, 255, 255, 0,
    255, 255, 255, 255, 255, 255, 1,
  ]);
  const packed = values => values.reduce((key, value) => key * 256 + value, 0);
  assert.equal(packed([...pixels.subarray(0, 7)]), packed([...pixels.subarray(7, 14)]),
    "fixture must demonstrate Float64 packed-key precision loss");
  const output = ColorTransform.prototype.convertBytes.call(fake, pixels);
  assert.deepEqual([...output], [0, 1, 0, 1],
    "distinct high-channel-count color tuples must never alias in the cache");
});

test("ICC mAB: asymmetric 4D CLUT interpolates independent CMYK axes", () => {
  const profile = IccProfile.parse(profileWithAsymmetricCmykMabClut([3, 4, 5, 6]));
  const input = [0.17, 0.39, 0.63, 0.88];
  const [c, m, y, k] = input;
  const expected = [
    0.05 + 0.20 * c + 0.10 * m + 0.05 * y + 0.10 * k,
    0.10 + 0.05 * c + 0.20 * m + 0.10 * y + 0.05 * k,
    0.15 + 0.10 * c + 0.05 * m + 0.20 * y + 0.10 * k,
  ];
  const xyz = profile.toXyz(input, "relative");
  const scale = 65535 / 32768;
  xyz.forEach((value, index) => {
    assert.ok(Math.abs(value - expected[index] * scale) < 0.0002,
      `mAB 4D channel ${index} should preserve its affine response; got ${value}`);
  });
});

test("ICC CMYK mAB/mBA: transforma CLUT 4 a 3 y 3 a 4 con interpolación 4D", () => {
  const profile = IccProfile.parse(profileWithCmykMabCluts());
  const cmyk = [0.25, 0.5, 0.75, 1];
  const xyz = profile.toXyz(cmyk, "relative");
  const scale = 65535 / 32768;
  const expectedXyz = [0.25 * scale, 0.5 * scale, 0.75 * scale];
  xyz.forEach((value, index) => assert.ok(Math.abs(value - expectedXyz[index]) < 0.0001));

  const roundTrip = profile.fromXyz(xyz, "relative");
  const expectedCmyk = [0.25, 0.5, 0.75, 0.25];
  roundTrip.forEach((value, index) => assert.ok(Math.abs(value - expectedCmyk[index]) < 0.0001));
});



test("CLUT 3D: tetrahedral interpolation conserva funciones afines en las seis regiones y celdas anisotrópicas", () => {
  const grid = [3, 4, 5];
  const channels = 2;
  const samples = new Float32Array(grid.reduce((count, size) => count * size, channels));
  let offset = 0;
  for (let x = 0; x < grid[0]; x++) {
    for (let y = 0; y < grid[1]; y++) {
      for (let z = 0; z < grid[2]; z++) {
        const a = x / (grid[0] - 1);
        const b = y / (grid[1] - 1);
        const c = z / (grid[2] - 1);
        samples[offset++] = 0.05 + 0.20 * a + 0.15 * b + 0.10 * c;
        samples[offset++] = 0.10 + 0.10 * a + 0.20 * b + 0.15 * c;
      }
    }
  }

  const clut = new Clut(grid, channels, samples);
  const output = new Float64Array(channels);
  const permutations = [
    [0.82, 0.51, 0.17],
    [0.82, 0.17, 0.51],
    [0.51, 0.82, 0.17],
    [0.17, 0.82, 0.51],
    [0.51, 0.17, 0.82],
    [0.17, 0.51, 0.82],
  ];
  for (const fractions of permutations) {
    // Use an interior point in an anisotropic cell so each ordering exercises
    // a distinct tetrahedron without relying on a grid boundary tie.
    const input = [
      (1 + fractions[0]) / (grid[0] - 1),
      (1 + fractions[1]) / (grid[1] - 1),
      (2 + fractions[2]) / (grid[2] - 1),
    ];
    clut.eval(input, output);
    const expected = [
      0.05 + 0.20 * input[0] + 0.15 * input[1] + 0.10 * input[2],
      0.10 + 0.10 * input[0] + 0.20 * input[1] + 0.15 * input[2],
    ];
    output.forEach((value, channel) =>
      assert.ok(Math.abs(value - expected[channel]) < 2e-7,
        `tetrahedron ${fractions.join(",")} channel ${channel}: ${value} != ${expected[channel]}`),
    );
  }

  for (const input of [[0, 0, 0], [1, 1, 1], [0.25, 0.5, 0.75]]) {
    clut.eval(input, output);
    const expected = [
      0.05 + 0.20 * input[0] + 0.15 * input[1] + 0.10 * input[2],
      0.10 + 0.10 * input[0] + 0.20 * input[1] + 0.15 * input[2],
    ];
    output.forEach((value, channel) =>
      assert.ok(Math.abs(value - expected[channel]) < 2e-7),
    );
  }
});


test("CLUT 3D: las seis regiones tetraédricas usan sus cuatro vértices y pesos correctos", () => {
  const grid = [3, 4, 5];
  const channels = 2;
  const samples = new Float32Array(grid.reduce((count, size) => count * size, channels));
  const sample = (a, b, c) => [
    a * b * c,
    0.5 * (a * b + 0.3 * b * c + 0.2 * a * c),
  ];
  let offset = 0;
  for (let x = 0; x < grid[0]; x++) {
    for (let y = 0; y < grid[1]; y++) {
      for (let z = 0; z < grid[2]; z++) {
        const values = sample(x / (grid[0] - 1), y / (grid[1] - 1), z / (grid[2] - 1));
        samples[offset++] = values[0];
        samples[offset++] = values[1];
      }
    }
  }

  const clut = new Clut(grid, channels, samples);
  const output = new Float64Array(channels);
  const permutations = [
    [0.82, 0.51, 0.17],
    [0.82, 0.17, 0.51],
    [0.51, 0.82, 0.17],
    [0.17, 0.82, 0.51],
    [0.51, 0.17, 0.82],
    [0.17, 0.51, 0.82],
  ];
  for (const fractions of permutations) {
    const input = [
      (1 + fractions[0]) / (grid[0] - 1),
      (1 + fractions[1]) / (grid[1] - 1),
      (2 + fractions[2]) / (grid[2] - 1),
    ];
    const orderedAxes = [0, 1, 2].sort((left, right) => fractions[right] - fractions[left]);
    const orderedFractions = orderedAxes.map(axis => fractions[axis]);
    const vertices = [[0, 0, 0]];
    const current = [0, 0, 0];
    for (const axis of orderedAxes) {
      current[axis]++;
      vertices.push([...current]);
    }
    const weights = [
      1 - orderedFractions[0],
      orderedFractions[0] - orderedFractions[1],
      orderedFractions[1] - orderedFractions[2],
      orderedFractions[2],
    ];
    const expected = [0, 0];
    vertices.forEach((vertex, index) => {
      const coordinates = [
        (1 + vertex[0]) / (grid[0] - 1),
        (1 + vertex[1]) / (grid[1] - 1),
        (2 + vertex[2]) / (grid[2] - 1),
      ];
      const values = sample(...coordinates);
      expected[0] += weights[index] * values[0];
      expected[1] += weights[index] * values[1];
    });

    clut.eval(input, output);
    output.forEach((value, channel) =>
      assert.ok(Math.abs(value - expected[channel]) < 2e-7,
        `tetrahedral region ${orderedAxes.join("")}, channel ${channel}: ${value} != ${expected[channel]}`),
    );
  }
});


test("ICC mBA: ejecuta curvas M, CLUT y curvas A después de B y matriz", () => {
  const profileBytes = buildMbaBMatrixOrderProfile();
  const tagOffset = profileBytes.readUInt32BE(136);
  const mOffset = tagOffset + 32 + 48 + 48;
  const clutOffset = mOffset + 48;
  const aOffset = clutOffset + 148;

  // B curve halves 0.8 and the matrix doubles it back to 0.8.
  // M curve halves it to 0.4; the CLUT halves channel 0 to 0.2;
  // the final A curve halves it once more to 0.1.
  profileBytes.writeUInt16BE(32768, mOffset + 14);
  profileBytes.writeUInt16BE(32768, aOffset + 14);
  for (let cell = 0; cell < 8; cell++) {
    const x = (cell >> 2) & 1;
    profileBytes.writeUInt16BE(x ? 32768 : 0, clutOffset + 20 + cell * 6);
  }

  const profile = IccProfile.parse(profileBytes);
  const scale = 65535 / 32768;
  const xyz = [0.8 * scale, 0.25 * scale, 0.75 * scale];
  const device = profile.fromXyz(xyz, "relative");
  const expected = [0.1, 0.25, 0.75];
  device.forEach((value, channel) =>
    assert.ok(Math.abs(value - expected[channel]) < 0.0003,
      `mBA M/CLUT/A stage channel ${channel}: ${value} != ${expected[channel]}`),
  );
});


test("ICC mAB/mBA: rechaza matrices que se solapan con bloques de curvas", () => {
  const malformedA2B = profileWithMabMbaTags();
  const a2bOffset = malformedA2B.readUInt32BE(136);
  malformedA2B.writeUInt32BE(68, a2bOffset + 16); // Valid matrix range overlaps the B/A curve block.
  const a2b = IccProfile.parse(malformedA2B);
  assert.throws(
    () => a2b.toXyz([0.2, 0.4, 0.6], "relative"),
    /Bloques ICC mAB\/mBA solapados/,
  );

  const malformedB2A = buildMbaBMatrixOrderProfile();
  const b2aOffset = malformedB2A.readUInt32BE(136);
  const tagOffset = b2aOffset;
  malformedB2A.writeUInt32BE(32, tagOffset + 16); // Matrix overlaps the B-curve block.
  const b2a = IccProfile.parse(malformedB2A);
  assert.throws(
    () => b2a.fromXyz([0.8 * 65535 / 32768, 0.25 * 65535 / 32768, 0.75 * 65535 / 32768], "relative"),
    /Bloques ICC mAB\/mBA solapados/,
  );
});


test("ICC mBA: rechaza el solapamiento entre matriz y CLUT", () => {
  const malformed = buildMbaBMatrixOrderProfile();
  const tagOffset = malformed.readUInt32BE(136);
  malformed.writeUInt32BE(176, tagOffset + 16); // Matrix and CLUT share the same start.
  const profile = IccProfile.parse(malformed);
  assert.throws(
    () => profile.fromXyz(
      [0.8 * 65535 / 32768, 0.25 * 65535 / 32768, 0.75 * 65535 / 32768],
      "relative",
    ),
    /Bloques ICC mAB\/mBA solapados/,
  );
});


test("ICC mAB/mBA: valida dimensiones no usadas y bytes reservados del encabezado CLUT", () => {
  for (const direction of ["A2B0", "B2A0"]) {
    const malformedDimension = profileWithMabMbaTags();
    const dimensionOffset = malformedDimension.readUInt32BE(direction === "A2B0" ? 136 : 148);
    malformedDimension.write(direction === "A2B0" ? "mAB " : "mBA ", dimensionOffset, "latin1");
    for (const fieldOffset of [12, 16, 20, 28]) malformedDimension.writeUInt32BE(0, dimensionOffset + fieldOffset);
    malformedDimension.writeUInt32BE(32, dimensionOffset + 24);
    malformedDimension.fill(0, dimensionOffset + 32, dimensionOffset + 116);
    malformedDimension[dimensionOffset + 32] = 2;
    malformedDimension[dimensionOffset + 33] = 2;
    malformedDimension[dimensionOffset + 34] = 2;
    malformedDimension[dimensionOffset + 35] = 1; // Unused fourth grid dimension must be zero.
    malformedDimension[dimensionOffset + 48] = 2;
    const dimensionProfile = IccProfile.parse(malformedDimension);
    assert.throws(
      () => direction === "A2B0"
        ? dimensionProfile.toXyz([0.2, 0.4, 0.6], "relative")
        : dimensionProfile.fromXyz([0.2, 0.4, 0.6], "relative"),
      /dimensiones no utilizadas distintas de cero/,
      `${direction} must reject nonzero unused CLUT dimensions`,
    );

    const malformedReserved = profileWithMabMbaTags();
    const reservedOffset = malformedReserved.readUInt32BE(direction === "A2B0" ? 136 : 148);
    malformedReserved.write(direction === "A2B0" ? "mAB " : "mBA ", reservedOffset, "latin1");
    for (const fieldOffset of [12, 16, 20, 28]) malformedReserved.writeUInt32BE(0, reservedOffset + fieldOffset);
    malformedReserved.writeUInt32BE(32, reservedOffset + 24);
    malformedReserved.fill(0, reservedOffset + 32, reservedOffset + 116);
    malformedReserved[reservedOffset + 32] = 2;
    malformedReserved[reservedOffset + 33] = 2;
    malformedReserved[reservedOffset + 34] = 2;
    malformedReserved[reservedOffset + 48] = 2;
    malformedReserved[reservedOffset + 49] = 1; // Reserved byte after precision must be zero.
    const reservedProfile = IccProfile.parse(malformedReserved);
    assert.throws(
      () => direction === "A2B0"
        ? reservedProfile.toXyz([0.2, 0.4, 0.6], "relative")
        : reservedProfile.fromXyz([0.2, 0.4, 0.6], "relative"),
      /bytes reservados distintos de cero/,
      `${direction} must reject nonzero CLUT reserved bytes`,
    );
  }
});

test("ICC mAB/mBA: rechaza CLUTs que exceden el límite de muestras antes de asignar memoria", () => {
  for (const direction of ["A2B0", "B2A0"]) {
    const malformed = profileWithMabMbaTags();
    const tagOffset = malformed.readUInt32BE(direction === "A2B0" ? 136 : 148);
    const tagSize = malformed.readUInt32BE(direction === "A2B0" ? 140 : 152);
    malformed.write(direction === "A2B0" ? "mAB " : "mBA ", tagOffset, "latin1");
    malformed.writeUInt32BE(0, tagOffset + 12);
    malformed.writeUInt32BE(0, tagOffset + 16);
    malformed.writeUInt32BE(0, tagOffset + 20);
    malformed.writeUInt32BE(32, tagOffset + 24);
    malformed.writeUInt32BE(0, tagOffset + 28);
    malformed.fill(0, tagOffset + 32, tagOffset + tagSize);
    malformed[tagOffset + 32] = 255;
    malformed[tagOffset + 33] = 255;
    malformed[tagOffset + 34] = 255;
    malformed[tagOffset + 48] = 2; // 16-bit CLUT: 255^3 × 3 samples exceeds the parser cap.
    const profile = IccProfile.parse(malformed);
    assert.throws(
      () => direction === "A2B0"
        ? profile.toXyz([0.2, 0.4, 0.6], "relative")
        : profile.fromXyz([0.2, 0.4, 0.6], "relative"),
      /CLUT ICC truncada o excesiva/,
      `${direction} must reject an oversized CLUT before allocating its sample buffer`,
    );
  }
});

test("ICC mAB/mBA: valida alineación y límites de los cinco offsets de bloque", () => {
  for (const fieldOffset of [12, 16, 20, 24, 28]) {
    const misaligned = profileWithMabMbaTags();
    const tagOffset = misaligned.readUInt32BE(136);
    misaligned.writeUInt32BE(33, tagOffset + fieldOffset);
    const profile = IccProfile.parse(misaligned);
    assert.throws(
      () => profile.toXyz([0.2, 0.4, 0.6], "relative"),
      /Offset .* de LUT ICC mAB\/mBA no alineado o fuera de los límites del tag/,
      `offset field at +${fieldOffset} must reject non-four-byte alignment`,
    );

    const outside = profileWithMabMbaTags();
    const outsideTagOffset = outside.readUInt32BE(136);
    const tagSize = 116;
    outside.writeUInt32BE(tagSize, outsideTagOffset + fieldOffset);
    const outsideProfile = IccProfile.parse(outside);
    assert.throws(
      () => outsideProfile.toXyz([0.2, 0.4, 0.6], "relative"),
      /Offset .* de LUT ICC mAB\/mBA no alineado o fuera de los límites del tag/,
      `offset field at +${fieldOffset} must reject the tag end boundary`,
    );
  }
});


test("CLUT: 4D anisotrópica conserva interacciones cruzadas multilineales en todos los canales", () => {
  // A 2×3×4×5 grid exercises distinct strides in every device dimension.
  // Multilinear interpolation must reproduce any polynomial that is at most
  // first-degree in each variable, including C×M×Y×K and mixed cross terms.
  const grid = [2, 3, 4, 5];
  const outCh = 3;
  const samples = new Float32Array(grid.reduce((count, size) => count * size, outCh));
  let offset = 0;
  for (let c = 0; c < grid[0]; c++) {
    for (let m = 0; m < grid[1]; m++) {
      for (let y = 0; y < grid[2]; y++) {
        for (let k = 0; k < grid[3]; k++) {
          const C = c / (grid[0] - 1);
          const M = m / (grid[1] - 1);
          const Y = y / (grid[2] - 1);
          const K = k / (grid[3] - 1);
          samples[offset++] = C * M * Y * K;
          samples[offset++] = (C * M + Y * K) / 2;
          samples[offset++] = (C * Y * K + M * K) / 2;
        }
      }
    }
  }

  const clut = new Clut(grid, outCh, samples);
  const output = new Float64Array(outCh);
  const inputs = [
    [0.17, 0.29, 0.43, 0.61],
    [0.91, 0.08, 0.72, 0.36],
    [0.5, 0.5, 0.5, 0.5],
    [0, 1, 0, 1],
    [1, 0, 1, 0],
    [-1, 0.4, 1.2, 0.7],
  ];

  for (const input of inputs) {
    clut.eval(input, output);
    const [rawC, rawM, rawY, rawK] = input;
    const [C, M, Y, K] = input.map((value) => Math.min(1, Math.max(0, value)));
    const expected = [
      C * M * Y * K,
      (C * M + Y * K) / 2,
      (C * Y * K + M * K) / 2,
    ];
    output.forEach((value, channel) => {
      assert.ok(
        Math.abs(value - expected[channel]) < 2e-6,
        `channel ${channel} at [${rawC}, ${rawM}, ${rawY}, ${rawK}]: ${value} != ${expected[channel]}`,
      );
    });
  }
});

function buildMft2B2aXyzInputMatrixOrderProfile() {
  const inCh = 3, outCh = 3, grid = 2, inputEntries = 3, outputEntries = 2;
  const inputBytes = inCh * inputEntries * 2;
  const clutBytes = grid ** inCh * outCh * 2;
  const outputBytes = outCh * outputEntries * 2;
  const tag = Buffer.alloc(52 + inputBytes + clutBytes + outputBytes);
  tag.write("mft2", 0, "latin1");
  tag[8] = inCh;
  tag[9] = outCh;
  tag[10] = grid;
  const matrix = [2, 0, 0, 0, 1, 0, 0, 0, 1];
  matrix.forEach((value, index) => tag.writeInt32BE(value * 65536, 12 + index * 4));
  tag.writeUInt16BE(inputEntries, 48);
  tag.writeUInt16BE(outputEntries, 50);

  let offset = 52;
  // Channel zero maps 0.5 -> 0.25. The matrix must then double it to 0.5.
  for (const values of [[0, 16384, 65535], [0, 32768, 65535], [0, 32768, 65535]]) {
    values.forEach((value) => { tag.writeUInt16BE(value, offset); offset += 2; });
  }
  for (let cell = 0; cell < grid ** inCh; cell++) {
    const coordinates = [0, 0, 0];
    let remainder = cell;
    for (let dimension = inCh - 1; dimension >= 0; dimension--) {
      coordinates[dimension] = remainder % grid;
      remainder = Math.floor(remainder / grid);
    }
    coordinates.forEach((value) => { tag.writeUInt16BE(value ? 65535 : 0, offset); offset += 2; });
  }
  for (let channel = 0; channel < outCh; channel++) {
    tag.writeUInt16BE(0, offset);
    tag.writeUInt16BE(65535, offset + 2);
    offset += 4;
  }

  const tagOffset = 144;
  const profile = Buffer.alloc(tagOffset + tag.length);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("RGB ", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(1, 128);
  profile.write("B2A0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tag.length, 140);
  tag.copy(profile, tagOffset);
  return profile;
}

test("ICC mft2 B2A XYZ: aplica curvas de entrada antes de la matriz", () => {
  const profile = IccProfile.parse(buildMft2B2aXyzInputMatrixOrderProfile());
  const scale = 65535 / 32768;
  const device = profile.fromXyz([0.5 * scale, 0.25 * scale, 0.75 * scale], "relative");
  const expected = [0.5, 0.25, 0.75];
  device.forEach((value, channel) =>
    assert.ok(Math.abs(value - expected[channel]) < 0.0002,
      `mft2 B2A input-table/matrix order channel ${channel}: ${value} != ${expected[channel]}`),
  );
});
