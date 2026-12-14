import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PdfDocument, IccProfile, buildSrgbProfile } from "../dist/index.js";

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

const fontDirectory = "/usr/share/fonts/truetype/dejavu";
const fonts = {
  regular: readFileSync(fontDirectory + "/DejaVuSans.ttf"),
  bold: readFileSync(fontDirectory + "/DejaVuSans-Bold.ttf"),
};
mkdirSync(output, { recursive: true });
for (const profile of ["pdfx-1a", "pdfx-3", "pdfx-4"]) {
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
  const pdf = document.toBuffer();
  if (!pdf.toString("latin1").includes("/DestOutputProfile")) throw new Error(profile + " omitted the embedded ICC output profile");
  writeFileSync(output + "/" + profile + ".pdf", pdf);
  process.stdout.write("Generated " + profile + " with FOGRA39 ICC: " + pdf.length + " bytes\n");
}
