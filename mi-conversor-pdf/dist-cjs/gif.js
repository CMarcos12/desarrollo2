"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isGif = void 0;
exports.decodeGif = decodeGif;
const MAX_PIXELS = 50_000_000;
const MAX_COMPRESSED_BYTES = 64 * 1024 * 1024;
const isGif = (b) => b.length >= 13 && (b.toString("latin1", 0, 6) === "GIF87a" || b.toString("latin1", 0, 6) === "GIF89a");
exports.isGif = isGif;
function readSubBlocks(b, start) {
    const chunks = [];
    let p = start, total = 0;
    while (true) {
        if (p >= b.length)
            throw new Error("GIF dañado: subbloques truncados");
        const n = b[p++];
        if (n === 0)
            return { data: Buffer.concat(chunks, total), next: p };
        if (n > b.length - p)
            throw new Error("GIF dañado: subbloque fuera de los límites");
        total += n;
        if (total > MAX_COMPRESSED_BYTES)
            throw new Error("GIF: datos comprimidos demasiado grandes");
        chunks.push(b.subarray(p, p + n));
        p += n;
    }
}
/** Decodifica el primer cuadro de un GIF (LZW, paleta global/local, transparencia, entrelazado). */
function decodeGif(b) {
    if (!(0, exports.isGif)(b))
        throw new Error("No es un GIF válido");
    const W = b.readUInt16LE(6), H = b.readUInt16LE(8), flags = b[10];
    const screenPixels = W * H;
    if (!W || !H || !Number.isSafeInteger(screenPixels) || screenPixels > MAX_PIXELS)
        throw new Error("GIF: dimensiones ausentes o demasiado grandes");
    let p = 13, gct = null, transparent = -1;
    if (flags & 0x80) {
        const n = 3 * (2 << (flags & 7));
        if (p + n > b.length)
            throw new Error("GIF: paleta global truncada");
        gct = b.subarray(p, p + n);
        p += n;
    }
    while (p < b.length) {
        const t = b[p++];
        if (t === 0x3b)
            break;
        if (t === 0x21) {
            if (p >= b.length)
                throw new Error("GIF: extensión truncada");
            const label = b[p++];
            if (label === 0xf9) {
                if (p + 6 > b.length || b[p] !== 4 || b[p + 5] !== 0)
                    throw new Error("GIF: extensión de control gráfico inválida");
                if (b[p + 1] & 1)
                    transparent = b[p + 4];
                p += 6;
            }
            else {
                p = readSubBlocks(b, p).next;
            }
            continue;
        }
        if (t !== 0x2c)
            throw new Error(`GIF: bloque desconocido 0x${t.toString(16)}`);
        if (p + 9 > b.length)
            throw new Error("GIF: descriptor de imagen truncado");
        const x0 = b.readUInt16LE(p), y0 = b.readUInt16LE(p + 2), w = b.readUInt16LE(p + 4), h = b.readUInt16LE(p + 6), f = b[p + 8];
        p += 9;
        const framePixels = w * h;
        if (!w || !h || !Number.isSafeInteger(framePixels) || framePixels > MAX_PIXELS)
            throw new Error("GIF: dimensiones de cuadro no válidas");
        let ct = gct;
        if (f & 0x80) {
            const n = 3 * (2 << (f & 7));
            if (p + n > b.length)
                throw new Error("GIF: paleta local truncada");
            ct = b.subarray(p, p + n);
            p += n;
        }
        if (!ct)
            throw new Error("GIF sin paleta");
        if (p >= b.length)
            throw new Error("GIF: falta el código LZW mínimo");
        const minCode = b[p++];
        if (minCode < 2 || minCode > 8)
            throw new Error("GIF: tamaño de código LZW no válido");
        const blocks = readSubBlocks(b, p);
        p = blocks.next;
        const data = blocks.data;
        const clear = 1 << minCode, eoi = clear + 1;
        const out = new Uint8Array(framePixels);
        const prefix = new Int32Array(4096), suffix = new Uint8Array(4096);
        for (let i = 0; i < clear; i++)
            suffix[i] = i;
        const stack = new Uint8Array(4097);
        let size = minCode + 1, next = eoi + 1, prev = -1, bits = 0, acc = 0, di = 0, oi = 0;
        const first = (code) => {
            let c = code, guard = 0;
            while (c >= clear) {
                if (c >= next || ++guard > 4096)
                    throw new Error("GIF: cadena LZW inválida");
                c = prefix[c];
            }
            if (c < 0 || c >= clear)
                throw new Error("GIF: símbolo LZW inválido");
            return suffix[c];
        };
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
            if (code === clear) {
                size = minCode + 1;
                next = eoi + 1;
                prev = -1;
                continue;
            }
            if (code === eoi)
                break;
            if (code > next || code >= 4096 || (prev < 0 && code >= clear))
                throw new Error("GIF: código LZW fuera de rango");
            let cur = code, sp = 0;
            if (code === next) {
                stack[sp++] = first(prev);
                cur = prev;
            }
            while (cur >= clear) {
                if (cur >= next || sp >= 4096)
                    throw new Error("GIF: diccionario LZW inválido");
                stack[sp++] = suffix[cur];
                cur = prefix[cur];
            }
            if (cur < 0 || cur >= clear || sp >= stack.length)
                throw new Error("GIF: cadena LZW inválida");
            const firstCh = suffix[cur];
            stack[sp++] = firstCh;
            while (sp > 0) {
                if (oi >= out.length)
                    throw new Error("GIF: demasiados píxeles decodificados");
                out[oi++] = stack[--sp];
            }
            if (prev >= 0 && next < 4096) {
                prefix[next] = prev;
                suffix[next] = firstCh;
                next++;
                if (next >= 1 << size && size < 12)
                    size++;
            }
            prev = code;
        }
        if (oi !== out.length)
            throw new Error("GIF: flujo LZW truncado (faltan píxeles)");
        let rows = Array.from({ length: h }, (_, i) => i);
        if (f & 0x40) {
            rows = [];
            for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]])
                for (let y = start; y < h; y += step)
                    rows.push(y);
            if (rows.length !== h)
                throw new Error("GIF: patrón de entrelazado inválido");
        }
        const rgb = new Uint8Array(screenPixels * 3).fill(255), alpha = new Uint8Array(screenPixels);
        rows.forEach((dy, sy) => {
            for (let x = 0; x < w; x++) {
                const idx = out[sy * w + x], X = x0 + x, Y = y0 + dy;
                if (X >= W || Y >= H)
                    continue;
                const o = Y * W + X;
                if (idx === transparent)
                    continue;
                if (idx * 3 + 2 >= ct.length)
                    throw new Error("GIF: índice de paleta fuera de rango");
                rgb[o * 3] = ct[idx * 3];
                rgb[o * 3 + 1] = ct[idx * 3 + 1];
                rgb[o * 3 + 2] = ct[idx * 3 + 2];
                alpha[o] = 255;
            }
        });
        return { width: W, height: H, channels: 3, data: rgb, alpha: transparent >= 0 || x0 !== 0 || y0 !== 0 || w !== W || h !== H ? alpha : null };
    }
    throw new Error("GIF sin imágenes");
}
