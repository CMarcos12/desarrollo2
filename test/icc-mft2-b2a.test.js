import test from "node:test";
import assert from "node:assert/strict";
import { ColorTransform, IccProfile } from "../dist/icc-profile.js";

/**
 * Builds a minimal CMYK output profile whose B2A0 mft2 LUT maps PCS XYZ
 * into four independently observable device channels. The CLUT is deliberately
 * non-separable so the test detects channel-order and interpolation regressions.
 */
function buildCmykB2aMft2Profile(grid = 5) {
  const inputChannels = 3;
  const outputChannels = 4;
  const values = [];
  for (let x = 0; x < grid; x++) {
    for (let y = 0; y < grid; y++) {
      for (let z = 0; z < grid; z++) {
        const a = x / (grid - 1);
        const b = y / (grid - 1);
        const c = z / (grid - 1);
        values.push(a, b, c, (a + 2 * b + 3 * c) / 6);
      }
    }
  }

  const tagSize = 52 + inputChannels * 4 + values.length * 2 + outputChannels * 4;
  const tag = Buffer.alloc(tagSize);
  tag.write("mft2", 0, "latin1");
  tag[8] = inputChannels;
  tag[9] = outputChannels;
  tag[10] = grid;
  for (let index = 0; index < 9; index++) {
    tag.writeInt32BE(index % 4 === 0 ? 65536 : 0, 12 + index * 4);
  }

  let position = 48;
  tag.writeUInt16BE(2, position);
  tag.writeUInt16BE(2, position + 2);
  position += 4;
  for (let channel = 0; channel < inputChannels; channel++) {
    tag.writeUInt16BE(0, position);
    tag.writeUInt16BE(65535, position + 2);
    position += 4;
  }
  for (const value of values) {
    tag.writeUInt16BE(Math.round(value * 65535), position);
    position += 2;
  }
  for (let channel = 0; channel < outputChannels; channel++) {
    tag.writeUInt16BE(0, position);
    tag.writeUInt16BE(65535, position + 2);
    position += 4;
  }

  const tagOffset = 156;
  const whiteOffset = (tagOffset + tag.length + 3) & ~3;
  const whiteTag = Buffer.alloc(20);
  whiteTag.write("XYZ ", 0, "latin1");
  [0.9642, 1, 0.8249].forEach((value, index) =>
    whiteTag.writeInt32BE(Math.round(value * 65536), 8 + index * 4),
  );
  const profile = Buffer.alloc(whiteOffset + whiteTag.length);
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
  profile.write("B2A0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tag.length, 140);
  profile.write("wtpt", 144, "latin1");
  profile.writeUInt32BE(whiteOffset, 148);
  profile.writeUInt32BE(whiteTag.length, 152);
  tag.copy(profile, tagOffset);
  whiteTag.copy(profile, whiteOffset);
  return profile;
}


test("ICC mft2 B2A: all rendering intents fall back to the available B2A0 LUT", () => {
  const profile = IccProfile.parse(buildCmykB2aMft2Profile());
  const xyz = [0.21, 0.43, 0.67];
  const expected = [
    xyz[0] * 32768 / 65535,
    xyz[1] * 32768 / 65535,
    xyz[2] * 32768 / 65535,
    (xyz[0] + 2 * xyz[1] + 3 * xyz[2]) / 6 * 32768 / 65535,
  ];

  for (const intent of ["perceptual", "relative", "saturation", "absolute"]) {
    const device = profile.fromXyz(xyz, intent);
    assert.equal(device.length, 4, intent + " must return four CMYK channels");
    device.forEach((value, channel) => {
      assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
      assert.ok(
        Math.abs(value - expected[channel]) < 0.0002,
        intent + " channel " + channel + " must use the B2A0 fallback",
      );
    });
  }
});

test("ICC mft2 B2A: clips matrix output before the CLUT", () => {
  const profileBytes = buildCmykB2aMft2Profile();
  const tagOffset = profileBytes.readUInt32BE(136);
  const matrix = [4, 0, 0, 0, -1.5, 0, 0, 0, 4];
  matrix.forEach((value, index) =>
    profileBytes.writeInt32BE(Math.round(value * 65536), tagOffset + 12 + index * 4),
  );
  const profile = IccProfile.parse(profileBytes);
  const xyz = [0.21, 0.43, 0.67];
  const x = xyz[0] * 32768 / 65535 * 4;
  const expected = [x, 0, 1, (x + 3) / 6];
  const device = profile.fromXyz(xyz, "relative");
  device.forEach((value, channel) =>
    assert.ok(Math.abs(value - expected[channel]) < 0.0002,
      `mft2 matrix channel ${channel}: ${value} != ${expected[channel]}`),
  );
});

test("ICC mft2 B2A: aplica matriz antes de las curvas de entrada y recorta entre ambas", () => {
  const tag = buildMft2Tag(3, 4, 5, (x, y, z) => [
    x, y, z, (x + 2 * y + 3 * z) / 6,
  ]);
  const matrix = [4, 0, 0, 0, 1, 0, 0, 0, 1];
  matrix.forEach((value, index) =>
    tag.writeInt32BE(Math.round(value * 65536), 12 + index * 4),
  );

  // The first input curve maps [0, 1] to [0, 0.5]. The other
  // channels remain identity curves. Matrix(0.4 * 4) clips to 1,
  // then the input curve maps that clipped value to 0.5.
  // Reversing the order would produce 0.8 instead.
  tag.writeUInt16BE(0, 52);
  tag.writeUInt16BE(32768, 54);
  const profile = IccProfile.parse(buildMinimalCmykLutProfile("B2A0", tag));
  const xyz = [0.8, 0.43, 0.67];
  const encoded = xyz.map((value) => value * 32768 / 65535);
  const device = profile.fromXyz(xyz, "relative");
  const expected = [
    0.5,
    encoded[1],
    encoded[2],
    (0.5 + 2 * encoded[1] + 3 * encoded[2]) / 6,
  ];
  device.forEach((value, channel) =>
    assert.ok(Math.abs(value - expected[channel]) < 0.0002,
      `matrix/input-curve order, channel ${channel}: ${value} != ${expected[channel]}`),
  );
});

test("ICC mft2 B2A: PCS XYZ CLUT produces four ordered CMYK channels", () => {
  const profile = IccProfile.parse(buildCmykB2aMft2Profile());
  const xyz = [0.21, 0.43, 0.67];
  const device = profile.fromXyz(xyz, "relative");
  const expected = [
    xyz[0] * 32768 / 65535,
    xyz[1] * 32768 / 65535,
    xyz[2] * 32768 / 65535,
    (xyz[0] + 2 * xyz[1] + 3 * xyz[2]) / 6 * 32768 / 65535,
  ];

  assert.equal(device.length, 4);
  device.forEach((value, channel) => {
    assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
    assert.ok(
      Math.abs(value - expected[channel]) < 0.0002,
      `CMYK channel ${channel} should come from B2A0; expected ${expected[channel]}, got ${value}`,
    );
  });
});


function buildMft2Tag(inputChannels, outputChannels, grid, sample) {
  const values = [];
  const coordinates = new Array(inputChannels).fill(0);
  const visit = (dimension) => {
    if (dimension === inputChannels) {
      values.push(...sample(...coordinates.map((value) => value / (grid - 1))));
      return;
    }
    for (let value = 0; value < grid; value++) {
      coordinates[dimension] = value;
      visit(dimension + 1);
    }
  };
  visit(0);
  const tag = Buffer.alloc(52 + inputChannels * 4 + values.length * 2 + outputChannels * 4);
  tag.write("mft2", 0, "latin1");
  tag[8] = inputChannels;
  tag[9] = outputChannels;
  tag[10] = grid;
  for (let index = 0; index < 9; index++) {
    tag.writeInt32BE(index % 4 === 0 ? 65536 : 0, 12 + index * 4);
  }
  let offset = 48;
  tag.writeUInt16BE(2, offset);
  tag.writeUInt16BE(2, offset + 2);
  offset += 4;
  for (let channel = 0; channel < inputChannels; channel++) {
    tag.writeUInt16BE(0, offset);
    tag.writeUInt16BE(65535, offset + 2);
    offset += 4;
  }
  for (const value of values) {
    tag.writeUInt16BE(Math.round(value * 65535), offset);
    offset += 2;
  }
  for (let channel = 0; channel < outputChannels; channel++) {
    tag.writeUInt16BE(0, offset);
    tag.writeUInt16BE(65535, offset + 2);
    offset += 4;
  }
  return tag;
}

function buildMinimalCmykLutProfile(signature, tag) {
  const tagOffset = 156;
  const whiteOffset = (tagOffset + tag.length + 3) & ~3;
  const white = Buffer.alloc(20);
  white.write("XYZ ", 0, "latin1");
  [0.9642, 1, 0.8249].forEach((value, index) =>
    white.writeInt32BE(Math.round(value * 65536), 8 + index * 4),
  );
  const profile = Buffer.alloc(whiteOffset + white.length);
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
  profile.writeUInt32BE(2, 128);
  profile.write(signature, 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tag.length, 140);
  profile.write("wtpt", 144, "latin1");
  profile.writeUInt32BE(whiteOffset, 148);
  profile.writeUInt32BE(white.length, 152);
  tag.copy(profile, tagOffset);
  white.copy(profile, whiteOffset);
  return profile;
}

test("ICC CMYK-to-CMYK: mft2 A2B 4D feeds a different profile's B2A with channel order intact", () => {
  const sourceA2B = buildMft2Tag(4, 3, 2, (cyan, magenta, yellow, black) => [
    0.08 + 0.22 * cyan + 0.12 * black,
    0.06 + 0.24 * magenta + 0.10 * black,
    0.04 + 0.26 * yellow + 0.08 * black,
  ]);
  const destinationB2A = buildMft2Tag(3, 4, 5, (x, y, z) => [
    0.10 + 0.70 * x,
    0.12 + 0.65 * y,
    0.14 + 0.60 * z,
    0.08 + (x + 2 * y + 3 * z) / 12,
  ]);
  const source = IccProfile.parse(buildMinimalCmykLutProfile("A2B0", sourceA2B));
  const destination = IccProfile.parse(buildMinimalCmykLutProfile("B2A0", destinationB2A));
  const input = [0.23, 0.47, 0.68, 0.31];
  const pcs = [
    0.08 + 0.22 * input[0] + 0.12 * input[3],
    0.06 + 0.24 * input[1] + 0.10 * input[3],
    0.04 + 0.26 * input[2] + 0.08 * input[3],
  ];
  const expected = [
    0.10 + 0.70 * pcs[0],
    0.12 + 0.65 * pcs[1],
    0.14 + 0.60 * pcs[2],
    0.08 + (pcs[0] + 2 * pcs[1] + 3 * pcs[2]) / 12,
  ];
  const converted = new ColorTransform(source, destination, {
    intent: "relative",
    blackPointCompensation: false,
  }).convertColor(input);

  assert.equal(converted.length, 4, "CMYK output must retain four ordered device channels");
  converted.forEach((value, channel) => {
    assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
    assert.ok(
      Math.abs(value - expected[channel]) < 0.0002,
      `destination CMYK channel ${channel}: expected ${expected[channel]}, got ${value}`,
    );
  });
});


test("ICC CMYK-to-CMYK: convertBytes preserves the four-channel LUT path and pixel order", () => {
  const sourceA2B = buildMft2Tag(4, 3, 2, (cyan, magenta, yellow, black) => [
    0.08 + 0.22 * cyan + 0.12 * black,
    0.06 + 0.24 * magenta + 0.10 * black,
    0.04 + 0.26 * yellow + 0.08 * black,
  ]);
  const destinationB2A = buildMft2Tag(3, 4, 5, (x, y, z) => [
    0.10 + 0.70 * x,
    0.12 + 0.65 * y,
    0.14 + 0.60 * z,
    0.08 + (x + 2 * y + 3 * z) / 12,
  ]);
  const source = IccProfile.parse(buildMinimalCmykLutProfile("A2B0", sourceA2B));
  const destination = IccProfile.parse(buildMinimalCmykLutProfile("B2A0", destinationB2A));
  const transform = new ColorTransform(source, destination, {
    intent: "relative",
    blackPointCompensation: false,
  });
  const pixels = new Uint8Array([
    0, 0, 0, 255,
    59, 120, 173, 79,
    255, 255, 255, 0,
    17, 231, 92, 144,
    59, 120, 173, 79,
  ]);
  const originalPixels = new Uint8Array(pixels);
  const converted = transform.convertBytes(pixels);

  assert.deepEqual(pixels, originalPixels, "byte conversion must not mutate its input buffer");
  assert.equal(converted.length, pixels.length, "CMYK-to-CMYK byte conversion must preserve pixel and channel counts");
  for (let pixel = 0; pixel < pixels.length / 4; pixel++) {
    const input = Array.from(pixels.subarray(pixel * 4, pixel * 4 + 4), (value) => value / 255);
    // Independent reference: evaluate the synthetic A2B0 and B2A0
    // equations directly instead of using convertColor() as the oracle.
    const pcs = [
      0.08 + 0.22 * input[0] + 0.12 * input[3],
      0.06 + 0.24 * input[1] + 0.10 * input[3],
      0.04 + 0.26 * input[2] + 0.08 * input[3],
    ];
    const expected = [
      0.10 + 0.70 * pcs[0],
      0.12 + 0.65 * pcs[1],
      0.14 + 0.60 * pcs[2],
      0.08 + (pcs[0] + 2 * pcs[1] + 3 * pcs[2]) / 12,
    ];
    for (let channel = 0; channel < 4; channel++) {
      assert.ok(
        Math.abs(converted[pixel * 4 + channel] - Math.round(expected[channel] * 255)) <= 1,
        `pixel ${pixel}, CMYK channel ${channel} must match the independent ICC reference within one 8-bit level`,
      );
    }
  }
});


function buildMinimalCmykProfileWithLuts(a2b, b2a) {
  const entries = [
    ["A2B0", a2b],
    ["B2A0", b2a],
  ];
  const tableEnd = 132 + (entries.length + 1) * 12;
  let offset = (tableEnd + 3) & ~3;
  const records = [];
  for (const [signature, data] of entries) {
    records.push({ signature, offset, data });
    offset = (offset + data.length + 3) & ~3;
  }
  const whiteOffset = offset;
  const white = Buffer.alloc(20);
  white.write("XYZ ", 0, "latin1");
  [0.9642, 1, 0.8249].forEach((value, index) =>
    white.writeInt32BE(Math.round(value * 65536), 8 + index * 4),
  );
  const profile = Buffer.alloc(whiteOffset + white.length);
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
  profile.writeUInt32BE(entries.length + 1, 128);
  records.forEach(({ signature, offset: tagOffset, data }, index) => {
    const record = 132 + index * 12;
    profile.write(signature, record, "latin1");
    profile.writeUInt32BE(tagOffset, record + 4);
    profile.writeUInt32BE(data.length, record + 8);
    data.copy(profile, tagOffset);
  });
  const whiteRecord = 132 + entries.length * 12;
  profile.write("wtpt", whiteRecord, "latin1");
  profile.writeUInt32BE(whiteOffset, whiteRecord + 4);
  profile.writeUInt32BE(white.length, whiteRecord + 8);
  white.copy(profile, whiteOffset);
  return profile;
}

function referenceBlackPoint(xyz) {
  const delta = 6 / 29;
  const f = (value) => value > delta ** 3
    ? Math.cbrt(value)
    : value / (3 * delta ** 2) + 4 / 29;
  const fx = f(xyz[0] / 0.9642);
  const fy = f(xyz[1]);
  const fz = f(xyz[2] / 0.8249);
  const lightness = Math.min(50, Math.max(0, 116 * fy - 16));
  const inverse = (value) => value > delta
    ? value ** 3
    : 3 * delta ** 2 * (value - 4 / 29);
  const neutral = (lightness + 16) / 116;
  return [
    0.9642 * inverse(neutral),
    inverse(neutral),
    0.8249 * inverse(neutral),
  ];
}

test("ICC CMYK BPC: distinct A2B/B2A profiles map K-only black endpoints independently", () => {
  const sourceA2B = buildMft2Tag(4, 3, 2, (cyan, magenta, yellow, black) => [
    0.12 + 0.20 * cyan + 0.10 * black,
    0.10 + 0.20 * magenta + 0.08 * black,
    0.08 + 0.20 * yellow + 0.06 * black,
  ]);
  const destinationA2B = buildMft2Tag(4, 3, 2, (_cyan, _magenta, _yellow, black) => [
    0.04 + 0.30 * black,
    0.03 + 0.25 * black,
    0.02 + 0.20 * black,
  ]);
  const destinationB2A = buildMft2Tag(3, 4, 5, (x, y, z) => [
    0.08 + 0.55 * x,
    0.09 + 0.50 * y,
    0.10 + 0.45 * z,
    0.06 + (x + 2 * y + 3 * z) / 15,
  ]);
  const source = IccProfile.parse(buildMinimalCmykProfileWithLuts(sourceA2B, buildMft2Tag(3, 4, 5, (x, y, z) => [x, y, z, (x + y + z) / 3])));
  const destination = IccProfile.parse(buildMinimalCmykProfileWithLuts(destinationA2B, destinationB2A));
  const input = [0.20, 0.35, 0.45, 0.40];

  // mft2 XYZ PCS samples are encoded on the ICC 1.15 scale, not as
  // unscaled XYZ. Decode the fixture samples before the independent BPC math,
  // then re-encode the adjusted PCS values for the destination B2A LUT.
  const xyzScale = 65535 / 32768;
  const sourceBlack = referenceBlackPoint([
    (0.12 + 0.10) * xyzScale,
    (0.10 + 0.08) * xyzScale,
    (0.08 + 0.06) * xyzScale,
  ]);
  const destinationBlack = referenceBlackPoint([
    (0.04 + 0.30) * xyzScale,
    (0.03 + 0.25) * xyzScale,
    (0.02 + 0.20) * xyzScale,
  ]);
  const sourcePcs = [
    (0.12 + 0.20 * input[0] + 0.10 * input[3]) * xyzScale,
    (0.10 + 0.20 * input[1] + 0.08 * input[3]) * xyzScale,
    (0.08 + 0.20 * input[2] + 0.06 * input[3]) * xyzScale,
  ];
  const adjustedPcs = sourcePcs.map((value, index) => {
    const white = [0.9642, 1, 0.8249][index];
    const denominator = white - sourceBlack[index];
    return (((value - sourceBlack[index]) * (white - destinationBlack[index])) / denominator + destinationBlack[index]) / xyzScale;
  });
  const expected = [
    0.08 + 0.55 * adjustedPcs[0],
    0.09 + 0.50 * adjustedPcs[1],
    0.10 + 0.45 * adjustedPcs[2],
    0.06 + (adjustedPcs[0] + 2 * adjustedPcs[1] + 3 * adjustedPcs[2]) / 15,
  ];
  const converted = new ColorTransform(source, destination, {
    intent: "relative",
    blackPointCompensation: true,
  }).convertColor(input);

  assert.equal(converted.length, 4);
  converted.forEach((value, channel) => {
    assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
    assert.ok(
      Math.abs(value - expected[channel]) < 0.002,
      `BPC CMYK channel ${channel}: expected ${expected[channel]}, got ${value}`,
    );
  });
});


test("ICC CMYK BPC: convertBytes matches an independent PCS oracle and preserves input", () => {
  const sourceA2B = buildMft2Tag(4, 3, 2, (cyan, magenta, yellow, black) => [
    0.12 + 0.20 * cyan + 0.10 * black,
    0.10 + 0.20 * magenta + 0.08 * black,
    0.08 + 0.20 * yellow + 0.06 * black,
  ]);
  const destinationA2B = buildMft2Tag(4, 3, 2, (_cyan, _magenta, _yellow, black) => [
    0.04 + 0.30 * black,
    0.03 + 0.25 * black,
    0.02 + 0.20 * black,
  ]);
  const destinationB2A = buildMft2Tag(3, 4, 5, (x, y, z) => [
    0.08 + 0.55 * x,
    0.09 + 0.50 * y,
    0.10 + 0.45 * z,
    0.06 + (x + 2 * y + 3 * z) / 15,
  ]);
  const source = IccProfile.parse(buildMinimalCmykProfileWithLuts(
    sourceA2B,
    buildMft2Tag(3, 4, 5, (x, y, z) => [x, y, z, (x + y + z) / 3]),
  ));
  const destination = IccProfile.parse(buildMinimalCmykProfileWithLuts(destinationA2B, destinationB2A));
  const transform = new ColorTransform(source, destination, {
    intent: "relative",
    blackPointCompensation: true,
  });

  const pixels = new Uint8Array([
    51, 89, 115, 102,
    0, 0, 0, 255,
    230, 180, 90, 25,
    51, 89, 115, 102,
  ]);
  const original = new Uint8Array(pixels);
  const converted = transform.convertBytes(pixels);
  assert.deepEqual(pixels, original, "convertBytes must not mutate the source buffer");
  assert.equal(converted.length, pixels.length, "CMYK-to-CMYK must preserve four bytes per pixel");
  assert.deepEqual(
    Array.from(converted.slice(0, 4)),
    Array.from(converted.slice(12, 16)),
    "repeated pixels must produce identical cached output",
  );

  const xyzScale = 65535 / 32768;
  const sourceBlack = referenceBlackPoint([
    (0.12 + 0.10) * xyzScale,
    (0.10 + 0.08) * xyzScale,
    (0.08 + 0.06) * xyzScale,
  ]);
  const destinationBlack = referenceBlackPoint([
    (0.04 + 0.30) * xyzScale,
    (0.03 + 0.25) * xyzScale,
    (0.02 + 0.20) * xyzScale,
  ]);
  const white = [0.9642, 1, 0.8249];
  for (let pixel = 0; pixel < pixels.length / 4; pixel++) {
    const input = Array.from(pixels.slice(pixel * 4, pixel * 4 + 4), (value) => value / 255);
    const sourcePcs = [
      (0.12 + 0.20 * input[0] + 0.10 * input[3]) * xyzScale,
      (0.10 + 0.20 * input[1] + 0.08 * input[3]) * xyzScale,
      (0.08 + 0.20 * input[2] + 0.06 * input[3]) * xyzScale,
    ];
    const adjusted = sourcePcs.map((value, channel) =>
      (((value - sourceBlack[channel]) * (white[channel] - destinationBlack[channel])) /
        (white[channel] - sourceBlack[channel]) + destinationBlack[channel]) / xyzScale,
    );
    const expected = [
      0.08 + 0.55 * adjusted[0],
      0.09 + 0.50 * adjusted[1],
      0.10 + 0.45 * adjusted[2],
      0.06 + (adjusted[0] + 2 * adjusted[1] + 3 * adjusted[2]) / 15,
    ];
    for (let channel = 0; channel < 4; channel++) {
      const actual = converted[pixel * 4 + channel];
      const expectedByte = Math.round(Math.min(1, Math.max(0, expected[channel])) * 255);
      assert.ok(
        Math.abs(actual - expectedByte) <= 2,
        `pixel ${pixel}, CMYK channel ${channel}: expected ${expectedByte}, got ${actual}`,
      );
    }
  }
});


test("ICC CMYK convertBytes: hash-slot collisions never alias distinct pixels", () => {
  const sourceA2B = buildMft2Tag(4, 3, 2, (cyan, magenta, yellow, black) => [
    0.08 + 0.22 * cyan + 0.12 * black,
    0.06 + 0.24 * magenta + 0.10 * black,
    0.04 + 0.26 * yellow + 0.08 * black,
  ]);
  const destinationB2A = buildMft2Tag(3, 4, 5, (x, y, z) => [
    0.10 + 0.70 * x,
    0.12 + 0.65 * y,
    0.14 + 0.60 * z,
    0.08 + (x + 2 * y + 3 * z) / 12,
  ]);
  const source = IccProfile.parse(buildMinimalCmykLutProfile("A2B0", sourceA2B));
  const destination = IccProfile.parse(buildMinimalCmykLutProfile("B2A0", destinationB2A));
  const transform = new ColorTransform(source, destination, {
    intent: "relative",
    blackPointCompensation: false,
  });

  // These distinct CMYK tuples intentionally map to the same slot in the
  // 1024-entry FNV-1a direct-mapped cache. Equality must compare every byte.
  const pixels = new Uint8Array([
    0, 0, 1, 249,
    0, 0, 2, 0,
  ]);
  const slot = (offset) => {
    let hash = 2166136261;
    for (let channel = 0; channel < 4; channel++) {
      hash = Math.imul(hash ^ pixels[offset + channel], 16777619) >>> 0;
    }
    return hash % 1024;
  };
  assert.equal(slot(0), slot(4), "fixtures must exercise a real cache-slot collision");

  const converted = transform.convertBytes(pixels);
  assert.notDeepEqual(
    Array.from(converted.slice(0, 4)),
    Array.from(converted.slice(4, 8)),
    "distinct colliding inputs must not reuse one another's cached output",
  );

  for (let pixel = 0; pixel < 2; pixel++) {
    const input = Array.from(pixels.slice(pixel * 4, pixel * 4 + 4), (value) => value / 255);
    const pcs = [
      0.08 + 0.22 * input[0] + 0.12 * input[3],
      0.06 + 0.24 * input[1] + 0.10 * input[3],
      0.04 + 0.26 * input[2] + 0.08 * input[3],
    ];
    const expected = [
      0.10 + 0.70 * pcs[0],
      0.12 + 0.65 * pcs[1],
      0.14 + 0.60 * pcs[2],
      0.08 + (pcs[0] + 2 * pcs[1] + 3 * pcs[2]) / 12,
    ];
    for (let channel = 0; channel < 4; channel++) {
      const expectedByte = Math.round(Math.min(1, Math.max(0, expected[channel])) * 255);
      assert.ok(
        Math.abs(converted[pixel * 4 + channel] - expectedByte) <= 1,
        `pixel ${pixel}, channel ${channel}: expected ${expectedByte}, got ${converted[pixel * 4 + channel]}`,
      );
    }
  }
});

test("ICC PCS XYZ: rechaza componentes ausentes en arrays dispersos", () => {
  const profile = IccProfile.parse(buildMinimalCmykLutProfile(
    "B2A0",
    buildMft2Tag(3, 4, 3, (x, y, z) => [x, y, z, (x + y + z) / 3]),
  ));
  const sparseInputs = [
    [, 0.25, 0.75],
    [0.25, , 0.75],
    [0.25, 0.75, ,],
  ];
  for (const input of sparseInputs) {
    assert.equal(input.length, 3);
    assert.throws(
      () => profile.fromXyz(input, "relative"),
      /PCS XYZ ICC debe contener exactamente tres componentes finitos/,
    );
  }
  for (const input of [
    [0.25, NaN, 0.75],
    [0.25, Infinity, 0.75],
    [0.25, "0.5", 0.75],
  ]) {
    assert.throws(
      () => profile.fromXyz(input, "relative"),
      /PCS XYZ ICC debe contener exactamente tres componentes finitos/,
    );
  }
});
