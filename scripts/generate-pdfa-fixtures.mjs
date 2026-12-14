import { mkdirSync, writeFileSync } from "node:fs";
import { PdfDocument } from "../dist/index.js";

const directory = ".tmp/verapdf";
mkdirSync(directory, { recursive: true });

for (const profile of ["pdfa-1b", "pdfa-2b", "pdfa-3b"]) {
  const pdf = new PdfDocument({
    profile,
    title: "MiConversorPDF veraPDF fixture " + profile,
    author: "MiConversorPDF CI",
    creator: "MiConversorPDF CI",
    lang: "es-ES",
  }).toBuffer();
  writeFileSync(directory + "/" + profile + ".pdf", pdf);
  process.stdout.write("Generated " + profile + ": " + pdf.length + " bytes\n");
}
