import test from "node:test";
import assert from "node:assert/strict";
import { readDocx, convertDocx, appendDocx } from "../dist/docx.js";
import { FontCatalog } from "../dist/fontcatalog.js";
import { PdfDocument } from "../dist/document.js";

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
    const filename = Buffer.from(name, "utf8"), raw = Buffer.from(value);
    const crc = crc32(raw);
    const local = Buffer.alloc(30 + filename.length);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(raw.length, 18); local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(filename.length, 26); filename.copy(local, 30);
    locals.push(local, raw);
    const central = Buffer.alloc(46 + filename.length);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8); central.writeUInt32LE(crc, 16); central.writeUInt32LE(raw.length, 20);
    central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(filename.length, 28); filename.copy(central, 46);
    central.writeUInt32LE(offset, 42); centrals.push(central); offset += local.length + raw.length;
  }
  const central = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10); end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const document = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:r><w:drawing><wp:inline><wp:extent cx="127000" cy="127000"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill><pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`;

test("DOCX resuelve relaciones relativas con segmentos .. y nombres URI codificados", () => {
  const rels = `<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/my%20picture.png"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "media/my picture.png": png,
  });
  const model = readDocx(data);
  const img = model.blocks.find((block) => block.t === "img");
  assert.ok(img, "la imagen relacionada debe cargarse");
  assert.deepEqual(img.buf, png);
  assert.equal(model.warnings.some((warning) => warning.includes("Imagen no encontrada")), false);
});

test("DOCX rechaza relaciones internas que intentan salir de la raíz del paquete", () => {
  const rels = `<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../../../outside.png"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "outside.png": png,
  });
  const model = readDocx(data);
  assert.equal(model.blocks.some((block) => block.t === "img"), false);
  assert.ok(model.warnings.some((warning) => warning.includes("salir del paquete")));
});


test("DOCX no permite que un ID de relación duplicado sustituya el destino original", () => {
  const rels = `<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/my%20picture.png"/><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/other.png"/></Relationships>`;
  const data = makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "media/my picture.png": png,
    "media/other.png": Buffer.from([1, 2, 3]),
  });
  const model = readDocx(data);
  assert.equal(model.blocks.some((block) => block.t === "img"), false);
  assert.ok(model.warnings.some((warning) => warning.includes("identificador duplicado")));
});


test("DOCX rechaza TargetMode desconocido y destinos con esquema o autoridad URI", () => {
  const cases = [
    ['Target="../media/my%20picture.png" TargetMode="Maybe"', "TargetMode no válido"],
    ['Target="https://example.invalid/picture.png"', "ruta no válida"],
    ['Target="//example.invalid/picture.png"', "ruta no válida"],
  ];
  for (const [attributes, warning] of cases) {
    const rels = `<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" ${attributes}/></Relationships>`;
    const model = readDocx(makeZip({ "word/document.xml": document, "word/_rels/document.xml.rels": rels }));
    assert.equal(model.blocks.some((block) => block.t === "img"), false);
    assert.ok(model.warnings.some((message) => message.includes(warning)), `se esperaba advertencia: ${warning}`);
  }
});

test("DOCX rechaza separadores y controles codificados dentro de un segmento URI", () => {
  for (const target of ["../media/my%2Fpicture.png", "../media/my%5Cpicture.png", "../media/my%0Apicture.png"]) {
    const rels = `<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/></Relationships>`;
    const model = readDocx(makeZip({ "word/document.xml": document, "word/_rels/document.xml.rels": rels }));
    assert.equal(model.blocks.some((block) => block.t === "img"), false, `no debe cargar ${target}`);
    assert.ok(model.warnings.some((message) => message.includes("ruta inválida")));
  }
});

test("DOCX conserva el tratamiento explícito de relaciones externas", () => {
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.invalid/picture.png" TargetMode="External"/></Relationships>';
  const model = readDocx(makeZip({ "word/document.xml": document, "word/_rels/document.xml.rels": rels }));
  assert.equal(model.blocks.some((block) => block.t === "img"), false);
  assert.equal(model.warnings.some((message) => message.includes("ruta no válida")), false);
});


test("DOCX detecta IDs duplicados incluso si la relación posterior tiene TargetMode inválido", () => {
  const rels = '<Relationships><Relationship Id="rImg" Type="image" Target="../media/my%20picture.png"/><Relationship Id="rImg" Type="image" Target="../media/other.png" TargetMode="Maybe"/></Relationships>';
  const model = readDocx(makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "media/my picture.png": png,
    "media/other.png": png,
  }));
  assert.equal(model.blocks.some((block) => block.t === "img"), false);
  assert.ok(model.warnings.some((message) => message.includes("identificador duplicado")));
});


test("DOCX resuelve destinos internos absolutos desde la raíz del paquete", () => {
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="/media/my%20picture.png" TargetMode="Internal"/></Relationships>';
  const model = readDocx(makeZip({
    "word/document.xml": document,
    "word/_rels/document.xml.rels": rels,
    "media/my picture.png": png,
  }));
  const img = model.blocks.find((block) => block.t === "img");
  assert.ok(img);
  assert.deepEqual(img.buf, png);
});


test("DOCX conserva la apariencia de los hipervínculos y advierte que el destino aún no es interactivo", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>Visita </w:t></w:r><w:hyperlink r:id="rLink"><w:r><w:t>OpenAI</w:t></w:r></w:hyperlink><w:r><w:t> hoy.</w:t></w:r></w:p><w:sectPr/></w:body></w:document>';
  const rels = '<Relationships><Relationship Id="rLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.invalid/" TargetMode="External"/></Relationships>';
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels }));
  const paragraph = model.blocks.find((block) => block.t === "p");
  assert.ok(paragraph);
  const link = paragraph.spans.find((span) => span.text === "OpenAI");
  assert.ok(link);
  assert.equal(link.color, "#0563C1");
  assert.equal(link.underline, true);
  assert.equal(link.href, "https://example.invalid/");
  assert.equal(model.warnings.some((message) => message.includes("sin destino PDF")), false);
  const { doc } = convertDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels }), { fontCatalog: new FontCatalog() });
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\/Subtype \/Link/);
  assert.match(pdf, /\/S \/URI/);
  assert.match(pdf, /https:\/\/example\.invalid\//);
});

test("DOCX rechaza destinos de hipervínculo con esquemas activos o credenciales", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:hyperlink r:id="rLink"><w:r><w:t>No seguro</w:t></w:r></w:hyperlink></w:p><w:sectPr/></w:body></w:document>';
  for (const target of ["javascript:alert(1)", "data:text/html,hello", "https://user:secret@example.invalid/"]) {
    const rels = `<Relationships><Relationship Id="rLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${target.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" TargetMode="External"/></Relationships>`;
    const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels }));
    const paragraph = model.blocks.find((block) => block.t === "p");
    const link = paragraph.spans.find((span) => span.text === "No seguro");
    assert.ok(link);
    assert.equal(link.href, undefined);
    assert.ok(model.warnings.some((message) => message.includes("destino no seguro")));
  }
});

test("DOCX convierte campos HYPERLINK complejos seguros en anotaciones PDF", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK "https://example.invalid/field" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Open field link</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p><w:sectPr/></w:body></w:document>';
  const data = makeZip({ "word/document.xml": xml });
  const model = readDocx(data);
  const paragraph = model.blocks.find((block) => block.t === "p");
  const link = paragraph.spans.find((span) => span.text === "Open field link");
  assert.ok(link);
  assert.equal(link.href, "https://example.invalid/field");
  const { doc } = convertDocx(data, { fontCatalog: new FontCatalog() });
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\/Subtype \/Link/);
  assert.match(pdf, /https:\/\/example\.invalid\/field/);
});

test("DOCX rechaza campos HYPERLINK complejos con esquemas activos", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> HYPERLINK "javascript:alert(1)" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Texto sin destino</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p><w:sectPr/></w:body></w:document>';
  const model = readDocx(makeZip({ "word/document.xml": xml }));
  const paragraph = model.blocks.find((block) => block.t === "p");
  const text = paragraph.spans.find((span) => span.text === "Texto sin destino");
  assert.ok(text);
  assert.equal(text.href, undefined);
  assert.ok(model.warnings.some((message) => message.includes("Campo HYPERLINK DOCX ignorado")));
});


test("DOCX convierte marcadores y enlaces internos aunque el destino aparezca después", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:hyperlink w:anchor="TargetSection"><w:r><w:t>Ir a destino</w:t></w:r></w:hyperlink></w:p><w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:bookmarkStart w:id="0" w:name="TargetSection"/><w:r><w:t>Sección de destino</w:t></w:r><w:bookmarkEnd w:id="0"/></w:p><w:sectPr/></w:body></w:document>';
  const data = makeZip({ "word/document.xml": xml });
  const model = readDocx(data);
  const source = model.blocks.find((block) => block.t === "p" && block.spans.some((span) => span.text === "Ir a destino"));
  const target = model.blocks.find((block) => block.t === "p" && block.spans.some((span) => span.text === "Sección de destino"));
  assert.ok(source);
  assert.ok(target);
  assert.equal(source.spans.find((span) => span.text === "Ir a destino").href, "#TargetSection");
  assert.equal(target.spans.find((span) => span.text === "Sección de destino").anchor, "TargetSection");
  const { doc } = convertDocx(data, { fontCatalog: new FontCatalog() });
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\/Names << \/Dests/);
  assert.match(pdf, /TargetSection/);
  assert.match(pdf, /\/Subtype \/Link/);
  assert.match(pdf, /\/Dest \(TargetSection\)/);
  const pageObjects = [...pdf.matchAll(/(\d+) 0 obj\n<< \/Type \/Page /g)].map((match) => match[1]);
  const destinationAt = pdf.indexOf("TargetSection");
  const destinationContext = pdf.slice(destinationAt, destinationAt + 140);
  const destinationPage = destinationContext.match(/\[(\d+) 0 R \/XYZ/)?.[1];
  assert.equal(pageObjects.length, 2);
  assert.equal(destinationPage, pageObjects[1]);
});

test("API PDF permite crear marcadores jerárquicos y advierte destinos inexistentes", () => {
  const doc = new PdfDocument({ fontCatalog: new FontCatalog() });
  doc.paragraph([{ text: "Root chapter", anchor: "root-chapter" }]);
  doc.addOutlineItem("Root chapter", 1, "root-chapter");
  doc.paragraph([{ text: "Nested section", anchor: "nested-section" }]);
  doc.addOutlineItem("Nested section", 2, "nested-section");
  doc.addOutlineItem("Missing destination", 1, "not-present");
  assert.throws(() => doc.addOutlineItem("Invalid level", 10, "root-chapter"), /nivel/);
  assert.throws(() => doc.addOutlineItem("Bad\nTitle", 1, "root-chapter"), /imprimibles/);
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\/Type \/Outlines/);
  assert.match(pdf, /\/Title \(Root chapter\)/);
  assert.match(pdf, /\/Title \(Nested section\)/);
  assert.match(pdf, /\/First \d+ 0 R \/Last \d+ 0 R \/Count 1/);
  assert.ok(doc.report().warnings.some((message) => message.includes("no existe su destino")));
});

test("DOCX genera marcadores PDF jerárquicos desde estilos de título y outlineLvl", () => {
  const styles = '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Heading2" w:basedOn="Heading1"><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Normal"/></w:styles>';
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Chapter One</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Details</w:t></w:r></w:p><w:p><w:r><w:t>Texto normal</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="Heading1"/><w:outlineLvl w:val="9"/></w:pPr><w:r><w:t>No es un título</w:t></w:r></w:p><w:p><w:pPr><w:outlineLvl w:val="2"/></w:pPr><w:r><w:t>Appendix</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="Heading1"/><w:pageBreakBefore/></w:pPr><w:bookmarkStart w:id="4" w:name="__docx_heading_1"/><w:r><w:t>Chapter Two</w:t></w:r><w:bookmarkEnd w:id="4"/></w:p><w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc><w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Table Subheading</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>';
  const data = makeZip({ "word/document.xml": xml, "word/styles.xml": styles });
  const model = readDocx(data);
  const headings = model.blocks.filter((block) => block.t === "p" && block.outline);
  assert.deepEqual(headings.map((block) => [block.outline.title, block.outline.level]), [
    ["Chapter One", 1], ["Details", 2], ["Appendix", 3], ["Chapter Two", 1],
  ]);
  const table = model.blocks.find((block) => block.t === "tbl");
  const tableHeading = table.tbl.rows.flatMap((row) => row.cells.flatMap((cell) => cell.blocks)).find((block) => block.t === "p" && block.outline);
  assert.equal(tableHeading.outline.title, "Table Subheading");
  assert.equal(tableHeading.outline.level, 2);
  assert.equal(headings[0].outline.destination, "__docx_heading_2");
  assert.equal(headings[1].outline.destination, "__docx_heading_3");
  assert.equal(headings[2].outline.destination, "__docx_heading_4");
  assert.equal(headings[3].outline.destination, "__docx_heading_1");
  assert.equal(headings[3].spans.find((span) => span.text === "Chapter Two").anchor, "__docx_heading_1");
  const { doc } = convertDocx(data, { fontCatalog: new FontCatalog() });
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\/Type \/Outlines/);
  assert.match(pdf, /\/PageMode \/UseOutlines/);
  assert.match(pdf, /\/Title \(Chapter One\)/);
  assert.match(pdf, /\/Title \(Details\)/);
  assert.match(pdf, /\/Title \(Appendix\)/);
  assert.match(pdf, /\/Title \(Chapter Two\)/);
  assert.match(pdf, /\/Title \(Table Subheading\)/);
  assert.match(pdf, /\/First \d+ 0 R \/Last \d+ 0 R \/Count 1/);
  const pageObjects = [...pdf.matchAll(/(\d+) 0 obj\n<< \/Type \/Page /g)].map((match) => match[1]);
  const chapterTwoPage = pdf.match(/\(__docx_heading_1\) \[(\d+) 0 R \/XYZ/)?.[1];
  assert.equal(pageObjects.length, 2);
  assert.equal(chapterTwoPage, pageObjects[1]);
});

test("DOCX utiliza w:outlineLvl directo aunque el estilo no sea Heading", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Normal"/><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Direct Outline Title</w:t></w:r></w:p><w:sectPr/></w:body></w:document>';
  const model = readDocx(makeZip({ "word/document.xml": xml }));
  const heading = model.blocks.find((block) => block.t === "p");
  assert.equal(heading.outline.title, "Direct Outline Title");
  assert.equal(heading.outline.level, 1);
});

test("appendDocx evita colisiones de marcadores y conserva enlaces internos entre importaciones", () => {
  const styles = '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"/></w:styles>';
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:hyperlink w:anchor="section"><w:r><w:t>Jump to section</w:t></w:r></w:hyperlink></w:p><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:bookmarkStart w:id="1" w:name="section"/><w:r><w:t>Section</w:t></w:r><w:bookmarkEnd w:id="1"/></w:p><w:sectPr/></w:body></w:document>';
  const data = makeZip({ "word/document.xml": xml, "word/styles.xml": styles });
  const doc = new PdfDocument({ fontCatalog: new FontCatalog() });
  appendDocx(doc, data);
  appendDocx(doc, data);
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\(__docx_dest_1\)/);
  assert.match(pdf, /\(__docx_dest_2\)/);
  assert.match(pdf, /\/Dest \(__docx_dest_1\)/);
  assert.match(pdf, /\/Dest \(__docx_dest_2\)/);
  assert.equal((pdf.match(/\/Title \(Section\)/g) ?? []).length, 2);
});

test("DOCX ignora nombres de marcador no válidos para destinos PDF", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:bookmarkStart w:id="0" w:name="bad name"/><w:r><w:t>Texto conservado</w:t></w:r><w:bookmarkEnd w:id="0"/></w:p><w:sectPr/></w:body></w:document>';
  const model = readDocx(makeZip({ "word/document.xml": xml }));
  const paragraph = model.blocks.find((block) => block.t === "p");
  assert.equal(paragraph.spans.find((span) => span.text === "Texto conservado").anchor, undefined);
  assert.ok(model.warnings.some((message) => message.includes("nombre no válido")));
});


test("DOCX convierte campos HYPERLINK con modificador local \\l en enlaces a marcadores", () => {
  const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK \\l "ChapterTwo" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Chapter Two</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p><w:p><w:bookmarkStart w:id="2" w:name="ChapterTwo"/><w:r><w:t>Contenido del capítulo</w:t></w:r><w:bookmarkEnd w:id="2"/></w:p><w:sectPr/></w:body></w:document>';
  const data = makeZip({ "word/document.xml": xml });
  const model = readDocx(data);
  const paragraph = model.blocks.find((block) => block.t === "p" && block.spans.some((span) => span.text === "Chapter Two"));
  assert.equal(paragraph.spans.find((span) => span.text === "Chapter Two").href, "#ChapterTwo");
  const { doc } = convertDocx(data, { fontCatalog: new FontCatalog() });
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\/Dest \(ChapterTwo\)/);
});


test("API RichSpan crea destinos PDF y enlaces internos con referencias adelantadas", () => {
  const doc = new PdfDocument({ fontCatalog: new FontCatalog() });
  doc.paragraph([{ text: "Saltar a la sección", href: "#api-section" }]);
  doc.paragraph([{ text: "Sección API", anchor: "api-section" }]);
  const pdf = doc.toBuffer().toString("latin1");
  assert.match(pdf, /\/Names << \/Dests/);
  assert.match(pdf, /api-section/);
  assert.match(pdf, /\/Subtype \/Link/);
  assert.match(pdf, /\/Dest \(api-section\)/);
});


test("DOCX aplica estilos condicionales firstColumn y lastColumn según tblLook", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="GridTable">
      <w:tblStylePr w:type="firstColumn"><w:tcPr><w:shd w:fill="FF0000"/></w:tcPr><w:rPr><w:b/></w:rPr></w:tblStylePr>
      <w:tblStylePr w:type="lastColumn"><w:tcPr><w:shd w:fill="0000FF"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="band1Vert"><w:tcPr><w:shd w:fill="00FF00"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="GridTable"/><w:tblLook w:val="04A0" w:firstColumn="1" w:lastColumn="1" w:noVBand="1"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid>
      <w:tr><w:tc><w:p><w:r><w:t>Primera</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Última</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.equal(table.tbl.rows[0].cells[0].fill, "#FF0000", "la primera columna debe recibir su estilo condicional");
  assert.equal(table.tbl.rows[0].cells[1].fill, "#0000FF", "la última columna debe recibir su estilo condicional");
});


test("DOCX interpreta w:tblLook w:val como máscara hexadecimal", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="HexLook">
      <w:tblStylePr w:type="firstColumn"><w:tcPr><w:shd w:fill="FF0000"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="band2Vert"><w:tcPr><w:shd w:fill="00FF00"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="HexLook"/><w:tblLook w:val="0080"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid>
      <w:tr><w:tc><w:p><w:r><w:t>Primera</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Segunda</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.equal(table.tbl.rows[0].cells[0].fill, "#FF0000", "el bit hexadecimal 0x0080 activa firstColumn");
  assert.equal(table.tbl.rows[0].cells[1].fill, "#00FF00", "al no activar noVBand, la segunda columna recibe band2Vert");
});


test("DOCX aplica estilos lastRow y las cuatro condiciones de esquina", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="EdgeTable">
      <w:tblStylePr w:type="lastRow"><w:tcPr><w:shd w:fill="FFFF00"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="nwCell"><w:tcPr><w:shd w:fill="000000"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="neCell"><w:tcPr><w:shd w:fill="00FFFF"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="swCell"><w:tcPr><w:shd w:fill="FF00FF"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="seCell"><w:tcPr><w:shd w:fill="FFFFFF"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const cells = (prefix) => [1, 2, 3].map((n) => `<w:tc><w:p><w:r><w:t>${prefix}${n}</w:t></w:r></w:p></w:tc>`).join("");
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="EdgeTable"/><w:tblLook w:val="01E0" w:firstRow="1" w:lastRow="1" w:firstColumn="1" w:lastColumn="1" w:noHBand="1" w:noVBand="1"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid>
      <w:tr>${cells("A")}</w:tr><w:tr>${cells("B")}</w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  const top = table.tbl.rows[0].cells, bottom = table.tbl.rows[1].cells;
  assert.deepEqual(top.map((cell) => cell.fill), ["#000000", undefined, "#00FFFF"]);
  assert.deepEqual(bottom.map((cell) => cell.fill), ["#FF00FF", "#FFFF00", "#FFFFFF"]);
});


test("DOCX no activa formatos condicionales implícitos cuando tblLook contiene una máscara inválida", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="InvalidLook">
      <w:tblStylePr w:type="firstRow"><w:tcPr><w:shd w:fill="FF0000"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="firstColumn"><w:tcPr><w:shd w:fill="00FF00"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="band1Vert"><w:tcPr><w:shd w:fill="0000FF"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="InvalidLook"/><w:tblLook w:val="0G80"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid>
      <w:tr><w:tc><w:p><w:r><w:t>Primera</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Segunda</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.deepEqual(table.tbl.rows[0].cells.map((cell) => cell.fill), [undefined, undefined]);
  assert.ok(model.warnings.some((message) => message.includes("máscara hexadecimal no válida")));
});


test("DOCX aplica bordes y alineación vertical de estilos condicionales con prioridad directa", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="CellDecor">
      <w:tblStylePr w:type="firstColumn">
        <w:tcPr>
          <w:tcBorders><w:top w:val="single" w:sz="16" w:color="FF0000"/></w:tcBorders>
          <w:vAlign w:val="center"/>
        </w:tcPr>
      </w:tblStylePr>
    </w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="CellDecor"/><w:tblLook w:val="0080"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid>
      <w:tr>
        <w:tc><w:tcPr><w:tcBorders><w:top w:val="single" w:sz="8" w:color="0000FF"/></w:tcBorders><w:vAlign w:val="bottom"/></w:tcPr><w:p><w:r><w:t>Directo</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Normal</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>Condicional</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Normal2</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  const [direct, inherited] = [table.tbl.rows[0].cells[0], table.tbl.rows[1].cells[0]];
  assert.equal(direct.borders.top.color, "#0000FF", "el borde directo debe prevalecer sobre el estilo condicional");
  assert.equal(direct.borders.top.w, 1);
  assert.equal(direct.valign, "bottom", "la alineación vertical directa debe prevalecer");
  assert.equal(inherited.borders.top.color, "#FF0000");
  assert.equal(inherited.borders.top.w, 2);
  assert.equal(inherited.valign, "center");
  assert.equal(table.tbl.rows[0].cells[1].borders, undefined);
});


test("DOCX los indicadores explícitos false de tblLook prevalecen sobre los bits activados", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="ExplicitLook">
      <w:tblStylePr w:type="firstRow"><w:tcPr><w:shd w:fill="FF0000"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="lastRow"><w:tcPr><w:shd w:fill="00FF00"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="firstColumn"><w:tcPr><w:shd w:fill="0000FF"/></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="lastColumn"><w:tcPr><w:shd w:fill="FFFF00"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="ExplicitLook"/><w:tblLook w:val="01E0" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1200"/><w:gridCol w:w="1200"/></w:tblGrid>
      <w:tr><w:tc><w:p><w:r><w:t>Uno</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Dos</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.deepEqual(table.tbl.rows[0].cells.map((cell) => cell.fill), [undefined, undefined]);
});


test("DOCX determina lastColumn contra la cuadrícula completa en filas irregulares", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="RaggedLastColumn">
      <w:tblStylePr w:type="lastColumn"><w:tcPr><w:shd w:fill="FF8800"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const cell = (text) => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="RaggedLastColumn"/><w:tblLook w:val="0100"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>
      <w:tr>${cell("A")}${cell("B")}</w:tr>
      <w:tr>${cell("C")}${cell("D")}${cell("E")}</w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.deepEqual(table.tbl.rows[0].cells.map((cell) => cell.fill), [undefined, undefined],
    "una fila que termina antes de la última columna de la cuadrícula no debe recibir lastColumn");
  assert.deepEqual(table.tbl.rows[1].cells.map((cell) => cell.fill), [undefined, undefined, "#FF8800"]);
});


test("DOCX conserva el sombreado base de tabla cuando firstRow solo define otras propiedades", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="BaseFill">
      <w:tblPr><w:shd w:fill="EEEEEE"/></w:tblPr>
      <w:tblStylePr w:type="firstRow"><w:tcPr><w:vAlign w:val="center"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="BaseFill"/><w:tblLook w:val="0020"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1200"/></w:tblGrid>
      <w:tr><w:tc><w:p><w:r><w:t>Encabezado</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:p><w:r><w:t>Dato</w:t></w:r></w:p></w:tc></w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.equal(table.tbl.rows[0].cells[0].fill, "#EEEEEE",
    "firstRow no debe borrar el sombreado de tabla si su formato condicional no define relleno");
  assert.equal(table.tbl.rows[0].cells[0].valign, "center");
  assert.equal(table.tbl.rows[1].cells[0].fill, "#EEEEEE");
});


test("DOCX usa la cuadrícula inferida para el estilo lastColumn si falta tblGrid", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="InferredLastColumn">
      <w:tblStylePr w:type="lastColumn"><w:tcPr><w:shd w:fill="AA5500"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const cell = (text) => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="InferredLastColumn"/><w:tblLook w:val="0100"/></w:tblPr>
      <w:tr>${cell("A")}${cell("B")}</w:tr>
      <w:tr>${cell("C")}${cell("D")}${cell("E")}</w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.equal(table.tbl.cols.length, 3);
  assert.deepEqual(table.tbl.rows[0].cells.map((cell) => cell.fill), [undefined, undefined]);
  assert.deepEqual(table.tbl.rows[1].cells.map((cell) => cell.fill), [undefined, undefined, "#AA5500"]);
  assert.ok(model.warnings.some((message) => message.includes("no incluye w:tblGrid")));
});


test("DOCX ignora gridBefore/gridAfter fuera de rango antes de calcular estilos de columna", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="GridOffsetLastColumn">
      <w:tblStylePr w:type="lastColumn"><w:tcPr><w:shd w:fill="CC6600"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const cell = (text) => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="GridOffsetLastColumn"/><w:tblLook w:val="0100"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>
      <w:tr><w:trPr><w:gridBefore w:val="999"/><w:gridAfter w:val="-2"/></w:trPr>${cell("A")}</w:tr>
      <w:tr>${cell("B")}${cell("C")}</w:tr>
      <w:tr><w:trPr><w:gridBefore w:val="malformed"/></w:trPr>${cell("D")}</w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.equal(table.tbl.rows[0].cells.length, 1, "los offsets inválidos no deben crear celdas de relleno");
  assert.equal(table.tbl.rows[0].cells[0].fill, undefined,
    "un gridBefore inválido no debe desplazar artificialmente la celda a lastColumn");
  assert.equal(table.tbl.rows[1].cells[1].fill, "#CC6600");
  assert.equal(table.tbl.rows[2].cells[0].fill, undefined);
  assert.ok(model.warnings.some((message) => message.includes("w:gridBefore inválido")));
  assert.ok(model.warnings.some((message) => message.includes("w:gridAfter inválido")));
});


test("DOCX aplica márgenes condicionales de tabla con prioridad de esquina y celda directa", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="ConditionalMargins">
      <w:tblStylePr w:type="firstRow"><w:tcPr><w:tcMar><w:top w:w="40" w:type="dxa"/></w:tcMar></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="firstColumn"><w:tcPr><w:tcMar><w:left w:w="100" w:type="dxa"/></w:tcMar></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="lastColumn"><w:tcPr><w:tcMar><w:right w:w="300" w:type="dxa"/></w:tcMar></w:tcPr></w:tblStylePr>
      <w:tblStylePr w:type="nwCell"><w:tcPr><w:tcMar><w:left w:w="200" w:type="dxa"/></w:tcMar></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const cell = (text, properties = "") => `<w:tc><w:tcPr>${properties}</w:tcPr><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="ConditionalMargins"/><w:tblLook w:val="01A0"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>
      <w:tr>${cell("A")}${cell("B", '<w:tcMar><w:right w:w="60" w:type="dxa"/></w:tcMar>')}</w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.equal(table.tbl.rows[0].cells[0].margins.top, 2);
  assert.equal(table.tbl.rows[0].cells[0].margins.left, 10,
    "el margen de esquina debe prevalecer sobre firstColumn");
  assert.equal(table.tbl.rows[0].cells[1].margins.top, 2);
  assert.equal(table.tbl.rows[0].cells[1].margins.right, 3,
    "el margen directo de celda debe prevalecer sobre lastColumn");
});


test("DOCX amplía una tblGrid incompleta según las columnas reales de las filas", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="ShortGrid">
      <w:tblStylePr w:type="lastColumn"><w:tcPr><w:shd w:fill="336699"/></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const cell = (text) => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="ShortGrid"/><w:tblLook w:val="0100"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>
      <w:tr>${cell("A")}${cell("B")}${cell("C")}</w:tr>
    </w:tbl><w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const table = model.blocks.find((block) => block.t === "tbl");
  assert.ok(table);
  assert.equal(table.tbl.cols.length, 3);
  assert.deepEqual(table.tbl.rows[0].cells.map((cell) => cell.fill), [undefined, undefined, "#336699"]);
  assert.ok(model.warnings.some((message) => message.includes("w:tblGrid tiene menos columnas")));
});


test("DOCX conserva márgenes lógicos start/end y los resuelve según bidiVisual", () => {
  const cell = (text, margin = "") => `<w:tc><w:tcPr>${margin}</w:tcPr><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const logicalCellMargins = '<w:tcMar><w:start w:w="80" w:type="dxa"/><w:end w:w="160" w:type="dxa"/></w:tcMar>';
  const table = (id, bidi = "") => `<w:tbl><w:tblPr><w:tblStyle w:val="${id}"/>${bidi}
    <w:tblCellMar><w:start w:w="120" w:type="dxa"/><w:end w:w="240" w:type="dxa"/></w:tblCellMar>
    </w:tblPr><w:tblGrid><w:gridCol w:w="1000"/><w:gridCol w:w="1000"/></w:tblGrid>
    <w:tr>${cell("Texto", logicalCellMargins)}${cell("Estilo")}</w:tr></w:tbl>`;
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="LogicalLTR"><w:tblStylePr w:type="firstRow"><w:tcPr><w:tcMar><w:start w:w="20" w:type="dxa"/><w:end w:w="40" w:type="dxa"/></w:tcMar></w:tcPr></w:tblStylePr></w:style>
    <w:style w:type="table" w:styleId="LogicalRTL"><w:tblStylePr w:type="firstRow"><w:tcPr><w:tcMar><w:start w:w="20" w:type="dxa"/><w:end w:w="40" w:type="dxa"/></w:tcMar></w:tcPr></w:tblStylePr></w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    ${table("LogicalLTR")}${table("LogicalRTL", "<w:bidiVisual/>")}<w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/styles.xml": styles }));
  const tables = model.blocks.filter((block) => block.t === "tbl");
  assert.equal(tables.length, 2);
  assert.equal(tables[0].tbl.bidiVisual, false);
  assert.equal(tables[0].tbl.cellMargins.left, 6, "start es el lado izquierdo en tablas LTR");
  assert.equal(tables[0].tbl.cellMargins.right, 12, "end es el lado derecho en tablas LTR");
  assert.equal(tables[1].tbl.bidiVisual, true);
  assert.equal(tables[1].tbl.cellMargins.left, 12, "end pasa al lado izquierdo en tablas RTL");
  assert.equal(tables[1].tbl.cellMargins.right, 6, "start pasa al lado derecho en tablas RTL");
  assert.equal(tables[1].tbl.rows[0].cells[0].margins.start, 4);
  assert.equal(tables[1].tbl.rows[0].cells[0].margins.end, 8);
  assert.equal(tables[1].tbl.rows[0].cells[1].margins.start, 1,
    "los estilos condicionales también conservan el margen lógico start");
  assert.equal(tables[1].tbl.rows[0].cells[1].margins.end, 2,
    "los estilos condicionales también conservan el margen lógico end");
});


test("DOCX resuelve bordes lógicos start/end según bidiVisual sin alterar los bordes físicos", () => {
  const xmlFor = (bidi, tableEdges, cellEdges) => `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr>${bidi}<w:tblBorders>${tableEdges}</w:tblBorders></w:tblPr>
    <w:tblGrid><w:gridCol w:w="2400"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcBorders>${cellEdges}</w:tcBorders></w:tcPr>
    <w:p><w:r><w:t>Bordes</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const edge = (side, color) => `<w:${side} w:val="single" w:sz="8" w:color="${color}"/>`;
  const logicalTable = edge("start", "FF0000") + edge("end", "0000FF");
  const logicalCell = edge("start", "00AA00") + edge("end", "AA00AA");
  const physical = (left, right) => edge("left", left) + edge("right", right);
  const ltrLogical = makeZip({ "word/document.xml": xmlFor("", logicalTable, logicalCell) });
  const ltrPhysical = makeZip({ "word/document.xml": xmlFor("", physical("FF0000", "0000FF"), physical("00AA00", "AA00AA")) });
  const rtlLogical = makeZip({ "word/document.xml": xmlFor("<w:bidiVisual/>", logicalTable, logicalCell) });
  const rtlPhysical = makeZip({ "word/document.xml": xmlFor("", physical("0000FF", "FF0000"), physical("AA00AA", "00AA00")) });
  const logicalModel = readDocx(rtlLogical);
  const logicalBorders = logicalModel.blocks[0].tbl;
  assert.equal(logicalBorders.borders.start.color, "#FF0000");
  assert.equal(logicalBorders.borders.end.color, "#0000FF");
  assert.equal(logicalBorders.rows[0].cells[0].borders.start.color, "#00AA00");
  assert.equal(logicalBorders.rows[0].cells[0].borders.end.color, "#AA00AA");
  const streams = (data) => {
    const source = convertDocx(data, { fontCatalog: new FontCatalog(), compress: false }).doc.toBuffer().toString("latin1");
    const result = [];
    let cursor = 0;
    while (true) {
      const marker = source.indexOf("stream\n", cursor);
      if (marker < 0) break;
      const start = marker + 7;
      const end = source.indexOf("\nendstream", start);
      if (end < 0) break;
      result.push(source.slice(start, end));
      cursor = end + 10;
    }
    return result;
  };
  const ltrLogicalStreams = streams(ltrLogical);
  assert.ok(ltrLogicalStreams.length > 0, "la prueba debe inspeccionar flujos PDF reales");
  assert.deepEqual(ltrLogicalStreams, streams(ltrPhysical),
    "en tablas LTR start/end deben equivaler a los lados físicos izquierdo/derecho");
  assert.deepEqual(streams(rtlLogical), streams(rtlPhysical),
    "en tablas RTL start/end deben intercambiar los lados físicos");
});


test("DOCX resuelve bordes lógicos de párrafo según bidi y conserva la prioridad física", () => {
  const edge = (side, color) => `<w:${side} w:val="single" w:sz="8" w:color="${color}"/>`;
  const paragraph = (bidi, physicalLeft = "") => `<w:p><w:pPr>${bidi}<w:pBdr>${edge("start", "FF0000")}${edge("end", "0000FF")}${physicalLeft}</w:pBdr></w:pPr><w:r><w:t>Texto</w:t></w:r></w:p>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    ${paragraph("")}${paragraph("<w:bidi/>")}${paragraph("<w:bidi/>", edge("left", "00AA00"))}<w:sectPr/></w:body></w:document>`;
  const model = readDocx(makeZip({ "word/document.xml": xml }));
  assert.equal(model.blocks[0].st.border.left.color, "#FF0000");
  assert.equal(model.blocks[0].st.border.right.color, "#0000FF");
  assert.equal(model.blocks[1].st.border.left.color, "#0000FF",
    "en párrafos RTL end se resuelve al lado físico izquierdo");
  assert.equal(model.blocks[1].st.border.right.color, "#FF0000",
    "en párrafos RTL start se resuelve al lado físico derecho");
  assert.equal(model.blocks[2].st.border.left.color, "#00AA00",
    "un borde físico explícito prevalece sobre el lógico");
});


test("DOCX renderiza los bordes diagonales tl2br y tr2bl de las celdas", () => {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblGrid><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/></w:tblGrid><w:tr>
      <w:tc><w:tcPr><w:tcBorders>
        <w:tl2br w:val="single" w:sz="8" w:color="FF0000"/>
        <w:tr2bl w:val="single" w:sz="8" w:color="0000FF"/>
      </w:tcBorders></w:tcPr><w:p><w:r><w:t>Diagonal</w:t></w:r></w:p></w:tc>
      <w:tc><w:tcPr><w:tcBorders><w:tl2br w:val="nil"/></w:tcBorders></w:tcPr>
        <w:p><w:r><w:t>Sin diagonal</w:t></w:r></w:p></w:tc>
    </w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": xml });
  const model = readDocx(data);
  const [diagonal, none] = model.blocks[0].tbl.rows[0].cells;
  assert.equal(diagonal.borders.tl2br.color, "#FF0000");
  assert.equal(diagonal.borders.tr2bl.color, "#0000FF");
  assert.equal(none.borders.tl2br, null, "w:val=nil desactiva la diagonal");
  const pdf = convertDocx(data, { fontCatalog: new FontCatalog(), compress: false }).doc.toBuffer().toString("latin1");
  assert.match(pdf, /1 0 0 RG/, "se dibuja la diagonal roja");
  assert.match(pdf, /0 0 1 RG/, "se dibuja la diagonal azul");
});


test("DOCX hereda bordes diagonales condicionales y permite desactivarlos por celda", () => {
  const styles = `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:style w:type="table" w:styleId="DiagonalConditional">
      <w:tblStylePr w:type="firstRow"><w:tcPr><w:tcBorders>
        <w:tl2br w:val="single" w:sz="8" w:color="FF0000"/>
        <w:tr2bl w:val="single" w:sz="8" w:color="0000FF"/>
      </w:tcBorders></w:tcPr></w:tblStylePr>
    </w:style>
  </w:styles>`;
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:tbl><w:tblPr><w:tblStyle w:val="DiagonalConditional"/></w:tblPr>
    <w:tblGrid><w:gridCol w:w="2400"/><w:gridCol w:w="2400"/></w:tblGrid><w:tr>
      <w:tc><w:tcPr><w:tcBorders><w:tl2br w:val="nil"/></w:tcBorders></w:tcPr>
        <w:p><w:r><w:t>Desactivado</w:t></w:r></w:p></w:tc>
      <w:tc><w:p><w:r><w:t>Heredado</w:t></w:r></w:p></w:tc>
    </w:tr></w:tbl><w:sectPr/></w:body></w:document>`;
  const data = makeZip({ "word/document.xml": xml, "word/styles.xml": styles });
  const model = readDocx(data);
  const [override, inherited] = model.blocks[0].tbl.rows[0].cells;
  assert.equal(override.borders.tl2br, null,
    "nil directo prevalece sobre el borde diagonal condicional");
  assert.equal(override.borders.tr2bl.color, "#0000FF",
    "un lado directo no elimina el borde diagonal condicional del otro");
  assert.equal(inherited.borders.tl2br.color, "#FF0000");
  assert.equal(inherited.borders.tr2bl.color, "#0000FF");
  const pdf = convertDocx(data, { fontCatalog: new FontCatalog(), compress: false }).doc.toBuffer().toString("latin1");
  assert.match(pdf, /1 0 0 RG/);
  assert.match(pdf, /0 0 1 RG/);
});

test("DOCX conserva posición, distancias y booleano OOXML de objetos flotantes", () => {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
    xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <w:body><w:p><w:r><w:drawing><wp:anchor behindDoc="true" distT="12700" distB="25400" distL="38100" distR="50800">
      <wp:simplePos x="0" y="0" />
      <wp:positionH relativeFrom="page"><wp:posOffset>254000</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="paragraph"><wp:posOffset>381000</wp:posOffset></wp:positionV>
      <wp:extent cx="127000" cy="127000"/><wp:wrapTopAndBottom/>
      <wp:docPr id="1" name="Anchored image"/><wp:cNvGraphicFramePr/>
      <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
        <pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr>
      </pic:pic></a:graphicData></a:graphic>
    </wp:anchor></w:drawing></w:r><w:r><w:t>Texto después de imagen.</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`;
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
  const model = readDocx(makeZip({
    "word/document.xml": xml,
    "word/_rels/document.xml.rels": rels,
    "media/image.png": png,
  }));
  const floating = model.blocks.find((block) => block.t === "float");
  assert.ok(floating, "la imagen wp:anchor debe conservarse como objeto flotante");
  assert.equal(floating.spec.behind, true, 'behindDoc="true" debe interpretarse como booleano verdadero');
  assert.equal(floating.spec.wrap, "topbottom");
  assert.equal(floating.spec.relH, "page");
  assert.equal(floating.spec.offH, 20);
  assert.equal(floating.spec.relV, "paragraph");
  assert.equal(floating.spec.offV, 30);
  assert.deepEqual(floating.spec.dist, { t: 1, b: 2, l: 3, r: 4 });
});

test("PdfDocument no reserva espacio de texto para objetos detrás del documento", () => {
  const behind = new PdfDocument({ colorManagement: false });
  behind.placeObject({
    w: 24, h: 18, relH: "page", offH: 20, relV: "paragraph", offV: 10,
    wrap: "square", behind: true, draw: () => {},
  }, 100);
  assert.equal(behind.page.floats.length, 0,
    "un objeto behindDoc se dibuja debajo del texto y no debe crear exclusión");

  const foreground = new PdfDocument({ colorManagement: false });
  foreground.placeObject({
    w: 24, h: 18, relH: "page", offH: 20, relV: "paragraph", offV: 10,
    wrap: "square", behind: false, draw: () => {},
  }, 100);
  assert.equal(foreground.page.floats.length, 1,
    "un objeto delante del texto sí debe reservar su área de ajuste");
});

test("DOCX respeta wp:anchor simplePos absoluto por encima de positionH/positionV", () => {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
    xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <w:body><w:p><w:r><w:drawing><wp:anchor simplePos="1" behindDoc="0">
      <wp:simplePos x="508000" y="762000"/>
      <wp:positionH relativeFrom="page"><wp:posOffset>2540000</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="page"><wp:posOffset>3810000</wp:posOffset></wp:positionV>
      <wp:extent cx="127000" cy="127000"/><wp:wrapNone/>
      <wp:docPr id="2" name="Simple position"/><wp:cNvGraphicFramePr/>
      <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
        <pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr>
      </pic:pic></a:graphicData></a:graphic>
    </wp:anchor></w:drawing></w:r><w:r><w:t>Texto de anclaje.</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`;
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels, "media/image.png": png }));
  const floating = model.blocks.find((block) => block.t === "float");
  assert.ok(floating);
  assert.deepEqual(floating.spec.simplePos, { x: 40, y: 60 });
  const doc = new PdfDocument({ colorManagement: false, pageSize: [300, 400], margin: 20 });
  let drawn;
  const result = doc.placeObject({
    w: 10, h: 10, relH: "page", offH: 200, relV: "page", offV: 250,
    simplePos: floating.spec.simplePos, wrap: "none", draw: (x, y) => { drawn = { x, y }; },
  }, 100);
  assert.deepEqual(result, { x: 40, y: 60 });
  assert.deepEqual(drawn, { x: 40, y: 60 });
});

test("DOCX simplePos inválido genera advertencia y conserva posicionamiento relativo", () => {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
    xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <w:body><w:p><w:r><w:drawing><wp:anchor simplePos="true">
      <wp:simplePos x="-1" y="bad"/><wp:positionH relativeFrom="page"><wp:posOffset>127000</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="page"><wp:posOffset>254000</wp:posOffset></wp:positionV>
      <wp:extent cx="127000" cy="127000"/><wp:wrapNone/><wp:docPr id="3" name="Invalid simple position"/>
      <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
        <pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr>
      </pic:pic></a:graphicData></a:graphic>
    </wp:anchor></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`;
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels, "media/image.png": png }));
  const floating = model.blocks.find((block) => block.t === "float");
  assert.ok(floating);
  assert.equal(floating.spec.simplePos, undefined);
  assert.ok(model.warnings.some((message) => message.includes("simplePos") && message.includes("no son válidas")));
});

test("DOCX simplePos conserva coordenadas absolutas sin reanclarse al saltar de página", () => {
  const doc = new PdfDocument({ colorManagement: false, pageSize: [300, 400], margin: 20 });
  doc.spacer(100);
  let drawn;
  const result = doc.placeObject({
    w: 20, h: 20, relH: "page", relV: "paragraph", offV: 0,
    simplePos: { x: 40, y: 350 }, wrap: "topbottom", behind: false,
    dist: { t: 0, b: 20, l: 0, r: 0 },
    draw: (x, y) => { drawn = { x, y }; },
  }, 120);
  assert.equal(doc.pageCount, 1,
    "una coordenada simplePos absoluta no debe provocar un salto y reanclaje automático");
  assert.deepEqual(result, { x: 40, y: 350 });
  assert.deepEqual(drawn, { x: 40, y: 350 });
});

test("DOCX advierte las reglas de anclaje no implementadas y evita simular relativeFrom character", () => {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
    xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <w:body><w:p><w:r><w:drawing><wp:anchor allowOverlap="0" layoutInCell="false">
      <wp:positionH relativeFrom="character"><wp:posOffset>127000</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="paragraph"><wp:posOffset>254000</wp:posOffset></wp:positionV>
      <wp:extent cx="127000" cy="127000"/><wp:wrapNone/><wp:docPr id="4" name="Unsupported anchor rules"/>
      <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
        <pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr>
      </pic:pic></a:graphicData></a:graphic>
    </wp:anchor></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`;
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels, "media/image.png": png }));
  const floating = model.blocks.find((block) => block.t === "float");
  assert.ok(floating);
  assert.equal(floating.spec.relH, "column");
  assert.ok(model.warnings.some((message) => message.includes("character") && message.includes("no está implementado")));
  assert.ok(model.warnings.some((message) => message.includes("allowOverlap=false")));
  assert.ok(model.warnings.some((message) => message.includes("layoutInCell=false")));
});

test("DOCX conserva wrapText left/right/bothSides/largest en exclusiones flotantes", () => {
  const cases = [["left", "left"], ["right", "right"], ["bothSides", "both"], ["largest", "largest"]];
  for (const [xmlValue, expected] of cases) {
    const doc = new PdfDocument({ colorManagement: false });
    doc.placeObject({
      w: 24, h: 18, relH: "page", offH: 40, relV: "page", offV: 60,
      wrap: "square", wrapSide: expected, draw: () => {},
    }, 100);
    assert.equal(doc.page.floats[0].side, expected, `wrapText ${xmlValue}`);
  }
});

test("DOCX advierte valores desconocidos de wp:wrapText", () => {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
    xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <w:body><w:p><w:r><w:drawing><wp:anchor>
      <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
      <wp:extent cx="127000" cy="127000"/><wp:wrapSquare wrapText="unexpected"/>
      <wp:docPr id="5" name="Invalid wrapText"/>
      <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
        <pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr>
      </pic:pic></a:graphicData></a:graphic>
    </wp:anchor></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`;
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels, "media/image.png": png }));
  const floating = model.blocks.find((block) => block.t === "float");
  assert.ok(floating);
  assert.equal(floating.spec.wrapSide, "both");
  assert.ok(model.warnings.some((message) => message.includes("wrapText") && message.includes("no reconocido")));
});

test("DOCX interpreta wrapText de OOXML para cada modo de wrapSquare", () => {
  const values = [["left", "left"], ["right", "right"], ["bothSides", "both"], ["largest", "largest"]];
  for (const [value, expected] of values) {
    const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
      xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
      xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
      <w:body><w:p><w:r><w:drawing><wp:anchor>
        <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
        <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
        <wp:extent cx="127000" cy="127000"/><wp:wrapSquare wrapText="${value}"/>
        <wp:docPr id="6" name="wrapText"/>
        <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
          <pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr>
        </pic:pic></a:graphicData></a:graphic>
      </wp:anchor></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`;
    const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
    const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels, "media/image.png": png }));
    const floating = model.blocks.find((block) => block.t === "float");
    assert.ok(floating);
    assert.equal(floating.spec.wrapSide, expected, `wrapText="${value}"`);
  }
});

test("DOCX parsea wrapPolygon y lo conserva en objetos wrapTight/wrapThrough", () => {
  for (const mode of ["wrapTight", "wrapThrough"]) {
    const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
      xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
      xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
      <w:body><w:p><w:r><w:drawing><wp:anchor>
        <wp:positionH relativeFrom="page"><wp:posOffset>1270000</wp:posOffset></wp:positionH>
        <wp:positionV relativeFrom="page"><wp:posOffset>1270000</wp:posOffset></wp:positionV>
        <wp:extent cx="1270000" cy="1270000"/>
        <wp:${mode}><wp:wrapPolygon edited="0"><wp:start x="0" y="0"/>
          <wp:lineTo x="21600" y="0"/><wp:lineTo x="10800" y="21600"/><wp:lineTo x="0" y="0"/>
        </wp:wrapPolygon></wp:${mode}>
        <wp:docPr id="7" name="Polygon wrap"/>
        <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
          <pic:spPr><a:xfrm><a:ext cx="1270000" cy="1270000"/></a:xfrm></pic:spPr>
        </pic:pic></a:graphicData></a:graphic>
      </wp:anchor></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`;
    const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
    const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels, "media/image.png": png }));
    const floating = model.blocks.find((block) => block.t === "float");
    assert.ok(floating);
    assert.equal(floating.spec.wrap, "square");
    assert.deepEqual(floating.spec.polygon, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 0 }]);
    assert.equal(model.warnings.some((message) => message.includes("no está implementado") && message.includes(mode)), false);
  }
});

test("DOCX usa el contorno poligonal al calcular el espacio libre de texto", () => {
  const doc = new PdfDocument({ colorManagement: false, pageSize: [300, 400], margin: 20 });
  doc.addExclusion({ x: 100, y: 100, w: 100, h: 100 }, "square", { t: 0, b: 0, l: 0, r: 0 }, "both",
    [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 0 }]);
  const upper = doc["polygonBandIntervals"](doc.page.floats[0], 100, 110);
  const lower = doc["polygonBandIntervals"](doc.page.floats[0], 185, 195);
  assert.ok(upper[0][1] - upper[0][0] > lower[0][1] - lower[0][0],
    "el ancho excluido debe estrecharse hacia el vértice del triángulo");
});

test("DOCX wrapTight sin polígono válido advierte y conserva fallback rectangular", () => {
  const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
    xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
    xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
    <w:body><w:p><w:r><w:drawing><wp:anchor>
      <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
      <wp:extent cx="127000" cy="127000"/><wp:wrapTight><wp:wrapPolygon><wp:start x="0" y="0"/><wp:lineTo x="21600" y="21600"/></wp:wrapPolygon></wp:wrapTight>
      <wp:docPr id="8" name="Invalid polygon"/>
      <a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill>
        <pic:spPr><a:xfrm><a:ext cx="127000" cy="127000"/></a:xfrm></pic:spPr>
      </pic:pic></a:graphicData></a:graphic>
    </wp:anchor></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`;
  const rels = '<Relationships><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image.png"/></Relationships>';
  const model = readDocx(makeZip({ "word/document.xml": xml, "word/_rels/document.xml.rels": rels, "media/image.png": png }));
  const floating = model.blocks.find((block) => block.t === "float");
  assert.ok(floating);
  assert.equal(floating.spec.polygon, undefined);
  assert.ok(model.warnings.some((message) => message.includes("wrapPolygon válido")));
});
