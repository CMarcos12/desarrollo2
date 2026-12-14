import assert from "node:assert/strict";
import { parseXml, textOf } from "../dist/xml.js";

// XML predefined and numeric references must round-trip without corrupting text.
const valid = parseXml('<root>&amp; &lt; &gt; &quot; &apos; &#65; &#x1F642;</root>');
assert.equal(textOf(valid), '& < > " \' A 🙂');

for (const [label, source] of [
  ["entidad desconocida", "<root>&nbsp;</root>"],
  ["entidad con nombre heredado constructor", "<root>&constructor;</root>"],
  ["entidad con nombre heredado toString", "<root>&toString;</root>"],
  ["entidad con nombre heredado __proto__", "<root>&__proto__;</root>"],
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

 // XML S comprende solo U+0020, TAB, LF y CR (normalizado a LF).
for (const [label, source] of [
  ["NBSP entre nombre y atributo", '<root\u00A0value="x"/>'],
  ["NBSP alrededor del igual", '<root value\u00A0= "x"/>'],
  ["NBSP dentro de etiqueta de cierre", '<root></root\u00A0>'],
  ["separador Unicode entre atributos", '<root a="1"\u2003b="2"/>'],
  ["NBSP antes del cierre vacío", '<root\u00A0/>'],
]) {
  assert.throws(() => parseXml(source), /XML malformado/, label);
}
assert.equal(textOf(parseXml('<root a="1"\tb="2"\n/>')), "",
  "TAB y LF son separadores XML válidos en etiquetas y atributos");

// XML requiere al menos un carácter S entre atributos y no permite S tras </.
assert.throws(() => parseXml('<root a="1"b="2"/>'), /falta espacio XML/,
  "Los atributos consecutivos deben estar separados por espacio XML");
assert.throws(() => parseXml('<root></ root>'), /espacio no permitido antes del nombre/,
  "Una etiqueta de cierre no puede contener espacio entre </ y el nombre");
assert.throws(() => parseXml('<root></\troot>'), /espacio no permitido antes del nombre/,
  "Una etiqueta de cierre tampoco puede comenzar con TAB");
assert.equal(textOf(parseXml('<root a="1" b="2"></root \t>')), "",
  "Los espacios XML entre atributos y al final del nombre de cierre siguen permitidos");

assert.throws(() => parseXml("\u00A0<root/>"), /texto fuera del elemento raíz/,
  "NBSP fuera del elemento raíz no es espacio XML");
assert.throws(() => parseXml("<root/>\u2003"), /texto fuera del elemento raíz/,
  "El espacio em fuera del elemento raíz no es espacio XML");
assert.equal(textOf(parseXml(" \t\n<root/>\n ")), "",
  "Los espacios XML válidos fuera del elemento raíz siguen permitidos");



// Los límites del parser protegen contra documentos XML profundamente anidados
// o con cantidades desproporcionadas de nodos.
assert.throws(() => parseXml("<a><b><c/></b></a>", { maxDepth: 2 }), /profundidad máxima/,
  "Debe detener el XML que supera la profundidad configurada");
assert.throws(() => parseXml("<root><a/><b/></root>", { maxNodes: 2 }), /número máximo de elementos/,
  "Debe detener el XML que supera el número de elementos configurado");
assert.throws(() => parseXml("<root/>", { maxDepth: 0 }), /Límite XML inválido/,
  "Debe rechazar límites de profundidad inválidos");
assert.throws(() => parseXml("<root/>", { maxNodes: 1.5 }), /Límite XML inválido/,
  "Debe rechazar límites de nodos no enteros");
assert.equal(parseXml('<root value="&#x1F642;"/>').attrs.value, "🙂",
  "Las referencias Unicode también deben decodificarse en atributos");
assert.throws(() => parseXml('<root value="&unknown;"/>'), /entidad desconocida/,
  "Las entidades desconocidas en atributos también deben rechazarse");
assert.throws(() => parseXml("<root>\uD800</root>"), /carácter no permitido/,
  "Los sustitutos UTF-16 aislados no son caracteres XML válidos");
assert.throws(() => parseXml("<root>\uFFFE</root>"), /carácter no permitido/,
  "Los caracteres prohibidos por XML 1.0 deben rechazarse");

// La validación de caracteres literales debe cubrir también regiones que no
// pasan por el decodificador de texto normal.
assert.throws(() => parseXml("<root><![CDATA[\u0001]]></root>"), /carácter no permitido/,
  "CDATA no debe permitir controles XML prohibidos");
assert.throws(() => parseXml("<root><!--\u0001--></root>"), /carácter no permitido/,
  "Los comentarios no deben permitir controles XML prohibidos");
assert.throws(() => parseXml("<root><?test \u0001?></root>"), /carácter no permitido/,
  "Las instrucciones de procesamiento no deben permitir controles XML prohibidos");
assert.throws(() => parseXml("<root>antes]]>después</root>"), /secuencia.*no permitida/,
  "La secuencia CDATA de cierre no puede aparecer en texto normal");
assert.equal(textOf(parseXml("<root><![CDATA[&amp; 🙂]]></root>")), "&amp; 🙂",
  "CDATA conserva literalmente entidades y Unicode");

// XML 1.0 normaliza finales de línea antes de analizar y normaliza los
// espacios literales de atributos antes de expandir referencias de caracteres.
const normalized = parseXml("<root value='a\t b\r\nc&#x9;d&#xD;e'>x\r\ny\rz<![CDATA[uno\rdos]]></root>");
assert.equal(normalized.attrs.value, "a  b c\td\re");
assert.equal(textOf(normalized), "x\ny\nzuno\ndos");



assert.throws(() => parseXml("<root/>", { maxInputLength: 4 }), /longitud máxima/,
  "Debe rechazar documentos que superen el tamaño de entrada configurado");
assert.throws(() => parseXml("<root/>", { maxInputLength: 0 }), /Límite XML inválido/,
  "Debe rechazar límites de entrada inválidos");


// No aceptar declaraciones de marcado desconocidas ni declaraciones ENTITY.
assert.throws(() => parseXml("<root><!ENTITY x 'y'></root>"), /declaración de marcado no admitida/,
  "Las declaraciones ENTITY deben rechazarse explícitamente");
assert.throws(() => parseXml("<!BOGUS value><root/>"), /declaración de marcado no admitida/,
  "Las declaraciones de marcado desconocidas no deben ignorarse");
assert.equal(textOf(parseXml("<?xml version='1.0'?><!-- comentario --><root>válido</root>")), "válido",
  "La declaración XML, comentarios y contenido válido deben seguir funcionando");
assert.throws(() => parseXml("<root><!-- comentario ---></root>"), /guion final/,
  "Los comentarios XML no pueden terminar su contenido con un guion");
assert.throws(() => parseXml("<root><!-- comentario -- interno --></root>"), /secuencia.*comentario/,
  "Los comentarios XML no pueden contener dos guiones consecutivos");


// Las instrucciones de procesamiento tienen destino XML Name y separador
// obligatorio antes de los datos. La declaración XML solo puede aparecer al inicio.
assert.equal(textOf(parseXml('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><root><?build step?><value>ok</value></root>')), "ok");
assert.equal(textOf(parseXml('<?xml version="1.0"?><root><?target?></root>')), "");
for (const [label, source] of [
  ["destino vacío", "<??> <root/>"],
  ["destino inválido", "<?1target data?><root/>"],
  ["datos sin separador", "<?target?data?><root/>"],
  ["declaración XML tras espacio", " <?xml version='1.0'?><root/>"],
  ["declaración XML duplicada", "<?xml version='1.0'?><?xml version='1.0'?><root/>"],
  ["declaración XML fuera de lugar", "<root><?xml version='1.0'?></root>"],
  ["versión XML no admitida", "<?xml version='1.1'?><root/>"],
  ["declaración XML sin versión", "<?xml encoding='UTF-8'?><root/>"],
  ["orden incorrecto de declaración", "<?xml standalone='yes' version='1.0'?><root/>"],
]) {
  assert.throws(() => parseXml(source), /XML malformado/, label);
}

process.stdout.write("XML entity validation: OK\n");
