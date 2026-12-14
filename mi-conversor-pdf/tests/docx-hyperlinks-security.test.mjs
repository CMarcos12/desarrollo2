import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { convertDocx } from "../dist/docx.js";

function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function makeStoredZip(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const filename = Buffer.from(name);
    const data = Buffer.from(value);
    const crc = crc32(data);
    const header = Buffer.alloc(30 + filename.length);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(filename.length, 26);
    filename.copy(header, 30);
    local.push(header, data);

    const entry = Buffer.alloc(46 + filename.length);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(filename.length, 28);
    filename.copy(entry, 46);
    entry.writeUInt32LE(offset, 42);
    central.push(entry);
    offset += header.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");

function convertWithRelationships(relationships) {
  const document = `<?xml version="1.0" encoding="UTF-8"?>
  <w:document xmlns:w="${W}" xmlns:r="${R}"><w:body><w:p>
    <w:hyperlink r:id="rIdSafe"><w:r><w:t>ENLACE_SEGURO</w:t></w:r></w:hyperlink>
    <w:hyperlink r:id="rIdUnsafe"><w:r><w:t>ENLACE_NO_SEGURO</w:t></w:r></w:hyperlink>
    <w:hyperlink r:id="rIdDuplicate"><w:r><w:t>ENLACE_DUPLICADO</w:t></w:r></w:hyperlink>
  </w:p><w:sectPr/></w:body></w:document>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
  <Relationships xmlns="${REL}">${relationships}</Relationships>`;
  return convertDocx(makeStoredZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
  }), { fonts: { regular: font } });
}

test("acepta HTTPS y rechaza esquemas activos, credenciales y relaciones ambiguas", () => {
  const relationship = (id, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${target}" TargetMode="External"/>`;
  const result = convertWithRelationships([
    relationship("rIdSafe", "https://example.com/documento?q=1"),
    relationship("rIdUnsafe", "javascript:alert(1)"),
    relationship("rIdDuplicate", "https://example.com/primero"),
    relationship("rIdDuplicate", "https://example.com/segundo"),
  ].join(""));
  const pdf = result.doc.toBuffer().toString("latin1");

  assert.ok(pdf.includes("https://example.com"), "el destino HTTPS válido debe permanecer en el PDF");
  assert.equal(pdf.toLowerCase().includes("javascript:"), false);
  assert.equal(pdf.includes("primero") || pdf.includes("segundo"), false);
  assert.ok(result.warnings.some((warning) => warning.includes("destino no seguro")),
    "el destino con esquema activo debe generar una advertencia");
  assert.ok(result.warnings.some((warning) => warning.includes("identificador duplicado")),
    "los identificadores de relación duplicados deben invalidarse");
  assert.ok(result.warnings.some((warning) => warning.includes("sin destino PDF")),
    "el texto de los enlaces sin destino válido debe conservarse sin acción");
});

test("rechaza enlaces externos con usuario/contraseña y controles codificados", () => {
  const relationship = (id, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${target}" TargetMode="External"/>`;
  const result = convertWithRelationships([
    relationship("rIdSafe", "https://user:password@example.com/"),
    relationship("rIdUnsafe", "https://example.com/%0d%0aHeader"),
    relationship("rIdDuplicate", "file:///etc/passwd"),
  ].join(""));
  const pdf = result.doc.toBuffer().toString("latin1");

  assert.equal(/user:password|%0d|file:\/\//i.test(pdf), false);
  assert.ok(result.warnings.filter((warning) => warning.includes("destino no seguro")).length >= 3);
});
