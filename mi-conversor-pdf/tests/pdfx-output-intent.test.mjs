import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PdfDocument } from "../dist/document.js";
import { jpegInfo } from "../dist/jpeg.js";
import { buildSrgbProfile } from "../dist/icc.js";

test("PDF/X no acepta una condición de salida como sustituto del ICC CMYK", () => {
  assert.throws(
    () => new PdfDocument({ profile: "pdfx-1a", outputConditionIdentifier: "FOGRA39" }),
    /requiere un perfil ICC CMYK de salida/i,
  );
});

test("PDF/X rechaza un perfil ICC RGB presentado como perfil CMYK", () => {
  assert.throws(
    () => new PdfDocument({ profile: "pdfx-4", iccCmyk: buildSrgbProfile() }),
    /no es un perfil ICC CMYK válido/i,
  );
});

test("inserta un OutputIntent CMYK cuando se proporciona un ICC real", () => {
  const jpeg = readFileSync(new URL("../pruebas/img/cmyk_fogra.jpg", import.meta.url));
  const iccCmyk = jpegInfo(jpeg).icc;
  assert.ok(iccCmyk, "el fixture CMYK debe contener un perfil ICC");
  const doc = new PdfDocument({ profile: "pdfx-4", iccCmyk, colorManagement: false });
  const pdf = doc.toBuffer();
  const source = pdf.toString("latin1");
  assert.ok(source.includes("/DestOutputProfile"));
  assert.ok(source.includes("/N 4"));
});

test("inserta OutputIntent CMYK en los tres perfiles PDF/X", () => {
  const jpeg = readFileSync(new URL("../pruebas/img/cmyk_fogra.jpg", import.meta.url));
  const iccCmyk = jpegInfo(jpeg).icc;
  assert.ok(iccCmyk);
  for (const profile of ["pdfx-1a", "pdfx-3", "pdfx-4"]) {
    const pdf = new PdfDocument({ profile, iccCmyk, colorManagement: false }).toBuffer();
    const source = pdf.toString("latin1");
    assert.ok(source.includes("/DestOutputProfile"), profile);
    assert.ok(source.includes("/GTS_PDFX"), profile);
    assert.ok(source.includes("/N 4"), profile);
  }
});
