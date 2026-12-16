"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildGraySrgbProfile = buildGraySrgbProfile;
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
