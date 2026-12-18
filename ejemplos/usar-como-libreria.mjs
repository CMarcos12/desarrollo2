// Ejecutar tras compilar:
//   node ejemplos/usar-como-libreria.mjs RUTA/FuenteLatina.ttf [RUTA/FuenteArabe.ttf] [RUTA/FuenteIndica.ttf]
import { readFileSync, writeFileSync } from "node:fs";
import { PdfDocument, convertDocx } from "../dist/index.js";

const [latina, arabe, indica] = process.argv.slice(2);

// 1) Documento creado por código, con varios idiomas (las fuentes de respaldo se eligen por carácter)
const doc = new PdfDocument({
  profile: "pdfa-2b",                       // "pdf" | "cmyk" | "pdfa-1b|2b|3b" | "pdfx-1a|3|4"
  title: "Mi documento", author: "Tu nombre",
  fonts: { regular: readFileSync(latina) },
  fallbackFonts: [arabe, indica].filter(Boolean).map((f) => ({ regular: readFileSync(f) })),
  // Para imprenta con gestión de color ICC:
  //   profile: "pdfx-4", iccCmyk: readFileSync("FOGRA39.icc"), outputConditionIdentifier: "FOGRA39",
  //   colorManagement: { intent: "relative", blackPointCompensation: true },
});
doc.heading("Hola, mundo / مرحبا بالعالم / नमस्ते", 1);
doc.paragraph("Texto en español, con párrafos que se ajustan solos a la página.");
doc.paragraph("مرحبا بالعالم! هذا نص عربي يُكتب من اليمين إلى اليسار.", { lang: "ar" });   // RTL automático
doc.table({ headers: ["Producto", "Unidades"], rows: [["Teclado", 120], ["Monitor", 85]], align: ["start", "right"] });
doc.barChart({ title: "Ventas", data: [{ label: "Ene", value: 10 }, { label: "Feb", value: 14 }] });
doc.save("salida-ejemplo.pdf");

// 2) Convertir un .docx (usa el tamaño de página y márgenes del propio Word)
// const { doc: d, warnings } = convertDocx(readFileSync("informe.docx"), { profile: "pdfa-2b", fonts: { regular: readFileSync(latina) } });
// writeFileSync("informe.pdf", d.toBuffer()); console.log(warnings);
console.log("Listo: salida-ejemplo.pdf");
