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
