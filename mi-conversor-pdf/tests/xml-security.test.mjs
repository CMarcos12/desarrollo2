import test from "node:test";
import assert from "node:assert/strict";
import { parseXml, elems, attr, textOf } from "../dist/xml.js";

test("XML conserva entidades, CDATA y atributos con signo mayor que", () => {
  const root = parseXml('<?xml version="1.0"?><root value="a > b"><text>A &amp; B &#233; &#x1F600;</text><raw><![CDATA[x < y && z]]></raw></root>');
  assert.equal(attr(root, "value"), "a > b");
  assert.equal(textOf(elems(root)[0]), "A & B é 😀");
  assert.equal(textOf(elems(root)[1]), "x < y && z");
});

test("XML ignora comentarios válidos sin alterar el árbol", () => {
  const root = parseXml("<root><!-- comentario --><a/>texto</root>");
  assert.equal(elems(root).length, 1);
  assert.equal(textOf(root), "texto");
});

test("XML rechaza comentarios, CDATA e instrucciones sin cierre", () => {
  assert.throws(() => parseXml("<root><!-- roto</root>"), /comentario sin cierre/);
  assert.throws(() => parseXml("<root><![CDATA[roto</root>"), /CDATA sin cierre/);
  assert.throws(() => parseXml("<?xml version='1.0'<root/>"), /instrucción de procesamiento sin cierre/);
});

test("XML rechaza estructuras de elementos mal formadas", () => {
  assert.throws(() => parseXml("<root><a></root>"), /cierre inesperado/);
  assert.throws(() => parseXml("<root>"), /sin cierre/);
  assert.throws(() => parseXml("<root/><other/>"), /más de un elemento raíz/);
  assert.throws(() => parseXml("<root></root>texto"), /texto fuera del elemento raíz/);
  assert.throws(() => parseXml("<root a='1' a='2'/>"), /atributo duplicado/);
});

test("XML rechaza DTD, entidades desconocidas y referencias numéricas ilegales", () => {
  assert.throws(() => parseXml("<!DOCTYPE root [<!ENTITY x 'y'>]><root/>"), /DTD y entidades externas/);
  assert.throws(() => parseXml("<root>&external;</root>"), /entidad desconocida/);
  assert.throws(() => parseXml("<root>&#0;</root>"), /carácter no permitido/);
  assert.throws(() => parseXml("<root>&incompleta</root>"), /entidad incompleta/);
});

test("XML rechaza caracteres de control literales y delimitadores prohibidos", () => {
  assert.throws(() => parseXml("<root>\u0001</root>"), /carácter literal no permitido/);
  assert.throws(() => parseXml("<root><!--\u0001--></root>"), /carácter literal no permitido/);
  assert.throws(() => parseXml("<root value=\"a < b\"/>"), /contiene '<'/);
  assert.throws(() => parseXml("<root>texto ]]> inválido</root>"), /no está permitida fuera de CDATA/);
});


test("XML limita profundidad y cantidad de elementos para evitar agotamiento de recursos", () => {
  const deep = "<a>".repeat(257) + "</a>".repeat(257);
  assert.throws(() => parseXml(deep), /profundidad XML superior/);
  const many = "<root>" + "<a/>".repeat(500_000) + "</root>";
  assert.throws(() => parseXml(many), /supera el límite de 500000 elementos/);
});


test("XML valida la declaración, las instrucciones de procesamiento y su posición", () => {
  assert.doesNotThrow(() => parseXml('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><root/>'));
  assert.doesNotThrow(() => parseXml('<?xml version="1.0"?><!--ok--><root><?custom data?></root>'));
  assert.throws(() => parseXml('<?xml version="1.1"?><root/>'), /declaración XML no válida/);
  assert.throws(() => parseXml('<?xml encoding="UTF-8"?><root/>'), /declaración XML no válida/);
  assert.throws(() => parseXml('<!--antes--><?xml version="1.0"?><root/>'), /fuera de posición/);
  assert.throws(() => parseXml('<root/><?xml version="1.0"?>'), /fuera de posición/);
  assert.throws(() => parseXml('<?xml version="1.0"?><?xml version="1.0"?><root/>'), /duplicada/);
  assert.throws(() => parseXml('<?XML version="1.0"?><root/>'), /fuera de posición o duplicada/);
  assert.throws(() => parseXml('<?1invalid?><root/>'), /objetivo.*no válido/);
});

test("XML exige separadores entre atributos y sintaxis correcta de etiquetas vacías", () => {
  assert.throws(() => parseXml('<root a="1"b="2"/>'), /falta espacio antes del atributo/);
  assert.throws(() => parseXml("<root a='1'/ >"), /espacio no permitido entre '\/' y '>'/);
  assert.doesNotThrow(() => parseXml('<root a="1" b="2" />'));
});

test("XML normaliza espacios literales en valores de atributos", () => {
  const root = parseXml('<root value="uno\tdos\ntres\rcuatro"/>');
  assert.equal(attr(root, "value"), "uno dos tres cuatro");
});

test("XML rechaza comentarios con secuencias de guiones inválidas", () => {
  assert.throws(() => parseXml("<root><!--a--b--></root>"), /comentario contiene/);
  assert.throws(() => parseXml("<root><!--a---></root>"), /comentario contiene/);
});


test("XML acepta BOM UTF-8 inicial y valida estrictamente los cierres", () => {
  assert.doesNotThrow(() => parseXml('\uFEFF<?xml version="1.0"?><root/>'));
  assert.throws(() => parseXml("<root></ root>"), /espacio no permitido antes del nombre de cierre/);
  assert.doesNotThrow(() => parseXml("<root></root   >"));
});


test("XML normaliza finales de línea sin alterar tabulaciones referenciadas", () => {
  const root = parseXml("<root value='a\r\nb&#x9;c'>x\r\ny\rz</root>");
  assert.equal(attr(root, "value"), "a b\tc");
  assert.equal(textOf(root), "x\ny\nz");
});
