import { TtfFont } from "./ttf.cjs";
export type ScriptKey = "latin" | "greek" | "cyrillic" | "arabic" | "hebrew" | "devanagari" | "bengali" | "tamil" | "thai" | "han" | "kana" | "hangul" | "common";
export declare function scriptOf(ch: string): ScriptKey;
export interface ShapeOptions {
    script: ScriptKey;
    rtl: boolean;
    /** Etiqueta OpenType de idioma, p. ej. "URD ", "FAR ", "TRK ". */
    lang?: string;
    /** Características a desactivar, p. ej. ["liga"]. */
    disable?: string[];
}
export interface OutGlyph {
    gid: number;
    /** Código que se escribe en el PDF (GID, o CID en CFF CID-keyed). */
    code: number;
    cluster: number;
    text: string;
    xAdv: number;
    xOff: number;
    yOff: number;
}
export declare function shapeRun(font: TtfFont, chars: string[], o: ShapeOptions): OutGlyph[];
/** Ancho de un texto ya modelado, en unidades de fuente. */
export declare function runWidth(gl: OutGlyph[]): number;
