"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isGif = void 0;
exports.decodeGif = decodeGif;
const png_js_1 = require("./png.cjs");
const isGif = (b) => b.length >= 13 && (b.toString("latin1", 0, 6) === "GIF87a" || b.toString("latin1", 0, 6) === "GIF89a");
exports.isGif = isGif;
/** Decodifica el primer cuadro de un GIF (LZW, paleta global/local, transparencia, entrelazado). */
function decodeGif(b) {
    if (!(0, exports.isGif)(b))
        throw new Error("No es un GIF válido");
    const W = b.readUInt16LE(6), H = b.readUInt16LE(8), flags = b[10];
    const screenPixels = W * H;
    if (!W || !H || !Number.isSafeInteger(screenPixels) || screenPixels > png_js_1.MAX_DECODED_IMAGE_PIXELS)
        throw new Error("Dimensiones GIF fuera de los límites admitidos");
    let p = 13;
    let gct = null;
    if (flags & 0x80) {
        const n = 3 * (2 << (flags & 7));
        if (p + n > b.length)
            throw new Error("Paleta global GIF truncada");
        gct = b.subarray(p, p + n);
        p += n;
    }
    let transparent = -1;
    while (p < b.length) {
        const t = b[p++];
        if (t === 0x21) { // extensión
            if (p >= b.length)
                throw new Error("Extensión GIF truncada");
            const label = b[p++];
            while (true) {
                if (p >= b.length)
                    throw new Error("Subbloque de extensión GIF sin terminador");
                const size = b[p++];
                if (size === 0)
                    break;
                if (p + size > b.length)
                    throw new Error("Subbloque de extensión GIF truncado");
                if (label === 0xf9 && size >= 4 && (b[p] & 1))
                    transparent = b[p + 3];
                p += size;
            }
        }
        else if (t === 0x2c) {
            if (p + 9 > b.length)
                throw new Error("Descriptor de imagen GIF truncado");
            const x0 = b.readUInt16LE(p), y0 = b.readUInt16LE(p + 2), w = b.readUInt16LE(p + 4), h = b.readUInt16LE(p + 6), f = b[p + 8];
            p += 9;
            const framePixels = w * h;
            if (!w || !h || !Number.isSafeInteger(framePixels) || framePixels > png_js_1.MAX_DECODED_IMAGE_PIXELS)
                throw new Error("Dimensiones del cuadro GIF fuera de los límites admitidos");
            let ct = gct;
            if (f & 0x80) {
                const n = 3 * (2 << (f & 7));
                if (p + n > b.length)
                    throw new Error("Paleta local GIF truncada");
                ct = b.subarray(p, p + n);
                p += n;
            }
            if (!ct || ct.length < 6)
                throw new Error("GIF sin paleta válida");
            if (p >= b.length)
                throw new Error("Datos LZW GIF ausentes");
            const minCode = b[p++];
            if (minCode < 2 || minCode > 8)
                throw new Error("Tamaño mínimo LZW GIF inválido");
            const chunks = [];
            while (true) {
                if (p >= b.length)
                    throw new Error("Datos LZW GIF sin terminador");
                const size = b[p++];
                if (size === 0)
                    break;
                if (p + size > b.length)
                    throw new Error("Subbloque LZW GIF truncado");
                chunks.push(b.subarray(p, p + size));
                p += size;
            }
            const data = Buffer.concat(chunks);
            // LZW
            const clear = 1 << minCode, eoi = clear + 1;
            const out = new Uint8Array(w * h);
            const prefix = new Int32Array(4096), suffix = new Uint8Array(4096);
            for (let i = 0; i < clear; i++)
                suffix[i] = i;
            const stack = new Uint8Array(4097);
            const first = (code) => { let c = code; while (c >= clear)
                c = prefix[c]; return suffix[c]; };
            let size = minCode + 1, next = eoi + 1, prev = -1, bits = 0, acc = 0, di = 0, oi = 0;
            while (oi < out.length) {
                while (bits < size && di < data.length) {
                    acc |= data[di++] << bits;
                    bits += 8;
                }
                if (bits < size)
                    break;
                const code = acc & ((1 << size) - 1);
                acc >>= size;
                bits -= size;
                if (code > next)
                    throw new Error("Código LZW GIF inválido");
                if (code === clear) {
                    size = minCode + 1;
                    next = eoi + 1;
                    prev = -1;
                    continue;
                }
                if (code === eoi)
                    break;
                if (prev === -1) {
                    out[oi++] = suffix[code];
                    prev = code;
                    continue;
                }
                let c = code < next ? code : prev, sp = 0;
                if (code >= next)
                    stack[sp++] = first(prev); // caso KwKwK
                while (c >= clear) {
                    stack[sp++] = suffix[c];
                    c = prefix[c];
                }
                stack[sp++] = suffix[c];
                const firstCh = stack[sp - 1];
                while (sp > 0 && oi < out.length)
                    out[oi++] = stack[--sp];
                if (next < 4096) {
                    prefix[next] = prev;
                    suffix[next] = firstCh;
                    next++;
                    if (next >= 1 << size && size < 12)
                        size++;
                }
                prev = code;
            }
            if (oi !== out.length)
                throw new Error("Datos LZW GIF incompletos");
            // desentrelazar
            let rows = Array.from({ length: h }, (_, i) => i);
            if (f & 0x40) {
                rows = [];
                for (const [s, st] of [[0, 8], [4, 8], [2, 4], [1, 2]])
                    for (let y = s; y < h; y += st)
                        rows.push(y);
            }
            const rgb = new Uint8Array(W * H * 3).fill(255), alpha = new Uint8Array(W * H);
            rows.forEach((dy, sy) => {
                for (let x = 0; x < w; x++) {
                    const idx = out[sy * w + x], X = x0 + x, Y = y0 + dy;
                    if (X >= W || Y >= H)
                        continue;
                    const o = Y * W + X;
                    if (idx === transparent)
                        continue;
                    if (idx * 3 + 2 >= ct.length)
                        throw new Error("Índice de paleta GIF fuera de los límites");
                    rgb[o * 3] = ct[idx * 3];
                    rgb[o * 3 + 1] = ct[idx * 3 + 1];
                    rgb[o * 3 + 2] = ct[idx * 3 + 2];
                    alpha[o] = 255;
                }
            });
            return { width: W, height: H, channels: 3, data: rgb, alpha: transparent >= 0 || w < W || h < H ? alpha : null };
        }
        else if (t === 0x3b)
            break;
    }
    throw new Error("GIF sin imágenes");
}
