"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBmp = void 0;
exports.decodeBmp = decodeBmp;
const png_js_1 = require("./png.cjs");
const isBmp = (b) => b.length >= 54 && b[0] === 0x42 && b[1] === 0x4d;
exports.isBmp = isBmp;
/** BMP sin compresión (1, 4, 8, 24 y 32 bits). */
function decodeBmp(b) {
    if (!(0, exports.isBmp)(b))
        throw new Error("No es un BMP válido");
    const off = b.readUInt32LE(10), hdr = b.readUInt32LE(14);
    if (hdr < 40 || 14 + hdr > b.length)
        throw new Error("Cabecera DIB BMP inválida");
    const w = b.readInt32LE(18), signedHeight = b.readInt32LE(22);
    if (w <= 0 || signedHeight === 0 || signedHeight === -0x80000000)
        throw new Error("Dimensiones BMP inválidas");
    const topDown = signedHeight < 0, h = Math.abs(signedHeight);
    const pixels = w * h;
    if (!Number.isSafeInteger(pixels) || pixels > png_js_1.MAX_DECODED_IMAGE_PIXELS)
        throw new Error("Dimensiones BMP fuera de los límites admitidos");
    const bpp = b.readUInt16LE(28), comp = b.readUInt32LE(30);
    if (![1, 4, 8, 24, 32].includes(bpp))
        throw new Error("Profundidad BMP no soportada");
    if (comp !== 0 && comp !== 3)
        throw new Error("BMP comprimido no soportado");
    const nPal = b.readUInt32LE(46) || (bpp <= 8 ? 1 << bpp : 0);
    const palOff = 14 + hdr;
    const stride = Math.ceil((w * bpp) / 32) * 4;
    const dataEnd = off + stride * h;
    if (!Number.isSafeInteger(stride) || !Number.isSafeInteger(dataEnd) || off < palOff || dataEnd > b.length) {
        throw new Error("Datos de píxeles BMP truncados o fuera de los límites");
    }
    if (bpp <= 8 && (!nPal || nPal > (1 << bpp) || palOff + nPal * 4 > off)) {
        throw new Error("Paleta BMP truncada o inválida");
    }
    const rgb = new Uint8Array(pixels * 3);
    let alpha = null;
    if (bpp === 32)
        alpha = new Uint8Array(pixels);
    for (let y = 0; y < h; y++) {
        const row = off + (topDown ? y : h - 1 - y) * stride;
        for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 3;
            if (bpp === 24 || bpp === 32) {
                const q = row + x * (bpp >> 3);
                rgb[o] = b[q + 2];
                rgb[o + 1] = b[q + 1];
                rgb[o + 2] = b[q];
                if (alpha)
                    alpha[y * w + x] = b[q + 3];
            }
            else {
                const bit = x * bpp;
                const idx = (b[row + (bit >> 3)] >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
                if (idx >= nPal)
                    continue;
                const q = palOff + idx * 4;
                rgb[o] = b[q + 2];
                rgb[o + 1] = b[q + 1];
                rgb[o + 2] = b[q];
            }
        }
    }
    if (alpha && alpha.every((a) => a === 0))
        alpha = null;
    return { width: w, height: h, channels: 3, data: rgb, alpha };
}
