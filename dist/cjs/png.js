"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPng = isPng;
exports.pngInfo = pngInfo;
exports.decodePng = decodePng;
const node_zlib_1 = require("node:zlib");
function isPng(b) {
    return b.length > 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a;
}
/** Datos mínimos de un PNG sin decodificarlo (dimensiones, ICC, ppp). */
function pngInfo(buf) {
    let p = 8, width = 0, height = 0, icc = null, dpi = null;
    while (p + 8 <= buf.length) {
        const len = buf.readUInt32BE(p), type = buf.toString("latin1", p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len);
        if (type === "IHDR") {
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
        }
        else if (type === "iCCP") {
            const z = body.indexOf(0);
            try {
                icc = (0, node_zlib_1.inflateSync)(body.subarray(z + 2));
            }
            catch {
                icc = null;
            }
        }
        else if (type === "pHYs" && body[8] === 1)
            dpi = Math.round(body.readUInt32BE(0) * 0.0254);
        else if (type === "IDAT")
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
    let palette = null;
    let trns = null;
    let icc = null, dpi = null;
    const idat = [];
    while (p + 8 <= buf.length) {
        const len = buf.readUInt32BE(p);
        const type = buf.toString("latin1", p + 4, p + 8);
        const body = buf.subarray(p + 8, p + 8 + len);
        if (type === "IHDR") {
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            depth = body[8];
            ctype = body[9];
            interlace = body[12];
        }
        else if (type === "PLTE")
            palette = body;
        else if (type === "tRNS")
            trns = body;
        else if (type === "iCCP") {
            const z = body.indexOf(0);
            try {
                icc = (0, node_zlib_1.inflateSync)(body.subarray(z + 2));
            }
            catch {
                icc = null;
            }
        }
        else if (type === "pHYs" && body[8] === 1)
            dpi = Math.round(body.readUInt32BE(0) * 0.0254);
        else if (type === "IDAT")
            idat.push(body);
        else if (type === "IEND")
            break;
        p += 12 + len;
    }
    const chPerPx = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
    if (!chPerPx)
        throw new Error("Tipo de color PNG no soportado");
    const raw = (0, node_zlib_1.inflateSync)(Buffer.concat(idat));
    const bitsPerPx = chPerPx * depth;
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
