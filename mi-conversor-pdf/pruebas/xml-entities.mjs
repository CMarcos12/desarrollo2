import assert from "node:assert/strict";
import { parseXml, textOf } from "../dist/xml.js";

// XML predefined and numeric references must round-trip without corrupting text.
const valid = parseXml('<root>&amp; &lt; &gt; &quot; &apos; &#65; &#x1F642;</root>');
assert.equal(textOf(valid), '& < > " \' A 🙂');

for (const [label, source] of [
  ["entidad desconocida", "<root>&nbsp;</root>"],
  ["entidad sin punto y coma", "<root>&amp</root>"],
  ["referencia decimal cero", "<root>&#0;</root>"],
  ["referencia hexadecimal surrogate", "<root>&#xD800;</root>"],
  ["referencia fuera de Unicode", "<root>&#x110000;</root>"],
  ["referencia con formato inválido", "<root>&#xZZ;</root>"],
  ["ampersand sin escapar", "<root>texto & otro</root>"],
  ["control XML prohibido", "<root>\u0001</root>"],
]) {
  assert.throws(() => parseXml(source), /XML malformado/, label);
}

assert.equal(textOf(parseXml("<root>café 東京 العربية</root>")), "café 東京 العربية");
assert.equal(parseXml('<root value="&#x1F642;"/>').attrs.value, "🙂",
  "Las referencias Unicode también deben decodificarse en atributos");
assert.throws(() => parseXml('<root value="&unknown;"/>'), /entidad desconocida/,
  "Las entidades desconocidas en atributos también deben rechazarse");
assert.throws(() => parseXml("<root>\uD800</root>"), /carácter no permitido/,
  "Los sustitutos UTF-16 aislados no son caracteres XML válidos");
assert.throws(() => parseXml("<root>\uFFFE</root>"), /carácter no permitido/,
  "Los no-caracteres XML deben rechazarse");
process.stdout.write("XML entity validation: OK\n");
