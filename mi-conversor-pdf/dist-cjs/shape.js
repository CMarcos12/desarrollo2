"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.scriptOf = scriptOf;
exports.shapeRun = shapeRun;
exports.runWidth = runWidth;
const otl_js_1 = require("./otl.js");
const SCRIPT_RES = [
    ["latin", /\p{Script=Latin}/u], ["greek", /\p{Script=Greek}/u], ["cyrillic", /\p{Script=Cyrillic}/u],
    ["arabic", /\p{Script=Arabic}/u], ["hebrew", /\p{Script=Hebrew}/u], ["devanagari", /\p{Script=Devanagari}/u],
    ["bengali", /\p{Script=Bengali}/u], ["tamil", /\p{Script=Tamil}/u], ["thai", /\p{Script=Thai}/u],
    ["han", /\p{Script=Han}/u], ["kana", /[\p{Script=Hiragana}\p{Script=Katakana}]/u], ["hangul", /\p{Script=Hangul}/u],
];
function scriptOf(ch) {
    const cp = ch.codePointAt(0) ?? 0;
    // Danda y doble danda son puntuación común Unicode, pero se usan con escrituras índicas.
    if (cp === 0x0964 || cp === 0x0965)
        return "devanagari";
    for (const [k, re] of SCRIPT_RES)
        if (re.test(ch))
            return k;
    return "common";
}
const OT_SCRIPT = {
    latin: ["latn"], greek: ["grek"], cyrillic: ["cyrl"], arabic: ["arab"], hebrew: ["hebr"],
    devanagari: ["dev2", "deva"], bengali: ["bng2", "beng"], tamil: ["tml2", "taml"], thai: ["thai"],
    han: ["hani"], kana: ["kana"], hangul: ["hang"], common: ["latn"],
};
// ------------------------------------------------------------------ capas por fuente
const cache = new otl_js_1.LayoutCache();
const layouts = new WeakMap();
function layoutOf(font) {
    let l = layouts.get(font);
    if (l)
        return l;
    const g = font.table("GDEF"), gs = font.table("GSUB"), gp = font.table("GPOS");
    const gdef = g ? new otl_js_1.Gdef(g, cache) : null;
    const adv = (gid) => font.advance(gid);
    l = {
        gdef,
        gsub: gs ? new otl_js_1.OtEngine(new otl_js_1.LayoutTable(gs), "GSUB", gdef, cache, adv) : null,
        gpos: gp ? new otl_js_1.OtEngine(new otl_js_1.LayoutTable(gp), "GPOS", gdef, cache, adv) : null,
    };
    layouts.set(font, l);
    return l;
}
function runStages(eng, glyphs, scripts, lang, stages, disabled) {
    if (!eng)
        return;
    for (const stage of stages) {
        const tags = stage.filter((f) => !disabled.has(f.tag)).map((f) => f.tag);
        if (!tags.length)
            continue;
        const found = eng.table.featureLookups(scripts, lang, tags);
        const lookups = new Map();
        for (const f of stage)
            for (const li of found.get(f.tag) ?? [])
                lookups.set(li, (lookups.get(li) ?? 0) | f.mask);
        for (const li of [...lookups.keys()].sort((a, b) => a - b))
            eng.apply(glyphs, li, lookups.get(li));
    }
}
const isDefaultIgnorable = (cp) => (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2060 && cp <= 0x2064) || cp === 0xfeff || cp === 0xad || (cp >= 0x180b && cp <= 0x180e) || (cp >= 0xfe00 && cp <= 0xfe0f);
// ------------------------------------------------------------------ árabe
const FORM = { isol: 2, fina: 4, init: 8, medi: 16 };
function coveredBy(font, tag) {
    const L = layoutOf(font);
    const out = new Set();
    if (!L.gsub)
        return out;
    const lookups = L.gsub.table.featureLookups(["arab"], null, [tag]).get(tag) ?? [];
    for (const li of lookups) {
        const lk = L.gsub.table.lookup(li);
        if (lk.type !== 1)
            continue;
        for (const so of lk.subs) {
            const b = L.gsub.table.b;
            const cov = cache.coverage(b, so + b.readUInt16BE(so + 2));
            for (const g of cov.keys())
                out.add(g);
        }
    }
    return out;
}
function joinSets(font) {
    const L = layoutOf(font);
    return (L.joinSets ??= { init: coveredBy(font, "init"), medi: coveredBy(font, "medi"), fina: coveredBy(font, "fina") });
}
// Tipo de unión (Joining_Type) de las letras árabes, persas, urdus y suplementarias.
const JT_R = [[0x622, 0x625], [0x627, 0x627], [0x629, 0x629], [0x62f, 0x632], [0x648, 0x648], [0x671, 0x673], [0x675, 0x677],
    [0x688, 0x699], [0x6c0, 0x6c0], [0x6c3, 0x6cb], [0x6cd, 0x6cd], [0x6cf, 0x6cf], [0x6d2, 0x6d3], [0x6d5, 0x6d5], [0x6ee, 0x6ef],
    [0x759, 0x75b], [0x76b, 0x76c], [0x771, 0x771], [0x773, 0x774], [0x778, 0x779], [0x8aa, 0x8ac], [0x8ae, 0x8ae], [0x8b1, 0x8b2], [0x8b9, 0x8b9]];
const JT_D = [[0x620, 0x620], [0x626, 0x626], [0x628, 0x628], [0x62a, 0x62e], [0x633, 0x63f], [0x641, 0x647], [0x649, 0x64a],
    [0x66e, 0x66f], [0x678, 0x687], [0x69a, 0x6bf], [0x6c1, 0x6c2], [0x6cc, 0x6cc], [0x6ce, 0x6ce], [0x6d0, 0x6d1], [0x6fa, 0x6fc], [0x6ff, 0x6ff],
    [0x750, 0x758], [0x75c, 0x76a], [0x76d, 0x770], [0x772, 0x772], [0x775, 0x777], [0x77a, 0x77f], [0x8a0, 0x8a9], [0x8af, 0x8b0], [0x8b3, 0x8b8], [0x8ba, 0x8c7]];
const inRanges = (cp, r) => r.some(([a, b]) => cp >= a && cp <= b);
function unicodeJT(cp) {
    if (cp === 0x200d || cp === 0x640)
        return "D";
    if (cp === 0x200c)
        return "U";
    if (inRanges(cp, JT_D))
        return "D";
    if (inRanges(cp, JT_R))
        return "R";
    if ((cp >= 0x600 && cp <= 0x6ff) || (cp >= 0x750 && cp <= 0x77f) || (cp >= 0x8a0 && cp <= 0x8ff))
        return "U";
    return null;
}
function arabicJoining(font, chars, gids) {
    const js = joinSets(font);
    return chars.map((c, i) => {
        const cp = c.codePointAt(0);
        if (/[\p{Mn}\p{Me}]/u.test(c))
            return "T";
        const u = unicodeJT(cp);
        if (u)
            return u;
        const g = gids[i];
        if (js.init.has(g) || js.medi.has(g))
            return "D";
        if (js.fina.has(g))
            return "R";
        return "U";
    });
}
function applyArabicForms(font, chars, glyphs) {
    const jt = arabicJoining(font, chars, glyphs.map((g) => g.gid));
    let prev = -1;
    for (let i = 0; i < chars.length; i++) {
        if (jt[i] === "T")
            continue;
        let next = -1;
        for (let j = i + 1; j < chars.length; j++)
            if (jt[j] !== "T") {
                next = j;
                break;
            }
        const joinPrev = prev >= 0 && jt[prev] === "D";
        const joinNext = next >= 0 && (jt[next] === "D" || jt[next] === "R") && jt[i] === "D";
        let bit = 0;
        if (jt[i] === "D")
            bit = joinPrev ? (joinNext ? FORM.medi : FORM.fina) : joinNext ? FORM.init : FORM.isol;
        else if (jt[i] === "R")
            bit = joinPrev ? FORM.fina : FORM.isol;
        glyphs[i].mask = 1 | bit;
        prev = i;
    }
}
// ------------------------------------------------------------------ posicionamiento
function resolveAttachments(vis, targets) {
    const pen = [];
    let x = 0;
    const idx = new Map();
    vis.forEach((g, i) => { pen.push(x); x += g.xAdv; idx.set(g, i); });
    const done = new Set();
    const origin = new Map();
    const solve = (g) => {
        const memo = origin.get(g);
        if (memo)
            return memo;
        const i = idx.get(g);
        let res = [pen[i] + g.xOff, g.yOff];
        const t = targets.get(g);
        if (t && idx.has(t) && !done.has(g)) {
            done.add(g);
            const to = solve(t);
            res = [to[0] + g.adx, to[1] + g.ady];
            g.xOff = res[0] - pen[i];
            g.yOff = res[1];
        }
        origin.set(g, res);
        return res;
    };
    for (const g of vis)
        solve(g);
}
// ------------------------------------------------------------------ función principal
const GSUB_DEFAULT = [
    [{ tag: "ccmp", mask: 1 }, { tag: "locl", mask: 1 }],
    [{ tag: "rlig", mask: 1 }, { tag: "rclt", mask: 1 }, { tag: "liga", mask: 1 }, { tag: "clig", mask: 1 }, { tag: "calt", mask: 1 }],
];
const GPOS_DEFAULT = [[{ tag: "kern", mask: 1 }, { tag: "mark", mask: 1 }, { tag: "mkmk", mask: 1 }, { tag: "dist", mask: 1 }]];
function shapeRun(font, chars, o) {
    const L = layoutOf(font);
    const scripts = OT_SCRIPT[o.script];
    const lang = o.lang ?? null;
    const disabled = new Set(o.disable ?? []);
    let glyphs = chars.map((c, i) => {
        const cp = c.codePointAt(0);
        const g = (0, otl_js_1.newGlyph)(font.glyphId(cp), i, c, 1);
        g.ignorable = isDefaultIgnorable(cp);
        return g;
    });
    let gsubStages = GSUB_DEFAULT, gposStages = GPOS_DEFAULT;
    if (o.script === "arabic") {
        applyArabicForms(font, chars, glyphs);
        gsubStages = [
            [{ tag: "ccmp", mask: 1 }, { tag: "locl", mask: 1 }],
            [{ tag: "isol", mask: FORM.isol }, { tag: "fina", mask: FORM.fina }, { tag: "fin2", mask: FORM.fina }, { tag: "fin3", mask: FORM.fina }, { tag: "medi", mask: FORM.medi }, { tag: "med2", mask: FORM.medi }, { tag: "init", mask: FORM.init }],
            [{ tag: "rlig", mask: 1 }, { tag: "rclt", mask: 1 }, { tag: "calt", mask: 1 }, { tag: "liga", mask: 1 }, { tag: "clig", mask: 1 }, { tag: "mset", mask: 1 }],
        ];
    }
    else if (o.script === "devanagari" || o.script === "bengali" || o.script === "tamil") {
        glyphs = indicShape(font, chars, o);
        gsubStages = [];
        gposStages = INDIC_GPOS;
    }
    if (o.script === "arabic") {
        // el orden de aplicación de GSUB es lógico; las formas ya están marcadas
    }
    runStages(L.gsub, glyphs, scripts, lang, gsubStages, disabled);
    for (const g of glyphs)
        g.xAdv = font.advance(g.gid);
    runStages(L.gpos, glyphs, scripts, lang, gposStages, disabled);
    // marcas sin avance (según GDEF)
    const indicScript = o.script === "devanagari" || o.script === "bengali" || o.script === "tamil";
    // las vocales índicas son marcas con ancho propio: solo en las demás escrituras se anulan según GDEF
    if (!indicScript && L.gdef?.hasClasses)
        for (const g of glyphs)
            if (L.gdef.glyphClass(g.gid) === 3)
                g.xAdv = 0;
    const targets = new Map();
    glyphs.forEach((g) => { if (g.attachTo >= 0 && glyphs[g.attachTo])
        targets.set(g, glyphs[g.attachTo]); });
    let vis = glyphs.filter((g) => !g.ignorable && !g.hide);
    if (o.rtl)
        vis = vis.reverse();
    resolveAttachments(vis, targets);
    return vis.map((g) => ({ gid: g.gid, code: font.codeOf(g.gid), cluster: g.cluster, text: g.text, xAdv: g.xAdv, xOff: g.xOff, yOff: g.yOff }));
}
// ------------------------------------------------------------------ escrituras índicas
const INDIC_GPOS = [[{ tag: "dist", mask: 1 }, { tag: "abvm", mask: 1 }, { tag: "blwm", mask: 1 }, { tag: "kern", mask: 1 }, { tag: "mark", mask: 1 }, { tag: "mkmk", mask: 1 }]];
const MK = { GLOBAL: 1, RPHF: 2, HALF: 4, BLWF: 8, PSTF: 16, PREF: 32, ABVF: 64 };
const INDIC = {
    devanagari: { c: [[0x915, 0x939], [0x958, 0x95f], [0x978, 0x97f]], v: [[0x904, 0x914], [0x960, 0x961], [0x972, 0x977]], n: [0x93c], h: 0x94d,
        m: [[0x93a, 0x93b], [0x93e, 0x94c], [0x94e, 0x94f], [0x955, 0x957], [0x962, 0x963]], pre: [0x93f], sm: [[0x900, 0x903], [0x951, 0x954]], ra: [0x930], reph: true, chain: true },
    bengali: { c: [[0x995, 0x9b9], [0x9ce, 0x9ce], [0x9dc, 0x9df], [0x9f0, 0x9f1]], v: [[0x985, 0x994], [0x9e0, 0x9e1]], n: [0x9bc], h: 0x9cd,
        m: [[0x9be, 0x9c4], [0x9c7, 0x9c8], [0x9cb, 0x9cc], [0x9d7, 0x9d7], [0x9e2, 0x9e3]], pre: [0x9bf, 0x9c7, 0x9c8], sm: [[0x981, 0x983]], ra: [0x9b0, 0x9f0], reph: true, chain: true },
    tamil: { c: [[0xb95, 0xbb9]], v: [[0xb85, 0xb94]], n: [], h: 0xbcd,
        m: [[0xbbe, 0xbc2], [0xbc6, 0xbc8], [0xbca, 0xbcc], [0xbd7, 0xbd7]], pre: [0xbc6, 0xbc7, 0xbc8], sm: [[0xb82, 0xb83]], ra: [], reph: false, chain: false },
};
const SPLIT = { 0x9cb: [0x9c7, 0x9be], 0x9cc: [0x9c7, 0x9d7], 0xbca: [0xbc6, 0xbbe], 0xbcb: [0xbc7, 0xbbe], 0xbcc: [0xbc6, 0xbd7] };
function indicCat(sc, cp) {
    if (cp === 0x200d)
        return 7 /* Cat.ZWJ */;
    if (cp === 0x200c)
        return 8 /* Cat.ZWNJ */;
    if (cp === sc.h)
        return 4 /* Cat.H */;
    if (sc.n.includes(cp))
        return 3 /* Cat.N */;
    if (inRanges(cp, sc.c))
        return 1 /* Cat.C */;
    if (inRanges(cp, sc.v))
        return 2 /* Cat.V */;
    if (inRanges(cp, sc.m))
        return 5 /* Cat.M */;
    if (inRanges(cp, sc.sm))
        return 6 /* Cat.SM */;
    return 0 /* Cat.Other */;
}
/** ¿Aplicar la característica a [h, c] cambia algo? (para detectar formas subescritas / pos-base). */
function wouldSubstitute(font, scripts, lang, feature, gids) {
    const L = layoutOf(font);
    if (!L.gsub)
        return false;
    const lookups = L.gsub.table.featureLookups(scripts, lang, [feature]).get(feature) ?? [];
    if (!lookups.length)
        return false;
    const tmp = gids.map((g, i) => (0, otl_js_1.newGlyph)(g, i, "", 0xffffffff));
    for (const li of lookups.sort((a, b) => a - b))
        L.gsub.apply(tmp, li, 0xffffffff);
    return tmp.length !== gids.length || tmp.some((g, i) => g.gid !== gids[i]);
}
function indicShape(font, chars, o) {
    const L = layoutOf(font);
    const sc = INDIC[o.script];
    const scripts = OT_SCRIPT[o.script];
    const lang = o.lang ?? null;
    const disabled = new Set(o.disable ?? []);
    // 1. descomponer vocales partidas
    const items = [];
    chars.forEach((c, i) => {
        const cp = c.codePointAt(0), sp = SPLIT[cp];
        if (sp)
            sp.forEach((p, k) => items.push({ cp: p, cluster: i, text: k === 0 ? c : "" }));
        else
            items.push({ cp, cluster: i, text: c });
    });
    const cats = items.map((it) => indicCat(sc, it.cp));
    const glyphs = items.map((it, i) => {
        const g = (0, otl_js_1.newGlyph)(font.glyphId(it.cp), it.cluster, it.text, MK.GLOBAL);
        if (cats[i] === 7 /* Cat.ZWJ */ || cats[i] === 8 /* Cat.ZWNJ */)
            g.hide = true; // se ocultan al final, pero bloquean contextos
        else
            g.ignorable = (it.cp >= 0x200b && it.cp <= 0x200f) || it.cp === 0xfeff;
        return g;
    });
    const haltGid = font.glyphId(sc.h);
    // 2. sílabas
    const n = items.length;
    const subjoining = (gid) => wouldSubstitute(font, scripts, lang, "blwf", [haltGid, gid]) || wouldSubstitute(font, scripts, lang, "pstf", [haltGid, gid]) || wouldSubstitute(font, scripts, lang, "pref", [haltGid, gid]);
    let sylId = 0;
    for (let i = 0; i < n;) {
        if (cats[i] === 1 /* Cat.C */) {
            let j = i;
            const consIdx = [];
            for (;;) {
                consIdx.push(j);
                j++;
                if (j < n && cats[j] === 3 /* Cat.N */)
                    j++;
                if (j < n && cats[j] === 4 /* Cat.H */) {
                    j++;
                    while (j < n && (cats[j] === 7 /* Cat.ZWJ */ || cats[j] === 8 /* Cat.ZWNJ */))
                        j++;
                    const canJoin = sc.chain || (items[j - 1 - 0].cp !== undefined && tamilConjunct(items, consIdx[consIdx.length - 1], j));
                    if (j < n && cats[j] === 1 /* Cat.C */ && canJoin)
                        continue;
                }
                break;
            }
            while (j < n && (cats[j] === 5 /* Cat.M */ || cats[j] === 3 /* Cat.N */))
                j++;
            while (j < n && cats[j] === 6 /* Cat.SM */)
                j++;
            analyzeSyllable(i, j, consIdx);
            i = j;
        }
        else if (cats[i] === 2 /* Cat.V */) {
            let j = i + 1;
            if (j < n && cats[j] === 3 /* Cat.N */)
                j++;
            while (j < n && cats[j] === 6 /* Cat.SM */)
                j++;
            for (let k = i; k < j; k++)
                glyphs[k].syl = ++sylId;
            i = j;
        }
        else
            i++;
    }
    function analyzeSyllable(s, e, consIdx) {
        const id = ++sylId;
        let rephLen = 0;
        if (sc.reph && cats[s] === 1 /* Cat.C */ && sc.ra.includes(items[s].cp) && s + 1 < e && cats[s + 1] === 4 /* Cat.H */ && consIdx.length > 1)
            rephLen = 2;
        const cons = consIdx.filter((c) => c >= s + rephLen);
        let base = cons.length ? cons[cons.length - 1] : s;
        for (let k = cons.length - 1; k > 0; k--) {
            if (subjoining(glyphs[cons[k]].gid))
                base = cons[k - 1];
            else
                break;
        }
        for (let i = s; i < e; i++) {
            const g = glyphs[i];
            g.syl = id;
            const c = cats[i];
            if (c === 5 /* Cat.M */)
                g.ipos = sc.pre.includes(items[i].cp) ? 1 /* Pos.PreM */ : 5 /* Pos.Post */;
            else if (c === 6 /* Cat.SM */)
                g.ipos = 6 /* Pos.SMVD */;
            else if (i < base)
                g.ipos = 2 /* Pos.PreC */;
            else if (i === base)
                g.ipos = 3 /* Pos.Base */;
            else if (c === 3 /* Cat.N */ || c === 4 /* Cat.H */ || c === 7 /* Cat.ZWJ */ || c === 8 /* Cat.ZWNJ */)
                g.ipos = i === base + 1 || (i === base + 2 && cats[base + 1] === 3 /* Cat.N */) ? 4 /* Pos.AfterMain */ : 5 /* Pos.Post */;
            else
                g.ipos = 5 /* Pos.Post */;
            if (i === base)
                g.isBase = true;
            if (i < base && i >= s + rephLen && c !== 5 /* Cat.M */ && c !== 6 /* Cat.SM */)
                g.mask |= MK.HALF;
            if (i > base && c !== 5 /* Cat.M */ && c !== 6 /* Cat.SM */)
                g.mask |= MK.BLWF | MK.PSTF | MK.PREF | MK.ABVF;
        }
        if (rephLen) {
            glyphs[s].mask |= MK.RPHF;
            glyphs[s + 1].mask |= MK.RPHF;
            glyphs[s].isReph = true;
            glyphs[s].rephGid = glyphs[s].gid;
        }
    }
    function tamilConjunct(it, consI, afterH) {
        const a = it[consI].cp, b = it[afterH]?.cp;
        return (a === 0xb95 && b === 0xbb7) || (a === 0xbb6 && b === 0xbb0);
    }
    // 3. características previas al reordenamiento final
    const st = (tag, mask = 1) => [{ tag, mask }];
    runStages(L.gsub, glyphs, scripts, lang, [[{ tag: "locl", mask: 1 }, { tag: "ccmp", mask: 1 }], st("nukt"), st("akhn"), st("rphf", MK.RPHF), st("rkrf"), st("pref", MK.PREF), st("blwf", MK.BLWF), st("abvf", MK.ABVF), st("half", MK.HALF), st("pstf", MK.PSTF), st("vatu"), st("cjct")], disabled);
    // 4. reordenamiento final por sílaba
    let out = [];
    for (let i = 0; i < glyphs.length;) {
        const sid = glyphs[i].syl;
        let j = i + 1;
        if (sid !== undefined)
            while (j < glyphs.length && glyphs[j].syl === sid)
                j++;
        let run = glyphs.slice(i, j);
        if (sid !== undefined) {
            const bi = run.findIndex((g) => g.isBase);
            const ri = run.findIndex((g) => g.isReph && g.gid !== g.rephGid); // reph realmente formado
            if (ri >= 0 && bi >= 0 && ri < bi) {
                const reph = run.splice(ri, 1)[0];
                let p = bi; // tras quitar el reph, la base está en bi - 1
                while (p < run.length && (run[p].ipos ?? 99) <= 4 /* Pos.AfterMain */)
                    p++;
                run.splice(p, 0, reph);
            }
            const pre = run.filter((g) => g.ipos === 1 /* Pos.PreM */);
            if (pre.length)
                run = [...pre, ...run.filter((g) => g.ipos !== 1 /* Pos.PreM */)];
        }
        out = out.concat(run);
        i = j;
    }
    // 5. formas de presentación
    runStages(L.gsub, out, scripts, lang, [[{ tag: "init", mask: 1 }, { tag: "pres", mask: 1 }, { tag: "abvs", mask: 1 }, { tag: "blws", mask: 1 }, { tag: "psts", mask: 1 }, { tag: "haln", mask: 1 }, { tag: "calt", mask: 1 }, { tag: "clig", mask: 1 }]], disabled);
    return out;
}
/** Ancho de un texto ya modelado, en unidades de fuente. */
function runWidth(gl) {
    let w = 0;
    for (const g of gl)
        w += g.xAdv;
    return w;
}
