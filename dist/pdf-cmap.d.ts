/**
 * Parser acotado de CMaps /ToUnicode PDF.
 *
 * Implementa codespace ranges, bfchar y bfrange (incluidas listas de destinos).
 * No interpreta operadores PostScript ni depende de un motor externo.
 */
export interface PdfCMapOptions {
    readonly maxInputBytes?: number;
    readonly maxEntries?: number;
    /** CMap base declarado mediante /UseCMap en el diccionario del stream. */
    readonly baseCMap?: PdfToUnicodeCMap;
}
export interface PdfCMapCodeSpaceRange {
    readonly start: string;
    readonly end: string;
}
export interface PdfToUnicodeCMap {
    readonly mappings: ReadonlyMap<string, string>;
    readonly codeSpaceRanges: readonly PdfCMapCodeSpaceRange[];
    decode(data: Buffer): string;
}
export interface PdfCidCMap {
    readonly mappings: ReadonlyMap<string, number>;
    readonly codeSpaceRanges: readonly PdfCMapCodeSpaceRange[];
    decode(data: Buffer): number[];
}
/**
 * Analiza CMaps de codificación CID (begincidchar/begincidrange).
 * No ejecuta PostScript ni resuelve nombres CMap predefinidos.
 */
export declare function parsePdfCidCMap(input: Buffer | string, options?: {
    maxInputBytes?: number;
    maxEntries?: number;
    baseCMap?: PdfCidCMap;
}): PdfCidCMap;
export declare function parsePdfToUnicodeCMap(input: Buffer | string, options?: PdfCMapOptions): PdfToUnicodeCMap;
