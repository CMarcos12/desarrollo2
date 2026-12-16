import test from "node:test";
import assert from "node:assert/strict";
import { IccProfile } from "../dist/icc-profile.js";

function minimalCmykProfile(profileClass) {
  const profile = Buffer.alloc(132);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write(profileClass, 12, "latin1");
  profile.write("CMYK", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  return profile;
}

test("PDF/X rejects CMYK ICC profiles that are not output-device class", () => {
  for (const profileClass of ["mntr", "scnr", "link", "spac", "abst", "nmcl"]) {
    const profile = IccProfile.parse(minimalCmykProfile(profileClass));
    assert.throws(
      () => profile.validatePdfxOutputProfile(),
      new RegExp("clase output.*" + profileClass),
      "a CMYK profile with class " + profileClass + " is not a printing output condition",
    );
  }
});

test("PDF/X proceeds to required-tag validation for output-device ICC profiles", () => {
  const profile = IccProfile.parse(minimalCmykProfile("prtr"));
  assert.throws(
    () => profile.validatePdfxOutputProfile(),
    /carece del tag obligatorio desc/,
    "the output class is accepted, then the remaining required profile structure is checked",
  );
});

test("ICC header accepts defined profile flags and rejects reserved flag bits", () => {
  for (const flags of [0, 1, 2, 3]) {
    const profile = minimalCmykProfile("prtr");
    profile.writeUInt32BE(flags, 44);
    assert.doesNotThrow(() => IccProfile.parse(profile), "defined ICC header flags must remain valid");
  }
  for (const flags of [4, 8, 0x80000000, 0xffffffff]) {
    const profile = minimalCmykProfile("prtr");
    profile.writeUInt32BE(flags >>> 0, 44);
    assert.throws(
      () => IccProfile.parse(profile),
      /Bits reservados de indicadores ICC/,
      "reserved ICC profile flag bits must be rejected",
    );
  }
});

test("ICC profile owns a private snapshot and exposes only defensive buffer copies", () => {
  const source = minimalCmykProfile("prtr");
  const profile = IccProfile.parse(source);

  // Mutating the caller-owned source after parsing must not alter the
  // already validated profile bytes.
  source.write("RGB ", 16, "latin1");
  assert.equal(profile.space, "CMYK");
  assert.equal(profile.buf.toString("latin1", 16, 20), "CMYK");

  // Mutating a buffer returned by the public getter must also be isolated.
  const exposed = profile.buf;
  exposed.write("GRAY", 16, "latin1");
  exposed.fill(0, 36, 40);
  assert.equal(profile.buf.toString("latin1", 16, 20), "CMYK");
  assert.equal(profile.buf.toString("latin1", 36, 40), "acsp");
});

