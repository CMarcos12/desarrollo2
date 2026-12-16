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
    attachments: profile === "pdfa-3b" ? [{
      filename: "source-data.json",
      data: Buffer.from(JSON.stringify({ document: "MiConversorPDF", profile, archived: true }), "utf8"),
      mimeType: "application/json",
      relationship: "Data",
      description: "Datos estructurados asociados al documento",
      modDate: new Date("2026-12-16T00:00:00Z"),
    }] : undefined,
  });
  document.heading("MiConversorPDF · " + profile, 1);
  document.paragraph("Prueba de texto Unicode incrustado: áéíóú, ñ, ü, € y Ω.", { size: 11 });
  document.rect(48, 150, 180, 54, { fill: "#E8F0FA", stroke: "#234A72", lineWidth: 1 });
  document.paragraph("Formas vectoriales y contenido de página", { size: 10, color: "#234A72" });
  document.line(48, 220, 228, 220, { stroke: "#234A72", lineWidth: 1.5 });
  document.pageBreak();
  document.heading("Segunda página · " + profile, 2);
  document.paragraph("Verificación multipágina: texto, fuentes incrustadas y gráficos vectoriales.", { size: 10 });
  document.circle(90, 150, 24, { fill: "#DCEEDB", stroke: "#326B35", lineWidth: 1 });
  document.rect(140, 126, 90, 48, { fill: "#F8E7D8", stroke: "#9A4B21", lineWidth: 1 });
  const pdf = document.toBuffer();
  writeFileSync(directory + "/" + profile + ".pdf", pdf);
  process.stdout.write("Generated " + profile + " with embedded Unicode text: " + pdf.length + " bytes\n");
}
