/**
 * Motor de diseño tipográfico OpenType (GSUB / GPOS / GDEF) escrito desde cero.
 * Soporta sustituciones simples, múltiples, alternativas, ligaduras, contextuales y
 * encadenadas; posicionamiento simple, de pares (kerning), marca-base, marca-ligadura,
 * marca-marca y contextual.
 */
export interface Glyph {
    gid: number;
    cluster: number;
    /** Texto lógico que representa este glifo (para ToUnicode / ActualText). */
    text: string;
    mask: number;
    xAdv: number;
    yAdv: number;
    xOff: number;
    yOff: number;
    /** Adjunto GPOS: índice del glifo base y desplazamiento de anclaje (unidades de fuente). */
    attachTo: number;
    adx: number;
    ady: number;
    ligId: number;
    ligComp: number;
    /** Carácter ignorable por defecto (ZWJ, ZWNJ…): se salta al emparejar contextos. */
    ignorable: boolean;
    syl?: number;
    ipos?: number;
    isBase?: boolean;
    isReph?: boolean;
    hide?: boolean;
    rephGid?: number;
}
export declare function newGlyph(gid: number, cluster: number, text: string, mask?: number): Glyph;
type CovMap = Map<number, number>;
export declare class Gdef {
    readonly b: Buffer;
    private readonly cache;
    private classes;
    private markAttach;
    private markSets;
    constructor(b: Buffer, cache: LayoutCache);
    glyphClass(gid: number): number;
    markAttachClass(gid: number): number;
    inMarkSet(set: number, gid: number): boolean;
    get hasClasses(): boolean;
}
export declare class LayoutCache {
    private cov;
    private cls;
    coverage(b: Buffer, o: number): CovMap;
    classDef(b: Buffer, o: number): Map<number, number>;
}
interface LookupRec {
    type: number;
    flag: number;
    markSet: number;
    subs: number[];
}
/** Tabla GSUB o GPOS: listas de escrituras, características y lookups. */
export declare class LayoutTable {
    readonly b: Buffer;
    private scriptList;
    private featureList;
    private lookupList;
    private lookups;
    constructor(b: Buffer);
    get lookupCount(): number;
    /** Devuelve, para cada etiqueta de característica pedida, los lookups habilitados. */
    featureLookups(scripts: string[], lang: string | null, tags: string[]): Map<string, number[]>;
    lookup(i: number): LookupRec;
    isGsub: boolean;
}
export declare class OtEngine {
    readonly table: LayoutTable;
    readonly kind: "GSUB" | "GPOS";
    readonly gdef: Gdef | null;
    readonly cache: LayoutCache;
    readonly advance: (gid: number) => number;
    constructor(table: LayoutTable, kind: "GSUB" | "GPOS", gdef: Gdef | null, cache: LayoutCache, advance: (gid: number) => number);
    private skip;
    private next;
    private prev;
    apply(gl: Glyph[], li: number, mask: number): void;
    /** Aplica un lookup solo en la posición dada (para lookups anidados). Devuelve el nuevo índice siguiente o -1. */
    private applyAt;
    private trySub;
    private gsubSub;
    private reverseChain;
    private contextual;
    private readValue;
    private vsize;
    private addValue;
    private anchor;
    private gposSub;
}
export {};
