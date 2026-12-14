"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_DECODED_IMAGE_PIXELS = void 0;
exports.isPng = isPng;
exports.pngInfo = pngInfo;
exports.decodePng = decodePng;
const node_zlib_1 = require("node:zlib");
function isPng(b) {
    return b.length > 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a;
}
/** Datos mínimos de un PNG sin decodificarlo (dimensiones, ICC, ppp). */
const PNG_CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++)
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    PNG_CRC_TABLE[n] = c >>> 0;
}
function validatePngChunkCrc(buf, offset, length) {
    let crc = 0xffffffff;
    for (let i = offset + 4; i < offset + 8 + length; i++) {
        crc = PNG_CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    if (crc !== buf.readUInt32BE(offset + 8 + length))
        throw new Error("CRC de chunk PNG inválido");
}
exports.MAX_DECODED_IMAGE_PIXELS = 20_000_000;
const MAX_PNG_ICC_BYTES = 16 * 1024 * 1024;
function expectedInflatedLength(width, height, bitsPerPixel, interlace) {
    if (interlace === 0)
        return (Math.ceil((width * bitsPerPixel) / 8) + 1) * height;
    let total = 0;
    for (const [xs, ys, dx, dy] of ADAM7) {
        const passWidth = width <= xs ? 0 : Math.ceil((width - xs) / dx);
        const passHeight = height <= ys ? 0 : Math.ceil((height - ys) / dy);
        if (passWidth > 0 && passHeight > 0)
            total += (Math.ceil((passWidth * bitsPerPixel) / 8) + 1) * passHeight;
    }
    return total;
}
function pngInfo(buf) {
    if (!isPng(buf))
        throw new Error("No es un PNG válido");
    let p = 8, width = 0, height = 0, icc = null, dpi = null;
    while (p + 12 <= buf.length) {
        const len = buf.readUInt32BE(p);
        if (len > buf.length - p - 12)
            throw new Error("Chunk PNG truncado o fuera de los límites");
        const type = buf.toString("latin1", p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len);
        if (!/^[A-Za-z]{4}$/.test(type))
            throw new Error("Tipo de chunk PNG inválido");
        validatePngChunkCrc(buf, p, len);
        if (type === "IHDR") {
            if (len !== 13 || p !== 8)
                throw new Error("Cabecera IHDR PNG inválida");
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            if (!width || !height || width * height > exports.MAX_DECODED_IMAGE_PIXELS)
                throw new Error("Dimensiones PNG fuera de los límites admitidos");
        }
        else if (type === "iCCP") {
            const z = body.indexOf(0);
            try {
                if (z <= 0 || z + 2 > body.length || body[z + 1] !== 0)
                    throw new Error("Perfil ICC PNG inválido");
                icc = (0, node_zlib_1.inflateSync)(body.subarray(z + 2), { maxOutputLength: MAX_PNG_ICC_BYTES });
            }
            catch {
                icc = null;
            }
        }
        else if (type === "pHYs" && len === 9 && body[8] === 1)
            dpi = Math.round(body.readUInt32BE(0) * 0.0254);
        else if (type === "IDAT")
            break;
        else if (type === "IEND")
            break;
        p += 12 + len;
    }
    return { width, height, icc, dpi };
}
function unfilter(raw, off, w, h, bitsPerPx) {
    const bpp = Math.max(1, bitsPerPx >> 3);
    const stride = Math.ceil((w * bitsPerPx) / 8);
    const img = Buffer.alloc(stride * h);
    for (let y = 0; y < h; y++) {
        const f = raw[off + y * (stride + 1)];
        if (f > 4)
            throw new Error("Filtro PNG no soportado");
        const src = off + y * (stride + 1) + 1;
        const dst = y * stride;
        for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? img[dst + x - bpp] : 0;
            const b = y > 0 ? img[dst - stride + x] : 0;
            const c = x >= bpp && y > 0 ? img[dst - stride + x - bpp] : 0;
            let v = raw[src + x];
            if (f === 1)
                v += a;
            else if (f === 2)
                v += b;
            else if (f === 3)
                v += (a + b) >> 1;
            else if (f === 4) {
                const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
                v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            img[dst + x] = v & 255;
        }
    }
    return { img, used: (stride + 1) * h };
}
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
function decodePng(buf) {
    if (!isPng(buf))
        throw new Error("No es un PNG válido");
    let p = 8;
    let width = 0, height = 0, depth = 0, ctype = 0, interlace = 0;
    let seenIhdr = false, seenIend = false;
    let palette = null;
    let trns = null;
    let icc = null, dpi = null;
    const idat = [];
    while (p + 12 <= buf.length) {
        const len = buf.readUInt32BE(p);
        if (len > buf.length - p - 12)
            throw new Error("Chunk PNG truncado o fuera de los límites");
        const type = buf.toString("latin1", p + 4, p + 8);
        const body = buf.subarray(p + 8, p + 8 + len);
        if (!/^[A-Za-z]{4}$/.test(type))
            throw new Error("Tipo de chunk PNG inválido");
        validatePngChunkCrc(buf, p, len);
        if (!seenIhdr && type !== "IHDR")
            throw new Error("El primer chunk PNG debe ser IHDR");
        if (type === "IHDR") {
            if (seenIhdr || p !== 8 || len !== 13)
                throw new Error("Cabecera IHDR PNG inválida");
            seenIhdr = true;
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            depth = body[8];
            ctype = body[9];
            interlace = body[12];
            if (!width || !height || width * height > exports.MAX_DECODED_IMAGE_PIXELS)
                throw new Error("Dimensiones PNG fuera de los límites admitidos");
            if (body[10] !== 0 || body[11] !== 0 || (interlace !== 0 && interlace !== 1))
                throw new Error("Método PNG no soportado");
            const validDepths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
            if (!validDepths[ctype]?.includes(depth))
                throw new Error("Profundidad PNG incompatible con el tipo de color");
        }
        else if (type === "PLTE") {
            if (len === 0 || len > 768 || len % 3 !== 0)
                throw new Error("Paleta PLTE PNG inválida");
            palette = body;
        }
        else if (type === "tRNS")
            trns = body;
        else if (type === "iCCP") {
            const z = body.indexOf(0);
            try {
                if (z <= 0 || z + 2 > body.length || body[z + 1] !== 0)
                    throw new Error("Perfil ICC PNG inválido");
                icc = (0, node_zlib_1.inflateSync)(body.subarray(z + 2), { maxOutputLength: MAX_PNG_ICC_BYTES });
            }
            catch {
                icc = null;
            }
        }
        else if (type === "pHYs" && len === 9 && body[8] === 1)
            dpi = Math.round(body.readUInt32BE(0) * 0.0254);
        else if (type === "IDAT")
            idat.push(body);
        else if (type === "IEND") {
            if (len !== 0)
                throw new Error("Chunk IEND PNG inválido");
            seenIend = true;
            p += 12 + len;
            break;
        }
        p += 12 + len;
    }
    if (!seenIhdr || !seenIend || idat.length === 0)
        throw new Error("PNG incompleto: faltan IHDR, IDAT o IEND");
    const chPerPx = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
    if (!chPerPx)
        throw new Error("Tipo de color PNG no soportado");
    const bitsPerPx = chPerPx * depth;
    const expectedRawLength = expectedInflatedLength(width, height, bitsPerPx, interlace);
    if (!Number.isSafeInteger(expectedRawLength) || expectedRawLength <= 0)
        throw new Error("Tamaño de datos PNG fuera de los límites");
    let raw;
    try {
        raw = (0, node_zlib_1.inflateSync)(Buffer.concat(idat), { maxOutputLength: expectedRawLength });
    }
    catch {
        throw new Error("Datos PNG comprimidos inválidos o exceden el tamaño esperado");
    }
    if (raw.length !== expectedRawLength)
        throw new Error("Tamaño de datos PNG descomprimidos inconsistente");
    const stride = Math.ceil((width * bitsPerPx) / 8);
    let img;
    if (!interlace)
        img = unfilter(raw, 0, width, height, bitsPerPx).img;
    else {
        // Adam7: se reconstruye la imagen completa copiando cada píxel de su pasada
        img = Buffer.alloc(stride * height);
        let off = 0;
        for (const [xs, ys, dx, dy] of ADAM7) {
            const pw = Math.ceil((width - xs) / dx), ph = Math.ceil((height - ys) / dy);
            if (pw <= 0 || ph <= 0)
                continue;
            const { img: pass, used } = unfilter(raw, off, pw, ph, bitsPerPx);
            off += used;
            const ps = Math.ceil((pw * bitsPerPx) / 8);
            for (let y = 0; y < ph; y++)
                for (let x = 0; x < pw; x++) {
                    const X = xs + x * dx, Y = ys + y * dy;
                    if (bitsPerPx >= 8)
                        pass.copy(img, Y * stride + X * (bitsPerPx >> 3), y * ps + x * (bitsPerPx >> 3), y * ps + (x + 1) * (bitsPerPx >> 3));
                    else {
                        const sb = x * bitsPerPx, db = X * bitsPerPx;
                        const v = (pass[y * ps + (sb >> 3)] >> (8 - bitsPerPx - (sb & 7))) & ((1 << bitsPerPx) - 1);
                        img[Y * stride + (db >> 3)] |= v << (8 - bitsPerPx - (db & 7));
                    }
                }
        }
    }
    const maxv = (1 << depth) - 1;
    const sample = (row, idx) => {
        const base = row * stride;
        if (depth === 8)
            return img[base + idx];
        if (depth === 16)
            return img[base + idx * 2];
        const bit = idx * depth;
        return (img[base + (bit >> 3)] >> (8 - depth - (bit & 7))) & maxv;
    };
    const scale = (v) => (depth === 8 || depth === 16 ? v : Math.round((v * 255) / maxv));
    const n = width * height;
    let channels = 1;
    let data;
    let alpha = null;
    if (ctype === 3) {
        if (!palette)
            throw new Error("PNG indexado sin paleta");
        channels = 3;
        data = new Uint8Array(n * 3);
        if (trns)
            alpha = new Uint8Array(n).fill(255);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const i = sample(y, x), o = y * width + x;
                data[o * 3] = palette[i * 3];
                data[o * 3 + 1] = palette[i * 3 + 1];
                data[o * 3 + 2] = palette[i * 3 + 2];
                if (alpha && trns && i < trns.length)
                    alpha[o] = trns[i];
            }
    }
    else if (ctype === 0 || ctype === 4) {
        data = new Uint8Array(n);
        if (ctype === 4)
            alpha = new Uint8Array(n);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const o = y * width + x;
                data[o] = scale(sample(y, x * chPerPx));
                if (alpha)
                    alpha[o] = sample(y, x * chPerPx + 1);
            }
    }
    else {
        channels = 3;
        data = new Uint8Array(n * 3);
        if (ctype === 6)
            alpha = new Uint8Array(n);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const o = y * width + x;
                for (let k = 0; k < 3; k++)
                    data[o * 3 + k] = sample(y, x * chPerPx + k);
                if (alpha)
                    alpha[o] = sample(y, x * chPerPx + 3);
            }
    }
    return { width, height, channels, data, alpha, icc, dpi };
}
