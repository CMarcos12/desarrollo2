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
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  return profile;
}

function profileWithTwoTagRanges(secondOffset) {
  const profile = Buffer.alloc(Math.max(164, secondOffset + 8));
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
  profile.write("tst1", 132, "latin1");
  profile.writeUInt32BE(156, 136);
  profile.writeUInt32BE(8, 140);
  profile.write("tst2", 144, "latin1");
  profile.writeUInt32BE(secondOffset, 148);
  profile.writeUInt32BE(8, 152);
  profile.write("data", 156, "latin1");
  profile.write("more", secondOffset, "latin1");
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



test("ICC tag directory permits exact shared storage but rejects partial overlap", () => {
  assert.doesNotThrow(
    () => IccProfile.parse(profileWithTwoTagRanges(156)),
    "ICC tags may reference the same complete data block",
  );
  assert.throws(
    () => IccProfile.parse(profileWithTwoTagRanges(160)),
    /Etiquetas ICC solapadas parcialmente/,
    "partially overlapping tag payloads must not be interpreted as independent tags",
  );
});

test("ICC tag directory permits gaps between distinct aligned tag payloads", () => {
  assert.doesNotThrow(
    () => IccProfile.parse(profileWithTwoTagRanges(168)),
    "ICC tag payloads may be stored at independent aligned offsets within the declared profile size",
  );
});


function profileWithGrayTrc(includeWhitePoint) {
  const tags = includeWhitePoint ? ["kTRC", "wtpt"] : ["kTRC"];
  const tableOffset = 132 + tags.length * 12;
  const profile = Buffer.alloc(tableOffset + (includeWhitePoint ? 32 : 12));
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("GRAY", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(tags.length, 128);
  let offset = tableOffset;
  for (let index = 0; index < tags.length; index++) {
    const entry = 132 + index * 12;
    profile.write(tags[index], entry, "latin1");
    profile.writeUInt32BE(offset, entry + 4);
    const size = tags[index] === "kTRC" ? 12 : 20;
    profile.writeUInt32BE(size, entry + 8);
    if (tags[index] === "kTRC") {
      profile.write("curv", offset, "latin1");
      profile.writeUInt32BE(0, offset + 8);
    } else {
      profile.write("XYZ ", offset, "latin1");
      [0.9642, 1, 0.8249].forEach((value, channel) =>
        profile.writeInt32BE(Math.round(value * 65536), offset + 8 + channel * 4),
      );
    }
    offset += size;
  }
  return profile;
}

test("ICC GRAY matrix/TRC profile requires its media white point", () => {
  assert.throws(
    () => IccProfile.parse(profileWithGrayTrc(false)),
    /GRAY con curva kTRC requiere la etiqueta obligatoria wtpt/,
  );
  assert.doesNotThrow(() => IccProfile.parse(profileWithGrayTrc(true)));
});


function profileWithRgbMatrixTrc(includeWhitePoint) {
  const tags = ["rXYZ", "gXYZ", "bXYZ", "rTRC", "gTRC", "bTRC"];
  if (includeWhitePoint) tags.push("wtpt");
  const sizes = { rXYZ: 20, gXYZ: 20, bXYZ: 20, rTRC: 12, gTRC: 12, bTRC: 12, wtpt: 20 };
  const profile = Buffer.alloc(132 + tags.length * 12 + tags.reduce((sum, tag) => sum + sizes[tag], 0));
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
  const columns = {
    rXYZ: [0.436, 0.222, 0.014],
    gXYZ: [0.385, 0.717, 0.097],
    bXYZ: [0.143, 0.061, 0.714],
    wtpt: [0.9642, 1, 0.8249],
  };
  profile.writeUInt32BE(tags.length, 128);
  let offset = 132 + tags.length * 12;
  for (let index = 0; index < tags.length; index++) {
    const tag = tags[index], entry = 132 + index * 12, size = sizes[tag];
    profile.write(tag, entry, "latin1");
    profile.writeUInt32BE(offset, entry + 4);
    profile.writeUInt32BE(size, entry + 8);
    if (tag.endsWith("XYZ") || tag === "wtpt") {
      profile.write("XYZ ", offset, "latin1");
      columns[tag].forEach((value, channel) =>
        profile.writeInt32BE(Math.round(value * 65536), offset + 8 + channel * 4),
      );
    } else {
      profile.write("curv", offset, "latin1");
      profile.writeUInt32BE(0, offset + 8);
    }
    offset += size;
  }
  return profile;
}

test("ICC RGB matrix/TRC profile requires its media white point", () => {
  assert.throws(
    () => IccProfile.parse(profileWithRgbMatrixTrc(false)),
    /RGB con matriz\/TRC requiere la etiqueta obligatoria wtpt/,
  );
  assert.doesNotThrow(() => IccProfile.parse(profileWithRgbMatrixTrc(true)));
});


test("ICC RGB matrix/TRC media white point rejects malformed XYZ payloads", () => {
  const malformed = [
    { name: "wrong type signature", mutate(profile, offset) { profile.write("curv", offset, "latin1"); }, expected: /wtpt debe contener un valor XYZ válido/ },
    { name: "non-zero reserved bytes", mutate(profile, offset) { profile.writeUInt32BE(1, offset + 4); }, expected: /wtpt contiene bytes reservados distintos de cero/ },
    { name: "zero XYZ component", mutate(profile, offset) { profile.writeInt32BE(0, offset + 8); }, expected: /wtpt debe contener valores XYZ positivos y finitos/ },
    { name: "negative XYZ component", mutate(profile, offset) { profile.writeInt32BE(-65536, offset + 12); }, expected: /wtpt debe contener valores XYZ positivos y finitos/ },
  ];
  for (const scenario of malformed) {
    const profile = profileWithRgbMatrixTrc(true);
    const count = profile.readUInt32BE(128);
    let offset = -1;
    for (let index = 0; index < count; index++) {
      const entry = 132 + index * 12;
      if (profile.toString("latin1", entry, entry + 4) === "wtpt") { offset = profile.readUInt32BE(entry + 4); break; }
    }
    assert.ok(offset >= 0, "fixture must contain wtpt");
    scenario.mutate(profile, offset);
    assert.throws(() => IccProfile.parse(profile), scenario.expected, scenario.name);
  }
});


test("ICC GRAY matrix/TRC media white point rejects malformed XYZ payloads", () => {
  const malformed = [
    { name: "wrong type signature", mutate(profile, offset) { profile.write("curv", offset, "latin1"); }, expected: /wtpt debe contener un valor XYZ válido/ },
    { name: "non-zero reserved bytes", mutate(profile, offset) { profile.writeUInt32BE(1, offset + 4); }, expected: /wtpt contiene bytes reservados distintos de cero/ },
    { name: "zero XYZ component", mutate(profile, offset) { profile.writeInt32BE(0, offset + 8); }, expected: /wtpt debe contener valores XYZ positivos y finitos/ },
    { name: "negative XYZ component", mutate(profile, offset) { profile.writeInt32BE(-65536, offset + 12); }, expected: /wtpt debe contener valores XYZ positivos y finitos/ },
  ];
  for (const scenario of malformed) {
    const profile = profileWithGrayTrc(true);
    const count = profile.readUInt32BE(128);
    let offset = -1;
    for (let index = 0; index < count; index++) {
      const entry = 132 + index * 12;
      if (profile.toString("latin1", entry, entry + 4) === "wtpt") { offset = profile.readUInt32BE(entry + 4); break; }
    }
    assert.ok(offset >= 0, "fixture must contain wtpt");
    scenario.mutate(profile, offset);
    assert.throws(() => IccProfile.parse(profile), scenario.expected, scenario.name);
  }
});


function profileWithMft1RgbA2B() {
  const tagOffset = 144;
  const inputEntries = 3 * 256;
  const clutEntries = 2 * 2 * 2 * 3;
  const outputEntries = 3 * 256;
  const tagSize = 48 + inputEntries + clutEntries + outputEntries;
  const profile = Buffer.alloc(tagOffset + tagSize);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("RGB ", 16, "latin1");
  profile.write("Lab ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(1, 128);
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tagSize, 140);

  profile.write("mft1", tagOffset, "latin1");
  profile[tagOffset + 8] = 3;
  profile[tagOffset + 9] = 3;
  profile[tagOffset + 10] = 2;
  for (let index = 0; index < 9; index++) {
    profile.writeInt32BE(index % 4 === 0 ? 65536 : 0, tagOffset + 12 + index * 4);
  }
  let cursor = tagOffset + 48;
  for (let channel = 0; channel < 3; channel++) {
    for (let sample = 0; sample < 256; sample++) profile[cursor++] = sample;
  }
  // Eight CLUT nodes in ICC order, with RGB output coordinates.
  for (let r = 0; r < 2; r++) {
    for (let g = 0; g < 2; g++) {
      for (let b = 0; b < 2; b++) {
        profile[cursor++] = r * 255;
        profile[cursor++] = g * 255;
        profile[cursor++] = b * 255;
      }
    }
  }
  for (let channel = 0; channel < 3; channel++) {
    for (let sample = 0; sample < 256; sample++) profile[cursor++] = sample;
  }
  assert.equal(cursor, profile.length);
  return profile;
}

test("ICC mft1 RGB A2B accepts monotone tables and rejects a decreasing input TRC sample", () => {
  const valid = IccProfile.parse(profileWithMft1RgbA2B());
  assert.doesNotThrow(() => valid.toXyz([0.25, 0.5, 0.75], "perceptual"));

  const malformed = profileWithMft1RgbA2B();
  const firstInputTable = 144 + 48;
  // The input TRC must be monotone across every encoded sample, not only
  // at a sparse set of evaluation points.
  malformed[firstInputTable + 20] = 200;
  malformed[firstInputTable + 21] = 100;
  const profile = IccProfile.parse(malformed);
  assert.throws(
    () => profile.toXyz([0.25, 0.5, 0.75], "perceptual"),
    /Tabla de curva LUT ICC no monótona/,
  );
});


function profileWithMft2RgbA2B() {
  const tagOffset = 144;
  const inputEntries = 3 * 2;
  const clutEntries = 2 * 2 * 2 * 3;
  const outputEntries = 3 * 2;
  const tagSize = 48 + 4 + (inputEntries + clutEntries + outputEntries) * 2;
  const profile = Buffer.alloc(tagOffset + tagSize);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("RGB ", 16, "latin1");
  profile.write("Lab ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(1, 128);
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tagSize, 140);

  profile.write("mft2", tagOffset, "latin1");
  profile[tagOffset + 8] = 3;
  profile[tagOffset + 9] = 3;
  profile[tagOffset + 10] = 2;
  for (let index = 0; index < 9; index++) {
    profile.writeInt32BE(index % 4 === 0 ? 65536 : 0, tagOffset + 12 + index * 4);
  }
  profile.writeUInt16BE(2, tagOffset + 48);
  profile.writeUInt16BE(2, tagOffset + 50);
  let cursor = tagOffset + 52;
  for (let channel = 0; channel < 3; channel++) {
    profile.writeUInt16BE(0, cursor); cursor += 2;
    profile.writeUInt16BE(65535, cursor); cursor += 2;
  }
  for (let r = 0; r < 2; r++) {
    for (let g = 0; g < 2; g++) {
      for (let b = 0; b < 2; b++) {
        profile.writeUInt16BE(r * 65535, cursor); cursor += 2;
        profile.writeUInt16BE(g * 65535, cursor); cursor += 2;
        profile.writeUInt16BE(b * 65535, cursor); cursor += 2;
      }
    }
  }
  for (let channel = 0; channel < 3; channel++) {
    profile.writeUInt16BE(0, cursor); cursor += 2;
    profile.writeUInt16BE(65535, cursor); cursor += 2;
  }
  assert.equal(cursor, profile.length);
  return profile;
}

test("ICC mft2 RGB A2B executes valid 16-bit tables and rejects malformed table data", () => {
  const valid = IccProfile.parse(profileWithMft2RgbA2B());
  assert.doesNotThrow(() => valid.toXyz([0.25, 0.5, 0.75], "perceptual"));

  const nonMonotone = profileWithMft2RgbA2B();
  const firstInputTable = 144 + 52;
  nonMonotone.writeUInt16BE(50000, firstInputTable);
  nonMonotone.writeUInt16BE(40000, firstInputTable + 2);
  const nonMonotoneProfile = IccProfile.parse(nonMonotone);
  assert.throws(
    () => nonMonotoneProfile.toXyz([0.25, 0.5, 0.75], "perceptual"),
    /Tabla de curva LUT ICC no monótona/,
  );

  const invalidCount = profileWithMft2RgbA2B();
  invalidCount.writeUInt16BE(1, 144 + 48);
  const invalidCountProfile = IccProfile.parse(invalidCount);
  assert.throws(
    () => invalidCountProfile.toXyz([0.25, 0.5, 0.75], "perceptual"),
    /LUT ICC con tablas de curva excesivas/,
  );

  const reserved = profileWithMft2RgbA2B();
  reserved.writeUInt32BE(1, 144 + 4);
  const reservedProfile = IccProfile.parse(reserved);
  assert.throws(
    () => reservedProfile.toXyz([0.25, 0.5, 0.75], "perceptual"),
    /LUT ICC mft contiene bytes reservados distintos de cero/,
  );
});


function profileWithMabRgbA2B() {
  const tagOffset = 144;
  const tagSize = 32 + 20 + 2 * 2 * 2 * 3;
  const profile = Buffer.alloc(tagOffset + tagSize);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile.write("mntr", 12, "latin1");
  profile.write("RGB ", 16, "latin1");
  profile.write("Lab ", 20, "latin1");
  profile.write("acsp", 36, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) => profile.writeUInt16BE(value, 24 + index * 2));
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(1, 128);
  profile.write("A2B0", 132, "latin1");
  profile.writeUInt32BE(tagOffset, 136);
  profile.writeUInt32BE(tagSize, 140);
  profile.write("mAB ", tagOffset, "latin1");
  profile[tagOffset + 8] = 3;
  profile[tagOffset + 9] = 3;
  profile.writeUInt32BE(32, tagOffset + 24);
  const clut = tagOffset + 32;
  profile[clut] = 2;
  profile[clut + 1] = 2;
  profile[clut + 2] = 2;
  profile[clut + 16] = 1;
  let cursor = clut + 20;
  for (let r = 0; r < 2; r++) {
    for (let g = 0; g < 2; g++) {
      for (let b = 0; b < 2; b++) {
        profile[cursor++] = r * 255;
        profile[cursor++] = g * 255;
        profile[cursor++] = b * 255;
      }
    }
  }
  assert.equal(cursor, profile.length);
  return profile;
}

test("ICC mAB RGB A2B validates CLUT reserved dimensions and precision", () => {
  const valid = IccProfile.parse(profileWithMabRgbA2B());
  assert.doesNotThrow(() => valid.toXyz([0.25, 0.5, 0.75], "perceptual"));

  const nonzeroUnusedDimension = profileWithMabRgbA2B();
  nonzeroUnusedDimension[144 + 32 + 3] = 1;
  const dimensionProfile = IccProfile.parse(nonzeroUnusedDimension);
  assert.throws(
    () => dimensionProfile.toXyz([0.25, 0.5, 0.75], "perceptual"),
    /CLUT ICC mAB\/mBA contiene dimensiones no utilizadas distintas de cero/,
  );

  const invalidReservedByte = profileWithMabRgbA2B();
  invalidReservedByte[144 + 32 + 17] = 1;
  const reservedProfile = IccProfile.parse(invalidReservedByte);
  assert.throws(
    () => reservedProfile.toXyz([0.25, 0.5, 0.75], "perceptual"),
    /CLUT ICC mAB\/mBA contiene bytes reservados distintos de cero/,
  );

  const invalidPrecision = profileWithMabRgbA2B();
  invalidPrecision[144 + 32 + 16] = 3;
  const precisionProfile = IccProfile.parse(invalidPrecision);
  assert.throws(
    () => precisionProfile.toXyz([0.25, 0.5, 0.75], "perceptual"),
    /CLUT ICC con dimensiones o precisión no soportadas/,
  );
});

test("ICC version field validates decimal BCD nibbles and reserved version bytes", () => {
  for (const minor of [0x00, 0x10, 0x20, 0x30]) {
    const profile = minimalCmykProfile("prtr");
    profile[9] = minor;
    assert.doesNotThrow(
      () => IccProfile.parse(profile),
      "defined decimal BCD minor-version digits must be accepted",
    );
  }

  for (const minor of [0xa0, 0x0a, 0xff]) {
    const profile = minimalCmykProfile("prtr");
    profile[9] = minor;
    assert.throws(
      () => IccProfile.parse(profile),
      /Versión ICC no admitida o codificada fuera de BCD/,
      "non-decimal BCD nibbles must be rejected",
    );
  }

  for (const offset of [10, 11]) {
    const profile = minimalCmykProfile("prtr");
    profile[offset] = 1;
    assert.throws(
      () => IccProfile.parse(profile),
      /Bytes reservados de versión ICC \(10-11\) deben ser cero/,
      "reserved bytes in the version field must remain zero",
    );
  }
});

test("ICC tag directory rejects duplicate, malformed, misaligned and out-of-range entries", () => {
  const scenarios = [
    {
      name: "duplicate signature",
      mutate(profile) { profile.write("tst1", 144, "latin1"); },
      expected: /Etiqueta ICC duplicada: tst1/,
    },
    {
      name: "non-printable signature",
      mutate(profile) { profile[132] = 0x1f; },
      expected: /Firma de etiqueta ICC debe contener cuatro caracteres ASCII imprimibles/,
    },
    {
      name: "payload offset before the tag data area",
      mutate(profile) { profile.writeUInt32BE(152, 136); },
      expected: /Etiqueta ICC fuera de los límites del perfil: tst1/,
    },
    {
      name: "unaligned payload offset",
      mutate(profile) { profile.writeUInt32BE(157, 136); },
      expected: /Etiqueta ICC no alineada a 4 bytes: tst1/,
    },
    {
      name: "payload extends beyond the declared profile",
      mutate(profile) { profile.writeUInt32BE(172, 148); },
      expected: /Etiqueta ICC fuera de los límites del perfil: tst2/,
    },
    {
      name: "payload shorter than its mandatory type signature",
      mutate(profile) { profile.writeUInt32BE(3, 152); },
      expected: /Etiqueta ICC fuera de los límites del perfil: tst2/,
    },
    {
      name: "tag directory exceeds the declared profile",
      mutate(profile) { profile.writeUInt32BE(0xffffffff, 128); },
      expected: /Tabla de etiquetas ICC truncada o excesiva/,
    },
  ];

  for (const scenario of scenarios) {
    const profile = profileWithTwoTagRanges(168);
    scenario.mutate(profile);
    assert.throws(() => IccProfile.parse(profile), scenario.expected, scenario.name);
  }
});

function minimalMlucTag() {
  const tag = Buffer.alloc(30);
  tag.write("mluc", 0, "latin1");
  tag.writeUInt32BE(1, 8);
  tag.writeUInt32BE(12, 12);
  tag.write("enUS", 16, "latin1");
  tag.writeUInt32BE(2, 20);
  tag.writeUInt32BE(28, 24);
  tag.writeUInt16BE(0, 28);
  return tag;
}

function minimalMft2Tag(inputChannels, outputChannels) {
  const grid = 2;
  const inputBytes = inputChannels * 2 * 2;
  const clutBytes = (grid ** inputChannels) * outputChannels * 2;
  const outputBytes = outputChannels * 2 * 2;
  const tag = Buffer.alloc(52 + inputBytes + clutBytes + outputBytes);
  tag.write("mft2", 0, "latin1");
  tag[8] = inputChannels;
  tag[9] = outputChannels;
  tag[10] = grid;
  for (let index = 0; index < 9; index++) {
    tag.writeInt32BE(index % 4 === 0 ? 65536 : 0, 12 + index * 4);
  }
  tag.writeUInt16BE(2, 48);
  tag.writeUInt16BE(2, 50);
  let offset = 52;
  for (let channel = 0; channel < inputChannels; channel++) {
    tag.writeUInt16BE(0, offset);
    tag.writeUInt16BE(65535, offset + 2);
    offset += 4;
  }
  for (let node = 0; node < grid ** inputChannels; node++) {
    for (let channel = 0; channel < outputChannels; channel++) {
      const bit = Math.floor(node / (grid ** (inputChannels - channel - 1))) % grid;
      tag.writeUInt16BE(bit ? 65535 : 0, offset);
      offset += 2;
    }
  }
  for (let channel = 0; channel < outputChannels; channel++) {
    tag.writeUInt16BE(0, offset);
    tag.writeUInt16BE(65535, offset + 2);
    offset += 4;
  }
  return tag;
}

function minimalPdfxOutputProfile(gamutOutputChannels = 1, descriptionTag = minimalMlucTag()) {
  const tags = [
    ["desc", descriptionTag],
    ["cprt", minimalMlucTag()],
    ["wtpt", (() => {
      const tag = Buffer.alloc(20);
      tag.write("XYZ ", 0, "latin1");
      [0.9642, 1, 0.8249].forEach((value, index) =>
        tag.writeInt32BE(Math.round(value * 65536), 8 + index * 4),
      );
      return tag;
    })()],
    ["A2B0", minimalMft2Tag(4, 3)],
    ["A2B1", minimalMft2Tag(4, 3)],
    ["A2B2", minimalMft2Tag(4, 3)],
    ["B2A0", minimalMft2Tag(3, 4)],
    ["B2A1", minimalMft2Tag(3, 4)],
    ["B2A2", minimalMft2Tag(3, 4)],
    ["gamt", minimalMft2Tag(3, gamutOutputChannels)],
  ];
  let offset = 132 + tags.length * 12;
  const entries = [];
  for (const [signature, payload] of tags) {
    offset = (offset + 3) & ~3;
    entries.push({ signature, offset, payload });
    offset += payload.length;
  }
  const profile = Buffer.alloc(offset);
  profile.writeUInt32BE(profile.length, 0);
  profile[8] = 4;
  profile[9] = 0x30;
  profile.write("prtr", 12, "latin1");
  profile.write("CMYK", 16, "latin1");
  profile.write("XYZ ", 20, "latin1");
  [2024, 1, 1, 0, 0, 0].forEach((value, index) =>
    profile.writeUInt16BE(value, 24 + index * 2),
  );
  profile.write("acsp", 36, "latin1");
  [0.9642, 1, 0.8249].forEach((value, index) =>
    profile.writeInt32BE(Math.round(value * 65536), 68 + index * 4),
  );
  profile.writeUInt32BE(tags.length, 128);
  entries.forEach(({ signature, offset: tagOffset, payload }, index) => {
    const entry = 132 + index * 12;
    profile.write(signature, entry, "latin1");
    profile.writeUInt32BE(tagOffset, entry + 4);
    profile.writeUInt32BE(payload.length, entry + 8);
    payload.copy(profile, tagOffset);
  });
  return profile;
}

test("PDF/X validates every CMYK output LUT intent and the gamut indicator", () => {
  const valid = IccProfile.parse(minimalPdfxOutputProfile());
  assert.doesNotThrow(
    () => valid.validatePdfxOutputProfile(),
    "a complete CMYK output profile with all three A2B/B2A intents and a valid gamut LUT must pass",
  );

  const malformedIntent = minimalPdfxOutputProfile();
  let intentOffset = -1;
  for (let index = 0; index < malformedIntent.readUInt32BE(128); index++) {
    const entry = 132 + index * 12;
    if (malformedIntent.toString("latin1", entry, entry + 4) === "A2B2") {
      intentOffset = malformedIntent.readUInt32BE(entry + 4);
      break;
    }
  }
  assert.ok(intentOffset >= 0, "fixture must contain A2B2");
  malformedIntent[intentOffset + 8] = 3;
  assert.throws(
    () => IccProfile.parse(malformedIntent).validatePdfxOutputProfile(),
    /Canales LUT ICC incompatibles con el perfil/,
    "saturation intent must be parsed and validated rather than accepted by tag presence alone",
  );

  const malformedGamut = minimalPdfxOutputProfile(2);
  assert.throws(
    () => IccProfile.parse(malformedGamut).validatePdfxOutputProfile(),
    /Tag ICC gamt debe transformar tres canales PCS en un indicador de gamut de un canal/,
    "the gamut tag must return exactly one indicator channel",
  );
});

test("PDF/X rejects malformed mluc record alignment and unpaired UTF-16 surrogates", () => {
  const findTagOffset = (profile, signature) => {
    for (let index = 0; index < profile.readUInt32BE(128); index++) {
      const entry = 132 + index * 12;
      if (profile.toString("latin1", entry, entry + 4) === signature) {
        return profile.readUInt32BE(entry + 4);
      }
    }
    assert.fail("fixture must contain " + signature);
  };

  const unaligned = minimalPdfxOutputProfile();
  const cprtOffset = findTagOffset(unaligned, "cprt");
  unaligned.writeUInt32BE(29, cprtOffset + 24);
  assert.throws(
    () => IccProfile.parse(unaligned).validatePdfxOutputProfile(),
    /Tag ICC cprt mluc contiene un registro o una cadena fuera de límites/,
    "mluc string offsets must be two-byte aligned",
  );

  const unpairedSurrogate = minimalPdfxOutputProfile();
  const descOffset = findTagOffset(unpairedSurrogate, "desc");
  unpairedSurrogate.writeUInt16BE(0xd800, descOffset + 28);
  assert.throws(
    () => IccProfile.parse(unpairedSurrogate).validatePdfxOutputProfile(),
    /Tag ICC desc mluc contiene UTF-16 con surrogate incompleto/,
    "mluc must reject an unpaired high surrogate",
  );
});

function mlucTagWithLocales(records) {
  const encoded = records.map(({ language, country, value }) => ({
    language,
    country,
    bytes: Buffer.from(value, "utf16le").swap16(),
  }));
  const tableEnd = 16 + encoded.length * 12;
  const total = tableEnd + encoded.reduce((sum, record) => sum + record.bytes.length, 0);
  const tag = Buffer.alloc(total);
  tag.write("mluc", 0, "latin1");
  tag.writeUInt32BE(encoded.length, 8);
  tag.writeUInt32BE(12, 12);
  let offset = tableEnd;
  encoded.forEach((record, index) => {
    const entry = 16 + index * 12;
    tag.write(record.language, entry, "latin1");
    tag.write(record.country, entry + 2, "latin1");
    tag.writeUInt32BE(record.bytes.length, entry + 4);
    tag.writeUInt32BE(offset, entry + 8);
    record.bytes.copy(tag, offset);
    offset += record.bytes.length;
  });
  return tag;
}

test("ICC profile description prefers en-US and falls back to the first mluc locale", () => {
  const localized = IccProfile.parse(minimalPdfxOutputProfile(1, mlucTagWithLocales([
    { language: "fr", country: "FR", value: "Profil français" },
    { language: "en", country: "US", value: "English output profile" },
    { language: "de", country: "DE", value: "Deutsches Profil" },
  ])));
  assert.equal(localized.description(), "English output profile",
    "a later en-US record must be selected instead of blindly returning the first locale");

  const fallback = IccProfile.parse(minimalPdfxOutputProfile(1, mlucTagWithLocales([
    { language: "pt", country: "BR", value: "Perfil de saída" },
    { language: "de", country: "DE", value: "Ausgabeprofil" },
  ])));
  assert.equal(fallback.description(), "Perfil de saída",
    "when no English record exists, preserve the first declared locale");

  const englishFallback = IccProfile.parse(minimalPdfxOutputProfile(1, mlucTagWithLocales([
    { language: "pt", country: "BR", value: "Perfil de saída" },
    { language: "en", country: "GB", value: "English output profile (UK)" },
    { language: "de", country: "DE", value: "Deutsches Profil" },
  ])));
  assert.equal(englishFallback.description(), "English output profile (UK)",
    "when en-US is absent, prefer another English locale before unrelated locales");
});


function minimalDescTypeTag(valueBytes) {
  const tag = Buffer.alloc(12 + valueBytes.length);
  tag.write("desc", 0, "latin1");
  tag.writeUInt32BE(valueBytes.length, 8);
  Buffer.from(valueBytes).copy(tag, 12);
  return tag;
}

test("ICC v2 descType descriptions reject non-ASCII bytes", () => {
  const valid = minimalPdfxOutputProfile(1, minimalDescTypeTag([0x50, 0x72, 0x69, 0x6e, 0x74, 0]));
  valid[8] = 2;
  assert.equal(IccProfile.parse(valid).description(), "Print");

  const malformed = minimalPdfxOutputProfile(1, minimalDescTypeTag([0x50, 0x72, 0x80, 0x6e, 0x74, 0]));
  malformed[8] = 2;
  assert.equal(IccProfile.parse(malformed).description(), "",
    "descType ASCIIString must not expose bytes outside the 7-bit ASCII range");
});


test("ICC mluc descriptions reject malformed UTF-16 outside PDF/X validation", () => {
  const malformed = IccProfile.parse(minimalPdfxOutputProfile(1, mlucTagWithLocales([
    { language: "en", country: "US", value: "\uD800" },
  ])));
  assert.equal(malformed.description(), "",
    "generic ICC metadata access must not silently replace an unpaired UTF-16 surrogate");

  const valid = IccProfile.parse(minimalPdfxOutputProfile(1, mlucTagWithLocales([
    { language: "en", country: "US", value: "Print \u{1F5A8}" },
  ])));
  assert.equal(valid.description(), "Print \u{1F5A8}",
    "valid UTF-16 surrogate pairs must remain intact");
});


test("ICC mluc descriptions reject malformed tag headers and non-selected locale records", () => {
  const findTagOffset = (profile, signature) => {
    for (let index = 0; index < profile.readUInt32BE(128); index++) {
      const entry = 132 + index * 12;
      if (profile.toString("latin1", entry, entry + 4) === signature) {
        return profile.readUInt32BE(entry + 4);
      }
    }
    assert.fail("fixture must contain " + signature);
  };

  const reserved = minimalPdfxOutputProfile(1, mlucTagWithLocales([
    { language: "en", country: "US", value: "Valid description" },
  ]));
  reserved[findTagOffset(reserved, "desc") + 4] = 1;
  assert.equal(IccProfile.parse(reserved).description(), "",
    "mluc reserved header bytes must be zero even when a selected string is otherwise valid");

  const hiddenMalformedLocale = minimalPdfxOutputProfile(1, mlucTagWithLocales([
    { language: "en", country: "US", value: "Valid description" },
    { language: "fr", country: "FR", value: "Profil français" },
  ]));
  const descOffset = findTagOffset(hiddenMalformedLocale, "desc");
  const secondRecord = descOffset + 16 + 12;
  const secondStringOffset = hiddenMalformedLocale.readUInt32BE(secondRecord + 8);
  hiddenMalformedLocale.writeUInt16BE(0xd800, descOffset + secondStringOffset);
  assert.equal(IccProfile.parse(hiddenMalformedLocale).description(), "",
    "a valid en-US record must not hide malformed UTF-16 in another locale record");
});
