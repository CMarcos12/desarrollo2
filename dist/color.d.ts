export interface SpotColor {
    readonly kind: "spot";
    /** Nombre exacto del colorante (p. ej. "PANTONE 185 C"). */
    readonly name: string;
    /** Color alternativo CMYK 0-100 para visualización y fallback. */
    readonly alternate: {
        c: number;
        m: number;
        y: number;
        k: number;
    };
    /** Cobertura de tinta: 0 = sin tinta, 1 = sólido. */
    readonly tint: number;
    /** Si es true, el objeto activa sobreimpresión de relleno y trazo. */
    readonly overprint?: boolean;
}
export type Color = string | [number, number, number] | {
    c: number;
    m: number;
    y: number;
    k: number;
} | SpotColor | DeviceNColor;
export declare function isSpotColor(value: Color): value is SpotColor;
export declare function spotColor(name: string, alternate: {
    c: number;
    m: number;
    y: number;
    k: number;
}, tint?: number, options?: {
    overprint?: boolean;
}): SpotColor;
export interface DeviceNColor {
    readonly kind: "deviceN";
    readonly names: readonly string[];
    readonly alternates: readonly {
        c: number;
        m: number;
        y: number;
        k: number;
    }[];
    readonly tints: readonly number[];
    readonly overprint?: boolean;
}
export declare function isDeviceNColor(value: Color): value is DeviceNColor;
export declare function deviceNColor(names: string[], alternates: {
    c: number;
    m: number;
    y: number;
    k: number;
}[], tints: number[], options?: {
    overprint?: boolean;
}): DeviceNColor;
export declare function toRgb(c: Color): [number, number, number];
/** Devuelve CMYK en rango 0-1. */
export declare function toCmyk(c: Color): [number, number, number, number];
/** Conversión simple RGB→CMYK de un buffer de píxeles (3 bytes/píxel → 4 bytes/píxel). */
export declare function rgbBytesToCmyk(rgb: Uint8Array): Uint8Array;
/** Conversión simple CMYK→RGB (4 bytes/píxel → 3 bytes/píxel). */
export declare function cmykBytesToRgb(cmyk: Uint8Array): Uint8Array;
