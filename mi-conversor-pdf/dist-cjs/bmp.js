"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBmp = void 0;
exports.decodeBmp = decodeBmp;
const MAX_PIXELS = 50_000_000;
const isBmp = (b) => b.length >= 54 && b[0] === 0x42 && b[1] === 0x4d;
exports.isBmp = isBmp;
/** BMP sin compresión (1, 4, 8, 24 y 32 bits). */
function decodeBmp(b) {
    if (!(0, exports.isBmp)(b))
        throw new Error("No es un BMP válido o está truncado");
    const off = b.readUInt32LE(10), hdr = b.readUInt32LE(14);
    if (hdr < 40 || hdr > b.length - 14)
        throw new Error("BMP: cabecera DIB no soportada o truncada");
    const w = b.readInt32LE(18), signedH = b.readInt32LE(22);
    if (w <= 0 || signedH === 0 || signedH === -0x80000000)
        throw new Error("BMP: dimensiones no válidas");
    const topDown = signedH < 0, h = Math.abs(signedH);
    const bpp = b.readUInt16LE(28), comp = b.readUInt32LE(30);
    if (![1, 4, 8, 24, 32].includes(bpp))
        throw new Error(`BMP: profundidad de color no soportada (${bpp} bits)`);
    if (comp !== 0 && comp !== 3)
        throw new Error("BMP comprimido no soportado");
    if (comp === 3) {
        if (bpp !== 32)
            throw new Error("BMP: BI_BITFIELDS solo está soportado para 32 bits");
        const maskOffset = 14 + 40;
        if (maskOffset + 12 > off || maskOffset + 12 > b.length)
            throw new Error("BMP: máscaras de color truncadas");
        const masks = [b.readUInt32LE(maskOffset), b.readUInt32LE(maskOffset + 4), b.readUInt32LE(maskOffset + 8)];
        if (masks[0] !== 0x00ff0000 || masks[1] !== 0x0000ff00 || masks[2] !== 0x000000ff)
            throw new Error("BMP: máscaras BI_BITFIELDS no compatibles");
    }
    const pixels = w * h;
    if (!Number.isSafeInteger(pixels) || pixels <= 0 || pixels > MAX_PIXELS)
        throw new Error("BMP: imagen demasiado grande");
    const nPal = b.readUInt32LE(46) || (bpp <= 8 ? 1 << bpp : 0);
    const palOff = 14 + hdr;
    const stride = Math.ceil((w * bpp) / 32) * 4;
    const pixelBytes = stride * h;
    if (!Number.isSafeInteger(pixelBytes) || off < palOff || off > b.length || pixelBytes > b.length - off)
        throw new Error("BMP: datos de píxeles truncados o fuera de los límites");
    if (bpp <= 8) {
        if (nPal < 1 || nPal > (1 << bpp) || palOff + nPal * 4 > off || palOff + nPal * 4 > b.length)
            throw new Error("BMP: paleta inválida o truncada");
    }
    const rgb = new Uint8Array(pixels * 3);
    let alpha = bpp === 32 ? new Uint8Array(pixels) : null;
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
                    throw new Error("BMP: índice de paleta fuera de rango");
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
