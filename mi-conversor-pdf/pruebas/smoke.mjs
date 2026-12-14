import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { deflateRawSync } from "node:zlib";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FontCatalog, PdfDocument, IccProfile, ColorTransform, buildSrgbProfile, appendDocx, convertDocx, readDocx, renderDocx } from "../dist/index.js";
import { ZipReader } from "../dist/zip.js";
import { parseXml, textOf } from "../dist/xml.js";
import { decodePng, pngInfo } from "../dist/png.js";
import { decodeBmp } from "../dist/bmp.js";
import { decodeGif } from "../dist/gif.js";
import { decodeJpeg, jpegInfo } from "../dist/jpeg.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temp = mkdtempSync(join(tmpdir(), "mi-conversor-pdf-"));
const pngCrcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  pngCrcTable[n] = c >>> 0;
}
function updatePngChunkCrc(buf, offset) {
  const length = buf.readUInt32BE(offset);
  let crc = 0xffffffff;
  for (let i = offset + 4; i < offset + 8 + length; i++) crc = pngCrcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  buf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, offset + 8 + length);
}


const pngFixture = readFileSync(join(root, "ejemplos", "logo.png"));
const bmpFixture = readFileSync(join(root, "pruebas", "img", "foto.bmp"));
assert.ok(decodeBmp(bmpFixture).width > 0, "El BMP válido debe decodificarse");
const oversizedBmp = Buffer.from(bmpFixture);
oversizedBmp.writeInt32LE(100_000, 18);
oversizedBmp.writeInt32LE(100_000, 22);
assert.throws(() => decodeBmp(oversizedBmp), /Dimensiones BMP fuera de los límites/,
  "El decodificador BMP debe limitar las asignaciones por dimensiones");

const gifFixture = readFileSync(join(root, "pruebas", "img", "paleta.gif"));
assert.ok(decodeGif(gifFixture).width > 0, "El GIF válido debe decodificarse");
const oversizedGif = Buffer.from(gifFixture);
oversizedGif.writeUInt16LE(65535, 6);
oversizedGif.writeUInt16LE(65535, 8);
assert.throws(() => decodeGif(oversizedGif), /Dimensiones GIF fuera de los límites/,
  "El decodificador GIF debe limitar las asignaciones por dimensiones");

const jpegFixture = readFileSync(join(root, "pruebas", "img", "srgb.jpg"));
assert.ok(jpegInfo(jpegFixture).width > 0, "La cabecera JPEG válida debe analizarse");
const oversizedJpeg = Buffer.from(jpegFixture);
let jpegMarker = 2;
while (jpegMarker + 4 <= oversizedJpeg.length) {
  if (oversizedJpeg[jpegMarker] !== 0xff) { jpegMarker++; continue; }
  const marker = oversizedJpeg[jpegMarker + 1];
  if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { jpegMarker += 2; continue; }
  const segmentLength = oversizedJpeg.readUInt16BE(jpegMarker + 2);
  if (segmentLength < 2 || jpegMarker + 2 + segmentLength > oversizedJpeg.length) break;
  if ([0xc0, 0xc1, 0xc2].includes(marker)) {
    oversizedJpeg.writeUInt16BE(65535, jpegMarker + 5);
    oversizedJpeg.writeUInt16BE(65535, jpegMarker + 7);
    break;
  }
  jpegMarker += 2 + segmentLength;
}
assert.throws(() => decodeJpeg(oversizedJpeg), /Dimensiones JPEG fuera de los límites/,
  "El decodificador JPEG debe rechazar imágenes que excedan el límite de memoria");
const invalidSamplingJpeg = Buffer.from(jpegFixture);
let samplingMarker = 2;
while (samplingMarker + 4 <= invalidSamplingJpeg.length) {
  if (invalidSamplingJpeg[samplingMarker] !== 0xff) { samplingMarker++; continue; }
  const marker = invalidSamplingJpeg[samplingMarker + 1];
  if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { samplingMarker += 2; continue; }
  const segmentLength = invalidSamplingJpeg.readUInt16BE(samplingMarker + 2);
  if (segmentLength < 2 || samplingMarker + 2 + segmentLength > invalidSamplingJpeg.length) break;
  if ([0xc0, 0xc1, 0xc2].includes(marker)) {
    invalidSamplingJpeg[samplingMarker + 11] = 0x50;
    break;
  }
  samplingMarker += 2 + segmentLength;
}
assert.throws(() => decodeJpeg(invalidSamplingJpeg), /Factores de muestreo JPEG inválidos/,
  "El decodificador JPEG debe rechazar factores de muestreo que amplían las asignaciones");


assert.ok(decodePng(pngFixture).width > 0, "El PNG válido de ejemplo debe decodificarse");
assert.ok(pngInfo(pngFixture).height > 0, "La lectura de metadatos PNG debe aceptar la fixture");
const corruptPngCrc = Buffer.from(pngFixture);
corruptPngCrc[29] ^= 0xff;
assert.throws(() => decodePng(corruptPngCrc), /CRC de chunk PNG inválido/,
  "El decodificador debe rechazar chunks con CRC incorrecto");
const truncatedPngChunk = Buffer.from(pngFixture);
truncatedPngChunk.writeUInt32BE(0xffffffff, 33);
assert.throws(() => decodePng(truncatedPngChunk), /Chunk PNG truncado/,
  "El decodificador debe rechazar longitudes de chunk que excedan el archivo");
assert.throws(() => pngInfo(truncatedPngChunk), /Chunk PNG truncado/,
  "El lector de metadatos debe rechazar chunks truncados");
const oversizedPng = Buffer.from(pngFixture);
oversizedPng.writeUInt32BE(0xffffffff, 16);
updatePngChunkCrc(oversizedPng, 8);
assert.throws(() => decodePng(oversizedPng), /Dimensiones PNG fuera de los límites/,
  "El decodificador debe rechazar dimensiones que desborden los límites de memoria");

/* El parser XML debe terminar con un error acotado ante entradas malformadas,
 * nunca retroceder el cursor ni dejar un bucle infinito. */
const parsedXml = parseXml('\uFEFF<?xml version="1.0"?><root note="a > b"><item><![CDATA[x < y]]></item><label>Tom &amp; Ana</label></root>');
assert.equal(parsedXml.attrs.note, "a > b", "El signo > dentro de un atributo no debe cerrar la etiqueta");
assert.equal(textOf(parsedXml), "x < yTom & Ana", "Deben conservarse CDATA y entidades XML");
const malformedXmlCases = [
  ["comentario", "<root><!-- comentario sin cierre", /comentario sin cierre/],
  ["CDATA", "<root><![CDATA[texto sin cierre", /CDATA sin cierre/],
  ["instrucción", "<?xml version='1.0'<root/>", /instrucción de procesamiento sin cierre/],
  ["etiqueta", "<root attr='sin cierre></root>", /etiqueta sin cierre/],
  ["cierre cruzado", "<root><child></root>", /se esperaba/],
  ["elemento abierto", "<root><child/></root", /etiqueta sin cierre/],
  ["raíz duplicada", "<root/><second/>", /más de un elemento raíz/],
  ["DOCTYPE", "<!DOCTYPE root><root/>", /DOCTYPE no está admitido/],
  ["nombre de elemento inválido", "<1root/>", /nombre de elemento inválido/],
  ["nombre de atributo inválido", '<root bad@name="x"/>', /nombre de atributo inválido/],
  ["nombre QName con dos separadores", "<root><a:b:c/></root>", /nombre de elemento inválido/],
  ["prefijo QName vacío", "<:root/>", /nombre de elemento inválido/],
];
for (const [label, input, expected] of malformedXmlCases) {
  assert.throws(() => parseXml(input), expected, "XML malformado (" + label + ") debe rechazarse");
}
assert.equal(textOf(parseXml("<raíz><東京>válido</東京></raíz>")), "válido",
  "Los nombres XML válidos deben conservar letras Unicode");

// Una firma EOCD falsa dentro del comentario ZIP no debe ocultar el EOCD real.
const zipWithComment = makeZip([["safe.txt", Buffer.from("contenido") ]]);
const fakeEocdInComment = Buffer.alloc(22);
fakeEocdInComment.writeUInt32LE(0x06054b50, 0);
const realEocdOffset = zipWithComment.length - 22;
zipWithComment.writeUInt16LE(fakeEocdInComment.length, realEocdOffset + 20);
const zipWithFakeCommentSignature = Buffer.concat([zipWithComment, fakeEocdInComment]);
const commentReader = new ZipReader(zipWithFakeCommentSignature);
assert.deepEqual(commentReader.names(), ["safe.txt"],
  "El lector ZIP debe ignorar firmas EOCD falsas dentro del comentario");
assert.equal(commentReader.text("safe.txt"), "contenido",
  "El EOCD real debe conservar accesibles las entradas del archivo");

// Las opciones de compresión deflate no son válidas para entradas almacenadas.
const storedWithDeflateFlags = makeZip([["stored.txt", Buffer.from("plain")]]);
const storedLocalOffset = 0;
const storedCentralOffset = storedWithDeflateFlags.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
storedWithDeflateFlags.writeUInt16LE(0x0002, storedLocalOffset + 6);
storedWithDeflateFlags.writeUInt16LE(0x0002, storedCentralOffset + 8);
storedWithDeflateFlags.writeUInt16LE(0, storedLocalOffset + 8);
storedWithDeflateFlags.writeUInt16LE(0, storedCentralOffset + 10);
assert.throws(() => new ZipReader(storedWithDeflateFlags), /Opciones deflate inválidas/,
  "Las opciones deflate no deben aceptarse con el método almacenado");

// El método almacenado exige tamaños comprimido y original idénticos; rechazar
// la inconsistencia desde el directorio central, antes de copiar los datos.
const storedSizeMismatch = makeZip([["stored-size.txt", Buffer.from("plain")]]);
const storedSizeMismatchCentral = storedSizeMismatch.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
storedSizeMismatch.writeUInt16LE(0, 8); // método local: almacenado
storedSizeMismatch.writeUInt16LE(0, storedSizeMismatchCentral + 10); // método central
storedSizeMismatch.writeUInt32LE(6, 18); // tamaño comprimido local != usize (5)
storedSizeMismatch.writeUInt32LE(6, storedSizeMismatchCentral + 20); // tamaño comprimido central
assert.throws(() => new ZipReader(storedSizeMismatch), /Tamaños comprimido y descomprimido incompatibles/,
  "Una entrada ZIP almacenada con tamaños distintos debe rechazarse al abrir el paquete");

// Los nombres ZIP no deben introducir rutas ambiguas ni secuencias UTF-8 inválidas.
for (const unsafeName of ["../outside.xml", "/absolute.xml", "C:/outside.xml", "word\\escape.xml", "word/./document.xml", "word//document.xml", "word/../outside.xml", "word/a?.xml", "word/a#.xml"]) {
  assert.throws(() => new ZipReader(makeZip([[unsafeName, Buffer.from("x")]])),
    /Nombre de entrada ZIP no válido|Ruta de entrada ZIP no válida/,
    "Debe rechazarse el nombre ZIP inseguro " + JSON.stringify(unsafeName));
}
const invalidUtf8Zip = makeZip([["word/a.xml", Buffer.from("x")]]);
const invalidUtf8LocalName = invalidUtf8Zip.indexOf(Buffer.from("word/a.xml"));
const invalidUtf8CentralName = invalidUtf8Zip.lastIndexOf(Buffer.from("word/a.xml"));
invalidUtf8Zip[invalidUtf8LocalName + 5] = 0xff;
invalidUtf8Zip[invalidUtf8CentralName + 5] = 0xff;
invalidUtf8Zip.writeUInt16LE(0x0800, 6);
invalidUtf8Zip.writeUInt16LE(0x0800, invalidUtf8Zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 8);
assert.throws(() => new ZipReader(invalidUtf8Zip), /UTF-8 inválido/,
  "Debe rechazarse un nombre marcado UTF-8 con bytes malformados");

// No interpretar como ZIP convencional variantes cifradas o con datos parcheados.
for (const [flag, label] of [
  [0x0001, "cifrado"], [0x0010, "deflate mejorado"], [0x0020, "datos parcheados"],
  [0x0040, "cifrado fuerte"], [0x0080, "indicador reservado"], [0x2000, "cabecera cifrada"],
  [0x8000, "indicador reservado alto"],
]) {
  const unsupportedZip = makeZip([["blocked.txt", Buffer.from("no debe leerse")]]);
  const realCentral = unsupportedZip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.ok(realCentral >= 0, "El ZIP de prueba debe tener directorio central");
  unsupportedZip.writeUInt16LE(flag, 6);
  unsupportedZip.writeUInt16LE(flag, realCentral + 8);
  assert.throws(() => new ZipReader(unsupportedZip), /Indicadores ZIP no soportados/,
    "Debe rechazarse el indicador ZIP de " + label);
}

// Los atributos numéricos OOXML deben ser decimales finitos: Number() acepta
// Infinity, hexadecimales y exponentes que pueden contaminar la geometría PDF.
const invalidNumericDocx = readDocx(makeZip([
  ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:r><w:t>NUMERIC_GUARD</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="Infinity" w:h="1e309"/></w:sectPr></w:body></w:document>')],
]));
assert.equal(invalidNumericDocx.sections[0].w, 595.3,
  "Una anchura de página OOXML no finita debe usar el valor seguro predeterminado");
assert.equal(invalidNumericDocx.sections[0].h, 841.9,
  "Una altura de página OOXML en notación exponencial debe usar el valor seguro predeterminado");
const invalidColumnNumberDocx = readDocx(makeZip([
  ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:r><w:t>NUMERIC_COLUMNS</w:t></w:r></w:p><w:sectPr><w:cols w:num="0x2"/></w:sectPr></w:body></w:document>')],
]));
assert.equal(invalidColumnNumberDocx.sections[0].cols, undefined,
  "Un número de columnas hexadecimal debe rechazarse y dejar una sola columna");
assert.ok(invalidColumnNumberDocx.warnings.some((warning) => warning.includes("entero positivo seguro")),
  "El atributo de columnas inválido debe generar un warning claro");

// Los destinos de relaciones OOXML se resuelven dentro de la raíz ZIP.
// Rechazar traversal literal/codificado y esquemas evita referencias fuera del paquete.
for (const [label, target] of [
  ["traversal", "../../outside.xml"],
  ["traversal codificado", "%2e%2e/%2e%2e/outside.xml"],
  ["separador Windows codificado", "..%5coutside.xml"],
  ["escape porcentual inválido", "%ZZ/outside.xml"],
  ["esquema", "file:///outside.xml"],
  ["separador Windows", "..\\\\outside.xml"],
]) {
  const relationDocx = readDocx(makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p/><w:sectPr><w:headerReference w:type="default" r:id="rIdUnsafe"/></w:sectPr></w:body></w:document>')],
    ["word/_rels/document.xml.rels", Buffer.from('<Relationships><Relationship Id="rIdUnsafe" Target="' + target.replaceAll("&", "&amp;").replaceAll('"', "&quot;") + '" Type="header"/></Relationships>')],
  ]));
  assert.ok(relationDocx.warnings.some((warning) => warning.includes("destino interno inseguro")),
    "La relación DOCX debe rechazar destino peligroso: " + label);
}

// Los Id de relaciones OOXML son únicos y TargetMode solo admite
// los valores definidos por OPC. No aceptar duplicados evita que el último
// nodo XML sobrescriba silenciosamente una relación anterior.
const duplicateRelationshipDocx = readDocx(makeZip([
  ["word/document.xml", Buffer.from('<w:document><w:body><w:p/><w:sectPr><w:headerReference w:type="default" r:id="rIdDuplicate"/></w:sectPr></w:body></w:document>')],
  ["word/_rels/document.xml.rels", Buffer.from('<Relationships><Relationship Id="rIdDuplicate" Target="header1.xml" Type="header"/><Relationship Id="rIdDuplicate" Target="header2.xml" Type="header"/></Relationships>')],
  ["word/header1.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>HEADER_ONE</w:t></w:r></w:p></w:hdr>')],
  ["word/header2.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>HEADER_TWO</w:t></w:r></w:p></w:hdr>')],
]));
assert.ok(duplicateRelationshipDocx.warnings.some((warning) => warning.includes("Id duplicado")),
  "Las relaciones con Id duplicado deben invalidarse y advertirse");
assert.ok(duplicateRelationshipDocx.warnings.some((warning) => warning.includes("no existe")),
  "Una referencia a un Id de relación duplicado debe quedar sin resolver");

const invalidRelationshipModeDocx = readDocx(makeZip([
  ["word/document.xml", Buffer.from('<w:document><w:body><w:p/><w:sectPr><w:headerReference w:type="default" r:id="rIdMode"/></w:sectPr></w:body></w:document>')],
  ["word/_rels/document.xml.rels", Buffer.from('<Relationships><Relationship Id="rIdMode" Target="header.xml" TargetMode="external" Type="header"/></Relationships>')],
  ["word/header.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>SHOULD_NOT_LOAD</w:t></w:r></w:p></w:hdr>')],
]));
assert.ok(invalidRelationshipModeDocx.warnings.some((warning) => warning.includes("TargetMode no válido")),
  "TargetMode con capitalización o valor no definido por OPC debe rechazarse");
assert.ok(invalidRelationshipModeDocx.warnings.some((warning) => warning.includes("no existe")),
  "Una relación con TargetMode inválido no debe proporcionar un encabezado");

// La unicidad de rId también cubre relaciones externas. Una relación
// externa duplicada no puede dejar viva una referencia interna del mismo Id,
// independientemente del orden de los nodos en .rels.
for (const [label, relationships] of [
  ["interna y luego externa", '<Relationship Id="rIdMixed" Target="header.xml" Type="header"/><Relationship Id="rIdMixed" Target="https://example.invalid/header.xml" TargetMode="External" Type="header"/>'],
  ["externa y luego interna", '<Relationship Id="rIdMixed" Target="https://example.invalid/header.xml" TargetMode="External" Type="header"/><Relationship Id="rIdMixed" Target="header.xml" Type="header"/>'],
]) {
  const mixedDuplicateDocx = readDocx(makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p/><w:sectPr><w:headerReference w:type="default" r:id="rIdMixed"/></w:sectPr></w:body></w:document>')],
    ["word/_rels/document.xml.rels", Buffer.from('<Relationships>' + relationships + '</Relationships>')],
    ["word/header.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>MUST_NOT_LOAD</w:t></w:r></w:p></w:hdr>')],
  ]));
  assert.ok(mixedDuplicateDocx.warnings.some((warning) => warning.includes("Id duplicado")),
    "La unicidad de Id debe abarcar relaciones externas: " + label);
  assert.ok(mixedDuplicateDocx.warnings.some((warning) => warning.includes("no existe")),
    "Un Id duplicado interno/externo no debe resolver encabezado: " + label);
}

// Un nodo malformado que ya declara un Id consume ese identificador:
 // un segundo nodo válido no puede rehabilitarlo.
const missingTargetDuplicateDocx = readDocx(makeZip([
  ["word/document.xml", Buffer.from('<w:document><w:body><w:p/><w:sectPr><w:headerReference w:type="default" r:id="rIdMissingTarget"/></w:sectPr></w:body></w:document>')],
  ["word/_rels/document.xml.rels", Buffer.from('<Relationships><Relationship Id="rIdMissingTarget" Type="header"/><Relationship Id="rIdMissingTarget" Target="header.xml" Type="header"/></Relationships>')],
  ["word/header.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>MUST_NOT_LOAD_MISSING_TARGET</w:t></w:r></w:p></w:hdr>')],
]));
assert.ok(missingTargetDuplicateDocx.warnings.some((warning) => warning.includes("sin Target")),
  "Una relación sin Target debe advertirse");
assert.ok(missingTargetDuplicateDocx.warnings.some((warning) => warning.includes("Id duplicado")),
  "Un Id declarado por una relación malformada debe seguir siendo único");
assert.ok(missingTargetDuplicateDocx.warnings.some((warning) => warning.includes("no existe")),
  "Una relación duplicada tras un nodo sin Target no debe resolver encabezado");

// Las columnas desiguales deben conservar sus proporciones al avanzar y al
// restaurar el flujo de una sola columna.
const unequalColumns = new PdfDocument();
unequalColumns.setColumns(2, 20, [1, 2]);
const fullWidth = unequalColumns.pageWidth - unequalColumns.pageMargins.left - unequalColumns.pageMargins.right - 20;
const firstColumnWidth = unequalColumns.pageWidth - unequalColumns.margins.left - unequalColumns.margins.right;
assert.ok(Math.abs(firstColumnWidth / fullWidth - 1 / 3) < 0.001, "La primera columna debe ocupar un tercio del ancho disponible");
unequalColumns.columnBreak();
const secondColumnWidth = unequalColumns.pageWidth - unequalColumns.margins.left - unequalColumns.margins.right;
assert.ok(Math.abs(secondColumnWidth / fullWidth - 2 / 3) < 0.001, "La segunda columna debe ocupar dos tercios del ancho disponible");
unequalColumns.setColumns(1);
assert.equal(unequalColumns.margins.left, unequalColumns.pageMargins.left, "Al volver a una columna deben restaurarse los márgenes originales");

const continuousShortSecond = new PdfDocument();
continuousShortSecond.setColumns(2, 18);
continuousShortSecond.spacer(120);
const firstColumnEnd = continuousShortSecond.y;
continuousShortSecond.columnBreak();
continuousShortSecond.spacer(24);
const secondColumnEnd = continuousShortSecond.y;
assert.ok(firstColumnEnd > secondColumnEnd, "La primera columna del caso de regresión debe terminar más abajo");
continuousShortSecond.setColumns(1);
assert.equal(continuousShortSecond.y, firstColumnEnd,
  "Una sección continua de dos a una columna debe empezar debajo del contenido más profundo, no del cursor de la última columna");

const automaticColumnFlow = new PdfDocument();
automaticColumnFlow.setColumns(2, 18);
automaticColumnFlow.spacer(110);
const automaticFirstEnd = automaticColumnFlow.y;
automaticColumnFlow.ensureRoom(1000);
assert.equal(automaticColumnFlow.y, automaticColumnFlow.pageMargins.top,
  "El salto automático debe colocar el flujo en el inicio de la segunda columna");
automaticColumnFlow.spacer(20);
automaticColumnFlow.setColumns(1);
assert.equal(automaticColumnFlow.y, automaticFirstEnd,
  "El cambio de sección debe incluir la altura de las columnas avanzadas automáticamente");

const continuousLongSecond = new PdfDocument();
continuousLongSecond.setColumns(2, 18);
continuousLongSecond.spacer(24);
continuousLongSecond.columnBreak();
continuousLongSecond.spacer(120);
const longSecondEnd = continuousLongSecond.y;
continuousLongSecond.setColumns(1);
assert.equal(continuousLongSecond.y, longSecondEnd,
  "La transición continua debe conservar el extremo de la columna activa cuando esta es la más profunda");

const diagnosticCatalog = new FontCatalog();
assert.ok(diagnosticCatalog.files > 0, "La CI debe instalar fuentes TrueType para las pruebas DOCX");
assert.ok(diagnosticCatalog.font("Arial", "regular"), "El catálogo debe resolver Arial mediante una fuente sustituta");
assert.ok(diagnosticCatalog.fallbackFor("latin", undefined, "regular").length > 0, "El catálogo debe ofrecer fuentes latinas de respaldo");
const continuousDocxLayout = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: diagnosticCatalog });
const continuousDocxText = "Contenido extenso de la primera columna para comprobar el cambio continuo de sección sin superposición. ".repeat(6);
renderDocx(continuousDocxLayout, {
  blocks: [
    { t: "p", spans: [{ text: continuousDocxText }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    { t: "cb" },
    { t: "p", spans: [{ text: "Contenido breve de la segunda columna." }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    { t: "section", index: 1 },
    { t: "p", spans: [{ text: "El texto de la sección continua debe comenzar después de ambas columnas." }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
  ],
  sections: [
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, cols: { n: 2, gap: 18 } },
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "continuous" },
  ],
  header: [], footer: [], warnings: [],
});
assert.ok(continuousDocxLayout.y > 250,
  "renderDocx debe conservar la altura ocupada por la primera columna al pasar a una sección continua de una columna");
checkPdf(continuousDocxLayout.toBuffer(), "DOCX sección continua de dos a una columna");

// keepLines: un párrafo que cabe en una página completa, pero no en el
// espacio restante de una sección multicolumna continua, debe pasar a una
// página nueva y no fragmentarse ni colocarse en la segunda columna.
const keepLinesContinuous = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: diagnosticCatalog });
keepLinesContinuous.spacer(300);
keepLinesContinuous.setColumns(2, 18);
keepLinesContinuous.spacer(115);
const keepLinesText = Array.from({ length: 24 }, (_, i) => "KLC_" + String(i).padStart(3, "0")).join(" ");
keepLinesContinuous.paragraph(keepLinesText, { size: 10, lineHeight: 1.2, keepLines: true, widowControl: false, spaceAfter: 0 });
assert.equal(keepLinesContinuous.pageCount, 2,
  "keepLines debe mover a página nueva el párrafo que no cabe en la altura restante de la columna");
const keepLinesPath = join(temp, "keep-lines-seccion-continua.pdf");
const keepLinesBytes = keepLinesContinuous.toBuffer();
writeFileSync(keepLinesPath, keepLinesBytes);
const keepLinesExtracted = verifyPdfFile(keepLinesPath, "keepLines en sección continua", ["KLC_000", "KLC_023"]);
assert.equal((keepLinesExtracted.match(/KLC_/g) ?? []).length, 24,
  "keepLines debe conservar los 24 marcadores del párrafo al saltar de página");


// keepNext debe mantener un párrafo y su siguiente párrafo como unidad cuando
// ambos caben en una columna/página, incluso si el segundo ocupa muchas líneas.
const keepNextDoc = new PdfDocument({ pageSize: [300, 300], margin: 30, fontCatalog: diagnosticCatalog });
keepNextDoc.spacer(175);
const keepNextBody = Array.from({ length: 100 }, () => "BODY").join(" ");
renderDocx(keepNextDoc, {
  blocks: [
    { t: "p", spans: [{ text: "KEEP_NEXT_HEADING" }], st: { size: 14, keepNext: true, spaceAfter: 0 }, pageBreakBefore: false },
    { t: "p", spans: [{ text: "KEEP_NEXT_SUBHEADING" }], st: { size: 11, keepNext: true, spaceAfter: 0 }, pageBreakBefore: false },
    { t: "p", spans: [{ text: keepNextBody }], st: { size: 10, spaceAfter: 0 }, pageBreakBefore: false },
  ],
  sections: [{ w: 300, h: 300, top: 30, right: 30, bottom: 30, left: 30, header: 0, footer: 0 }],
  header: [], footer: [], warnings: [],
});
assert.equal(keepNextDoc.pageCount, 2,
  "keepNext debe trasladar el encabezado junto al párrafo siguiente cuando la cadena no cabe en el espacio restante");
const keepNextPath = join(temp, "keep-next-chain.pdf");
writeFileSync(keepNextPath, keepNextDoc.toBuffer());
const keepNextExtracted = verifyPdfFile(keepNextPath, "keepNext de varias líneas", ["KEEP_NEXT_HEADING", "KEEP_NEXT_SUBHEADING", "BODY"]);
const keepNextPages = keepNextExtracted.split("\f");
assert.ok(keepNextPages.some((page) => page.includes("KEEP_NEXT_HEADING") && page.includes("KEEP_NEXT_SUBHEADING") && page.includes("BODY")),
  "El encabezado keepNext y el cuerpo completo deben comenzar en la misma página");

// El parser debe conservar keepNext, widowControl y pageBreakBefore del XML.
const paragraphFlagsEntries = [
  ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:pPr><w:pStyle w:val="KeepHeading"/></w:pPr><w:r><w:t>FLAGS_ONE</w:t></w:r></w:p><w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:t>FLAGS_TWO</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
  ["word/styles.xml", Buffer.from('<w:styles><w:style w:type="paragraph" w:styleId="KeepHeading"><w:pPr><w:keepNext/><w:widowControl w:val="0"/></w:pPr></w:style></w:styles>')],
];
const paragraphFlagsModel = readDocx(makeZip(paragraphFlagsEntries));
assert.equal(paragraphFlagsModel.blocks[0].st.keepNext, true, "w:keepNext debe conservarse en el estilo del párrafo");
assert.equal(paragraphFlagsModel.blocks[0].st.widowControl, false, "w:widowControl w:val=0 debe desactivar el control de viudas");
assert.equal(paragraphFlagsModel.blocks[1].pageBreakBefore, true, "w:pageBreakBefore debe conservarse en el modelo del párrafo");
const flagsDoc = new PdfDocument({ pageSize: [300, 300], margin: 30, fontCatalog: diagnosticCatalog });
flagsDoc.spacer(195);
renderDocx(flagsDoc, paragraphFlagsModel);
assert.equal(flagsDoc.pageCount, 2,
  "pageBreakBefore debe prevalecer sobre keepNext y no crear una página adicional");
const flagsPath = join(temp, "paragraph-flags-precedence.pdf");
writeFileSync(flagsPath, flagsDoc.toBuffer());
const flagsExtracted = verifyPdfFile(flagsPath, "precedencia pageBreakBefore/keepNext", ["FLAGS_ONE", "FLAGS_TWO"]);
const flagsPages = flagsExtracted.split("\f");
assert.ok(flagsPages.some((page) => page.includes("FLAGS_ONE")) &&
  flagsPages.some((page) => page.includes("FLAGS_TWO")) &&
  !flagsPages.some((page) => page.includes("FLAGS_ONE") && page.includes("FLAGS_TWO")),
  "pageBreakBefore debe separar el segundo párrafo sin desplazar el primero a una página adicional");

// Un salto de sección nextColumn debe usar la columna siguiente sin reiniciar
// el flujo debajo de la columna más profunda ni crear una página innecesaria.
const nextColumnDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: diagnosticCatalog });
renderDocx(nextColumnDoc, {
  blocks: [
    { t: "p", spans: [{ text: "FIRSTMARKER" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    { t: "section", index: 1 },
    { t: "p", spans: [{ text: "SECONDMARKER" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
  ],
  sections: [
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, cols: { n: 2, gap: 20 } },
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "nextColumn", cols: { n: 2, gap: 20 } },
  ],
  header: [], footer: [], warnings: [],
});
assert.equal(nextColumnDoc.pageCount, 1, "nextColumn debe conservar la página si hay otra columna disponible");
const nextColumnPath = join(temp, "docx-next-column.pdf");
const nextColumnBytes = nextColumnDoc.toBuffer();
writeFileSync(nextColumnPath, nextColumnBytes);
checkPdf(nextColumnBytes, "DOCX salto de sección nextColumn");
const nextColumnBbox = execFileSync("pdftotext", ["-bbox", nextColumnPath, "-"], { encoding: "utf8" });
const firstColumnX = Number(nextColumnBbox.match(/<word xMin="([0-9.]+)"[^>]*>FIRSTMARKER<\/word>/)?.[1]);
const secondColumnX = Number(nextColumnBbox.match(/<word xMin="([0-9.]+)"[^>]*>SECONDMARKER<\/word>/)?.[1]);
assert.ok(Number.isFinite(firstColumnX) && Number.isFinite(secondColumnX) && secondColumnX > firstColumnX + 100,
  `El contenido de nextColumn debe aparecer físicamente en la columna derecha (izquierda=${firstColumnX}, derecha=${secondColumnX})`);

const nextColumnExhausted = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: diagnosticCatalog });
renderDocx(nextColumnExhausted, {
  blocks: [
    { t: "p", spans: [{ text: "NEXT_COLUMN_EXHAUSTED_FIRST" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    { t: "section", index: 1 },
    { t: "p", spans: [{ text: "NEXT_COLUMN_EXHAUSTED_SECOND" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
  ],
  sections: [
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, cols: { n: 1, gap: 0 } },
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "nextColumn", cols: { n: 1, gap: 0 } },
  ],
  header: [], footer: [], warnings: [],
});
assert.equal(nextColumnExhausted.pageCount, 2, "nextColumn debe crear página nueva cuando no existe una columna siguiente");

const nextColumnLayoutChange = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: diagnosticCatalog });
const nextColumnLayoutModel = {
  blocks: [
    { t: "p", spans: [{ text: "NEXT_COLUMN_LAYOUT_OLD" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    { t: "section", index: 1 },
    { t: "p", spans: [{ text: "NEXT_COLUMN_LAYOUT_NEW" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
  ],
  sections: [
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, cols: { n: 2, gap: 20 } },
    { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "nextColumn", cols: { n: 3, gap: 16 } },
  ],
  header: [], footer: [], warnings: [],
};
renderDocx(nextColumnLayoutChange, nextColumnLayoutModel);
assert.equal(nextColumnLayoutChange.pageCount, 2,
  "Un nextColumn que cambia la distribución de columnas debe comenzar una página nueva");
assert.ok(nextColumnLayoutModel.warnings.some((warning) => warning.includes("distribución de columnas")),
  "El fallback por cambio de columnas debe quedar documentado en warnings");



const continuousMultiToMulti = new PdfDocument();
continuousMultiToMulti.setColumns(2, 18);
continuousMultiToMulti.spacer(100);
continuousMultiToMulti.columnBreak();
continuousMultiToMulti.spacer(20);
continuousMultiToMulti.setColumns(3, 12);
assert.equal(continuousMultiToMulti.y, continuousMultiToMulti.pageMargins.top + 100,
  "El cambio entre secciones multicolumna debe comenzar después de la columna previa más profunda");

const resetColumnTracking = new PdfDocument();
resetColumnTracking.setColumns(2, 18);
resetColumnTracking.spacer(100);
resetColumnTracking.columnBreak();
resetColumnTracking.spacer(100);
resetColumnTracking.columnBreak();
assert.equal(resetColumnTracking.y, resetColumnTracking.margins.top,
  "Al saltar a otra página debe reiniciarse la altura registrada de las columnas");
resetColumnTracking.setColumns(1);
assert.equal(resetColumnTracking.y, resetColumnTracking.margins.top,
  "Una transición en la página nueva no debe heredar alturas de la página anterior");

const sectionAfterColumns = new PdfDocument();
const pageMarginsBeforeColumns = { ...sectionAfterColumns.margins };
sectionAfterColumns.setColumns(2, 18);
sectionAfterColumns.columnBreak();
sectionAfterColumns.section();
assert.deepEqual(sectionAfterColumns.margins, pageMarginsBeforeColumns,
  "Una sección nueva de página debe restaurar los márgenes completos, no heredar los de la última columna");
assert.equal(sectionAfterColumns.contentWidth,
  sectionAfterColumns.pageWidth - pageMarginsBeforeColumns.left - pageMarginsBeforeColumns.right,
  "El ancho de contenido de la nueva sección debe usar el ancho de página completo");
assert.throws(() => unequalColumns.setColumns(2, -1), /Configuración de columnas inválida/, "Los espacios de columna negativos deben rechazarse");
assert.throws(() => unequalColumns.setColumns(2, 20, [1]), /anchuras de columna deben ser positivas/, "La cantidad de proporciones debe coincidir con el número de columnas");
assert.throws(() => unequalColumns.setColumns(2, 20, [1, 0]), /anchuras de columna deben ser positivas/, "Las proporciones de anchura deben ser estrictamente positivas");
assert.throws(() => unequalColumns.setColumns(2.5), /Configuración de columnas inválida/, "El número de columnas debe ser entero");

const atomicColumns = new PdfDocument();
const originalColumnMargins = { ...atomicColumns.margins };
assert.throws(() => atomicColumns.setColumns(2, 1e308), /espacio disponible no alcanza/,
  "Un espacio entre columnas que desborda el ancho de página debe rechazarse");
assert.deepEqual(atomicColumns.margins, originalColumnMargins,
  "Una configuración de columnas inválida no debe modificar los márgenes");
assert.throws(() => atomicColumns.setColumns(2, 18, [1e308, 1e308]), /suma de las anchuras/,
  "La suma de proporciones que desborda el rango numérico debe rechazarse");
assert.deepEqual(atomicColumns.margins, originalColumnMargins,
  "Una suma de proporciones inválida tampoco debe dejar el documento en estado parcial");


function checkPdf(buffer, label) {
  assert.ok(buffer.length > 500, label + ": PDF demasiado pequeño");
  assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-", label + ": cabecera PDF inválida");
  const tail = buffer.subarray(-1024).toString("latin1");
  assert.ok(tail.includes("%%EOF"), label + ": falta EOF");
  assert.ok(/startxref\s+\d+\s+%%EOF/.test(tail), label + ": xref final inválido");
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries, options = {}) {
  const locals = [], centrals = [];
  const dataDescriptor = options.dataDescriptor === true;
  let offset = 0;
  for (const [name, raw] of entries) {
    const filename = Buffer.from(name);
    const data = Buffer.from(raw);
    const compressed = deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(dataDescriptor ? 0x0008 : 0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(dataDescriptor ? 0 : crc, 14);
    local.writeUInt32LE(dataDescriptor ? 0 : compressed.length, 18);
    local.writeUInt32LE(dataDescriptor ? 0 : data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    locals.push(local, filename, compressed);
    if (dataDescriptor) {
      const signedDescriptor = options.dataDescriptorSignature !== false;
      const descriptor = Buffer.alloc(signedDescriptor ? 16 : 12);
      const shift = signedDescriptor ? 4 : 0;
      if (signedDescriptor) descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc, shift);
      descriptor.writeUInt32LE(compressed.length, shift + 4);
      descriptor.writeUInt32LE(data.length, shift + 8);
      locals.push(descriptor);
    }
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(dataDescriptor ? 0x0008 : 0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(filename.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, filename);
    offset += local.length + filename.length + compressed.length + (dataDescriptor ? (options.dataDescriptorSignature === false ? 12 : 16) : 0);
  }
  const centralData = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralData.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralData, eocd]);
}

function verifyPdfFile(path, label, expectedText = []) {
  execFileSync("qpdf", ["--check", path], { stdio: "pipe" });
  const info = execFileSync("pdfinfo", [path], { encoding: "utf8" });
  const pages = Number(info.match(/^Pages:\s+(\d+)/m)?.[1] ?? 0);
  assert.ok(pages > 0, label + ": pdfinfo no detectó páginas");
  const extracted = execFileSync("pdftotext", [path, "-"], { encoding: "utf8" });
  for (const sample of expectedText) {
    assert.ok(extracted.includes(sample), label + ": no se pudo extraer el texto " + JSON.stringify(sample));
  }
  return extracted;
}

try {
  const catalog = diagnosticCatalog;
  // Las referencias predeterminadas se resuelven por sección y se heredan.
  const sectionRefsZip = makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:footerReference w:type="default" r:id="rId3"/></w:sectPr></w:pPr><w:r><w:t>UNO</w:t></w:r></w:p><w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId4"/></w:sectPr></w:pPr><w:r><w:t>DOS</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
    ["word/_rels/document.xml.rels", Buffer.from('<Relationships><Relationship Id="rId1" Target="header1.xml"/><Relationship Id="rId2" Target="header2.xml"/><Relationship Id="rId3" Target="footer1.xml"/><Relationship Id="rId4" Target="footer2.xml"/></Relationships>')],
    ["word/header1.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>HEADER_REF_ONE</w:t></w:r></w:p></w:hdr>')],
    ["word/header2.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>HEADER_REF_TWO</w:t></w:r></w:p></w:hdr>')],
    ["word/footer1.xml", Buffer.from('<w:ftr><w:p><w:r><w:t>FOOTER_REF_ONE</w:t></w:r></w:p></w:ftr>')],
    ["word/footer2.xml", Buffer.from('<w:ftr><w:p><w:r><w:t>FOOTER_REF_TWO</w:t></w:r></w:p></w:ftr>')],
  ]);
  const sectionRefsModel = readDocx(sectionRefsZip);
  const blockText = (blocks) => blocks.map((b) => b.t === "p" ? b.spans.map((span) => span.text).join("") : "").join("");
  assert.equal(sectionRefsModel.sections.length, 3, "El DOCX sintético debe producir tres secciones");
  assert.equal(blockText(sectionRefsModel.sections[0].headerBlocks), "HEADER_REF_ONE");
  assert.equal(blockText(sectionRefsModel.sections[1].headerBlocks), "HEADER_REF_TWO");
  assert.equal(blockText(sectionRefsModel.sections[2].headerBlocks), "HEADER_REF_TWO", "La tercera sección debe heredar el encabezado omitido");
  assert.equal(blockText(sectionRefsModel.sections[0].footerBlocks), "FOOTER_REF_ONE");
  assert.equal(blockText(sectionRefsModel.sections[1].footerBlocks), "FOOTER_REF_TWO");
  assert.equal(blockText(sectionRefsModel.sections[2].footerBlocks), "FOOTER_REF_TWO", "La tercera sección debe heredar el pie omitido");

  // Una relación de encabezado/pie rota no debe pasar inadvertida: se conserva
  // la variante como definida (sin fallback visual) y se informa el problema.
  const brokenHeaderModel = readDocx(makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:pPr><w:sectPr><w:headerReference w:type="first" r:id="missingHeader"/></w:sectPr></w:pPr><w:r><w:t>DOC_BROKEN_HF</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
    ["word/_rels/document.xml.rels", Buffer.from('<Relationships/>')],
  ]));
  assert.equal(brokenHeaderModel.sections[0].headerFirstDefined, true,
    "Una referencia first explícita debe seguir marcada aunque su relación esté rota");
  assert.equal(brokenHeaderModel.sections[0].headerFirstBlocks.length, 0,
    "Una relación first rota debe producir una variante vacía segura");
  assert.ok(brokenHeaderModel.warnings.some((warning) => warning.includes("missingHeader") && warning.includes("no existe")),
    "Una relación de encabezado inexistente debe generar una advertencia identificable");

  const missingHeaderPartModel = readDocx(makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="missingPart"/></w:sectPr></w:pPr><w:r><w:t>DOC_MISSING_HF_PART</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
    ["word/_rels/document.xml.rels", Buffer.from('<Relationships><Relationship Id="missingPart" Target="header-missing.xml"/></Relationships>')],
  ]));
  assert.ok(missingHeaderPartModel.warnings.some((warning) => warning.includes("missingPart") && warning.includes("header-missing.xml")),
    "Una relación cuyo archivo destino no está empaquetado debe generar una advertencia");

  const sectionTypeXml = (value) => makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:pPr><w:sectPr><w:type w:val="' + value + '"/></w:sectPr></w:pPr><w:r><w:t>TIPO_SECCION</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
  ]);
  const validNextColumnType = readDocx(sectionTypeXml("nextColumn"));
  assert.equal(validNextColumnType.sections[0].type, "nextColumn", "El parser debe conservar el tipo nextColumn");
  const invalidSectionType = readDocx(sectionTypeXml("unknownBreak"));
  assert.equal(invalidSectionType.sections[0].type, "nextPage", "Un tipo de sección desconocido debe usar el fallback seguro nextPage");
  assert.ok(invalidSectionType.warnings.some((warning) => warning.includes("w:type")),
    "Un tipo de sección desconocido debe generar una advertencia");

  // Las variantes first/even se leen por separado y respetan la activación OOXML.
  const specialHeadersZip = makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:pPr><w:sectPr><w:titlePg/><w:headerReference w:type="default" r:id="rD"/><w:headerReference w:type="first" r:id="rF"/><w:headerReference w:type="even" r:id="rE"/><w:footerReference w:type="default" r:id="fD"/><w:footerReference w:type="first" r:id="fF"/><w:footerReference w:type="even" r:id="fE"/></w:sectPr></w:pPr><w:r><w:t>VARIANTES</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
    ["word/settings.xml", Buffer.from('<w:settings><w:evenAndOddHeaders/></w:settings>')],
    ["word/_rels/document.xml.rels", Buffer.from('<Relationships><Relationship Id="rD" Target="header-default.xml"/><Relationship Id="rF" Target="header-first.xml"/><Relationship Id="rE" Target="header-even.xml"/><Relationship Id="fD" Target="footer-default.xml"/><Relationship Id="fF" Target="footer-first.xml"/><Relationship Id="fE" Target="footer-even.xml"/></Relationships>')],
    ["word/header-default.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>H_DEFAULT</w:t></w:r></w:p></w:hdr>')],
    ["word/header-first.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>H_FIRST</w:t></w:r></w:p></w:hdr>')],
    ["word/header-even.xml", Buffer.from('<w:hdr><w:p><w:r><w:t>H_EVEN</w:t></w:r></w:p></w:hdr>')],
    ["word/footer-default.xml", Buffer.from('<w:ftr><w:p><w:r><w:t>F_DEFAULT</w:t></w:r></w:p></w:ftr>')],
    ["word/footer-first.xml", Buffer.from('<w:ftr><w:p><w:r><w:t>F_FIRST</w:t></w:r></w:p></w:ftr>')],
    ["word/footer-even.xml", Buffer.from('<w:ftr><w:p><w:r><w:t>F_EVEN</w:t></w:r></w:p></w:ftr>')],
  ]);
  const specialHeadersModel = readDocx(specialHeadersZip);
  assert.equal(specialHeadersModel.evenAndOddHeaders, true, "settings debe activar encabezados y pies pares");
  assert.equal(specialHeadersModel.sections[0].titlePage, true, "titlePg debe activar la variante first");
  assert.equal(blockText(specialHeadersModel.sections[0].headerFirstBlocks), "H_FIRST");
  assert.equal(blockText(specialHeadersModel.sections[0].headerEvenBlocks), "H_EVEN");
  assert.equal(blockText(specialHeadersModel.sections[0].footerFirstBlocks), "F_FIRST");
  assert.equal(blockText(specialHeadersModel.sections[0].footerEvenBlocks), "F_EVEN");
  assert.equal(specialHeadersModel.sections.length, 2, "El fixture debe contener una segunda sección sin referencias");
  assert.equal(blockText(specialHeadersModel.sections[1].headerBlocks), "H_DEFAULT", "La variante predeterminada debe heredarse");
  assert.equal(blockText(specialHeadersModel.sections[1].headerFirstBlocks), "H_FIRST", "La variante first debe heredarse independientemente");
  assert.equal(blockText(specialHeadersModel.sections[1].headerEvenBlocks), "H_EVEN", "La variante even debe heredarse independientemente");
  assert.equal(blockText(specialHeadersModel.sections[1].footerFirstBlocks), "F_FIRST");
  assert.equal(blockText(specialHeadersModel.sections[1].footerEvenBlocks), "F_EVEN");
  assert.equal(specialHeadersModel.sections[0].headerFirstDefined, true, "La referencia first debe quedar marcada aunque su archivo esté vacío");
  assert.equal(specialHeadersModel.sections[1].headerFirstDefined, true, "La definición first debe heredarse entre secciones");
  assert.equal(specialHeadersModel.sections[0].headerEvenDefined, true, "La referencia even debe quedar marcada");
  assert.equal(specialHeadersModel.sections[1].footerEvenDefined, true, "La definición del pie even debe heredarse");

  // Una variante OOXML referenciada puede estar vacía intencionalmente. Debe
  // suprimir la variante predeterminada y esa decisión vacía debe heredarse.
  const specialHeadersReader = new ZipReader(specialHeadersZip);
  const emptyVariantEntries = specialHeadersReader.names().map((name) => {
    const data = specialHeadersReader.read(name);
    const emptyParts = new Map([
      ["word/header-first.xml", '<w:hdr/>'],
      ["word/header-even.xml", '<w:hdr/>'],
      ["word/footer-first.xml", '<w:ftr/>'],
      ["word/footer-even.xml", '<w:ftr/>'],
    ]);
    return [name, emptyParts.has(name) ? Buffer.from(emptyParts.get(name)) : data];
  });
  const emptyVariantModel = readDocx(makeZip(emptyVariantEntries));
  for (const key of ["headerFirstDefined", "footerFirstDefined", "headerEvenDefined", "footerEvenDefined"]) {
    assert.equal(emptyVariantModel.sections[0][key], true, `La variante vacía ${key} debe conservar su definición`);
    assert.equal(emptyVariantModel.sections[1][key], true, `La variante vacía ${key} debe heredarse en la segunda sección`);
  }
  assert.equal(emptyVariantModel.sections[0].headerFirstBlocks.length, 0, "El archivo first vacío debe producir una lista vacía");
  assert.equal(emptyVariantModel.sections[0].headerEvenBlocks.length, 0, "El archivo even vacío debe producir una lista vacía");

  const emptyVariantDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(emptyVariantDoc, {
    blocks: [
      { t: "p", spans: [{ text: "EMPTY_VARIANT_PAGE_ONE" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "pb" },
      { t: "p", spans: [{ text: "EMPTY_VARIANT_PAGE_TWO" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "pb" },
      { t: "p", spans: [{ text: "EMPTY_VARIANT_PAGE_THREE" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [{
      w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18,
      titlePage: true,
      headerBlocks: [{ t: "p", spans: [{ text: "EMPTY_VARIANT_DEFAULT_HEADER" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      footerBlocks: [{ t: "p", spans: [{ text: "EMPTY_VARIANT_DEFAULT_FOOTER" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      headerFirstBlocks: [], footerFirstBlocks: [], headerEvenBlocks: [], footerEvenBlocks: [],
      headerFirstDefined: true, footerFirstDefined: true, headerEvenDefined: true, footerEvenDefined: true,
    }],
    header: [], footer: [], evenAndOddHeaders: true, warnings: [],
  });
  const emptyVariantPath = join(temp, "docx-variantes-vacias.pdf");
  writeFileSync(emptyVariantPath, emptyVariantDoc.toBuffer());
  const emptyVariantPages = [1, 2, 3].map((page) => execFileSync(
    "pdftotext", ["-f", String(page), "-l", String(page), emptyVariantPath, "-"], { encoding: "utf8" },
  ));
  assert.ok(!emptyVariantPages[0].includes("EMPTY_VARIANT_DEFAULT_HEADER") && !emptyVariantPages[0].includes("EMPTY_VARIANT_DEFAULT_FOOTER"),
    "Las variantes first vacías deben dejar en blanco encabezado y pie de la primera página");
  assert.ok(!emptyVariantPages[1].includes("EMPTY_VARIANT_DEFAULT_HEADER") && !emptyVariantPages[1].includes("EMPTY_VARIANT_DEFAULT_FOOTER"),
    "Las variantes even vacías deben dejar en blanco encabezado y pie de la página par");
  assert.ok(emptyVariantPages[2].includes("EMPTY_VARIANT_DEFAULT_HEADER") && emptyVariantPages[2].includes("EMPTY_VARIANT_DEFAULT_FOOTER"),
    "La página impar posterior debe recuperar las variantes predeterminadas");

  const specialVariantDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(specialVariantDoc, {
    blocks: [
      { t: "p", spans: [{ text: "CUERPO_PAGINA_UNO" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "pb" },
      { t: "p", spans: [{ text: "CUERPO_PAGINA_DOS" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "pb" },
      { t: "p", spans: [{ text: "CUERPO_PAGINA_TRES" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [{
      w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18,
      titlePage: true, headerBlocks: [{ t: "p", spans: [{ text: "H_DEFAULT" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      footerBlocks: [{ t: "p", spans: [{ text: "F_DEFAULT" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      headerFirstBlocks: [{ t: "p", spans: [{ text: "H_FIRST" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      footerFirstBlocks: [{ t: "p", spans: [{ text: "F_FIRST" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      headerEvenBlocks: [{ t: "p", spans: [{ text: "H_EVEN" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      footerEvenBlocks: [{ t: "p", spans: [{ text: "F_EVEN" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
    }],
    header: [], footer: [], evenAndOddHeaders: true, warnings: [],
  });
  assert.equal(specialVariantDoc.pageCount, 3);
  const specialVariantPath = join(temp, "docx-special-header-variants.pdf");
  writeFileSync(specialVariantPath, specialVariantDoc.toBuffer());
  verifyPdfFile(specialVariantPath, "Variantes first/even de encabezados y pies", [
    "H_FIRST", "F_FIRST", "H_EVEN", "F_EVEN", "H_DEFAULT", "F_DEFAULT",
    "CUERPO_PAGINA_UNO", "CUERPO_PAGINA_DOS", "CUERPO_PAGINA_TRES",
  ]);

  const disabledVariantsDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(disabledVariantsDoc, {
    blocks: [{ t: "p", spans: [{ text: "SIN_TITLE_PAGE" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } }],
    sections: [{
      w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18,
      titlePage: false, headerBlocks: [{ t: "p", spans: [{ text: "H_DEFAULT_ONLY" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      headerFirstBlocks: [{ t: "p", spans: [{ text: "H_FIRST_DISABLED" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
      headerEvenBlocks: [{ t: "p", spans: [{ text: "H_EVEN_DISABLED" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
    }],
    header: [], footer: [], evenAndOddHeaders: false, warnings: [],
  });
  const disabledVariantsPath = join(temp, "docx-disabled-header-variants.pdf");
  writeFileSync(disabledVariantsPath, disabledVariantsDoc.toBuffer());
  verifyPdfFile(disabledVariantsPath, "Variantes first/even desactivadas", ["H_DEFAULT_ONLY", "SIN_TITLE_PAGE"]);
  const disabledVariantsText = execFileSync("pdftotext", [disabledVariantsPath, "-"], { encoding: "utf8" });
  assert.ok(!disabledVariantsText.includes("H_FIRST_DISABLED") && !disabledVariantsText.includes("H_EVEN_DISABLED"),
    "Las variantes first/even no deben aplicarse cuando están desactivadas");

  // Una sección continuous que cambia geometría no puede compartir la misma página PDF.
  // Se promueve a página nueva y se informa en warnings en vez de ignorar el tamaño/márgenes.
  const continuousGeometryDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  const continuousGeometryModel = {
    blocks: [
      { t: "p", spans: [{ text: "SECCION_CONTINUA_GEOMETRIA_ANTERIOR" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "SECCION_CONTINUA_GEOMETRIA_NUEVA" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18 },
      { w: 500, h: 400, top: 30, right: 25, bottom: 35, left: 25, header: 16, footer: 16, landscape: true, type: "continuous" },
    ],
    header: [], footer: [], warnings: [],
  };
  renderDocx(continuousGeometryDoc, continuousGeometryModel);
  assert.equal(continuousGeometryDoc.pageCount, 2,
    "Una sección continua con geometría diferente debe comenzar en una página nueva");
  assert.equal(continuousGeometryDoc.pageWidth, 500);
  assert.equal(continuousGeometryDoc.pageHeight, 400);
  assert.deepEqual(continuousGeometryDoc.margins, { top: 30, right: 25, bottom: 35, left: 25 });
  assert.ok(continuousGeometryModel.warnings.some((w) => w.includes("se inicia una página nueva")),
    "La conversión debe advertir que la sección continua se promovió a página nueva");
  const continuousGeometryPath = join(temp, "docx-continuous-geometry.pdf");
  writeFileSync(continuousGeometryPath, continuousGeometryDoc.toBuffer());
  verifyPdfFile(continuousGeometryPath, "Sección continua DOCX con cambio de geometría", [
    "SECCION_CONTINUA_GEOMETRIA_ANTERIOR", "SECCION_CONTINUA_GEOMETRIA_NUEVA",
  ]);



  // Una sección continuous comparte el encabezado/pie de la página donde empieza,
  // pero pasa a controlar las páginas físicas posteriores.
  const continuousHeaderDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  const continuousHeaderBlocks = [
    { t: "p", spans: [{ text: "CONTINUOUS_SECTION_INITIAL_BODY" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    { t: "section", index: 1 },
    ...Array.from({ length: 48 }, (_, i) => ({
      t: "p", spans: [{ text: `CONTINUOUS_SECTION_BODY_${i + 1} con contenido para forzar la paginación del documento y comprobar la cabecera física.` }],
      st: { size: 11, lineHeight: 1.2, spaceAfter: 0 },
    })),
  ];
  renderDocx(continuousHeaderDoc, {
    blocks: continuousHeaderBlocks,
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18,
        headerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_HEADER_ONE" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
        footerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_FOOTER_ONE" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18, type: "continuous",
        headerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_HEADER_TWO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
        footerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_FOOTER_TWO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.ok(continuousHeaderDoc.pageCount >= 2, "La prueba continuous debe generar al menos dos páginas");
  const continuousHeaderPath = join(temp, "docx-continuous-headers.pdf");
  writeFileSync(continuousHeaderPath, continuousHeaderDoc.toBuffer());
  const continuousHeaderPages = Array.from({ length: continuousHeaderDoc.pageCount }, (_, i) => execFileSync(
    "pdftotext", ["-f", String(i + 1), "-l", String(i + 1), continuousHeaderPath, "-"], { encoding: "utf8" },
  ));
  assert.ok(continuousHeaderPages[0].includes("CONTINUOUS_HEADER_ONE") && !continuousHeaderPages[0].includes("CONTINUOUS_HEADER_TWO"),
    "La página en la que empieza una sección continuous conserva el encabezado de la sección que inició la página");
  assert.ok(continuousHeaderPages[0].includes("CONTINUOUS_FOOTER_ONE") && !continuousHeaderPages[0].includes("CONTINUOUS_FOOTER_TWO"),
    "El pie de la página compartida debe permanecer asociado a la sección anterior");
  assert.ok(continuousHeaderPages.slice(1).every((page) => page.includes("CONTINUOUS_HEADER_TWO") && !page.includes("CONTINUOUS_HEADER_ONE")),
    "Las páginas posteriores deben utilizar el encabezado de la sección continuous");
  assert.ok(continuousHeaderPages.slice(1).every((page) => page.includes("CONTINUOUS_FOOTER_TWO") && !page.includes("CONTINUOUS_FOOTER_ONE")),
    "Las páginas posteriores deben utilizar el pie de la sección continuous");
  // Una sección continuous que sigue a un salto de página explícito debe
  // controlar esa página nueva inmediatamente, no la página siguiente.
  const continuousAfterPageBreakDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(continuousAfterPageBreakDoc, {
    blocks: [
      { t: "p", spans: [{ text: "CONTINUOUS_BEFORE_EXPLICIT_PAGE_BREAK" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "pb" },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "CONTINUOUS_AFTER_EXPLICIT_PAGE_BREAK" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18,
        headerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_BREAK_HEADER_ONE" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
        footerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_BREAK_FOOTER_ONE" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18, type: "continuous",
        headerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_BREAK_HEADER_TWO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
        footerBlocks: [{ t: "p", spans: [{ text: "CONTINUOUS_BREAK_FOOTER_TWO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(continuousAfterPageBreakDoc.pageCount, 2);
  const continuousAfterPageBreakPath = join(temp, "docx-continuous-after-page-break.pdf");
  writeFileSync(continuousAfterPageBreakPath, continuousAfterPageBreakDoc.toBuffer());
  const continuousAfterPageBreakPages = [1, 2].map((page) => execFileSync(
    "pdftotext", ["-f", String(page), "-l", String(page), continuousAfterPageBreakPath, "-"], { encoding: "utf8" },
  ));
  assert.ok(continuousAfterPageBreakPages[0].includes("CONTINUOUS_BREAK_HEADER_ONE") && !continuousAfterPageBreakPages[0].includes("CONTINUOUS_BREAK_HEADER_TWO"),
    "La primera página debe conservar las variantes de la primera sección");
  assert.ok(continuousAfterPageBreakPages[1].includes("CONTINUOUS_BREAK_HEADER_TWO") && !continuousAfterPageBreakPages[1].includes("CONTINUOUS_BREAK_HEADER_ONE"),
    "La sección continuous debe aplicar su encabezado en la página recién creada por pb");
  assert.ok(continuousAfterPageBreakPages[1].includes("CONTINUOUS_BREAK_FOOTER_TWO") && !continuousAfterPageBreakPages[1].includes("CONTINUOUS_BREAK_FOOTER_ONE"),
    "El pie de la página recién creada debe corresponder a la sección continuous");
  const sectionHeadersDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(sectionHeadersDoc, {
    blocks: [
      { t: "p", spans: [{ text: "CUERPO_SECCION_UNO" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "CUERPO_SECCION_DOS" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18,
        headerBlocks: [{ t: "p", spans: [{ text: "CABECERA_SECCION_UNO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
        footerBlocks: [{ t: "p", spans: [{ text: "PIE_SECCION_UNO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
      { w: 400, h: 500, top: 55, right: 30, bottom: 45, left: 30, header: 22, footer: 22, type: "nextPage",
        headerBlocks: [{ t: "p", spans: [{ text: "CABECERA_SECCION_DOS" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }],
        footerBlocks: [{ t: "p", spans: [{ text: "PIE_SECCION_DOS" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(sectionHeadersDoc.pageCount, 2);
  const sectionHeadersPath = join(temp, "docx-section-headers.pdf");
  writeFileSync(sectionHeadersPath, sectionHeadersDoc.toBuffer());
  verifyPdfFile(sectionHeadersPath, "Encabezados y pies por sección DOCX", [
    "CABECERA_SECCION_UNO", "PIE_SECCION_UNO", "CABECERA_SECCION_DOS", "PIE_SECCION_DOS",
  ]);

  // El encabezado se asigna por página física, no por columna.
  const nextColumnHeadersDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(nextColumnHeadersDoc, {
    blocks: [
      { t: "p", spans: [{ text: "NEXT_COLUMN_SECTION_ONE_BODY" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "NEXT_COLUMN_SECTION_TWO_BODY" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "pb" },
      { t: "p", spans: [{ text: "NEXT_COLUMN_SECTION_TWO_NEXT_PAGE" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18, cols: { n: 2, gap: 20 },
        headerBlocks: [{ t: "p", spans: [{ text: "NEXT_COLUMN_HEADER_ONE" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18, cols: { n: 2, gap: 20 }, type: "nextColumn",
        headerBlocks: [{ t: "p", spans: [{ text: "NEXT_COLUMN_HEADER_TWO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(nextColumnHeadersDoc.pageCount, 2, "La sección nextColumn debe continuar en la segunda columna y luego en una nueva página");
  const nextColumnHeadersPath = join(temp, "docx-next-column-headers.pdf");
  writeFileSync(nextColumnHeadersPath, nextColumnHeadersDoc.toBuffer());
  const nextColumnHeaderPages = [1, 2].map((page) => execFileSync(
    "pdftotext", ["-f", String(page), "-l", String(page), nextColumnHeadersPath, "-"], { encoding: "utf8" },
  ));
  assert.ok(nextColumnHeaderPages[0].includes("NEXT_COLUMN_HEADER_ONE") && !nextColumnHeaderPages[0].includes("NEXT_COLUMN_HEADER_TWO"),
    "La sección nextColumn no debe sustituir el encabezado de la página que ya empezó");
  assert.ok(nextColumnHeaderPages[1].includes("NEXT_COLUMN_HEADER_TWO") && !nextColumnHeaderPages[1].includes("NEXT_COLUMN_HEADER_ONE"),
    "La página siguiente debe usar el encabezado de la sección nextColumn");
  // Si nextColumn comienza estando ya en la última columna, el salto crea una
  // página física y la cabecera nueva debe aplicarse desde esa misma página.
  const nextColumnAtPageEndDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(nextColumnAtPageEndDoc, {
    blocks: [
      { t: "p", spans: [{ text: "NEXT_COLUMN_PAGE_END_BODY_ONE" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "cb" },
      { t: "p", spans: [{ text: "NEXT_COLUMN_PAGE_END_BODY_TWO" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "NEXT_COLUMN_PAGE_END_BODY_THREE" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18, cols: { n: 2, gap: 20 },
        headerBlocks: [{ t: "p", spans: [{ text: "NEXT_COLUMN_PAGE_END_HEADER_ONE" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 18, footer: 18, cols: { n: 2, gap: 20 }, type: "nextColumn",
        headerBlocks: [{ t: "p", spans: [{ text: "NEXT_COLUMN_PAGE_END_HEADER_TWO" }], st: { size: 9, lineHeight: 1.1, spaceAfter: 0 } }] },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(nextColumnAtPageEndDoc.pageCount, 2, "nextColumn desde la última columna debe iniciar exactamente una página nueva");
  const nextColumnAtPageEndPath = join(temp, "docx-next-column-page-end.pdf");
  writeFileSync(nextColumnAtPageEndPath, nextColumnAtPageEndDoc.toBuffer());
  const nextColumnAtPageEndPages = [1, 2].map((page) => execFileSync(
    "pdftotext", ["-f", String(page), "-l", String(page), nextColumnAtPageEndPath, "-"], { encoding: "utf8" },
  ));
  assert.ok(nextColumnAtPageEndPages[0].includes("NEXT_COLUMN_PAGE_END_HEADER_ONE") && !nextColumnAtPageEndPages[0].includes("NEXT_COLUMN_PAGE_END_HEADER_TWO"),
    "La página anterior debe conservar el encabezado de su sección");
  assert.ok(nextColumnAtPageEndPages[1].includes("NEXT_COLUMN_PAGE_END_HEADER_TWO") && !nextColumnAtPageEndPages[1].includes("NEXT_COLUMN_PAGE_END_HEADER_ONE"),
    "La página creada por el salto de columna debe usar el encabezado de la sección nueva");
  const oddSectionDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  renderDocx(oddSectionDoc, {
    blocks: [
      { t: "p", spans: [{ text: "ANTES_DEL_SALTO_ODD" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "INICIO_SECCION_IMPAR" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0 },
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "oddPage" },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(oddSectionDoc.pageCount, 3, "oddPage debe insertar una página par en blanco");
  const oddSectionPath = join(temp, "docx-odd-section.pdf");
  writeFileSync(oddSectionPath, oddSectionDoc.toBuffer());
  verifyPdfFile(oddSectionPath, "Salto DOCX oddPage", ["ANTES_DEL_SALTO_ODD", "INICIO_SECCION_IMPAR"]);

  const evenSectionDoc = new PdfDocument({ pageSize: [400, 500], margin: 40, fontCatalog: catalog });
  evenSectionDoc.pageBreak();
  renderDocx(evenSectionDoc, {
    blocks: [
      { t: "p", spans: [{ text: "ANTES_DEL_SALTO_EVEN" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "INICIO_SECCION_PAR" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0 },
      { w: 400, h: 500, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "evenPage" },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(evenSectionDoc.pageCount, 4, "evenPage debe insertar una página impar en blanco");
  const evenSectionPath = join(temp, "docx-even-section.pdf");
  writeFileSync(evenSectionPath, evenSectionDoc.toBuffer());
  verifyPdfFile(evenSectionPath, "Salto DOCX evenPage", ["ANTES_DEL_SALTO_EVEN", "INICIO_SECCION_PAR"]);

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
  const directPath = join(temp, "api-pdfa-2b.pdf");
  writeFileSync(directPath, directPdf);
  verifyPdfFile(directPath, "API directa", ["Prueba de generación", "Segunda página"]);

  // El perfil sRGB generado debe poder analizarse y convertirse de ida y vuelta mediante ICC.
  const srgbBytes = buildSrgbProfile();
  const srgb = IccProfile.parse(srgbBytes);
  assert.equal(srgb.space, "RGB ");
  const sampleRgb = [0.2, 0.4, 0.6];
  const roundTripRgb = srgb.fromXyz(srgb.toXyz(sampleRgb, "relative"), "relative");
  assert.ok(roundTripRgb.every((value, index) => Math.abs(value - sampleRgb[index]) < 0.02),
    "La conversión ICC sRGB → XYZ → sRGB debe conservar los canales dentro de tolerancia");
  const identityTransform = new ColorTransform(srgb, srgb, { intent: "relative", blackPointCompensation: false });
  const transformedRgb = identityTransform.convertColor(sampleRgb);
  assert.ok(transformedRgb.every((value, index) => Math.abs(value - sampleRgb[index]) < 0.02),
    "ColorTransform debe conservar colores sRGB en una transformación identidad");
  assert.throws(() => identityTransform.convertColor([0.2, 0.4]),
    /Entrada de transformación ICC inválida/,
    "ColorTransform debe rechazar vectores con canales incompletos");
  assert.throws(() => identityTransform.convertColor([0.2, Number.NaN, 0.4]),
    /Entrada de transformación ICC inválida/,
    "ColorTransform debe rechazar componentes no finitos");
  assert.throws(() => identityTransform.convertColor([0.2, -0.01, 0.4]),
    /Entrada de transformación ICC inválida/,
    "ColorTransform debe rechazar componentes fuera del rango 0..1");
  assert.throws(() => identityTransform.convertBytes(new Uint8Array([10, 20])),
    /Longitud de buffer ICC inválida/,
    "ColorTransform debe rechazar buffers con píxeles incompletos");
  assert.deepEqual([...identityTransform.convertBytes(new Uint8Array([51, 102, 153]))],
    [51, 102, 153], "La conversión de bytes identidad debe conservar los canales RGB");
  assert.throws(() => srgb.toXyz([0.2], "relative"), /Entrada ICC inválida/,
    "La conversión ICC debe rechazar vectores con un número incorrecto de canales");
  assert.throws(() => srgb.toXyz([0.2, Number.NaN, 0.6], "relative"), /Entrada ICC inválida/,
    "La conversión ICC debe rechazar canales no finitos");
  assert.throws(() => srgb.fromXyz([Number.NaN, 0, 0], "relative"), /Entrada ICC XYZ inválida/,
    "La conversión ICC debe rechazar coordenadas XYZ no finitas");
  assert.throws(() => IccProfile.parse(Buffer.from("no es un perfil ICC")),
    undefined, "El parser ICC debe rechazar cabeceras inválidas");
  const damagedIcc = (mutate) => {
    const copy = Buffer.from(srgbBytes);
    mutate(copy);
    return copy;
  };
  const singularSrgb = damagedIcc((b) => {
    const count = b.readUInt32BE(128);
    for (let i = 0; i < count; i++) {
      const p = 132 + i * 12, sig = b.toString("latin1", p, p + 4);
      if (["rXYZ", "gXYZ", "bXYZ"].includes(sig)) {
        const offset = b.readUInt32BE(p + 4);
        b.fill(0, offset + 8, offset + 20);
      }
    }
  });
  assert.throws(() => IccProfile.parse(singularSrgb).fromXyz([0.2, 0.3, 0.4], "relative"),
    /matriz XYZ singular/, "El conversor ICC debe rechazar matrices de primarios no invertibles");

  assert.throws(() => IccProfile.parse(damagedIcc((b) => b.writeUInt32BE(b.length + 1, 0))),
    /tamaño declarado/, "El parser ICC debe rechazar un tamaño declarado mayor que el archivo");
  assert.throws(() => IccProfile.parse(damagedIcc((b) => b.writeUInt32BE(0xffffffff, 128))),
    /tabla de etiquetas truncada/, "El parser ICC debe validar el tamaño de la tabla antes de iterarla");
  assert.throws(() => IccProfile.parse(damagedIcc((b) => {
    const first = b.readUInt32BE(132 + 4);
    b.writeUInt32BE(b.length - 4, 132 + 4);
    b.writeUInt32BE(16, 132 + 8);
    void first;
  })), /offset o tamaño no válido/, "El parser ICC debe rechazar etiquetas que exceden el tamaño declarado");
  assert.throws(() => IccProfile.parse(damagedIcc((b) => b.writeUInt32BE(b.readUInt32BE(132 + 4) + 1, 132 + 4))),
    /offset o tamaño no válido/, "El parser ICC debe rechazar offsets de etiqueta no alineados");
  assert.throws(() => IccProfile.parse(damagedIcc((b) => b.writeUInt32BE(7, 132 + 8))),
    /offset o tamaño no válido/, "El parser ICC debe rechazar etiquetas menores que su cabecera mínima");
  assert.throws(() => IccProfile.parse(damagedIcc((b) => b.writeUInt32BE(b.readUInt32BE(128) + 1, 128))),
    /Perfil ICC corrupto/, "El parser ICC debe rechazar una tabla de etiquetas incompleta, aunque otra validación detecte antes el daño");
  assert.throws(() => new PdfDocument({ profile: "pdfx-1a" }),
    /PDF\/X requiere un perfil ICC CMYK de salida incrustado/,
    "PDF/X debe rechazar la generación sin perfil ICC incrustado, aunque se declare una condición de salida");
  assert.throws(() => new PdfDocument({
    profile: "pdfx-1a",
    outputConditionIdentifier: "FOGRA39",
  }), /outputConditionIdentifier no sustituye al perfil/,
  "Una condición de salida registrada no debe simular un OutputIntent con perfil ICC");
  assert.throws(() => new PdfDocument({ profile: "pdfx-4", iccCmyk: srgbBytes }),
    /perfil CMYK válido/, "Un perfil ICC RGB no debe aceptarse como destino CMYK");

  // PDF/X-1a, PDF/X-3 y PDF/X-4 deben incrustar el ICC CMYK en el OutputIntent.
  // La mera declaración de OutputConditionIdentifier no acredita conformidad.
  const pdfxCases = [
    ["pdfx-1a", "PDF/X-1a:2003", "%PDF-1.4"],
    ["pdfx-3", "PDF/X-3:2003", "%PDF-1.4"],
    ["pdfx-4", "PDF/X-4", "%PDF-1.6"],
  ];
  const fogra39Profile = readFileSync("/usr/share/color/icc/colord/FOGRA39L_coated.icc");
  const parsedFogra39 = IccProfile.parse(fogra39Profile);
  assert.equal(parsedFogra39.space, "CMYK", "FOGRA39 debe ser un perfil CMYK");
  // Exige LUT bidireccionales reales y fuerza su análisis, no solo la cabecera ICC.
  assert.equal(parsedFogra39.hasLut("A2B"), true, "FOGRA39 debe exponer una LUT A2B utilizable");
  assert.equal(parsedFogra39.hasLut("B2A"), true, "FOGRA39 debe exponer una LUT B2A utilizable");
  const oversizedClut = Buffer.from(fogra39Profile);
  const profileTagCount = oversizedClut.readUInt32BE(128);
  let a2bOffset = -1;
  for (let i = 0; i < profileTagCount; i++) {
    const p = 132 + i * 12;
    if (oversizedClut.toString("latin1", p, p + 4) === "A2B0") {
      a2bOffset = oversizedClut.readUInt32BE(p + 4);
      break;
    }
  }
  assert.ok(a2bOffset >= 0, "FOGRA39 debe contener una etiqueta A2B0");
  const a2bSignature = oversizedClut.toString("latin1", a2bOffset, a2bOffset + 4);
  if (a2bSignature === "mft1" || a2bSignature === "mft2") {
    oversizedClut[a2bOffset + 10] = 255;
  } else if (a2bSignature === "mAB ") {
    const clutOffset = oversizedClut.readUInt32BE(a2bOffset + 24);
    assert.ok(clutOffset > 0, "La LUT mAB debe contener bloque CLUT");
    oversizedClut.fill(255, a2bOffset + clutOffset, a2bOffset + clutOffset + 4);
  } else {
    throw new Error("Formato A2B0 de FOGRA39 no cubierto por la prueba de límite CLUT: " + a2bSignature);
  }
  assert.throws(() => IccProfile.parse(oversizedClut).hasLut("A2B"),
    /CLUT .*límite de memoria|CLUT demasiado grande/,
    "El parser ICC debe rechazar CLUT desproporcionadas antes de reservar memoria");


  for (const [profile, version, header] of pdfxCases) {
    const pdfxDoc = new PdfDocument({
      profile,
      title: "MiConversorPDF " + version,
      outputConditionIdentifier: "FOGRA39L_coated",
      outputCondition: "FOGRA39L coated",
      iccCmyk: fogra39Profile,
      overprintBlackText: false,
      fontCatalog: catalog,
      date: new Date("2026-01-02T03:04:05Z"),
    });
    pdfxDoc.paragraph("PDF/X embedded output profile test.", { color: "#336699" });
    const pdfxReport = pdfxDoc.report();
    assert.equal(pdfxReport.colorSpace, "cmyk");
    assert.ok(!pdfxReport.warnings.some((warning) => warning.includes("sin perfil ICC incrustado")),
      profile + " no debe advertir que falta el perfil ICC");
    assert.ok(pdfxReport.colorOperators.cmyk > 0,
      profile + " debe emitir contenido de texto con color CMYK gestionado");
    assert.equal(pdfxReport.colorOperators.rgb, 0,
      profile + " no debe conservar operadores RGB en la ruta CMYK");
    const pdfxBytes = pdfxDoc.toBuffer();
    assert.equal(pdfxBytes.subarray(0, header.length).toString("ascii"), header);
    assert.ok(pdfxBytes.includes(Buffer.from("/S /GTS_PDFX")), profile + " debe incluir OutputIntent PDF/X");
    assert.ok(pdfxBytes.includes(Buffer.from(version)), profile + " debe identificar su versión");
    assert.ok(pdfxBytes.includes(Buffer.from("/DestOutputProfile")), profile + " debe incrustar el ICC de salida");
    assert.ok(pdfxBytes.includes(Buffer.from("/N 4 /Alternate /DeviceCMYK")),
      profile + " debe declarar cuatro canales CMYK en el OutputIntent");
    checkPdf(pdfxBytes, profile + " con perfil FOGRA39");
  }

  // Un glifo ausente debe producir un diagnóstico preciso, nunca emitirse silenciosamente como .notdef.
  const primaryFont = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const unsupported = new PdfDocument({ fonts: { regular: primaryFont } });
  assert.throws(
    () => unsupported.paragraph(String.fromCodePoint(0x10ffff)),
    /U\+10FFFF/,
    "Los caracteres sin glifo deben rechazarse con su punto de código Unicode",
  );

  const docxPath = join(root, "pruebas", "prueba.docx");
  const docxBytes = readFileSync(docxPath);
  const zip = new ZipReader(docxBytes);
  assert.ok(zip.has("[Content_Types].xml"), "DOCX debe exponer el manifiesto OOXML");
  assert.ok((zip.read("word/document.xml")?.length ?? 0) > 0, "DOCX debe permitir leer el documento principal");
  assert.throws(() => new ZipReader(docxBytes, { maxEntrySize: 1 }), /supera el tamaño descomprimido máximo/, "Debe limitar el tamaño descomprimido de cada entrada");
  assert.throws(() => readDocx(docxBytes, { maxEntrySize: 1 }), /supera el tamaño descomprimido máximo/, "readDocx debe exponer los límites ZIP configurables");
  assert.throws(() => convertDocx(docxBytes, {}, { maxEntries: 1 }), /máximo de entradas permitido/, "convertDocx debe propagar los límites ZIP configurables");
  assert.throws(() => appendDocx(new PdfDocument(), docxBytes, { maxEntries: 1 }), /máximo de entradas permitido/, "appendDocx debe propagar los límites ZIP configurables");
  assert.throws(() => new ZipReader(docxBytes, { maxTotalUncompressedSize: 1 }), /tamaño descomprimido acumulado máximo/, "Debe limitar el tamaño descomprimido acumulado");
  assert.throws(() => new ZipReader(docxBytes, { maxEntries: 1 }), /máximo de entradas permitido/, "Debe limitar la cantidad de entradas ZIP");
  assert.throws(() => new ZipReader(docxBytes, { maxEntrySize: -1 }), /Límite ZIP inválido/, "Debe rechazar límites de seguridad inválidos");
  assert.throws(
    () => new ZipReader(docxBytes.subarray(0, docxBytes.length - 10)),
    /No es un archivo ZIP|Directorio central ZIP|ZIP dañado/,
    "Un ZIP truncado debe rechazarse con un error controlado",
  );

  // Alterar el CRC central debe detectarse antes de entregar XML al parser OOXML.
  const badCrc = Buffer.from(docxBytes);
  const eocd = badCrc.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, "Debe localizarse el final del directorio ZIP");
  let central = badCrc.readUInt32LE(eocd + 16);
  const centralEnd = central + badCrc.readUInt32LE(eocd + 12);
  let documentEntry = -1;
  while (central < centralEnd) {
    assert.equal(badCrc.readUInt32LE(central), 0x02014b50, "La entrada central debe tener firma válida");
    const nameLength = badCrc.readUInt16LE(central + 28);
    const extraLength = badCrc.readUInt16LE(central + 30);
    const commentLength = badCrc.readUInt16LE(central + 32);
    const name = badCrc.toString("utf8", central + 46, central + 46 + nameLength);
    if (name === "word/document.xml") { documentEntry = central; break; }
    central += 46 + nameLength + extraLength + commentLength;
  }
  assert.ok(documentEntry >= 0, "Debe localizarse la entrada principal en el directorio ZIP");
  const localOffset = badCrc.readUInt32LE(documentEntry + 42);

  const badLocalHeader = Buffer.from(docxBytes);
  badLocalHeader.writeUInt16LE(badLocalHeader.readUInt16LE(localOffset + 6) ^ 1, localOffset + 6);
  assert.throws(
    () => new ZipReader(badLocalHeader),
    /Cabecera local ZIP incompatible/,
    "El lector debe rechazar banderas locales distintas de las centrales al abrir el paquete",
  );

  const badLocalName = Buffer.from(docxBytes);
  badLocalName[localOffset + 30] ^= 1;
  assert.throws(() => new ZipReader(badLocalName),
    /Nombre o campos de cabecera local ZIP inconsistentes/,
    "El lector debe rechazar nombres locales distintos del directorio central al abrir el paquete");

  const badLocalOffset = Buffer.from(docxBytes);
  badLocalOffset.writeUInt32LE(badLocalOffset.length, documentEntry + 42);
  assert.throws(() => new ZipReader(badLocalOffset),
    /Cabecera local ZIP dañada/,
    "El lector debe rechazar offsets locales fuera del área de registros al abrir el paquete");

  const badLocalCrc = Buffer.from(docxBytes);
  badLocalCrc.writeUInt32LE((badLocalCrc.readUInt32LE(localOffset + 14) ^ 1) >>> 0, localOffset + 14);
  assert.throws(
    () => new ZipReader(badLocalCrc),
    /CRC o tamaños de cabecera local ZIP incompatibles/,
    "El lector debe rechazar CRC local distinto del directorio central al abrir el paquete",
  );

  const badLocalSize = Buffer.from(docxBytes);
  badLocalSize.writeUInt32LE((badLocalSize.readUInt32LE(localOffset + 22) + 1) >>> 0, localOffset + 22);
  assert.throws(
    () => new ZipReader(badLocalSize),
    /CRC o tamaños de cabecera local ZIP incompatibles/,
    "El lector debe rechazar tamaños locales distintos del directorio central al abrir el paquete",
  );

  badCrc.writeUInt32LE((badCrc.readUInt32LE(documentEntry + 16) ^ 1) >>> 0, documentEntry + 16);
  assert.throws(
    () => new ZipReader(badCrc),
    /CRC o tamaños de cabecera local ZIP incompatibles/,
    "El lector debe rechazar al abrir el paquete entradas cuyo CRC central no coincide con la cabecera local",
  );

  // El bit 3 permite CRC/tamaños en el descriptor posterior, no en la cabecera local.
  const descriptorZipBytes = makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:r><w:t>DESCRIPTOR_OK</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
  ], { dataDescriptor: true });
  const descriptorZip = new ZipReader(descriptorZipBytes);
  assert.match(descriptorZip.text("word/document.xml") ?? "", /DESCRIPTOR_OK/,
    "El lector debe aceptar entradas con descriptor de datos y cabecera local con ceros");
  const unsignedDescriptorBytes = makeZip([
    ["word/document.xml", Buffer.from('<w:document><w:body><w:p><w:r><w:t>DESCRIPTOR_UNSIGNED</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')],
  ], { dataDescriptor: true, dataDescriptorSignature: false });
  assert.match(new ZipReader(unsignedDescriptorBytes).text("word/document.xml") ?? "", /DESCRIPTOR_UNSIGNED/,
    "El lector debe aceptar descriptores de datos sin firma");

  const overlappingZip = makeZip([
    ["word/document.xml", Buffer.from("FIRST_LOCAL_RECORD")],
    ["word/styles.xml", Buffer.from("SECOND_LOCAL_RECORD")],
  ]);
  const overlappingEocd = overlappingZip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const overlappingCentral = overlappingZip.readUInt32LE(overlappingEocd + 16);
  const firstLocalOffset = overlappingZip.readUInt32LE(overlappingCentral + 42);
  const firstNameLength = overlappingZip.readUInt16LE(overlappingCentral + 28);
  const firstExtraLength = overlappingZip.readUInt16LE(overlappingCentral + 30);
  const secondCentral = overlappingCentral + 46 + firstNameLength + firstExtraLength +
    overlappingZip.readUInt16LE(overlappingCentral + 32);
  const partialOverlap = Buffer.from(overlappingZip);
  const firstDataStart = firstLocalOffset + 30 + firstNameLength + firstExtraLength;
  const overlappingCentralOffset = partialOverlap.readUInt32LE(overlappingEocd + 16);
  const expandedFirstSize = overlappingCentralOffset - firstDataStart;
  // Mantener coherentes los tamaños locales/centrales del primer registro hace
  // que ambas cabeceras y ambos nombres sean válidos, pero su intervalo se solapa.
  partialOverlap.writeUInt32LE(expandedFirstSize, firstLocalOffset + 18);
  partialOverlap.writeUInt32LE(expandedFirstSize, firstLocalOffset + 22);
  partialOverlap.writeUInt32LE(expandedFirstSize, overlappingCentral + 20);
  partialOverlap.writeUInt32LE(expandedFirstSize, overlappingCentral + 24);
  assert.throws(() => new ZipReader(partialOverlap), /Registros locales ZIP solapados/,
    "El lector debe rechazar intervalos locales parcialmente solapados con cabeceras válidas");

  const badDescriptor = Buffer.from(descriptorZipBytes);
  const descriptorEocd = badDescriptor.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const descriptorCentral = badDescriptor.readUInt32LE(descriptorEocd + 16);
  const descriptorLocal = badDescriptor.readUInt32LE(descriptorCentral + 42);
  const descriptorNameLength = badDescriptor.readUInt16LE(descriptorLocal + 26);
  const descriptorExtraLength = badDescriptor.readUInt16LE(descriptorLocal + 28);
  const descriptorDataEnd = descriptorLocal + 30 + descriptorNameLength + descriptorExtraLength +
    badDescriptor.readUInt32LE(descriptorCentral + 20);
  badDescriptor.writeUInt32LE((badDescriptor.readUInt32LE(descriptorDataEnd + 4) ^ 1) >>> 0, descriptorDataEnd + 4);
  assert.throws(() => new ZipReader(badDescriptor),
    /Descriptor de datos ZIP incompatible/,
    "El lector debe rechazar CRC de descriptor distinto del directorio central al abrir el paquete");

  const converted = convertDocx(docxBytes, { fontCatalog: catalog, profile: "pdf" });
  assert.ok(Array.isArray(converted.warnings));
  const docxPdf = converted.doc.toBuffer();
  checkPdf(docxPdf, "convertDocx");
  const docxOut = join(temp, "api-docx.pdf");
  writeFileSync(docxOut, docxPdf);
  verifyPdfFile(docxOut, "convertDocx");

  // Regresión de conversión DOCX por API sobre fixtures con estructuras distintas.
  // Se registran las advertencias explícitas para que las limitaciones no queden ocultas.
  const docxFixtures = [
    "prueba.docx",
    "cuadros_tablas.docx",
    "tabulaciones.docx",
    "realista.docx",
    "anclados.docx",
    "columnas.docx",
  ];
  const docxWarningReport = [];
  for (const fixture of docxFixtures) {
    const input = join(root, "pruebas", fixture);
    const result = convertDocx(readFileSync(input), { fontCatalog: catalog, profile: "pdf" });
    assert.ok(Array.isArray(result.warnings), fixture + ": warnings debe ser un array");
    assert.ok(result.warnings.every((warning) => typeof warning === "string" && warning.length > 0),
      fixture + ": cada advertencia debe ser texto no vacío");
    const output = join(temp, "api-" + fixture.replace(".docx", ".pdf"));
    const buffer = result.doc.toBuffer();
    checkPdf(buffer, "API " + fixture);
    writeFileSync(output, buffer);
    const extracted = verifyPdfFile(output, "API " + fixture);
    assert.ok(extracted.trim().length > 0, fixture + ": el PDF no contiene texto extraíble");
    docxWarningReport.push({ fixture, pages: result.doc.pageCount, warnings: result.warnings.length });
  }
  console.log("DOCX API regression:", JSON.stringify(docxWarningReport));

  // Las anchuras explícitas w:col de Word deben llegar al modelo DOCX en twips.
  const columnSource = new ZipReader(readFileSync(join(root, "pruebas", "columnas.docx")));
  const explicitColumnEntries = columnSource.names().map((name) => {
    let data = columnSource.read(name);
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      const explicitCols = '<w:cols w:num="2" w:equalWidth="0" w:space="720"><w:col w:w="1800"/><w:col w:w="3600"/><w:sep/></w:cols>';
      const colsPattern = /<w:cols\b[^>]*(?:\/>|>[\s\S]*?<\/w:cols>)/g;
      assert.match(xml, /<w:sectPr\b/, "El fixture debe incluir propiedades de sección");
      if (colsPattern.test(xml)) {
        colsPattern.lastIndex = 0;
        xml = xml.replace(colsPattern, explicitCols);
      } else {
        xml = xml.replace(/<\/w:sectPr>/g, explicitCols + '</w:sectPr>');
      }
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  const explicitColumnModel = readDocx(makeZip(explicitColumnEntries));
  const explicitColumnSectionIndex = explicitColumnModel.sections.findIndex((section) => section.cols?.widths);
  assert.ok(explicitColumnSectionIndex >= 0, "El fixture debe conservar una sección con anchuras individuales");
  assert.deepEqual(explicitColumnModel.sections[explicitColumnSectionIndex].cols?.widths, [90, 180],
    "Las columnas DOCX desiguales de 1800 y 3600 twips deben convertirse a 90 y 180 puntos");

  // OOXML usa columnas iguales por defecto. Los nodos w:col solo definen
  // anchuras distintas cuando equalWidth se desactiva expresamente.
  const withEqualWidth = (value) => explicitColumnEntries.map(([name, data]) => [
    name,
    name === "word/document.xml"
      ? Buffer.from(value === null
        ? data.toString("utf8").replaceAll(' w:equalWidth="0"', "")
        : data.toString("utf8").replaceAll('w:equalWidth="0"', `w:equalWidth="${value}"`))
      : data,
  ]);
  for (const value of ["1", "true", "on", null]) {
    const model = readDocx(makeZip(withEqualWidth(value)));
    const section = model.sections.find((item) => item.cols?.n === 2);
    assert.ok(section, "La sección debe conservar dos columnas con equalWidth=" + String(value));
    assert.equal(section.cols.widths, undefined,
      "equalWidth=" + String(value) + " debe ignorar las anchuras individuales w:col");
  }
  for (const value of ["0", "false", "off"]) {
    const model = readDocx(makeZip(withEqualWidth(value)));
    const section = model.sections.find((item) => item.cols?.n === 2 && item.cols.widths);
    assert.deepEqual(section?.cols.widths, [90, 180],
      "equalWidth=" + value + " debe activar las anchuras individuales w:col");
  }

  const invalidEqualEntries = explicitColumnEntries.map(([name, data]) => [
    name,
    name === "word/document.xml"
      ? Buffer.from(data.toString("utf8").replace('w:equalWidth="0"', 'w:equalWidth="sometimes"'))
      : data,
  ]);
  const invalidEqualModel = readDocx(makeZip(invalidEqualEntries));
  assert.equal(invalidEqualModel.sections.find((item) => item.cols?.n === 2)?.cols?.widths, undefined,
    "Un w:equalWidth inválido debe conservar el comportamiento uniforme predeterminado");
  assert.ok(invalidEqualModel.warnings.some((warning) => warning.includes("w:equalWidth")),
    "Un w:equalWidth inválido debe producir una advertencia explícita");

  // El número de columnas es un entero positivo OOXML; no debe llegar
  // una fracción o un cero al motor PDF como configuración imposible.
  for (const value of ["0", "2.5", "-2", "9007199254740992", "2.0", "2e0", "0x2"]) {
    const entries = explicitColumnEntries.map(([name, data]) => [
      name,
      name === "word/document.xml"
        ? Buffer.from(data.toString("utf8").replace('w:num="2"', `w:num="${value}"`))
        : data,
    ]);
    const model = readDocx(makeZip(entries));
    assert.equal(model.sections[explicitColumnSectionIndex]?.cols, undefined,
      "w:num=" + value + " debe descartar las columnas de la sección modificada, sin afectar otras secciones");
    assert.ok(model.warnings.some((warning) => warning.includes("w:num")),
      "w:num=" + value + " debe generar una advertencia explícita");
  }
  assert.equal(
    explicitColumnModel.sections.find((section) => section.cols?.n === 2)?.cols?.gap,
    36,
    "w:space de 720 twips debe convertirse a una separación de 36 puntos",
  );
  assert.equal(explicitColumnModel.sections.find((section) => section.cols?.n === 2)?.cols?.separator, true,
    "w:sep debe activar el separador vertical entre columnas");
  const malformedColumnEntries = explicitColumnEntries.map(([name, data]) => [
    name,
    name === "word/document.xml"
      ? Buffer.from(data.toString("utf8").replace('w:w="3600"', 'w:w="0"').replace('w:space="720"', 'w:space="-20"'))
      : data,
  ]);
  const malformedColumnModel = readDocx(makeZip(malformedColumnEntries));
  const malformedSection = malformedColumnModel.sections.find((section) => section.cols?.n === 2);
  assert.equal(malformedSection?.cols?.widths, undefined,
    "Una anchura w:col cero debe activar el reparto uniforme de seguridad");
  assert.equal(malformedSection?.cols?.gap, 36,
    "Una separación negativa debe sustituirse por el valor predeterminado");
  assert.ok(malformedColumnModel.warnings.some((warning) => warning.includes("w:col")),
    "Una lista de anchuras explícitas inválida debe producir una advertencia");
  assert.ok(malformedColumnModel.warnings.some((warning) => warning.includes("w:space")),
    "Una separación de columnas negativa debe producir una advertencia");
  const malformedSpacingEntries = explicitColumnEntries.map(([name, data]) => [
    name,
    name === "word/document.xml"
      ? Buffer.from(data.toString("utf8").replaceAll('w:space="720"', 'w:space="invalid"'))
      : data,
  ]);
  const malformedSpacingModel = readDocx(makeZip(malformedSpacingEntries));
  assert.equal(malformedSpacingModel.sections.find((section) => section.cols?.n === 2)?.cols?.gap, 36,
    "Una separación no numérica debe sustituirse por el valor predeterminado");
  assert.ok(malformedSpacingModel.warnings.some((warning) => warning.includes("w:space")),
    "Una separación no numérica debe producir una advertencia");
  for (const value of ["1.5", "7e2", "0x2d"]) {
    const entries = explicitColumnEntries.map(([name, data]) => [
      name,
      name === "word/document.xml"
        ? Buffer.from(data.toString("utf8").replaceAll('w:space="720"', `w:space="${value}"`))
        : data,
    ]);
    const model = readDocx(makeZip(entries));
    assert.equal(model.sections.find((section) => section.cols?.n === 2)?.cols?.gap, 36,
      "w:space=" + value + " debe descartarse por no ser un entero decimal");
    assert.ok(model.warnings.some((warning) => warning.includes("w:space")),
      "w:space=" + value + " debe producir una advertencia");
  }
  for (const value of ["1800.5", "1.8e3", "0x708"]) {
    const entries = explicitColumnEntries.map(([name, data]) => [
      name,
      name === "word/document.xml"
        ? Buffer.from(data.toString("utf8").replace('w:w="1800"', `w:w="${value}"`))
        : data,
    ]);
    const model = readDocx(makeZip(entries));
    const section = model.sections.find((item) => item.cols?.n === 2);
    assert.equal(section?.cols?.widths, undefined,
      "w:col/@w:w=" + value + " debe activar el reparto uniforme seguro");
    assert.ok(model.warnings.some((warning) => warning.includes("w:col")),
      "w:col/@w:w=" + value + " debe producir una advertencia");
  }

  const explicitColumnPdf = convertDocx(makeZip(explicitColumnEntries), { fontCatalog: catalog, profile: "pdf" }).doc.toBuffer();
  checkPdf(explicitColumnPdf, "DOCX con anchuras explícitas w:col y separador w:sep");
  const separatorPath = join(temp, "column-separators.pdf");
  const separatorDoc = new PdfDocument({ fontCatalog: catalog });
  separatorDoc.setColumns(2, 24, undefined, true);
  separatorDoc.paragraph("Contenido de la primera columna.");
  separatorDoc.pageBreak();
  separatorDoc.paragraph("Contenido de la segunda página.");
  const separatorBuffer = separatorDoc.toBuffer();
  writeFileSync(separatorPath, separatorBuffer);
  checkPdf(separatorBuffer, "Separadores de columnas en páginas sucesivas");
  const separatorQdf = execFileSync("qpdf", ["--qdf", "--object-streams=disable", separatorPath, "-"], { encoding: "latin1" });
  assert.ok((separatorQdf.match(/0\.5 w/g) ?? []).length >= 2,
    "w:sep debe dibujar una línea vertical en cada página con columnas");

  // Un w:vMerge sin celda superior no debe ocultar bordes ni heredar formato
  // silenciosamente: el lector lo normaliza y comunica una advertencia.
  const sourceZip = new ZipReader(readFileSync(join(root, "pruebas", "cuadros_tablas.docx")));
  // La orientación de sección OOXML debe controlar las dimensiones físicas del PDF,
  // incluso si el productor deja w:w/w:h en el orden de orientación contrario.
  const orientationEntries = sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      const xml = data.toString("utf8");
      assert.match(xml, /<w:pgSz\b[^>]*\/>/, "El fixture debe contener w:pgSz autocerrado");
      data = Buffer.from(xml.replace(/<w:pgSz\b[^>]*\/>/,
        '<w:pgSz w:w="12240" w:h="15840" w:orient="landscape"/>'));
    }
    return [name, data];
  });
  const landscapeModel = readDocx(makeZip(orientationEntries));
  assert.equal(landscapeModel.sections[0].landscape, true,
    "w:orient=landscape debe conservarse en el modelo de sección");
  assert.ok(landscapeModel.sections[0].w > landscapeModel.sections[0].h,
    "Una sección apaisada debe normalizar ancho y alto aunque el XML los entregue invertidos");
  const landscapeResult = convertDocx(makeZip(orientationEntries), { fontCatalog: catalog });
  assert.ok(landscapeResult.doc.pageWidth > landscapeResult.doc.pageHeight,
    "El PDF inicial debe aplicar la orientación apaisada de la primera sección");
  checkPdf(landscapeResult.doc.toBuffer(), "DOCX con primera sección apaisada");

  const portraitEntries = sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      const xml = data.toString("utf8");
      data = Buffer.from(xml.replace(/<w:pgSz\b[^>]*\/>/,
        '<w:pgSz w:w="15840" w:h="12240" w:orient="portrait"/>'));
    }
    return [name, data];
  });
  const portraitModel = readDocx(makeZip(portraitEntries));
  assert.equal(portraitModel.sections[0].landscape, false,
    "w:orient=portrait debe prevalecer sobre unas dimensiones intercambiadas");
  assert.ok(portraitModel.sections[0].w < portraitModel.sections[0].h,
    "Una sección vertical debe normalizar ancho y alto");

  const malformedEntries = sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      assert.ok(xml.includes("<w:tc>"), "El fixture de tablas debe contener celdas OOXML");
      xml = xml.replace("<w:tc>", "<w:tc><w:tcPr><w:vMerge/></w:tcPr>");
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  const malformedMerge = readDocx(makeZip(malformedEntries));
  assert.ok(malformedMerge.warnings.some((warning) => warning.includes("combinación vertical continuada sin una fila anterior")),
    "Una combinación vertical huérfana debe generar una advertencia");

  // Las combinaciones verticales deben mantener la misma columna inicial
  // y el mismo gridSpan a lo largo de toda la cadena.
  const withMergeRows = (rowsXml) => sourceZip.names().map((name) => {
    if (name !== "word/document.xml") return [name, sourceZip.read(name)];
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body><w:tbl><w:tblPr/><w:tblGrid>
          <w:gridCol w:w="3000"/><w:gridCol w:w="3000"/>
        </w:tblGrid>${rowsXml}</w:tbl>
        <w:sectPr><w:pgSz w:w="12240" w:h="15840"/>
          <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
        </w:sectPr></w:body></w:document>`;
    return [name, Buffer.from(xml)];
  });
  const mergeCell = (span, mergeValue, text) =>
    `<w:tc><w:tcPr>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${mergeValue ? `<w:vMerge${mergeValue === "restart" ? ' w:val="restart"' : ""}/>` : ""}</w:tcPr><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const mergeRow = (...cells) => `<w:tr>${cells.join("")}</w:tr>`;
  const validVerticalMerge = readDocx(makeZip(withMergeRows(
    mergeRow(mergeCell(2, "restart", "MERGE_ORIGIN")) +
    mergeRow(mergeCell(2, "continue", "MERGE_CONTINUATION"))
  )));
  const validMergeTable = validVerticalMerge.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(validMergeTable?.rows[0].cells[0].vmerge, "restart",
    "La celda superior debe conservar el inicio de la combinación vertical");
  assert.equal(validMergeTable?.rows[1].cells[0].vmerge, "cont",
    "Una continuación con columna inicial y gridSpan coincidentes debe conservarse");
  assert.ok(!validVerticalMerge.warnings.some((warning) => warning.includes("continuación de combinación vertical")),
    "Una cadena vMerge válida no debe producir advertencias");

  const explicitContinueEntries = withMergeRows(
    mergeRow(mergeCell(1, "restart", "EXPLICIT_CONTINUE_ORIGIN")) +
    mergeRow(mergeCell(1, "continue", "EXPLICIT_CONTINUE_VALUE"))
  ).map(([name, data]) => [
    name,
    name === "word/document.xml"
      ? Buffer.from(data.toString("utf8").replace("<w:vMerge/></w:tcPr>", '<w:vMerge w:val="continue"/></w:tcPr>'))
      : data,
  ]);
  const explicitContinue = readDocx(makeZip(explicitContinueEntries));
  assert.equal(explicitContinue.blocks.find((block) => block.t === "tbl")?.tbl.rows[1].cells[0].vmerge, "cont",
    'w:vMerge w:val="continue" debe reconocerse como continuación válida');

  const invalidMergeValueEntries = withMergeRows(
    mergeRow(mergeCell(1, "restart", "INVALID_MERGE_ORIGIN")) +
    mergeRow(mergeCell(1, "continue", "INVALID_MERGE_VALUE"))
  ).map(([name, data]) => [
    name,
    name === "word/document.xml"
      ? Buffer.from(data.toString("utf8").replace("<w:vMerge/></w:tcPr>", '<w:vMerge w:val="unsupported"/></w:tcPr>'))
      : data,
  ]);
  const invalidMergeValue = readDocx(makeZip(invalidMergeValueEntries));
  const invalidMergeValueTable = invalidMergeValue.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(invalidMergeValueTable?.rows[1].cells[0].vmerge, null,
    "Un valor w:vMerge desconocido debe normalizarse como celda independiente");
  assert.ok(invalidMergeValue.warnings.some((warning) => warning.includes('w:vMerge (valor unsupported)')),
    "Un valor w:vMerge desconocido debe generar una advertencia explícita");

  const mismatchedSpanMerge = readDocx(makeZip(withMergeRows(
    mergeRow(mergeCell(2, "restart", "MERGE_ORIGIN_SPAN_TWO")) +
    mergeRow(mergeCell(1, "continue", "MERGE_CONTINUATION_SPAN_ONE"), mergeCell(1, null, "ADJACENT"))
  )));
  const mismatchedSpanTable = mismatchedSpanMerge.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(mismatchedSpanTable?.rows[1].cells[0].vmerge, null,
    "Una continuación con gridSpan distinto debe normalizarse como celda independiente");
  assert.ok(mismatchedSpanMerge.warnings.some((warning) => warning.includes("celda de origen compatible")),
    "Una continuación con gridSpan incompatible debe generar advertencia");

  const shiftedMerge = readDocx(makeZip(withMergeRows(
    mergeRow(mergeCell(1, "restart", "MERGE_ORIGIN_COL_ONE"), mergeCell(1, null, "ORIGIN_ADJACENT")) +
    mergeRow(mergeCell(1, null, "PLAIN_FIRST_COLUMN"), mergeCell(1, "continue", "ORPHAN_SECOND_COLUMN"))
  )));
  const shiftedMergeTable = shiftedMerge.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(shiftedMergeTable?.rows[1].cells[1].vmerge, null,
    "Una continuación desplazada a otra columna no debe heredar una combinación ajena");
  assert.ok(shiftedMerge.warnings.some((warning) => warning.includes("celda de origen compatible")),
    "Una continuación desplazada debe generar advertencia");

  // w:gridSpan debe conservar combinaciones horizontales válidas y normalizar
  // valores OOXML inválidos sin crear celdas de ancho cero o negativo.
  const withGridSpan = (value) => sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      // La primera celda física del paquete puede pertenecer a una tabla
      // anidada que no sea la primera tabla expuesta como bloque. Aplicamos
      // el valor a todas las propiedades de celda para cubrir cualquier tabla.
      const selfClosing = [...xml.matchAll(/<w:tcPr(\s[^>]*)?\/>/g)];
      for (const match of selfClosing.reverse()) {
        const at = match.index;
        const converted = match[0].replace(/\/>$/, '><w:gridSpan w:val="' + value + '"/></w:tcPr>');
        xml = xml.slice(0, at) + converted + xml.slice(at + match[0].length);
      }
      xml = xml.replace(/<w:tcPr(\s[^>]*)?>/g,
        (openTag) => openTag + '<w:gridSpan w:val="' + value + '"/>');
      assert.ok(xml.includes('<w:gridSpan w:val="' + value + '"/>'),
        "La fixture debe contener el w:gridSpan solicitado");
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  const validGridSpanModel = readDocx(makeZip(withGridSpan(2)));
  const validGridSpanTable = validGridSpanModel.blocks.find((block) => block.t === "tbl");
  assert.ok(validGridSpanTable, "La fixture de gridSpan debe producir una tabla");
  assert.equal(validGridSpanTable.tbl.rows[0].cells[0].span, 2,
    "w:gridSpan positivo debe conservar la combinación horizontal de dos columnas");
  const invalidGridSpanModel = readDocx(makeZip(withGridSpan(0)));
  const invalidGridSpanTable = invalidGridSpanModel.blocks.find((block) => block.t === "tbl");
  assert.ok(invalidGridSpanTable, "La fixture de gridSpan inválido debe producir una tabla recuperable");
  assert.equal(invalidGridSpanTable.tbl.rows[0].cells[0].span, 1,
    "w:gridSpan=0 debe normalizarse a una columna para evitar geometría inválida");
  assert.ok(invalidGridSpanModel.warnings.some((warning) => warning.includes("w:gridSpan") && warning.includes("entero decimal positivo")),
    "Un w:gridSpan inválido debe quedar documentado en las advertencias");

  const malformedGridSpanModel = readDocx(makeZip(withGridSpan("abc")));
  const malformedGridSpanTable = malformedGridSpanModel.blocks.find((block) => block.t === "tbl");
  assert.ok(malformedGridSpanTable, "La fixture de gridSpan no numérico debe seguir siendo recuperable");
  assert.equal(malformedGridSpanTable.tbl.rows[0].cells[0].span, 1,
    "Un w:gridSpan no numérico debe normalizarse a una columna");
  assert.ok(malformedGridSpanModel.warnings.some((warning) => warning.includes("w:gridSpan") && warning.includes("valor abc")),
    "Un w:gridSpan no numérico debe producir una advertencia que conserve el valor original");

  for (const lexicalValue of ["2.0", "2e0", "0x2", "-1", "1.5", "9007199254740992", ""]) {
    const model = readDocx(makeZip(withGridSpan(lexicalValue)));
    const table = model.blocks.find((block) => block.t === "tbl");
    assert.ok(table, `La fixture gridSpan="${lexicalValue}" debe seguir siendo recuperable`);
    assert.equal(table.tbl.rows[0].cells[0].span, 1,
      `w:gridSpan="${lexicalValue}" debe rechazarse por no ser un entero decimal positivo seguro`);
    assert.ok(model.warnings.some((warning) => warning.includes("w:gridSpan")),
      `w:gridSpan="${lexicalValue}" debe producir una advertencia`);
  }

  // w:cantSplit debe conservarse en el modelo para que la paginación no
  // fragmente filas que Word marcó explícitamente como indivisibles.
  const cantSplitEntries = sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      const firstRow = xml.match(/<w:tr(?=[\s>])[^>]*>/);
      assert.ok(firstRow, "El fixture debe contener una fila para probar w:cantSplit");
      const rowStart = firstRow.index + firstRow[0].length;
      const nextRow = xml.indexOf("</w:tr>", rowStart);
      assert.ok(nextRow > rowStart, "La primera fila debe tener cierre XML");
      const rowXml = xml.slice(rowStart, nextRow);
      const trPrOpen = rowXml.match(/<w:trPr(?:\s[^>]*)?>/);
      if (trPrOpen) {
        const insertAt = rowStart + trPrOpen.index + trPrOpen[0].length;
        xml = xml.slice(0, insertAt) + "<w:cantSplit/>" + xml.slice(insertAt);
      } else {
        xml = xml.slice(0, rowStart) + "<w:trPr><w:cantSplit/></w:trPr>" + xml.slice(rowStart);
      }
      const modifiedRow = xml.slice(rowStart, xml.indexOf("</w:tr>", rowStart));
      assert.equal((modifiedRow.match(/<w:trPr(?:\s[^>]*)?>/g) ?? []).length, 1,
        "La modificación de la fixture debe conservar un único w:trPr válido");
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  // w:tblHeader y w:cantSplit son tipos OOXML on/off. La presencia con
  // w:val="0" debe desactivar ambas propiedades; la ausencia de w:val las activa.
  const withRowFlags = (headerValue, splitValue) => sourceZip.names().map((name) => {
    if (name !== "word/document.xml") return [name, sourceZip.read(name)];
    let xml = sourceZip.read(name).toString("utf8");
    const firstRow = xml.match(/<w:tr(?=[\\s>])[^>]*>/);
    assert.ok(firstRow, "El fixture de banderas de fila debe contener una fila");
    const rowStart = firstRow.index + firstRow[0].length;
    const rowEnd = xml.indexOf("</w:tr>", rowStart);
    assert.ok(rowEnd > rowStart, "La fila de banderas debe cerrar correctamente");
    const rowBody = xml.slice(rowStart, rowEnd);
    const trPr = rowBody.match(/<w:trPr(?:\\s[^>]*)?>/);
    const flags = `<w:tblHeader${headerValue === null ? "" : ` w:val="${headerValue}"`}/><w:cantSplit${splitValue === null ? "" : ` w:val="${splitValue}"`}/>`;
    if (trPr) {
      const at = rowStart + trPr.index + trPr[0].length;
      xml = xml.slice(0, at) + flags + xml.slice(at);
    } else {
      xml = xml.slice(0, rowStart) + `<w:trPr>${flags}</w:trPr>` + xml.slice(rowStart);
    }
    return [name, Buffer.from(xml)];
  });
  const disabledRowFlags = readDocx(makeZip(withRowFlags("0", "false")));
  const disabledFlagsTable = disabledRowFlags.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(disabledFlagsTable?.rows[0].header, false,
    'w:tblHeader w:val="0" debe desactivar la repetición de cabecera');
  assert.equal(disabledFlagsTable?.rows[0].cantSplit, false,
    'w:cantSplit w:val="false" debe permitir dividir la fila');
  const enabledRowFlags = readDocx(makeZip(withRowFlags(null, null)));
  const enabledFlagsTable = enabledRowFlags.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(enabledFlagsTable?.rows[0].header, true,
    "w:tblHeader sin w:val debe activar la cabecera por defecto");
  assert.equal(enabledFlagsTable?.rows[0].cantSplit, true,
    "w:cantSplit sin w:val debe activar la indivisibilidad por defecto");

  const withFirstRowHeight = (rule) => sourceZip.names().map((name) => {
    if (name !== "word/document.xml") return [name, sourceZip.read(name)];
    let xml = sourceZip.read(name).toString("utf8");
    const firstRow = xml.match(/<w:tr(?=[\\s>])[^>]*>/);
    assert.ok(firstRow, "La fixture de altura debe contener una fila");
    const rowStart = firstRow.index + firstRow[0].length;
    const rowEnd = xml.indexOf("</w:tr>", rowStart);
    assert.ok(rowEnd > rowStart, "La fila de altura debe cerrar correctamente");
    const rowBody = xml.slice(rowStart, rowEnd);
    const trPr = rowBody.match(/<w:trPr(?:\\s[^>]*)?>/);
    const height = `<w:trHeight w:val="12000"${rule === undefined ? "" : ` w:hRule="${rule}"`}/>`;
    if (trPr) {
      const at = rowStart + trPr.index + trPr[0].length;
      xml = xml.slice(0, at) + height + xml.slice(at);
    } else {
      xml = xml.slice(0, rowStart) + `<w:trPr>${height}</w:trPr>` + xml.slice(rowStart);
    }
    return [name, Buffer.from(xml)];
  });
  const autoHeight = readDocx(makeZip(withFirstRowHeight("auto")));
  const autoHeightTable = autoHeight.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(autoHeightTable?.rows[0].minH, undefined,
    'w:trHeight con w:hRule="auto" no debe imponer una altura mínima');
  const defaultHeight = readDocx(makeZip(withFirstRowHeight(undefined)));
  const defaultHeightTable = defaultHeight.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(defaultHeightTable?.rows[0].minH, undefined,
    "Sin w:hRule, el comportamiento auto predeterminado debe ignorar w:val");
  const minimumHeight = readDocx(makeZip(withFirstRowHeight("atLeast")));
  const minimumHeightTable = minimumHeight.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(minimumHeightTable?.rows[0].minH, 600,
    'w:trHeight con w:hRule="atLeast" debe conservar la altura mínima en puntos');

  const exactHeight = readDocx(makeZip(withFirstRowHeight("exact")));
  const exactHeightTable = exactHeight.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.equal(exactHeightTable?.rows[0].minH, 600,
    'w:hRule="exact" se conserva como mínimo conservador para evitar recortar contenido');

  const cantSplitModel = readDocx(makeZip(cantSplitEntries));
  const cantSplitTable = cantSplitModel.blocks.find((block) => block.t === "tbl")?.tbl;
  assert.ok(cantSplitTable?.rows.some((row) => row.cantSplit === true),
    "w:cantSplit debe persistirse en la fila del modelo DOCX");
  const cantSplitResult = convertDocx(makeZip(cantSplitEntries), { fontCatalog: catalog });
  checkPdf(cantSplitResult.doc.toBuffer(), "DOCX con fila w:cantSplit");


  // Una fila w:cantSplit cuya altura mínima excede toda la página debe rechazarse
  // explícitamente: no se permite fragmentarla aunque su texto fuese divisible.
  const cantSplitOversizedEntries = cantSplitEntries.map(([name, raw]) => {
    let data = raw;
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      const firstRow = xml.match(/<w:tr(?=[\s>])[^>]*>/);
      assert.ok(firstRow, "La fixture indivisible debe conservar su primera fila");
      const rowStart = firstRow.index + firstRow[0].length;
      const nextRow = xml.indexOf("</w:tr>", rowStart);
      assert.ok(nextRow > rowStart, "La fila indivisible debe tener cierre XML");
      const rowXml = xml.slice(rowStart, nextRow);
      const trPrOpen = rowXml.match(/<w:trPr(?:\s[^>]*)?>/);
      assert.ok(trPrOpen, "La fila w:cantSplit debe tener propiedades de fila");
      const insertAt = rowStart + trPrOpen.index + trPrOpen[0].length;
      xml = xml.slice(0, insertAt) + '<w:trHeight w:val="30000" w:hRule="exact"/>' + xml.slice(insertAt);
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  assert.throws(
    () => convertDocx(makeZip(cantSplitOversizedEntries), { fontCatalog: catalog }),
    /está marcada w:cantSplit y no cabe completa en el alto útil disponible/,
    "Una fila w:cantSplit demasiado alta debe producir un error explícito, nunca fragmentarse",
  );

  // Una fila w:cantSplit que cabe en una página, pero no en el espacio residual,
  // debe empezar completa en la página siguiente (no basta con conservar el XML).
  const cantSplitPageDoc = new PdfDocument({ fontCatalog: catalog, pageSize: [300, 300], margin: 30 });
  const cantSplitParagraph = (text) => ({ t: "p", spans: [{ text }], st: { size: 10 }, pageBreakBefore: false });
  renderDocx(cantSplitPageDoc, {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [240],
        rows: [
          { header: true, minH: 20, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("CANT_SPLIT_REPEAT_HEADER")] }] },
          { header: false, minH: 150, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("CANT_SPLIT_PRECEDING_ROW")] }] },
          { header: false, cantSplit: true, minH: 60, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("CANT_SPLIT_WHOLE_ROW_ON_NEXT_PAGE")] }] },
        ],
        borders: {}, padX: 5, padY: 2,
      },
    }],
    sections: [{ w: 300, h: 300, top: 30, right: 30, bottom: 30, left: 30, header: 20, footer: 20 }],
    header: [], footer: [], warnings: [],
  });
  assert.equal(cantSplitPageDoc.pageCount, 2, "La fila w:cantSplit debe provocar una segunda página cuando no cabe en el espacio restante");
  const cantSplitPagePath = join(temp, "docx-cantSplit-pagina-completa.pdf");
  writeFileSync(cantSplitPagePath, cantSplitPageDoc.toBuffer());
  const firstCantSplitPage = execFileSync("pdftotext", ["-f", "1", "-l", "1", cantSplitPagePath, "-"], { encoding: "utf8" });
  const secondCantSplitPage = execFileSync("pdftotext", ["-f", "2", "-l", "2", cantSplitPagePath, "-"], { encoding: "utf8" });
  assert.ok(firstCantSplitPage.includes("CANT_SPLIT_REPEAT_HEADER"), "La cabecera inicial debe aparecer en la primera página");
  assert.ok(firstCantSplitPage.includes("CANT_SPLIT_PRECEDING_ROW"), "La fila anterior debe permanecer en la primera página");
  assert.ok(!firstCantSplitPage.includes("CANT_SPLIT_WHOLE_ROW_ON_NEXT_PAGE"), "La fila indivisible no debe comenzar al final de la primera página");
  assert.ok(secondCantSplitPage.includes("CANT_SPLIT_REPEAT_HEADER"), "La cabecera DOCX debe repetirse antes de la fila indivisible");
  assert.ok(secondCantSplitPage.includes("CANT_SPLIT_WHOLE_ROW_ON_NEXT_PAGE"), "La fila indivisible debe aparecer completa en la segunda página");

  // En una sección multicolumna, una tabla debe continuar en la columna siguiente
  // antes de crear una página nueva; las cabeceras repetibles acompañan el salto.
  const cantSplitColumnDoc = new PdfDocument({ fontCatalog: catalog, pageSize: [520, 300], margin: 30 });
  renderDocx(cantSplitColumnDoc, {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [200], borders: {}, padX: 3, padY: 2,
        rows: [
          { header: true, minH: 20, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("COLUMN_TABLE_HEADER")] }] },
          { header: false, minH: 200, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("COLUMN_TABLE_FIRST_COLUMN")] }] },
          { header: false, cantSplit: true, minH: 60, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("COLUMN_TABLE_SECOND_COLUMN")] }] },
        ],
      },
    }],
    sections: [{ w: 520, h: 300, top: 30, right: 30, bottom: 30, left: 30, header: 0, footer: 0, cols: { n: 2, gap: 18 } }],
    header: [], footer: [], warnings: [],
  });
  assert.equal(cantSplitColumnDoc.pageCount, 1,
    "Una fila indivisible de tabla debe pasar a la columna siguiente antes de abrir otra página");
  const cantSplitColumnPath = join(temp, "docx-cantSplit-siguiente-columna.pdf");
  writeFileSync(cantSplitColumnPath, cantSplitColumnDoc.toBuffer());
  const cantSplitColumnText = verifyPdfFile(cantSplitColumnPath, "DOCX tabla en dos columnas", [
    "COLUMN_TABLE_HEADER", "COLUMN_TABLE_FIRST_COLUMN", "COLUMN_TABLE_SECOND_COLUMN",
  ]);
  assert.ok(cantSplitColumnText.includes("COLUMN_TABLE_SECOND_COLUMN"),
    "La fila indivisible debe continuar en la segunda columna de la misma página");

  const cantSplitColumnBbox = execFileSync("pdftotext", ["-bbox", cantSplitColumnPath, "-"], { encoding: "utf8" });
  const columnWord = (token) => {
    const match = cantSplitColumnBbox.match(new RegExp('<word[^>]*xMin="([0-9.]+)"[^>]*>' + token + '</word>'));
    assert.ok(match, "Debe existir coordenada x bbox para " + token);
    return Number(match[1]);
  };
  assert.ok(columnWord("COLUMN_TABLE_SECOND_COLUMN") > columnWord("COLUMN_TABLE_FIRST_COLUMN") + 100,
    "La fila indivisible debe dibujarse en la segunda columna, no superpuesta en la primera");
  assert.equal(cantSplitColumnBbox.split(">COLUMN_TABLE_HEADER</word>").length - 1, 2,
    "La cabecera repetible debe aparecer una vez en cada columna");
  // En la primera página la cabecera ya está dibujada: no debe contarse otra vez
  // al decidir si una fila w:cantSplit cabe en el espacio restante.
  const cantSplitFirstPageDoc = new PdfDocument({ fontCatalog: catalog, pageSize: [300, 300], margin: 30 });
  renderDocx(cantSplitFirstPageDoc, {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [240],
        rows: [
          { header: true, minH: 20, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("CANT_SPLIT_FIRST_PAGE_HEADER")] }] },
          { header: false, cantSplit: true, minH: 195, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("CANT_SPLIT_FIRST_PAGE_ROW")] }] },
        ],
        borders: {}, padX: 5, padY: 2,
      },
    }],
    sections: [{ w: 300, h: 300, top: 30, right: 30, bottom: 30, left: 30, header: 20, footer: 20 }],
    header: [], footer: [], warnings: [],
  });
  assert.equal(cantSplitFirstPageDoc.pageCount, 1,
    "Una fila w:cantSplit que cabe bajo la cabecera ya dibujada debe permanecer en la primera página");
  const cantSplitFirstPagePath = join(temp, "docx-cantSplit-primera-pagina.pdf");
  writeFileSync(cantSplitFirstPagePath, cantSplitFirstPageDoc.toBuffer());
  const cantSplitFirstPageText = verifyPdfFile(cantSplitFirstPagePath, "DOCX w:cantSplit bajo cabecera inicial", [
    "CANT_SPLIT_FIRST_PAGE_HEADER",
    "CANT_SPLIT_FIRST_PAGE_ROW",
  ]);
  assert.ok(cantSplitFirstPageText.includes("CANT_SPLIT_FIRST_PAGE_ROW"),
    "La fila indivisible debe conservarse en la página que ya contiene su cabecera");

  // Una marca w:tblHeader aislada después del bloque inicial no es repetible:
  // debe comportarse como fila de cuerpo y conservar las cabeceras iniciales al paginar.
  const isolatedHeaderDoc = new PdfDocument({ fontCatalog: catalog, pageSize: [300, 300], margin: 30 });
  renderDocx(isolatedHeaderDoc, {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [240],
        rows: [
          { header: true, minH: 18, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("ISOLATED_PREFIX_HEADER_A")] }] },
          { header: true, minH: 18, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("ISOLATED_PREFIX_HEADER_B")] }] },
          { header: false, minH: 175, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("ISOLATED_BODY_BEFORE")] }] },
          { header: true, minH: 55, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("ISOLATED_NONCONTIGUOUS_HEADER")] }] },
          { header: false, minH: 170, cells: [{ span: 1, vmerge: null, blocks: [cantSplitParagraph("ISOLATED_BODY_AFTER")] }] },
        ],
        borders: {}, padX: 5, padY: 2,
      },
    }],
    sections: [{ w: 300, h: 300, top: 30, right: 30, bottom: 30, left: 30, header: 20, footer: 20 }],
    header: [], footer: [], warnings: [],
  });
  assert.equal(isolatedHeaderDoc.pageCount, 3, "Una fila w:tblHeader no contigua debe paginarse como contenido ordinario");
  const isolatedHeaderPath = join(temp, "docx-cabecera-no-contigua.pdf");
  writeFileSync(isolatedHeaderPath, isolatedHeaderDoc.toBuffer());
  const isolatedPages = [1, 2, 3].map((page) => execFileSync(
    "pdftotext", ["-f", String(page), "-l", String(page), isolatedHeaderPath, "-"], { encoding: "utf8" },
  ));
  assert.ok(isolatedPages[0].includes("ISOLATED_PREFIX_HEADER_A") && isolatedPages[0].includes("ISOLATED_PREFIX_HEADER_B") && isolatedPages[0].includes("ISOLATED_BODY_BEFORE"),
    "La primera página debe contener el bloque inicial y la primera fila de cuerpo");
  assert.ok(isolatedPages[1].includes("ISOLATED_PREFIX_HEADER_A") && isolatedPages[1].includes("ISOLATED_PREFIX_HEADER_B") && isolatedPages[1].includes("ISOLATED_NONCONTIGUOUS_HEADER"),
    "La segunda página debe repetir el bloque inicial antes de la fila marcada fuera de posición");
  assert.ok(!isolatedPages[1].includes("ISOLATED_BODY_AFTER"), "La fila posterior debe pasar a la tercera página por falta de espacio");
  assert.ok(isolatedPages[2].includes("ISOLATED_PREFIX_HEADER_A") && isolatedPages[2].includes("ISOLATED_PREFIX_HEADER_B") && isolatedPages[2].includes("ISOLATED_BODY_AFTER"),
    "La tercera página debe repetir solo las cabeceras iniciales y conservar el cuerpo");
  // Una altura mínima explícita (w:trHeight exact) mayor que una página no puede
  // reducirse al fragmentar el texto: la conversión debe rechazarla sin recortar contenido.
  const oversizedEntries = sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      const rowTag = xml.match(/<w:tr(?=[\s>])[^>]*>/);
      assert.ok(rowTag, "El fixture debe contener al menos una fila de tabla");
      xml = xml.replace(rowTag[0], rowTag[0] + '<w:trPr><w:trHeight w:val="30000" w:hRule="exact"/></w:trPr>');
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  assert.throws(
    () => convertDocx(makeZip(oversizedEntries), { fontCatalog: catalog }),
    /La fila \d+ de la tabla .* supera el alto útil de página.*alturas mínimas explícitas siguen siendo indivisibles/,
    "Una fila DOCX imposible de alojar en una página debe producir un error explícito, no contenido recortado",
  );

  // Una tabla anidada larga dentro de una celda exterior debe poder
  // fragmentarse por filas/líneas sin perder texto ni recortar la celda vecina.
  const nestedDoc = new PdfDocument({ fontCatalog: catalog });
  const nestedText = Array.from({ length: 1200 }, (_, i) => "NESTED_CONTENT_" + String(i).padStart(4, "0")).join(" ");
  const nestedParagraph = {
    t: "p",
    spans: [{ text: nestedText }],
    st: { size: 10 },
    pageBreakBefore: false,
  };
  const nestedBoxText = Array.from({ length: 1000 }, (_, i) => "NESTED_BOX_" + String(i).padStart(4, "0")).join(" ");
  const nestedTableBlock = {
    t: "tbl",
    tbl: {
      cols: [180],
      rows: [
        {
          header: false,
          cells: [{ span: 1, vmerge: null, blocks: [nestedParagraph] }],
        },
        {
          header: false,
          cells: [{
            span: 1,
            vmerge: null,
            blocks: [{
              t: "box",
              w: 170,
              h: 32,
              kind: "rect",
              fill: "#F5F5F5",
              stroke: "#333333",
              strokeW: 0.5,
              pad: [4, 4, 4, 4],
              blocks: [{ t: "p", spans: [{ text: nestedBoxText }], st: { size: 10 }, pageBreakBefore: false }],
              align: "left",
            }],
          }],
        },
        {
          header: false,
          cells: [{ span: 1, vmerge: null, blocks: [{ t: "p", spans: [{ text: "NESTED_THIRD_ROW" }], st: { size: 10 }, pageBreakBefore: false }] }],
        },
      ],
      borders: {},
      padX: 5,
      padY: 2,
    },
  };
  const nestedModel = {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [200, 200],
        rows: [{
          header: false,
          cells: [
            { span: 1, vmerge: null, blocks: [nestedTableBlock] },
            { span: 1, vmerge: null, blocks: [{ t: "p", spans: [{ text: "CELDA_ADYACENTE" }], st: { size: 10 }, pageBreakBefore: false }] },
          ],
        }],
        borders: {},
        padX: 5,
        padY: 2,
      },
    }],
    sections: [{ w: 612, h: 792, top: 72, right: 72, bottom: 72, left: 72, header: 30, footer: 30 }],
    header: [],
    footer: [],
    warnings: [],
  };
  renderDocx(nestedDoc, nestedModel);
  assert.ok(nestedDoc.pageCount >= 2, "La tabla anidada larga debe continuar en más de una página");
  const nestedPath = join(temp, "docx-tabla-anidada-fragmentada.pdf");
  writeFileSync(nestedPath, nestedDoc.toBuffer());
  const nestedExtracted = verifyPdfFile(nestedPath, "DOCX con tabla anidada fragmentada", [
    "NESTED_CONTENT_0000",
    "NESTED_CONTENT_1199",
    "NESTED_BOX_0000",
    "NESTED_BOX_0999",
    "NESTED_THIRD_ROW",
    "CELDA_ADYACENTE",
  ]);
  assert.equal((nestedExtracted.match(/NESTED_CONTENT_/g) ?? []).length, 1200,
    "La tabla anidada debe conservar exactamente los 1.200 marcadores tras fragmentarse");
  assert.equal((nestedExtracted.match(/NESTED_BOX_/g) ?? []).length, 1000,
    "El cuadro rectangular anidado debe conservar sus 1.000 marcadores al fragmentarse");
  assert.equal((nestedExtracted.match(/NESTED_THIRD_ROW/g) ?? []).length, 1,
    "La fila posterior al cuadro anidado debe aparecer una sola vez");
  assert.equal((nestedExtracted.match(/CELDA_ADYACENTE/g) ?? []).length, 1,
    "La celda contigua de la tabla exterior no debe duplicarse al fragmentar la tabla anidada");

  // La fragmentación de tablas anidadas no debe fingir que puede dividir
  // objetos atómicos: un cuadro demasiado alto sigue provocando un error claro.
  const atomicNestedDoc = new PdfDocument({ fontCatalog: catalog });
  const atomicNestedTable = {
    t: "tbl",
    tbl: {
      cols: [180],
      rows: [{
        header: false,
        cells: [{
          span: 1,
          vmerge: null,
          blocks: [{
            t: "box",
            w: 180,
            h: 900,
            kind: "rect",
            strokeW: 0,
            pad: [0, 0, 0, 0],
            blocks: [],
            align: "left",
          }],
        }],
      }],
      borders: {},
      padX: 5,
      padY: 2,
    },
  };
  assert.throws(
    () => renderDocx(atomicNestedDoc, {
      blocks: [{
        t: "tbl",
        tbl: {
          cols: [200],
          rows: [{
            header: false,
            cells: [{ span: 1, vmerge: null, blocks: [atomicNestedTable] }],
          }],
          borders: {},
          padX: 5,
          padY: 2,
        },
      }],
      sections: [{ w: 612, h: 792, top: 72, right: 72, bottom: 72, left: 72, header: 30, footer: 30 }],
      header: [],
      footer: [],
      warnings: [],
    }),
    /Solo se pueden dividir filas compuestas por párrafos de texto y tablas anidadas/,
    "Una tabla anidada con un cuadro atómico demasiado alto debe rechazarse en vez de recortarse",
  );

  const atomicEllipseDoc = new PdfDocument({ fontCatalog: catalog });
  const atomicEllipseTable = {
    t: "tbl",
    tbl: {
      cols: [180],
      rows: [{
        header: false,
        cells: [{
          span: 1,
          vmerge: null,
          blocks: [{
            t: "box",
            w: 180,
            h: 900,
            kind: "ellipse",
            stroke: "#333333",
            strokeW: 0.5,
            pad: [0, 0, 0, 0],
            blocks: [],
            align: "left",
          }],
        }],
      }],
      borders: {},
      padX: 5,
      padY: 2,
    },
  };
  assert.throws(
    () => renderDocx(atomicEllipseDoc, {
      blocks: [{
        t: "tbl",
        tbl: {
          cols: [200],
          rows: [{
            header: false,
            cells: [{ span: 1, vmerge: null, blocks: [atomicEllipseTable] }],
          }],
          borders: {},
          padX: 5,
          padY: 2,
        },
      }],
      sections: [{ w: 612, h: 792, top: 72, right: 72, bottom: 72, left: 72, header: 30, footer: 30 }],
      header: [],
      footer: [],
      warnings: [],
    }),
    /Solo se pueden dividir filas compuestas por párrafos de texto y tablas anidadas/,
    "Una elipse demasiado alta debe seguir siendo indivisible y no debe deformarse en fragmentos rectangulares",
  );

  // Una fila DOCX con texto real de muchas líneas se fragmenta entre páginas.
  // Los marcadores extremos permiten comprobar que no se pierde texto al cortar/reanudar.
  const splitSentinels = Array.from({ length: 1400 }, (_, i) => `DOCXROW${String(i).padStart(4, "0")}`).join(" ");
  const splitRowEntries = sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      const firstCellText = /(<w:tr(?=[\s>])[^>]*>[\s\S]*?<w:t(?:\s[^>]*)?>)[\s\S]*?(<\/w:t>)/;
      assert.ok(firstCellText.test(xml), "El fixture de tablas debe contener texto dentro de una fila");
      xml = xml.replace(firstCellText, (_match, open, close) => open + splitSentinels + close);
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  const splitDocx = convertDocx(makeZip(splitRowEntries), { fontCatalog: catalog });
  assert.ok(splitDocx.doc.pageCount >= 2, "La fila DOCX extensa debe continuar en más de una página");
  const splitDocxPath = join(temp, "docx-fila-dividida.pdf");
  writeFileSync(splitDocxPath, splitDocx.doc.toBuffer());
  const splitDocxText = verifyPdfFile(splitDocxPath, "DOCX con fila de texto dividida", [
    "DOCXROW0000",
    "DOCXROW1399",
  ]);
  assert.ok((splitDocxText.match(/DOCXROW/g) ?? []).length >= 1400,
    "La fragmentación DOCX debe conservar todas las líneas del contenido de la celda");

  // Regresión multicolumna de una fila DOCX: las dos celdas se fragmentan en
  // paralelo, pero la primera termina antes. Su último marcador debe sobrevivir
  // mientras la segunda celda continúa en fragmentos posteriores.
  const firstCellSentinels = Array.from({ length: 350 }, (_, i) => `CELL_A_${String(i).padStart(4, "0")}`).join(" ");
  const secondCellSentinels = Array.from({ length: 520 }, (_, i) => `CELL_B_${String(i).padStart(4, "0")}`).join(" ");
  const multiCellEntries = sourceZip.names().map((name) => {
    let data = sourceZip.read(name);
    if (name === "word/document.xml") {
      let xml = data.toString("utf8");
      const rowPattern = /(<w:tr(?=[\s>])[^>]*>)([\s\S]*?)(<\/w:tr>)/g;
      const cellPattern = /<w:tc(?=[\s>])[^>]*>[\s\S]*?<\/w:tc>/g;
      const textNode = /(<w:t(?:\s[^>]*)?>)[\s\S]*?(<\/w:t>)/;
      // El fixture real contiene filas con celdas combinadas/vacías. Elegimos
      // una fila que tenga al menos dos celdas con texto editable, sin asumir
      // que la primera fila visual sea una fila de datos ordinaria.
      const firstRow = [...xml.matchAll(rowPattern)].find((row) => {
        const candidateCells = [...row[2].matchAll(cellPattern)];
        return candidateCells.length >= 2 && candidateCells.slice(0, 2).every((cell) => textNode.test(cell[0]));
      });
      assert.ok(firstRow, "El fixture debe contener una fila con dos celdas de texto");
      const cells = [...firstRow[2].matchAll(cellPattern)];
      const replaceCellText = (cell, replacement) => {
        assert.ok(textNode.test(cell), "Cada celda de la regresión debe contener un nodo de texto");
        return cell.replace(textNode, (_match, open, close) => open + replacement + close);
      };
      let rowBody = firstRow[2];
      const firstCell = cells[0][0];
      const secondCell = cells[1][0];
      rowBody = rowBody.replace(firstCell, replaceCellText(firstCell, firstCellSentinels));
      rowBody = rowBody.replace(secondCell, replaceCellText(secondCell, secondCellSentinels));
      xml = xml.replace(firstRow[0], firstRow[1] + rowBody + firstRow[3]);
      data = Buffer.from(xml);
    }
    return [name, data];
  });
  const multiCellDocx = convertDocx(makeZip(multiCellEntries), { fontCatalog: catalog });
  assert.ok(multiCellDocx.doc.pageCount >= 2, "La fila DOCX con dos celdas extensas debe continuar en varias páginas");
  const multiCellPath = join(temp, "docx-fila-dos-celdas.pdf");
  writeFileSync(multiCellPath, multiCellDocx.doc.toBuffer());
  const multiCellText = verifyPdfFile(multiCellPath, "DOCX con dos celdas fragmentadas", [
    "CELL_A_0000",
    "CELL_A_0349",
    "CELL_B_0000",
    "CELL_B_0519",
  ]);
  assert.equal((multiCellText.match(/CELL_A_/g) ?? []).length, 350,
    "La primera celda debe conservar sus 350 marcadores aunque termine antes que la segunda");
  assert.equal((multiCellText.match(/CELL_B_/g) ?? []).length, 520,
    "La segunda celda debe conservar sus 520 marcadores en todos los fragmentos");

  // Una fila más alta que la página debe continuar en páginas siguientes y repetir encabezado.
  const longTable = new PdfDocument({ fontCatalog: catalog });
  const longCell = Array.from({ length: 1800 }, (_, i) =>
    i === 0 ? "INICIO_FILA" : i === 1799 ? "FIN_FILA" : "contenido" + i,
  ).join(" ");
  longTable.table({
    headers: ["N.º", "Descripción"],
    rows: [["1", longCell]],
    columnWidths: [1, 8],
    repeatHeader: true,
  });
  assert.ok(longTable.pageCount >= 3, "La fila extensa debe dividirse en varias páginas");
  const longTablePath = join(temp, "tabla-fila-dividida.pdf");
  writeFileSync(longTablePath, longTable.toBuffer());
  const longTableText = verifyPdfFile(longTablePath, "tabla con fila dividida", ["INICIO_FILA", "FIN_FILA"]);
  assert.ok((longTableText.match(/Descripción/g) ?? []).length >= 2, "El encabezado debe repetirse después de los saltos de página");

  // En DOCX solo se repite el bloque contiguo de cabeceras al principio de la tabla.
  const docxTable = new PdfDocument({ fontCatalog: catalog });
  const paragraphBlock = (text) => ({
    t: "p",
    spans: [{ text }],
    st: { size: 10 },
    pageBreakBefore: false,
  });
  const tableRow = (left, right, header = false) => ({
    header,
    cells: [
      { span: 1, vmerge: null, blocks: [paragraphBlock(left)] },
      { span: 1, vmerge: null, blocks: [paragraphBlock(right)] },
    ],
  });
  const rows = [
    tableRow("DOCX_HEADER_REPEAT_SENTINEL", "Columna B", true),
    tableRow("DOCX_HEADER_SECOND_SENTINEL", "Segunda cabecera", true),
  ];
  for (let i = 0; i < 100; i++) {
    rows.push(tableRow(
      i === 45 ? "LATE_HEADER_ONLY" : "fila_" + i,
      "contenido_" + i,
      i === 45,
    ));
  }
  docxTable.paragraph("DOCX_DIRECT_SENTINEL");
  renderDocx(docxTable, {
    blocks: [{ t: "tbl", tbl: { cols: [200, 200], rows, borders: {}, padX: 5, padY: 2 } }],
    sections: [{ w: 612, h: 792, top: 72, right: 72, bottom: 72, left: 72, header: 30, footer: 30 }],
    header: [],
    footer: [],
    warnings: [],
  });
  const docxTablePath = join(temp, "docx-tabla-cabeceras.pdf");
  writeFileSync(docxTablePath, docxTable.toBuffer());
  const docxTableText = verifyPdfFile(docxTablePath, "cabeceras DOCX");
  const docxTablePages = Number(execFileSync("pdfinfo", [docxTablePath], { encoding: "utf8" }).match(/^Pages:\s+(\d+)/m)?.[1] ?? 0);
  assert.ok(docxTableText.includes("DOCX_DIRECT_SENTINEL"), "El documento de regresión debe extraer texto de párrafo directo");
  assert.ok(docxTablePages >= 3, "La tabla DOCX debe cruzar varias páginas");
  assert.equal((docxTableText.match(/DOCX_HEADER_REPEAT_SENTINEL/g) ?? []).length, docxTablePages,
    "La primera fila de cabecera debe aparecer una vez en cada página");
  assert.equal((docxTableText.match(/DOCX_HEADER_SECOND_SENTINEL/g) ?? []).length, docxTablePages,
    "La segunda fila contigua de cabecera también debe repetirse");
  assert.equal((docxTableText.match(/LATE_HEADER_ONLY/g) ?? []).length, 1,
    "Una fila marcada como cabecera fuera del bloque inicial no debe repetirse");
  // Filas multicolumna con tipografías y alturas de línea distintas.
  // La fragmentación debe avanzar cada celda en sus propias fronteras, sin
  // exigir coincidencias verticales entre las líneas de columnas diferentes.
  const unevenDoc = new PdfDocument({ fontCatalog: catalog });
  const tokensA = Array.from({ length: 360 }, (_, i) => `UNEQUAL_A_${String(i).padStart(4, "0")}`).join(" ");
  const tokensB = Array.from({ length: 520 }, (_, i) => `UNEQUAL_B_${String(i).padStart(4, "0")}`).join(" ");
  const unevenParagraph = (text, size) => ({
    t: "p",
    spans: [{ text }],
    st: { size },
    pageBreakBefore: false,
  });
  renderDocx(unevenDoc, {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [200, 200],
        rows: [{
          header: false,
          cells: [
            { span: 1, vmerge: null, blocks: [unevenParagraph(tokensA, 7.3)] },
            { span: 1, vmerge: null, blocks: [unevenParagraph(tokensB, 12.7)] },
          ],
        }],
        borders: {},
        padX: 5,
        padY: 2,
      },
    }],
    sections: [{ w: 612, h: 792, top: 72, right: 72, bottom: 72, left: 72, header: 30, footer: 30 }],
    header: [],
    footer: [],
    warnings: [],
  });
  assert.ok(unevenDoc.pageCount >= 2, "La fila con alturas de línea distintas debe fragmentarse en varias páginas");
  const unevenPath = join(temp, "docx-fila-alturas-desiguales.pdf");
  writeFileSync(unevenPath, unevenDoc.toBuffer());
  const unevenText = verifyPdfFile(unevenPath, "DOCX con alturas de línea desiguales", [
    "UNEQUAL_A_0000",
    "UNEQUAL_A_0359",
    "UNEQUAL_B_0000",
    "UNEQUAL_B_0519",
  ]);
  assert.equal((unevenText.match(/UNEQUAL_A_/g) ?? []).length, 360,
    "La celda de fuente pequeña debe conservar todos sus marcadores");
  assert.equal((unevenText.match(/UNEQUAL_B_/g) ?? []).length, 520,
    "La celda de fuente grande debe conservar todos sus marcadores");

  // Una fila de continuación w:vMerge también debe poder dividirse sin perder texto.
  // El borde superior de la celda combinada debe reaparecer al comenzar cada página.
  const mergedDoc = new PdfDocument({ fontCatalog: catalog });
  const mergedTokens = Array.from({ length: 480 }, (_, i) => `VMERGE_CONT_${String(i).padStart(4, "0")}`).join(" ");
  const mergedParagraph = (text) => ({
    t: "p",
    spans: [{ text }],
    st: { size: 10 },
    pageBreakBefore: false,
  });
  renderDocx(mergedDoc, {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [200, 200],
        rows: [
          {
            header: true,
            cells: [
              { span: 1, vmerge: null, blocks: [mergedParagraph("VMERGE_REPEAT_HEADER")] },
              { span: 1, vmerge: null, blocks: [mergedParagraph("VMERGE_REPEAT_HEADER_B")] },
            ],
          },
          {
            header: false,
            cells: [
              { span: 1, vmerge: "restart", blocks: [mergedParagraph("VMERGE_START")] },
              { span: 1, vmerge: null, blocks: [mergedParagraph("VMERGE_ADJACENT")] },
            ],
          },
          {
            header: false,
            cells: [
              { span: 1, vmerge: "cont", borders: { top: { w: 1.25, color: "#123456" } }, blocks: [mergedParagraph(mergedTokens)] },
              { span: 1, vmerge: null, blocks: [mergedParagraph("VMERGE_RIGHT_CELL")] },
            ],
          },
          {
            header: false,
            cells: [
              { span: 1, vmerge: "cont", blocks: [mergedParagraph("VMERGE_FINAL_CONTINUATION")] },
              { span: 1, vmerge: null, blocks: [mergedParagraph("VMERGE_FINAL_RIGHT")] },
            ],
          },
        ],
        borders: {},
        padX: 5,
        padY: 2,
      },
    }],
    sections: [{ w: 612, h: 792, top: 72, right: 72, bottom: 72, left: 72, header: 30, footer: 30 }],
    header: [],
    footer: [],
    warnings: [],
  });
  assert.ok(mergedDoc.pageCount >= 2, "La continuación vertical extensa debe fragmentarse entre páginas");
  const mergedPath = join(temp, "docx-vmerge-fragmentado.pdf");
  writeFileSync(mergedPath, mergedDoc.toBuffer());
  const mergedText = verifyPdfFile(mergedPath, "DOCX con continuación vertical", [
    "VMERGE_REPEAT_HEADER",
    "VMERGE_REPEAT_HEADER_B",
    "VMERGE_START",
    "VMERGE_ADJACENT",
    "VMERGE_CONT_0000",
    "VMERGE_CONT_0479",
    "VMERGE_RIGHT_CELL",
    "VMERGE_FINAL_CONTINUATION",
    "VMERGE_FINAL_RIGHT",
  ]);
  assert.equal((mergedText.match(/VMERGE_CONT_/g) ?? []).length, 480,
    "La celda de continuación vertical debe conservar todos sus marcadores al fragmentarse");
  assert.equal((mergedText.match(/VMERGE_REPEAT_HEADER(?!_B)/g) ?? []).length, mergedDoc.pageCount,
    "La cabecera de la tabla debe repetirse exactamente una vez por página de la fila fragmentada");
  const mergedQdf = execFileSync("qpdf", ["--qdf", "--object-streams=disable", mergedPath, "-"], { encoding: "latin1" });
  const continuationTopBorders = (mergedQdf.match(/1\.25 w/g) ?? []).length;
  assert.ok(continuationTopBorders >= mergedDoc.pageCount - 1,
    "Cada fragmento de continuación que empieza en una página nueva debe recuperar el borde superior de la celda combinada");

  // La misma combinación vertical debe sobrevivir al cambio de columna:
  // la continuación larga se fragmenta en la segunda columna, se repite la
  // cabecera y se restaura el borde superior sin perder ni duplicar marcadores.
  const mergedColumnDoc = new PdfDocument({ fontCatalog: catalog, pageSize: [520, 500], margin: 30 });
  const mergedColumnTokens = Array.from({ length: 40 }, (_, i) => `VMERGE_COLUMN_${String(i).padStart(4, "0")}`).join(" ");
  renderDocx(mergedColumnDoc, {
    blocks: [{
      t: "tbl",
      tbl: {
        cols: [200],
        rows: [
          { header: true, minH: 20, cells: [{ span: 1, vmerge: null, blocks: [mergedParagraph("VMERGE_COLUMN_HEADER")] }] },
          { header: false, minH: 24, cells: [{ span: 1, vmerge: "restart", blocks: [mergedParagraph("VMERGE_COLUMN_ORIGIN")] }] },
          { header: false, cells: [{ span: 1, vmerge: "cont", borders: { top: { w: 1.5, color: "#654321" } }, blocks: [mergedParagraph(mergedColumnTokens)] }] },
        ],
        borders: {}, padX: 5, padY: 2,
      },
    }],
    sections: [{ w: 520, h: 500, top: 30, right: 30, bottom: 30, left: 30, header: 0, footer: 0, cols: { n: 2, gap: 18 } }],
    header: [], footer: [], warnings: [],
  });
  assert.equal(mergedColumnDoc.pageCount, 1,
    "La fila vMerge extensa debe continuar en la columna siguiente antes de abrir otra página");
  const mergedColumnPath = join(temp, "docx-vmerge-siguiente-columna.pdf");
  writeFileSync(mergedColumnPath, mergedColumnDoc.toBuffer());
  const mergedColumnText = verifyPdfFile(mergedColumnPath, "DOCX vMerge en columnas", [
    "VMERGE_COLUMN_HEADER", "VMERGE_COLUMN_ORIGIN", "VMERGE_COLUMN_0000", "VMERGE_COLUMN_0039",
  ]);
  assert.equal((mergedColumnText.match(/VMERGE_COLUMN_\d{4}/g) ?? []).length, 40,
    "La continuación vMerge en columnas debe conservar exactamente sus 40 marcadores");
  assert.equal((mergedColumnText.match(/VMERGE_COLUMN_HEADER/g) ?? []).length, 2,
    "La cabecera debe repetirse exactamente una vez al pasar a la segunda columna");
  const mergedColumnBbox = execFileSync("pdftotext", ["-bbox", mergedColumnPath, "-"], { encoding: "utf8" });
  const mergedColumnX = (token) => {
    const match = mergedColumnBbox.match(new RegExp('<word[^>]*xMin="([0-9.]+)"[^>]*>' + token + '</word>'));
    assert.ok(match, "Debe existir coordenada bbox para " + token);
    return Number(match[1]);
  };
  assert.ok(mergedColumnX("VMERGE_COLUMN_0039") > mergedColumnX("VMERGE_COLUMN_0000") + 100,
    "Los marcadores de la continuación deben ocupar la segunda columna");
  const mergedColumnQdf = execFileSync("qpdf", ["--qdf", "--object-streams=disable", mergedColumnPath, "-"], { encoding: "latin1" });
  assert.ok((mergedColumnQdf.match(/1\.5 w/g) ?? []).length >= 1,
    "La continuación vMerge debe recuperar su borde superior al comenzar la segunda columna");

  const noto = "/usr/share/fonts/truetype/noto";
  const cjk = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc";
  const fallback = [
    `${noto}/NotoSansArabic-Regular.ttf`,
    `${noto}/NotoSansHebrew-Regular.ttf`,
    `${noto}/NotoSansDevanagari-Regular.ttf`,
    `${noto}/NotoSansBengali-Regular.ttf`,
    `${noto}/NotoSansTamil-Regular.ttf`,
    `${noto}/NotoSansThai-Regular.ttf`,
    `${cjk}#2@zh`,
    `${cjk}#0@ja`,
    `${cjk}#1@ko`,
  ].join(",");
  const multiOut = join(temp, "idiomas");
  execFileSync(process.execPath, [
    join(root, "dist", "cli.js"),
    join(root, "pruebas", "idiomas.json"),
    "--formato", "pdf",
    "--salida", multiOut,
    "--font", `${noto}/NotoSans-Regular.ttf`,
    "--fallback", fallback,
  ], { cwd: root, stdio: "pipe" });
  const multiPdf = readdirSync(multiOut).find((f) => f.endsWith(".pdf"));
  assert.ok(multiPdf, "La prueba de 30 idiomas debe generar un PDF");
  const multiPath = join(multiOut, multiPdf);
  checkPdf(readFileSync(multiPath), "30 idiomas");
  verifyPdfFile(multiPath, "30 idiomas", ["你好", "こんにちは", "नमस्ते", "বাংলাদেশ", "தமிழ்"]);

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
    const pdfPath = join(out, pdfs[0]);
    checkPdf(readFileSync(pdfPath), "CLI " + input);
    verifyPdfFile(pdfPath, "CLI " + input);
  }


  // Las secciones continuous pueden cambiar la distribución de columnas sin
  // crear una página: el nuevo flujo debe comenzar debajo de la columna más
  // profunda, no debajo del cursor de la última columna activa.
  const continuousColumnDoc = new PdfDocument({ pageSize: [420, 520], margin: 40, fontCatalog: diagnosticCatalog });
  renderDocx(continuousColumnDoc, {
    blocks: [
      { t: "p", spans: [{ text: "CONT_COL_LEFT_START" }], st: { size: 12, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "cb" },
      { t: "p", spans: [{ text: "CONT_COL_RIGHT_BLOCK RIGHT_COLUMN_LINE_A RIGHT_COLUMN_LINE_B RIGHT_COLUMN_BOTTOM" }], st: { size: 12, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "CONT_COL_SINGLE_AFTER" }], st: { size: 12, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 420, h: 520, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, cols: { n: 2, gap: 24 } },
      { w: 420, h: 520, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "continuous" },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(continuousColumnDoc.pageCount, 1,
    "Una sección continuous que pasa de dos columnas a una debe continuar en la misma página cuando hay espacio");
  const continuousColumnPath = join(temp, "docx-continuous-two-to-one.pdf");
  writeFileSync(continuousColumnPath, continuousColumnDoc.toBuffer());
  const continuousColumnText = verifyPdfFile(continuousColumnPath, "DOCX continuous dos columnas a una", [
    "CONT_COL_LEFT_START", "CONT_COL_RIGHT_BLOCK", "RIGHT_COLUMN_BOTTOM", "CONT_COL_SINGLE_AFTER",
  ]);
  const continuousColumnBbox = execFileSync("pdftotext", ["-bbox", continuousColumnPath, "-"], { encoding: "utf8" });
  const wordY = (token) => {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = continuousColumnBbox.match(new RegExp('<word\\b[^>]*yMin="([0-9.]+)"[^>]*>' + escaped + '<\\/word>'));
    assert.ok(match, "Debe existir coordenada bbox para " + token);
    return Number(match[1]);
  };
  assert.ok(wordY("CONT_COL_SINGLE_AFTER") > wordY("RIGHT_COLUMN_BOTTOM"),
    "El flujo de una columna debe comenzar debajo del contenido más profundo de la columna derecha");

  // Transición inversa: una sección continuous de una a dos columnas empieza
  // debajo del párrafo anterior y no reinicia el cursor al inicio de página.
  const continuousOneToTwoDoc = new PdfDocument({ pageSize: [420, 520], margin: 40, fontCatalog: diagnosticCatalog });
  renderDocx(continuousOneToTwoDoc, {
    blocks: [
      { t: "p", spans: [{ text: "CONT_SINGLE_BEFORE" }], st: { size: 12, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "CONT_TWO_AFTER" }], st: { size: 12, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 420, h: 520, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0 },
      { w: 420, h: 520, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "continuous", cols: { n: 2, gap: 24 } },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(continuousOneToTwoDoc.pageCount, 1,
    "Una sección continuous que pasa de una columna a dos debe continuar en la misma página");
  const continuousOneToTwoPath = join(temp, "docx-continuous-one-to-two.pdf");
  writeFileSync(continuousOneToTwoPath, continuousOneToTwoDoc.toBuffer());
  verifyPdfFile(continuousOneToTwoPath, "DOCX continuous una columna a dos", ["CONT_SINGLE_BEFORE", "CONT_TWO_AFTER"]);
  const oneToTwoBbox = execFileSync("pdftotext", ["-bbox", continuousOneToTwoPath, "-"], { encoding: "utf8" });
  const yOf = (xml, token) => {
    const match = xml.match(new RegExp('<word\\b[^>]*yMin="([0-9.]+)"[^>]*>' + token + '<\\/word>'));
    assert.ok(match, "Debe existir coordenada bbox para " + token);
    return Number(match[1]);
  };
  assert.ok(yOf(oneToTwoBbox, "CONT_TWO_AFTER") > yOf(oneToTwoBbox, "CONT_SINGLE_BEFORE"),
    "El nuevo flujo multicolumna no debe superponerse al párrafo anterior");


  // La transición continuous de tres columnas a una debe respetar la columna más profunda.
  const continuousThreeToOneDoc = new PdfDocument({ pageSize: [520, 620], margin: 40, fontCatalog: diagnosticCatalog });
  const columnText = (prefix, count) => Array.from({ length: count }, (_, i) => prefix + "_" + String(i).padStart(3, "0")).join(" ");
  renderDocx(continuousThreeToOneDoc, {
    blocks: [
      { t: "p", spans: [{ text: "L3_START " + columnText("THREE_LEFT", 8) }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "cb" },
      { t: "p", spans: [{ text: "M3_START " + columnText("THREE_MIDDLE", 14) }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "cb" },
      { t: "p", spans: [{ text: "R3_START " + columnText("R3", 18) }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "SINGLE_AFTER" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 520, h: 620, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, cols: { n: 3, gap: 18 } },
      { w: 520, h: 620, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "continuous" },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(continuousThreeToOneDoc.pageCount, 1, "La transición de tres columnas a una debe continuar en la misma página si hay espacio");
  const continuousThreeToOnePath = join(temp, "docx-continuous-three-to-one.pdf");
  writeFileSync(continuousThreeToOnePath, continuousThreeToOneDoc.toBuffer());
  verifyPdfFile(continuousThreeToOnePath, "DOCX continuous tres columnas a una", ["L3_START", "M3_START", "R3_START", "R3_017", "SINGLE_AFTER"]);
  const threeToOneBbox = execFileSync("pdftotext", ["-bbox", continuousThreeToOnePath, "-"], { encoding: "utf8" });
  const threeToOneY = (token) => {
    const match = threeToOneBbox.match(new RegExp('<word\\b[^>]*yMin="([0-9.]+)"[^>]*>' + token + '<\\/word>'));
    assert.ok(match, "Debe existir coordenada bbox para " + token);
    return Number(match[1]);
  };
  assert.ok(threeToOneY("SINGLE_AFTER") > threeToOneY("R3_017"), "La sección de una columna debe comenzar debajo de la tercera columna, la más profunda");
  // Una sección nextPage que sigue a un pageBreak explícito debe reutilizar
  // la página vacía recién creada, incluso si el documento ya tiene páginas.
  const blankSectionDoc = new PdfDocument({ pageSize: [300, 300], margin: 30, fontCatalog: diagnosticCatalog });
  renderDocx(blankSectionDoc, {
    blocks: [
      { t: "p", spans: [{ text: "BEFORE_EXPLICIT_PAGE_BREAK" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
      { t: "pb" },
      { t: "section", index: 1 },
      { t: "p", spans: [{ text: "AFTER_EXPLICIT_PAGE_BREAK_SECTION" }], st: { size: 11, lineHeight: 1.2, spaceAfter: 0 } },
    ],
    sections: [
      { w: 300, h: 300, top: 30, right: 30, bottom: 30, left: 30, header: 0, footer: 0 },
      { w: 420, h: 520, top: 40, right: 40, bottom: 40, left: 40, header: 0, footer: 0, type: "nextPage" },
    ],
    header: [], footer: [], warnings: [],
  });
  assert.equal(blankSectionDoc.pageCount, 2,
    "Una sección iniciada sobre una página vacía después de pageBreak no debe crear una página en blanco adicional");
  assert.equal(blankSectionDoc.pageWidth, 420, "La página vacía debe adoptar el ancho de la nueva sección");
  assert.equal(blankSectionDoc.pageHeight, 520, "La página vacía debe adoptar el alto de la nueva sección");
  const blankSectionPath = join(temp, "section-reuses-explicit-blank-page.pdf");
  writeFileSync(blankSectionPath, blankSectionDoc.toBuffer());
  verifyPdfFile(blankSectionPath, "sección reutiliza página explícita", ["BEFORE_EXPLICIT_PAGE_BREAK", "AFTER_EXPLICIT_PAGE_BREAK_SECTION"]);

  console.log("OK: API, PDF/A-2b, ZIP/CRC/cabeceras, qpdf, Poppler, Unicode/.notdef, 6 fixtures DOCX, paginación de filas DOCX de texto, repetición de cabeceras, 30 idiomas y 12 entradas CLI.");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
