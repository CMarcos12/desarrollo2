"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfClassicReader = void 0;
const pdf_reader_js_1 = require("./pdf-reader.js");
const pdf_xref_js_1 = require("./pdf-xref.js");
/**
 * Lector de archivos PDF con tabla xref clásica.
 * Resuelve objetos indirectos que no sean streams; los streams y xref streams
 * requieren el siguiente nivel del lector y se rechazan explícitamente.
 */
class PdfClassicReader {
    source;
    xref;
    cache = new Map();
    constructor(source) {
        this.source = source;
        this.xref = (0, pdf_xref_js_1.readClassicPdfXref)(source);
    }
    getObject(reference) {
        const object = typeof reference === "number" ? reference : reference.object;
        const requestedGeneration = typeof reference === "number" ? undefined : reference.generation;
        if (!Number.isSafeInteger(object) || object < 1) {
            throw new RangeError("El número de objeto PDF debe ser un entero positivo");
        }
        const entry = this.xref.entries.get(object);
        if (!entry || !entry.inUse)
            throw new Error(`El objeto PDF ${object} no tiene una entrada xref activa`);
        if (requestedGeneration !== undefined && requestedGeneration !== entry.generation) {
            throw new Error(`Generación incorrecta para el objeto PDF ${object}: se solicitó ${requestedGeneration}, existe ${entry.generation}`);
        }
        const cached = this.cache.get(object);
        if (cached)
            return cached;
        const parsed = (0, pdf_reader_js_1.parsePdfIndirectObject)(this.source.slice(entry.offset));
        if (parsed.object !== object || parsed.generation !== entry.generation) {
            throw new Error(`La cabecera del objeto PDF ${object} no coincide con la tabla xref`);
        }
        this.cache.set(object, parsed);
        return parsed;
    }
    resolve(value) {
        if (value !== null && typeof value === "object" && !Array.isArray(value) &&
            "type" in value && value.type === "reference") {
            return this.getObject(value).value;
        }
        return value;
    }
    getRootObject() {
        const root = this.xref.trailer.entries.get("Root");
        if (root === undefined || root === null || typeof root !== "object" ||
            Array.isArray(root) || !("type" in root) || root.type !== "reference") {
            throw new Error("El trailer PDF no contiene una referencia /Root válida");
        }
        return this.getObject(root);
    }
}
exports.PdfClassicReader = PdfClassicReader;
