"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toRgb = toRgb;
exports.toCmyk = toCmyk;
exports.rgbBytesToCmyk = rgbBytesToCmyk;
exports.cmykBytesToRgb = cmykBytesToRgb;
const NAMED = {
    black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff",
    gray: "#808080", grey: "#808080", yellow: "#ffff00", orange: "#ffa500",
};
function toRgb(c) {
    if (Array.isArray(c))
        return c;
    if (typeof c === "object") {
        const k = 1 - c.k / 100;
        return [
            Math.round(255 * (1 - c.c / 100) * k),
            Math.round(255 * (1 - c.m / 100) * k),
            Math.round(255 * (1 - c.y / 100) * k),
        ];
    }
    let h = NAMED[c.toLowerCase()] ?? c;
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h))
        throw new Error(`Color no válido: ${c}`);
    h = h.slice(1);
    if (h.length === 3)
        h = h.split("").map((x) => x + x).join("");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
/** Devuelve CMYK en rango 0-1. */
function toCmyk(c) {
    if (typeof c === "object" && !Array.isArray(c))
        return [c.c / 100, c.m / 100, c.y / 100, c.k / 100];
    const [r, g, b] = toRgb(c);
    const k = 255 - Math.max(r, g, b);
    if (k === 255)
        return [0, 0, 0, 1];
    const d = 255 - k;
    return [(255 - r - k) / d, (255 - g - k) / d, (255 - b - k) / d, k / 255];
}
/** Conversión simple RGB→CMYK de un buffer de píxeles (3 bytes/píxel → 4 bytes/píxel). */
function rgbBytesToCmyk(rgb) {
    const n = rgb.length / 3;
    const out = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
        const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
        const k = 255 - Math.max(r, g, b);
        if (k === 255) {
            out[i * 4 + 3] = 255;
            continue;
        }
        const d = 255 - k;
        out[i * 4] = Math.round(((255 - r - k) * 255) / d);
        out[i * 4 + 1] = Math.round(((255 - g - k) * 255) / d);
        out[i * 4 + 2] = Math.round(((255 - b - k) * 255) / d);
        out[i * 4 + 3] = k;
    }
    return out;
}
/** Conversión simple CMYK→RGB (4 bytes/píxel → 3 bytes/píxel). */
function cmykBytesToRgb(cmyk) {
    const n = cmyk.length / 4;
    const out = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
        const ik = 255 - cmyk[i * 4 + 3];
        out[i * 3] = Math.round(((255 - cmyk[i * 4]) * ik) / 255);
        out[i * 3 + 1] = Math.round(((255 - cmyk[i * 4 + 1]) * ik) / 255);
        out[i * 3 + 2] = Math.round(((255 - cmyk[i * 4 + 2]) * ik) / 255);
    }
    return out;
}
