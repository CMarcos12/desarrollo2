import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { FontCatalog, PdfDocument, convertDocx } from "../dist/index.js";

const root = resolve(import.meta.dirname, "..");
const temp = mkdtempSync(join(tmpdir(), "mi-conversor-pdf-"));

function checkPdf(buffer, label) {
  assert.ok(buffer.length > 500, label + ": PDF demasiado pequeño");
  assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-", label + ": cabecera PDF inválida");
  assert.ok(buffer.subarray(-1024).toString("latin1").includes("%%EOF"), label + ": falta EOF");
  assert.ok(/startxref\\s+\\d+\\s+%%EOF/.test(buffer.subarray(-1024).toString("latin1")), label + ": xref final inválido");
}

try {
  // Prueba directa de la API pública: texto, tabla, gráfico, paginación y PDF/A.
  const catalog = new FontCatalog();
  assert.ok(catalog.files > 0, "El entorno de prueba debe disponer de al menos una fuente del sistema");
  const doc = new PdfDocument({
    profile: "pdfa-2b",
    title: "Prueba automatizada MiConversorPDF",
    author: "CI",
    lang: "es",
    fontCatalog: catalog,
    date: new Date("2026-01-02T03:04:05Z"),
  });
  doc.heading("Prueba de generación", 1);
  doc.paragraph("Texto en español: áéíóú, ñ, signos ¿¡ y caracteres Unicode.");
  doc.table({ headers: ["Campo", "Valor"], rows: [["versión", "2.1.0"], ["estado", "correcto"]] });
  doc.barChart({ title: "Datos", data: [{ label: "A", value: 3 }, { label: "B", value: 7 }] });
  doc.pageBreak();
  doc.paragraph("Segunda página.");
  const report = doc.report();
  assert.equal(report.profile, "pdfa-2b");
  assert.equal(report.pages, 2);
  const directPdf = doc.toBuffer();
  checkPdf(directPdf, "API directa");
  assert.ok(directPdf.includes(Buffer.from("pdfaid:part")), "PDF/A debe incluir metadatos de identificación");

  // Conversión DOCX mediante la API, manteniendo el modelo y las advertencias públicas.
  const docxPath = join(root, "pruebas", "prueba.docx");
  const converted = convertDocx(readFileSync(docxPath), { fontCatalog: catalog, profile: "pdf" });
  assert.ok(Array.isArray(converted.warnings));
  checkPdf(converted.doc.toBuffer(), "convertDocx");

  // Integración CLI para cada formato de entrada presente en las fixtures.
  const inputs = [
    "pruebas/prueba.docx",
    "pruebas/cuadros_tablas.docx",
    "pruebas/tabulaciones.docx",
    "pruebas/realista.docx",
    "pruebas/anclados.docx",
    "pruebas/columnas.docx",
    "ejemplos/informe.json",
    "ejemplos/datos.csv",
    "ejemplos/foto.jpg",
    "ejemplos/logo.png",
    "pruebas/img/paleta.gif",
    "pruebas/img/foto.bmp",
  ];
  for (const input of inputs) {
    const out = join(temp, input.replaceAll("/", "_"));
    execFileSync(process.execPath, [
      join(root, "dist", "cli.js"),
      join(root, input),
      "--formato", "pdf",
      "--salida", out,
    ], { cwd: root, stdio: "pipe" });
    const pdfs = readdirSync(out).filter((f) => f.endsWith(".pdf"));
    assert.equal(pdfs.length, 1, input + ": la CLI debe generar exactamente un PDF");
    checkPdf(readFileSync(join(out, pdfs[0])), "CLI " + input);
  }

  console.log("OK: API pública, PDF/A-2b, conversión DOCX y 12 entradas de CLI.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
