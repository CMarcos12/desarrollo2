import type { DecodedImage } from "./png.cjs";
export declare const isBmp: (b: Buffer) => boolean;
/** BMP sin compresión (1, 4, 8, 24 y 32 bits). */
export declare function decodeBmp(b: Buffer): DecodedImage;
