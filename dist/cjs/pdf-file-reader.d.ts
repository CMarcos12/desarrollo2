import { type ParsedPdfObject, type PdfReference, type PdfValue } from "./pdf-reader.js";
import { type PdfXrefSection } from "./pdf-xref.js";
/**
 * Lector de archivos PDF con tabla xref clásica.
 * Resuelve objetos indirectos que no sean streams; los streams y xref streams
 * requieren el siguiente nivel del lector y se rechazan explícitamente.
 */
export declare class PdfClassicReader {
    private readonly source;
    readonly xref: PdfXrefSection;
    private readonly cache;
    constructor(source: string);
    getObject(reference: number | PdfReference): ParsedPdfObject;
    resolve(value: PdfValue): PdfValue;
    getRootObject(): ParsedPdfObject;
}
