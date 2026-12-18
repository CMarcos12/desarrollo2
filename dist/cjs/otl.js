"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OtEngine = exports.LayoutTable = exports.LayoutCache = exports.Gdef = void 0;
exports.newGlyph = newGlyph;
function newGlyph(gid, cluster, text, mask = 0xffffffff) {
    return { gid, cluster, text, mask, xAdv: 0, yAdv: 0, xOff: 0, yOff: 0, attachTo: -1, adx: 0, ady: 0, ligId: 0, ligComp: 0, ignorable: false };
}
// ------------------------------------------------------------------ utilidades de lectura
const u16 = (b, o) => b.readUInt16BE(o);
const i16 = (b, o) => b.readInt16BE(o);
class Gdef {
    b;
    cache;
    classes = null;
    markAttach = null;
    markSets = [];
    constructor(b, cache) {
        this.b = b;
        this.cache = cache;
        const co = u16(b, 4), mo = u16(b, 10);
        if (co)
            this.classes = cache.classDef(b, co);
        if (mo)
            this.markAttach = cache.classDef(b, mo);
        if (u16(b, 0) === 1 && u16(b, 2) >= 2) {
            const mso = u16(b, 12);
            if (mso) {
                const n = u16(b, mso + 2);
                for (let i = 0; i < n; i++)
                    this.markSets.push(cache.coverage(b, mso + b.readUInt32BE(mso + 4 + i * 4)));
            }
        }
    }
    glyphClass(gid) { return this.classes?.get(gid) ?? 0; }
    markAttachClass(gid) { return this.markAttach?.get(gid) ?? 0; }
    inMarkSet(set, gid) { return this.markSets[set]?.has(gid) ?? false; }
    get hasClasses() { return !!this.classes; }
}
exports.Gdef = Gdef;
class LayoutCache {
    cov = new WeakMap();
    cls = new WeakMap();
    coverage(b, o) {
        let per = this.cov.get(b);
        if (!per) {
            per = new Map();
            this.cov.set(b, per);
        }
        let m = per.get(o);
        if (m)
            return m;
        m = new Map();
        const fmt = u16(b, o), n = u16(b, o + 2);
        if (fmt === 1)
            for (let i = 0; i < n; i++)
                m.set(u16(b, o + 4 + i * 2), i);
        else
            for (let i = 0; i < n; i++) {
                const s = u16(b, o + 4 + i * 6), e = u16(b, o + 6 + i * 6), si = u16(b, o + 8 + i * 6);
                for (let g = s; g <= e; g++)
                    m.set(g, si + g - s);
            }
        per.set(o, m);
        return m;
    }
    classDef(b, o) {
        let per = this.cls.get(b);
        if (!per) {
            per = new Map();
            this.cls.set(b, per);
        }
        let m = per.get(o);
        if (m)
            return m;
        m = new Map();
        const fmt = u16(b, o);
        if (fmt === 1) {
            const start = u16(b, o + 2), n = u16(b, o + 4);
            for (let i = 0; i < n; i++)
                m.set(start + i, u16(b, o + 6 + i * 2));
        }
        else {
            const n = u16(b, o + 2);
            for (let i = 0; i < n; i++) {
                const s = u16(b, o + 4 + i * 6), e = u16(b, o + 6 + i * 6), c = u16(b, o + 8 + i * 6);
                for (let g = s; g <= e; g++)
                    m.set(g, c);
            }
        }
        per.set(o, m);
        return m;
    }
}
exports.LayoutCache = LayoutCache;
/** Tabla GSUB o GPOS: listas de escrituras, características y lookups. */
class LayoutTable {
    b;
    scriptList;
    featureList;
    lookupList;
    lookups = new Map();
    constructor(b) {
        this.b = b;
        this.scriptList = u16(b, 4);
        this.featureList = u16(b, 6);
        this.lookupList = u16(b, 8);
    }
    get lookupCount() { return u16(this.b, this.lookupList); }
    /** Devuelve, para cada etiqueta de característica pedida, los lookups habilitados. */
    featureLookups(scripts, lang, tags) {
        const b = this.b, out = new Map();
        const sl = this.scriptList, ns = u16(b, sl);
        let scriptOff = -1;
        for (const want of [...scripts, "DFLT", "dflt", "latn"]) {
            for (let i = 0; i < ns; i++)
                if (b.toString("latin1", sl + 2 + i * 6, sl + 6 + i * 6) === want) {
                    scriptOff = sl + u16(b, sl + 6 + i * 6);
                    break;
                }
            if (scriptOff >= 0)
                break;
        }
        if (scriptOff < 0)
            return out;
        let langOff = u16(b, scriptOff) ? scriptOff + u16(b, scriptOff) : -1;
        if (lang) {
            const nl = u16(b, scriptOff + 2);
            for (let i = 0; i < nl; i++)
                if (b.toString("latin1", scriptOff + 4 + i * 6, scriptOff + 8 + i * 6) === lang) {
                    langOff = scriptOff + u16(b, scriptOff + 8 + i * 6);
                    break;
                }
        }
        if (langOff < 0)
            return out;
        const req = u16(b, langOff + 2), nf = u16(b, langOff + 4);
        const idxs = [];
        if (req !== 0xffff)
            idxs.push(req);
        for (let i = 0; i < nf; i++)
            idxs.push(u16(b, langOff + 6 + i * 2));
        const fl = this.featureList;
        for (const fi of idxs) {
            const tag = b.toString("latin1", fl + 2 + fi * 6, fl + 6 + fi * 6);
            const isReq = fi === req && req !== 0xffff;
            if (!tags.includes(tag) && !(isReq && tags.includes("*")))
                continue;
            const fo = fl + u16(b, fl + 6 + fi * 6);
            const n = u16(b, fo + 2);
            const arr = out.get(tag) ?? [];
            for (let k = 0; k < n; k++) {
                const li = u16(b, fo + 4 + k * 2);
                if (!arr.includes(li))
                    arr.push(li);
            }
            out.set(tag, arr);
        }
        return out;
    }
    lookup(i) {
        let l = this.lookups.get(i);
        if (l)
            return l;
        const b = this.b, lo = this.lookupList + u16(b, this.lookupList + 2 + i * 2);
        const declared = u16(b, lo);
        let type = declared;
        const flag = u16(b, lo + 2), n = u16(b, lo + 4);
        const isExt = (this.isGsub && declared === 7) || (!this.isGsub && declared === 9);
        const subs = [];
        for (let k = 0; k < n; k++) {
            let so = lo + u16(b, lo + 6 + k * 2);
            if (isExt) {
                type = u16(b, so + 2); // tipo real
                so += b.readUInt32BE(so + 4);
            }
            subs.push(so);
        }
        const markSet = flag & 0x10 ? u16(b, lo + 6 + n * 2) : 0;
        l = { type, flag, markSet, subs };
        this.lookups.set(i, l);
        return l;
    }
    isGsub = true;
}
exports.LayoutTable = LayoutTable;
class OtEngine {
    table;
    kind;
    gdef;
    cache;
    advance;
    constructor(table, kind, gdef, cache, advance) {
        this.table = table;
        this.kind = kind;
        this.gdef = gdef;
        this.cache = cache;
        this.advance = advance;
        table.isGsub = kind === "GSUB";
    }
    // ---------- filtrado
    skip(g, lk) {
        if (g.ignorable)
            return true;
        const gd = this.gdef;
        if (!gd)
            return false;
        const cls = gd.glyphClass(g.gid), f = lk.flag;
        if (cls === 1 && f & 2)
            return true;
        if (cls === 2 && f & 4)
            return true;
        if (cls === 3) {
            if (f & 8)
                return true;
            if (f & 0x10)
                return !gd.inMarkSet(lk.markSet, g.gid);
            if (f & 0xff00)
                return gd.markAttachClass(g.gid) !== f >> 8;
        }
        return false;
    }
    next(gl, i, lk) {
        for (let j = i + 1; j < gl.length; j++)
            if (!this.skip(gl[j], lk))
                return j;
        return -1;
    }
    prev(gl, i, lk) {
        for (let j = i - 1; j >= 0; j--)
            if (!this.skip(gl[j], lk))
                return j;
        return -1;
    }
    // ---------- lookups completos
    apply(gl, li, mask) {
        const lk = this.table.lookup(li);
        if (this.kind === "GSUB" && lk.type === 8) {
            for (let i = gl.length - 1; i >= 0; i--) {
                if (this.skip(gl[i], lk) || !(gl[i].mask & mask))
                    continue;
                for (const so of lk.subs)
                    if (this.reverseChain(gl, so, i, lk))
                        break;
            }
            return;
        }
        let i = 0;
        while (i < gl.length) {
            const g = gl[i];
            if (this.skip(g, lk) || !(g.mask & mask)) {
                i++;
                continue;
            }
            let r = -1;
            for (const so of lk.subs) {
                r = this.trySub(gl, lk, so, i, mask);
                if (r >= 0)
                    break;
            }
            i = r >= 0 ? Math.max(r, i + 1) : i + 1;
        }
    }
    /** Aplica un lookup solo en la posición dada (para lookups anidados). Devuelve el nuevo índice siguiente o -1. */
    applyAt(gl, li, pos, mask) {
        const lk = this.table.lookup(li);
        for (const so of lk.subs) {
            const r = this.trySub(gl, lk, so, pos, mask);
            if (r >= 0)
                return r;
        }
        return -1;
    }
    trySub(gl, lk, so, i, mask) {
        return this.kind === "GSUB" ? this.gsubSub(gl, lk, so, i, mask) : this.gposSub(gl, lk, so, i, mask);
    }
    // ---------- GSUB
    gsubSub(gl, lk, so, i, mask) {
        const b = this.table.b, g = gl[i], fmt = u16(b, so);
        switch (lk.type) {
            case 1: {
                const cov = this.cache.coverage(b, so + u16(b, so + 2)).get(g.gid);
                if (cov === undefined)
                    return -1;
                g.gid = fmt === 1 ? (g.gid + i16(b, so + 4)) & 0xffff : u16(b, so + 6 + cov * 2);
                return i + 1;
            }
            case 2:
            case 3: {
                const cov = this.cache.coverage(b, so + u16(b, so + 2)).get(g.gid);
                if (cov === undefined)
                    return -1;
                const ss = so + u16(b, so + 6 + cov * 2), n = u16(b, ss);
                if (lk.type === 3) {
                    if (n)
                        g.gid = u16(b, ss + 2);
                    return i + 1;
                }
                if (n === 0) {
                    gl.splice(i, 1);
                    return i;
                }
                g.gid = u16(b, ss + 2);
                for (let k = 1; k < n; k++)
                    gl.splice(i + k, 0, { ...g, gid: u16(b, ss + 2 + k * 2), text: "" });
                return i + n;
            }
            case 4: {
                const cov = this.cache.coverage(b, so + u16(b, so + 2)).get(g.gid);
                if (cov === undefined)
                    return -1;
                const ls = so + u16(b, so + 6 + cov * 2), nl = u16(b, ls);
                for (let k = 0; k < nl; k++) {
                    const lo = ls + u16(b, ls + 2 + k * 2), lig = u16(b, lo), nc = u16(b, lo + 2);
                    const pos = [i];
                    let ok = true, cur = i;
                    for (let c = 1; c < nc; c++) {
                        cur = this.next(gl, cur, lk);
                        if (cur < 0 || gl[cur].gid !== u16(b, lo + 4 + (c - 1) * 2) || !(gl[cur].mask & mask)) {
                            ok = false;
                            break;
                        }
                        pos.push(cur);
                    }
                    if (!ok)
                        continue;
                    const first = gl[i];
                    const hasBase = pos.some((p) => gl[p].isBase);
                    const text = pos.map((p) => gl[p].text).join("");
                    const cluster = Math.min(...pos.map((p) => gl[p].cluster));
                    const between = [];
                    for (let p = i + 1; p <= pos[pos.length - 1]; p++)
                        if (!pos.includes(p))
                            between.push(gl[p]);
                    const ligId = (first.ligId || (first.ligId = ++ligCounter));
                    if (hasBase) {
                        first.isBase = true;
                        first.ipos = 3;
                    }
                    first.gid = lig;
                    first.text = text;
                    first.cluster = cluster;
                    first.ligComp = 0;
                    first.ligId = ligId;
                    between.forEach((m, idx) => { m.ligId = ligId; m.ligComp = Math.min(idx + 1, nc - 1); });
                    gl.splice(i + 1, pos[pos.length - 1] - i, ...between);
                    first.ligN = nc;
                    return i + 1;
                }
                return -1;
            }
            case 5:
            case 6: return this.contextual(gl, lk, so, i, mask);
            default: return -1;
        }
    }
    reverseChain(gl, so, i, lk) {
        const b = this.table.b;
        const cov = this.cache.coverage(b, so + u16(b, so + 2)).get(gl[i].gid);
        if (cov === undefined)
            return false;
        let p = so + 4;
        const nb = u16(b, p);
        p += 2;
        const back = [];
        for (let k = 0; k < nb; k++)
            back.push(so + u16(b, p + k * 2));
        p += nb * 2;
        const na = u16(b, p);
        p += 2;
        const ahead = [];
        for (let k = 0; k < na; k++)
            ahead.push(so + u16(b, p + k * 2));
        p += na * 2;
        let j = i;
        for (const c of back) {
            j = this.prev(gl, j, lk);
            if (j < 0 || !this.cache.coverage(b, c).has(gl[j].gid))
                return false;
        }
        j = i;
        for (const c of ahead) {
            j = this.next(gl, j, lk);
            if (j < 0 || !this.cache.coverage(b, c).has(gl[j].gid))
                return false;
        }
        p += 2;
        gl[i].gid = u16(b, p + cov * 2);
        return true;
    }
    // ---------- contextuales (compartidos GSUB/GPOS: tipos 5/6 y 7/8)
    contextual(gl, lk, so, i, mask) {
        const b = this.table.b, fmt = u16(b, so), chain = lk.type === 6 || (this.kind === "GPOS" && lk.type === 8);
        const gid = gl[i].gid;
        const eqG = (id) => (g) => g.gid === id;
        const inCov = (o) => { const m = this.cache.coverage(b, o); return (g) => m.has(g.gid); };
        const readRecs = (p, n) => { const r = []; for (let k = 0; k < n; k++)
            r.push({ seq: u16(b, p + k * 4), lookup: u16(b, p + k * 4 + 2) }); return r; };
        const rules = [];
        if (fmt === 1) {
            const cov = this.cache.coverage(b, so + u16(b, so + 2)).get(gid);
            if (cov === undefined)
                return -1;
            const ro = so + u16(b, so + 6 + cov * 2);
            const nr = u16(b, ro);
            for (let r = 0; r < nr; r++) {
                let p = ro + u16(b, ro + 2 + r * 2);
                if (!chain) {
                    const gc = u16(b, p), sc = u16(b, p + 2);
                    p += 4;
                    const input = [eqG(gid)];
                    for (let k = 0; k < gc - 1; k++)
                        input.push(eqG(u16(b, p + k * 2)));
                    p += (gc - 1) * 2;
                    rules.push({ back: [], input, ahead: [], recs: readRecs(p, sc) });
                }
                else {
                    const nb = u16(b, p);
                    p += 2;
                    const back = [];
                    for (let k = 0; k < nb; k++)
                        back.push(eqG(u16(b, p + k * 2)));
                    p += nb * 2;
                    const ni = u16(b, p);
                    p += 2;
                    const input = [eqG(gid)];
                    for (let k = 0; k < ni - 1; k++)
                        input.push(eqG(u16(b, p + k * 2)));
                    p += (ni - 1) * 2;
                    const na = u16(b, p);
                    p += 2;
                    const ahead = [];
                    for (let k = 0; k < na; k++)
                        ahead.push(eqG(u16(b, p + k * 2)));
                    p += na * 2;
                    const sc = u16(b, p);
                    p += 2;
                    rules.push({ back, input, ahead, recs: readRecs(p, sc) });
                }
            }
        }
        else if (fmt === 2) {
            const cov = this.cache.coverage(b, so + u16(b, so + 2));
            if (!cov.has(gid))
                return -1;
            const clsOf = (o) => { const m = o ? this.cache.classDef(b, so + o) : null; return (g) => m?.get(g.gid) ?? 0; };
            const eqC = (f, c) => (g) => f(g) === c;
            if (!chain) {
                const cf = clsOf(u16(b, so + 4)), n = u16(b, so + 6), c0 = cf(gl[i]);
                if (c0 >= n)
                    return -1;
                const so2 = u16(b, so + 8 + c0 * 2);
                if (!so2)
                    return -1;
                const ro = so + so2, nr = u16(b, ro);
                for (let r = 0; r < nr; r++) {
                    let p = ro + u16(b, ro + 2 + r * 2);
                    const gc = u16(b, p), sc = u16(b, p + 2);
                    p += 4;
                    const input = [eqC(cf, c0)];
                    for (let k = 0; k < gc - 1; k++)
                        input.push(eqC(cf, u16(b, p + k * 2)));
                    p += (gc - 1) * 2;
                    rules.push({ back: [], input, ahead: [], recs: readRecs(p, sc) });
                }
            }
            else {
                const bf = clsOf(u16(b, so + 4)), inf = clsOf(u16(b, so + 6)), af = clsOf(u16(b, so + 8)), n = u16(b, so + 10);
                const c0 = inf(gl[i]);
                if (c0 >= n)
                    return -1;
                const so2 = u16(b, so + 12 + c0 * 2);
                if (!so2)
                    return -1;
                const ro = so + so2, nr = u16(b, ro);
                for (let r = 0; r < nr; r++) {
                    let p = ro + u16(b, ro + 2 + r * 2);
                    const nb = u16(b, p);
                    p += 2;
                    const back = [];
                    for (let k = 0; k < nb; k++)
                        back.push(eqC(bf, u16(b, p + k * 2)));
                    p += nb * 2;
                    const ni = u16(b, p);
                    p += 2;
                    const input = [eqC(inf, c0)];
                    for (let k = 0; k < ni - 1; k++)
                        input.push(eqC(inf, u16(b, p + k * 2)));
                    p += (ni - 1) * 2;
                    const na = u16(b, p);
                    p += 2;
                    const ahead = [];
                    for (let k = 0; k < na; k++)
                        ahead.push(eqC(af, u16(b, p + k * 2)));
                    p += na * 2;
                    const sc = u16(b, p);
                    p += 2;
                    rules.push({ back, input, ahead, recs: readRecs(p, sc) });
                }
            }
        }
        else if (fmt === 3) {
            let p = so + 2;
            let back = [], ahead = [], input = [];
            if (!chain) {
                const gc = u16(b, p), sc = u16(b, p + 2);
                p += 4;
                for (let k = 0; k < gc; k++)
                    input.push(inCov(so + u16(b, p + k * 2)));
                p += gc * 2;
                rules.push({ back, input, ahead, recs: readRecs(p, sc) });
            }
            else {
                const nb = u16(b, p);
                p += 2;
                for (let k = 0; k < nb; k++)
                    back.push(inCov(so + u16(b, p + k * 2)));
                p += nb * 2;
                const ni = u16(b, p);
                p += 2;
                for (let k = 0; k < ni; k++)
                    input.push(inCov(so + u16(b, p + k * 2)));
                p += ni * 2;
                const na = u16(b, p);
                p += 2;
                for (let k = 0; k < na; k++)
                    ahead.push(inCov(so + u16(b, p + k * 2)));
                p += na * 2;
                const sc = u16(b, p);
                p += 2;
                rules.push({ back, input, ahead, recs: readRecs(p, sc) });
            }
            if (!input[0](gl[i]))
                return -1;
        }
        else
            return -1;
        for (const r of rules) {
            const pos = [i];
            let ok = r.input[0](gl[i]);
            for (let k = 1; ok && k < r.input.length; k++) {
                const j = this.next(gl, pos[k - 1], lk);
                if (j < 0 || !(gl[j].mask & mask) || !r.input[k](gl[j]))
                    ok = false;
                else
                    pos.push(j);
            }
            if (!ok)
                continue;
            let j = i;
            for (let k = 0; ok && k < r.back.length; k++) {
                j = this.prev(gl, j, lk);
                if (j < 0 || !r.back[k](gl[j]))
                    ok = false;
            }
            j = pos[pos.length - 1];
            for (let k = 0; ok && k < r.ahead.length; k++) {
                j = this.next(gl, j, lk);
                if (j < 0 || !r.ahead[k](gl[j]))
                    ok = false;
            }
            if (!ok)
                continue;
            // aplicar lookups anidados
            let delta = 0;
            const p2 = pos.slice();
            for (const rec of r.recs) {
                if (rec.seq >= p2.length)
                    continue;
                const before = gl.length;
                this.applyAt(gl, rec.lookup, p2[rec.seq], mask);
                const d = gl.length - before;
                if (d !== 0) {
                    for (let q = rec.seq + 1; q < p2.length; q++)
                        p2[q] += d;
                    delta += d;
                }
            }
            return pos[pos.length - 1] + 1 + delta;
        }
        return -1;
    }
    // ---------- GPOS
    readValue(b, o, fmt) {
        let p = o;
        const v = { xp: 0, yp: 0, xa: 0, ya: 0 };
        if (fmt & 1) {
            v.xp = i16(b, p);
            p += 2;
        }
        if (fmt & 2) {
            v.yp = i16(b, p);
            p += 2;
        }
        if (fmt & 4) {
            v.xa = i16(b, p);
            p += 2;
        }
        if (fmt & 8) {
            v.ya = i16(b, p);
            p += 2;
        }
        return v;
    }
    vsize(fmt) { let n = 0; for (let k = 0; k < 8; k++)
        if (fmt & (1 << k))
            n += 2; return n; }
    addValue(g, v) {
        g.xOff += v.xp;
        g.yOff += v.yp;
        g.xAdv += v.xa;
        g.yAdv += v.ya;
    }
    anchor(b, o) { return [i16(b, o + 2), i16(b, o + 4)]; }
    gposSub(gl, lk, so, i, mask) {
        const b = this.table.b, g = gl[i], fmt = u16(b, so);
        switch (lk.type) {
            case 1: {
                const cov = this.cache.coverage(b, so + u16(b, so + 2)).get(g.gid);
                if (cov === undefined)
                    return -1;
                const vf = u16(b, so + 4);
                if (fmt === 1)
                    this.addValue(g, this.readValue(b, so + 6, vf));
                else
                    this.addValue(g, this.readValue(b, so + 8 + cov * this.vsize(vf), vf));
                return i + 1;
            }
            case 2: {
                const cov = this.cache.coverage(b, so + u16(b, so + 2)).get(g.gid);
                if (cov === undefined)
                    return -1;
                const j = this.next(gl, i, lk);
                if (j < 0)
                    return -1;
                const vf1 = u16(b, so + 4), vf2 = u16(b, so + 6), s1 = this.vsize(vf1), s2 = this.vsize(vf2);
                const g2 = gl[j];
                if (fmt === 1) {
                    const ps = so + u16(b, so + 10 + cov * 2), n = u16(b, ps), rs = 2 + s1 + s2;
                    for (let k = 0; k < n; k++) {
                        const r = ps + 2 + k * rs;
                        if (u16(b, r) === g2.gid) {
                            this.addValue(g, this.readValue(b, r + 2, vf1));
                            if (vf2) {
                                this.addValue(g2, this.readValue(b, r + 2 + s1, vf2));
                                return j + 1;
                            }
                            return j;
                        }
                    }
                    return -1;
                }
                const cd1 = this.cache.classDef(b, so + u16(b, so + 8)), cd2 = this.cache.classDef(b, so + u16(b, so + 10));
                const c1n = u16(b, so + 12), c2n = u16(b, so + 14);
                const c1 = cd1.get(g.gid) ?? 0, c2 = cd2.get(g2.gid) ?? 0;
                if (c1 >= c1n || c2 >= c2n)
                    return -1;
                const r = so + 16 + (c1 * c2n + c2) * (s1 + s2);
                this.addValue(g, this.readValue(b, r, vf1));
                if (vf2) {
                    this.addValue(g2, this.readValue(b, r + s1, vf2));
                    return j + 1;
                }
                return j;
            }
            case 4:
            case 6: { // marca-base / marca-marca
                const mcov = this.cache.coverage(b, so + u16(b, so + 2)).get(g.gid);
                if (mcov === undefined)
                    return -1;
                let j;
                if (lk.type === 4) {
                    j = i - 1;
                    while (j >= 0 && (gl[j].ignorable || this.gdef?.glyphClass(gl[j].gid) === 3))
                        j--;
                }
                else {
                    j = this.prev(gl, i, lk);
                    if (j >= 0 && this.gdef?.glyphClass(gl[j].gid) !== 3)
                        return -1;
                }
                if (j < 0)
                    return -1;
                const bcov = this.cache.coverage(b, so + u16(b, so + 4)).get(gl[j].gid);
                if (bcov === undefined)
                    return -1;
                const nClass = u16(b, so + 6), ma = so + u16(b, so + 8), ba = so + u16(b, so + 10);
                const mc = u16(b, ma + 2 + mcov * 4), mAnchor = ma + u16(b, ma + 4 + mcov * 4);
                if (mc >= nClass)
                    return -1;
                const bo = u16(b, ba + 2 + (bcov * nClass + mc) * 2);
                if (!bo)
                    return -1;
                const [mx, my] = this.anchor(b, mAnchor), [bx, by] = this.anchor(b, ba + bo);
                g.attachTo = j;
                g.adx = bx - mx;
                g.ady = by - my;
                return i + 1;
            }
            case 5: { // marca-ligadura
                const mcov = this.cache.coverage(b, so + u16(b, so + 2)).get(g.gid);
                if (mcov === undefined)
                    return -1;
                let j = i - 1;
                while (j >= 0 && (gl[j].ignorable || this.gdef?.glyphClass(gl[j].gid) === 3))
                    j--;
                if (j < 0)
                    return -1;
                const lcov = this.cache.coverage(b, so + u16(b, so + 4)).get(gl[j].gid);
                if (lcov === undefined)
                    return -1;
                const nClass = u16(b, so + 6), ma = so + u16(b, so + 8), la = so + u16(b, so + 10);
                const mc = u16(b, ma + 2 + mcov * 4), mAnchor = ma + u16(b, ma + 4 + mcov * 4);
                if (mc >= nClass)
                    return -1;
                const ls = la + u16(b, la + 2 + lcov * 2), nComp = u16(b, ls);
                const comp = Math.min(g.ligId && g.ligId === gl[j].ligId ? g.ligComp : nComp - 1, nComp - 1);
                const ao = u16(b, ls + 2 + (comp * nClass + mc) * 2);
                if (!ao)
                    return -1;
                const [mx, my] = this.anchor(b, mAnchor), [bx, by] = this.anchor(b, ls + ao);
                g.attachTo = j;
                g.adx = bx - mx;
                g.ady = by - my;
                return i + 1;
            }
            case 7:
            case 8: return this.contextual(gl, lk, so, i, mask);
            default: return -1; // cursivo (3) no soportado
        }
    }
}
exports.OtEngine = OtEngine;
let ligCounter = 0;
