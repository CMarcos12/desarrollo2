/**
 * Lector léxico y sintáctico incremental de valores PDF (ISO 32000).
 *
 * Este módulo analiza valores y objetos indirectos sin depender de motores
 * externos. No pretende todavía resolver tablas xref, filtros ni streams.
 */
export type PdfName = {
    readonly type: "name";
    readonly value: string;
};
export type PdfString = {
    readonly type: "string";
    readonly bytes: Buffer;
    readonly hex: boolean;
};
export type PdfReference = {
    readonly type: "reference";
    readonly object: number;
    readonly generation: number;
};
export type PdfDictionary = {
    readonly type: "dictionary";
    readonly entries: ReadonlyMap<string, PdfValue>;
};
export type PdfStream = {
    readonly type: "stream";
    readonly dictionary: PdfDictionary;
    readonly data: Buffer;
};
export type PdfValue = null | boolean | number | PdfName | PdfString | PdfReference | PdfValue[] | PdfDictionary | PdfStream;
export interface ParsedPdfObject {
    readonly object: number;
    readonly generation: number;
    readonly value: PdfValue;
    readonly endOffset: number;
}
/** Parser de valores PDF sobre una cadena Latin-1 (un carácter por byte). */
export declare class PdfValueParser {
    private readonly source;
    private readonly maxDepth;
    private position;
    private depth;
    constructor(source: string, maxDepth?: number);
    get offset(): number;
    parseCompleteValue(): PdfValue;
    private fail;
    private skipSpace;
    private isBoundary;
    private readWord;
    private enter;
    private leave;
    parseValue(): PdfValue;
    private readOptionalWord;
    private parseName;
    private parseLiteralString;
    private parseHexString;
    private parseArray;
    private parseDictionary;
    /** Analiza un objeto indirecto y deja el offset justo después de endobj. */
    parseIndirectObject(resolveLength?: (value: PdfValue) => number): ParsedPdfObject;
}
export declare function parsePdfValue(source: string, maxDepth?: number): PdfValue;
export declare function parsePdfIndirectObject(source: string, maxDepth?: number, resolveLength?: (value: PdfValue) => number): ParsedPdfObject;
