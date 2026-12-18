import { type ParsedPdfObject, type PdfReference, type PdfValue } from "./pdf-reader.js";
import { type PdfXrefSection } from "./pdf-xref.js";
/**
 * Lector PDF propio con tablas xref clásicas y xref streams.
 * Resuelve objetos indirectos, incluidos los comprimidos en /ObjStm, y decodifica
 * filtros de streams implementados. Los formatos no soportados se rechazan.
 */
export declare class PdfClassicReader {
    private readonly source;
    readonly xref: PdfXrefSection;
    private readonly cache;
    private readonly loading;
    constructor(source: string);
    getObject(reference: number | PdfReference): ParsedPdfObject;
    private getCompressedObject;
    private resolveStreamLength;
    /** Devuelve los bytes de un stream; FlateDecode se expande con límite de memoria. */
    getStream(reference: number | PdfReference, maxDecodedBytes?: number): Buffer;
    resolve(value: PdfValue): PdfValue;
    getRootObject(): ParsedPdfObject;
}
