import pdf = require("mi-conversor-pdf");
const document = new pdf.PdfDocument();
const bytes: Buffer = document.toBuffer();
if (bytes.byteLength === 0) throw new Error("Expected a PDF buffer");
