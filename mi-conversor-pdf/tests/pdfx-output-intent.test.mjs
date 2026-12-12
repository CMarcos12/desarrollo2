import test from "node:test";
import assert from "node:assert/strict";
import { PdfDocument } from "../dist/document.js";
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
