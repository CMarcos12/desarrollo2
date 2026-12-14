import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { readDocx, convertDocx } from "../dist/docx.js";
import { FontCatalog } from "../dist/fontcatalog.js";

function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const filename = Buffer.from(name, "utf8"), raw = Buffer.from(value, "utf8");
    const crc = crc32(raw);
    const local = Buffer.alloc(30 + filename.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(raw.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(filename.length, 26);
    filename.copy(local, 30);
    locals.push(local, raw);

    const central = Buffer.alloc(46 + filename.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(raw.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(filename.length, 28);
    filename.copy(central, 46);
    central.writeUInt32LE(offset, 42);
    centrals.push(central);
    offset += local.length + raw.length;
  }
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

const para = (text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
const header = (text, tag) => `<w:${tag} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${para(text)}</w:${tag}>`;


test("DOCX valida continuidad y extensión de las celdas combinadas verticalmente", () => {
  const makeTable = (rows) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid>${rows}</w:tbl><w:sectPr/></w:body></w:document>`;
  const cell = (merge, fill = "", span = 1) => `<w:tc><w:tcPr>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${merge ? `<w:vMerge${merge === "restart" ? ' w:val="restart"' : ""}/>` : ""}${fill ? `<w:shd w:fill="${fill}"/>` : ""}</w:tcPr>${para("celda")}</w:tc>`;
  const row = (a, b = cell("")) => `<w:tr>${a}${b}</w:tr>`;
  const valid = readDocx(makeZip({ "word/document.xml": makeTable(
    row(cell("restart", "FF0000")) +
    row(cell("cont")) +
    row(cell("cont"))
  ) }));
  const validCells = valid.blocks[0].tbl.rows.map((r) => r.cells[0]);
  assert.deepEqual(validCells.map((c) => c.vmerge), ["restart", "cont", "cont"]);
  assert.deepEqual(validCells.map((c) => c.fill), ["#FF0000", "#FF0000", "#FF0000"]);
  assert.equal(valid.warnings.some((w) => w.includes("w:vMerge de continuación")), false);

  const broken = readDocx(makeZip({ "word/document.xml": makeTable(
    row(cell("restart", "00FF00")) +
    row(cell("")) +
    row(cell("cont"))
  ) }));
  assert.equal(broken.blocks[0].tbl.rows[2].cells[0].vmerge, null, "una fila normal termina la combinación vertical");
  assert.ok(broken.warnings.some((w) => w.includes("w:vMerge de continuación")), "la continuación huérfana debe advertirse");

  const mismatched = readDocx(makeZip({ "word/document.xml": makeTable(
    row(cell("restart", "0000FF", 2), "") +
    row(cell("cont", "", 1), cell(""))
  ) }));
  assert.equal(mismatched.blocks[0].tbl.rows[1].cells[0].vmerge, null, "un gridSpan distinto no continúa la combinación");
  assert.ok(mismatched.warnings.some((w) => w.includes("w:vMerge de continuación")));
});


test("DOCX rechaza extensiones gridSpan no enteras, nulas o fuera de rango", () => {
  const spans = ["0", "-2", "1.5", "257", "no-numero"];
  const cells = spans.map((value) => `<w:tc><w:tcPr><w:gridSpan w:val="${value}"/></w:tcPr>${para("celda")}</w:tc>`).join("");
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid><w:tr>${cells}</w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": document }));
  assert.deepEqual(model.blocks[0].tbl.rows[0].cells.map((cell) => cell.span), [1, 1, 1, 1, 1]);
  assert.ok(model.warnings.some((warning) => warning.includes("w:gridSpan contiene una extensión no válida")));
});


test("DOCX interpreta la sangría de tabla en twips y advierte unidades no compatibles", () => {
  const makeDocument = (indent) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr>${indent}</w:tblPr><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc>${para("sangría")}</w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const valid = readDocx(makeZip({ "word/document.xml": makeDocument('<w:tblInd w:w="720" w:type="dxa"/>') }));
  assert.equal(valid.blocks[0].tbl.indent, 36);
  assert.equal(valid.warnings.some((warning) => warning.includes("w:tblInd")), false);

  const unsupported = readDocx(makeZip({ "word/document.xml": makeDocument('<w:tblInd w:w="500" w:type="pct"/>') }));
  assert.equal(unsupported.blocks[0].tbl.indent, undefined);
  assert.ok(unsupported.warnings.some((warning) => warning.includes("w:tblInd contiene una unidad")));
  const invalid = readDocx(makeZip({ "word/document.xml": makeDocument('<w:tblInd w:w="-20" w:type="dxa"/>') }));
  assert.equal(invalid.blocks[0].tbl.indent, undefined);
  assert.ok(invalid.warnings.some((warning) => warning.includes("w:tblInd contiene una unidad")));
});


test("DOCX aplica la sangría de tabla a la posición horizontal real del contenido", () => {
  const makeDocument = (tableProperties = "") => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr>${tableProperties}</w:tblPr><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc>${para("texto tabla")}</w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstTextX = (properties) => {
    const pdf = convertDocx(makeZip({ "word/document.xml": makeDocument(properties) }), { fonts: { regular: font } }).doc.toBuffer();
    const source = pdf.toString("latin1");
    for (const match of source.matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const start = match.index + match[0].length;
      const compressed = pdf.subarray(start, start + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 ([\d.-]+) [\d.-]+ Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró el origen del texto en el stream PDF");
  };
  const baseX = firstTextX("");
  const indentedX = firstTextX('<w:tblInd w:w="720" w:type="dxa"/>');
  assert.ok(Math.abs(indentedX - baseX - 36) < 0.1, "720 twips deben desplazar el contenido 36 puntos");
});


test("DOCX combina sangría de tabla con alineación izquierda, centrada y derecha", () => {
  const makeDocument = (properties) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr>${properties}</w:tblPr><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc>${para("alineación")}</w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstTextX = (alignment) => {
    const properties = `<w:tblInd w:w="720" w:type="dxa"/><w:jc w:val="${alignment}"/>`;
    const pdf = convertDocx(makeZip({ "word/document.xml": makeDocument(properties) }), { fonts: { regular: font } }).doc.toBuffer();
    const source = pdf.toString("latin1");
    for (const match of source.matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const start = match.index + match[0].length;
      const compressed = pdf.subarray(start, start + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 ([\d.-]+) [\d.-]+ Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró el origen del texto en el stream PDF");
  };
  const left = firstTextX("left");
  const center = firstTextX("center");
  const right = firstTextX("right");
  assert.ok(center > left + 100, "la tabla centrada debe desplazarse respecto de la alineación izquierda");
  assert.ok(right > center + 100, "la tabla alineada a la derecha debe desplazarse respecto de la centrada");
});


test("DOCX aplica márgenes de tabla independientes por lado y permite sobrescritura por celda", () => {
  const makeDocument = (tableProperties, cellProperties = "") => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr>${tableProperties}</w:tblPr><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc><w:tcPr>${cellProperties}</w:tcPr>${para("margen por defecto")}</w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstTextX = (tableProperties, cellProperties = "") => {
    const pdf = convertDocx(makeZip({ "word/document.xml": makeDocument(tableProperties, cellProperties) }), { fonts: { regular: font } }).doc.toBuffer();
    const source = pdf.toString("latin1");
    for (const match of source.matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const start = match.index + match[0].length;
      const compressed = pdf.subarray(start, start + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 ([\d.-]+) [\d.-]+ Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró el origen del texto en el stream PDF");
  };
  const baseline = firstTextX('<w:tblCellMar><w:left w:w="108" w:type="dxa"/></w:tblCellMar>');
  const defaults = firstTextX('<w:tblCellMar><w:start w:w="360" w:type="dxa"/><w:end w:w="400" w:type="dxa"/></w:tblCellMar>');
  const overridden = firstTextX('<w:tblCellMar><w:left w:w="720" w:type="dxa"/></w:tblCellMar>', '<w:tcMar><w:start w:w="200" w:type="dxa"/></w:tcMar>');
  const firstTextY = (tableProperties) => {
    const pdf = convertDocx(makeZip({ "word/document.xml": makeDocument(tableProperties) }), { fonts: { regular: font } }).doc.toBuffer();
    const source = pdf.toString("latin1");
    for (const match of source.matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const start = match.index + match[0].length;
      const compressed = pdf.subarray(start, start + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 [\d.-]+ ([\d.-]+) Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró la coordenada vertical del texto en el stream PDF");
  };
  const baselineY = firstTextY("");
  const topMarginY = firstTextY('<w:tblCellMar><w:top w:w="200" w:type="dxa"/></w:tblCellMar>');
  assert.ok(Math.abs(defaults - baseline - 12.6) < 0.1, "w:start debe aplicar 360 twips = 18 pt frente al margen base de 5,4 pt");
  assert.ok(Math.abs(overridden - baseline - 4.6) < 0.1, "w:tcMar debe prevalecer sobre el margen predeterminado de tabla");
  assert.ok(Math.abs(baselineY - topMarginY - 10) < 0.1, "w:tblCellMar top debe desplazar el contenido 200 twips = 10 pt");
});

test("DOCX valida unidades de márgenes predeterminados de tabla", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr><w:tblCellMar><w:top w:type="nil"/><w:bottom w:w="120" w:type="dxa"/><w:right w:w="40" w:type="pct"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc>${para("márgenes de tabla")}</w:tc></w:tr></w:tbl></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": document }));
  assert.ok(model.warnings.some((warning) => warning.includes("w:tblCellMar contiene un margen o una unidad no válida")));
  assert.equal(model.blocks[0].tbl.rows.length, 1);
  assert.equal(model.blocks[0].tbl.rows[0].cells[0].blocks[0].spans[0].text, "márgenes de tabla");
});

test("DOCX interpreta márgenes individuales de celda y rechaza valores negativos", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcMar><w:top w:w="300"/><w:end w:w="400"/><w:bottom w:w="500"/><w:start w:w="600"/></w:tcMar></w:tcPr>${para("márgenes")}</w:tc></w:tr><w:tr><w:tc><w:tcPr><w:tcMar><w:left w:w="-20"/></w:tcMar></w:tcPr>${para("margen inválido")}</w:tc></w:tr><w:tr><w:tc><w:tcPr><w:tcMar><w:top w:type="nil"/></w:tcMar></w:tcPr>${para("margen nil")}</w:tc></w:tr><w:tr><w:tc><w:tcPr><w:tcMar><w:right w:w="200" w:type="pct"/></w:tcMar></w:tcPr>${para("unidad inválida")}</w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": document }));
  const [valid, invalid, nil, unsupported] = model.blocks[0].tbl.rows.map((row) => row.cells[0]);
  assert.deepEqual(valid.margins, { top: 15, right: undefined, bottom: 25, left: undefined, start: 30, end: 20 },
    "start/end se conservan como márgenes lógicos hasta conocer bidiVisual");
  assert.deepEqual(invalid.margins, { top: undefined, right: undefined, bottom: undefined, left: undefined });
  assert.deepEqual(nil.margins, { top: 0, right: undefined, bottom: undefined, left: undefined });
  assert.deepEqual(unsupported.margins, { top: undefined, right: undefined, bottom: undefined, left: undefined });
  assert.ok(model.warnings.some((warning) => warning.includes("w:tcMar contiene un margen o una unidad no válida")));
});

test("DOCX carga encabezados y pies por sección y hereda referencias omitidas", () => {
  const sect = (headerId, footerId) => `<w:sectPr>${headerId ? `<w:headerReference w:type="default" r:id="${headerId}"/>` : ""}${footerId ? `<w:footerReference w:type="default" r:id="${footerId}"/>` : ""}</w:sectPr>`;
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${para("uno").replace("</w:p>", `<w:pPr>${sect("h1", "f1")}</w:pPr></w:p>`)}${para("dos").replace("</w:p>", `<w:pPr>${sect("h2", "f2")}</w:pPr></w:p>`)}${para("tres")}${sect(undefined, undefined)}</w:body></w:document>`;
  const rels = `<Relationships><Relationship Id="h1" Target="header1.xml"/><Relationship Id="h2" Target="header2.xml"/><Relationship Id="f1" Target="footer1.xml"/><Relationship Id="f2" Target="footer2.xml"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "word/header1.xml": header("Encabezado uno", "hdr"),
    "word/header2.xml": header("Encabezado dos", "hdr"),
    "word/footer1.xml": header("Pie uno", "ftr"),
    "word/footer2.xml": header("Pie dos", "ftr"),
  });
  const model = readDocx(data);
  assert.equal(model.sections.length, 3);
  const textOf = (blocks) => blocks.flatMap((b) => b.t === "p" ? b.spans.map((s) => s.text) : []).join("");
  assert.equal(textOf(model.sections[0].headerBlocks), "Encabezado uno");
  assert.equal(textOf(model.sections[1].headerBlocks), "Encabezado dos");
  assert.equal(textOf(model.sections[2].headerBlocks), "Encabezado dos");
  assert.equal(textOf(model.sections[0].footerBlocks), "Pie uno");
  assert.equal(textOf(model.sections[1].footerBlocks), "Pie dos");
  assert.equal(textOf(model.sections[2].footerBlocks), "Pie dos");
});


test("DOCX carga variantes de encabezado y pie de primera página y páginas pares", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${para("contenido")}<w:sectPr><w:titlePg/><w:headerReference w:type="default" r:id="hd"/><w:headerReference w:type="first" r:id="hf"/><w:headerReference w:type="even" r:id="he"/><w:footerReference w:type="default" r:id="fd"/><w:footerReference w:type="first" r:id="ff"/><w:footerReference w:type="even" r:id="fe"/></w:sectPr></w:body></w:document>`;
  const rels = `<Relationships><Relationship Id="hd" Target="header-default.xml"/><Relationship Id="hf" Target="header-first.xml"/><Relationship Id="he" Target="header-even.xml"/><Relationship Id="fd" Target="footer-default.xml"/><Relationship Id="ff" Target="footer-first.xml"/><Relationship Id="fe" Target="footer-even.xml"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document, "word/_rels/document.xml.rels": rels,
    "word/settings.xml": `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:evenAndOddHeaders/></w:settings>`,
    "word/header-default.xml": header("Header default", "hdr"),
    "word/header-first.xml": header("Header first", "hdr"),
    "word/header-even.xml": header("Header even", "hdr"),
    "word/footer-default.xml": header("Footer default", "ftr"),
    "word/footer-first.xml": header("Footer first", "ftr"),
    "word/footer-even.xml": header("Footer even", "ftr"),
  });
  const model = readDocx(data), section = model.sections[0];
  const textOf = (blocks) => blocks.flatMap((b) => b.t === "p" ? b.spans.map((s) => s.text) : []).join("");
  assert.equal(model.evenAndOddHeaders, true);
  assert.equal(section.titlePg, true);
  assert.equal(textOf(section.headerBlocks), "Header default");
  assert.equal(textOf(section.headerFirstBlocks), "Header first");
  assert.equal(textOf(section.headerEvenBlocks), "Header even");
  assert.equal(textOf(section.footerBlocks), "Footer default");
  assert.equal(textOf(section.footerFirstBlocks), "Footer first");
  assert.equal(textOf(section.footerEvenBlocks), "Footer even");
});


test("DOCX respeta los saltos de sección que comienzan en página impar o par", () => {
  const makeDocument = (type) => makeZip({
    // El contenido A/B fuerza paginación real; la fuente explícita hace reproducible la prueba.
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:sectPr/></w:pPr><w:r><w:t>A</w:t></w:r></w:p><w:p><w:r><w:t>B</w:t></w:r></w:p><w:sectPr><w:type w:val="${type}"/></w:sectPr></w:body></w:document>`,
  });
  const testFont = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const options = { fonts: { regular: testFont } };
  const odd = convertDocx(makeDocument("oddPage"), options).doc;
  const even = convertDocx(makeDocument("evenPage"), options).doc;
  assert.equal(odd.pageCount, 3, "la sección impar debe dejar una página en blanco si hace falta");
  assert.equal(even.pageCount, 2, "la sección par debe comenzar en la segunda página");
});


test("DOCX conserva y renderiza tablas en encabezados y pies", () => {
  const table = (value) => `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>${value}</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${para("cuerpo")}<w:sectPr><w:headerReference w:type="default" r:id="h1"/><w:footerReference w:type="default" r:id="f1"/></w:sectPr></w:body></w:document>`;
  const rels = `<Relationships><Relationship Id="h1" Target="header1.xml"/><Relationship Id="f1" Target="footer1.xml"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "word/header1.xml": `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${table("Tabla del encabezado")}</w:hdr>`,
    "word/footer1.xml": `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${table("Tabla del pie")}</w:ftr>`,
  });
  const model = readDocx(data);
  const cellText = (block) => block.tbl.rows.flatMap((row) => row.cells.flatMap((cell) => cell.blocks.flatMap((b) => b.t === "p" ? b.spans.map((span) => span.text) : []))).join("");
  assert.equal(model.sections[0].headerBlocks[0].t, "tbl");
  assert.equal(cellText(model.sections[0].headerBlocks[0]), "Tabla del encabezado");
  assert.equal(model.sections[0].footerBlocks[0].t, "tbl");
  assert.equal(cellText(model.sections[0].footerBlocks[0]), "Tabla del pie");
  const testFont = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: testFont } }).doc;
  assert.equal(rendered.pageCount, 1, "las tablas de encabezado y pie deben poder dibujarse en el PDF");
});


test("DOCX activa el renderizado cuando solo existen variantes first/even", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${para("cuerpo")}<w:sectPr><w:titlePg/><w:headerReference w:type="first" r:id="hf"/><w:footerReference w:type="first" r:id="ff"/></w:sectPr></w:body></w:document>`;
  const rels = `<Relationships><Relationship Id="hf" Target="header-first.xml"/><Relationship Id="ff" Target="footer-first.xml"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "word/header-first.xml": header("Solo primera página", "hdr"),
    "word/footer-first.xml": header("Pie primera página", "ftr"),
  });
  const testFont = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = convertDocx(data, { fonts: { regular: testFont } }).doc;
  assert.equal(typeof doc.headerFooter, "function", "las variantes first/even deben activar el callback de encabezado/pie");
  assert.ok(doc.toBuffer().length > 0);
});


test("DOCX interpreta secciones multicolumna y saltos de columna", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Columna izquierda</w:t><w:br w:type="column"/><w:t>Columna derecha</w:t></w:r></w:p><w:sectPr><w:cols w:num="2" w:space="360"/></w:sectPr></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": document });
  const model = readDocx(data);
  assert.deepEqual(model.sections[0].cols, { n: 2, gap: 18 });
  assert.ok(model.blocks.some((block) => block.t === "cb"), "el salto de columna debe mantenerse en el modelo");
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 1);
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX conserva los anchos y separaciones de columnas OOXML desiguales", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para("Columna uno")}<w:p><w:r><w:br w:type="column"/></w:r></w:p>${para("Columna dos")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/><w:cols w:num="2" w:equalWidth="false"><w:col w:w="3600" w:space="480"/><w:col w:w="4800"/></w:cols></w:sectPr></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": document });
  const model = readDocx(data);
  assert.deepEqual(model.sections[0].cols, { n: 2, gap: 36, widths: [180, 240], gaps: [24] });
  const rendered = convertDocx(data, { fontCatalog: new FontCatalog() }).doc;
  assert.equal(rendered.contentWidth, 240, "la segunda columna debe conservar el ancho OOXML de 240 puntos");
  assert.equal(rendered.margins.left, 276, "la segunda columna debe comenzar después del primer ancho y su separación");
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX rechaza anchos de columna OOXML imposibles y vuelve a columnas uniformes", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para("Texto")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/><w:cols w:num="2" w:equalWidth="0"><w:col w:w="12000" w:space="480"/><w:col w:w="12000"/></w:cols></w:sectPr></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": document }));
  assert.deepEqual(model.sections[0].cols, { n: 2, gap: 36 });
  assert.ok(model.warnings.some((warning) => warning.includes("anchos explícitos de w:cols")));
});

test("DOCX mueve las cadenas keepNext a la columna siguiente en secciones multicolumna", () => {
  const data = readFileSync(new URL("../pruebas/columnas.docx", import.meta.url));
  const model = readDocx(data);
  const headings = model.blocks.filter((block) => block.t === "p" && block.st.keepNext);
  assert.equal(headings.length, 8, "los ocho titulares deben conservar keepNext heredado del estilo Heading 2");
  const rendered = convertDocx(data, { fontCatalog: new FontCatalog() }).doc;
  assert.equal(rendered.pageCount, 2, "las cadenas de titular y cuerpo deben continuar en la segunda columna antes de abrir otra página");
  const pdf = rendered.toBuffer();
  assert.ok(pdf.length > 0);
  const source = pdf.toString("latin1");
  const positions = [];
  const streamPattern = /<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g;
  for (const match of source.matchAll(streamPattern)) {
    const start = match.index + match[0].length;
    const compressed = pdf.subarray(start, start + Number(match[1]));
    let decoded;
    try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
    for (const hit of decoded.matchAll(/1 0 0 1 ([\d.-]+) [\d.-]+ Tm/g)) positions.push(Number(hit[1]));
  }
  assert.ok(positions.length > 0, "el PDF debe contener posiciones de texto");
  assert.ok(Math.max(...positions) - Math.min(...positions) > 100, "el texto debe ocupar ambos orígenes horizontales de columna");
});


test("DOCX mueve keepNext a página nueva si una sección continua reduce la altura de todas sus columnas", () => {
  const section = (columns = "") => `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/>${columns}</w:sectPr>`;
  const firstSection = section();
  const continuousColumns = `<w:type w:val="continuous"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/><w:cols w:num="2" w:space="360"/>`;
  const before = `<w:p><w:pPr><w:spacing w:after="12000"/>${firstSection}</w:pPr><w:r><w:t>Contenido previo a la sección</w:t></w:r></w:p>`;
  const longText = "KEEP-NEXT CONTENT WITH ENOUGH WORDS TO WRAP ACROSS SEVERAL LINES. ".repeat(2);
  const keepParagraph = `<w:p><w:pPr><w:keepNext/></w:pPr><w:r><w:rPr><w:sz w:val="32"/></w:rPr><w:t>${longText}</w:t></w:r></w:p>`;
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${before}${keepParagraph.repeat(3)}<w:sectPr>${continuousColumns}</w:sectPr></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": document });
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const model = readDocx(data);
  assert.equal(model.sections[1].type, "continuous");
  assert.equal(model.sections[1].cols.n, 2);
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 2, "la cadena keepNext debe caber junta en una página nueva");
  const pdf = rendered.toBuffer();
  const source = pdf.toString("latin1");
  const pagePositions = [];
  const contentIds = [...source.matchAll(/\/Contents (\d+) 0 R/g)].map((match) => match[1]);
  for (const contentId of contentIds) {
    const objectStart = source.indexOf(`\n${contentId} 0 obj\n`) + 1;
    assert.ok(objectStart > 0, "el flujo de página debe existir como objeto PDF independiente");
    const streamStart = source.indexOf("stream\n", objectStart) + "stream\n".length;
    const header = source.slice(objectStart, streamStart);
    const length = Number(/\/Length (\d+)/.exec(header)?.[1]);
    assert.ok(Number.isFinite(length) && length > 0, "el flujo de cada página debe tener longitud válida");
    const decoded = inflateSync(pdf.subarray(streamStart, streamStart + length)).toString("latin1");
    pagePositions.push([...decoded.matchAll(/1 0 0 1 ([\d.-]+) [\d.-]+ Tm/g)].map((hit) => Number(hit[1])));
  }
  assert.equal(contentIds.length, 2, "el PDF debe exponer los flujos de sus dos páginas");
  assert.ok(pagePositions.every((positions) => positions.length > 0), "ambas páginas deben contener texto");
  assert.ok(pagePositions.every((positions) => Math.max(...positions) < 300),
    `la cadena debe quedar completa en una columna de la página nueva, no dividirse entre las columnas reducidas: ${JSON.stringify(pagePositions)}`);
});

test("DOCX inicia en página nueva una fila que no cabe en columnas de sección continua reducida", () => {
  const firstSection = `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>`;
  const continuousColumns = `<w:type w:val="continuous"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/><w:cols w:num="2" w:space="360"/>`;
  const before = `<w:p><w:pPr><w:spacing w:after="9000"/>${firstSection}</w:pPr><w:r><w:t>Contenido previo</w:t></w:r></w:p>`;
  const row = `<w:tr><w:trPr><w:trHeight w:val="8000" w:hRule="exact"/></w:trPr><w:tc>${para("Fila alta que cabe en una página completa")}</w:tc></w:tr>`;
  const table = `<w:tbl><w:tblGrid><w:gridCol w:w="9600"/></w:tblGrid>${row}</w:tbl>`;
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${before}${table}<w:sectPr>${continuousColumns}</w:sectPr></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": document });
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 2, "la fila indivisible debe pasar a una página con altura completa, sin probar una segunda columna igualmente reducida");
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX continúa una tabla en la columna siguiente antes de crear otra página", () => {
  const row = (value) => `<w:tr><w:trPr><w:trHeight w:val="5000" w:hRule="exact"/></w:trPr><w:tc>${para(value)}</w:tc></w:tr>`;
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid>${row("fila uno")}${row("fila dos")}${row("fila tres")}</w:tbl><w:sectPr><w:cols w:num="2" w:space="360"/></w:sectPr></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": document });
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 1, "las tres filas deben distribuirse entre las dos columnas de la misma página");
  const pdf = rendered.toBuffer();
  const source = pdf.toString("latin1");
  const positions = [];
  const streamPattern = /<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g;
  for (const match of source.matchAll(streamPattern)) {
    const start = match.index + match[0].length;
    const compressed = pdf.subarray(start, start + Number(match[1]));
    let decoded;
    try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
    for (const hit of decoded.matchAll(/1 0 0 1 ([\d.-]+) [\d.-]+ Tm/g)) positions.push(Number(hit[1]));
  }
  assert.ok(positions.length >= 3, "deben existir posiciones de texto para las tres filas");
  const distinctOrigins = [...new Set(positions.map((x) => Math.round(x * 100) / 100))].sort((a, b) => a - b);
  assert.ok(distinctOrigins.length >= 2, "el contenido debe aparecer en más de un origen horizontal");
  assert.ok(distinctOrigins.at(-1) - distinctOrigins[0] > 100, "la columna derecha debe usar un origen horizontal distinto del izquierdo");
});

test("DOCX dibuja encabezados y pies first/even al exportar el PDF", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${para("cuerpo")}<w:p><w:r><w:br w:type="page"/></w:r></w:p>${para("segunda página")}<w:sectPr><w:titlePg/><w:headerReference w:type="default" r:id="hd"/><w:headerReference w:type="first" r:id="hf"/><w:headerReference w:type="even" r:id="he"/><w:footerReference w:type="default" r:id="fd"/><w:footerReference w:type="first" r:id="ff"/><w:footerReference w:type="even" r:id="fe"/></w:sectPr></w:body></w:document>`;
  const rels = `<Relationships><Relationship Id="hd" Target="header-default.xml"/><Relationship Id="hf" Target="header-first.xml"/><Relationship Id="he" Target="header-even.xml"/><Relationship Id="fd" Target="footer-default.xml"/><Relationship Id="ff" Target="footer-first.xml"/><Relationship Id="fe" Target="footer-even.xml"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "word/settings.xml": `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:evenAndOddHeaders/></w:settings>`,
    "word/header-default.xml": header("Header default", "hdr"),
    "word/header-first.xml": header("Header first", "hdr"),
    "word/header-even.xml": header("Header even", "hdr"),
    "word/footer-default.xml": header("Footer default", "ftr"),
    "word/footer-first.xml": header("Footer first", "ftr"),
    "word/footer-even.xml": header("Footer even", "ftr"),
  });
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(doc.pageCount, 2);
  const before = doc.pages.map((page) => page.ops.length);
  const pdf = doc.toBuffer();
  assert.ok(pdf.length > 0);
  assert.equal(doc.pages.length, 2);
  assert.ok(doc.pages.every((page, i) => page.ops.length > before[i]), "el callback debe dibujar encabezado y pie en ambas páginas");
});


test("DOCX mueve un objeto top/bottom al siguiente flujo si invade el margen inferior", () => {
  const data = readFileSync(new URL("../pruebas/anclados.docx", import.meta.url));
  const doc = convertDocx(data, { fontCatalog: new FontCatalog() }).doc;
  assert.equal(doc.pageCount, 3, "la imagen top/bottom no debe invadir el margen inferior ni adelantar contenido de la página siguiente");
});


test("DOCX conserva el reinicio y formato de numeración de página por sección", () => {
  const data = makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para("inicio")}<w:sectPr><w:pgNumType w:start="7" w:fmt="upperRoman"/></w:sectPr></w:body></w:document>`,
  });
  const section = readDocx(data).sections[0];
  assert.equal(section.pageNumStart, 7);
  assert.equal(section.pageNumFmt, "upperRoman");
});

test("DOCX ignora valores de numeración de página inválidos con advertencias", () => {
  const data = makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para("inicio")}<w:sectPr><w:pgNumType w:start="-1" w:fmt="ordinal"/></w:sectPr></w:body></w:document>`,
  });
  const model = readDocx(data);
  assert.equal(model.sections[0].pageNumStart, undefined);
  assert.equal(model.sections[0].pageNumFmt, undefined);
  assert.ok(model.warnings.some((warning) => warning.includes("w:start")));
  assert.ok(model.warnings.some((warning) => warning.includes("Formato de numeración")));
});


test("DOCX aplica el reinicio y formato de página al campo PAGE del encabezado renderizado", () => {
  const pageField = `<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:r><w:t>Página </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
  const makeDocument = (start) => makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${para("Contenido estable")}<w:p><w:r><w:br w:type="page"/></w:r></w:p>${para("Segunda página")}<w:sectPr><w:headerReference w:type="default" r:id="h"/><w:pgNumType w:start="${start}" w:fmt="upperRoman"/></w:sectPr></w:body></w:document>`,
    "word/_rels/document.xml.rels": `<Relationships><Relationship Id="h" Target="header1.xml"/></Relationships>`,
    "word/header1.xml": `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${pageField}</w:hdr>`,
  });
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const first = convertDocx(makeDocument(1), { fonts: { regular: font } }).doc;
  const restarted = convertDocx(makeDocument(7), { fonts: { regular: font } }).doc;
  first.toBuffer();
  restarted.toBuffer();
  assert.equal(first.pageCount, 2);
  assert.equal(restarted.pageCount, 2);
  assert.notEqual(first.pages[0].ops.join("\\n"), restarted.pages[0].ops.join("\\n"), "el encabezado debe reflejar I frente a VII");
  assert.notEqual(first.pages[1].ops.join("\\n"), restarted.pages[1].ops.join("\\n"), "la segunda página debe reflejar II frente a VIII");
});


test("DOCX solo repite encabezados de tabla contiguos al inicio y respeta w:val=0", () => {
  const data = makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc>${para("encabezado")}</w:tc></w:tr><w:tr><w:trPr><w:tblHeader w:val="0"/></w:trPr><w:tc>${para("cuerpo")}</w:tc></w:tr><w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc>${para("encabezado tardio")}</w:tc></w:tr></w:tbl></w:body></w:document>`,
  });
  const model = readDocx(data);
  const table = model.blocks.find((block) => block.t === "tbl").tbl;
  assert.deepEqual(table.rows.map((row) => row.header), [true, false, false]);
  assert.ok(model.warnings.some((warning) => warning.includes("w:tblHeader")));
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 1);
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX distingue alturas exactas y mínimas de filas de tabla", () => {
  const data = makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:val="400" w:hRule="exact"/></w:trPr><w:tc>${para("exacta")}</w:tc></w:tr><w:tr><w:trPr><w:trHeight w:val="600" w:hRule="atLeast"/></w:trPr><w:tc>${para("minima")}</w:tc></w:tr><w:tr><w:trPr><w:trHeight w:val="800" w:hRule="invalid"/></w:trPr><w:tc>${para("regla invalida")}</w:tc></w:tr><w:tr><w:trPr><w:trHeight w:val="900" w:hRule="auto"/></w:trPr><w:tc>${para("automatica")}</w:tc></w:tr></w:tbl></w:body></w:document>`,
  });
  const model = readDocx(data);
  const table = model.blocks.find((block) => block.t === "tbl").tbl;
  assert.equal(table.rows[0].exactH, 20);
  assert.equal(table.rows[0].minH, undefined);
  assert.equal(table.rows[1].minH, 30);
  assert.equal(table.rows[1].exactH, undefined);
  assert.equal(table.rows[2].minH, 40, "una regla desconocida se degrada a atLeast");
  assert.equal(table.rows[3].minH, undefined);
  assert.equal(table.rows[3].exactH, undefined);
  assert.ok(model.warnings.some((warning) => warning.includes("regla no compatible")));
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 1);
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX conserva w:cantSplit y permite fragmentación cuando está desactivado", () => {
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc>${para("no dividir")}</w:tc></w:tr><w:tr><w:trPr><w:cantSplit w:val="0"/></w:trPr><w:tc>${para("división permitida")}</w:tc></w:tr><w:tr><w:tc>${para("división predeterminada")}</w:tc></w:tr></w:tbl></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": document }));
  const rows = model.blocks[0].tbl.rows;
  assert.equal(rows.length, 3);
  assert.equal(rows[0].cantSplit, true);
  assert.equal(rows[1].cantSplit, false);
  assert.equal(rows[2].cantSplit, false);
  assert.equal(model.warnings.some((warning) => warning.includes("w:cantSplit")), false);
});


test("DOCX conserva columnas omitidas al inicio y al final de cada fila", () => {
  const data = makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid><w:tr><w:trPr><w:gridBefore w:val="1"/><w:gridAfter w:val="1"/></w:trPr><w:tc><w:p><w:r><w:t>centro</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>centro dos</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`,
  });
  const model = readDocx(data);
  const table = model.blocks.find((block) => block.t === "tbl").tbl;
  assert.deepEqual(table.rows[0].cells.map((cell) => cell.span), [1, 1, 1, 1]);
  assert.equal(table.rows[0].cells[0].blocks.length, 0);
  assert.equal(table.rows[0].cells[1].blocks[0].spans[0].text, "centro");
  assert.equal(table.rows[0].cells[2].blocks[0].spans[0].text, "centro dos");
  assert.equal(table.rows[0].cells[3].blocks.length, 0);
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 1);
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX infiere columnas uniformes cuando falta w:tblGrid", () => {
  const data = makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tr><w:tc><w:p><w:r><w:t>uno</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>dos</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>tres</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`,
  });
  const model = readDocx(data);
  const table = model.blocks.find((block) => block.t === "tbl").tbl;
  assert.equal(table.cols.length, 3);
  assert.deepEqual(table.cols, [100, 100, 100]);
  assert.ok(model.warnings.some((warning) => warning.includes("w:tblGrid")));
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.equal(rendered.pageCount, 1);
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX admite cero como valor inicial de numeración de página", () => {
  const data = makeZip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para("inicio")}<w:sectPr><w:pgNumType w:start="0" w:fmt="decimal"/></w:sectPr></w:body></w:document>`,
  });
  assert.equal(readDocx(data).sections[0].pageNumStart, 0);
});


test("DOCX aplaza una fila fragmentada cuando keepLines no cabe tras un título keepNext", () => {
  const lineParagraph = (count, { keepLines = false } = {}) => {
    const properties = `<w:spacing w:line="400" w:lineRule="exact"/>${keepLines ? "<w:keepLines/>" : ""}`;
    const runs = Array.from({ length: count }, (_, index) =>
      `<w:t xml:space="preserve">Línea ${index + 1} </w:t>${index + 1 < count ? "<w:br/>" : ""}`).join("");
    return `<w:p><w:pPr>${properties}</w:pPr><w:r>${runs}</w:r></w:p>`;
  };
  const title = `<w:p><w:pPr><w:keepNext/></w:pPr><w:r><w:rPr><w:sz w:val="32"/></w:rPr><w:t>TÍTULO KEEP-NEXT</w:t></w:r></w:p>`;
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    ${lineParagraph(24)}
    ${title}
    <w:tbl><w:tblGrid><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/></w:tblGrid><w:tr>
      <w:tc>${lineParagraph(32, { keepLines: true })}</w:tc>
      <w:tc>${lineParagraph(60)}</w:tc>
    </w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": document });
  const model = readDocx(data);
  const parsedTitle = model.blocks.find((block) => block.t === "p" && block.st.keepNext);
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(parsedTitle, "el título debe conservar w:keepNext");
  assert.equal(table.tbl.rows[0].cells[0].blocks[0].st.keepLines, true);
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const rendered = convertDocx(data, { fonts: { regular: font } }).doc;
  assert.ok(rendered.pageCount >= 3, "la fila debe continuar en páginas nuevas sin perder el párrafo indivisible");
  assert.ok(rendered.toBuffer().length > 0);
});

test("DOCX aplica alineación vertical superior, centrada e inferior y advierte valores inválidos", () => {
  const makeDocument = (vAlign) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:val="2400" w:hRule="exact"/></w:trPr><w:tc><w:tcPr>${vAlign ? `<w:vAlign w:val="${vAlign}"/>` : ""}</w:tcPr>${para("alineación vertical")}</w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstTextY = (vAlign) => {
    const pdf = convertDocx(makeZip({ "word/document.xml": makeDocument(vAlign) }), { fonts: { regular: font } }).doc.toBuffer();
    const source = pdf.toString("latin1");
    for (const match of source.matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const start = match.index + match[0].length;
      const compressed = pdf.subarray(start, start + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 [\d.-]+ ([\d.-]+) Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró la coordenada vertical del texto en el stream PDF");
  };
  const top = firstTextY("top");
  const center = firstTextY("center");
  const bottom = firstTextY("bottom");
  assert.ok(Math.abs(center - top) > 25, "center debe desplazar el texto respecto de top");
  assert.ok(Math.abs(bottom - center) > 25, "bottom debe desplazar el texto respecto de center");
  assert.ok(Math.abs(bottom - top) > 50, "bottom debe utilizar el espacio libre inferior de la fila");
  const invalid = readDocx(makeZip({ "word/document.xml": makeDocument("middle") }));
  assert.equal(invalid.blocks[0].tbl.rows[0].cells[0].valign, undefined);
  assert.ok(invalid.warnings.some((warning) => warning.includes('w:vAlign "middle"')));
  assert.ok(Math.abs(firstTextY("middle") - top) < 0.1, "un valor inválido debe usar alineación superior de forma determinista");
});



test("w:vAlign de una celda combinada verticalmente usa la altura de todas sus filas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstMergedTextY = (valign) => {
    const firstRow = `<w:tr>
      <w:tc><w:tcPr><w:vMerge w:val="restart"/><w:vAlign w:val="${valign}"/></w:tcPr>${para("MERGED-CELL-MARKER")}</w:tc>
      <w:tc>${para("FIRST-ROW-CELL")}</w:tc>
    </w:tr>`;
    const tallContent = Array.from({ length: 10 }, (_, index) => para(`TALL-CONTENT-LINE-${index + 1}`)).join("");
    const secondRow = `<w:tr>
      <w:tc><w:tcPr><w:vMerge/></w:tcPr></w:tc>
      <w:tc>${tallContent}</w:tc>
    </w:tr>`;
    const thirdRow = `<w:tr>
      <w:tc><w:tcPr><w:vMerge w:val="continue"/></w:tcPr></w:tc>
      <w:tc>${Array.from({ length: 6 }, (_, index) => para(`THIRD-ROW-LINE-${index + 1}`)).join("")}</w:tc>
    </w:tr>`;
    const document = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>
        <w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid>
        ${firstRow}${secondRow}${thirdRow}
      </w:tbl><w:sectPr/></w:body></w:document>`;
    const pdf = convertDocx(makeZip({ "word/document.xml": document }), { fonts: { regular: font } }).doc.toBuffer();
    const streams = pdf.toString("latin1");
    for (const match of streams.matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const begin = match.index + match[0].length;
      const compressed = pdf.subarray(begin, begin + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 [\d.-]+ ([\d.-]+) Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró la coordenada vertical del texto en el stream PDF");
  };

  const top = firstMergedTextY("top");
  const center = firstMergedTextY("center");
  const bottom = firstMergedTextY("bottom");
  assert.ok(Math.abs(bottom - top) > 80, `bottom debe considerar las dos filas de continuación combinadas (top=${top}, bottom=${bottom})`);
  assert.ok(Math.abs(center - top) > 15, "center debe considerar el espacio de la segunda fila combinada");
  assert.ok(Math.abs(bottom - center) > 15, "bottom y center deben producir posiciones distintas");
});

test("DOCX construye tablas anchas con combinaciones verticales sin perder celdas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const columnCount = 128;
  const grid = Array.from({ length: columnCount }, () => "<w:gridCol w:w=\"100\"/>").join("");
  const makeRow = (index) => {
    const cells = Array.from({ length: columnCount }, (_, column) => {
      const merge = column === 0
        ? index === 0 ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>'
        : "";
      const content = column === 0 && index > 0 ? "" : para(`R${index + 1}C${column + 1}`);
      return `<w:tc><w:tcPr>${merge}</w:tcPr>${content}</w:tc>`;
    }).join("");
    return `<w:tr>${cells}</w:tr>`;
  };
  const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblGrid>${grid}</w:tblGrid>${[0, 1, 2].map(makeRow).join("")}</w:tbl>
    <w:sectPr/>
  </w:body></w:document>`;
  const converted = convertDocx(makeZip({ "word/document.xml": document }), { fonts: { regular: font } });
  assert.equal(converted.warnings.some((warning) => warning.includes("w:vMerge")), false);
  assert.equal(converted.doc.pageCount, 1);
  assert.ok(converted.doc.toBuffer().length > 0);
});


test("DOCX combina gridSpan horizontal y vMerge vertical al calcular la alineación", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstMergedTextY = (valign) => {
    const firstRow = `<w:tr>
      <w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="restart"/><w:vAlign w:val="${valign}"/></w:tcPr>${para("HORIZONTAL-AND-VERTICAL-MERGE")}</w:tc>
      <w:tc>${para("FIRST-ROW-THIRD-COLUMN")}</w:tc>
    </w:tr>`;
    const secondContent = Array.from({ length: 10 }, (_, index) => para(`SECOND-ROW-CONTENT-${index + 1}`)).join("");
    const secondRow = `<w:tr>
      <w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge/></w:tcPr></w:tc>
      <w:tc>${secondContent}</w:tc>
    </w:tr>`;
    const thirdContent = Array.from({ length: 6 }, (_, index) => para(`THIRD-ROW-CONTENT-${index + 1}`)).join("");
    const thirdRow = `<w:tr>
      <w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="continue"/></w:tcPr></w:tc>
      <w:tc>${thirdContent}</w:tc>
    </w:tr>`;
    const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>
      <w:tblGrid><w:gridCol w:w="1600"/><w:gridCol w:w="1600"/><w:gridCol w:w="1600"/></w:tblGrid>
      ${firstRow}${secondRow}${thirdRow}
    </w:tbl><w:sectPr/></w:body></w:document>`;
    const converted = convertDocx(makeZip({ "word/document.xml": document }), { fonts: { regular: font } });
    assert.equal(converted.doc.pageCount, 1);
    assert.equal(converted.warnings.some((warning) => /w:vMerge|w:gridSpan/.test(warning)), false);
    const pdf = converted.doc.toBuffer();
    for (const match of pdf.toString("latin1").matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const start = match.index + match[0].length;
      const compressed = pdf.subarray(start, start + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 [\d.-]+ ([\d.-]+) Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró la coordenada vertical de la celda combinada");
  };
  const top = firstMergedTextY("top");
  const center = firstMergedTextY("center");
  const bottom = firstMergedTextY("bottom");
  assert.ok(Math.abs(center - top) > 15, "center debe considerar la altura de las filas combinadas");
  assert.ok(Math.abs(bottom - center) > 15, "bottom debe diferenciarse de center en la celda gridSpan");
});



test("w:vAlign no desplaza fuera de página el contenido de una combinación que cruza páginas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstMergedTextY = () => {
    const firstRow = `<w:tr>
      <w:tc><w:tcPr><w:vMerge w:val="restart"/><w:vAlign w:val="bottom"/></w:tcPr>${para("MULTIPAGE-MERGED-CELL")}</w:tc>
      <w:tc>${Array.from({ length: 4 }, (_, index) => para(`FIRST-ROW-CONTENT-${index}`)).join("")}</w:tc>
    </w:tr>`;
    const continuationRows = Array.from({ length: 9 }, (_, row) => `<w:tr>
      <w:tc><w:tcPr><w:vMerge/></w:tcPr></w:tc>
      <w:tc>${Array.from({ length: 4 }, (_, index) => para(`ROW-${row}-CONTENT-${index}`)).join("")}</w:tc>
    </w:tr>`).join("");
    const document = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>
        <w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid>
        ${firstRow}${continuationRows}
      </w:tbl><w:sectPr><w:pgSz w:w="3600" w:h="3600"/><w:pgMar w:top="200" w:right="200" w:bottom="200" w:left="200"/></w:sectPr></w:body></w:document>`;
    const converted = convertDocx(makeZip({ "word/document.xml": document }), { fonts: { regular: font } });
    assert.ok(converted.doc.pageCount > 1, "la combinación vertical debe atravesar varios fragmentos/páginas");
    const pdf = converted.doc.toBuffer();
    for (const match of pdf.toString("latin1").matchAll(/<<[^>]*\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)) {
      const start = match.index + match[0].length;
      const compressed = pdf.subarray(start, start + Number(match[1]));
      let decoded;
      try { decoded = inflateSync(compressed).toString("latin1"); } catch { continue; }
      const hit = /1 0 0 1 [\d.-]+ ([\d.-]+) Tm/.exec(decoded);
      if (hit) return Number(hit[1]);
    }
    throw new Error("no se encontró la coordenada vertical del contenido combinado");
  };
  const y = firstMergedTextY();
  assert.ok(y >= 0 && y <= 180, `el contenido combinado debe permanecer dentro de la primera página; coordenada PDF: ${y}`);
});


test("DOCX fragmenta las filas de una tabla anidada dentro de una celda entre páginas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const nestedHeader = `<w:tr><w:trPr><w:tblHeader w:val="1"/></w:trPr>
    <w:tc><w:tcPr><w:shd w:fill="FF00FF"/></w:tcPr>${para("NESTED-REPEATED-HEADER")}</w:tc>
    <w:tc><w:tcPr><w:shd w:fill="FF00FF"/></w:tcPr>${para("HEADER-COLUMN")}</w:tc></w:tr>`;
  const nestedRows = Array.from({ length: 8 }, (_, row) => {
    const content = Array.from({ length: 5 }, (_, line) =>
      para(`NESTED-${row}-LINE-${line} ${"contenido de tabla anidada ".repeat(5)}`)).join("");
    return `<w:tr><w:tc>${content}</w:tc><w:tc>${para(`NESTED-CELL-${row}`)}</w:tc></w:tr>`;
  }).join("");
  const document = `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:tbl><w:tblGrid><w:gridCol w:w="5000"/></w:tblGrid><w:tr><w:tc>
        <w:tcPr><w:tcMar><w:top w:w="80"/><w:bottom w:w="80"/></w:tcMar></w:tcPr>
        <w:tbl><w:tblGrid><w:gridCol w:w="3500"/><w:gridCol w:w="1500"/></w:tblGrid>${nestedHeader}${nestedRows}</w:tbl>
      </w:tc></w:tr></w:tbl>
      <w:sectPr><w:pgSz w:w="3600" w:h="3600"/><w:pgMar w:top="200" w:right="200" w:bottom="200" w:left="200"/></w:sectPr>
    </w:body></w:document>`;
  const converted = convertDocx(makeZip({ "word/document.xml": document }), { fonts: { regular: font } });
  assert.ok(converted.doc.pageCount >= 3, `la tabla anidada debe continuar por varias páginas; páginas: ${converted.doc.pageCount}`);
  assert.equal(converted.warnings.length, 0, converted.warnings.join("; "));
  const pdf = converted.doc.toBuffer();
  assert.equal(pdf.toString("latin1").split("/Type /Page /Parent").length - 1, converted.doc.pageCount);
  assert.ok(converted.doc.pages.every((page) => page.ops.some((op) => op.includes("TJ"))),
    "cada página debe contener texto de la tabla anidada");
  assert.ok(converted.doc.pages.every((page) => page.ops.some((op) => op.includes("1 0 1 rg"))),
    "la fila w:tblHeader debe repetir su relleno magenta en cada página de continuación");
});


test("DOCX conserva vMerge dentro de una tabla anidada que atraviesa páginas con cabecera repetida", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const header = `<w:tr><w:trPr><w:tblHeader w:val="1"/></w:trPr>
    <w:tc><w:tcPr><w:shd w:fill="FF00FF"/></w:tcPr>${para("NESTED-MERGE-HEADER")}</w:tc>
    <w:tc><w:tcPr><w:shd w:fill="FF00FF"/></w:tcPr>${para("NESTED-DATA-HEADER")}</w:tc></w:tr>`;
  const first = `<w:tr>
    <w:tc><w:tcPr><w:vMerge w:val="restart"/><w:vAlign w:val="bottom"/></w:tcPr>${para("NESTED-MERGED-CELL")}</w:tc>
    <w:tc>${Array.from({ length: 6 }, (_, i) => para(`MERGE-START-ROW-${i} ${"contenido ".repeat(12)}`)).join("")}</w:tc>
  </w:tr>`;
  const continuations = Array.from({ length: 10 }, (_, row) => `<w:tr>
    <w:tc><w:tcPr><w:vMerge/></w:tcPr></w:tc>
    <w:tc>${Array.from({ length: 6 }, (_, i) => para(`MERGE-CONT-${row}-${i} ${"contenido ".repeat(12)}`)).join("")}</w:tc>
  </w:tr>`).join("");
  const document = `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:tbl><w:tblGrid><w:gridCol w:w="5000"/></w:tblGrid><w:tr><w:tc>
        <w:tbl><w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid>
          ${header}${first}${continuations}
        </w:tbl>
      </w:tc></w:tr></w:tbl>
      <w:sectPr><w:pgSz w:w="3600" w:h="3600"/><w:pgMar w:top="200" w:right="200" w:bottom="200" w:left="200"/></w:sectPr>
    </w:body></w:document>`;
  const converted = convertDocx(makeZip({ "word/document.xml": document }), { fonts: { regular: font } });
  assert.ok(converted.doc.pageCount >= 3,
    `la combinación anidada debe atravesar varias páginas; páginas: ${converted.doc.pageCount}`);
  assert.equal(converted.warnings.length, 0, converted.warnings.join("; "));
  assert.ok(converted.doc.pages.every((page) => page.ops.some((op) => op.includes("TJ"))),
    "cada fragmento debe conservar contenido visible");
  assert.ok(converted.doc.pages.every((page) => page.ops.some((op) => op.includes("1 0 1 rg"))),
    "la cabecera anidada debe repetirse en todas las páginas");
  assert.ok(converted.doc.pages[0].ops.some((op) => op.includes("NESTED-MERGED-CELL")),
    "el contenido de la celda combinada debe aparecer en su fila de inicio");
  assert.equal(converted.doc.pages.slice(1).some((page) =>
    page.ops.some((op) => op.includes("NESTED-MERGED-CELL"))), false,
    "el contenido de una celda vMerge no debe duplicarse en sus filas de continuación");
});
