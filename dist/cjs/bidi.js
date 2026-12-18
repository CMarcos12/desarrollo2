"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mirrorChar = void 0;
exports.bidiClass = bidiClass;
exports.firstStrongRtl = firstStrongRtl;
exports.resolveBidi = resolveBidi;
exports.visualOrder = visualOrder;
const RE = {
    hebrew: /\p{Script=Hebrew}/u,
    arabic: /\p{Script=Arabic}/u,
    syriacThaana: /[\p{Script=Syriac}\p{Script=Thaana}]/u,
    mark: /[\p{Mn}\p{Me}]/u,
    letter: /\p{L}/u,
    digit: /\p{Nd}/u,
    space: /\p{Zs}/u,
    cf: /\p{Cf}/u,
    cc: /\p{Cc}/u,
    currency: /\p{Sc}/u,
};
function bidiClass(ch) {
    const cp = ch.codePointAt(0);
    if (cp === 0x0a || cp === 0x0d || cp === 0x2029)
        return "B";
    if (cp === 0x09 || cp === 0x0b || cp === 0x1f)
        return "S";
    if (cp === 0x200f)
        return "R";
    if (cp === 0x200e)
        return "L";
    if (cp === 0x061c)
        return "AL";
    if (cp >= 0x0660 && cp <= 0x0669)
        return "AN";
    if (cp === 0x066b || cp === 0x066c)
        return "AN";
    if (cp >= 0x06f0 && cp <= 0x06f9)
        return "EN";
    if (cp >= 0x30 && cp <= 0x39)
        return "EN";
    if (cp === 0x2b || cp === 0x2d || cp === 0x207a || cp === 0x207b || cp === 0x2212)
        return "ES";
    if (cp === 0x23 || cp === 0x24 || cp === 0x25 || cp === 0xb0 || cp === 0xb1 || cp === 0x2030 || cp === 0x2031 || cp === 0x2032 || cp === 0x2033 || cp === 0x066a || RE.currency.test(ch))
        return "ET";
    if (cp === 0x2c || cp === 0x2e || cp === 0x2f || cp === 0x3a || cp === 0xa0 || cp === 0x060c || cp === 0x202f || cp === 0x2044)
        return "CS";
    if (RE.mark.test(ch))
        return "NSM";
    if (RE.cf.test(ch) || RE.cc.test(ch))
        return "BN";
    if (RE.space.test(ch))
        return "WS";
    if (RE.hebrew.test(ch))
        return RE.letter.test(ch) ? "R" : "ON";
    if (RE.arabic.test(ch) || RE.syriacThaana.test(ch))
        return RE.letter.test(ch) ? "AL" : "ON";
    if (RE.letter.test(ch) || RE.digit.test(ch) || /\p{Mc}/u.test(ch))
        return "L";
    return "ON";
}
const MIRROR = {
    "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<", "«": "»", "»": "«",
    "‹": "›", "›": "‹", "⟨": "⟩", "⟩": "⟨", "「": "」", "」": "「", "『": "』", "』": "『",
};
const mirrorChar = (c) => MIRROR[c] ?? c;
exports.mirrorChar = mirrorChar;
// Pares de corchetes cubiertos por la tabla de espejado usada al dibujar texto.
const OPEN_BRACKETS = {
    "(": ")", "[": "]", "{": "}", "<": ">", "«": "»", "‹": "›",
    "⟨": "⟩", "「": "」", "『": "』",
};
const CLOSE_BRACKETS = new Map(Object.entries(OPEN_BRACKETS).map(([open, close]) => [close, open]));
/** Dirección del párrafo según el primer carácter fuerte (regla P2/P3). */
function firstStrongRtl(chars) {
    for (const c of chars) {
        const k = bidiClass(c);
        if (k === "L")
            return false;
        if (k === "R" || k === "AL")
            return true;
    }
    return null;
}
function resolveBidi(chars, forceRtl) {
    const n = chars.length;
    const base = forceRtl ?? firstStrongRtl(chars) ?? false;
    const para = base ? 1 : 0;
    const orig = chars.map(bidiClass);
    const t = orig.slice();
    const sos = base ? "R" : "L";
    // W1: NSM toma la clase del anterior
    let prev = sos;
    for (let i = 0; i < n; i++) {
        if (t[i] === "NSM")
            t[i] = prev === "AN" ? "AN" : prev;
        if (t[i] !== "BN")
            prev = t[i];
    }
    // W2: EN tras AL → AN
    let lastStrong = sos;
    for (let i = 0; i < n; i++) {
        if (t[i] === "L" || t[i] === "R" || t[i] === "AL")
            lastStrong = t[i];
        else if (t[i] === "EN" && lastStrong === "AL")
            t[i] = "AN";
    }
    // W3: AL → R
    for (let i = 0; i < n; i++)
        if (t[i] === "AL")
            t[i] = "R";
    // W4: separadores entre números
    for (let i = 1; i < n - 1; i++) {
        if (t[i] === "ES" && t[i - 1] === "EN" && t[i + 1] === "EN")
            t[i] = "EN";
        else if (t[i] === "CS" && t[i - 1] === "EN" && t[i + 1] === "EN")
            t[i] = "EN";
        else if (t[i] === "CS" && t[i - 1] === "AN" && t[i + 1] === "AN")
            t[i] = "AN";
    }
    // W5: ET adyacentes a EN → EN
    for (let i = 0; i < n; i++) {
        if (t[i] !== "ET")
            continue;
        let j = i;
        while (j < n && t[j] === "ET")
            j++;
        if ((i > 0 && t[i - 1] === "EN") || (j < n && t[j] === "EN"))
            for (let k = i; k < j; k++)
                t[k] = "EN";
        i = j - 1;
    }
    // W6: separadores y terminadores restantes → ON
    for (let i = 0; i < n; i++)
        if (t[i] === "ES" || t[i] === "ET" || t[i] === "CS")
            t[i] = "ON";
    // W7: EN tras L fuerte → L
    lastStrong = sos;
    for (let i = 0; i < n; i++) {
        if (t[i] === "L" || t[i] === "R")
            lastStrong = t[i];
        else if (t[i] === "EN" && lastStrong === "L")
            t[i] = "L";
    }
    // N0: resolver pares de corchetes antes de la resolución general de neutros.
    // El stack evita emparejar cierres con aperturas que no les corresponden y
    // limita la profundidad como recomienda UAX #9.
    const bracketStack = [];
    const bracketPairs = [];
    for (let i = 0; i < n; i++) {
        const close = OPEN_BRACKETS[chars[i]];
        if (close) {
            if (bracketStack.length < 63)
                bracketStack.push({ index: i, close });
            continue;
        }
        if (!CLOSE_BRACKETS.has(chars[i]))
            continue;
        let match = -1;
        for (let j = bracketStack.length - 1; j >= 0; j--) {
            if (bracketStack[j].close === chars[i]) {
                match = j;
                break;
            }
        }
        if (match >= 0) {
            bracketPairs.push({ open: bracketStack[match].index, close: i });
            bracketStack.length = match;
        }
    }
    const embeddingDir = base ? "R" : "L";
    const oppositeDir = base ? "L" : "R";
    for (const pair of bracketPairs) {
        let hasEmbedding = false, hasOpposite = false;
        for (let i = pair.open + 1; i < pair.close; i++) {
            const dir = t[i] === "L" ? "L" : t[i] === "R" || t[i] === "EN" || t[i] === "AN" ? "R" : null;
            if (dir === embeddingDir)
                hasEmbedding = true;
            else if (dir === oppositeDir)
                hasOpposite = true;
        }
        if (!hasEmbedding && !hasOpposite)
            continue;
        let resolved = embeddingDir;
        if (!hasEmbedding && hasOpposite) {
            let preceding = sos;
            for (let i = pair.open - 1; i >= 0; i--) {
                if (t[i] === "L" || t[i] === "R") {
                    preceding = t[i];
                    break;
                }
                if (t[i] === "EN" || t[i] === "AN") {
                    preceding = "R";
                    break;
                }
            }
            if (preceding === oppositeDir)
                resolved = oppositeDir;
        }
        t[pair.open] = resolved;
        t[pair.close] = resolved;
    }
    // N1/N2: neutros
    const isNeutral = (c) => c === "B" || c === "S" || c === "WS" || c === "ON" || c === "BN";
    const dirOf = (c) => (c === "EN" || c === "AN" || c === "R" ? "R" : "L");
    for (let i = 0; i < n; i++) {
        if (!isNeutral(t[i]))
            continue;
        let j = i;
        while (j < n && isNeutral(t[j]))
            j++;
        const before = i === 0 ? sos : dirOf(t[i - 1]);
        const after = j === n ? sos : dirOf(t[j]);
        const res = before === after ? before : (base ? "R" : "L");
        for (let k = i; k < j; k++)
            t[k] = res;
        i = j - 1;
    }
    // I1/I2: niveles
    const levels = t.map((c) => {
        if (para === 0)
            return c === "R" ? 1 : c === "AN" || c === "EN" ? 2 : 0;
        return c === "L" || c === "EN" || c === "AN" ? 2 : 1;
    });
    // L1: separadores y espacios finales vuelven al nivel del párrafo
    for (let i = n - 1; i >= 0 && (orig[i] === "WS" || orig[i] === "S" || orig[i] === "B" || orig[i] === "BN"); i--)
        levels[i] = para;
    return { levels, paragraphLevel: para };
}
/** L2: orden visual de los índices de una línea. */
function visualOrder(levels) {
    const idx = levels.map((_, i) => i);
    if (!levels.length)
        return idx;
    const max = Math.max(...levels);
    const minOdd = Math.min(...levels.filter((l) => l % 2 === 1), 99);
    for (let lv = max; lv >= minOdd && lv > 0; lv--) {
        for (let i = 0; i < idx.length; i++) {
            if (levels[idx[i]] >= lv) {
                let j = i;
                while (j < idx.length && levels[idx[j]] >= lv)
                    j++;
                const seg = idx.slice(i, j).reverse();
                for (let k = i; k < j; k++)
                    idx[k] = seg[k - i];
                i = j;
            }
        }
    }
    return idx;
}
