import test from "node:test";
import assert from "node:assert/strict";
import { PdfDocument, buildSrgbProfile, FontCatalog, convertDocx, appendDocx, readDocx, renderDocx } from "../dist/index.js";
import { ZipReader } from "../dist/zip.js";

test("public JavaScript API exports the documented entry points", () => {
  for (const value of [PdfDocument, buildSrgbProfile, FontCatalog, convertDocx, appendDocx, readDocx, renderDocx]) {
    assert.equal(typeof value, "function");
  }
});

test("generates a structurally complete minimal PDF without requiring a font", () => {
  const doc = new PdfDocument({ title: "MiConversorPDF smoke test", date: new Date("2026-01-02T03:04:05Z") });
  const report = doc.report();
  assert.equal(report.pages, 1);
  assert.equal(report.profile, "pdf");
  const bytes = doc.toBuffer();
  const pdf = bytes.toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.7"));
  assert.match(pdf, /xref\n/);
  assert.match(pdf, /trailer\n/);
  assert.ok(pdf.trimEnd().endsWith("%%EOF"));
  assert.ok(bytes.length > 200);
  assert.throws(() => doc.toBuffer(), /ya fue generado/);
});

test("rejects unknown output profiles instead of silently falling back", () => {
  assert.throws(() => new PdfDocument({ profile: "not-a-profile" }), /Perfil desconocido/);
});

test("requires an ICC destination profile for PDF/X unless an output condition is declared", () => {
  assert.throws(() => new PdfDocument({ profile: "pdfx-4" }), /PDF\/X necesita un perfil ICC/);
});

test("builds an sRGB ICC profile with a valid ICC signature", () => {
  const profile = buildSrgbProfile();
  assert.ok(Buffer.isBuffer(profile));
  assert.ok(profile.length >= 132);
  assert.equal(profile.toString("latin1", 36, 40), "acsp");
});

test("rejects a malformed ZIP/DOCX container", () => {
  assert.throws(() => new ZipReader(Buffer.from("not a zip")), /No es un archivo ZIP\/DOCX válido/);
});
