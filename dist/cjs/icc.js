"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildGraySrgbProfile = buildGraySrgbProfile;
exports.buildBmpCalibratedRgbProfile = buildBmpCalibratedRgbProfile;
exports.buildPngGrayProfile = buildPngGrayProfile;
exports.buildPngRgbProfile = buildPngRgbProfile;
exports.buildPngRgbSrgbProfile = buildPngRgbSrgbProfile;
exports.buildPngRgbTransferProfile = buildPngRgbTransferProfile;
exports.buildPngGrayTransferProfile = buildPngGrayTransferProfile;
exports.buildSrgbProfile = buildSrgbProfile;
/**
 * Genera un perfil ICC v2 de pantalla sRGB construido desde cero a partir de las
 * constantes públicas del estándar (primarios adaptados a D50 y curva de transferencia).
 * Se usa como "Output Intent" en PDF/A. No se incluye ningún archivo de terceros.
 */
function s15(v) {
    return Math.round(v * 65536);
}
function xyzTag(x, y, z) {
    const b = Buffer.alloc(20);
    b.write("XYZ ", 0, "latin1");
    b.writeInt32BE(s15(x), 8);
    b.writeInt32BE(s15(y), 12);
    b.writeInt32BE(s15(z), 16);
    return b;
}
function descTag(text) {
    const ascii = Buffer.from(text + "\0", "latin1");
    const b = Buffer.alloc(12 + ascii.length + 4 + 4 + 2 + 1 + 67);
    b.write("desc", 0, "latin1");
    b.writeUInt32BE(ascii.length, 8);
    ascii.copy(b, 12);
    return b;
}
function textTag(text) {
    const ascii = Buffer.from(text + "\0", "latin1");
    const b = Buffer.alloc(8 + ascii.length);
    b.write("text", 0, "latin1");
    ascii.copy(b, 8);
    return b;
}
function srgbCurve() {
    const n = 1024;
    const b = Buffer.alloc(12 + n * 2);
    b.write("curv", 0, "latin1");
    b.writeUInt32BE(n, 8);
    for (let i = 0; i < n; i++) {
        const v = i / (n - 1);
        const f = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        b.writeUInt16BE(Math.round(f * 65535), 12 + i * 2);
    }
    return b;
}
/** Genera el perfil ICC de escala de grises con la misma curva de transferencia sRGB. */
function buildGraySrgbProfile() {
    const curve = srgbCurve();
    const whitePoint = xyzTag(0.9642, 1.0, 0.8249);
    const tags = [["kTRC", curve], ["wtpt", whitePoint]];
    const tableSize = 4 + tags.length * 12;
    let offset = 128 + tableSize;
    const entries = [];
    for (const [sig, data] of tags) {
        entries.push({ sig, off: offset, size: data.length, data });
        offset += (data.length + 3) & ~3;
    }
    const out = Buffer.alloc(offset);
    out.writeUInt32BE(offset, 0);
    out.writeUInt32BE(0x02100000, 8);
    out.write("mntr", 12, "latin1");
    out.write("GRAY", 16, "latin1");
    out.write("XYZ ", 20, "latin1");
    [2024, 1, 1, 0, 0, 0].forEach((value, index) => out.writeUInt16BE(value, 24 + index * 2));
    out.write("acsp", 36, "latin1");
    out.writeInt32BE(s15(0.9642), 68);
    out.writeInt32BE(s15(1.0), 72);
    out.writeInt32BE(s15(0.8249), 76);
    out.writeUInt32BE(tags.length, 128);
    entries.forEach((entry, index) => {
        const position = 132 + index * 12;
        out.write(entry.sig, position, "latin1");
        out.writeUInt32BE(entry.off, position + 4);
        out.writeUInt32BE(entry.size, position + 8);
        entry.data.copy(out, entry.off);
    });
    return out;
}
function matrix3Multiply(a, b) {
    return Array.from({ length: 3 }, (_, row) => Array.from({ length: b[0].length }, (_, column) => a[row][0] * b[0][column] + a[row][1] * b[1][column] + a[row][2] * b[2][column]));
}
function matrix3Inverse(m) {
    const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
    const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) {
        throw new Error("PNG cHRM define primarios RGB singulares o no invertibles");
    }
    const k = 1 / determinant;
    return [
        [(e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k],
        [(f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k],
        [(d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k],
    ];
}
function gammaCurve(gammaValue) {
    if (!Number.isSafeInteger(gammaValue) || gammaValue <= 0 || gammaValue > 0xffffffff) {
        throw new Error("PNG gAMA debe ser un entero positivo de 32 bits");
    }
    const exponent = 100000 / gammaValue;
    const samples = 1024;
    const curve = Buffer.alloc(12 + samples * 2);
    curve.write("curv", 0, "latin1");
    curve.writeUInt32BE(samples, 8);
    for (let index = 0; index < samples; index++) {
        const value = Math.pow(index / (samples - 1), exponent);
        if (!Number.isFinite(value) || value < 0 || value > 1) {
            throw new Error("PNG gAMA no puede representarse como una curva ICC estable");
        }
        curve.writeUInt16BE(Math.round(value * 65535), 12 + index * 2);
    }
    return curve;
}
function curveFromExponent(exponent) {
    if (!Number.isFinite(exponent) || exponent <= 0 || exponent >= 65536) {
        throw new Error("BMP V5 gamma debe ser un exponente positivo y finito");
    }
    const samples = 1024;
    const curve = Buffer.alloc(12 + samples * 2);
    curve.write("curv", 0, "latin1");
    curve.writeUInt32BE(samples, 8);
    for (let index = 0; index < samples; index++) {
        const value = Math.pow(index / (samples - 1), exponent);
        if (!Number.isFinite(value) || value < 0 || value > 1) {
            throw new Error("BMP V5 gamma no puede representarse como una curva ICC estable");
        }
        curve.writeUInt16BE(Math.round(value * 65535), 12 + index * 2);
    }
    return curve;
}
/** Construye un perfil ICC RGB desde los extremos CIEXYZ 2.30 y gamma 16.16 de BITMAPV5HEADER. */
function buildBmpCalibratedRgbProfile(endpoints, gammaExponents) {
    if (!Array.isArray(endpoints) || endpoints.length !== 9 ||
        endpoints.some(value => !Number.isFinite(value) || value < -2 || value >= 2)) {
        throw new Error("BMP V5 calibrated RGB requiere nueve coordenadas CIEXYZ 2.30 representables como enteros con signo");
    }
    if (!Array.isArray(gammaExponents) || gammaExponents.length !== 3 ||
        gammaExponents.some(value => !Number.isFinite(value) || value <= 0 || value > 65535)) {
        throw new Error("BMP V5 calibrated RGB requiere tres gammas 16.16 positivos");
    }
    const matrix = [
        [endpoints[0], endpoints[3], endpoints[6]],
        [endpoints[1], endpoints[4], endpoints[7]],
        [endpoints[2], endpoints[5], endpoints[8]],
    ];
    const white = matrix.map(row => row[0] + row[1] + row[2]);
    if (white.some(value => !Number.isFinite(value) || value <= 0)) {
        throw new Error("BMP V5 endpoints no definen un punto blanco XYZ válido");
    }
    const normalization = 1 / white[1];
    const normalizedWhite = white.map(value => value * normalization);
    const normalizedMatrix = matrix.map(row => row.map(value => value * normalization));
    matrix3Inverse(normalizedMatrix); // Reject singular RGB primary matrices before serializing an ICC profile.
    const bradford = [
        [0.8951, 0.2664, -0.1614],
        [-0.7502, 1.7135, 0.0367],
        [0.0389, -0.0685, 1.0296],
    ];
    const d50 = [0.9642, 1, 0.8249];
    const sourceCone = matrix3Multiply(bradford, [[normalizedWhite[0]], [normalizedWhite[1]], [normalizedWhite[2]]]).map(row => row[0]);
    const targetCone = matrix3Multiply(bradford, [[d50[0]], [d50[1]], [d50[2]]]).map(row => row[0]);
    if (sourceCone.some(value => !Number.isFinite(value) || Math.abs(value) < 1e-12)) {
        throw new Error("BMP V5 white point no permite adaptación Bradford");
    }
    const diagonal = [
        [targetCone[0] / sourceCone[0], 0, 0],
        [0, targetCone[1] / sourceCone[1], 0],
        [0, 0, targetCone[2] / sourceCone[2]],
    ];
    const adaptation = matrix3Multiply(matrix3Multiply(matrix3Inverse(bradford), diagonal), bradford);
    const adapted = matrix3Multiply(adaptation, normalizedMatrix);
    const columns = Array.from({ length: 3 }, (_, column) => adapted.map(row => row[column]));
    const curves = gammaExponents.map(curveFromExponent);
    return assembleMatrixProfile("RGB ", [
        ["desc", descTag("BMP V5 calibrated RGB profile")],
        ["wtpt", xyzTag(d50[0], d50[1], d50[2])],
        ["rXYZ", xyzTag(columns[0][0], columns[0][1], columns[0][2])],
        ["gXYZ", xyzTag(columns[1][0], columns[1][1], columns[1][2])],
        ["bXYZ", xyzTag(columns[2][0], columns[2][1], columns[2][2])],
        ["rTRC", curves[0]],
        ["gTRC", curves[1]],
        ["bTRC", curves[2]],
    ]);
}
function assembleMatrixProfile(space, tags) {
    const tableSize = 4 + tags.length * 12;
    let offset = 128 + tableSize;
    const entries = [];
    for (const [sig, data] of tags) {
        entries.push({ sig, off: offset, size: data.length, data });
        offset += (data.length + 3) & ~3;
    }
    const out = Buffer.alloc(offset);
    out.writeUInt32BE(offset, 0);
    out.writeUInt32BE(0x02100000, 8);
    out.write("mntr", 12, "latin1");
    out.write(space, 16, "latin1");
    out.write("XYZ ", 20, "latin1");
    [2024, 1, 1, 0, 0, 0].forEach((value, index) => out.writeUInt16BE(value, 24 + index * 2));
    out.write("acsp", 36, "latin1");
    out.writeInt32BE(s15(0.9642), 68);
    out.writeInt32BE(s15(1.0), 72);
    out.writeInt32BE(s15(0.8249), 76);
    out.writeUInt32BE(tags.length, 128);
    entries.forEach((entry, index) => {
        const position = 132 + index * 12;
        out.write(entry.sig, position, "latin1");
        out.writeUInt32BE(entry.off, position + 4);
        out.writeUInt32BE(entry.size, position + 8);
        entry.data.copy(out, entry.off);
    });
    return out;
}
/** Perfil ICC Gray generado desde el gamma PNG (gAMA), con PCS D50. */
function buildPngGrayProfile(gammaValue) {
    return assembleMatrixProfile("GRAY", [
        ["desc", descTag("PNG Gray gamma profile")],
        ["kTRC", gammaCurve(gammaValue)],
        ["wtpt", xyzTag(0.9642, 1.0, 0.8249)],
    ]);
}
/** Perfil ICC RGB matricial generado desde gAMA y las cromaticidades cHRM del PNG. */
function buildPngRgbProfileFromCurve(chromaticities, curve) {
    if (!Array.isArray(chromaticities) || chromaticities.length !== 8 ||
        chromaticities.some(value => !Number.isSafeInteger(value) || value < 0 || value > 100000)) {
        throw new Error("PNG cHRM requiere ocho cromaticidades enteras entre 0 y 100000");
    }
    const xy = Array.from({ length: 4 }, (_, index) => [
        chromaticities[index * 2] / 100000,
        chromaticities[index * 2 + 1] / 100000,
    ]);
    if (xy.some(([x, y]) => y <= 0 || x + y > 1)) {
        throw new Error("PNG cHRM contiene una cromaticidad CIE xy inválida");
    }
    const [white, red, green, blue] = xy;
    const xyz = ([x, y]) => [x / y, 1, (1 - x - y) / y];
    const primaries = [red, green, blue].map(xyz);
    const primaryMatrix = [
        [primaries[0][0], primaries[1][0], primaries[2][0]],
        [primaries[0][1], primaries[1][1], primaries[2][1]],
        [primaries[0][2], primaries[1][2], primaries[2][2]],
    ];
    const whiteXyz = xyz(white);
    const scale = matrix3Multiply(matrix3Inverse(primaryMatrix), [[whiteXyz[0]], [whiteXyz[1]], [whiteXyz[2]]])
        .map(row => row[0]);
    if (scale.some(value => !Number.isFinite(value) || value <= 0)) {
        throw new Error("PNG cHRM produce una matriz RGB físicamente no válida");
    }
    const sourceMatrix = primaryMatrix.map((row, index) => row.map((value, channel) => value * scale[channel]));
    const bradford = [
        [0.8951, 0.2664, -0.1614],
        [-0.7502, 1.7135, 0.0367],
        [0.0389, -0.0685, 1.0296],
    ];
    const sourceCone = matrix3Multiply(bradford, [[whiteXyz[0]], [whiteXyz[1]], [whiteXyz[2]]]).map(row => row[0]);
    const d50 = [0.9642, 1, 0.8249];
    const targetCone = matrix3Multiply(bradford, [[d50[0]], [d50[1]], [d50[2]]]).map(row => row[0]);
    if (sourceCone.some(value => !Number.isFinite(value) || Math.abs(value) < 1e-12)) {
        throw new Error("PNG cHRM white point no permite adaptación Bradford");
    }
    const diagonal = [
        [targetCone[0] / sourceCone[0], 0, 0],
        [0, targetCone[1] / sourceCone[1], 0],
        [0, 0, targetCone[2] / sourceCone[2]],
    ];
    const adaptation = matrix3Multiply(matrix3Multiply(matrix3Inverse(bradford), diagonal), bradford);
    const adapted = matrix3Multiply(adaptation, sourceMatrix);
    const columns = Array.from({ length: 3 }, (_, column) => adapted.map(row => row[column]));
    return assembleMatrixProfile("RGB ", [
        ["desc", descTag("PNG RGB gamma chromaticity profile")],
        ["wtpt", xyzTag(d50[0], d50[1], d50[2])],
        ["rXYZ", xyzTag(columns[0][0], columns[0][1], columns[0][2])],
        ["gXYZ", xyzTag(columns[1][0], columns[1][1], columns[1][2])],
        ["bXYZ", xyzTag(columns[2][0], columns[2][1], columns[2][2])],
        ["rTRC", curve],
        ["gTRC", curve],
        ["bTRC", curve],
    ]);
}
/** Perfil ICC RGB desde gamma PNG y primarios cHRM. */
function buildPngRgbProfile(gammaValue, chromaticities) {
    return buildPngRgbProfileFromCurve(chromaticities, gammaCurve(gammaValue));
}
/** Perfil ICC RGB con curva sRGB y primarios cHRM (Display P3, BT.2020, etc.). */
function buildPngRgbSrgbProfile(chromaticities) {
    return buildPngRgbProfileFromCurve(chromaticities, srgbCurve());
}
/** Construye una curva paramétrica ICC tipo 4 (g,a,b,c,d,e,f). */
function parametricCurve(parameters) {
    if (parameters.length !== 7 || parameters.some(value => !Number.isFinite(value))) {
        throw new Error("PNG cICP: parámetros de curva ICC no válidos");
    }
    // ICC stores parametric-curve coefficients in signed 16.16 fixed point.
    // Quantization can move the two branches by a few ULPs; correct a tiny
    // downward discontinuity at d so the serialized curve remains monotonic.
    const fixed = parameters.map(value => s15(value) / 65536);
    const [g, a, b, c, d, e, f] = fixed;
    const lower = c * d + f;
    const upper = Math.pow(Math.max(a * d + b, 0), g) + e;
    if (upper + 1e-9 < lower)
        fixed[5] += lower - upper + 2 / 65536;
    const curve = Buffer.alloc(12 + parameters.length * 4);
    curve.write("para", 0, "latin1");
    curve.writeUInt16BE(4, 8);
    fixed.forEach((value, index) => curve.writeInt32BE(s15(value), 12 + index * 4));
    return curve;
}
/** Curva EOTF de una transferencia SDR cICP que puede representarse con una TRC ICC. */
function pngCicpTransferCurve(transferFunction, fullRange = true) {
    if (![1, 4, 5, 8, 13].includes(transferFunction)) {
        throw new Error("PNG cICP: transferencia no soportada para perfiles ICC SDR");
    }
    if (transferFunction === 8 && fullRange) {
        const identity = Buffer.alloc(12);
        identity.write("curv", 0, "latin1");
        return identity;
    }
    if (transferFunction === 13 && fullRange)
        return srgbCurve();
    if (!fullRange) {
        // Model limited-range expansion exactly in a parametric TRC instead of
        // sampling it: 16/255 maps to black and 235/255 maps to reference white.
        // This avoids quantization around the clipping thresholds and remains
        // correct for every ICC consumer (including the PDF raster pipeline).
        const low = 16 / 255, span = 219 / 255;
        if (transferFunction === 13) {
            const threshold = 0.04045;
            return parametricCurve([
                2.4,
                1 / (1.055 * span),
                (0.055 * span - low) / (1.055 * span),
                1 / (12.92 * span),
                low + span * threshold,
                0,
                -low / (12.92 * span),
            ]);
        }
        if (transferFunction === 1) {
            const threshold = 0.081;
            return parametricCurve([
                1 / 0.45,
                1 / (1.099 * span),
                (0.099 * span - low) / (1.099 * span),
                1 / (4.5 * span),
                low + span * threshold,
                0,
                -low / (4.5 * span),
            ]);
        }
        const exponent = transferFunction === 4 ? 2.2 : transferFunction === 5 ? 2.8 : 1;
        return parametricCurve([exponent, 1 / span, -low / span, 0, low + 2 / 65536, 0, 0]);
    }
    const samples = 1024;
    const curve = Buffer.alloc(12 + samples * 2);
    curve.write("curv", 0, "latin1");
    curve.writeUInt32BE(samples, 8);
    for (let index = 0; index < samples; index++) {
        const encoded = index / (samples - 1);
        const linear = transferFunction === 1
            ? encoded < 0.081
                ? encoded / 4.5
                : Math.pow((encoded + 0.099) / 1.099, 1 / 0.45)
            : Math.pow(encoded, transferFunction === 4 ? 2.2 : 2.8);
        curve.writeUInt16BE(Math.round(linear * 65535), 12 + index * 2);
    }
    return curve;
}
/** Perfil ICC RGB para una transferencia cICP SDR y cromaticidades cHRM. */
function buildPngRgbTransferProfile(chromaticities, transferFunction, fullRange = true) {
    return buildPngRgbProfileFromCurve(chromaticities, pngCicpTransferCurve(transferFunction, fullRange));
}
/** Perfil ICC Gray para una transferencia cICP SDR. */
function buildPngGrayTransferProfile(transferFunction, fullRange = true) {
    return assembleMatrixProfile("GRAY", [
        ["desc", descTag("PNG cICP Gray transfer profile")],
        ["kTRC", pngCicpTransferCurve(transferFunction, fullRange)],
        ["wtpt", xyzTag(0.9642, 1.0, 0.8249)],
    ]);
}
function buildSrgbProfile() {
    const curve = srgbCurve();
    const tags = [
        ["desc", descTag("sRGB (generado)")],
        ["cprt", textTag("Sin copyright - perfil generado por codigo")],
        ["wtpt", xyzTag(0.9642, 1.0, 0.8249)],
        ["rXYZ", xyzTag(0.4360747, 0.2225045, 0.0139322)],
        ["gXYZ", xyzTag(0.3850649, 0.7168786, 0.0971045)],
        ["bXYZ", xyzTag(0.1430804, 0.0606169, 0.7141733)],
        ["rTRC", curve],
        ["gTRC", curve],
        ["bTRC", curve],
    ];
    const tableSize = 4 + tags.length * 12;
    let offset = 128 + tableSize;
    const entries = [];
    for (const [sig, data] of tags) {
        entries.push({ sig, off: offset, size: data.length, data });
        offset += (data.length + 3) & ~3;
    }
    const out = Buffer.alloc(offset);
    out.writeUInt32BE(offset, 0);
    out.writeUInt32BE(0x02100000, 8); // versión 2.1.0
    out.write("mntr", 12, "latin1");
    out.write("RGB ", 16, "latin1");
    out.write("XYZ ", 20, "latin1");
    [2024, 1, 1, 0, 0, 0].forEach((v, i) => out.writeUInt16BE(v, 24 + i * 2));
    out.write("acsp", 36, "latin1");
    out.writeInt32BE(s15(0.9642), 68);
    out.writeInt32BE(s15(1.0), 72);
    out.writeInt32BE(s15(0.8249), 76);
    out.writeUInt32BE(tags.length, 128);
    entries.forEach((e, i) => {
        const p = 132 + i * 12;
        out.write(e.sig, p, "latin1");
        out.writeUInt32BE(e.off, p + 4);
        out.writeUInt32BE(e.size, p + 8);
        e.data.copy(out, e.off);
    });
    return out;
}
