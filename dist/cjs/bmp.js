"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBmp = void 0;
exports.decodeBmp = decodeBmp;
const icc_js_1 = require("./icc.js");
const MAX_BMP_PIXELS = 12_000_000;
const isBmp = (b) => b.length >= 54 && b[0] === 0x42 && b[1] === 0x4d;
exports.isBmp = isBmp;
/** BMP sin compresión (1, 4, 8, 16, 24 y 32 bits) y bitfields RGB de 16/32 bits. */
function decodeBmp(b) {
    if (!(0, exports.isBmp)(b))
        throw new Error("No es un BMP válido");
    const declaredSize = b.readUInt32LE(2), off = b.readUInt32LE(10), hdr = b.readUInt32LE(14);
    if (b.readUInt16LE(6) !== 0 || b.readUInt16LE(8) !== 0) {
        throw new Error("BMP no válido: campos reservados del encabezado de archivo deben ser cero");
    }
    if (hdr < 40 || hdr > b.length - 14)
        throw new Error("BMP dañado: cabecera DIB no compatible o truncada");
    // Read the Windows DIB layouts whose field offsets are defined here. In
    // particular, do not treat arbitrary sizes between V1/V2/V3/V4/V5 as if
    // their bit masks lived at the standard offsets: that can read unrelated
    // header bytes (or pixel data) as RGB/alpha masks and silently corrupt color.
    if (![40, 52, 56, 108, 124].includes(hdr)) {
        throw new Error("BMP no soportado: tamaño de cabecera DIB no reconocido (se admiten 40, 52, 56, 108 y 124 bytes)");
    }
    if (declaredSize !== 0 && (declaredSize > b.length || declaredSize < off))
        throw new Error("BMP dañado: tamaño de archivo inconsistente");
    const w = b.readInt32LE(18), signedHeight = b.readInt32LE(22);
    if (w <= 0 || signedHeight === 0 || signedHeight === -0x80000000)
        throw new Error("BMP no válido: dimensiones incorrectas");
    const topDown = signedHeight < 0, h = Math.abs(signedHeight);
    if (!Number.isSafeInteger(w * h) || w * h > MAX_BMP_PIXELS)
        throw new Error("BMP no válido: límite de píxeles excedido");
    if (b.readUInt16LE(26) !== 1)
        throw new Error("BMP no válido: número de planos distinto de uno");
    const bpp = b.readUInt16LE(28), comp = b.readUInt32LE(30);
    if (![1, 4, 8, 16, 24, 32].includes(bpp))
        throw new Error("BMP: profundidad de color no soportada");
    if (comp !== 0 && comp !== 3)
        throw new Error("BMP comprimido no soportado");
    if (comp === 3 && bpp !== 16 && bpp !== 32)
        throw new Error("BMP bitfields solo admite 16 o 32 bits");
    if (off < 14 + hdr)
        throw new Error("BMP dañado: offset de píxeles dentro de la cabecera");
    const stride = Math.ceil((w * bpp) / 32) * 4, pixelBytes = stride * h;
    if (!Number.isSafeInteger(stride) || !Number.isSafeInteger(pixelBytes) || pixelBytes > b.length - off) {
        throw new Error("BMP dañado: datos de píxeles truncados o fuera de límites");
    }
    // biSizeImage may be zero for BI_RGB, but a non-zero value must never
    // describe fewer bytes than the complete padded scanlines we are about to
    // read. Otherwise a truncated image can pass the file-boundary checks when
    // the file contains trailing metadata or unrelated bytes after the pixels.
    const declaredImageSize = b.readUInt32LE(34);
    if (declaredImageSize !== 0 && declaredImageSize < pixelBytes) {
        throw new Error("BMP dañado: biSizeImage es menor que el tamaño real de las filas de píxeles");
    }
    if (declaredSize !== 0 && off + pixelBytes > declaredSize)
        throw new Error("BMP dañado: píxeles fuera del tamaño declarado");
    let redMask = 0, greenMask = 0, blueMask = 0, alphaMask = 0;
    if (bpp === 16 && comp === 0) {
        redMask = 0x7c00;
        greenMask = 0x03e0;
        blueMask = 0x001f;
    }
    else if (comp === 3) {
        if (hdr >= 52) {
            redMask = b.readUInt32LE(54);
            greenMask = b.readUInt32LE(58);
            blueMask = b.readUInt32LE(62);
            if (hdr >= 56)
                alphaMask = b.readUInt32LE(66);
        }
        else {
            if (off < 66)
                throw new Error("BMP dañado: faltan máscaras de color");
            // A 40-byte BITMAPINFOHEADER stores only the three RGB masks after
            // the header. A fourth DWORD before the pixel offset is not an alpha
            // mask; alpha is defined in-header by the V3+ DIB formats (hdr >= 56).
            redMask = b.readUInt32LE(54);
            greenMask = b.readUInt32LE(58);
            blueMask = b.readUInt32LE(62);
        }
    }
    const hasMasks = bpp === 16 || comp === 3;
    if (hasMasks) {
        const masks = [redMask, greenMask, blueMask, alphaMask].filter((m) => m !== 0);
        const maxMask = bpp === 16 ? 0xffff : 0xffffffff;
        const validMask = (mask) => {
            if (!mask || (mask & ~maxMask) !== 0)
                return false;
            let shift = 0;
            while (((mask >>> shift) & 1) === 0 && shift < 32)
                shift++;
            const normalized = mask >>> shift;
            return normalized !== 0 && (normalized & (normalized + 1)) === 0;
        };
        if (!redMask || !greenMask || !blueMask || masks.some((m) => !validMask(m)) ||
            (redMask & greenMask) || (redMask & blueMask) || (greenMask & blueMask) ||
            (alphaMask & (redMask | greenMask | blueMask))) {
            throw new Error("BMP dañado: máscaras superpuestas o no contiguas");
        }
    }
    const channel = (value, mask) => {
        let shift = 0;
        while (((mask >>> shift) & 1) === 0 && shift < 32)
            shift++;
        const max = mask >>> shift;
        return Math.round((((value & mask) >>> shift) * 255) / max);
    };
    const nPal = b.readUInt32LE(46) || (bpp <= 8 ? 1 << bpp : 0);
    const palOff = 14 + hdr, paletteBytes = nPal * 4;
    const importantColors = b.readUInt32LE(50);
    if (bpp <= 8 && importantColors > nPal) {
        throw new Error("BMP dañado: biClrImportant supera el número de entradas de la paleta");
    }
    if (bpp <= 8 && (!nPal || nPal > (1 << bpp) || paletteBytes > b.length - palOff || palOff + paletteBytes > off)) {
        throw new Error("BMP dañado: paleta truncada o fuera de límites");
    }
    let icc;
    let renderingIntent;
    // BITMAPV4HEADER and BITMAPV5HEADER both define colorSpaceType,
    // calibrated RGB endpoints and per-channel gamma. V5 adds rendering intent
    // and embedded-profile offsets; do not silently treat V4 calibrated pixels
    // as sRGB merely because the profile-offset fields are absent.
    if (hdr === 108 || hdr === 124) {
        const colorSpaceType = b.readUInt32LE(14 + 56);
        if (hdr === 124) {
            // BITMAPV5HEADER.bV5Reserved is reserved by Windows and must be zero.
            // Reject non-conforming files instead of silently accepting undefined metadata.
            if (b.readUInt32LE(14 + 120) !== 0) {
                throw new Error("BMP V5 no válido: bV5Reserved debe ser cero");
            }
            const rawIntent = b.readUInt32LE(14 + 108);
            const intents = { 1: "perceptual", 2: "saturation", 4: "relative", 8: "absolute" };
            if (rawIntent !== 0 && !Object.hasOwn(intents, rawIntent)) {
                throw new Error("BMP V5 declara un bV5Intent no válido; se admiten LCS_GM_BUSINESS, LCS_GM_GRAPHICS, LCS_GM_IMAGES y LCS_GM_ABS_COLORIMETRIC.");
            }
            renderingIntent = intents[rawIntent];
            const profileData = b.readUInt32LE(14 + 112);
            const profileSize = b.readUInt32LE(14 + 116);
            if (colorSpaceType === 0x4c494e4b) {
                throw new Error("BMP con perfil ICC enlazado no soportado: solo se aceptan perfiles incrustados y autocontenidos.");
            }
            if (colorSpaceType === 0x4d424544) {
                const profileStart = 14 + profileData;
                const profileEnd = profileStart + profileSize;
                const pixelEnd = off + pixelBytes;
                if (!profileData || profileData < hdr || !profileSize ||
                    !Number.isSafeInteger(profileStart) || !Number.isSafeInteger(profileEnd) ||
                    profileStart < pixelEnd || profileEnd > b.length ||
                    (declaredSize !== 0 && profileEnd > declaredSize)) {
                    throw new Error("BMP dañado: perfil ICC incrustado fuera de límites o solapado con los píxeles");
                }
                icc = Buffer.from(b.subarray(profileStart, profileEnd));
            }
        }
        else if (colorSpaceType === 0x4c494e4b || colorSpaceType === 0x4d424544) {
            throw new Error("BMP V4 no contiene offsets de perfil ICC; use BITMAPV5HEADER para perfiles enlazados o incrustados.");
        }
        if (colorSpaceType === 0x00000000) {
            // LCS_CALIBRATED_RGB: endpoints are signed CIEXYZ 2.30 fixed point
            // and each channel gamma is unsigned 16.16 in both V4 and V5.
            const endpoints = Array.from({ length: 9 }, (_, index) => b.readInt32LE(14 + 60 + index * 4) / 1073741824);
            const gammaExponents = [0, 1, 2].map(channel => b.readUInt32LE(14 + 96 + channel * 4) / 65536);
            icc = (0, icc_js_1.buildBmpCalibratedRgbProfile)(endpoints, gammaExponents);
        }
        else if (colorSpaceType === 0x73524742 || colorSpaceType === 0x57696e20) {
            // LCS_sRGB and LCS_WINDOWS_COLOR_SPACE explicitly identify sRGB.
            // V5 profileData/profileSize are ignored for these color-space types.
        }
        else if (colorSpaceType !== 0x4d424544) {
            throw new Error("BMP V4/V5 declara un espacio de color no soportado; se requiere LCS_CALIBRATED_RGB válido, LCS_sRGB, LCS_WINDOWS_COLOR_SPACE o un perfil ICC incrustado en V5.");
        }
    }
    const rgb = new Uint8Array(w * h * 3);
    // BI_RGB 32-bit stores an unused/reserved fourth byte, not a defined alpha
    // channel. Only expose transparency when an explicit BI_BITFIELDS alpha
    // mask describes the channel in the DIB header.
    let alpha = alphaMask ? new Uint8Array(w * h) : null;
    for (let y = 0; y < h; y++) {
        const row = off + (topDown ? y : h - 1 - y) * stride;
        for (let x = 0; x < w; x++) {
            const pixel = y * w + x, out = pixel * 3;
            if (bpp === 24 || bpp === 32 && comp === 0) {
                const q = row + x * (bpp >> 3);
                rgb[out] = b[q + 2];
                rgb[out + 1] = b[q + 1];
                rgb[out + 2] = b[q];
                if (alpha)
                    alpha[pixel] = bpp === 32 ? b[q + 3] : 255;
            }
            else if (bpp === 16 || bpp === 32 && comp === 3) {
                const q = row + x * (bpp >> 3), value = bpp === 16 ? b.readUInt16LE(q) : b.readUInt32LE(q);
                rgb[out] = channel(value, redMask);
                rgb[out + 1] = channel(value, greenMask);
                rgb[out + 2] = channel(value, blueMask);
                if (alpha)
                    alpha[pixel] = alphaMask ? channel(value, alphaMask) : 255;
            }
            else {
                const bit = x * bpp;
                const index = (b[row + (bit >> 3)] >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
                if (index >= nPal)
                    throw new Error("BMP dañado: índice de paleta fuera de rango");
                const q = palOff + index * 4;
                rgb[out] = b[q + 2];
                rgb[out + 1] = b[q + 1];
                rgb[out + 2] = b[q];
            }
        }
    }
    if (alpha && bpp === 32 && comp === 0 && alpha.every((a) => a === 0))
        alpha = null;
    return { width: w, height: h, channels: 3, data: rgb, alpha, icc, renderingIntent };
}
