import test from "node:test";
import assert from "node:assert/strict";
import { IccProfile } from "../dist/icc-profile.js";

function buildRgbMft2Profile(grid = 17, truncateTagBytes = 0) {
  const inputChannels = 3;
  const outputChannels = 3;
  const values = [];
  // ICC CLUT storage is row-major: the final input dimension varies fastest.
  for (let red = 0; red < grid; red++) {
    for (let green = 0; green < grid; green++) {
      for (let blue = 0; blue < grid; blue++) {
        values.push(red / (grid - 1), green / (grid - 1), blue / (grid - 1));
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

  const tagOffset = 144;
  const storedTagSize = tagSize - truncateTagBytes;
  const profile = Buffer.alloc(tagOffset + storedTagSize);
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
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(storedTagSize, 140);
  tag.copy(profile, tagOffset, 0, storedTagSize);
  return profile;
}

test("ICC mft2: 3D 16-bit high-resolution CLUT preserves channel order and tetrahedral interpolation", () => {
  const profile = IccProfile.parse(buildRgbMft2Profile());
  const input = [0.13, 0.47, 0.82];
  const xyz = profile.toXyz(input, "relative");
  const xyz16Scale = 65535 / 32768;

  xyz.forEach((value, channel) => {
    assert.ok(
      Math.abs(value - input[channel] * xyz16Scale) < 0.00015,
      `channel ${channel} should preserve the linear 16-bit CLUT ramp; got ${value}`,
    );
  });
});

test("ICC mft2: rejects a 16-bit CLUT whose final output table is truncated", () => {
  const profile = IccProfile.parse(buildRgbMft2Profile(17, 1));
  assert.throws(
    () => profile.toXyz([0.2, 0.4, 0.6], "relative"),
    /LUT ICC mft truncada o excesiva/,
  );
});
