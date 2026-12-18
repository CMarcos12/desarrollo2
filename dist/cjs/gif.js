"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isGif = void 0;
exports.decodeGif = decodeGif;
const MAX_GIF_PIXELS = 12_000_000;
const MAX_GIF_DECODE_MEMORY = 96 * 1024 * 1024;
const MAX_GIF_COMPRESSED_IMAGE = 24 * 1024 * 1024;
const GIF_SIGNATURES = ["GIF87a", "GIF89a"];
const isGif = (b) => b.length >= 6 && GIF_SIGNATURES.includes(b.toString("latin1", 0, 6));
exports.isGif = isGif;
function readSubBlocks(b, start, maxBytes) {
    const chunks = [];
    let p = start, totalBytes = 0;
    while (true) {
        if (p >= b.length)
            throw new Error("GIF dañado: falta terminador de subbloques");
        const size = b[p++];
        if (size === 0)
            return { data: Buffer.concat(chunks), next: p };
        if (size > b.length - p)
            throw new Error("GIF dañado: subbloque truncado");
        if (size > maxBytes - totalBytes) {
            throw new Error("GIF no válido: datos comprimidos exceden el límite de memoria");
        }
        totalBytes += size;
        chunks.push(b.subarray(p, p + size));
        p += size;
    }
}
function skipSubBlocks(b, start) {
    let p = start;
    while (true) {
        if (p >= b.length)
            throw new Error("GIF dañado: falta terminador de subbloques");
        const size = b[p++];
        if (size === 0)
            return p;
        if (size > b.length - p)
            throw new Error("GIF dañado: subbloque truncado");
        p += size;
    }
}
function readColorTable(b, p, packed) {
    const size = 3 * (2 ** ((packed & 7) + 1));
    if (size > b.length - p)
        throw new Error("GIF dañado: tabla de colores truncada");
    return { table: b.subarray(p, p + size), next: p + size };
}
function decodeLzw(data, minCode, expected) {
    if (!Number.isInteger(minCode) || minCode < 2 || minCode > 8)
        throw new Error("GIF dañado: tamaño mínimo LZW no válido");
    const clear = 1 << minCode, eoi = clear + 1;
    const output = new Uint8Array(expected);
    const prefix = new Int16Array(4096), suffix = new Uint8Array(4096);
    for (let i = 0; i < clear; i++)
        suffix[i] = i;
    const stack = new Uint8Array(4097);
    let size = minCode + 1, nextCode = eoi + 1, previous = -1;
    let bits = 0, acc = 0, input = 0, written = 0, sawEnd = false;
    const first = (code) => {
        let current = code, steps = 0;
        while (current >= clear) {
            if (current >= nextCode || steps++ >= 4096)
                throw new Error("GIF dañado: cadena LZW inválida");
            current = prefix[current];
        }
        if (current < 0 || current >= clear)
            throw new Error("GIF dañado: símbolo LZW inválido");
        return suffix[current];
    };
    while (true) {
        while (bits < size && input < data.length) {
            acc |= data[input++] << bits;
            bits += 8;
        }
        if (bits < size)
            break;
        const code = acc & ((1 << size) - 1);
        acc >>>= size;
        bits -= size;
        if (code === clear) {
            size = minCode + 1;
            nextCode = eoi + 1;
            previous = -1;
            continue;
        }
        if (code === eoi) {
            sawEnd = true;
            break;
        }
        if (previous === -1) {
            if (code >= clear || written >= expected)
                throw new Error("GIF dañado: primer código LZW inválido");
            output[written++] = suffix[code];
            previous = code;
            continue;
        }
        if (code > nextCode || code >= 4096)
            throw new Error("GIF dañado: código LZW fuera del diccionario");
        let current = code === nextCode ? previous : code;
        let stackSize = 0, steps = 0;
        if (code === nextCode)
            stack[stackSize++] = first(previous);
        while (current >= clear) {
            if (current >= nextCode || stackSize >= stack.length || steps++ >= 4096) {
                throw new Error("GIF dañado: secuencia LZW cíclica o fuera de rango");
            }
            stack[stackSize++] = suffix[current];
            current = prefix[current];
        }
        if (current < 0 || current >= clear || stackSize >= stack.length)
            throw new Error("GIF dañado: secuencia LZW inválida");
        stack[stackSize++] = suffix[current];
        const firstCharacter = stack[stackSize - 1];
        while (stackSize > 0) {
            if (written >= expected)
                throw new Error("GIF dañado: más píxeles que los declarados");
            output[written++] = stack[--stackSize];
        }
        if (nextCode < 4096) {
            prefix[nextCode] = previous;
            suffix[nextCode] = firstCharacter;
            nextCode++;
            if (nextCode === (1 << size) && size < 12)
                size++;
        }
        previous = code;
    }
    if (!sawEnd || written !== expected)
        throw new Error("GIF dañado: flujo LZW incompleto o cantidad de píxeles incorrecta");
    return output;
}
/** Decodifica el primer cuadro de un GIF (LZW, paleta global/local, transparencia, entrelazado). */
function decodeGif(b) {
    if (!(0, exports.isGif)(b) || b.length < 13)
        throw new Error("No es un GIF válido");
    const W = b.readUInt16LE(6), H = b.readUInt16LE(8), flags = b[10];
    if (!W || !H || W * H > MAX_GIF_PIXELS)
        throw new Error("GIF no válido: dimensiones nulas o límite de píxeles excedido");
    let p = 13, gct = null;
    if (flags & 0x80) {
        const result = readColorTable(b, p, flags);
        gct = result.table;
        p = result.next;
    }
    let transparent = -1;
    while (p < b.length) {
        const marker = b[p++];
        if (marker === 0x3b)
            break;
        if (marker === 0x21) {
            if (p >= b.length)
                throw new Error("GIF dañado: extensión truncada");
            const label = b[p++];
            if (label === 0xf9) {
                if (p >= b.length || b[p++] !== 4 || p > b.length - 5)
                    throw new Error("GIF dañado: control gráfico truncado");
                const packed = b[p], index = b[p + 3];
                const disposal = (packed >> 2) & 7;
                if (packed & 0xe0)
                    throw new Error("GIF dañado: bits reservados del control gráfico no son cero");
                if (disposal > 3)
                    throw new Error("GIF dañado: método de disposición reservado");
                p += 4;
                if (p >= b.length || b[p++] !== 0)
                    throw new Error("GIF dañado: terminador de control gráfico ausente");
                transparent = packed & 1 ? index : -1;
            }
            else if (label === 0x01) {
                // A Plain Text Extension is itself a graphic-rendering block. Any
                // pending Graphic Control Extension applies to it, not to a later
                // image descriptor, even though this decoder does not rasterize text.
                if (p >= b.length || b[p++] !== 12 || p > b.length - 12) {
                    throw new Error("GIF dañado: cabecera de extensión de texto plano truncada");
                }
                p += 12;
                p = skipSubBlocks(b, p);
                transparent = -1;
            }
            else {
                p = skipSubBlocks(b, p);
            }
            continue;
        }
        if (marker !== 0x2c)
            throw new Error("GIF dañado: marcador de bloque desconocido");
        if (p > b.length - 9)
            throw new Error("GIF dañado: descriptor de imagen truncado");
        const x0 = b.readUInt16LE(p), y0 = b.readUInt16LE(p + 2);
        const w = b.readUInt16LE(p + 4), h = b.readUInt16LE(p + 6), imageFlags = b[p + 8];
        p += 9;
        // GIF89a Image Descriptor bits 4-3 are reserved and must be zero.
        if (imageFlags & 0x18)
            throw new Error("GIF dañado: bits reservados del descriptor de imagen distintos de cero");
        if (!w || !h || w * h > MAX_GIF_PIXELS)
            throw new Error("GIF no válido: dimensiones del cuadro no válidas");
        if (x0 + w > W || y0 + h > H)
            throw new Error("GIF dañado: cuadro excede el lienzo lógico");
        let palette = gct;
        if (imageFlags & 0x80) {
            const result = readColorTable(b, p, imageFlags);
            palette = result.table;
            p = result.next;
        }
        if (!palette)
            throw new Error("GIF sin paleta");
        if (transparent >= palette.length / 3)
            throw new Error("GIF dañado: índice transparente fuera de la paleta");
        if (p >= b.length)
            throw new Error("GIF dañado: falta tamaño mínimo LZW");
        const minCode = b[p++];
        const compressed = readSubBlocks(b, p, MAX_GIF_COMPRESSED_IMAGE);
        p = compressed.next;
        const decodeBytes = W * H * 4 + w * h + compressed.data.length + palette.length;
        if (!Number.isSafeInteger(decodeBytes) || decodeBytes > MAX_GIF_DECODE_MEMORY) {
            throw new Error("GIF no válido: memoria de decodificación excede el límite de seguridad");
        }
        const indexes = decodeLzw(compressed.data, minCode, w * h);
        const rgb = new Uint8Array(W * H * 3).fill(255);
        const alpha = new Uint8Array(W * H);
        const paintRow = (sy, dy) => {
            for (let x = 0; x < w; x++) {
                const index = indexes[sy * w + x], X = x0 + x, Y = y0 + dy;
                if (index * 3 + 2 >= palette.length)
                    throw new Error("GIF dañado: índice de color fuera de la paleta");
                const offset = Y * W + X;
                if (index === transparent)
                    continue;
                rgb[offset * 3] = palette[index * 3];
                rgb[offset * 3 + 1] = palette[index * 3 + 1];
                rgb[offset * 3 + 2] = palette[index * 3 + 2];
                alpha[offset] = 255;
            }
        };
        if (imageFlags & 0x40) {
            let sy = 0;
            for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) {
                for (let dy = start; dy < h; dy += step)
                    paintRow(sy++, dy);
            }
        }
        else {
            for (let sy = 0; sy < h; sy++)
                paintRow(sy, sy);
        }
        const hasTransparentCanvas = x0 > 0 || y0 > 0 || x0 + w < W || y0 + h < H;
        return { width: W, height: H, channels: 3, data: rgb, alpha: transparent >= 0 || hasTransparentCanvas ? alpha : null };
    }
    throw new Error("GIF sin imágenes");
}
