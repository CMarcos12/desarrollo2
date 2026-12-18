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
    private readonly loading;
    constructor(source: string);
    getObject(reference: number | PdfReference): ParsedPdfObject;
    private resolveStreamLength;
    /** Devuelve los bytes de un stream; FlateDecode se expande con límite de memoria. */
    getStream(reference: number | PdfReference, maxDecodedBytes?: number): Buffer;
    resolve(value: PdfValue): PdfValue;
    getRootObject(): ParsedPdfObject;
}
