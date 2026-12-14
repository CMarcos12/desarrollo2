/**
 * Diseño de párrafos multilingüe: segmentación, selección de fuente, shaping,
 * corte de líneas y reordenamiento bidireccional.
 */
import { TtfFont } from "./ttf.js";
import { OutGlyph, ScriptKey } from "./shape.js";
import type { Color } from "./color.js";
export type FontKey = "regular" | "bold" | "italic" | "bolditalic";
export interface Style {
    font: FontKey;
    size: number;
    color: Color;
    underline?: boolean;
    strike?: boolean;
    /** Desplazamiento de línea base en puntos (superíndice > 0, subíndice < 0). */
    shift?: number;
    /** Código de idioma BCP-47 ("ar", "ur", "hi", "ja"…). */
    lang?: string;
    /** Familia de fuente pedida (latina, asiática oriental, escrituras complejas). */
    family?: string;
    familyEa?: string;
    familyCs?: string;
    /** Color de fondo del texto (resaltado). */
    bg?: Color;
    /** Destino URI o referencia interna de un enlace asociado al fragmento. */
    href?: string;
    /** Nombre de destino PDF registrado en el primer token del fragmento. */
    anchor?: string;
}
export interface Span {
    text: string;
    style: Style;
}
export interface ResolvedFont {
    ttf: TtfFont;
    fauxBold: boolean;
    fauxItalic: boolean;
}
export interface FontProvider {
    pick(cp: number, key: FontKey, lang?: string, family?: string): ResolvedFont;
}
export interface Token {
    glyphs: OutGlyph[];
    rf: ResolvedFont;
    style: Style;
    /** Ancho en puntos. */
    width: number;
    level: number;
    kind: "word" | "space" | "tab" | "break";
    text: string;
    script: ScriptKey;
    /** Espacio final colgante (no cuenta para alinear). */
    hang?: boolean;
    /** Carácter de relleno de una tabulación (puntos, guiones…). */
    leader?: string;
}
export interface Line {
    tokens: Token[];
    /** Ancho visible (sin espacios finales). */
    width: number;
    trailing: number;
    ascent: number;
    descent: number;
    height: number;
    rtl: boolean;
    last: boolean;
    /** El espacio extra de interlineado va encima del texto (Word). */
    natural?: boolean;
}
export interface LayoutOptions {
    width: number;
    rtl?: boolean;
    /** Multiplicador de interlineado. */
    lineHeight?: number;
    tabSize?: number;
    /** Sangría adicional de la primera línea (puede ser negativa = sangría francesa). */
    firstLine?: number;
    lineExact?: number;
    lineAtLeast?: number;
    /** El interlineado se mide sobre la altura natural de la fuente (como Word): 1 = sencillo. */
    natural?: boolean;
    /** Tabulaciones personalizadas (posición en pt desde el margen izquierdo del texto). */
    tabs?: {
        pos: number;
        align: "left" | "center" | "right" | "decimal";
        leader?: string;
    }[];
}
export interface LazyLayout {
    next(width: number, origin?: number): Line | null;
    readonly done: boolean;
    readonly rtl: boolean;
}
/** Prepara el párrafo; las líneas se piden de una en una con el ancho disponible en cada altura. */
export declare function prepareLayout(spans: Span[], fp: FontProvider, o: LayoutOptions): LazyLayout;
export declare function layoutParagraph(spans: Span[], fp: FontProvider, o: LayoutOptions): Line[];
