"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPng = isPng;
exports.pngInfo = pngInfo;
exports.decodePng = decodePng;
const node_zlib_1 = require("node:zlib");
const MAX_PIXELS = 50_000_000;
const MAX_DECODED_BYTES = 256 * 1024 * 1024;
const MAX_ICC_BYTES = 16 * 1024 * 1024;
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
function isPng(b) {
    return b.length > 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a;
}
function chunkAt(buf, p) {
    if (p < 8 || p + 12 > buf.length)
        throw new Error("PNG dañado: cabecera de bloque truncada");
    const len = buf.readUInt32BE(p);
    if (len > buf.length - p - 12)
        throw new Error("PNG dañado: bloque fuera de los límites");
    return { len, type: buf.toString("latin1", p + 4, p + 8), body: buf.subarray(p + 8, p + 8 + len), next: p + 12 + len };
}
function inflateIcc(body) {
    const z = body.indexOf(0);
    if (z < 0 || z + 2 > body.length || body[z + 1] !== 0)
        return null;
    try {
        return (0, node_zlib_1.inflateSync)(body.subarray(z + 2), { maxOutputLength: MAX_ICC_BYTES });
    }
    catch {
        return null;
    }
}
/** Datos mínimos de un PNG sin decodificarlo (dimensiones, ICC, ppp). */
function pngInfo(buf) {
    if (!isPng(buf))
        throw new Error("No es un PNG válido");
    let p = 8, width = 0, height = 0, icc = null, dpi = null, seenHeader = false;
    while (p + 12 <= buf.length) {
        const c = chunkAt(buf, p);
        if (c.type === "IHDR") {
            if (seenHeader || c.len !== 13)
                throw new Error("PNG dañado: IHDR inválido");
            width = c.body.readUInt32BE(0);
            height = c.body.readUInt32BE(4);
            seenHeader = true;
        }
        else if (c.type === "iCCP")
            icc = inflateIcc(c.body);
        else if (c.type === "pHYs" && c.len >= 9 && c.body[8] === 1)
            dpi = Math.round(c.body.readUInt32BE(0) * 0.0254);
        else if (c.type === "IDAT")
            break;
        else if (c.type === "IEND")
            break;
        p = c.next;
    }
    if (!seenHeader || !width || !height || width * height > MAX_PIXELS)
        throw new Error("PNG: dimensiones ausentes o fuera de los límites admitidos");
    return { width, height, icc, dpi };
}
function unfilter(raw, off, w, h, bitsPerPx) {
    const bpp = Math.max(1, Math.ceil(bitsPerPx / 8));
    const stride = Math.ceil((w * bitsPerPx) / 8);
    const used = (stride + 1) * h;
    if (!Number.isSafeInteger(used) || used > MAX_DECODED_BYTES || off < 0 || off > raw.length || used > raw.length - off)
        throw new Error("PNG dañado: datos de imagen truncados o demasiado grandes");
    const img = Buffer.alloc(stride * h);
    for (let y = 0; y < h; y++) {
        const f = raw[off + y * (stride + 1)];
        if (f > 4)
            throw new Error("PNG dañado: filtro de fila no válido");
        const src = off + y * (stride + 1) + 1, dst = y * stride;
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
    return { img, used };
}
function decodePng(buf) {
    if (!isPng(buf))
        throw new Error("No es un PNG válido");
    let p = 8;
    let width = 0, height = 0, depth = 0, ctype = -1, interlace = 0;
    let palette = null, trns = null;
    let icc = null, dpi = null;
    let seenHeader = false, seenData = false, seenEnd = false;
    const idat = [];
    while (p + 12 <= buf.length) {
        const c = chunkAt(buf, p), body = c.body;
        if (!seenHeader && c.type !== "IHDR")
            throw new Error("PNG dañado: IHDR debe ser el primer bloque");
        if (c.type === "IHDR") {
            if (seenHeader || c.len !== 13)
                throw new Error("PNG dañado: IHDR inválido");
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            depth = body[8];
            ctype = body[9];
            interlace = body[12];
            if (body[10] !== 0 || body[11] !== 0 || interlace > 1)
                throw new Error("PNG: método de compresión, filtro o entrelazado no soportado");
            const validDepth = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
            if (!validDepth[ctype]?.includes(depth))
                throw new Error("PNG: combinación de tipo de color y profundidad no válida");
            if (!width || !height || width * height > MAX_PIXELS)
                throw new Error("PNG: dimensiones ausentes o exceden el límite de píxeles");
            seenHeader = true;
        }
        else if (c.type === "PLTE") {
            if (c.len === 0 || c.len > 768 || c.len % 3 !== 0)
                throw new Error("PNG: paleta inválida");
            palette = body;
        }
        else if (c.type === "tRNS")
            trns = body;
        else if (c.type === "iCCP")
            icc = inflateIcc(body);
        else if (c.type === "pHYs" && c.len >= 9 && body[8] === 1)
            dpi = Math.round(body.readUInt32BE(0) * 0.0254);
        else if (c.type === "IDAT") {
            seenData = true;
            idat.push(body);
        }
        else if (c.type === "IEND") {
            if (c.len !== 0)
                throw new Error("PNG: bloque IEND inválido");
            seenEnd = true;
            break;
        }
        p = c.next;
    }
    if (!seenHeader || !seenData || !seenEnd)
        throw new Error("PNG incompleto: faltan IHDR, IDAT o IEND");
    const chPerPx = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
    if (!chPerPx)
        throw new Error("Tipo de color PNG no soportado");
    if (ctype === 3) {
        if (!palette || palette.length / 3 > (1 << depth))
            throw new Error("PNG indexado sin paleta válida");
        if (trns && trns.length > palette.length / 3)
            throw new Error("PNG: transparencia de paleta inválida");
    }
    if (trns && ![0, 2, 3].includes(ctype))
        throw new Error("PNG: bloque tRNS no permitido para este tipo de color");
    if (ctype === 0 && trns && trns.length !== 2)
        throw new Error("PNG: tRNS gris inválido");
    if (ctype === 2 && trns && trns.length !== 6)
        throw new Error("PNG: tRNS RGB inválido");
    const bitsPerPx = chPerPx * depth;
    const stride = Math.ceil((width * bitsPerPx) / 8);
    const pixels = width * height;
    const outputChannels = ctype === 0 ? 1 : ctype === 4 ? 2 : ctype === 6 ? 4 : 3;
    const outputBytes = pixels * outputChannels;
    if (!Number.isSafeInteger(outputBytes) || outputBytes > MAX_DECODED_BYTES)
        throw new Error("PNG: imagen descomprimida demasiado grande");
    let expectedRaw = 0;
    if (!interlace)
        expectedRaw = (stride + 1) * height;
    else
        for (const [xs, ys, dx, dy] of ADAM7) {
            const pw = Math.max(0, Math.ceil((width - xs) / dx)), ph = Math.max(0, Math.ceil((height - ys) / dy));
            if (pw && ph)
                expectedRaw += (Math.ceil((pw * bitsPerPx) / 8) + 1) * ph;
        }
    if (!Number.isSafeInteger(expectedRaw) || expectedRaw <= 0 || expectedRaw > MAX_DECODED_BYTES)
        throw new Error("PNG: tamaño de datos descomprimidos fuera de los límites");
    let raw;
    try {
        raw = (0, node_zlib_1.inflateSync)(Buffer.concat(idat), { maxOutputLength: expectedRaw });
    }
    catch {
        throw new Error("PNG dañado: flujo IDAT inválido o excede el tamaño esperado");
    }
    if (raw.length !== expectedRaw)
        throw new Error("PNG dañado: longitud descomprimida inesperada");
    let img;
    if (!interlace)
        img = unfilter(raw, 0, width, height, bitsPerPx).img;
    else {
        img = Buffer.alloc(stride * height);
        let off = 0;
        for (const [xs, ys, dx, dy] of ADAM7) {
            const pw = Math.max(0, Math.ceil((width - xs) / dx)), ph = Math.max(0, Math.ceil((height - ys) / dy));
            if (!pw || !ph)
                continue;
            const passStride = Math.ceil((pw * bitsPerPx) / 8);
            const pass = unfilter(raw, off, pw, ph, bitsPerPx);
            off += pass.used;
            for (let y = 0; y < ph; y++)
                for (let x = 0; x < pw; x++) {
                    const X = xs + x * dx, Y = ys + y * dy;
                    if (bitsPerPx >= 8) {
                        const bytesPerPixel = bitsPerPx >> 3;
                        pass.img.copy(img, Y * stride + X * bytesPerPixel, y * passStride + x * bytesPerPixel, y * passStride + (x + 1) * bytesPerPixel);
                    }
                    else {
                        const sb = x * bitsPerPx, db = X * bitsPerPx;
                        const v = (pass.img[y * passStride + (sb >> 3)] >> (8 - bitsPerPx - (sb & 7))) & ((1 << bitsPerPx) - 1);
                        img[Y * stride + (db >> 3)] |= v << (8 - bitsPerPx - (db & 7));
                    }
                }
        }
        if (off !== raw.length)
            throw new Error("PNG Adam7: tamaño de datos incoherente");
    }
    const maxv = (1 << depth) - 1;
    const sampleRaw = (row, idx) => {
        const base = row * stride;
        if (depth === 8)
            return img[base + idx];
        if (depth === 16)
            return img.readUInt16BE(base + idx * 2);
        const bit = idx * depth;
        return (img[base + (bit >> 3)] >> (8 - depth - (bit & 7))) & maxv;
    };
    const sample = (row, idx) => depth === 16 ? sampleRaw(row, idx) >> 8 : sampleRaw(row, idx);
    const scale = (v) => (depth === 8 || depth === 16 ? v : Math.round((v * 255) / maxv));
    let channels = 1;
    let data;
    let alpha = null;
    if (ctype === 3) {
        channels = 3;
        data = new Uint8Array(pixels * 3);
        if (trns)
            alpha = new Uint8Array(pixels).fill(255);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const i = sample(y, x), o = y * width + x, pi = i * 3;
                if (pi + 2 >= palette.length)
                    throw new Error("PNG: índice de paleta fuera de rango");
                data[o * 3] = palette[pi];
                data[o * 3 + 1] = palette[pi + 1];
                data[o * 3 + 2] = palette[pi + 2];
                if (alpha && trns && i < trns.length)
                    alpha[o] = trns[i];
            }
    }
    else if (ctype === 0 || ctype === 4) {
        data = new Uint8Array(pixels);
        if (ctype === 4 || (ctype === 0 && trns))
            alpha = new Uint8Array(pixels);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const o = y * width + x;
                data[o] = scale(sample(y, x * chPerPx));
                if (ctype === 4 && alpha)
                    alpha[o] = scale(sample(y, x * chPerPx + 1));
                else if (ctype === 0 && alpha && trns)
                    alpha[o] = sampleRaw(y, x) === trns.readUInt16BE(0) ? 0 : 255;
            }
    }
    else {
        channels = 3;
        data = new Uint8Array(pixels * 3);
        if (ctype === 6 || (ctype === 2 && trns))
            alpha = new Uint8Array(pixels);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const o = y * width + x;
                for (let k = 0; k < 3; k++)
                    data[o * 3 + k] = scale(sample(y, x * chPerPx + k));
                if (ctype === 6 && alpha)
                    alpha[o] = scale(sample(y, x * chPerPx + 3));
                else if (ctype === 2 && alpha && trns) {
                    const transparent = [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)];
                    const match = transparent.every((v, k) => sampleRaw(y, x * chPerPx + k) === v);
                    alpha[o] = match ? 0 : 255;
                }
            }
    }
    return { width, height, channels, data, alpha, icc, dpi };
}
