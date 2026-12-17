import test from "node:test";
import assert from "node:assert/strict";
import { IccProfile } from "../dist/icc-profile.js";

function buildCmykMft2Profile(grid = 5) {
  const inputChannels = 4;
  const outputChannels = 3;
  const values = [];
  for (let cyan = 0; cyan < grid; cyan++) {
    for (let magenta = 0; magenta < grid; magenta++) {
      for (let yellow = 0; yellow < grid; yellow++) {
        for (let black = 0; black < grid; black++) {
          const c = cyan / (grid - 1);
          const m = magenta / (grid - 1);
          const y = yellow / (grid - 1);
          const k = black / (grid - 1);
          values.push(
            (c + m + y + k) / 4,
            (c + 2 * m + 3 * y + 4 * k) / 10,
            (4 * c + 3 * m + 2 * y + k) / 10,
          );
        }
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
  const profile = Buffer.alloc(tagOffset + tag.length);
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
  profile.writeUInt32BE(1, 128);
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tag.length, 140);
  tag.copy(profile, tagOffset);
  return profile;
}

test("ICC mft2: 4D 16-bit CMYK CLUT interpolates all input dimensions", () => {
  const profile = IccProfile.parse(buildCmykMft2Profile());
  const input = [0.13, 0.37, 0.62, 0.81];
  const xyz = profile.toXyz(input, "relative");
  const expected = [
    (input[0] + input[1] + input[2] + input[3]) / 4,
    (input[0] + 2 * input[1] + 3 * input[2] + 4 * input[3]) / 10,
    (4 * input[0] + 3 * input[1] + 2 * input[2] + input[3]) / 10,
  ];
  const xyz16Scale = 65535 / 32768;

  xyz.forEach((value, channel) => {
    assert.ok(
      Math.abs(value - expected[channel] * xyz16Scale) < 0.0002,
      `XYZ channel ${channel} should include all four device dimensions; got ${value}`,
    );
  });
});
