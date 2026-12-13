import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PdfDocument } from "../dist/index.js";

test("divide una fila de tabla muy alta entre páginas y repite la cabecera", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({
    pageSize: [180, 160],
    margin: 10,
    fonts: { regular: font },
  });

  doc.table({
    headers: ["CABECERAUNICA"],
    rows: [["contenido de celda ".repeat(240)]],
    columnWidths: [1],
    fontSize: 10,
    padding: 3,
    repeatHeader: true,
  });

  assert.ok(doc.pages.length >= 4, `se esperaban varias páginas, se obtuvieron ${doc.pages.length}`);
  const headerOp = doc.pages[0].ops.find((op) => op.includes("TJ"));
  assert.ok(headerOp, "la cabecera debe generar texto");
  const headerGlyphs = headerOp.match(/\[(.*?)\]\s*TJ/)?.[1];
  assert.ok(headerGlyphs, "la cabecera debe contener una secuencia de glifos");
  assert.ok(
    doc.pages.slice(1).every((page) => page.ops.some((op) => op.includes(headerGlyphs))),
    "el contenido textual de la cabecera debe repetirse en cada página de continuación",
  );
  const pdf = doc.toBuffer();
  assert.equal(pdf.toString("latin1").split("/Type /Page /Parent").length - 1, doc.pages.length);

  const blank = new PdfDocument({ pageSize: [180, 160], margin: 10, fonts: { regular: font } });
  blank.spacer(135);
  blank.table({ rows: [[""]], padding: 4 });
  assert.equal(blank.pages.length, 2, "una fila vacía también debe pasar a la página siguiente si no cabe");
});


test("alinea verticalmente el contenido de cada columna y valida opciones inválidas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstTextY = (valign) => {
    const doc = new PdfDocument({ pageSize: [240, 180], margin: 10, fonts: { regular: font } });
    doc.table({
      rows: [["CELDA", "texto largo ".repeat(18)]],
      columnWidths: [1, 1],
      width: 200,
      fontSize: 10,
      padding: 4,
      valign: [valign, "top"],
    });
    const op = doc.pages[0].ops.find((item) => /Tm/.test(item));
    assert.ok(op, "la celda debe generar una operación de texto");
    const match = /1 0 [\d.-]+ 1 [\d.-]+ ([\d.-]+) Tm/.exec(op);
    assert.ok(match, "la operación debe incluir la coordenada vertical del texto");
    const y = Number(match[1]);
    assert.ok(Number.isFinite(y), `coordenada vertical inválida para ${valign}: ${match[1]}`);
    return y;
  };
  const top = firstTextY("top");
  const center = firstTextY("center");
  const bottom = firstTextY("bottom");
  assert.ok(Math.abs(center - top) > 5, "center debe desplazar el texto respecto de top");
  assert.ok(Math.abs(bottom - center) > 5, "bottom debe desplazar el texto respecto de center");
  assert.ok(Math.abs(bottom - top) > 10, "bottom debe usar el espacio libre inferior de la celda");

  const doc = new PdfDocument({ pageSize: [240, 180], margin: 10, fonts: { regular: font } });
  assert.throws(() => doc.table({ rows: [["a", "b"]], valign: ["middle"] }), /valign debe contener valores top, center o bottom/);
  assert.throws(() => doc.table({ rows: [["a", "b"]], valign: ["top", "bottom", "center"] }), /no superar el número de columnas/);
});


test("keepRows traslada completa una fila que cabe en página nueva", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const make = (keepRows) => {
    const doc = new PdfDocument({ pageSize: [180, 160], margin: 10, fonts: { regular: font } });
    doc.spacer(115);
    doc.table({
      rows: [["FILA_CONSERVADA ".repeat(8)]],
      columnWidths: [1],
      fontSize: 10,
      padding: 4,
      keepRows,
    });
    return doc;
  };
  const split = make(false);
  const kept = make(true);
  assert.ok(split.pages[0].ops.some((op) => op.includes("TJ")), "sin keepRows se permite usar el espacio restante");
  assert.equal(kept.pages.length, 2, "la fila completa cabe en la página siguiente");
  assert.ok(!kept.pages[0].ops.some((op) => op.includes("TJ")), "keepRows no debe dejar parte de la fila al pie de página");
  assert.ok(kept.pages[1].ops.some((op) => op.includes("TJ")), "la fila debe aparecer en la página nueva");
});


test("permite formato visual independiente por celda en tablas nativas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({ pageSize: [240, 180], margin: 10, fonts: { regular: font } });
  doc.table({
    rows: [[
      { text: "DESTACADA", fill: "#ff0000", color: "#0000ff", bold: true, align: "center", valign: "center" },
      { text: "NORMAL", fill: "#00ff00", align: "right", valign: "bottom" },
    ]],
    columnWidths: [1, 1],
    width: 200,
    fontSize: 10,
    padding: 5,
  });
  const ops = doc.pages[0].ops.join("\\n");
  assert.match(ops, /1 0 0 rg/, "debe dibujar el relleno rojo de la primera celda");
  assert.match(ops, /0 1 0 rg/, "debe dibujar el relleno verde de la segunda celda");
  assert.match(ops, /0 0 1 rg/, "debe aplicar el color azul del texto");
  assert.doesNotThrow(() => doc.toBuffer());

  assert.throws(
    () => new PdfDocument({ fonts: { regular: font } }).table({ rows: [[{ text: "x", bold: "yes" }]] }),
    /TableCell válidos/,
  );
  assert.throws(
    () => new PdfDocument({ fonts: { regular: font } }).table({ rows: [[{ text: "x", valign: "middle" }]] }),
    /TableCell válidos/,
  );
});


test("admite celdas combinadas horizontalmente en tablas nativas", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({ pageSize: [260, 180], margin: 10, fonts: { regular: font } });
  doc.table({
    rows: [[
      { text: "ENCABEZADO COMBINADO", colSpan: 2, fill: "#eeeeee", bold: true, align: "center" },
      "TERCERA",
    ], ["A", "B", "C"]],
    columnWidths: [1, 1, 1],
    width: 225,
    padding: 4,
  });
  const rects = doc.pages[0].ops.filter((op) => op.includes(" re"));
  assert.equal(rects.length, 5, "dos celdas en la primera fila y tres en la segunda");
  assert.doesNotThrow(() => doc.toBuffer());

  assert.throws(
    () => new PdfDocument({ fonts: { regular: font } }).table({ rows: [[{ text: "x", colSpan: 0 }]] }),
    /TableCell válidos/,
  );
});


test("admite encabezados combinados y descriptores TableCell", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({ pageSize: [260, 180], margin: 10, fonts: { regular: font } });
  doc.table({
    headers: [{ text: "GRUPO A", colSpan: 2, fill: "#dddddd", color: "#0000ff", align: "center" }, "GRUPO B"],
    rows: [["A1", "A2", "B1"]],
    columnWidths: [1, 1, 1],
    width: 225,
    padding: 4,
  });
  const rects = doc.pages[0].ops.filter((op) => op.includes(" re"));
  assert.equal(rects.length, 5, "dos celdas de cabecera y tres celdas de datos");
  const ops = doc.pages[0].ops.join("\\n");
  assert.match(ops, /0 0 1 rg/, "el color específico de texto de la cabecera debe prevalecer");
  assert.doesNotThrow(() => doc.toBuffer());
  assert.throws(
    () => new PdfDocument({ fonts: { regular: font } }).table({ headers: [{ text: "x", colSpan: 0 }], rows: [["y"]] }),
    /headers debe contener/,
  );
});


test("mantiene colSpan de encabezados al repetirlos en una tabla multipágina RTL", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const doc = new PdfDocument({ pageSize: [220, 125], margin: 10, fonts: { regular: font, bold: font } });
  doc.table({
    headers: [{ text: "معلومات مشتركة", colSpan: 2, fill: "#dddddd", bold: true }, "الحالة"],
    rows: Array.from({ length: 9 }, (_, i) => [`عنصر طويل ${i + 1}`, "قيمة", "مفتوح"]),
    columnWidths: [1, 1, 1],
    width: 195,
    fontSize: 9,
    padding: 3,
    rtl: true,
    repeatHeader: true,
  });
  assert.ok(doc.pages.length > 1, "la tabla debe continuar en más de una página");
  for (const page of doc.pages) {
    assert.ok(page.ops.some((op) => op.includes(" re")), "cada página debe contener celdas");
  }
  assert.doesNotThrow(() => doc.toBuffer());
});


test("permite tamaño de fuente independiente por celda y lo valida", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const make = (fontSize) => {
    const doc = new PdfDocument({ pageSize: [240, 180], margin: 10, fonts: { regular: font, bold: font } });
    doc.table({
      rows: [[{ text: "TEXTO", fontSize, fill: "#eeeeee" }, "normal"]],
      columnWidths: [1, 1],
      width: 200,
      fontSize: 10,
      padding: 4,
    });
    return doc;
  };
  const small = make(8);
  const large = make(20);
  const cellRectangle = (doc) => {
    const rect = doc.pages[0].ops.find((op) => / re/.test(op));
    assert.ok(rect, "la celda debe dibujar su fondo");
    return rect;
  };
  assert.notEqual(cellRectangle(large), cellRectangle(small), "la geometría de la celda debe adaptarse al tamaño de fuente");
  assert.doesNotThrow(() => large.toBuffer());
  assert.throws(() => make(0), /TableCell válidos/);
  assert.throws(() => make(Number.POSITIVE_INFINITY), /TableCell válidos/);
});

test("la alineación vertical por celda prevalece sobre la alineación de columna", () => {
  const font = readFileSync("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
  const firstTextY = (columnValign, cellValign) => {
    const doc = new PdfDocument({ pageSize: [240, 180], margin: 10, fonts: { regular: font } });
    doc.table({
      rows: [[
        cellValign === undefined ? "CELDA" : { text: "CELDA", valign: cellValign },
        "texto largo ".repeat(18),
      ]],
      columnWidths: [1, 1],
      width: 200,
      fontSize: 10,
      padding: 4,
      valign: [columnValign, "top"],
    });
    const op = doc.pages[0].ops.find((item) => /Tm/.test(item));
    assert.ok(op, "la celda debe generar una operación de texto");
    const match = /1 0 [\\d.-]+ 1 [\\d.-]+ ([\\d.-]+) Tm/.exec(op);
    assert.ok(match, "la operación debe incluir la coordenada vertical");
    const y = Number(match[1]);
    assert.ok(Number.isFinite(y), "la coordenada vertical debe ser finita");
    return y;
  };

  const columnTop = firstTextY("top");
  const columnBottom = firstTextY("bottom");
  const cellTopOverridesBottom = firstTextY("bottom", "top");

  assert.ok(Math.abs(columnBottom - columnTop) > 5, "la alineación bottom de columna debe desplazar el texto");
  assert.ok(
    Math.abs(cellTopOverridesBottom - columnTop) < 0.01,
    "valign: top de la celda debe prevalecer sobre valign: bottom de la columna",
  );
});
