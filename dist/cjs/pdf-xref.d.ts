import { type PdfDictionary } from "./pdf-reader.js";
export interface PdfXrefEntry {
    readonly object: number;
    readonly generation: number;
    readonly offset: number;
    readonly inUse: boolean;
    readonly objectStream?: number;
    readonly objectIndex?: number;
}
export interface PdfXrefSection {
    readonly entries: ReadonlyMap<number, PdfXrefEntry>;
    readonly trailer: PdfDictionary;
    readonly offset: number;
}
/** Encuentra el último startxref y devuelve el offset de la sección xref. */
export declare function findPdfStartXref(data: string): number;
/**
 * Lee una tabla xref clásica (no xref stream) en el offset indicado.
 * Valida offsets, generaciones, estados y que las entradas activas apunten
 * a la cabecera del objeto indirecto correspondiente.
 */
export declare function parseClassicPdfXref(data: string, offset: number): PdfXrefSection;
/** Resuelve la tabla xref clásica indicada por el último startxref del archivo. */
export declare function readClassicPdfXref(data: string): PdfXrefSection;
/** Analiza un objeto stream /Type /XRef y sus entradas binarias /W e /Index. */
export declare function parsePdfXrefStream(data: string, offset: number): PdfXrefSection;
/**
 * Lee la cadena xref activa. Las entradas de la revisión más reciente prevalecen;
 * /XRefStm complementa su tabla clásica y /Prev incorpora revisiones anteriores.
 */
export declare function readPdfXref(data: string): PdfXrefSection;
