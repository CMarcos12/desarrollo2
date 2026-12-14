"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ColorTransform = exports.IccProfile = exports.Clut = void 0;
const D50 = [0.9642, 1.0, 0.8249];
/** Límite de muestras para impedir perfiles ICC hostiles con CLUT desproporcionadas. */
const MAX_ICC_CLUT_SAMPLES = 16_000_000;
// ---------------------------------------------------------------- curvas
function s15(b, o) { return b.readInt32BE(o) / 65536; }
function parametric(type, p) {
    const [g, a, b, c, d, e, f] = p;
    switch (type) {
        case 0: return (x) => Math.pow(x, g);
        case 1: return (x) => (x >= -b / a ? Math.pow(Math.max(a * x + b, 0), g) : 0);
        case 2: return (x) => (x >= -b / a ? Math.pow(Math.max(a * x + b, 0), g) + c : c);
        case 3: return (x) => (x >= d ? Math.pow(Math.max(a * x + b, 0), g) : c * x);
        default: return (x) => (x >= d ? Math.pow(Math.max(a * x + b, 0), g) + e : c * x + f);
    }
}
function tableCurve(t) {
    const n = t.length;
    return (x) => {
        if (x <= 0)
            return t[0];
        if (x >= 1)
            return t[n - 1];
        const p = x * (n - 1), i = Math.floor(p), r = p - i;
        return t[i] + (t[i + 1] - t[i]) * r;
    };
}
/** Lee una curva 'curv' o 'para' y devuelve la función y su tamaño en bytes. */
function requireIccRange(b, o, size, limit = b.length, label = "estructura") {
    if (!Number.isSafeInteger(o) || !Number.isSafeInteger(size) || o < 0 || size < 0 || limit < 0 ||
        o > limit || size > limit - o || limit > b.length) {
        throw new Error(`Perfil ICC corrupto: ${label} fuera de los límites`);
    }
}
/** Lee una curva ICC sin permitir que sus datos invadan la etiqueta siguiente. */
function readCurve(b, o, limit = b.length) {
    requireIccRange(b, o, 12, limit, "curva");
    const sig = b.toString("latin1", o, o + 4);
    if (sig === "curv") {
        const n = b.readUInt32BE(o + 8);
        const size = 12 + n * 2;
        if (!Number.isSafeInteger(size))
            throw new Error("Perfil ICC corrupto: curva demasiado grande");
        requireIccRange(b, o, size, limit, "curva curv");
        if (n === 0)
            return { fn: (x) => x, size: 12 };
        if (n === 1) {
            const g = b.readUInt16BE(o + 12) / 256;
            return { fn: (x) => Math.pow(x, g), size: 14 };
        }
        const t = new Float64Array(n);
        for (let i = 0; i < n; i++)
            t[i] = b.readUInt16BE(o + 12 + i * 2) / 65535;
        return { fn: tableCurve(t), size };
    }
    if (sig === "para") {
        const type = b.readUInt16BE(o + 8);
        const cnt = [1, 3, 4, 5, 7][type];
        if (cnt === undefined)
            throw new Error(`Perfil ICC corrupto: tipo de curva paramétrica ${type} no válido`);
        const size = 12 + cnt * 4;
        requireIccRange(b, o, size, limit, "curva paramétrica");
        const p = [];
        for (let i = 0; i < cnt; i++)
            p.push(s15(b, o + 12 + i * 4));
        return { fn: parametric(type, p), size };
    }
    throw new Error(`Curva ICC desconocida: ${sig}`);
}
/** Inversa numérica de una curva monótona. */
function invert(fn) {
    const N = 4096, t = new Float64Array(N);
    for (let i = 0; i < N; i++)
        t[i] = fn(i / (N - 1));
    const inc = t[N - 1] >= t[0];
    return (y) => {
        let lo = 0, hi = N - 1;
        while (hi - lo > 1) {
            const m = (lo + hi) >> 1;
            if ((t[m] <= y) === inc)
                lo = m;
            else
                hi = m;
        }
        const d = t[hi] - t[lo];
        const r = d === 0 ? 0 : (y - t[lo]) / d;
        return Math.min(1, Math.max(0, (lo + Math.min(1, Math.max(0, r))) / (N - 1)));
    };
}
// ---------------------------------------------------------------- CLUT
class Clut {
    grid;
    outCh;
    data;
    constructor(grid, outCh, data) {
        this.grid = grid;
        this.outCh = outCh;
        this.data = data;
    }
    static fromFunction(n, inCh, outCh, fn) {
        const total = Math.pow(n, inCh), data = new Float32Array(total * outCh);
        const idx = new Array(inCh).fill(0), inp = new Array(inCh).fill(0), out = new Array(outCh).fill(0);
        for (let k = 0; k < total; k++) {
            let r = k;
            for (let d = inCh - 1; d >= 0; d--) {
                idx[d] = r % n;
                r = Math.floor(r / n);
                inp[d] = idx[d] / (n - 1);
            }
            fn(inp, out);
            for (let c = 0; c < outCh; c++)
                data[k * outCh + c] = out[c];
        }
        return new Clut(new Array(inCh).fill(n), outCh, data);
    }
    tetra(base, strides, x, y, z, out) {
        const [g0, g1, g2] = [this.grid.length - 3, this.grid.length - 2, this.grid.length - 1].map((i) => this.grid[i]);
        const fx = x * (g0 - 1), fy = y * (g1 - 1), fz = z * (g2 - 1);
        const x0 = Math.min(Math.floor(fx), g0 - 2 < 0 ? 0 : g0 - 2), y0 = Math.min(Math.floor(fy), g1 - 2 < 0 ? 0 : g1 - 2), z0 = Math.min(Math.floor(fz), g2 - 2 < 0 ? 0 : g2 - 2);
        const rx = fx - x0, ry = fy - y0, rz = fz - z0;
        const [sx, sy, sz] = strides;
        const o = this.outCh, d = this.data;
        const p = base + x0 * sx + y0 * sy + z0 * sz;
        const i000 = p, i100 = p + sx, i010 = p + sy, i001 = p + sz, i110 = p + sx + sy, i101 = p + sx + sz, i011 = p + sy + sz, i111 = p + sx + sy + sz;
        for (let c = 0; c < o; c++) {
            const v = (i) => d[i + c];
            const a = v(i000), b100 = v(i100), b010 = v(i010), b001 = v(i001), b110 = v(i110), b101 = v(i101), b011 = v(i011), b111 = v(i111);
            let r;
            if (rx >= ry) {
                if (ry >= rz)
                    r = a + rx * (b100 - a) + ry * (b110 - b100) + rz * (b111 - b110);
                else if (rx >= rz)
                    r = a + rx * (b100 - a) + rz * (b101 - b100) + ry * (b111 - b101);
                else
                    r = a + rz * (b001 - a) + rx * (b101 - b001) + ry * (b111 - b101);
            }
            else if (rx >= rz)
                r = a + ry * (b010 - a) + rx * (b110 - b010) + rz * (b111 - b110);
            else if (ry >= rz)
                r = a + ry * (b010 - a) + rz * (b011 - b010) + rx * (b111 - b011);
            else
                r = a + rz * (b001 - a) + ry * (b011 - b001) + rx * (b111 - b011);
            out[c] = r;
        }
    }
    /** Interpolación tetraédrica (3 entradas) o tetraédrica + lineal en la 1.ª entrada (4 entradas). */
    eval(inp, out) {
        const n = this.grid.length, o = this.outCh;
        const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
        const strides = new Array(n);
        let s = o;
        for (let d = n - 1; d >= 0; d--) {
            strides[d] = s / o;
            s *= this.grid[d];
        }
        // trabajamos con índices de "celda" (sin multiplicar por outCh) y multiplicamos al leer
        const cell = strides.map((v) => v * o);
        if (n === 3) {
            this.tetra(0, cell, clamp(inp[0]), clamp(inp[1]), clamp(inp[2]), out);
            return;
        }
        if (n === 4) {
            const g0 = this.grid[0];
            const f0 = clamp(inp[0]) * (g0 - 1), i0 = Math.min(Math.floor(f0), g0 - 2), r0 = f0 - i0;
            const a = new Float64Array(o), b = new Float64Array(o);
            const sub = [cell[1], cell[2], cell[3]];
            const saved = this.grid;
            this.grid = saved.slice(1);
            this.tetra(i0 * cell[0], sub, clamp(inp[1]), clamp(inp[2]), clamp(inp[3]), a);
            this.tetra((i0 + 1) * cell[0], sub, clamp(inp[1]), clamp(inp[2]), clamp(inp[3]), b);
            this.grid = saved;
            for (let c = 0; c < o; c++)
                out[c] = a[c] + (b[c] - a[c]) * r0;
            return;
        }
        throw new Error("CLUT con un número de canales no soportado");
    }
}
exports.Clut = Clut;
function readClutData(b, o, grid, outCh, prec, limit = b.length) {
    if (grid.length < 1 || grid.length > 15 || grid.some((v) => !Number.isInteger(v) || v < 2 || v > 255)) {
        throw new Error("Perfil ICC corrupto: dimensiones CLUT no válidas");
    }
    if (!Number.isInteger(outCh) || outCh < 1 || outCh > 15 || (prec !== 1 && prec !== 2)) {
        throw new Error("Perfil ICC corrupto: canales o precisión CLUT no válidos");
    }
    let cells = 1;
    for (const dimension of grid) {
        cells *= dimension;
        if (!Number.isSafeInteger(cells))
            throw new Error("Perfil ICC corrupto: CLUT demasiado grande");
    }
    const total = cells * outCh;
    const bytes = total * prec;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(bytes) || total > MAX_ICC_CLUT_SAMPLES) {
        throw new Error("Perfil ICC corrupto: CLUT demasiado grande");
    }
    requireIccRange(b, o, bytes, limit, "datos CLUT");
    const data = new Float32Array(total);
    for (let i = 0; i < total; i++)
        data[i] = prec === 1 ? b[o + i] / 255 : b.readUInt16BE(o + i * 2) / 65535;
    return new Clut(grid, outCh, data);
}
function readMft(b, o, is16, tagSize) {
    const limit = o + tagSize;
    requireIccRange(b, o, is16 ? 52 : 48, limit, "cabecera LUT");
    const inCh = b[o + 8], outCh = b[o + 9], g = b[o + 10];
    if (inCh < 1 || inCh > 15 || outCh < 1 || outCh > 15 || g < 2) {
        throw new Error("Perfil ICC corrupto: dimensiones mft no válidas");
    }
    let p = o + 48, nIn = 256, nOut = 256;
    if (is16) {
        nIn = b.readUInt16BE(p);
        nOut = b.readUInt16BE(p + 2);
        p += 4;
        if (nIn < 2 || nOut < 2)
            throw new Error("Perfil ICC corrupto: cantidad de muestras mft2 no válida");
    }
    const bytesPerSample = is16 ? 2 : 1;
    const inputBytes = inCh * nIn * bytesPerSample;
    const clutCells = Math.pow(g, inCh);
    const clutSamples = clutCells * outCh;
    const clutBytes = clutSamples * bytesPerSample;
    if (!Number.isSafeInteger(clutSamples) || clutSamples > MAX_ICC_CLUT_SAMPLES) {
        throw new Error("Perfil ICC corrupto: CLUT mft supera el límite de memoria");
    }
    const outputBytes = outCh * nOut * bytesPerSample;
    if (![inputBytes, clutCells, clutSamples, clutBytes, outputBytes].every(Number.isSafeInteger)) {
        throw new Error("Perfil ICC corrupto: LUT mft demasiado grande");
    }
    requireIccRange(b, p, inputBytes, limit, "curvas de entrada mft");
    const rd = (off, i) => (is16 ? b.readUInt16BE(off + i * 2) / 65535 : b[off + i] / 255);
    const inCurves = [];
    for (let c = 0; c < inCh; c++) {
        const t = new Float64Array(nIn);
        for (let i = 0; i < nIn; i++)
            t[i] = rd(p + c * nIn * bytesPerSample, i);
        inCurves.push(tableCurve(t));
    }
    p += inputBytes;
    requireIccRange(b, p, clutBytes, limit, "CLUT mft");
    const clut = readClutData(b, p, new Array(inCh).fill(g), outCh, bytesPerSample, limit);
    p += clutBytes;
    requireIccRange(b, p, outputBytes, limit, "curvas de salida mft");
    const outCurves = [];
    for (let c = 0; c < outCh; c++) {
        const t = new Float64Array(nOut);
        for (let i = 0; i < nOut; i++)
            t[i] = rd(p + c * nOut * bytesPerSample, i);
        outCurves.push(tableCurve(t));
    }
    const tmp = new Float64Array(outCh);
    return {
        inCh, outCh, pcsEnc: is16 ? "lab16legacy" : "lab8",
        run: (v) => { clut.eval(v.map((x, i) => inCurves[i](x)), tmp); return Array.from(tmp, (x, i) => outCurves[i](x)); },
    };
}
function readMabba(b, o, isBtoA, pcsIsXyz, tagSize) {
    const limit = o + tagSize;
    requireIccRange(b, o, 32, limit, "cabecera mAB/mBA");
    const inCh = b[o + 8], outCh = b[o + 9];
    if (inCh < 1 || inCh > 15 || outCh < 1 || outCh > 15) {
        throw new Error("Perfil ICC corrupto: canales mAB/mBA no válidos");
    }
    const offsets = [
        b.readUInt32BE(o + 12), b.readUInt32BE(o + 16), b.readUInt32BE(o + 20),
        b.readUInt32BE(o + 24), b.readUInt32BE(o + 28),
    ];
    const usedOffsets = offsets.filter((off) => off !== 0);
    if (new Set(usedOffsets).size !== usedOffsets.length) {
        throw new Error("Perfil ICC corrupto: offsets mAB/mBA duplicados");
    }
    for (const off of usedOffsets) {
        if (off < 32 || off >= tagSize || off % 4 !== 0) {
            throw new Error("Perfil ICC corrupto: offset mAB/mBA fuera de la etiqueta o desalineado");
        }
    }
    const blockLimit = (off) => {
        const next = offsets.filter((candidate) => candidate > off).sort((a, b) => a - b)[0];
        return o + (next ?? tagSize);
    };
    const curves = (off, n) => {
        if (!off)
            return null;
        const end = blockLimit(off), out = [];
        let p = o + off;
        for (let i = 0; i < n; i++) {
            const c = readCurve(b, p, end);
            out.push(c.fn);
            const padded = (c.size + 3) & ~3;
            requireIccRange(b, p, padded, end, "bloque de curvas mAB/mBA");
            p += padded;
        }
        return out;
    };
    const offB = offsets[0], offMat = offsets[1], offM = offsets[2], offC = offsets[3], offA = offsets[4];
    const chB = curves(offB, isBtoA ? inCh : outCh);
    // El bloque M opera en el espacio PCS de tres componentes, también en B2A.
    const chM = curves(offM, isBtoA ? inCh : outCh);
    const chA = curves(offA, isBtoA ? outCh : inCh);
    let mat = null;
    if (offMat) {
        requireIccRange(b, o + offMat, 48, blockLimit(offMat), "matriz mAB/mBA");
        mat = [];
        for (let i = 0; i < 12; i++)
            mat.push(s15(b, o + offMat + i * 4));
    }
    let clut = null;
    if (offC) {
        const gp = o + offC, end = blockLimit(offC);
        requireIccRange(b, gp, 20, end, "cabecera CLUT mAB/mBA");
        const grid = [];
        for (let i = 0; i < inCh; i++)
            grid.push(b[gp + i]);
        clut = readClutData(b, gp + 20, grid, outCh, b[gp + 16], end);
    }
    const applyC = (cs, v) => (cs ? v.map((x, i) => cs[i](x)) : v);
    const applyMat = (v) => mat ? [0, 1, 2].map((r) => mat[r * 3] * v[0] + mat[r * 3 + 1] * v[1] + mat[r * 3 + 2] * v[2] + mat[9 + r]) : v;
    const tmp = new Float64Array(outCh);
    const doClut = (v) => { if (!clut)
        return v; clut.eval(v, tmp); return Array.from(tmp); };
    const run = isBtoA
        ? (v) => applyC(chA, doClut(applyC(chM, applyMat(applyC(chB, v)))))
        : (v) => applyC(chB, applyMat(applyC(chM, doClut(applyC(chA, v)))));
    return { inCh, outCh, pcsEnc: pcsIsXyz ? "xyz16" : "lab16", run };
}
// ---------------------------------------------------------------- colorimetría
const xyz2lab = (X, Y, Z) => {
    const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
    const fx = f(X / D50[0]), fy = f(Y / D50[1]), fz = f(Z / D50[2]);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
};
const lab2xyz = (L, a, b) => {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const fi = (t) => (t * t * t > 216 / 24389 ? t * t * t : (116 * t - 16) / (24389 / 27));
    return [fi(fx) * D50[0], fi(fy) * D50[1], fi(fz) * D50[2]];
};
function decodePcs(enc, v) {
    switch (enc) {
        case "lab8": return lab2xyz(v[0] * 100, v[1] * 255 - 128, v[2] * 255 - 128);
        case "lab16legacy": return lab2xyz((v[0] * 65535) / 652.8, (v[1] * 65535) / 256 - 128, (v[2] * 65535) / 256 - 128);
        case "lab16": return lab2xyz(v[0] * 100, v[1] * 255 - 128, v[2] * 255 - 128);
        default: {
            const k = 65535 / 32768;
            return [v[0] * k, v[1] * k, v[2] * k];
        }
    }
}
function encodePcs(enc, X, Y, Z) {
    if (enc === "xyz16") {
        const k = 32768 / 65535;
        return [X * k, Y * k, Z * k];
    }
    const [L, a, b] = xyz2lab(X, Y, Z);
    if (enc === "lab8")
        return [L / 100, (a + 128) / 255, (b + 128) / 255];
    if (enc === "lab16legacy")
        return [(L * 652.8) / 65535, ((a + 128) * 256) / 65535, ((b + 128) * 256) / 65535];
    return [L / 100, (a + 128) / 255, (b + 128) / 255];
}
const inv3 = (m) => {
    const [a, b, c, d, e, f, g, h, i] = m;
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
        throw new Error("Perfil ICC corrupto: matriz XYZ singular o no invertible");
    }
    return [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
};
// ---------------------------------------------------------------- perfil
class IccProfile {
    buf;
    space;
    pcs;
    version;
    channels;
    tags = new Map();
    matrix = null; // columnas rXYZ,gXYZ,bXYZ
    trc = null;
    cache = new Map();
    constructor(buf) {
        this.buf = buf;
        if (buf.length < 132 || buf.toString("latin1", 36, 40) !== "acsp")
            throw new Error("Perfil ICC no válido");
        const declaredSize = buf.readUInt32BE(0);
        if (declaredSize < 132 || declaredSize > buf.length) {
            throw new Error("Perfil ICC corrupto: tamaño declarado fuera de los límites del archivo");
        }
        this.version = buf[8];
        this.space = buf.toString("latin1", 16, 20);
        this.pcs = buf.toString("latin1", 20, 24);
        this.channels = { "GRAY": 1, "RGB ": 3, "CMYK": 4, "Lab ": 3 }[this.space] ?? 0;
        if (!this.channels)
            throw new Error(`Espacio de color ICC no soportado: ${this.space}`);
        const n = buf.readUInt32BE(128);
        const tableSize = n * 12;
        if (!Number.isSafeInteger(tableSize) || tableSize > declaredSize - 132) {
            throw new Error("Perfil ICC corrupto: tabla de etiquetas truncada o fuera de los límites");
        }
        const tableEnd = 132 + tableSize;
        for (let i = 0; i < n; i++) {
            const p = 132 + i * 12;
            const signature = buf.toString("latin1", p, p + 4);
            const o = buf.readUInt32BE(p + 4), size = buf.readUInt32BE(p + 8);
            if (this.tags.has(signature))
                throw new Error(`Perfil ICC corrupto: etiqueta duplicada ${signature}`);
            if (o < tableEnd || o % 4 !== 0 || size < 8 || o > declaredSize || size > declaredSize - o) {
                throw new Error(`Perfil ICC corrupto: offset o tamaño no válido en etiqueta ${signature}`);
            }
            this.tags.set(signature, { o, size });
        }
        if (this.space === "RGB " && this.tags.has("rXYZ")) {
            const col = (t) => {
                const tag = this.tags.get(t);
                if (tag.size < 20 || buf.toString("latin1", tag.o, tag.o + 4) !== "XYZ ") {
                    throw new Error(`Perfil ICC corrupto: etiqueta ${t} no contiene un valor XYZ completo`);
                }
                const o = tag.o + 8;
                return [s15(buf, o), s15(buf, o + 4), s15(buf, o + 8)];
            };
            const r = col("rXYZ"), g = col("gXYZ"), b = col("bXYZ");
            this.matrix = [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]];
            this.trc = ["rTRC", "gTRC", "bTRC"].map((t) => {
                const tag = this.tags.get(t);
                if (!tag)
                    throw new Error(`Perfil ICC corrupto: falta etiqueta ${t}`);
                return readCurve(buf, tag.o, tag.o + tag.size).fn;
            });
        }
        else if (this.space === "GRAY" && this.tags.has("kTRC")) {
            const tag = this.tags.get("kTRC");
            this.trc = [readCurve(buf, tag.o, tag.o + tag.size).fn];
        }
    }
    static parse(b) { return new IccProfile(b); }
    lut(dir, intent) {
        const order = intent === "relative" || intent === "absolute" ? [1, 0] : intent === "saturation" ? [2, 0, 1] : [0, 1];
        for (const i of order) {
            const key = `${dir}${i}`;
            if (this.cache.has(key)) {
                const c = this.cache.get(key);
                if (c)
                    return c;
                continue;
            }
            const t = this.tags.get(key);
            if (!t) {
                this.cache.set(key, null);
                continue;
            }
            const sig = this.buf.toString("latin1", t.o, t.o + 4);
            let l;
            if (sig === "mft1")
                l = readMft(this.buf, t.o, false, t.size);
            else if (sig === "mft2")
                l = readMft(this.buf, t.o, true, t.size);
            else if (sig === "mAB " || sig === "mBA ")
                l = readMabba(this.buf, t.o, sig === "mBA ", this.pcs === "XYZ ", t.size);
            else {
                this.cache.set(key, null);
                continue;
            }
            this.cache.set(key, l);
            return l;
        }
        return null;
    }
    /** Valores de dispositivo (0-1) → XYZ D50. */
    toXyz(v, intent) {
        if (v.length !== this.channels || v.some((x) => !Number.isFinite(x) || x < 0 || x > 1)) {
            throw new RangeError(`Entrada ICC inválida: se esperan ${this.channels} canales finitos entre 0 y 1`);
        }
        const l = this.lut("A2B", intent);
        if (l)
            return decodePcs(l.pcsEnc, l.run(v));
        if (this.matrix && this.trc) {
            const lin = v.map((x, i) => this.trc[i](x)), m = this.matrix;
            return [m[0] * lin[0] + m[1] * lin[1] + m[2] * lin[2], m[3] * lin[0] + m[4] * lin[1] + m[5] * lin[2], m[6] * lin[0] + m[7] * lin[1] + m[8] * lin[2]];
        }
        if (this.trc && this.space === "GRAY") {
            const y = this.trc[0](v[0]);
            return [D50[0] * y, D50[1] * y, D50[2] * y];
        }
        throw new Error("El perfil ICC no permite convertir desde el dispositivo");
    }
    /** XYZ D50 → valores de dispositivo (0-1). */
    fromXyz(xyz, intent) {
        if (xyz.length !== 3 || xyz.some((x) => !Number.isFinite(x))) {
            throw new RangeError("Entrada ICC XYZ inválida: se esperan tres componentes finitos");
        }
        const l = this.lut("B2A", intent);
        if (l)
            return l.run(encodePcs(l.pcsEnc, xyz[0], xyz[1], xyz[2]));
        if (this.matrix && this.trc) {
            const m = inv3(this.matrix);
            const lin = [m[0] * xyz[0] + m[1] * xyz[1] + m[2] * xyz[2], m[3] * xyz[0] + m[4] * xyz[1] + m[5] * xyz[2], m[6] * xyz[0] + m[7] * xyz[1] + m[8] * xyz[2]];
            return lin.map((x, i) => invertCache(this.trc[i], i, this)(Math.min(1, Math.max(0, x))));
        }
        throw new Error("El perfil ICC no permite convertir hacia el dispositivo");
    }
    /** Descripción legible del perfil (etiqueta 'desc'). */
    description() {
        const t = this.tags.get("desc");
        if (!t)
            return "";
        try {
            const b = this.buf, sig = b.toString("latin1", t.o, t.o + 4);
            if (sig === "desc") {
                const n = b.readUInt32BE(t.o + 8);
                return b.toString("latin1", t.o + 12, t.o + 12 + Math.max(0, n - 1));
            }
            if (sig === "mluc") {
                const len = b.readUInt32BE(t.o + 20), off = b.readUInt32BE(t.o + 24);
                return Buffer.from(b.subarray(t.o + off, t.o + off + len)).swap16().toString("utf16le");
            }
        }
        catch { /* ignora */ }
        return "";
    }
    hasLut(dir) { return !!this.lut(dir, "perceptual"); }
}
exports.IccProfile = IccProfile;
const invMemo = new WeakMap();
function invertCache(fn, i, p) {
    let arr = invMemo.get(p);
    if (!arr) {
        arr = [];
        invMemo.set(p, arr);
    }
    return (arr[i] ??= invert(fn));
}
class ColorTransform {
    src;
    dst;
    opts;
    link = null;
    inCh;
    outCh;
    bpc = null;
    constructor(src, dst, opts = {}) {
        this.src = src;
        this.dst = dst;
        this.opts = opts;
        this.inCh = src.channels;
        this.outCh = dst.channels;
        const intent = opts.intent ?? "relative";
        if (opts.blackPointCompensation ?? intent === "relative") {
            const sBlack = this.blackOf(src, intent), dBlack = this.blackOf(dst, intent);
            this.bpc = { s: sBlack, o: dBlack };
        }
        if (this.inCh === 3)
            this.link = Clut.fromFunction(33, 3, this.outCh, (i, o) => this.exact(i, o));
        else if (this.inCh === 4)
            this.link = Clut.fromFunction(17, 4, this.outCh, (i, o) => this.exact(i, o));
    }
    /** Punto negro del perfil: colorante más oscuro, neutralizado y con L* máximo de 50 (criterio habitual). */
    blackOf(p, intent) {
        try {
            const dark = p.space === "CMYK" ? [1, 1, 1, 1] : new Array(p.channels).fill(0);
            const [X, Y, Z] = p.toXyz(dark, intent);
            const [L] = xyz2lab(X, Y, Z);
            return lab2xyz(Math.min(Math.max(L, 0), 50), 0, 0);
        }
        catch {
            return [0, 0, 0];
        }
    }
    exact(inp, out) {
        const intent = this.opts.intent ?? "relative";
        let xyz = this.src.toXyz(Array.from(inp), intent);
        if (this.bpc) {
            const { s, o } = this.bpc;
            xyz = xyz.map((v, i) => {
                const d = D50[i] - s[i];
                return d === 0 ? v : ((v - s[i]) * (D50[i] - o[i])) / d + o[i];
            });
        }
        const dev = this.dst.fromXyz(xyz, intent);
        for (let i = 0; i < this.outCh; i++)
            out[i] = Math.min(1, Math.max(0, dev[i]));
    }
    /** Convierte un color (componentes 0-1). */
    convertColor(v) {
        if (!Array.isArray(v) || v.length !== this.inCh ||
            v.some((x) => !Number.isFinite(x) || x < 0 || x > 1)) {
            throw new RangeError(`Entrada de transformación ICC inválida: se esperan ${this.inCh} canales finitos entre 0 y 1`);
        }
        const out = new Float64Array(this.outCh);
        // Las CLUT aceleradoras están optimizadas para RGB/CMYK. Los perfiles
        // monocromos (GRAY) conservan la ruta exacta sin interpolación.
        if (this.link)
            this.link.eval(v, out);
        else
            this.exact(v, out);
        return Array.from(out, (x) => Math.min(1, Math.max(0, x)));
    }
    /** Convierte un buffer de píxeles de 8 bits (entrelazado). */
    convertBytes(input) {
        if (!(input instanceof Uint8Array)) {
            throw new TypeError("El buffer ICC debe ser un Uint8Array");
        }
        if (input.length % this.inCh !== 0) {
            throw new RangeError(`Longitud de buffer ICC inválida: debe ser múltiplo de ${this.inCh} canales`);
        }
        const n = input.length / this.inCh;
        const out = new Uint8Array(n * this.outCh);
        const tmp = new Float64Array(this.outCh), inp = new Array(this.inCh).fill(0);
        let lastKey = -1, lastOut = [];
        for (let p = 0; p < n; p++) {
            let key = 0;
            for (let c = 0; c < this.inCh; c++) {
                const v = input[p * this.inCh + c];
                inp[c] = v / 255;
                key = key * 256 + v;
            }
            if (key !== lastKey) {
                if (this.link)
                    this.link.eval(inp, tmp);
                else
                    this.exact(inp, tmp);
                lastOut = Array.from(tmp, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255));
                lastKey = key;
            }
            for (let c = 0; c < this.outCh; c++)
                out[p * this.outCh + c] = lastOut[c];
        }
        return out;
    }
}
exports.ColorTransform = ColorTransform;
