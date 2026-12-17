import test from "node:test";
import assert from "node:assert/strict";
import { IccProfile } from "../dist/icc-profile.js";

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
