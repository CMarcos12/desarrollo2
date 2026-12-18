/**
 * Lectura de cabecera JPEG y decodificador JPEG (baseline y progresivo, Huffman, 8 bits)
 * escrito desde cero. Se usa solo cuando hay que convertir de espacio de color (RGB↔CMYK);
 * si no, el JPEG se incrusta tal cual (DCTDecode).
 */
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
/**
 * Comprueba que el flujo JPEG contiene un marcador EOI real después de sus
 * datos de imagen. jpegInfo valida la cabecera, pero los JPEG conservados como
 * DCTDecode no pasan por el decodificador; sin este control un stream truncado
 * podía llegar intacto al PDF.
 */
export declare function validateJpegEnd(buf: Buffer): void;
export declare function jpegInfo(buf: Buffer): JpegInfo;
export interface DecodedJpeg {
    width: number;
    height: number;
    /** 1 = gris, 3 = RGB, 4 = CMYK (0 = sin tinta) */
    components: 1 | 3 | 4;
    data: Uint8Array;
}
export declare function decodeJpeg(buf: Buffer): DecodedJpeg;
