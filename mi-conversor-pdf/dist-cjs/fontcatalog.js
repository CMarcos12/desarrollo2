"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FontCatalog = void 0;
/**
 * Catálogo de fuentes instaladas: escanea las carpetas de fuentes del sistema (o las que indiques),
 * lee solo las cabeceras para conocer familia y estilo, y carga cada archivo cuando hace falta.
 * Incluye una tabla de sustitución de fuentes de Word por equivalentes libres con las mismas medidas.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const ttf_js_1 = require("./ttf.js");
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9\u0080-\uffff]/g, "");
/** Fuentes habituales de Word → alternativas con las mismas medidas, en orden de preferencia. */
const SUBST = {
    calibri: ["carlito"], calibrilight: ["carlito"], cambria: ["caladea"], cambriamath: ["caladea"],
    arial: ["liberationsans", "arimo", "helvetica", "nimbussans", "dejavusans"], arialnarrow: ["liberationsansnarrow", "arimo", "dejavusanscondensed"],
    helvetica: ["arial", "liberationsans", "arimo", "nimbussans"], helveticaneue: ["arial", "liberationsans"],
    timesnewroman: ["liberationserif", "tinos", "times", "nimbusroman", "dejavuserif"], times: ["timesnewroman", "liberationserif", "tinos"],
    couriernew: ["liberationmono", "cousine", "courier", "nimbusmono", "dejavusansmono"], courier: ["couriernew", "liberationmono"],
    georgia: ["gelasio", "dejavuserif", "liberationserif"], verdana: ["dejavusans", "notosans"], tahoma: ["dejavusans", "notosans"],
    segoeui: ["notosans", "opensans", "dejavusans"], consolas: ["dejavusansmono", "liberationmono"], trebuchetms: ["dejavusans"],
    comicsansms: ["dejavusans"], palatinolinotype: ["dejavuserif", "liberationserif"], bookantiqua: ["dejavuserif", "liberationserif"],
    garamond: ["liberationserif"], centurygothic: ["dejavusans"], lucidasans: ["dejavusans"], impact: ["dejavusans"],
};
/** Fuentes recomendadas por escritura para los caracteres que la fuente del documento no tiene. */
const SCRIPT_FALLBACK = {
    arabic: ["notosansarabic", "notonaskharabic", "segoeui", "tahoma", "arial", "dejavusans", "freeserif"],
    hebrew: ["notosanshebrew", "arial", "tahoma", "dejavusans", "liberationsans"],
    devanagari: ["notosansdevanagari", "nirmalaui", "mangal", "freesans", "lohit"],
    bengali: ["notosansbengali", "nirmalaui", "vrinda", "freesans"],
    tamil: ["notosanstamil", "nirmalaui", "latha", "freesans"],
    thai: ["notosansthai", "leelawadeeui", "tahoma", "loma", "freesans", "garuda"],
    han: ["notosanscjksc", "notosanscjk", "microsoftyahei", "simsun", "pingfangsc", "hiraginosansgb", "wenquanyizenhei", "droidsansfallback", "arialunicodems"],
    kana: ["notosanscjkjp", "yugothic", "meiryo", "mspgothic", "hiraginosans", "ipagothic", "takaogothic", "notosanscjk"],
    hangul: ["notosanscjkkr", "malgungothic", "applesdgothicneo", "nanumgothic", "notosanscjk"],
    latin: ["liberationsans", "dejavusans", "arial", "notosans"],
    cyrillic: ["liberationsans", "dejavusans", "arial", "notosans"],
    greek: ["liberationsans", "dejavusans", "arial", "notosans"],
};
const LANG_FALLBACK = {
    ja: ["notosanscjkjp", "yugothic", "meiryo", "mspgothic", "hiraginosans", "ipagothic"],
    ko: ["notosanscjkkr", "malgungothic", "applesdgothicneo", "nanumgothic"],
    zh: ["notosanscjksc", "microsoftyahei", "simsun", "pingfangsc", "wenquanyizenhei"],
};
function defaultDirs() {
    const env = process.env, home = env.HOME ?? env.USERPROFILE ?? "";
    const p = process.platform;
    if (p === "win32")
        return [`${env.WINDIR ?? "C:\\Windows"}\\Fonts`, `${env.LOCALAPPDATA ?? home + "\\AppData\\Local"}\\Microsoft\\Windows\\Fonts`];
    if (p === "darwin")
        return ["/System/Library/Fonts", "/System/Library/Fonts/Supplemental", "/Library/Fonts", `${home}/Library/Fonts`];
    return ["/usr/share/fonts", "/usr/local/share/fonts", `${home}/.fonts`, `${home}/.local/share/fonts`];
}
function readAt(fd, pos, len) {
    const b = Buffer.alloc(len);
    const n = (0, node_fs_1.readSync)(fd, b, 0, len, pos);
    return n < len ? b.subarray(0, n) : b;
}
/** Lee familia y estilo de un archivo de fuente leyendo solo su cabecera y la tabla 'name'. */
function readMeta(file) {
    const out = [];
    let fd = -1;
    try {
        fd = (0, node_fs_1.openSync)(file, "r");
        const head = readAt(fd, 0, 16);
        let offsets = [0];
        if (head.readUInt32BE(0) === 0x74746366) {
            const n = Math.min(head.readUInt32BE(8), 32);
            const offs = readAt(fd, 12, n * 4);
            offsets = Array.from({ length: n }, (_, i) => offs.readUInt32BE(i * 4));
        }
        offsets.forEach((off, index) => {
            const dir = readAt(fd, off, 12);
            const tag = dir.readUInt32BE(0);
            if (tag !== 0x00010000 && tag !== 0x4f54544f && tag !== 0x74727565)
                return;
            const nt = dir.readUInt16BE(4);
            const td = readAt(fd, off + 12, nt * 16);
            const tabs = new Map();
            for (let i = 0; i < nt; i++)
                tabs.set(td.toString("latin1", i * 16, i * 16 + 4), [td.readUInt32BE(i * 16 + 8), td.readUInt32BE(i * 16 + 12)]);
            const nm = tabs.get("name");
            if (!nm)
                return;
            const nb = readAt(fd, nm[0], Math.min(nm[1], 262144));
            const cnt = nb.readUInt16BE(2), so = nb.readUInt16BE(4);
            const names = new Map();
            for (let i = 0; i < cnt; i++) {
                const p = 6 + i * 12, plat = nb.readUInt16BE(p), id = nb.readUInt16BE(p + 6), len = nb.readUInt16BE(p + 8), o = so + nb.readUInt16BE(p + 10);
                if (![1, 2, 4, 6, 16, 17].includes(id) || o + len > nb.length)
                    continue;
                const s = plat === 1 ? nb.toString("latin1", o, o + len) : Buffer.from(nb.subarray(o, o + len)).swap16().toString("utf16le");
                if (!names.has(id) || plat === 3)
                    names.set(id, s);
            }
            const family = names.get(16) ?? names.get(1) ?? "", style = names.get(17) ?? names.get(2) ?? "";
            if (!family)
                return;
            let bold = /bold|black|heavy/i.test(style), italic = /italic|oblique/i.test(style);
            const os2 = tabs.get("OS/2");
            if (os2) {
                const b = readAt(fd, os2[0], 64);
                if (b.length >= 64) {
                    const w = b.readUInt16BE(4), sel = b.readUInt16BE(62);
                    bold = bold || w >= 600 || (sel & 0x20) !== 0;
                    italic = italic || (sel & 1) !== 0;
                }
            }
            const e = { file, index, family, style, bold, italic };
            out.push(e);
            const legacy = names.get(1);
            if (legacy && legacy !== family)
                out.push({ ...e, family: legacy });
        });
    }
    catch { /* archivo ilegible: se ignora */ }
    finally {
        if (fd >= 0)
            (0, node_fs_1.closeSync)(fd);
    }
    return out;
}
function scan(dir, depth, acc) {
    if (depth < 0 || !(0, node_fs_1.existsSync)(dir))
        return;
    let names;
    try {
        names = (0, node_fs_1.readdirSync)(dir);
    }
    catch {
        return;
    }
    for (const n of names) {
        const p = (0, node_path_1.join)(dir, n);
        let st;
        try {
            st = (0, node_fs_1.statSync)(p);
        }
        catch {
            continue;
        }
        if (st.isDirectory())
            scan(p, depth - 1, acc);
        else if ([".ttf", ".otf", ".ttc", ".otc"].includes((0, node_path_1.extname)(n).toLowerCase()))
            acc.push({ path: p, size: st.size, mtime: Math.round(st.mtimeMs) });
    }
}
class FontCatalog {
    byFamily = new Map();
    loaded = new Map();
    cache = new Map();
    files;
    /** `dirs`: carpetas adicionales; `system`: incluir las carpetas de fuentes del sistema (por defecto, sí). */
    constructor(o = {}) {
        const files = [];
        for (const d of [...(o.dirs ?? []), ...(o.system === false ? [] : defaultDirs())])
            scan(d, 5, files);
        // caché en la carpeta temporal: evita releer las cabeceras de todas las fuentes en cada ejecución
        const tmp = process.env.TMPDIR ?? process.env.TEMP ?? process.env.TMP ?? "/tmp";
        const cachePath = (0, node_path_1.join)(tmp, "mi-conversor-fuentes-v1.json");
        let cache = {};
        try {
            if ((0, node_fs_1.existsSync)(cachePath)) {
                const parsed = JSON.parse((0, node_fs_1.readFileSync)(cachePath, "utf8"));
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
                    cache = parsed;
            }
        }
        catch {
            cache = {};
        }
        const next = {};
        for (const f of files) {
            const hit = cache[f.path];
            // El caché vive en una carpeta temporal compartida: nunca confiar en rutas ni
            // metadatos serializados. El archivo debe ser exactamente el descubierto en disco.
            const validEntries = (value) => Array.isArray(value) && value.length <= 64 && value.every((entry) => !!entry && typeof entry === "object" &&
                entry.file === f.path &&
                Number.isSafeInteger(entry.index) &&
                entry.index >= 0 && entry.index < 32 &&
                typeof entry.family === "string" &&
                entry.family.length > 0 && entry.family.length <= 256 &&
                typeof entry.style === "string" &&
                entry.style.length <= 256 &&
                typeof entry.bold === "boolean" &&
                typeof entry.italic === "boolean");
            const validHit = !!hit && typeof hit === "object" &&
                hit.size === f.size && hit.mtime === f.mtime && validEntries(hit.entries);
            const entries = validHit ? hit.entries : readMeta(f.path);
            next[f.path] = { size: f.size, mtime: f.mtime, entries };
            for (const e of entries) {
                const k = norm(e.family);
                const arr = this.byFamily.get(k) ?? [];
                arr.push(e);
                this.byFamily.set(k, arr);
            }
        }
        try {
            (0, node_fs_1.writeFileSync)(cachePath, Buffer.from(JSON.stringify(next)));
        }
        catch { /* sin caché */ }
        this.files = files.length;
    }
    get families() { return [...new Set([...this.byFamily.values()].map((a) => a[0].family))].sort(); }
    has(family) { return this.resolveFamily(family) !== null; }
    resolveFamily(name, depth = 0) {
        const k = norm(name);
        const direct = this.byFamily.get(k);
        if (direct)
            return direct;
        if (depth > 2)
            return null;
        for (const alt of SUBST[k] ?? []) {
            const r = this.resolveFamily(alt, depth + 1);
            if (r)
                return r;
        }
        return null;
    }
    pickEntry(list, key) {
        const wantB = key === "bold" || key === "bolditalic", wantI = key === "italic" || key === "bolditalic";
        const score = (e) => (e.bold === wantB ? 2 : 0) + (e.italic === wantI ? 2 : 0) + (/regular|normal|book|roman/i.test(e.style) ? 0.5 : 0) - (/condensed|narrow|light|thin|black|extra/i.test(e.style) ? 1 : 0);
        const best = [...list].sort((a, b) => score(b) - score(a))[0];
        return { e: best, fauxBold: wantB && !best.bold, fauxItalic: wantI && !best.italic };
    }
    load(e) {
        const k = e.file + "#" + e.index;
        let f = this.loaded.get(k);
        if (!f) {
            f = new ttf_js_1.TtfFont((0, node_fs_1.readFileSync)(e.file), e.index);
            this.loaded.set(k, f);
        }
        return f;
    }
    /** Fuente de la familia indicada (o su sustituta) en el estilo pedido; null si no hay ninguna. */
    font(family, key) {
        const ck = norm(family) + ":" + key;
        if (this.cache.has(ck))
            return this.cache.get(ck);
        let res = null;
        const list = this.resolveFamily(family);
        if (list) {
            try {
                const p = this.pickEntry(list, key);
                res = { ttf: this.load(p.e), fauxBold: p.fauxBold, fauxItalic: p.fauxItalic };
            }
            catch {
                res = null;
            }
        }
        this.cache.set(ck, res);
        return res;
    }
    /** Candidatas para un carácter que la fuente principal no tiene: según su escritura e idioma. */
    fallbackFor(script, lang, key) {
        const names = [...(lang ? LANG_FALLBACK[lang.split("-")[0]] ?? [] : []), ...(SCRIPT_FALLBACK[script] ?? SCRIPT_FALLBACK.latin)];
        const out = [];
        for (const n of names) {
            const f = this.font(n, key);
            if (f && !out.some((o) => o.ttf === f.ttf))
                out.push(f);
        }
        return out;
    }
}
exports.FontCatalog = FontCatalog;
