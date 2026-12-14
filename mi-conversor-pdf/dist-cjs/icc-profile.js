"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ColorTransform = exports.IccProfile = exports.Clut = void 0;
const D50 = [0.9642, 1.0, 0.8249];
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
/** Lee y valida una tabla de transferencia de 8 o 16 bits. */
function readSampledCurve(b, o, count, bytes, limit) {
    const length = count * bytes;
    if (!Number.isInteger(count) || count < 2 || !Number.isSafeInteger(length) ||
        o < 0 || o > limit || length > limit - o)
        throw new Error("Curva ICC: tabla muestreada truncada");
    const values = new Float64Array(count);
    let previous = -1;
    for (let i = 0; i < count; i++) {
        const value = bytes === 1 ? b[o + i] / 255 : b.readUInt16BE(o + i * 2) / 65535;
        if (value < previous)
            throw new Error("Curva ICC: tabla de transferencia no monótona");
        values[i] = value;
        previous = value;
    }
    return tableCurve(values);
}
/** Lee una curva 'curv' o 'para' y devuelve la función y su tamaño en bytes. */
function readCurve(b, o, limit = b.length) {
    if (!Number.isInteger(o) || o < 0 || o + 12 > limit || limit > b.length)
        throw new Error("Curva ICC truncada");
    const sig = b.toString("latin1", o, o + 4);
    if (sig === "curv") {
        const n = b.readUInt32BE(o + 8);
        const size = 12 + n * 2;
        if (!Number.isSafeInteger(size) || size > limit - o)
            throw new Error("Curva ICC: tabla fuera de los límites");
        if (n === 0)
            return { fn: (x) => x, size: 12 };
        if (n === 1) {
            const g = b.readUInt16BE(o + 12) / 256;
            if (!(g > 0))
                throw new Error("Curva ICC: gamma debe ser positivo");
            return { fn: (x) => Math.pow(x, g), size: 14 };
        }
        if (n > 1_000_000)
            throw new Error("Curva ICC demasiado grande");
        return { fn: readSampledCurve(b, o + 12, n, 2, limit), size };
    }
    if (sig === "para") {
        const type = b.readUInt16BE(o + 8);
        const cnt = [1, 3, 4, 5, 7][type];
        if (cnt === undefined || o + 12 + cnt * 4 > limit)
            throw new Error("Curva ICC paramétrica inválida o truncada");
        const p = [];
        for (let i = 0; i < cnt; i++)
            p.push(s15(b, o + 12 + i * 4));
        const [gamma, a] = p;
        if (!p.every(Number.isFinite) || gamma <= 0 || (type > 0 && a <= 0))
            throw new Error("Curva ICC paramétrica: parámetros gamma/a no válidos");
        if (type >= 3 && (p[4] < 0 || p[4] > 1))
            throw new Error("Curva ICC paramétrica: umbral d fuera del intervalo 0–1");
        const fn = parametric(type, p);
        // Las TRC ICC representan transferencias monótonas. Muestrear el dominio
        // evita aceptar coeficientes que desbordan a Infinity/NaN al convertir.
        let previous = fn(0);
        if (!Number.isFinite(previous))
            throw new Error("Curva ICC paramétrica: resultado no finito");
        for (let i = 1; i <= 256; i++) {
            const value = fn(i / 256);
            if (!Number.isFinite(value) || value + 1e-10 < previous)
                throw new Error("Curva ICC paramétrica: función no finita o no monótona");
            previous = value;
        }
        return { fn, size: 12 + cnt * 4 };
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
        if (grid.length < 1 || grid.length > 4 || grid.some((g) => !Number.isInteger(g) || g < 2 || g > 255))
            throw new Error("CLUT: dimensiones de cuadrícula no válidas");
        if (!Number.isInteger(outCh) || outCh < 1 || outCh > 4)
            throw new Error("CLUT: número de canales de salida no válido");
        const cells = grid.reduce((a, g) => a * g, 1);
        if (!Number.isSafeInteger(cells) || cells * outCh !== data.length)
            throw new Error("CLUT: tamaño de datos incoherente");
        if (!(data instanceof Float32Array) || data.some((value) => !Number.isFinite(value)))
            throw new Error("CLUT: los datos deben ser un Float32Array con valores finitos");
    }
    static fromFunction(n, inCh, outCh, fn) {
        if (!Number.isInteger(n) || n < 2 || n > 255)
            throw new RangeError("CLUT: resolución por dimensión debe ser un entero entre 2 y 255");
        if (!Number.isInteger(inCh) || inCh < 1 || inCh > 4)
            throw new RangeError("CLUT: número de canales de entrada debe estar entre 1 y 4");
        if (!Number.isInteger(outCh) || outCh < 1 || outCh > 4)
            throw new RangeError("CLUT: número de canales de salida debe estar entre 1 y 4");
        if (typeof fn !== "function")
            throw new TypeError("CLUT: fn debe ser una función");
        const total = Math.pow(n, inCh);
        const valueCount = total * outCh;
        // Mantener el mismo límite de 64 MiB que el lector de CLUT ICC evita
        // reservar arrays gigantes antes de que el constructor pueda validarlos.
        if (!Number.isSafeInteger(valueCount) || valueCount * Float32Array.BYTES_PER_ELEMENT > 64 * 1024 * 1024)
            throw new RangeError("CLUT: tabla generada supera el límite de 64 MiB");
        const data = new Float32Array(valueCount);
        const idx = new Array(inCh).fill(0), inp = new Array(inCh).fill(0), out = new Array(outCh);
        for (let k = 0; k < total; k++) {
            let r = k;
            for (let d = inCh - 1; d >= 0; d--) {
                idx[d] = r % n;
                r = Math.floor(r / n);
                inp[d] = idx[d] / (n - 1);
            }
            out.fill(Number.NaN);
            fn(inp, out);
            for (let channel = 0; channel < outCh; channel++) {
                if (!Number.isFinite(out[channel]))
                    throw new Error(`CLUT: fn debe producir un valor finito para el canal ${channel}`);
                data[k * outCh + channel] = out[channel];
            }
        }
        return new Clut(new Array(inCh).fill(n), outCh, data);
    }
    tetra(base, strides, x, y, z, out, grid = this.grid) {
        const [g0, g1, g2] = [grid.length - 3, grid.length - 2, grid.length - 1].map((i) => grid[i]);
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
        if (!inp || inp.length !== this.grid.length)
            throw new Error(`CLUT: se esperaban ${this.grid.length} componentes de entrada`);
        for (let i = 0; i < inp.length; i++) {
            if (!Number.isFinite(inp[i]))
                throw new Error(`CLUT: componente de entrada ${i} no finito`);
        }
        if (!(out instanceof Float64Array) || out.length < this.outCh)
            throw new Error(`CLUT: el buffer de salida debe contener al menos ${this.outCh} componentes`);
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
        if (n === 1) {
            const f = clamp(inp[0]) * (this.grid[0] - 1);
            const i = Math.min(Math.floor(f), this.grid[0] - 2), r = f - i;
            const base = i * cell[0];
            for (let c = 0; c < o; c++)
                out[c] = this.data[base + c] + (this.data[base + cell[0] + c] - this.data[base + c]) * r;
            return;
        }
        if (n === 2) {
            const fx = clamp(inp[0]) * (this.grid[0] - 1), fy = clamp(inp[1]) * (this.grid[1] - 1);
            const x = Math.min(Math.floor(fx), this.grid[0] - 2), y = Math.min(Math.floor(fy), this.grid[1] - 2);
            const rx = fx - x, ry = fy - y, base = x * cell[0] + y * cell[1];
            for (let c = 0; c < o; c++) {
                const a = this.data[base + c], b = this.data[base + cell[0] + c];
                const d = this.data[base + cell[1] + c], e = this.data[base + cell[0] + cell[1] + c];
                out[c] = (a * (1 - rx) + b * rx) * (1 - ry) + (d * (1 - rx) + e * rx) * ry;
            }
            return;
        }
        if (n === 3) {
            this.tetra(0, cell, clamp(inp[0]), clamp(inp[1]), clamp(inp[2]), out);
            return;
        }
        if (n === 4) {
            const g0 = this.grid[0];
            const f0 = clamp(inp[0]) * (g0 - 1), i0 = Math.min(Math.floor(f0), g0 - 2), r0 = f0 - i0;
            const a = new Float64Array(o), b = new Float64Array(o);
            const sub = [cell[1], cell[2], cell[3]];
            const subGrid = this.grid.slice(1);
            this.tetra(i0 * cell[0], sub, clamp(inp[1]), clamp(inp[2]), clamp(inp[3]), a, subGrid);
            this.tetra((i0 + 1) * cell[0], sub, clamp(inp[1]), clamp(inp[2]), clamp(inp[3]), b, subGrid);
            for (let c = 0; c < o; c++)
                out[c] = a[c] + (b[c] - a[c]) * r0;
            return;
        }
        throw new Error("CLUT con un número de canales no soportado");
    }
}
exports.Clut = Clut;
function readClutData(b, o, grid, outCh, prec, limit = b.length) {
    if (grid.length < 1 || grid.length > 4 || grid.some((g) => !Number.isInteger(g) || g < 2 || g > 255))
        throw new Error("CLUT ICC: dimensiones no válidas");
    if (!Number.isInteger(outCh) || outCh < 1 || outCh > 4 || (prec !== 1 && prec !== 2))
        throw new Error("CLUT ICC: canales o precisión no válidos");
    const cells = grid.reduce((a, c) => a * c, 1);
    const total = cells * outCh, byteLength = total * prec;
    if (!Number.isSafeInteger(byteLength) || byteLength > 64 * 1024 * 1024 || o < 0 || o > limit || byteLength > limit - o)
        throw new Error("CLUT ICC: datos truncados o demasiado grandes");
    const data = new Float32Array(total);
    for (let i = 0; i < total; i++)
        data[i] = prec === 1 ? b[o + i] / 255 : b.readUInt16BE(o + i * 2) / 65535;
    return new Clut(grid, outCh, data);
}
function readMft(b, o, is16, pcsIsXyz, limit) {
    if (o < 0 || o + 48 > limit)
        throw new Error("LUT ICC truncada");
    const inCh = b[o + 8], outCh = b[o + 9], g = b[o + 10];
    if (inCh < 1 || inCh > 4 || outCh < 1 || outCh > 4 || g < 2)
        throw new Error("LUT ICC: dimensiones no válidas");
    if (!is16 && pcsIsXyz)
        throw new Error("LUT ICC mft1 con PCS XYZ ambiguo; se requiere mft2");
    let p = o + 48, nIn = 256, nOut = 256;
    if (is16) {
        if (p + 4 > limit)
            throw new Error("LUT ICC mft2 truncada");
        nIn = b.readUInt16BE(p);
        nOut = b.readUInt16BE(p + 2);
        p += 4;
        if (nIn < 2 || nOut < 2)
            throw new Error("LUT ICC mft2: tablas de curva insuficientes");
    }
    const bytes = is16 ? 2 : 1;
    const inputBytes = inCh * nIn * bytes;
    if (!Number.isSafeInteger(inputBytes) || inputBytes > limit - p)
        throw new Error("LUT ICC: tablas de entrada truncadas");
    const inCurves = [];
    for (let c = 0; c < inCh; c++)
        inCurves.push(readSampledCurve(b, p + c * nIn * bytes, nIn, bytes, limit));
    p += inputBytes;
    const clut = readClutData(b, p, new Array(inCh).fill(g), outCh, bytes, limit);
    p += Math.pow(g, inCh) * outCh * bytes;
    const outputBytes = outCh * nOut * bytes;
    if (outputBytes > limit - p)
        throw new Error("LUT ICC: tablas de salida truncadas");
    const outCurves = [];
    for (let c = 0; c < outCh; c++)
        outCurves.push(readSampledCurve(b, p + c * nOut * bytes, nOut, bytes, limit));
    const tmp = new Float64Array(outCh);
    return {
        inCh, outCh, pcsEnc: is16 ? (pcsIsXyz ? "xyz16" : "lab16legacy") : "lab8",
        run: (v) => { clut.eval(v.map((x, i) => inCurves[i](x)), tmp); return Array.from(tmp, (x, i) => outCurves[i](x)); },
    };
}
function readMabba(b, o, isBtoA, pcsIsXyz, limit) {
    if (o < 0 || o + 32 > limit)
        throw new Error("LUT ICC mAB/mBA truncada");
    const inCh = b[o + 8], outCh = b[o + 9];
    if (isBtoA ? (inCh !== 3 || ![1, 3, 4].includes(outCh)) : (![1, 3, 4].includes(inCh) || outCh !== 3))
        throw new Error("LUT ICC mAB/mBA: canales incompatibles con el PCS");
    const offB = b.readUInt32BE(o + 12), offMat = b.readUInt32BE(o + 16), offM = b.readUInt32BE(o + 20), offC = b.readUInt32BE(o + 24), offA = b.readUInt32BE(o + 28);
    const offsets = [offB, offMat, offM, offC, offA].filter((off) => off !== 0);
    if (offsets.some((off) => off < 32 || off % 4 !== 0 || off > limit - o) ||
        new Set(offsets).size !== offsets.length)
        throw new Error("LUT ICC: desplazamientos de secciones inválidos o duplicados");
    const sectionLimit = (off) => {
        const next = offsets.filter((candidate) => candidate > off).sort((a, b) => a - b)[0];
        return next === undefined ? limit : o + next;
    };
    const curves = (off, n) => {
        if (!off)
            return null;
        let p = o + off;
        const end = sectionLimit(off);
        const out = [];
        for (let i = 0; i < n; i++) {
            const c = readCurve(b, p, end);
            out.push(c.fn);
            p += (c.size + 3) & ~3;
            if (p > end)
                throw new Error("LUT ICC: curvas truncadas o solapadas con otra sección");
        }
        return out;
    };
    const chB = curves(offB, isBtoA ? inCh : outCh);
    const chM = curves(offM, 3);
    const chA = curves(offA, isBtoA ? outCh : inCh);
    let mat = null;
    if (offMat) {
        const p = o + offMat;
        const end = sectionLimit(offMat);
        if (p > end || 48 > end - p)
            throw new Error("LUT ICC: matriz truncada o solapada con otra sección");
        mat = [];
        for (let i = 0; i < 12; i++)
            mat.push(s15(b, p + i * 4));
    }
    let clut = null;
    if (offC) {
        const gp = o + offC, clutInCh = isBtoA ? 3 : inCh;
        const end = sectionLimit(offC);
        if (gp > end || 20 > end - gp)
            throw new Error("LUT ICC: cabecera CLUT truncada");
        const grid = [];
        for (let i = 0; i < clutInCh; i++)
            grid.push(b[gp + i]);
        clut = readClutData(b, gp + 20, grid, isBtoA ? outCh : 3, b[gp + 16], end);
    }
    const applyC = (cs, v) => (cs ? v.map((x, i) => cs[i](x)) : v);
    const applyMat = (v) => mat ? [0, 1, 2].map((r) => mat[r * 3] * v[0] + mat[r * 3 + 1] * v[1] + mat[r * 3 + 2] * v[2] + mat[9 + r]) : v;
    const tmp = new Float64Array(isBtoA ? outCh : 3);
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
function assertIntent(intent) {
    if (intent !== "perceptual" && intent !== "relative" && intent !== "saturation" && intent !== "absolute")
        throw new RangeError(`Intención de renderizado ICC no válida: ${String(intent)}`);
}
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
    return [(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det, (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det, (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det];
};
// ---------------------------------------------------------------- perfil
class IccProfile {
    space;
    pcs;
    version;
    channels;
    tags = new Map();
    matrix = null; // columnas rXYZ,gXYZ,bXYZ
    trc = null;
    whitePoint = [...D50];
    cache = new Map();
    buf;
    constructor(buf) {
        if (!Buffer.isBuffer(buf) || buf.length < 132 || buf.toString("latin1", 36, 40) !== "acsp")
            throw new Error("Perfil ICC no válido");
        const declaredSize = buf.readUInt32BE(0);
        if (declaredSize < 132 || declaredSize > buf.length)
            throw new Error("Perfil ICC dañado: tamaño declarado fuera de los límites");
        // Congela una instantánea del perfil: el llamador no puede cambiar las
        // etiquetas después de validar offsets, tamaños y curvas.
        buf = Buffer.from(buf.subarray(0, declaredSize));
        this.buf = buf;
        this.version = buf[8];
        this.space = buf.toString("latin1", 16, 20);
        this.pcs = buf.toString("latin1", 20, 24);
        this.channels = { "GRAY": 1, "RGB ": 3, "CMYK": 4, "Lab ": 3 }[this.space] ?? 0;
        if (!this.channels)
            throw new Error(`Espacio de color ICC no soportado: ${this.space}`);
        if (this.pcs !== "XYZ " && this.pcs !== "Lab ")
            throw new Error(`Espacio PCS ICC no soportado: ${this.pcs}`);
        const n = buf.readUInt32BE(128);
        if (n > Math.floor((declaredSize - 132) / 12))
            throw new Error("Perfil ICC dañado: tabla de etiquetas truncada");
        const tableEnd = 132 + n * 12;
        const ranges = [];
        for (let i = 0; i < n; i++) {
            const p = 132 + i * 12;
            const sig = buf.toString("latin1", p, p + 4);
            const o = buf.readUInt32BE(p + 4), size = buf.readUInt32BE(p + 8);
            if (this.tags.has(sig))
                throw new Error(`Perfil ICC ambiguo: etiqueta duplicada '${sig}'`);
            if (size < 8 || o < tableEnd || o > declaredSize || size > declaredSize - o || o % 4 !== 0)
                throw new Error(`Perfil ICC dañado: etiqueta '${sig}' fuera de los límites o sin alineación`);
            const end = o + size;
            for (const range of ranges) {
                const overlaps = o < range.end && range.start < end;
                const shared = o === range.start && end === range.end;
                if (overlaps && !shared)
                    throw new Error(`Perfil ICC dañado: etiqueta '${sig}' se solapa con otra etiqueta`);
            }
            ranges.push({ start: o, end });
            this.tags.set(sig, { o, size });
        }
        const readXyzTag = (name) => {
            const t = this.tags.get(name);
            if (!t || t.size < 20 || buf.toString("latin1", t.o, t.o + 4) !== "XYZ ")
                throw new Error(`Perfil ICC incompleto: etiqueta ${name} inválida`);
            const xyz = [s15(buf, t.o + 8), s15(buf, t.o + 12), s15(buf, t.o + 16)];
            if (xyz.some((value) => !Number.isFinite(value)))
                throw new Error(`Perfil ICC inválido: etiqueta ${name} contiene valores XYZ no finitos`);
            return xyz;
        };
        if (this.space === "RGB " && ["rXYZ", "gXYZ", "bXYZ", "rTRC", "gTRC", "bTRC"].every((t) => this.tags.has(t))) {
            const r = readXyzTag("rXYZ"), g = readXyzTag("gXYZ"), b = readXyzTag("bXYZ");
            this.matrix = [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]];
            this.trc = ["rTRC", "gTRC", "bTRC"].map((name) => {
                const t = this.tags.get(name);
                return readCurve(buf, t.o, t.o + t.size).fn;
            });
            const m = this.matrix;
            const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
            if (!Number.isFinite(det) || Math.abs(det) < 1e-12)
                throw new Error("Perfil ICC inválido: matriz RGB singular");
        }
        else if (this.space === "GRAY" && this.tags.has("kTRC")) {
            const t = this.tags.get("kTRC");
            this.trc = [readCurve(buf, t.o, t.o + t.size).fn];
            if (this.tags.has("wtpt")) {
                this.whitePoint = readXyzTag("wtpt");
                if (this.whitePoint.some((value) => value <= 0))
                    throw new Error("Perfil ICC inválido: punto blanco XYZ debe ser positivo");
            }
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
                l = readMft(this.buf, t.o, false, this.pcs === "XYZ ", t.o + t.size);
            else if (sig === "mft2")
                l = readMft(this.buf, t.o, true, this.pcs === "XYZ ", t.o + t.size);
            else if (sig === "mAB " || sig === "mBA ")
                l = readMabba(this.buf, t.o, sig === "mBA ", this.pcs === "XYZ ", t.o + t.size);
            else {
                this.cache.set(key, null);
                continue;
            }
            const channelsMatch = dir === "A2B"
                ? l.inCh === this.channels && l.outCh === 3
                : l.inCh === 3 && l.outCh === this.channels;
            if (!channelsMatch)
                throw new Error(`LUT ICC ${key}: número de canales incompatible con el perfil`);
            this.cache.set(key, l);
            return l;
        }
        return null;
    }
    /** Valores de dispositivo (0-1) → XYZ D50. */
    toXyz(v, intent) {
        assertIntent(intent);
        if (!Array.isArray(v) || v.length !== this.channels || v.some((x) => !Number.isFinite(x)))
            throw new Error(`Se esperaban ${this.channels} componentes ICC finitos`);
        const input = v.map((x) => Math.min(1, Math.max(0, x)));
        const l = this.lut("A2B", intent);
        if (l)
            return decodePcs(l.pcsEnc, l.run(input));
        if (this.matrix && this.trc) {
            const lin = input.map((x, i) => this.trc[i](x)), m = this.matrix;
            return [m[0] * lin[0] + m[1] * lin[1] + m[2] * lin[2], m[3] * lin[0] + m[4] * lin[1] + m[5] * lin[2], m[6] * lin[0] + m[7] * lin[1] + m[8] * lin[2]];
        }
        if (this.trc && this.space === "GRAY") {
            const y = this.trc[0](input[0]);
            return [this.whitePoint[0] * y, this.whitePoint[1] * y, this.whitePoint[2] * y];
        }
        throw new Error("El perfil ICC no permite convertir desde el dispositivo");
    }
    /** XYZ D50 → valores de dispositivo (0-1). */
    fromXyz(xyz, intent) {
        assertIntent(intent);
        if (!Array.isArray(xyz) || xyz.length !== 3 || xyz.some((x) => !Number.isFinite(x)))
            throw new Error("Se esperaban tres componentes XYZ finitos");
        const l = this.lut("B2A", intent);
        if (l)
            return l.run(encodePcs(l.pcsEnc, xyz[0], xyz[1], xyz[2]));
        if (this.matrix && this.trc) {
            const m = inv3(this.matrix);
            const lin = [m[0] * xyz[0] + m[1] * xyz[1] + m[2] * xyz[2], m[3] * xyz[0] + m[4] * xyz[1] + m[5] * xyz[2], m[6] * xyz[0] + m[7] * xyz[1] + m[8] * xyz[2]];
            return lin.map((x, i) => invertCache(this.trc[i], i, this)(Math.min(1, Math.max(0, x))));
        }
        if (this.trc && this.space === "GRAY") {
            return [invertCache(this.trc[0], 0, this)(Math.min(1, Math.max(0, xyz[1] / this.whitePoint[1])))];
        }
        throw new Error("El perfil ICC no permite convertir hacia el dispositivo");
    }
    /** Descripción legible del perfil (etiqueta 'desc'). */
    description() {
        const t = this.tags.get("desc");
        if (!t || t.size < 8)
            return "";
        try {
            const b = this.buf;
            const sig = b.toString("latin1", t.o, t.o + 4);
            if (sig === "desc") {
                if (t.size < 12)
                    return "";
                const n = b.readUInt32BE(t.o + 8);
                if (n < 1 || n > t.size - 12)
                    return "";
                return b.toString("latin1", t.o + 12, t.o + 12 + n - 1);
            }
            if (sig === "mluc") {
                if (t.size < 28)
                    return "";
                const count = b.readUInt32BE(t.o + 8), recordSize = b.readUInt32BE(t.o + 12);
                if (count < 1 || recordSize !== 12 || count > Math.floor((t.size - 16) / recordSize))
                    return "";
                const record = t.o + 16, len = b.readUInt32BE(record + 4), off = b.readUInt32BE(record + 8);
                const dataStart = 16 + count * recordSize;
                if (len % 2 !== 0 || off < dataStart || off % 2 !== 0 || off > t.size || len > t.size - off)
                    return "";
                return Buffer.from(b.subarray(t.o + off, t.o + off + len)).swap16().toString("utf16le");
            }
        }
        catch { /* ignora metadatos descriptivos malformados */ }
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
        if (v.length !== this.inCh || v.some((x) => !Number.isFinite(x)))
            throw new Error(`Se esperaban ${this.inCh} componentes ICC finitos`);
        const input = v.map((x) => Math.min(1, Math.max(0, x)));
        const o = new Float64Array(this.outCh);
        if (this.link)
            this.link.eval(input, o);
        else
            this.exact(input, o);
        return Array.from(o, (x) => Math.min(1, Math.max(0, x)));
    }
    /** Convierte un buffer de píxeles de 8 bits (entrelazado). */
    convertBytes(input) {
        if (input.length % this.inCh !== 0)
            throw new Error(`El buffer ICC debe contener múltiplos de ${this.inCh} canales`);
        const n = input.length / this.inCh, out = new Uint8Array(n * this.outCh);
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
