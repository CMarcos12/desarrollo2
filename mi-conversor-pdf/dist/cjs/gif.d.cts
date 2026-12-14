import { type DecodedImage } from "./png.cjs";
export declare const isGif: (b: Buffer) => boolean;
/** Decodifica el primer cuadro de un GIF (LZW, paleta global/local, transparencia, entrelazado). */
export declare function decodeGif(b: Buffer): DecodedImage;
