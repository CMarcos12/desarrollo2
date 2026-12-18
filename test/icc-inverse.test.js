import test from "node:test";
import assert from "node:assert/strict";
import { IccProfile } from "../dist/icc-profile.js";

function buildRgbProfileWithNarrowHighResolutionTrc() {
  const sampleCount = 65_536;
  const curve = Buffer.alloc(12 + sampleCount * 2);
  curve.write("curv", 0, "latin1");
  curve.writeUInt32BE(sampleCount, 8);
  // A valid monotone TRC with a one-sample-wide steep transition. A coarse
  // fixed-size inverse lookup can locate this transition only approximately.
  for (let index = 0; index < sampleCount; index++) {
    curve.writeUInt16BE(index <= 32_768 ? 16_384 : 49_151, 12 + index * 2);
  }

  const xyzTag = (values) => {
    const tag = Buffer.alloc(20);
    tag.write("XYZ ", 0, "latin1");
    values.forEach((value, index) =>
      tag.writeInt32BE(Math.round(value * 65_536), 8 + index * 4),
    );
    return tag;
  };
  const entries = [
    ["rXYZ", xyzTag([1, 0, 0])],
    ["gXYZ", xyzTag([0, 1, 0])],
    ["bXYZ", xyzTag([0, 0, 1])],
    ["rTRC", curve],
    ["gTRC", curve],
    ["bTRC", curve],
    ["wtpt", xyzTag([0.9642, 1, 0.8249])],
  ];

  const tableEnd = 132 + entries.length * 12;
  let offset = tableEnd;
  let sharedCurveOffset = null;
  const records = entries.map(([signature, data]) => {
    if (signature.endsWith("TRC") && sharedCurveOffset !== null) {
      return { signature, offset: sharedCurveOffset, data };
    }
    const record = { signature, offset, data };
    offset = (offset + data.length + 3) & ~3;
    if (signature === "rTRC") sharedCurveOffset = record.offset;
    return record;
  });
  const profile = Buffer.alloc(offset);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("RGB ", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65_536), 68 + index * 4),
  );
  profile.writeUInt32BE(records.length, 128);
  records.forEach(({ signature, offset: tagOffset, data }, index) => {
    const entry = 132 + index * 12;
    profile.write(signature, entry, "latin1");
    profile.writeUInt32BE(tagOffset, entry + 4);
    profile.writeUInt32BE(data.length, entry + 8);
    if (signature === "rTRC") data.copy(profile, tagOffset);
    else if (!signature.endsWith("TRC")) data.copy(profile, tagOffset);
  });
  return profile;
}


test("ICC inverse TRC resolves narrow transitions in high-resolution sampled curves", () => {
  const profile = IccProfile.parse(buildRgbProfileWithNarrowHighResolutionTrc());
  const device = profile.fromXyz([0.5, 0.5, 0.5], "relative");
  const expected = 32_768.5 / 65_535;

  assert.equal(device.length, 3);
  device.forEach((value, channel) => {
    assert.ok(
      Math.abs(value - expected) < 0.000005,
      `channel ${channel}: expected inverse near ${expected}, got ${value}`,
    );
  });

  // A target at the top of a trailing plateau must resolve to its
  // rightmost coordinate, not the penultimate sample.
  const maximumValue = 49_151 / 65_535;
  const maximumDevice = profile.fromXyz([maximumValue, maximumValue, maximumValue], "relative");
  maximumDevice.forEach((value, channel) => {
    assert.equal(value, 1,
      `trailing plateau channel ${channel}: expected right edge 1, got ${value}`);
  });

  // Preserve the established right-edge convention when the target exactly
  // matches a flat section of a monotone sampled TRC.
  const plateauValue = 16_384 / 65_535;
  const plateauDevice = profile.fromXyz([plateauValue, plateauValue, plateauValue], "relative");
  const plateauRightEdge = 32_768 / 65_535;
  plateauDevice.forEach((value, channel) => {
    assert.ok(
      Math.abs(value - plateauRightEdge) < 0.000005,
      `plateau channel ${channel}: expected right edge ${plateauRightEdge}, got ${value}`,
    );
  });
});


test("ICC fromXyz rejects sparse, missing and non-array PCS coordinates", () => {
  const profile = IccProfile.parse(buildRgbProfileWithNarrowHighResolutionTrc());
  const sparse = [0.5, 0.5, 0.5];
  delete sparse[1];

  const invalidInputs = [
    sparse,
    new Array(3),
    [0.5, undefined, 0.5],
    [0.5, Number.NaN, 0.5],
    [0.5, 0.5],
    [0.5, 0.5, 0.5, 0.5],
    new Float64Array([0.5, 0.5, 0.5]),
  ];

  for (const input of invalidInputs) {
    assert.throws(
      () => profile.fromXyz(input, "relative"),
      /PCS XYZ ICC debe contener exactamente tres componentes finitos/,
      "PCS coordinates must be a dense three-element array of finite numbers",
    );
  }

  assert.equal(profile.fromXyz([0.5, 0.5, 0.5], "relative").length, 3);
});


test("ICC toXyz rejects sparse, missing and non-array device coordinates", () => {
  const profile = IccProfile.parse(buildRgbProfileWithNarrowHighResolutionTrc());
  const sparse = [0.25, 0.5, 0.75];
  delete sparse[0];

  const invalidInputs = [
    sparse,
    new Array(3),
    [0.25, undefined, 0.75],
    [0.25, Number.POSITIVE_INFINITY, 0.75],
    [0.25, 0.5],
    [0.25, 0.5, 0.75, 1],
    new Float64Array([0.25, 0.5, 0.75]),
  ];

  for (const input of invalidInputs) {
    assert.throws(
      () => profile.toXyz(input, "relative"),
      /Entrada ICC RGB: se esperaban 3 componentes finitos en \[0,1\]/,
      "device coordinates must be a dense three-element array of finite normalized numbers",
    );
  }

  assert.equal(profile.toXyz([0.25, 0.5, 0.75], "relative").length, 3);
});
