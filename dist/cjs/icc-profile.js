"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ColorTransform = exports.IccProfile = exports.Clut = void 0;
const VALID_INTENTS = new Set(["perceptual", "relative", "saturation", "absolute"]);
function assertIntent(value) {
    if (typeof value !== "string" || !VALID_INTENTS.has(value)) {
        throw new Error("Intención de renderizado ICC no válida; use perceptual, relative, saturation o absolute.");
    }
}
function assertXyz(value) {
    if (!Array.isArray(value) || value.length !== 3) {
        throw new Error("PCS XYZ ICC debe contener exactamente tres componentes finitos.");
    }
    // Array.prototype.some() skips sparse slots; inspect each required PCS channel.
    for (let index = 0; index < 3; index++) {
        const component = value[index];
        if (typeof component !== "number" || !Number.isFinite(component)) {
            throw new Error("PCS XYZ ICC debe contener exactamente tres componentes finitos.");
        }
    }
}
const D50 = [0.9642, 1.0, 0.8249];
// ---------------------------------------------------------------- curvas
function s15(b, o) { return b.readInt32BE(o) / 65536; }
function parametric(type, p) {
    const [g, a, b, c, d, e, f] = p;
    let curve;
    switch (type) {
        case 0:
            curve = (x) => Math.pow(x, g);
            break;
        case 1:
            curve = (x) => (x >= -b / a ? Math.pow(Math.max(a * x + b, 0), g) : 0);
            break;
        case 2:
            curve = (x) => (x >= -b / a ? Math.pow(Math.max(a * x + b, 0), g) + c : c);
            break;
        case 3:
            curve = (x) => (x >= d ? Math.pow(Math.max(a * x + b, 0), g) : c * x);
            break;
        default: curve = (x) => (x >= d ? Math.pow(Math.max(a * x + b, 0), g) + e : c * x + f);
    }
    // ICC parametric curves are evaluated in the normalized [0,1] domain;
    // results outside the normalized range are clipped, not rejected.
    return (x) => Math.min(1, Math.max(0, curve(x)));
}
function tableCurve(t) {
    const n = t.length;
    const curve = (x) => {
        if (x <= 0)
            return t[0];
        if (x >= 1)
            return t[n - 1];
        const p = x * (n - 1), i = Math.floor(p), r = p - i;
        return t[i] + (t[i + 1] - t[i]) * r;
    };
    // Sampled ICC TRCs are piecewise linear between their encoded entries.
    // Invert the original table directly in O(log n), retaining every sample
    // instead of approximating it with a smaller, fixed-resolution LUT.
    curve.inverse = (y) => {
        // The upper-bound search below needs a sentinel above the final sample.
        // When the target equals a trailing plateau (including a fully constant
        // curve), its rightmost valid inverse is the final table coordinate.
        if (y >= t[n - 1])
            return 1;
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) {
            const middle = (lo + hi) >> 1;
            if (t[middle] <= y)
                lo = middle;
            else
                hi = middle;
        }
        const delta = t[hi] - t[lo];
        const fraction = delta > 0 ? Math.min(1, Math.max(0, (y - t[lo]) / delta)) : 0;
        return Math.min(1, Math.max(0, (lo + fraction) / (n - 1)));
    };
    return curve;
}
/** Lee una tabla de curva LUT y verifica la monotonicidad de todas sus muestras codificadas. */
function readLutCurveTable(b, offset, count, bytesPer, limit) {
    const byteLength = count * bytesPer;
    if (!Number.isSafeInteger(byteLength) || count < 2 ||
        (bytesPer !== 1 && bytesPer !== 2) ||
        !Number.isSafeInteger(offset) || offset < 0 ||
        !Number.isSafeInteger(limit) || limit > b.length ||
        offset > limit - byteLength) {
        throw new Error("Tabla de curva LUT ICC truncada o fuera de los límites");
    }
    const values = new Float64Array(count);
    let previous = -1;
    for (let i = 0; i < count; i++) {
        const value = bytesPer === 1
            ? b[offset + i] / 255
            : b.readUInt16BE(offset + i * 2) / 65535;
        if (value < previous) {
            throw new Error("Tabla de curva LUT ICC no monótona");
        }
        values[i] = value;
        previous = value;
    }
    return tableCurve(values);
}
/** Rechaza curvas TRC que puedan producir NaN, infinito, valores fuera de rango o inversión ambigua. */
function checkedToneCurve(fn) {
    const samples = 1024;
    let previous = fn(0);
    if (!Number.isFinite(previous) || previous < 0 || previous > 1) {
        throw new Error("Curva ICC no finita o fuera del rango normalizado");
    }
    for (let i = 1; i <= samples; i++) {
        const value = fn(i / samples);
        if (!Number.isFinite(value) || value < 0 || value > 1 || value + 1e-9 < previous) {
            throw new Error("Curva ICC no monótona, no finita o fuera del rango normalizado");
        }
        previous = value;
    }
    return fn;
}
/** Lee una curva 'curv' o 'para' y devuelve la función y su tamaño en bytes. */
function readCurve(b, o, limit = b.length) {
    if (!Number.isSafeInteger(o) || o < 0 || limit > b.length || o > limit - 12)
        throw new Error("Curva ICC truncada");
    const sig = b.toString("latin1", o, o + 4);
    if (sig === "curv" || sig === "para") {
        if (b.readUInt32BE(o + 4) !== 0) {
            throw new Error(`Etiqueta ICC ${sig} contiene bytes reservados distintos de cero`);
        }
        if (sig === "para" && b.readUInt16BE(o + 10) !== 0) {
            throw new Error("Curva paramétrica ICC contiene bytes reservados distintos de cero");
        }
    }
    if (sig === "curv") {
        const n = b.readUInt32BE(o + 8);
        if (n === 0)
            return { fn: checkedToneCurve((x) => x), size: 12 };
        if (n === 1) {
            if (o > limit - 14)
                throw new Error("Curva ICC truncada");
            const g = b.readUInt16BE(o + 12) / 256;
            if (!Number.isFinite(g) || g <= 0)
                throw new Error("Gamma ICC debe ser un valor positivo");
            return { fn: checkedToneCurve((x) => Math.pow(x, g)), size: 14 };
        }
        // Bound decoded memory independently of the encoded profile size:
        // Float64 samples amplify the 16-bit ICC table by 4x, and hostile profiles
        // must not force multi-gigabyte allocations during parsing.
        if (n > 1_000_000)
            throw new Error("Tabla de curva ICC supera el límite de seguridad de 1000000 muestras");
        if (n > Math.floor((limit - o - 12) / 2))
            throw new Error("Tabla de curva ICC fuera de los límites del perfil");
        const t = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            t[i] = b.readUInt16BE(o + 12 + i * 2) / 65535;
            // A sampled TRC is piecewise linear between every stored entry. Checking
            // only a fixed set of evaluation points can miss narrow reversals in
            // large tables, so validate the complete encoded sequence exactly.
            if (i > 0 && t[i] < t[i - 1]) {
                throw new Error("Curva ICC no monótona: tabla de muestras");
            }
        }
        return { fn: checkedToneCurve(tableCurve(t)), size: 12 + n * 2 };
    }
    if (sig === "para") {
        const type = b.readUInt16BE(o + 8);
        const cnt = [1, 3, 4, 5, 7][type];
        if (cnt === undefined || o > limit - 12 - cnt * 4)
            throw new Error("Curva paramétrica ICC truncada o no válida");
        const p = [];
        for (let i = 0; i < cnt; i++)
            p.push(s15(b, o + 12 + i * 4));
        if (!Number.isFinite(p[0]) || p[0] <= 0)
            throw new Error("Gamma de curva paramétrica ICC debe ser positivo");
        // ICC.1:2022 notes that non-positive a values and a type-3/4
        // threshold below -b/a can make the power branch undefined (complex).
        // Reject those parameter sets rather than silently accepting a sampled
        // curve whose behavior is undefined over part of [0,1].
        if (type >= 1 && (!Number.isFinite(p[1]) || p[1] <= 0)) {
            throw new Error("Parámetro a de curva paramétrica ICC debe ser positivo");
        }
        if ((type === 3 || type === 4) && p[4] < -p[2] / p[1]) {
            throw new Error("Umbral d de curva paramétrica ICC produce una potencia indefinida");
        }
        // Types 3 and 4 have a linear lower branch (c*x, optionally +f).
        // A negative slope makes the TRC decrease before the threshold; do not
        // rely on a finite sampling grid to detect that invalid interval.
        if ((type === 3 || type === 4) && p[3] < 0) {
            throw new Error("Pendiente c de curva paramétrica ICC debe ser no negativa");
        }
        // Types 3 and 4 switch from a linear lower branch to a power upper
        // branch at d. Both branches can be individually monotone while the
        // switch itself jumps down; a finite uniform sampling grid can miss
        // that discontinuity when d falls between sample points.
        if ((type === 3 || type === 4) && p[4] > 0 && p[4] <= 1) {
            const d = p[4];
            const lower = p[3] * d + (type === 4 ? p[6] : 0);
            const upper = Math.pow(Math.max(p[1] * d + p[2], 0), p[0]) + (type === 4 ? p[5] : 0);
            const clippedLower = Math.min(1, Math.max(0, lower));
            const clippedUpper = Math.min(1, Math.max(0, upper));
            if (clippedUpper + 1e-9 < clippedLower) {
                throw new Error("Curva paramétrica ICC no monótona en el umbral d");
            }
        }
        return { fn: checkedToneCurve(parametric(type, p)), size: 12 + cnt * 4 };
    }
    throw new Error(`Curva ICC desconocida: ${sig}`);
}
/** Inversa numérica de una curva monótona.
 * Busca directamente sobre la curva original: una tabla inversa fija de 4096
 * puntos puede borrar transiciones estrechas de TRC ICC de alta resolución.
 */
function invert(fn) {
    if (fn.inverse)
        return fn.inverse;
    // Parametric TRCs do not have an encoded sample table to search. Resolve
    // their inverse directly against the original monotone function.
    return (y) => {
        const first = fn(0), last = fn(1);
        if (y < first)
            return 0;
        if (y > last)
            return 1;
        // Upper-bound bisection preserves the right-edge convention for plateaus.
        let lo = 0, hi = 1;
        for (let iteration = 0; iteration < 40; iteration++) {
            const middle = (lo + hi) / 2;
            if (fn(middle) <= y)
                lo = middle;
            else
                hi = middle;
        }
        const lowValue = fn(lo), highValue = fn(hi);
        const delta = highValue - lowValue;
        const fraction = delta > 0 ? Math.min(1, Math.max(0, (y - lowValue) / delta)) : 0;
        return Math.min(1, Math.max(0, lo + (hi - lo) * fraction));
    };
}
// Internal ownership token: only module code that freshly allocated a sample
// buffer may skip the defensive copy performed by the public constructor.
const CLUT_OWNED_SAMPLES = Symbol("CLUT_OWNED_SAMPLES");
// ---------------------------------------------------------------- CLUT
function clampClutInput(value) {
    return value < 0 ? 0 : value > 1 ? 1 : value;
}
class Clut {
    grid;
    outCh;
    samples;
    // Precomputed cell strides and reusable 4D interpolation workspaces avoid
    // allocating arrays for every pixel during large ICC raster conversions.
    cellStrides;
    subGrid4;
    subStrides4;
    scratchFractions;
    /** Defensive snapshot; mutations to the returned array never affect eval(). */
    get data() {
        return new Float32Array(this.samples);
    }
    constructor(grid, outCh, data, ownership) {
        if (!Array.isArray(grid) || grid.length < 1 || grid.length > 4) {
            throw new Error("CLUT ICC con dimensiones de rejilla no válidas");
        }
        // Array.from también inspecciona huecos de arrays dispersos (some/reduce los omiten).
        const safeGrid = Array.from(grid);
        if (safeGrid.some((size) => !Number.isInteger(size) || size < 2 || size > 255)) {
            throw new Error("CLUT ICC con dimensiones de rejilla no válidas");
        }
        if (!Number.isInteger(outCh) || outCh < 1 || outCh > 4) {
            throw new Error("CLUT ICC con número de canales de salida no válido");
        }
        if (!(data instanceof Float32Array)) {
            throw new Error("Datos CLUT ICC truncados, excesivos o con longitud incoherente");
        }
        // Validate the expected sample count before copying caller-owned memory.
        // Otherwise a tiny grid paired with a huge typed array could force a large
        // allocation merely to be rejected moments later.
        const cells = safeGrid.reduce((product, size) => product * size, 1);
        const expected = cells * outCh;
        if (!Number.isSafeInteger(expected) || expected > 8_000_000 || data.length !== expected) {
            throw new Error("Datos CLUT ICC truncados, excesivos o con longitud incoherente");
        }
        // Public callers retain defensive-copy semantics. Only parser-owned buffers
        // created locally by this module may be adopted without another allocation.
        const safeData = ownership === CLUT_OWNED_SAMPLES ? data : new Float32Array(data);
        for (let i = 0; i < safeData.length; i++) {
            if (!Number.isFinite(safeData[i]) || safeData[i] < 0 || safeData[i] > 1) {
                throw new Error("Datos CLUT ICC deben ser finitos y estar en el rango normalizado [0,1]");
            }
        }
        this.grid = Object.freeze(safeGrid);
        this.outCh = outCh;
        this.samples = safeData;
        const strides = new Array(safeGrid.length);
        let stride = 1;
        for (let dimension = safeGrid.length - 1; dimension >= 0; dimension--) {
            strides[dimension] = stride * outCh;
            stride *= safeGrid[dimension];
        }
        this.cellStrides = strides;
        this.subGrid4 = safeGrid.length === 4 ? safeGrid.slice(1) : [];
        this.subStrides4 = safeGrid.length === 4 ? strides.slice(1) : [];
        this.scratchFractions = new Float64Array(4);
    }
    static fromOwnedSamples(grid, outCh, data) {
        return new Clut(grid, outCh, data, CLUT_OWNED_SAMPLES);
    }
    static fromFunction(n, inCh, outCh, fn) {
        if (!Number.isInteger(n) || n < 2 || n > 33 ||
            !Number.isInteger(inCh) || inCh < 1 || inCh > 4 ||
            !Number.isInteger(outCh) || outCh < 1 || outCh > 4 ||
            typeof fn !== "function") {
            throw new Error("CLUT ICC con dimensiones o función de muestreo no válidas");
        }
        const total = Math.pow(n, inCh);
        if (!Number.isSafeInteger(total) || total * outCh > 8_000_000) {
            throw new Error("CLUT ICC excede el límite de muestras admitido");
        }
        const data = new Float32Array(total * outCh);
        const idx = new Array(inCh).fill(0), inp = new Array(inCh).fill(0), out = new Array(outCh).fill(0);
        for (let k = 0; k < total; k++) {
            let r = k;
            for (let d = inCh - 1; d >= 0; d--) {
                idx[d] = r % n;
                r = Math.floor(r / n);
                inp[d] = idx[d] / (n - 1);
            }
            // Cada muestra debe escribir todos sus canales: evita reutilizar por accidente
            // valores de la muestra anterior cuando un callback deja una salida sin asignar.
            out.fill(Number.NaN);
            fn(inp, out);
            for (let c = 0; c < outCh; c++) {
                const value = out[c];
                // Validate before Float32 assignment: typed-array writes coerce strings,
                // booleans and null into numbers, which must not become valid ICC samples.
                if (typeof value !== "number" || !Number.isFinite(value)) {
                    throw new Error("Muestra CLUT ICC debe contener únicamente números finitos");
                }
                if (value < 0 || value > 1) {
                    throw new Error("Muestra CLUT ICC fuera del rango normalizado [0,1]");
                }
                data[k * outCh + c] = value;
            }
        }
        return Clut.fromOwnedSamples(new Array(inCh).fill(n), outCh, data);
    }
    tetra(base, strides, grid, x, y, z, out) {
        const [g0, g1, g2] = grid;
        const fx = x * (g0 - 1), fy = y * (g1 - 1), fz = z * (g2 - 1);
        const x0 = Math.min(Math.floor(fx), g0 - 2 < 0 ? 0 : g0 - 2), y0 = Math.min(Math.floor(fy), g1 - 2 < 0 ? 0 : g1 - 2), z0 = Math.min(Math.floor(fz), g2 - 2 < 0 ? 0 : g2 - 2);
        const rx = fx - x0, ry = fy - y0, rz = fz - z0;
        const [sx, sy, sz] = strides;
        const o = this.outCh, d = this.samples;
        const p = base + x0 * sx + y0 * sy + z0 * sz;
        const i000 = p, i100 = p + sx, i010 = p + sy, i001 = p + sz, i110 = p + sx + sy, i101 = p + sx + sz, i011 = p + sy + sz, i111 = p + sx + sy + sz;
        for (let c = 0; c < o; c++) {
            const a = d[i000 + c], b100 = d[i100 + c], b010 = d[i010 + c], b001 = d[i001 + c];
            const b110 = d[i110 + c], b101 = d[i101 + c], b011 = d[i011 + c], b111 = d[i111 + c];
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
    /** Interpolación tetraédrica para 3 entradas y multilineal para 4 entradas. */
    eval(inp, out) {
        const n = this.grid.length, o = this.outCh;
        if (!inp || typeof inp.length !== "number" || inp.length !== n) {
            throw new Error("Entrada CLUT ICC debe contener exactamente los canales requeridos");
        }
        if (!(out instanceof Float64Array) || out.length < o) {
            throw new Error("Salida CLUT ICC debe ser Float64Array con capacidad para todos los canales");
        }
        for (let i = 0; i < n; i++) {
            if (!Number.isFinite(inp[i])) {
                throw new Error("Entrada CLUT ICC contiene componentes no finitos");
            }
        }
        // Cell strides are immutable after construction; reuse them for every sample.
        if (n === 1) {
            const g = this.grid[0], f = clampClutInput(inp[0]) * (g - 1);
            const i = Math.min(Math.floor(f), g - 2), r = f - i;
            for (let c = 0; c < o; c++) {
                const a = this.samples[i * o + c], b = this.samples[(i + 1) * o + c];
                out[c] = a + (b - a) * r;
            }
            return;
        }
        if (n === 2) {
            const [gx, gy] = this.grid;
            const fx = clampClutInput(inp[0]) * (gx - 1), fy = clampClutInput(inp[1]) * (gy - 1);
            const x = Math.min(Math.floor(fx), gx - 2), y = Math.min(Math.floor(fy), gy - 2);
            const rx = fx - x, ry = fy - y;
            const base = x * this.cellStrides[0] + y * this.cellStrides[1];
            for (let c = 0; c < o; c++) {
                const a = this.samples[base + c], b = this.samples[base + this.cellStrides[0] + c];
                const d = this.samples[base + this.cellStrides[1] + c], e = this.samples[base + this.cellStrides[0] + this.cellStrides[1] + c];
                const top = a + (b - a) * rx, bottom = d + (e - d) * rx;
                out[c] = top + (bottom - top) * ry;
            }
            return;
        }
        if (n === 3) {
            this.tetra(0, this.cellStrides, this.grid, clampClutInput(inp[0]), clampClutInput(inp[1]), clampClutInput(inp[2]), out);
            return;
        }
        if (n === 4) {
            // ICC 4D CLUTs require interpolation across all four device dimensions.
            // Extending a 3D tetrahedron with a linear fourth axis is not equivalent:
            // it loses multilinear cross terms (for example C×M×Y×K interactions).
            // Accumulate the 16 cell corners directly, without per-pixel allocations.
            let base = 0;
            const fractions = this.scratchFractions;
            for (let dimension = 0; dimension < 4; dimension++) {
                const size = this.grid[dimension];
                const position = clampClutInput(inp[dimension]) * (size - 1);
                const cell = Math.min(Math.floor(position), size - 2);
                fractions[dimension] = position - cell;
                base += cell * this.cellStrides[dimension];
            }
            out.fill(0, 0, o);
            for (let corner = 0; corner < 16; corner++) {
                let offset = base, weight = 1;
                for (let dimension = 0; dimension < 4; dimension++) {
                    const upper = (corner & (1 << dimension)) !== 0;
                    if (upper) {
                        offset += this.cellStrides[dimension];
                        weight *= fractions[dimension];
                    }
                    else {
                        weight *= 1 - fractions[dimension];
                    }
                }
                if (weight === 0)
                    continue;
                for (let channel = 0; channel < o; channel++) {
                    out[channel] += this.samples[offset + channel] * weight;
                }
            }
            return;
        }
        throw new Error("CLUT con un número de canales no soportado");
    }
}
exports.Clut = Clut;
function clutSampleSize(grid, outCh, prec) {
    if (grid.length < 1 || grid.length > 4 || grid.some((n) => !Number.isInteger(n) || n < 2 || n > 255) ||
        !Number.isInteger(outCh) || outCh < 1 || outCh > 4 || (prec !== 1 && prec !== 2)) {
        throw new Error("CLUT ICC con dimensiones o precisión no soportadas");
    }
    const total = grid.reduce((a, c) => a * c, 1) * outCh;
    const bytes = total * prec;
    if (!Number.isSafeInteger(total) || total > 8_000_000 || !Number.isSafeInteger(bytes)) {
        throw new Error("CLUT ICC truncada o excesiva");
    }
    return { total, bytes };
}
function readClutData(b, o, grid, outCh, prec, limit = b.length) {
    const { total, bytes } = clutSampleSize(grid, outCh, prec);
    if (o < 0 || limit > b.length || o > limit - bytes) {
        throw new Error("CLUT ICC truncada o excesiva");
    }
    const data = new Float32Array(total);
    for (let i = 0; i < total; i++)
        data[i] = prec === 1 ? b[o + i] / 255 : b.readUInt16BE(o + i * 2) / 65535;
    // This buffer was allocated and populated locally above; transfer ownership
    // instead of cloning up to 32 MB of decoded CLUT samples a second time.
    return new Clut(grid, outCh, data, CLUT_OWNED_SAMPLES);
}
function readMft(b, o, is16, tagSize, isBtoA, pcsIsXyz) {
    const limit = o + tagSize;
    if (tagSize < 48 || limit > b.length)
        throw new Error("LUT ICC truncada");
    const inCh = b[o + 8], outCh = b[o + 9], g = b[o + 10];
    if (inCh < 1 || inCh > 4 || outCh < 1 || outCh > 4 || g < 2 || g > 255)
        throw new Error("LUT ICC con canales o rejilla no soportados");
    if (b.readUInt32BE(o + 4) !== 0 || b[o + 11] !== 0)
        throw new Error("LUT ICC mft contiene bytes reservados distintos de cero");
    if (!is16 && pcsIsXyz)
        throw new Error("LUT ICC mft1 con PCS XYZ no tiene una codificación de 8 bits definida");
    const matrix = Array.from({ length: 9 }, (_, i) => s15(b, o + 12 + i * 4));
    const usesMatrix = is16 && isBtoA && pcsIsXyz;
    const identityMatrix = matrix.every((value, i) => value === (i % 4 === 0 ? 1 : 0));
    if (!usesMatrix && !identityMatrix)
        throw new Error("Matriz LUT ICC debe ser identidad cuando la entrada no es PCS XYZ");
    if (usesMatrix && inCh !== 3)
        throw new Error("Matriz LUT ICC PCS XYZ requiere tres canales de entrada");
    const applyMatrix = (v) => usesMatrix
        ? [0, 1, 2].map((r) => Math.max(0, Math.min(1, matrix[r * 3] * v[0] + matrix[r * 3 + 1] * v[1] + matrix[r * 3 + 2] * v[2])))
        : v;
    let p = o + 48, nIn = 256, nOut = 256;
    if (is16) {
        if (p > limit - 4)
            throw new Error("LUT ICC mft2 truncada");
        nIn = b.readUInt16BE(p);
        nOut = b.readUInt16BE(p + 2);
        p += 4;
    }
    if (nIn < 2 || nOut < 2 || nIn > 4096 || nOut > 4096)
        throw new Error("LUT ICC con tablas de curva excesivas");
    const bytesPer = is16 ? 2 : 1;
    const inBytes = inCh * nIn * bytesPer;
    const clutValues = Math.pow(g, inCh) * outCh;
    const clutBytes = clutValues * bytesPer;
    const outBytes = outCh * nOut * bytesPer;
    if (!Number.isSafeInteger(clutValues) || clutValues > 8_000_000 || p > limit - inBytes - clutBytes - outBytes) {
        throw new Error("LUT ICC mft truncada o excesiva");
    }
    const inCurves = [];
    for (let c = 0; c < inCh; c++) {
        inCurves.push(readLutCurveTable(b, p + c * nIn * bytesPer, nIn, bytesPer, limit));
    }
    p += inBytes;
    const clut = readClutData(b, p, new Array(inCh).fill(g), outCh, bytesPer, limit);
    p += clutBytes;
    const outCurves = [];
    for (let c = 0; c < outCh; c++) {
        outCurves.push(readLutCurveTable(b, p + c * nOut * bytesPer, nOut, bytesPer, limit));
    }
    const tmp = new Float64Array(outCh);
    return {
        inCh, outCh, pcsEnc: is16 ? (pcsIsXyz ? "xyz16" : "lab16legacy") : "lab8",
        // Legacy mft XYZ B2A processing applies the matrix to PCS input values
        // before the per-channel input tables; clipping belongs between those stages.
        run: (v) => { clut.eval(applyMatrix(v).map((x, i) => inCurves[i](x)), tmp); return Array.from(tmp, (x, i) => outCurves[i](x)); },
    };
}
function readMabba(b, o, isBtoA, pcsIsXyz, tagSize) {
    const limit = o + tagSize;
    if (tagSize < 32 || limit > b.length)
        throw new Error("LUT ICC mAB/mBA truncada");
    const inCh = b[o + 8], outCh = b[o + 9];
    if (inCh < 1 || inCh > 4 || outCh < 1 || outCh > 4)
        throw new Error("LUT ICC mAB/mBA con canales no soportados");
    if (b.readUInt32BE(o + 4) !== 0 || b.readUInt16BE(o + 10) !== 0) {
        throw new Error("LUT ICC mAB/mBA contiene bytes reservados distintos de cero");
    }
    const offB = b.readUInt32BE(o + 12), offMat = b.readUInt32BE(o + 16), offM = b.readUInt32BE(o + 20), offC = b.readUInt32BE(o + 24), offA = b.readUInt32BE(o + 28);
    const offsets = [["B", offB], ["Matrix", offMat], ["M", offM], ["CLUT", offC], ["A", offA]];
    for (const [name, offset] of offsets) {
        if (offset !== 0 && (offset < 32 || offset % 4 !== 0 || offset >= tagSize)) {
            throw new Error("Offset " + name + " de LUT ICC mAB/mBA no alineado o fuera de los límites del tag");
        }
    }
    const blockRanges = [];
    const addRange = (name, start, end) => {
        if (end > start)
            blockRanges.push({ name, start, end });
    };
    // A/B/M curve sets may legally point at the same encoded curve records.
    // Decode each unique offset only once so shared storage does not multiply
    // Float64 table allocations or repeat monotonicity scans.
    const decodedCurves = new Map();
    const curves = (off, n, name) => {
        if (!off)
            return null;
        let p = o + off;
        if (off < 32 || p > limit - 12)
            throw new Error("Offset de curva ICC fuera de los límites del tag");
        const out = [];
        for (let i = 0; i < n; i++) {
            const start = p;
            let decoded = decodedCurves.get(start);
            if (!decoded) {
                const c = readCurve(b, p, limit);
                const paddedSize = (c.size + 3) & ~3;
                decoded = { fn: c.fn, paddedSize };
                decodedCurves.set(start, decoded);
            }
            out.push(decoded.fn);
            p += decoded.paddedSize;
            if (p > limit)
                throw new Error("Curvas ICC fuera de los límites del tag");
            // Track each curve element separately: ICC allows individual curve
            // elements in A/B/M sets to reuse the exact same encoded bytes.
            addRange(name, start, p);
        }
        return out;
    };
    const chB = curves(offB, isBtoA ? inCh : outCh, "B");
    const chM = curves(offM, isBtoA ? inCh : outCh, "M");
    const chA = curves(offA, isBtoA ? outCh : inCh, "A");
    let mat = null;
    if (offMat) {
        const p = o + offMat;
        if (offMat < 32 || (isBtoA ? inCh !== 3 : outCh !== 3) || p > limit - 48)
            throw new Error("Matriz ICC fuera de los límites del tag");
        mat = [];
        for (let i = 0; i < 12; i++)
            mat.push(s15(b, p + i * 4));
        // Unlike legacy mft1/mft2 LUTs, mAB/mBA processing elements may be
        // used with either PCSXYZ or PCSLAB; do not impose the legacy LUT matrix
        // identity restriction on this independently defined transform type.
        addRange("Matrix", p, p + 48);
    }
    let clut = null;
    let clutInfo = null;
    if (offC) {
        const gp = o + offC, grid = [];
        if (offC < 32 || gp > limit - 20)
            throw new Error("CLUT ICC fuera de los límites del tag");
        for (let i = 0; i < 16; i++) {
            const points = b[gp + i];
            if (i < inCh)
                grid.push(points);
            else if (points !== 0)
                throw new Error("CLUT ICC mAB/mBA contiene dimensiones no utilizadas distintas de cero");
        }
        if (b[gp + 17] !== 0 || b[gp + 18] !== 0 || b[gp + 19] !== 0) {
            throw new Error("CLUT ICC mAB/mBA contiene bytes reservados distintos de cero");
        }
        const precision = b[gp + 16];
        const { bytes } = clutSampleSize(grid, outCh, precision);
        if (gp + 20 > limit - bytes)
            throw new Error("CLUT ICC truncada o excesiva");
        clutInfo = { offset: gp, grid, precision };
        addRange("CLUT", gp, gp + 20 + bytes);
    }
    blockRanges.sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < blockRanges.length; i++) {
        const previous = blockRanges[i - 1], current = blockRanges[i];
        if (current.start < previous.end) {
            // ICC.1 permits A, B and M curve sets to share storage when their
            // offsets (and therefore their complete encoded ranges) are identical.
            // This is not general aliasing: matrix and CLUT blocks must never
            // overlap curve data, and partial curve overlaps remain malformed.
            const sharedCurveBlock = current.start === previous.start && current.end === previous.end &&
                ["A", "B", "M"].includes(current.name) &&
                ["A", "B", "M"].includes(previous.name);
            if (!sharedCurveBlock) {
                throw new Error("Bloques ICC mAB/mBA solapados: " + previous.name + " y " + current.name);
            }
        }
    }
    if (!clutInfo && inCh !== outCh) {
        throw new Error("LUT ICC mAB/mBA sin CLUT requiere el mismo número de canales de entrada y salida");
    }
    // Validate every block range before allocating the potentially large CLUT sample buffer.
    if (clutInfo) {
        clut = readClutData(b, clutInfo.offset + 20, clutInfo.grid, outCh, clutInfo.precision, limit);
    }
    const applyC = (cs, v) => (cs ? v.map((x, i) => cs[i](x)) : v);
    const applyMat = (v) => mat ? [0, 1, 2].map((r) => Math.max(0, Math.min(1, mat[r * 3] * v[0] + mat[r * 3 + 1] * v[1] + mat[r * 3 + 2] * v[2] + mat[9 + r]))) : v;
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
        case "lab16": return lab2xyz(v[0] * 100, v[1] * 256 - 128, v[2] * 256 - 128);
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
    return [L / 100, (a + 128) / 256, (b + 128) / 256];
}
function matrixDeterminant(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}
/** Evita invertir matrices ICC singulares o numéricamente indistinguibles de una singular. */
function assertInvertibleMatrix(m, label) {
    const scale = Math.max(...m.map((value) => Math.abs(value)));
    const det = matrixDeterminant(m);
    if (!Number.isFinite(det) || scale === 0 || Math.abs(det) <= Number.EPSILON * scale ** 3 * 16) {
        throw new Error(`${label}: matriz RGB ICC singular o numéricamente no invertible`);
    }
}
const inv3 = (m) => {
    assertInvertibleMatrix(m, "Inversión de matriz");
    const [a, b, c, d, e, f, g, h, i] = m;
    const det = matrixDeterminant(m);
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
    cache = new Map();
    mediaWhitePointCache = null;
    mediaBlackPointCache = null;
    data;
    /** Returns a defensive copy; consumers cannot mutate a parsed profile's bytes. */
    get buf() { return Buffer.from(this.data); }
    constructor(input) {
        if (!Buffer.isBuffer(input) || input.length < 132 || input.toString("latin1", 36, 40) !== "acsp")
            throw new Error("Perfil ICC no válido");
        // ICC tags are decoded lazily for LUT profiles. Keep a private snapshot so
        // caller mutation after parsing cannot change data that has already passed
        // header/directory validation or alter a later color transform.
        const buf = Buffer.from(input);
        this.data = buf;
        const declaredSize = buf.readUInt32BE(0);
        if (declaredSize < 132 || declaredSize !== buf.length)
            throw new Error("Tamaño ICC declarado debe coincidir exactamente con la longitud del perfil");
        this.version = buf[8];
        // Este lector implementa los formatos de perfil ICC v2 y v4. No debe
        // interpretar silenciosamente una versión mayor con reglas que desconoce.
        if (this.version !== 2 && this.version !== 4) {
            throw new Error(`Versión ICC no soportada: ${this.version}. Se admiten ICC v2 y v4.`);
        }
        const profileClass = buf.toString("latin1", 12, 16);
        // ICC.1 defines seven profile-class signatures. Reject unknown values
        // before downstream PDF color-management code treats the profile as valid.
        if (!["scnr", "mntr", "prtr", "link", "spac", "abst", "nmcl"].includes(profileClass)) {
            throw new Error(`Clase de perfil ICC no válida o no definida: ${profileClass}`);
        }
        this.space = buf.toString("latin1", 16, 20);
        this.pcs = buf.toString("latin1", 20, 24);
        this.channels = { "GRAY": 1, "RGB ": 3, "CMYK": 4, "Lab ": 3 }[this.space] ?? 0;
        if (!this.channels)
            throw new Error(`Espacio de color ICC no soportado: ${this.space}`);
        if (this.pcs !== "XYZ " && this.pcs !== "Lab ")
            throw new Error(`Espacio PCS ICC no soportado: ${this.pcs}`);
        const minorVersion = buf[9] >> 4, bugfixVersion = buf[9] & 0x0f;
        if (minorVersion > 9 || bugfixVersion > 9) {
            throw new Error("Versión ICC no admitida o codificada fuera de BCD");
        }
        if (buf[10] !== 0 || buf[11] !== 0) {
            throw new Error("Bytes reservados de versión ICC (10-11) deben ser cero");
        }
        // ICC header dateTimeNumber is a six-field UTC calendar value. Reject
        // impossible dates before accepting the profile; a merely in-range month
        // and day can still describe dates such as 31 February or 29 February
        // in a non-leap year.
        const [year, month, day, hour, minute, second] = Array.from({ length: 6 }, (_, index) => buf.readUInt16BE(24 + index * 2));
        const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
        const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        if (year === 0 || month < 1 || month > 12 ||
            day < 1 || day > daysInMonth[month - 1] ||
            hour > 23 || minute > 59 || second > 59) {
            throw new Error("Fecha de creación ICC (dateTimeNumber) no válida");
        }
        const pcsIlluminant = [68, 72, 76].map((offset) => Math.round((buf.readInt32BE(offset) / 65536) * 10000) / 10000);
        if (pcsIlluminant[0] !== 0.9642 || pcsIlluminant[1] !== 1.0000 || pcsIlluminant[2] !== 0.8249) {
            throw new Error("Iluminante PCS ICC debe redondear a D50 (0.9642, 1.0000, 0.8249)");
        }
        const profileFlags = buf.readUInt32BE(44);
        // ICC header flags: bit 0 = embedded, bit 1 = independent.
        // Bits 2-31 are reserved and must remain zero in v2 and v4 profiles.
        if ((profileFlags & 0xffff_fffc) !== 0) {
            throw new Error("Bits reservados de indicadores ICC (44-47) deben ser cero");
        }
        const renderingIntent = buf.readUInt32BE(64);
        if (renderingIntent > 3)
            throw new Error("Rendering intent ICC fuera del intervalo definido [0,3]");
        if (!buf.subarray(100, 128).every((byte) => byte === 0)) {
            throw new Error("Bytes reservados de cabecera ICC deben ser cero");
        }
        const n = buf.readUInt32BE(128);
        if (n > 4096 || 132 + n * 12 > declaredSize)
            throw new Error("Tabla de etiquetas ICC truncada o excesiva");
        const minTagOffset = 132 + n * 12;
        for (let i = 0; i < n; i++) {
            const p = 132 + i * 12;
            const signature = buf.toString("latin1", p, p + 4);
            const offset = buf.readUInt32BE(p + 4), size = buf.readUInt32BE(p + 8);
            // ICC signatures are four printable ASCII characters. Reject malformed
            // directory entries before they can be exposed as arbitrary tag names.
            if (!/^[\u0020-\u007e]{4}$/.test(signature)) {
                throw new Error("Firma de etiqueta ICC debe contener cuatro caracteres ASCII imprimibles");
            }
            if (this.tags.has(signature))
                throw new Error(`Etiqueta ICC duplicada: ${signature}`);
            if (size < 4 || offset < minTagOffset || offset > declaredSize || size > declaredSize - offset) {
                throw new Error(`Etiqueta ICC fuera de los límites del perfil: ${signature}`);
            }
            if (offset % 4 !== 0) {
                throw new Error(`Etiqueta ICC no alineada a 4 bytes: ${signature}`);
            }
            this.tags.set(signature, { o: offset, size });
        }
        // ICC permite compartir el mismo bloque de datos entre etiquetas, pero no
        // permite rangos parcialmente solapados: pueden hacer que un tag se lea
        // como parte de otro y ocultar datos malformados.
        const ranges = [...this.tags.entries()]
            .map(([signature, tag]) => ({ signature, start: tag.o, end: tag.o + tag.size }))
            .sort((a, b) => a.start - b.start || a.end - b.end);
        for (let i = 1; i < ranges.length; i++) {
            const previous = ranges[i - 1], current = ranges[i];
            if (current.start < previous.end &&
                (current.start !== previous.start || current.end !== previous.end)) {
                throw new Error(`Etiquetas ICC solapadas parcialmente: ${previous.signature} y ${current.signature}`);
            }
        }
        if (this.space === "RGB ") {
            const matrixTags = ["rXYZ", "gXYZ", "bXYZ", "rTRC", "gTRC", "bTRC"];
            const present = matrixTags.filter((tag) => this.tags.has(tag));
            // A matrix/TRC RGB profile is usable only when its complete six-tag
            // transform is present. LUT-only RGB profiles remain valid.
            if (present.length > 0 && present.length !== matrixTags.length) {
                const missing = matrixTags.filter((tag) => !this.tags.has(tag));
                throw new Error(`Perfil ICC RGB con matriz/TRC incompleto; faltan etiquetas: ${missing.join(", ")}`);
            }
            if (present.length === matrixTags.length) {
                const white = this.tags.get("wtpt");
                if (!white) {
                    throw new Error("Perfil ICC RGB con matriz/TRC requiere la etiqueta obligatoria wtpt");
                }
                if (white.size < 20 || buf.toString("latin1", white.o, white.o + 4) !== "XYZ ") {
                    throw new Error("Etiqueta ICC wtpt debe contener un valor XYZ válido");
                }
                if (buf.readUInt32BE(white.o + 4) !== 0) {
                    throw new Error("Etiqueta ICC wtpt contiene bytes reservados distintos de cero");
                }
                const whiteXyz = [0, 1, 2].map((index) => s15(buf, white.o + 8 + index * 4));
                if (whiteXyz.some((value) => !Number.isFinite(value) || value <= 0)) {
                    throw new Error("Punto blanco ICC wtpt debe contener valores XYZ positivos y finitos");
                }
                for (const tag of ["rXYZ", "gXYZ", "bXYZ"]) {
                    const entry = this.tags.get(tag);
                    if (entry.size < 20 || buf.toString("latin1", entry.o, entry.o + 4) !== "XYZ ") {
                        throw new Error(`Etiqueta ICC ${tag} debe contener un valor XYZ válido`);
                    }
                    if (buf.readUInt32BE(entry.o + 4) !== 0) {
                        throw new Error(`Etiqueta ICC ${tag} contiene bytes reservados distintos de cero`);
                    }
                }
                const col = (t) => { const o = this.tags.get(t).o + 8; return [s15(buf, o), s15(buf, o + 4), s15(buf, o + 8)]; };
                const r = col("rXYZ"), g = col("gXYZ"), b = col("bXYZ");
                this.matrix = [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]];
                assertInvertibleMatrix(this.matrix, "Perfil ICC RGB");
                this.trc = ["rTRC", "gTRC", "bTRC"].map((t) => { const tag = this.tags.get(t); return readCurve(buf, tag.o, tag.o + tag.size).fn; });
            }
        }
        else if (this.space === "GRAY" && this.tags.has("kTRC")) {
            if (!this.tags.has("wtpt")) {
                throw new Error("Perfil ICC GRAY con curva kTRC requiere la etiqueta obligatoria wtpt");
            }
            const tag = this.tags.get("kTRC");
            this.trc = [readCurve(buf, tag.o, tag.o + tag.size).fn];
            const white = this.tags.get("wtpt");
            if (white) {
                if (white.size < 20 || buf.toString("latin1", white.o, white.o + 4) !== "XYZ ") {
                    throw new Error("Etiqueta ICC wtpt debe contener un valor XYZ válido");
                }
                if (buf.readUInt32BE(white.o + 4) !== 0) {
                    throw new Error("Etiqueta ICC wtpt contiene bytes reservados distintos de cero");
                }
                const o = white.o + 8;
                const xyz = [s15(buf, o), s15(buf, o + 4), s15(buf, o + 8)];
                if (xyz.some((value) => !Number.isFinite(value) || value <= 0)) {
                    throw new Error("Punto blanco ICC wtpt debe contener valores XYZ positivos y finitos");
                }
            }
        }
    }
    /**
     * Comprueba los tags comunes obligatorios de un perfil ICC de salida PDF/X.
     * Se mantiene separado del parser genérico porque perfiles de origen y fixtures
     * de transformación no tienen por qué ser perfiles de salida de imprenta.
     */
    validatePdfxOutputProfile(requireOutputDeviceClass = true) {
        if (this.space !== "CMYK") {
            throw new Error("PDF/X requiere un perfil ICC de salida CMYK");
        }
        // PDF/X OutputIntent must identify an ICC output-device profile (prtr).
        // A monitor/display or input profile can be CMYK-shaped yet is not a
        // valid characterization of the printing condition represented by GTS_PDFX.
        if (requireOutputDeviceClass) {
            const profileClass = this.data.toString("latin1", 12, 16);
            if (profileClass !== "prtr") {
                throw new Error(`PDF/X requiere un perfil ICC de clase output (prtr); se encontró ${profileClass}`);
            }
        }
        // A CMYK output profile is an N-component LUT-based profile in ICC v2/v4.
        // Both generations require the three rendering-intent transform pairs and gamut tag.
        const required = ["desc", "cprt", "wtpt", "A2B0", "A2B1", "A2B2", "B2A0", "B2A1", "B2A2", "gamt"];
        for (const signature of required) {
            if (!this.tags.has(signature)) {
                throw new Error(`Perfil ICC de salida CMYK carece del tag obligatorio ${signature}`);
            }
        }
        const validateTextTag = (signature) => {
            const tag = this.tags.get(signature);
            const type = this.data.toString("latin1", tag.o, tag.o + 4);
            if (!this.data.subarray(tag.o + 4, tag.o + 8).every((byte) => byte === 0)) {
                throw new Error(`Tag ICC ${signature} contiene bytes reservados distintos de cero`);
            }
            const majorVersion = this.data[8];
            const expectedType = majorVersion === 2
                ? (signature === "desc" ? "desc" : "text")
                : "mluc";
            if (type !== expectedType) {
                throw new Error(`Tag ICC ${signature} incompatible con ICC v${majorVersion}: se esperaba ${expectedType} y se encontró ${type}`);
            }
            if (type === "desc") {
                if (tag.size < 13) {
                    throw new Error("Tag ICC desc debe contener una descripción desc válida");
                }
                const count = this.data.readUInt32BE(tag.o + 8);
                if (count < 1 || count > tag.size - 12 ||
                    this.data[tag.o + 12 + count - 1] !== 0 ||
                    !this.data.subarray(tag.o + 12, tag.o + 12 + count - 1).every((byte) => byte <= 0x7f)) {
                    throw new Error("Tag ICC desc contiene una longitud, codificación ASCII o terminación inválida");
                }
                const unicodeHeader = tag.o + 12 + count;
                const end = tag.o + tag.size;
                if (unicodeHeader > end - 8) {
                    throw new Error("Tag ICC desc v2 truncado antes de los campos Unicode");
                }
                const unicodeCount = this.data.readUInt32BE(unicodeHeader + 4);
                const scriptOffset = unicodeHeader + 8 + unicodeCount * 2;
                if (!Number.isSafeInteger(scriptOffset) || scriptOffset > end - 70) {
                    throw new Error("Tag ICC desc v2 contiene una longitud Unicode o estructura script fuera de límites");
                }
                const scriptCount = this.data[scriptOffset + 2];
                if (scriptCount > 67) {
                    throw new Error("Tag ICC desc v2 contiene un scriptCodeCount superior a 67");
                }
                return;
            }
            if (type === "text") {
                if (tag.size < 9 || this.data[tag.o + tag.size - 1] !== 0 ||
                    !this.data.subarray(tag.o + 8, tag.o + tag.size - 1).every((byte) => byte <= 0x7f)) {
                    throw new Error("Tag ICC cprt debe contener texto ASCII terminado en NUL");
                }
                return;
            }
            if (type !== "mluc" || tag.size < 28) {
                throw new Error(`Tag ICC ${signature} mluc truncado`);
            }
            const count = this.data.readUInt32BE(tag.o + 8);
            const recordSize = this.data.readUInt32BE(tag.o + 12);
            if (count < 1 || recordSize !== 12 || count > Math.floor((tag.size - 16) / 12)) {
                throw new Error(`Tag ICC ${signature} mluc tiene una tabla de registros inválida`);
            }
            for (let index = 0; index < count; index++) {
                const record = tag.o + 16 + index * 12;
                const language = this.data.toString("latin1", record, record + 2);
                const country = this.data.toString("latin1", record + 2, record + 4);
                const length = this.data.readUInt32BE(record + 4);
                const offset = this.data.readUInt32BE(record + 8);
                if (!/^[a-z]{2}$/.test(language) || !/^[A-Z]{2}$/.test(country) ||
                    length < 2 || length % 2 !== 0 || offset % 2 !== 0 || offset < 16 + count * 12 || offset > tag.size || length > tag.size - offset) {
                    throw new Error(`Tag ICC ${signature} mluc contiene un registro o una cadena fuera de límites`);
                }
                const end = offset + length;
                for (let position = offset; position < end; position += 2) {
                    const unit = this.data.readUInt16BE(tag.o + position);
                    if (unit >= 0xd800 && unit <= 0xdbff) {
                        if (position + 2 >= end) {
                            throw new Error(`Tag ICC ${signature} mluc contiene UTF-16 con surrogate incompleto`);
                        }
                        const next = this.data.readUInt16BE(tag.o + position + 2);
                        if (next < 0xdc00 || next > 0xdfff) {
                            throw new Error(`Tag ICC ${signature} mluc contiene UTF-16 con surrogate inválido`);
                        }
                        position += 2;
                    }
                    else if (unit >= 0xdc00 && unit <= 0xdfff) {
                        throw new Error(`Tag ICC ${signature} mluc contiene UTF-16 con surrogate aislado`);
                    }
                }
            }
        };
        validateTextTag("desc");
        validateTextTag("cprt");
        // Presence alone is insufficient: each intent LUT must be structurally
        // readable and map the device/PCS channel counts in the correct direction.
        for (const intent of ["perceptual", "relative", "saturation"]) {
            const a2b = this.lut("A2B", intent);
            const b2a = this.lut("B2A", intent);
            if (!a2b || a2b.inCh !== 4 || a2b.outCh !== 3 ||
                !b2a || b2a.inCh !== 3 || b2a.outCh !== 4) {
                throw new Error(`Perfil ICC de salida CMYK tiene LUT ${intent} con canales incompatibles`);
            }
        }
        const gamutTag = this.tags.get("gamt");
        const gamutType = this.data.toString("latin1", gamutTag.o, gamutTag.o + 4);
        let gamut;
        if (gamutType === "mft1" || gamutType === "mft2") {
            gamut = readMft(this.data, gamutTag.o, gamutType === "mft2", gamutTag.size, true, this.pcs === "XYZ ");
        }
        else if (gamutType === "mBA ") {
            gamut = readMabba(this.data, gamutTag.o, true, this.pcs === "XYZ ", gamutTag.size);
        }
        else {
            throw new Error("Tag ICC gamt debe contener una LUT lut8/lut16 o mBA válida");
        }
        if (gamut.inCh !== 3 || gamut.outCh !== 1) {
            throw new Error("Tag ICC gamt debe transformar tres canales PCS en un indicador de gamut de un canal");
        }
        const white = this.tags.get("wtpt");
        if (white.size < 20 || this.data.toString("latin1", white.o, white.o + 4) !== "XYZ ") {
            throw new Error("Tag ICC wtpt debe contener un valor XYZ válido");
        }
        if (this.data.readUInt32BE(white.o + 4) !== 0) {
            throw new Error("Tag ICC wtpt contiene bytes reservados distintos de cero");
        }
        const xyz = [0, 1, 2].map((index) => s15(this.data, white.o + 8 + index * 4));
        if (xyz.some((value) => !Number.isFinite(value) || value <= 0)) {
            throw new Error("Tag ICC wtpt debe contener valores XYZ positivos y finitos");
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
            const sig = this.data.toString("latin1", t.o, t.o + 4);
            const expectedIn = dir === "A2B" ? this.channels : 3;
            const expectedOut = dir === "A2B" ? 3 : this.channels;
            // Check the channel contract from the LUT header before decoding its
            // tables. Otherwise a corrupt channel count shifts the subsequent table
            // offsets and can surface as an unrelated curve/CLUT parsing error.
            if (t.size < 10 || this.data[t.o + 8] !== expectedIn || this.data[t.o + 9] !== expectedOut) {
                throw new Error("Canales LUT ICC incompatibles con el perfil");
            }
            // ICC assigns mAB to A-to-B transforms and mBA to B-to-A transforms.
            // Channel counts alone cannot detect a reversed tag when input/output
            // spaces have the same number of components (for example RGB -> RGB).
            if ((dir === "A2B" && sig === "mBA ") || (dir === "B2A" && sig === "mAB ")) {
                throw new Error(`Etiqueta LUT ICC ${key} debe usar ${dir === "A2B" ? "mAB" : "mBA"}`);
            }
            let l;
            if (sig === "mft1")
                l = readMft(this.data, t.o, false, t.size, dir === "B2A", this.pcs === "XYZ ");
            else if (sig === "mft2")
                l = readMft(this.data, t.o, true, t.size, dir === "B2A", this.pcs === "XYZ ");
            else if (sig === "mAB " || sig === "mBA ")
                l = readMabba(this.data, t.o, sig === "mBA ", this.pcs === "XYZ ", t.size);
            else
                throw new Error(`Tipo de LUT ICC no soportado en ${key}: ${sig}`);
            if (l.inCh !== expectedIn || l.outCh !== expectedOut)
                throw new Error("Canales LUT ICC incompatibles con el perfil");
            this.cache.set(key, l);
            return l;
        }
        return null;
    }
    /** Media white point ICC expresado en PCS XYZ; se devuelve una copia defensiva. */
    mediaWhitePointXYZ() {
        if (this.mediaWhitePointCache)
            return [...this.mediaWhitePointCache];
        const tag = this.tags.get("wtpt");
        if (!tag || tag.size < 20 || this.data.toString("latin1", tag.o, tag.o + 4) !== "XYZ ") {
            throw new Error("La intención absoluta ICC requiere un tag mediaWhitePointTag (wtpt) XYZ válido.");
        }
        if (this.data.readUInt32BE(tag.o + 4) !== 0)
            throw new Error("Tag ICC wtpt contiene bytes reservados distintos de cero.");
        const xyz = [s15(this.data, tag.o + 8), s15(this.data, tag.o + 12), s15(this.data, tag.o + 16)];
        if (xyz.some((value) => !Number.isFinite(value) || value <= 0))
            throw new Error("Tag ICC wtpt debe contener valores XYZ positivos y finitos.");
        this.mediaWhitePointCache = xyz;
        return [...xyz];
    }
    /**
     * Media black point ICC (bkpt), disponible como dato de compensación en perfiles v2.
     * El tag es opcional; los perfiles v4 usan la estimación derivada de su transformación.
     * Se devuelve una copia defensiva para evitar mutaciones del estado cacheado.
     */
    mediaBlackPointXYZ() {
        if (this.version !== 2)
            return null;
        if (this.mediaBlackPointCache)
            return [...this.mediaBlackPointCache];
        const tag = this.tags.get("bkpt");
        if (!tag)
            return null;
        if (tag.size < 20 || this.data.toString("latin1", tag.o, tag.o + 4) !== "XYZ ") {
            throw new Error("Tag ICC bkpt debe contener un valor XYZ válido.");
        }
        if (this.data.readUInt32BE(tag.o + 4) !== 0)
            throw new Error("Tag ICC bkpt contiene bytes reservados distintos de cero.");
        const xyz = [s15(this.data, tag.o + 8), s15(this.data, tag.o + 12), s15(this.data, tag.o + 16)];
        if (xyz.some((value) => !Number.isFinite(value) || value < 0)) {
            throw new Error("Tag ICC bkpt debe contener valores XYZ finitos y no negativos.");
        }
        this.mediaBlackPointCache = xyz;
        return [...xyz];
    }
    /** Valores de dispositivo (0-1) → XYZ PCS; la intención absoluta devuelve nCIEXYZ. */
    toXyz(v, intent) {
        assertIntent(intent);
        if (!Array.isArray(v) || v.length !== this.channels)
            throw new Error("Entrada ICC " + this.space.trim() + ": se esperaban " + this.channels + " componentes finitos en [0,1].");
        for (let index = 0; index < this.channels; index++) {
            const component = v[index];
            if (typeof component !== "number" || !Number.isFinite(component) || component < 0 || component > 1)
                throw new Error("Entrada ICC " + this.space.trim() + ": se esperaban " + this.channels + " componentes finitos en [0,1].");
        }
        const l = this.lut("A2B", intent);
        let xyz;
        if (l)
            xyz = decodePcs(l.pcsEnc, l.run(v));
        else if (this.matrix && this.trc) {
            const lin = v.map((x, i) => this.trc[i](x)), m = this.matrix;
            xyz = [m[0] * lin[0] + m[1] * lin[1] + m[2] * lin[2], m[3] * lin[0] + m[4] * lin[1] + m[5] * lin[2], m[6] * lin[0] + m[7] * lin[1] + m[8] * lin[2]];
        }
        else if (this.trc && this.space === "GRAY") {
            const y = this.trc[0](v[0]);
            xyz = this.pcs === "Lab " ? lab2xyz(y * 100, 0, 0) : [D50[0] * y, D50[1] * y, D50[2] * y];
        }
        else
            throw new Error("El perfil ICC no permite convertir desde el dispositivo");
        if (intent === "absolute") {
            const white = this.mediaWhitePointXYZ();
            xyz = xyz.map((value, index) => value * white[index] / D50[index]);
        }
        return xyz;
    }
    /** XYZ PCS → valores de dispositivo (0-1); la intención absoluta recibe nCIEXYZ. */
    fromXyz(xyz, intent) {
        assertIntent(intent);
        assertXyz(xyz);
        let mediaRelative = xyz;
        if (intent === "absolute") {
            const white = this.mediaWhitePointXYZ();
            mediaRelative = xyz.map((value, index) => value * D50[index] / white[index]);
        }
        const l = this.lut("B2A", intent);
        if (l)
            return l.run(encodePcs(l.pcsEnc, mediaRelative[0], mediaRelative[1], mediaRelative[2]));
        if (this.matrix && this.trc) {
            const m = inv3(this.matrix);
            const lin = [m[0] * mediaRelative[0] + m[1] * mediaRelative[1] + m[2] * mediaRelative[2], m[3] * mediaRelative[0] + m[4] * mediaRelative[1] + m[5] * mediaRelative[2], m[6] * mediaRelative[0] + m[7] * mediaRelative[1] + m[8] * mediaRelative[2]];
            return lin.map((x, i) => invertCache(this.trc[i], i, this)(Math.min(1, Math.max(0, x))));
        }
        if (this.trc && this.space === "GRAY") {
            const connection = this.pcs === "Lab " ? xyz2lab(mediaRelative[0], mediaRelative[1], mediaRelative[2])[0] / 100 : mediaRelative[1];
            const luminance = Math.min(1, Math.max(0, connection));
            return [invertCache(this.trc[0], 0, this)(luminance)];
        }
        throw new Error("El perfil ICC no permite convertir hacia el dispositivo");
    }
    /** Descripción legible del perfil (etiqueta 'desc'). */
    description() {
        const t = this.tags.get("desc");
        if (!t)
            return "";
        try {
            const b = this.data, sig = b.toString("latin1", t.o, t.o + 4);
            if (sig === "desc") {
                // A descType header is 12 bytes: signature, four reserved zero bytes,
                // then an ASCII count that includes the mandatory trailing NUL.
                // Keep every read inside this tag; a malformed count must not consume
                // bytes belonging to the next ICC tag.
                if (t.size < 12 || !b.subarray(t.o + 4, t.o + 8).every((byte) => byte === 0))
                    return "";
                const count = b.readUInt32BE(t.o + 8);
                if (count < 1 || count > t.size - 12)
                    return "";
                const end = t.o + 12 + count;
                if (b[end - 1] !== 0 ||
                    !b.subarray(t.o + 12, end - 1).every((byte) => byte <= 0x7f))
                    return "";
                return b.toString("latin1", t.o + 12, end - 1);
            }
            if (sig === "mluc") {
                if (t.size < 16 || !b.subarray(t.o + 4, t.o + 8).every((byte) => byte === 0))
                    return "";
                const count = b.readUInt32BE(t.o + 8);
                const recordSize = b.readUInt32BE(t.o + 12);
                if (recordSize !== 12 || count < 1 || count > Math.floor((t.size - 16) / recordSize))
                    return "";
                let firstOffset = 0, firstLength = 0;
                let englishOffset = 0, englishLength = 0, foundEnglish = false;
                let usOffset = 0, usLength = 0, foundUsEnglish = false;
                // Validate the complete locale table before exposing any one string:
                // otherwise a valid en-US record could hide corrupt adjacent records.
                // Prefer en-US; when absent, use the first English locale (for example
                // en-GB) before falling back to the profile's first declared record.
                const stringTableStart = 16 + count * recordSize;
                for (let index = 0; index < count; index++) {
                    const record = t.o + 16 + index * recordSize;
                    const language = b.toString("latin1", record, record + 2);
                    const country = b.toString("latin1", record + 2, record + 4);
                    const len = b.readUInt32BE(record + 4);
                    const off = b.readUInt32BE(record + 8);
                    if (!/^[a-z]{2}$/.test(language) || !/^[A-Z]{2}$/.test(country) ||
                        len < 2 || len % 2 !== 0 || off % 2 !== 0 ||
                        off < stringTableStart || off > t.size || len > t.size - off)
                        return "";
                    // Buffer's UTF-16 decoder replaces isolated surrogates with U+FFFD.
                    // Validate every record so selecting one locale cannot mask malformed
                    // UTF-16 elsewhere in the same ICC multiLocalizedUnicodeType tag.
                    const end = off + len;
                    for (let position = off; position < end; position += 2) {
                        const unit = b.readUInt16BE(t.o + position);
                        if (unit >= 0xd800 && unit <= 0xdbff) {
                            if (position + 2 >= end)
                                return "";
                            const next = b.readUInt16BE(t.o + position + 2);
                            if (next < 0xdc00 || next > 0xdfff)
                                return "";
                            position += 2;
                        }
                        else if (unit >= 0xdc00 && unit <= 0xdfff) {
                            return "";
                        }
                    }
                    if (index === 0) {
                        firstOffset = off;
                        firstLength = len;
                    }
                    if (language === "en" && !foundEnglish) {
                        englishOffset = off;
                        englishLength = len;
                        foundEnglish = true;
                    }
                    if (language === "en" && country === "US" && !foundUsEnglish) {
                        usOffset = off;
                        usLength = len;
                        foundUsEnglish = true;
                    }
                }
                const selectedOffset = foundUsEnglish ? usOffset : foundEnglish ? englishOffset : firstOffset;
                const selectedLength = foundUsEnglish ? usLength : foundEnglish ? englishLength : firstLength;
                return Buffer.from(b.subarray(t.o + selectedOffset, t.o + selectedOffset + selectedLength)).swap16().toString("utf16le");
            }
        }
        catch { /* ignora */ }
        return "";
    }
    /** True when the profile has a matrix/TRC model usable for its colorimetric transform. */
    isMatrixTrcProfile() {
        if (this.space === "RGB ")
            return !!this.matrix && !!this.trc;
        if (this.space === "GRAY" && this.trc)
            return !this.hasLut("A2B");
        return false;
    }
    hasLut(dir) { return !!this.lut(dir, "perceptual"); }
    /** Compare the private ICC snapshots without allocating defensive buffer copies. */
    isByteIdenticalTo(other) {
        return Buffer.isBuffer(this.data) && other instanceof IccProfile &&
            Buffer.isBuffer(other.data) && this.data.equals(other.data);
    }
}
exports.IccProfile = IccProfile;
const V4_PERCEPTUAL_BLACK = [0.00336, 0.0034731, 0.00287];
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
    link = null;
    identity;
    inCh;
    outCh;
    opts;
    bpc = null;
    constructor(src, dst, opts = {}) {
        this.src = src;
        this.dst = dst;
        if (!opts || typeof opts !== "object" || Array.isArray(opts)) {
            throw new Error("Opciones de transformación ICC no válidas.");
        }
        const intent = opts.intent ?? "relative";
        assertIntent(intent);
        if (opts.blackPointCompensation !== undefined && typeof opts.blackPointCompensation !== "boolean") {
            throw new Error("blackPointCompensation debe ser booleano.");
        }
        if (intent === "absolute" && opts.blackPointCompensation === true) {
            throw new Error("La intención ICC absoluta no admite compensación de punto negro (BPC).");
        }
        // Snapshot transform settings: a caller must not be able to change the
        // rendering intent after the LUT/BPC state has been prepared.
        this.opts = Object.freeze({
            intent,
            blackPointCompensation: opts.blackPointCompensation,
        });
        this.inCh = src.channels;
        this.outCh = dst.channels;
        // A profile transformed to itself under the same rendering intent is an
        // exact identity. Avoid building a sampled 3D/4D link CLUT, which would
        // both waste substantial time/memory and introduce interpolation error.
        // Profile identity is a byte-level property, not an object-identity property:
        // callers commonly parse the same embedded/output ICC independently. Building
        // a sampled CLUT for identical profiles adds interpolation error to a transform
        // that must preserve device values exactly (including when BPC is enabled).
        this.identity = src === dst || src.isByteIdenticalTo(dst);
        // Resolve BPC endpoints even for an identity transform. Besides preserving
        // the same initialization contract as non-identity transforms, this keeps
        // CMYK black probing tied to the K-only endpoint rather than silently
        // bypassing the device-black analysis merely because profile bytes match.
        if (opts.blackPointCompensation ?? intent === "relative") {
            const sBlack = this.blackOf(src, intent), dBlack = this.blackOf(dst, intent);
            this.bpc = { s: sBlack, o: dBlack };
        }
        if (this.identity)
            return;
        if (this.inCh === 3)
            this.link = Clut.fromFunction(33, 3, this.outCh, (i, o) => this.exact(i, o));
        else if (this.inCh === 4)
            this.link = Clut.fromFunction(17, 4, this.outCh, (i, o) => this.exact(i, o));
    }
    /**
     * Punto negro para BPC: el bkpt heredado solo se consulta en intención relativa.
     * El punto PCS se neutraliza en Lab antes de escalar, evitando introducir un tinte
     * de negro en toda la transformación; perceptual/saturation derivan el negro de
     * sus propias LUT, y v4 nunca consume el tag obsoleto.
     */
    blackOf(p, intent) {
        const perceptualFamily = intent === "perceptual" || intent === "saturation";
        if (p.version === 4 && perceptualFamily && !p.isMatrixTrcProfile()) {
            // ICC v4 LUT profiles use the defined perceptual reference medium black.
            return [...V4_PERCEPTUAL_BLACK];
        }
        const tagged = intent === "relative" ? p.mediaBlackPointXYZ() : null;
        // ICC CMYK black-point detection probes 100% K with CMY at zero; 400% total ink
        // is a different device condition and can trigger ink-limit/nonlinear behavior.
        // This same device endpoint is used when probing either side of the BPC mapping.
        const dark = p.space === "CMYK" ? [0, 0, 0, 1] : new Array(p.channels).fill(0);
        // V4 matrix/TRC profiles share the relative transform for perceptual and saturation.
        const blackIntent = p.version === 4 && perceptualFamily ? "relative" : intent;
        const xyz = tagged ?? p.toXyz(dark, blackIntent);
        if (xyz.some((value) => !Number.isFinite(value))) {
            throw new Error("No se pudo determinar un punto negro ICC finito para la compensación BPC.");
        }
        const [L] = xyz2lab(xyz[0], xyz[1], xyz[2]);
        return lab2xyz(Math.min(Math.max(L, 0), 50), 0, 0);
    }
    exact(inp, out) {
        const intent = this.opts.intent ?? "relative";
        let xyz = this.src.toXyz(inp, intent);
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
        if (!Array.isArray(v) || v.length !== this.inCh) {
            throw new Error(`Color ICC: se esperaban ${this.inCh} componentes finitos en el intervalo [0,1]`);
        }
        for (let index = 0; index < this.inCh; index++) {
            const component = v[index];
            if (typeof component !== "number" || !Number.isFinite(component) || component < 0 || component > 1) {
                throw new Error(`Color ICC: se esperaban ${this.inCh} componentes finitos en el intervalo [0,1]`);
            }
        }
        if (this.identity)
            return [...v];
        const o = new Float64Array(this.outCh);
        if (this.link)
            this.link.eval(v, o);
        else
            this.exact(v, o);
        return Array.from(o, (x) => Math.min(1, Math.max(0, x)));
    }
    /** Convierte un buffer de píxeles de 8 bits (entrelazado). */
    convertBytes(input) {
        if (!(input instanceof Uint8Array) || input.length % this.inCh !== 0) {
            throw new Error(`Buffer ICC: la longitud debe ser múltiplo de ${this.inCh} canales`);
        }
        if (this.identity)
            return new Uint8Array(input);
        const n = input.length / this.inCh, out = new Uint8Array(n * this.outCh);
        const tmp = new Float64Array(this.outCh), inp = new Array(this.inCh).fill(0);
        // A small direct-mapped cache reuses converted colors even when equal
        // pixels are separated by other colors (common in icons, diagrams and
        // palette-like artwork). Full packed keys make collisions harmless.
        const cacheSize = 1024;
        // Hash only selects a cache slot; equality is always checked against
        // the complete channel tuple. Packing arbitrary ICC channel counts into a
        // Float64 loses low bits above six channels and can alias distinct colors.
        const cacheValid = new Uint8Array(cacheSize);
        const cacheInputs = new Uint8Array(cacheSize * this.inCh);
        const cacheValues = new Uint8Array(cacheSize * this.outCh);
        for (let p = 0; p < n; p++) {
            let hash = 2166136261;
            const inputOffset = p * this.inCh;
            for (let c = 0; c < this.inCh; c++) {
                const value = input[inputOffset + c];
                inp[c] = value / 255;
                hash = Math.imul(hash ^ value, 16777619) >>> 0;
            }
            const slot = hash % cacheSize;
            const cacheInputOffset = slot * this.inCh;
            let matches = cacheValid[slot] !== 0;
            if (matches) {
                for (let c = 0; c < this.inCh; c++) {
                    if (cacheInputs[cacheInputOffset + c] !== input[inputOffset + c]) {
                        matches = false;
                        break;
                    }
                }
            }
            if (!matches) {
                if (this.link)
                    this.link.eval(inp, tmp);
                else
                    this.exact(inp, tmp);
                for (let c = 0; c < this.inCh; c++)
                    cacheInputs[cacheInputOffset + c] = input[inputOffset + c];
                const cacheOffset = slot * this.outCh;
                for (let c = 0; c < this.outCh; c++) {
                    cacheValues[cacheOffset + c] = Math.round(Math.min(1, Math.max(0, tmp[c])) * 255);
                }
                cacheValid[slot] = 1;
            }
            const cacheOffset = slot * this.outCh;
            const outputOffset = p * this.outCh;
            for (let c = 0; c < this.outCh; c++)
                out[outputOffset + c] = cacheValues[cacheOffset + c];
        }
        return out;
    }
}
exports.ColorTransform = ColorTransform;
