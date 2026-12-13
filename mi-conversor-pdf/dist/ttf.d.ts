/**
 * Lector y subsetter de fuentes TrueType/OpenType escrito desde cero.
 * Admite contornos TrueType (glyf), OpenType CFF y colecciones TTC mediante índice.
 */
interface TableRec {
    offset: number;
    length: number;
}
export declare class TtfFont {
    readonly data: Buffer;
    readonly tables: Map<string, TableRec>;
    unitsPerEm: number;
    ascent: number;
    descent: number;
    capHeight: number;
    bbox: [number, number, number, number];
    italicAngle: number;
    isFixedPitch: boolean;
    numGlyphs: number;
    numHMetrics: number;
    /** Ascenso/descenso de línea (métricas Win de OS/2, como usa Word). */
    lineAscent: number;
    lineDescent: number;
    fsType: number;
    postScriptName: string;
    private locaLong;
    /** Tras `subset()`: glifo original → glifo nuevo. */
    lastSubsetMap: Map<number, number>;
    private lookup;
    private cache;
    /** true si los contornos son CFF (.otf) en lugar de glyf. */
    isCff: boolean;
    /** true si el CFF es CID-keyed (p. ej. Noto Sans CJK): los códigos del PDF son CID, no GID. */
    cffCidKeyed: boolean;
    private cff;
    constructor(data: Buffer, index?: number);
    private parseName;
    private parseCmap;
    /** Contenido crudo de una tabla (o null). */
    table(tag: string): Buffer | null;
    hasGlyph(cp: number): boolean;
    /** Código de carácter que se escribe en el PDF para un glifo (GID, o CID en CFF CID-keyed). */
    codeOf(gid: number): number;
    private parseCff;
    /** Tabla CFF con los glifos no usados vaciados (se mantienen los mismos números de glifo). */
    subsetCff(used: Set<number>): Buffer;
    glyphId(cp: number): number;
    advance(gid: number): number;
    textWidth(text: string, size: number): number;
    private readLoca;
    /**
     * Devuelve una fuente TrueType reducida que conserva los mismos números de glifo
     * (los no usados quedan vacíos). Así el PDF puede usar CIDToGIDMap /Identity.
     */
    subset(used: Set<number>): Buffer;
}
export {};
