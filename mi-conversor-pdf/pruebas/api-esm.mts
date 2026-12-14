import { PdfDocument } from "mi-conversor-pdf";
const document = new PdfDocument();
const pdf: Buffer = document.toBuffer();
if (pdf.byteLength === 0) throw new Error("Expected a PDF buffer");
