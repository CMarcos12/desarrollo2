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
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const filename = Buffer.from(name, "utf8");
    const data = Buffer.from(value, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30 + filename.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    filename.copy(local, 30);
    localParts.push(local, data);

    const central = Buffer.alloc(46 + filename.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(filename.length, 28);
    filename.copy(central, 46);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central);
    offset += local.length + data.length;
  }
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, central, end]);
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const paragraph = (text) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

test("fragmenta filas DOCX de varias celdas y repite cabeceras sin perder el avance", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const repeatedHeader = "CABECERA_UNICA";
  const longText = Array.from({ length: 180 }, (_, index) => `segmento${String(index).padStart(4, "0")} `).join("");
  const document = `<?xml version="1.0" encoding="UTF-8"?>
  <w:document xmlns:w="${W}"><w:body>
    <w:tbl>
      <w:tblPr><w:tblW w:w="5000" w:type="dxa"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid>
      <w:tr><w:trPr><w:tblHeader/></w:trPr>
        <w:tc>${paragraph(repeatedHeader)}</w:tc><w:tc>${paragraph("COLUMNA_B")}</w:tc>
      </w:tr>
      <w:tr>
        <w:tc>${paragraph(longText)}</w:tc><w:tc>${paragraph("CELDA_CORTA")}</w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr><w:pgSz w:w="3600" w:h="3600"/><w:pgMar w:top="200" w:right="200" w:bottom="200" w:left="200"/></w:sectPr>
  </w:body></w:document>`;
  const data = makeStoredZip({ "word/document.xml": document });
  const result = convertDocx(data, { fonts: { regular: font } });
  const pages = result.doc.pages;

  assert.ok(pages.length >= 3, `la fila debe continuar en varias páginas; páginas obtenidas: ${pages.length}`);
  const headerOps = pages[0].ops.filter((op) => op.includes("TJ"));
  const repeatedHeaderOp = headerOps.find((op) => op.length > 20);
  assert.ok(repeatedHeaderOp, "la fila de cabecera debe generar una operación de texto");
  for (let page = 1; page < pages.length; page++) {
    assert.ok(
      pages[page].ops.includes(repeatedHeaderOp),
      `la cabecera debe repetirse en la página de continuación ${page + 1}`,
    );
  }
  assert.doesNotThrow(() => result.doc.toBuffer());
});

test("valida los valores OOXML de vMerge y no acepta continuaciones desconocidas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const makeDocument = (mergeRows) => {
    const rows = mergeRows.map((value, index) => {
      const merge = value === null ? "" : `<w:vMerge${value === "" ? "" : ` w:val="${value}"`}/>`;
      return `<w:tr><w:tc><w:tcPr>${merge}</w:tcPr>${paragraph(`fila_${index}`)}</w:tc></w:tr>`;
    }).join("");
    return `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="${W}"><w:body><w:tbl>
      <w:tblGrid><w:gridCol w:w="5000"/></w:tblGrid>${rows}
    </w:tbl><w:sectPr/></w:body></w:document>`;
  };
  const convert = (values) => convertDocx(makeStoredZip({
    "word/document.xml": makeDocument(values),
  }), { fonts: { regular: font } });

  const invalid = convert(["restart", "unexpected", "continue"]);
  assert.ok(
    invalid.warnings.some((warning) => warning.includes("w:vMerge contiene el valor no válido")),
    "un valor desconocido de w:vMerge debe producir una advertencia",
  );
  assert.ok(
    invalid.warnings.some((warning) => warning.includes("w:vMerge de continuación no tiene una celda de origen")),
    "una continuación posterior no debe reactivar una combinación interrumpida por un valor inválido",
  );

  const valid = convert(["restart", "continue", ""]);
  assert.equal(
    valid.warnings.some((warning) => warning.includes("w:vMerge")),
    false,
    "restart, continue y el valor omitido (continue predeterminado) deben aceptarse",
  );
  assert.doesNotThrow(() => invalid.doc.toBuffer());
  assert.doesNotThrow(() => valid.doc.toBuffer());
});


test("fragmenta filas DOCX extensas con cursores sin perder líneas ni atascar la paginación", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const lineCount = 1800;
  const lines = Array.from({ length: lineCount }, (_, index) =>
    `LINEA-MARCADOR-${String(index + 1).padStart(5, "0")}`,
  );
  const runs = lines.map((line, index) =>
    `<w:t>${line}</w:t>${index + 1 < lineCount ? "<w:br/>" : ""}`,
  ).join("");
  const paragraphWithManyLines = `<w:p><w:pPr><w:spacing w:line="240" w:lineRule="exact"/></w:pPr><w:r>${runs}</w:r></w:p>`;
  const document = `<w:document xmlns:w="${W}"><w:body>
    <w:tbl><w:tblGrid><w:gridCol w:w="5000"/></w:tblGrid>
      <w:tr><w:tc>${paragraphWithManyLines}</w:tc></w:tr>
    </w:tbl>
    <w:sectPr><w:pgSz w:w="3600" w:h="3600"/><w:pgMar w:top="200" w:right="200" w:bottom="200" w:left="200"/></w:sectPr>
  </w:body></w:document>`;
  const result = convertDocx(makeStoredZip({ "word/document.xml": document }), { fonts: { regular: font } });
  assert.ok(result.doc.pageCount >= 60, `se esperaban al menos 60 páginas; obtenidas: ${result.doc.pageCount}`);
  assert.equal(result.warnings.length, 0, "la fragmentación de una fila larga válida no debe generar advertencias");
  const pdf = result.doc.toBuffer();
  assert.ok(pdf.length > 20_000, "el PDF multipágina debe conservar contenido y estructura");
  assert.match(pdf.toString("latin1"), /\/Type \/Pages/);
});


test("conserva texto y formato al fragmentar una fila con dos celdas extensas y cabecera repetida", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const leftWords = Array.from({ length: 260 }, (_, i) => `izquierda_${String(i).padStart(3, "0")}`).join(" ");
  const rightWords = Array.from({ length: 215 }, (_, i) => `derecha_${String(i).padStart(3, "0")}`).join(" ");
  const richParagraph = (value, emphasis) => `<w:p><w:r><w:rPr><w:${emphasis}/></w:rPr><w:t xml:space="preserve">${value}</w:t></w:r></w:p>`;
  const document = `<?xml version="1.0" encoding="UTF-8"?>
  <w:document xmlns:w="${W}"><w:body>
    <w:tbl>
      <w:tblPr><w:tblW w:w="5000" w:type="dxa"/></w:tblPr>
      <w:tblGrid><w:gridCol w:w="2500"/><w:gridCol w:w="2500"/></w:tblGrid>
      <w:tr><w:trPr><w:tblHeader/></w:trPr>
        <w:tc>${paragraph("CABECERA_DOBLE_CELDA")}</w:tc><w:tc>${paragraph("COLUMNA_DERECHA")}</w:tc>
      </w:tr>
      <w:tr>
        <w:tc>${richParagraph(leftWords, "b")}${paragraph("MARCADOR_FINAL_IZQUIERDA")}</w:tc>
        <w:tc>${richParagraph(rightWords, "i")}${paragraph("MARCADOR_FINAL_DERECHA")}</w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr><w:pgSz w:w="3600" w:h="3600"/><w:pgMar w:top="200" w:right="200" w:bottom="200" w:left="200"/></w:sectPr>
  </w:body></w:document>`;
  const result = convertDocx(makeStoredZip({ "word/document.xml": document }), { fonts: { regular: font, bold: font, italic: font } });
  assert.ok(result.doc.pageCount >= 4, `las dos celdas deben exigir varias continuaciones; páginas: ${result.doc.pageCount}`);
  const dir = mkdtempSync(join(tmpdir(), "miconversor-docx-multicelda-"));
  try {
    const pdfPath = join(dir, "multicelda.pdf");
    writeFileSync(pdfPath, result.doc.toBuffer());
    const extracted = execFileSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
    const rawExtracted = execFileSync("pdftotext", ["-raw", pdfPath, "-"], { encoding: "utf8" });
    // Poppler puede insertar saltos de línea dentro de una palabra que excede
    // el ancho de la celda. Se normalizan los espacios para comprobar el flujo
    // de caracteres sin confundir el ajuste visual con pérdida de contenido.
    const normalized = extracted.replace(/\s+/g, "");
    const rawNormalized = rawExtracted.replace(/\s+/g, "");
    const rawLeftWordCount = (rawNormalized.match(/izquierda_\d{3}/g) ?? []).length;
    const rawRightWordCount = (rawNormalized.match(/derecha_\d{3}/g) ?? []).length;
    const leftWordCount = (normalized.match(/izquierda_\d{3}/g) ?? []).length;
    const rightWordCount = (normalized.match(/derecha_\d{3}/g) ?? []).length;
    const plainDocument = document.replace(/<w:rPr><w:b\\/><\\/w:rPr>/g, "").replace(/<w:rPr><w:i\\/><\\/w:rPr>/g, "");
    const plainResult = convertDocx(makeStoredZip({ "word/document.xml": plainDocument }), { fonts: { regular: font } });
    const plainPdfPath = join(dir, "multicelda-sin-formato.pdf");
    writeFileSync(plainPdfPath, plainResult.doc.toBuffer());
    const plainExtracted = execFileSync("pdftotext", [plainPdfPath, "-"], { encoding: "utf8" });
    const plainNormalized = plainExtracted.replace(/\\s+/g, "");
    const plainLeftWordCount = (plainNormalized.match(/izquierda_\\d{3}/g) ?? []).length;
    const plainRightWordCount = (plainNormalized.match(/derecha_\\d{3}/g) ?? []).length;
    const missingLeft = Array.from({ length: 260 }, (_, i) => i).filter((i) => !normalized.includes(`izquierda_${String(i).padStart(3, "0")}`));
    const missingRight = Array.from({ length: 215 }, (_, i) => i).filter((i) => !normalized.includes(`derecha_${String(i).padStart(3, "0")}`));
    assert.equal(leftWordCount, 260,
      `la primera celda debe conservar sus 260 palabras; páginas=${result.doc.pageCount}, extracción normal=${leftWordCount}/260, -raw=${rawLeftWordCount}/260, derecha normal=${rightWordCount}/215, derecha -raw=${rawRightWordCount}/215, sin formato=${plainLeftWordCount}/260 y ${plainRightWordCount}/215, faltantes izq=${missingLeft.slice(0, 80).join(",")}, faltantes der=${missingRight.slice(0, 80).join(",")}, último izquierda_259 normal=${normalized.includes("izquierda_259")}, raw=${rawNormalized.includes("izquierda_259")}, texto final normal=${extracted.slice(-900)}, texto final raw=${rawExtracted.slice(-900)}`);
    assert.equal(rightWordCount, 215,
      `la segunda celda debe conservar sus 215 palabras; se extrajeron ${rightWordCount}`);
    assert.ok(normalized.includes("MARCADOR_FINAL_IZQUIERDA"),
      "no debe perderse el marcador final de la primera celda");
    assert.ok(normalized.includes("MARCADOR_FINAL_DERECHA"),
      "no debe perderse el final de la segunda celda");
    assert.equal((normalized.match(/CABECERA_DOBLE_CELDA/g) ?? []).length, result.doc.pageCount,
      "la cabecera debe repetirse exactamente una vez por página");
    assert.ok(normalized.includes("izquierda_000") && normalized.includes("izquierda_259"),
      "debe conservarse el rango completo de texto de la primera celda");
    assert.ok(normalized.includes("derecha_000") && normalized.includes("derecha_214"),
      "debe conservarse el rango completo de texto de la segunda celda");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
