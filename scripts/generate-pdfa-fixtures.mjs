import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PdfDocument } from "../dist/index.js";

const directory = ".tmp/verapdf";
const fontDirectory = "/usr/share/fonts/truetype/dejavu";
const fonts = {
  regular: readFileSync(fontDirectory + "/DejaVuSans.ttf"),
  bold: readFileSync(fontDirectory + "/DejaVuSans-Bold.ttf"),
};
mkdirSync(directory, { recursive: true });

for (const profile of ["pdfa-1b", "pdfa-2b", "pdfa-3b"]) {
  const document = new PdfDocument({
    profile,
    title: "MiConversorPDF veraPDF fixture " + profile,
    author: "MiConversorPDF CI",
    creator: "MiConversorPDF CI",
    lang: "es-ES",
    fonts,
  });
  document.heading("MiConversorPDF · " + profile, 1);
  document.paragraph("Prueba de texto Unicode incrustado: áéíóú, ñ, ü, € y Ω.", { size: 11 });
  const pdf = document.toBuffer();
  writeFileSync(directory + "/" + profile + ".pdf", pdf);
  process.stdout.write("Generated " + profile + " with embedded Unicode text: " + pdf.length + " bytes\n");
}
