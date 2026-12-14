import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { layoutParagraph } from "../dist/textlayout.js";
import { TtfFont } from "../dist/ttf.js";

const require = createRequire(import.meta.url);
const cjsText = require("../dist-cjs/textlayout.js");
const CjsTtfFont = require("../dist-cjs/ttf.js").TtfFont;

test("el ajuste de palabras largas conserva juntos los grafemas combinantes", () => {
  const data = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const font = new TtfFont(data);
  const provider = { pick: () => ({ ttf: font, fauxBold: false, fauxItalic: false }) };
  // q + COMBINING DOT ABOVE no se compone en NFC; cada pareja es un grafema.
  const grapheme = "q\u0307";
  const text = grapheme.repeat(80);
  const lines = layoutParagraph(
    [{ text, style: { font: "regular", size: 12, color: "#000000" } }],
    provider,
    { width: 18 },
  );
  const tokens = lines.flatMap((line) => line.tokens).filter((token) => token.kind === "word");

  assert.ok(lines.length > 1, "la palabra debe ocupar varias líneas");
  assert.ok(tokens.length > 1, "la palabra debe dividirse en varios fragmentos");
  assert.ok(
    tokens.every((token) => /^(?:q\u0307)+$/u.test(token.text)),
    "ningún fragmento debe separar la letra de su marca combinante",
  );
  assert.equal(tokens.map((token) => token.text).join(""), text, "no se debe perder ni duplicar texto");

  const cjsFont = new CjsTtfFont(data);
  const cjsProvider = { pick: () => ({ ttf: cjsFont, fauxBold: false, fauxItalic: false }) };
  const cjsLines = cjsText.layoutParagraph(
    [{ text, style: { font: "regular", size: 12, color: "#000000" } }],
    cjsProvider,
    { width: 18 },
  );
  assert.deepEqual(
    cjsLines.flatMap((line) => line.tokens).filter((token) => token.kind === "word").map((token) => token.text),
    tokens.map((token) => token.text),
    "CommonJS debe producir los mismos fragmentos Unicode que ESM",
  );
});
