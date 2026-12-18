import type { DecodedImage } from "./png.js";
export declare const isBmp: (b: Buffer) => boolean;
/** BMP sin compresión (1, 4, 8, 16, 24 y 32 bits) y bitfields RGB de 16/32 bits. */
export declare function decodeBmp(b: Buffer): DecodedImage;
