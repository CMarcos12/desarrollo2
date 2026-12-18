import type { Intent } from "./icc-profile.js";
export interface DecodedImage {
    width: number;
    height: number;
    /** 1 = gris, 3 = RGB (8 bits por canal, entrelazado) */
    channels: 1 | 3;
    data: Uint8Array;
    alpha: Uint8Array | null;
    /** Intent ICC de la imagen, si el formato lo declara explícitamente. */
    renderingIntent?: Intent;
    /** Perfil ICC incrustado, si lo hay. */
    icc?: Buffer | null;
    /** Resolución en ppp, si consta. */
    dpi?: number | null;
    /** Metadatos de color incompletos que no pudieron convertirse en un perfil ICC. */
    colorWarning?: string;
}
export declare function isPng(b: Buffer): boolean;
/** Datos mínimos de un PNG sin decodificarlo (dimensiones, ICC, ppp). */
export declare function pngInfo(buf: Buffer): {
    width: number;
    height: number;
    icc: Buffer | null;
    dpi: number | null;
    renderingIntent?: Intent;
    colorWarning?: string;
};
export declare function decodePng(buf: Buffer): DecodedImage;
