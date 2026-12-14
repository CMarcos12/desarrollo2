export interface DecodedImage {
    width: number;
    height: number;
    /** 1 = gris, 3 = RGB (8 bits por canal, entrelazado) */
    channels: 1 | 3;
    data: Uint8Array;
    alpha: Uint8Array | null;
    /** Perfil ICC incrustado, si lo hay. */
    icc?: Buffer | null;
    /** Resolución en ppp, si consta. */
    dpi?: number | null;
}
export declare function isPng(b: Buffer): boolean;
export declare const MAX_DECODED_IMAGE_PIXELS = 20000000;
export declare function pngInfo(buf: Buffer): {
    width: number;
    height: number;
    icc: Buffer | null;
    dpi: number | null;
};
export declare function decodePng(buf: Buffer): DecodedImage;
