export interface JpegInfo {
    width: number;
    height: number;
    components: number;
    bits: number;
    progressive: boolean;
    adobe: boolean;
    adobeTransform: number;
    /** Perfil ICC incrustado (APP2), si lo hay. */
    icc: Buffer | null;
    /** Resolución en ppp (JFIF), si consta. */
    dpi: number | null;
}
export declare function isJpeg(b: Buffer): boolean;
export declare function jpegInfo(buf: Buffer): JpegInfo;
export interface DecodedJpeg {
    width: number;
    height: number;
    /** 1 = gris, 3 = RGB, 4 = CMYK (0 = sin tinta) */
    components: 1 | 3 | 4;
    data: Uint8Array;
}
export declare function decodeJpeg(buf: Buffer): DecodedJpeg;
