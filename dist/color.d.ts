export type Color = string | [number, number, number] | {
    c: number;
    m: number;
    y: number;
    k: number;
};
export declare function toRgb(c: Color): [number, number, number];
/** Devuelve CMYK en rango 0-1. */
export declare function toCmyk(c: Color): [number, number, number, number];
/** Conversión simple RGB→CMYK de un buffer de píxeles (3 bytes/píxel → 4 bytes/píxel). */
export declare function rgbBytesToCmyk(rgb: Uint8Array): Uint8Array;
/** Conversión simple CMYK→RGB (4 bytes/píxel → 3 bytes/píxel). */
export declare function cmykBytesToRgb(cmyk: Uint8Array): Uint8Array;
