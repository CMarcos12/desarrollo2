import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import assert from "node:assert/strict";
function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return (value ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data = Buffer.alloc(0)) {
  const name = Buffer.from(type, "ascii");
  const output = Buffer.alloc(12 + data.length);
  output.writeUInt32BE(data.length, 0);
  name.copy(output, 4);
  data.copy(output, 8);
  output.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return output;
}
function transparentPng() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6; // RGBA
  const pixels = Buffer.from([0, 200, 40, 20, 128]); // filter byte + RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND"),
  ]);
}
const alphaFixture = transparentPng();
import { PdfDocument, IccProfile, ColorTransform, buildSrgbProfile, spotColor, deviceNColor } from "../dist/index.js";

const output = ".tmp/pdfx";
const cmykPath = "/usr/share/color/icc/colord/FOGRA39L_coated.icc";
const cmykBytes = readFileSync(cmykPath);
const cmyk = IccProfile.parse(cmykBytes);
if (cmyk.space !== "CMYK") throw new Error("FOGRA39L fixture is not CMYK");
if (!cmyk.hasLut("A2B") || !cmyk.hasLut("B2A")) throw new Error("FOGRA39L must expose A2B and B2A LUTs");
const xyz = cmyk.toXyz([0, 0, 0, 0], "relative");
const rgb = IccProfile.parse(buildSrgbProfile());
const roundTrip = rgb.fromXyz(xyz, "relative");
if (![...xyz, ...roundTrip].every(Number.isFinite)) throw new Error("ICC FOGRA39 conversion produced non-finite values");

 // Exercise relative BPC against the real FOGRA39L CMYK output profile, not only
 // synthetic ICC fixtures. Compare the dark end with BPC explicitly disabled.
 const fograWithBpc = new ColorTransform(rgb, cmyk, {
  intent: "relative", blackPointCompensation: true,
 });
 const fograWithoutBpc = new ColorTransform(rgb, cmyk, {
  intent: "relative", blackPointCompensation: false,
 });
 const bpcSamples = [
  [0, 0, 0],
  [0.01, 0.01, 0.01],
  [0.05, 0.05, 0.05],
  [0.15, 0.15, 0.15],
  [0.5, 0.5, 0.5],
  [1, 1, 1],
 ];
 let darkBpcDelta = 0;
 for (const sample of bpcSamples) {
  const withBpc = fograWithBpc.convertColor(sample);
  const withoutBpc = fograWithoutBpc.convertColor(sample);
  if (withBpc.length !== 4 || withoutBpc.length !== 4 ||
      ![...withBpc, ...withoutBpc].every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) {
    throw new Error("FOGRA39 relative BPC produced invalid CMYK components for " + sample.join(","));
  }
  if (sample[0] <= 0.05) {
   darkBpcDelta = Math.max(darkBpcDelta, ...withBpc.map((value, index) => Math.abs(value - withoutBpc[index])));
  }
 }
 if (darkBpcDelta < 0.00001) {
  throw new Error("FOGRA39 relative BPC did not measurably alter any tested shadow sample");
 }
 process.stdout.write("PASS ICC FOGRA39L relative BPC: finite CMYK output; maximum shadow delta=" + darkBpcDelta.toFixed(6) + "\\n");

const fontDirectory = "/usr/share/fonts/truetype/dejavu";
const fonts = {
  regular: readFileSync(fontDirectory + "/DejaVuSans.ttf"),
  bold: readFileSync(fontDirectory + "/DejaVuSans-Bold.ttf"),
};
mkdirSync(output, { recursive: true });
for (const profile of ["pdfx-1a", "pdfx-3", "pdfx-4"]) {
  for (const invalidIdentifier of ["   ", null]) {
    assert.throws(
      () => new PdfDocument({ profile, iccCmyk: cmykBytes, outputConditionIdentifier: invalidIdentifier }),
      /OutputConditionIdentifier de texto no vacío/,
      profile + " must reject an invalid output condition identifier",
    );
  }
  assert.throws(
    () => new PdfDocument({ profile, iccCmyk: cmykBytes, colorManagement: false }),
    /no permite desactivar la gestión ICC/,
    profile + " must not disable output-intent color management",
  );
  const mismatchedCmyk = Buffer.from(cmykBytes);
  mismatchedCmyk[0] ^= 1;
  assert.throws(
    () => new PdfDocument({ profile, iccCmyk: cmykBytes, colorManagement: { cmykProfile: mismatchedCmyk } }),
    /coincida exactamente con el ICC del OutputIntent/,
    profile + " must not convert images to a different CMYK profile than its OutputIntent",
  );
  const document = new PdfDocument({
    profile,
    iccCmyk: cmykBytes,
    outputConditionIdentifier: "FOGRA39L coated",
    title: "MiConversorPDF " + profile + " FOGRA39",
    author: "MiConversorPDF CI",
    creator: "MiConversorPDF CI",
    lang: "es-ES",
    fonts,
  });
  document.heading("MiConversorPDF · " + profile, 1);
  document.paragraph("Prueba PDF/X con ICC FOGRA39 y texto Unicode: áéíóú, ñ, ü, € y Ω.", { size: 11 });
  document.image(alphaFixture, { width: 24, height: 24 });
  document.rect(48, 190, 84, 22, { fill: spotColor("PANTONE 185 C", { c: 0, m: 91, y: 76, k: 0 }, 0.85, { overprint: true }) });
  document.rect(150, 190, 84, 22, { fill: deviceNColor(["PANTONE 185 C","PANTONE 286 C","PANTONE 347 C","PANTONE Orange 021 C","PANTONE 485 C","PANTONE Violet C","PANTONE 871 C","PANTONE 877 C"], [{"c":0,"m":91,"y":76,"k":0},{"c":100,"m":66,"y":0,"k":2},{"c":95,"m":0,"y":100,"k":0},{"c":0,"m":53,"y":100,"k":0},{"c":0,"m":95,"y":100,"k":0},{"c":75,"m":100,"y":0,"k":0},{"c":20,"m":30,"y":60,"k":10},{"c":0,"m":0,"y":0,"k":20}], [0.55,0.7,0.3,0.6,0.2,0.8,0.4,0.9], { overprint: true }) });
  document.pageBreak();
  document.heading("Segunda página · " + profile, 2);
  document.paragraph("La segunda página permite comprobar cajas, recursos y contenido sin depender de una única página.", { size: 10 });
  const pdf = document.toBuffer();
  const raw = pdf.toString("latin1");
  assert.match(raw, /\/ExtGState\s*<<\s*\/GSov\s+\d+\s+\d+\s+R\s*>>/, profile + " must expose the black-text overprint graphics state");
  assert.match(raw, /\/OP\s+true\s+\/op\s+true\s+\/OPM\s+1/, profile + " must enable fill and stroke overprint with OPM 1");
  assert.match(raw, /\/Separation \/PANTONE#20185#20C \/DeviceCMYK/, profile + " must preserve the named spot ink as a Separation color space");
  assert.match(raw, /\/ColorSpace\s*<<[^>]*\/CS1\s+\d+\s+\d+\s+R[^>]*>>/, profile + " must register the spot ink in page resources");
  assert.match(raw, /\/DeviceN\s+\[\/PANTONE#20185#20C\s+\/PANTONE#20286#20C\s+\/PANTONE#20347#20C\s+\/PANTONE#20Orange#20021#20C\s+\/PANTONE#20485#20C\s+\/PANTONE#20Violet#20C\s+\/PANTONE#20871#20C\s+\/PANTONE#20877#20C\s*\]\s+\/DeviceCMYK/, profile + " must preserve all eight DeviceN colorants");
  assert.doesNotMatch(raw, /\/CIDSet\b/, profile + " must omit optional CIDSet metadata that is not required by ISO 15930");
  const noOverprint = new PdfDocument({
    profile, iccCmyk: cmykBytes, outputConditionIdentifier: "FOGRA39L coated",
    overprintBlackText: false, fonts,
  });
  noOverprint.paragraph("Black text without overprint.", { size: 11 });
  const noOverprintPdf = noOverprint.toBuffer().toString("latin1");
  assert.doesNotMatch(noOverprintPdf, /\/ExtGState\b|\/GSov\b/, profile + " must honor overprintBlackText=false without emitting an unused graphics state");
  if (!raw.includes("/DestOutputProfile")) throw new Error(profile + " omitted the embedded ICC output profile");
  if (!raw.includes("/Metadata")) throw new Error(profile + " omitted its XMP metadata stream");
  if (!raw.includes("<pdf:Trapped>False</pdf:Trapped>")) throw new Error(profile + " omitted its XMP pdf:Trapped value");
  if (!/<xmpMM:DocumentID>uuid:[0-9a-f-]{36}<\/xmpMM:DocumentID>/.test(raw)) throw new Error(profile + " omitted its XMP xmpMM:DocumentID UUID");
  if (!/<xmpMM:InstanceID>uuid:[0-9a-f-]{36}<\/xmpMM:InstanceID>/.test(raw)) throw new Error(profile + " omitted its XMP xmpMM:InstanceID UUID");
  if (!/<xmpMM:VersionID>[^<]+<\/xmpMM:VersionID>/.test(raw)) throw new Error(profile + " omitted its XMP xmpMM:VersionID");
  if (!/<xmpMM:RenditionClass>[^<]+<\/xmpMM:RenditionClass>/.test(raw)) throw new Error(profile + " omitted its XMP xmpMM:RenditionClass");
  const xmpVersion = profile === "pdfx-1a" ? "PDF/X-1a:2003" : profile === "pdfx-3" ? "PDF/X-3:2003" : "PDF/X-4";
  const xmpNamespace = profile === "pdfx-4" ? "pdfxid" : "pdfx";
  if (!raw.includes("<" + xmpNamespace + ":GTS_PDFXVersion>" + xmpVersion + "</" + xmpNamespace + ":GTS_PDFXVersion>"))
    throw new Error(profile + " omitted its profile-specific XMP PDF/X identification");
  if (profile !== "pdfx-4" && raw.includes("<pdfxid:"))
    throw new Error(profile + " must not use the PDF/X-4 pdfxid XMP namespace");
  if (profile === "pdfx-4" && raw.includes("<pdfx:GTS_PDFXVersion>"))
    throw new Error(profile + " must use the PDF/X-4 pdfxid XMP namespace");
  if (!raw.includes("/GTS_PDFXVersion (" + xmpVersion + ")"))
    throw new Error(profile + " omitted its document-info PDF/X identification");
  if (raw.includes("GTS_PDFXConformance"))
    throw new Error(profile + " must not emit the legacy GTS_PDFXConformance property");
  writeFileSync(output + "/" + profile + ".pdf", pdf);

  // A syntactically valid negative fixture: rename the Catalog key without
  // changing byte length, so xref offsets remain valid while the mandatory
  // PDF/X OutputIntents entry is absent.
  const invalidPdf = Buffer.from(pdf);
  const outputIntentsKey = Buffer.from("/OutputIntents", "latin1");
  const unknownCatalogKey = Buffer.from("/OutputIntentz", "latin1");
  if (outputIntentsKey.length !== unknownCatalogKey.length)
    throw new Error("The negative PDF/X fixture mutation must preserve byte length");
  let outputIntentsCount = 0;
  let searchFrom = 0;
  while (true) {
    const offset = invalidPdf.indexOf(outputIntentsKey, searchFrom);
    if (offset < 0) break;
    unknownCatalogKey.copy(invalidPdf, offset);
    outputIntentsCount++;
    searchFrom = offset + unknownCatalogKey.length;
  }
  if (outputIntentsCount !== 1)
    throw new Error(profile + " expected exactly one Catalog /OutputIntents key, found " + outputIntentsCount);
  writeFileSync(output + "/" + profile + "-invalid.pdf", invalidPdf);
  process.stdout.write("Generated " + profile + " and negative missing-OutputIntents fixture: " + pdf.length + " bytes\n");
}

const strictCmyk = new PdfDocument({
  profile: "cmyk",
  iccCmyk: cmykBytes,
  requireIccColorManagement: true,
  title: "CMYK ICCBased integration fixture",
  author: "MiConversorPDF CI",
  creator: "MiConversorPDF CI",
  fonts,
  compress: false,
});
strictCmyk.heading("CMYK ICCBased integration", 1);
strictCmyk.paragraph("RGB text converted through the FOGRA39 output profile.", { color: "#D02020" });
strictCmyk.rect(48, 120, 120, 64, { fill: "#20A040", stroke: "#2040C0", lineWidth: 2 });
strictCmyk.rect(184, 120, 64, 64, { fill: spotColor("CI Spot Ink", { c: 0, m: 85, y: 70, k: 0 }, 0.8) });
strictCmyk.rect(260, 120, 64, 64, {
  fill: deviceNColor(
    ["CI Cyan", "CI Orange"],
    [{ c: 100, m: 0, y: 0, k: 0 }, { c: 0, m: 55, y: 100, k: 0 }],
    [0.7, 0.35],
  ),
});
strictCmyk.image(alphaFixture, { x: 48, y: 220, width: 72, height: 72 });
const strictReport = strictCmyk.report();
if (strictReport.warnings.some((warning) => warning.includes("conversión RGB→CMYK aproximada")))
  throw new Error("Strict CMYK integration fixture unexpectedly used approximate conversion");
if (strictReport.colorOperators.cmyk < 2 || strictReport.colorOperators.spot !== 2)
  throw new Error("Strict CMYK integration fixture did not account for process, Separation and DeviceN operators");
if (strictReport.colorOperators.rgb !== 0)
  throw new Error("Strict CMYK integration fixture retained RGB page operators");
if (strictReport.images.length !== 1 || strictReport.images[0].colorSpace !== "CMYK (ICCBased)" || !strictReport.images[0].converted)
  throw new Error("Strict CMYK integration fixture did not convert its RGBA image to ICCBased CMYK");
const strictPdf = strictCmyk.toBuffer();
const strictRaw = strictPdf.toString("latin1");
for (const token of ["/ICCBased", "/CSICC cs", "/CSICC CS", "/ColorSpace /CSICC", "/Separation /CI#20Spot#20Ink /CSICC", "/DeviceN ["])
  if (!strictRaw.includes(token)) throw new Error("Strict CMYK integration fixture omitted " + token);
const expectedRed = new ColorTransform(IccProfile.parse(buildSrgbProfile()), cmyk).convertColor([208 / 255, 32 / 255, 32 / 255]);
const emittedCmyk = strictRaw.split("/CSICC cs ").slice(1).map((segment) => segment.split(" scn", 1)[0].trim().split(" ").map(Number)).filter((values) => values.length === 4 && values.every(Number.isFinite));
if (!emittedCmyk.some((values) => values.every((value, index) => Math.abs(value - expectedRed[index]) <= 0.00051)))
  throw new Error("Emitted CMYK values do not match the FOGRA39 ICC transform for RGB #D02020");
writeFileSync(output + "/cmyk-icc-managed.pdf", strictPdf);
process.stdout.write("Generated strict ICCBased CMYK integration fixture with FOGRA39: " + strictPdf.length + " bytes\n");
