"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readDocx = readDocx;
exports.renderDocx = renderDocx;
exports.convertDocx = convertDocx;
exports.appendDocx = appendDocx;
/**
 * Conversión de documentos Word (.docx) a PDF.
 * Lee el ZIP/XML de OOXML y lo dibuja con el motor de PdfDocument:
 * texto, listas, tablas (anidadas, combinadas, con bordes y estilos), imágenes,
 * cuadros de texto, formas, gráficos, secciones, encabezados y pies.
 */
const zip_js_1 = require("./zip.js");
const xml_js_1 = require("./xml.js");
const document_js_1 = require("./document.js");
const decimalInteger = (v) => {
    if (v === undefined || !/^[+-]?[0-9]+$/.test(v))
        return undefined;
    const parsed = Number(v);
    return Number.isSafeInteger(parsed) ? parsed : undefined;
};
const tw = (v) => {
    const parsed = decimalInteger(v);
    return parsed === undefined ? undefined : parsed / 20;
};
const num = (v) => decimalInteger(v);
const tog = (n) => {
    if (!n)
        return undefined;
    const v = (0, xml_js_1.attr)(n, "w:val");
    return !(v === "0" || v === "false" || v === "off" || v === "none");
};
const EMU = 12700;
// Límites más estrictos para XML procedente de paquetes DOCX no confiables.
// El ZIP aplica límites de expansión; aquí se limita además el árbol OOXML
// para evitar documentos con anidamiento o cantidad de nodos desproporcionados.
function parseDocxXml(source) {
    return (0, xml_js_1.parseXml)(source, {
        maxDepth: 128,
        maxNodes: 500_000,
        maxInputLength: 64 * 1024 * 1024,
        allowUndeclaredNamespaces: true,
    });
}
function isSupportedImage(b) {
    return (b.length > 8 && b.readUInt32BE(0) === 0x89504e47) || (b[0] === 0xff && b[1] === 0xd8) || b.toString("latin1", 0, 3) === "GIF" || (b[0] === 0x42 && b[1] === 0x4d);
}
function parseRPr(n) {
    const r = {};
    if (!n)
        return r;
    const set = (k, v) => { if (v !== undefined)
        r[k] = v; };
    set("b", tog((0, xml_js_1.kid)(n, "w:b")));
    set("i", tog((0, xml_js_1.kid)(n, "w:i")));
    set("u", tog((0, xml_js_1.kid)(n, "w:u")));
    set("strike", tog((0, xml_js_1.kid)(n, "w:strike")) ?? tog((0, xml_js_1.kid)(n, "w:dstrike")));
    set("caps", tog((0, xml_js_1.kid)(n, "w:caps")) ?? tog((0, xml_js_1.kid)(n, "w:smallCaps")));
    set("vanish", tog((0, xml_js_1.kid)(n, "w:vanish")));
    const rf = (0, xml_js_1.kid)(n, "w:rFonts");
    if (rf) {
        r.fAscii = (0, xml_js_1.attr)(rf, "w:ascii");
        r.fHAnsi = (0, xml_js_1.attr)(rf, "w:hAnsi");
        r.fEa = (0, xml_js_1.attr)(rf, "w:eastAsia");
        r.fCs = (0, xml_js_1.attr)(rf, "w:cs");
        // el tema manda sobre el nombre si van juntos; un nombre sin tema anula el tema heredado ("" = borrar)
        const th = (t, f) => t ?? (f ? "" : undefined);
        r.tAscii = th((0, xml_js_1.attr)(rf, "w:asciiTheme") ?? (0, xml_js_1.attr)(rf, "w:hAnsiTheme"), (0, xml_js_1.attr)(rf, "w:ascii") ?? (0, xml_js_1.attr)(rf, "w:hAnsi"));
        r.tEa = th((0, xml_js_1.attr)(rf, "w:eastAsiaTheme"), (0, xml_js_1.attr)(rf, "w:eastAsia"));
        r.tCs = th((0, xml_js_1.attr)(rf, "w:cstheme"), (0, xml_js_1.attr)(rf, "w:cs"));
    }
    const hl = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:highlight"), "w:val");
    const HL = { yellow: "FFFF00", green: "00FF00", cyan: "00FFFF", magenta: "FF00FF", blue: "0000FF", red: "FF0000", darkBlue: "000080", darkCyan: "008080", darkGreen: "008000", darkMagenta: "800080", darkRed: "800000", darkYellow: "808000", darkGray: "808080", lightGray: "C0C0C0", black: "000000", white: "FFFFFF" };
    const shf = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:shd"), "w:fill");
    if (hl && HL[hl])
        r.bg = "#" + HL[hl];
    else if (shf && shf !== "auto")
        r.bg = "#" + shf;
    for (const k of Object.keys(r))
        if (r[k] === undefined)
            delete r[k];
    const col = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:color"), "w:val");
    if (col)
        r.color = col;
    const sz = num((0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:sz"), "w:val"));
    if (sz)
        r.sz = sz / 2;
    const va = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:vertAlign"), "w:val");
    if (va)
        r.vert = va;
    const lg = (0, xml_js_1.kid)(n, "w:lang");
    if (lg) {
        if ((0, xml_js_1.attr)(lg, "w:val"))
            r.lang = (0, xml_js_1.attr)(lg, "w:val");
        if ((0, xml_js_1.attr)(lg, "w:eastAsia"))
            r.eastAsia = (0, xml_js_1.attr)(lg, "w:eastAsia");
    }
    return r;
}
function parsePPr(n) {
    const p = {};
    if (!n)
        return p;
    const jc = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:jc"), "w:val");
    if (jc)
        p.jc = jc;
    const sp = (0, xml_js_1.kid)(n, "w:spacing");
    if (sp) {
        p.before = tw((0, xml_js_1.attr)(sp, "w:before"));
        p.after = tw((0, xml_js_1.attr)(sp, "w:after"));
        p.line = num((0, xml_js_1.attr)(sp, "w:line"));
        p.lineRule = (0, xml_js_1.attr)(sp, "w:lineRule");
    }
    const ind = (0, xml_js_1.kid)(n, "w:ind");
    if (ind) {
        p.left = tw((0, xml_js_1.attr)(ind, "w:left") ?? (0, xml_js_1.attr)(ind, "w:start"));
        p.right = tw((0, xml_js_1.attr)(ind, "w:right") ?? (0, xml_js_1.attr)(ind, "w:end"));
        p.firstLine = tw((0, xml_js_1.attr)(ind, "w:firstLine"));
        p.hanging = tw((0, xml_js_1.attr)(ind, "w:hanging"));
    }
    if ((0, xml_js_1.kid)(n, "w:bidi"))
        p.bidi = tog((0, xml_js_1.kid)(n, "w:bidi"));
    if ((0, xml_js_1.kid)(n, "w:contextualSpacing"))
        p.ctx = tog((0, xml_js_1.kid)(n, "w:contextualSpacing"));
    const pb = (0, xml_js_1.kid)(n, "w:pBdr");
    if (pb)
        p.pBdr = parseBorders(pb);
    const pshd = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:shd"), "w:fill");
    if (pshd && pshd !== "auto")
        p.shd = "#" + pshd;
    const tb = (0, xml_js_1.kid)(n, "w:tabs");
    if (tb)
        p.tabsDef = (0, xml_js_1.kids)(tb, "w:tab").map((t) => ({ pos: (num((0, xml_js_1.attr)(t, "w:pos")) ?? 0) / 20, val: (0, xml_js_1.attr)(t, "w:val") ?? "left", leader: (0, xml_js_1.attr)(t, "w:leader") }));
    if ((0, xml_js_1.kid)(n, "w:widowControl"))
        p.widow = tog((0, xml_js_1.kid)(n, "w:widowControl"));
    if ((0, xml_js_1.kid)(n, "w:keepNext"))
        p.keepNext = tog((0, xml_js_1.kid)(n, "w:keepNext"));
    if ((0, xml_js_1.kid)(n, "w:keepLines"))
        p.keepLines = tog((0, xml_js_1.kid)(n, "w:keepLines"));
    if ((0, xml_js_1.kid)(n, "w:pageBreakBefore"))
        p.pageBreakBefore = tog((0, xml_js_1.kid)(n, "w:pageBreakBefore"));
    const np = (0, xml_js_1.kid)(n, "w:numPr");
    if (np) {
        p.numId = num((0, xml_js_1.attr)((0, xml_js_1.kid)(np, "w:numId"), "w:val"));
        const ilvlNode = (0, xml_js_1.kid)(np, "w:ilvl");
        const rawIlvl = (0, xml_js_1.attr)(ilvlNode, "w:val");
        p.ilvl = !ilvlNode ? 0 : rawIlvl === undefined ? Number.NaN : num(rawIlvl) ?? Number.NaN;
    }
    for (const k of Object.keys(p))
        if (p[k] === undefined)
            delete p[k];
    return p;
}
function parseBorders(n) {
    const b = {};
    if (!n)
        return b;
    const map = { "w:top": "top", "w:left": "left", "w:start": "left", "w:bottom": "bottom", "w:right": "right", "w:end": "right", "w:insideH": "insideH", "w:insideV": "insideV" };
    for (const c of (0, xml_js_1.elems)(n)) {
        const k = map[c.name];
        if (!k)
            continue;
        const v = (0, xml_js_1.attr)(c, "w:val") ?? "none";
        if (v === "none" || v === "nil") {
            b[k] = null;
            continue;
        }
        const col = (0, xml_js_1.attr)(c, "w:color");
        b[k] = { w: (num((0, xml_js_1.attr)(c, "w:sz")) ?? 4) / 8, color: col && col !== "auto" ? "#" + col : "#000000", space: num((0, xml_js_1.attr)(c, "w:space")) };
    }
    return b;
}
const merge = (...xs) => Object.assign({}, ...xs.map((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined))));
/** Resuelve destinos OPC internos sin permitir salir de la raíz del paquete. */
function resolveInternalPartPath(sourcePart, target) {
    if (!target || /[\\?#\u0000-\u001f\u007f]/.test(target) || target.startsWith("//"))
        return undefined;
    let decoded;
    try {
        decoded = decodeURIComponent(target);
    }
    catch {
        return undefined;
    }
    if (!decoded || /[\\?#\u0000-\u001f\u007f]/.test(decoded) || decoded.startsWith("//"))
        return undefined;
    const absolute = decoded.startsWith("/");
    const parts = absolute ? [] : sourcePart.split("/").slice(0, -1);
    const segments = (absolute ? decoded.slice(1) : decoded).split("/");
    for (const segment of segments) {
        if (!segment || segment === ".")
            continue;
        if (segment === "..") {
            if (parts.length === 0)
                return undefined;
            parts.pop();
            continue;
        }
        if (segment.includes(":"))
            return undefined;
        parts.push(segment);
    }
    return parts.length ? parts.join("/") : undefined;
}
/** Identifica campos de paginación por nombre exacto; PAGEREF y PAGECOUNT no son PAGE. */
function pageFieldToken(instruction) {
    const match = /^\s*([A-Z]+)(?=\s|$)/i.exec(instruction);
    if (!match)
        return null;
    const name = match[1].toUpperCase();
    return name === "NUMPAGES" ? "\uE001" : name === "PAGE" ? "\uE000" : null;
}
class Reader {
    zip;
    styles = new Map();
    defaultP = {};
    defaultR = {};
    defaultParaStyle = "Normal";
    abstract = new Map();
    nums = new Map();
    numOverrides = new Map();
    counters = new Map();
    rels = new Map();
    theme = new Map();
    themeFonts = {};
    warnings = [];
    warned = new Set();
    sections = [];
    secIndex = 0;
    cellP = {};
    cellR = {};
    defaultTab = 0;
    /** Los campos PAGE/NUMPAGES solo se resuelven dinámicamente en encabezados y pies. */
    resolvePageFields = false;
    constructor(zip) {
        this.zip = zip;
    }
    /** Familia de un nombre de tema de Word ("minorHAnsi", "majorEastAsia", "minorBidi"…). */
    themeFont(ref) {
        if (!ref)
            return undefined;
        const which = ref.startsWith("major") ? "major" : "minor";
        const kind = /EastAsia$/i.test(ref) ? "ea" : /Bidi$|^cs$/i.test(ref) ? "cs" : "latin";
        return this.themeFonts[which + kind] || undefined;
    }
    warn(msg) { if (!this.warned.has(msg)) {
        this.warned.add(msg);
        this.warnings.push(msg);
    } }
    // ---------- tema y colores
    loadTheme() {
        const xml = this.zip.text("word/theme/theme1.xml");
        if (!xml)
            return;
        const tree = parseDocxXml(xml);
        const findN = (n, name) => { if (n.name === name)
            return n; for (const c of (0, xml_js_1.elems)(n)) {
            const f = findN(c, name);
            if (f)
                return f;
        } return undefined; };
        for (const which of ["major", "minor"]) {
            const fn = findN(tree, `a:${which}Font`);
            for (const k of ["latin", "ea", "cs"]) {
                const tf = (0, xml_js_1.attr)((0, xml_js_1.kid)(fn, `a:${k}`), "typeface");
                if (tf)
                    this.themeFonts[which + k] = tf;
            }
        }
        const cs = findN(tree, "a:clrScheme");
        if (!cs)
            return;
        for (const c of (0, xml_js_1.elems)(cs)) {
            const v = (0, xml_js_1.elems)(c)[0];
            const hex = (0, xml_js_1.attr)(v, "val") ?? (0, xml_js_1.attr)(v, "lastClr");
            if (hex)
                this.theme.set(c.name.replace("a:", ""), hex);
        }
    }
    /** Color de un nodo (a:solidFill, a:fillRef…) con modificadores de luminosidad. */
    clr(n) {
        const c = n && (0, xml_js_1.elems)(n).find((x) => ["a:srgbClr", "a:schemeClr", "a:sysClr", "a:prstClr"].includes(x.name));
        if (!c)
            return undefined;
        let hex;
        if (c.name === "a:srgbClr")
            hex = (0, xml_js_1.attr)(c, "val");
        else if (c.name === "a:sysClr")
            hex = (0, xml_js_1.attr)(c, "lastClr");
        else if (c.name === "a:prstClr")
            hex = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00", gray: "808080" }[(0, xml_js_1.attr)(c, "val") ?? ""];
        else {
            const m = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
            const nm = (0, xml_js_1.attr)(c, "val") ?? "";
            hex = this.theme.get(m[nm] ?? nm);
        }
        if (!hex || !/^[0-9a-fA-F]{6}$/.test(hex))
            return undefined;
        const lm = num((0, xml_js_1.attr)((0, xml_js_1.kid)(c, "a:lumMod"), "val")), lo = num((0, xml_js_1.attr)((0, xml_js_1.kid)(c, "a:lumOff"), "val"));
        if (lm !== undefined || lo !== undefined)
            hex = adjustLum(hex, (lm ?? 100000) / 100000, (lo ?? 0) / 100000);
        return "#" + hex;
    }
    // ---------- estilos
    loadStyles() {
        const xml = this.zip.text("word/styles.xml");
        if (!xml)
            return;
        const root = parseDocxXml(xml);
        const dd = (0, xml_js_1.kid)(root, "w:docDefaults");
        this.defaultR = parseRPr((0, xml_js_1.kid)((0, xml_js_1.kid)(dd, "w:rPrDefault"), "w:rPr"));
        this.defaultP = parsePPr((0, xml_js_1.kid)((0, xml_js_1.kid)(dd, "w:pPrDefault"), "w:pPr"));
        for (const s of (0, xml_js_1.kids)(root, "w:style")) {
            const id = (0, xml_js_1.attr)(s, "w:styleId");
            if (!id)
                continue;
            const cond = {};
            for (const c of (0, xml_js_1.kids)(s, "w:tblStylePr")) {
                const sh = (0, xml_js_1.attr)((0, xml_js_1.kid)((0, xml_js_1.kid)(c, "w:tcPr"), "w:shd"), "w:fill");
                cond[(0, xml_js_1.attr)(c, "w:type") ?? ""] = { r: parseRPr((0, xml_js_1.kid)(c, "w:rPr")), p: parsePPr((0, xml_js_1.kid)(c, "w:pPr")), fill: sh && sh !== "auto" ? "#" + sh : undefined };
            }
            const sfill = (0, xml_js_1.attr)((0, xml_js_1.kid)((0, xml_js_1.kid)(s, "w:tblPr"), "w:shd"), "w:fill") ?? (0, xml_js_1.attr)((0, xml_js_1.kid)((0, xml_js_1.kid)(s, "w:tcPr"), "w:shd"), "w:fill");
            this.styles.set(id, { id, type: (0, xml_js_1.attr)(s, "w:type") ?? "paragraph", basedOn: (0, xml_js_1.attr)((0, xml_js_1.kid)(s, "w:basedOn"), "w:val"), p: parsePPr((0, xml_js_1.kid)(s, "w:pPr")), r: parseRPr((0, xml_js_1.kid)(s, "w:rPr")), borders: parseBorders((0, xml_js_1.kid)((0, xml_js_1.kid)(s, "w:tblPr"), "w:tblBorders")), cond, fill: sfill && sfill !== "auto" ? "#" + sfill : undefined });
            if ((0, xml_js_1.attr)(s, "w:default") === "1" && (0, xml_js_1.attr)(s, "w:type") === "paragraph")
                this.defaultParaStyle = id;
        }
    }
    chain(id) {
        const out = [];
        const seen = new Set();
        while (id && !seen.has(id) && this.styles.has(id)) {
            seen.add(id);
            const s = this.styles.get(id);
            out.unshift(s);
            id = s.basedOn;
        }
        return out;
    }
    styleP(id) { return merge(this.defaultP, this.cellP, ...this.chain(id ?? this.defaultParaStyle).map((s) => s.p)); }
    styleR(pid, cid) { return merge(this.defaultR, this.cellR, ...this.chain(pid ?? this.defaultParaStyle).map((s) => s.r), ...this.chain(cid).map((s) => s.r)); }
    // ---------- numeración
    loadNumbering() {
        const xml = this.zip.text("word/numbering.xml");
        if (!xml)
            return;
        const root = parseDocxXml(xml);
        const abstractIds = new Set();
        for (const a of (0, xml_js_1.kids)(root, "w:abstractNum")) {
            const id = num((0, xml_js_1.attr)(a, "w:abstractNumId"));
            if (id === undefined)
                continue;
            if (abstractIds.has(id)) {
                this.warn("Se ignoró abstractNumId duplicado " + id + " en numbering.xml.");
                continue;
            }
            abstractIds.add(id);
            const lv = new Map();
            for (const l of (0, xml_js_1.kids)(a, "w:lvl")) {
                const rawIlvl = (0, xml_js_1.attr)(l, "w:ilvl");
                const il = rawIlvl === undefined ? 0 : num(rawIlvl);
                if (il === undefined || il < 0 || il > 8) {
                    this.warn("Se ignoró un nivel ilvl inválido en abstractNum " + id + ".");
                    continue;
                }
                if (lv.has(il)) {
                    this.warn("Se ignoró el nivel ilvl duplicado " + il + " en abstractNum " + id + ".");
                    continue;
                }
                const restartNode = (0, xml_js_1.kid)(l, "w:lvlRestart");
                const restart = restartNode ? num((0, xml_js_1.attr)(restartNode, "w:val")) : undefined;
                if (restartNode && (restart === undefined || restart < 0 || restart > il)) {
                    this.warn("Se ignoró w:lvlRestart inválido en abstractNum " + id + ", nivel " + il + ".");
                }
                lv.set(il, { fmt: (0, xml_js_1.attr)((0, xml_js_1.kid)(l, "w:numFmt"), "w:val") ?? "decimal", text: (0, xml_js_1.attr)((0, xml_js_1.kid)(l, "w:lvlText"), "w:val") ?? "", start: num((0, xml_js_1.attr)((0, xml_js_1.kid)(l, "w:start"), "w:val")) ?? 1, restart: restartNode && restart !== undefined && restart >= 0 && restart <= il ? restart : undefined, legal: tog((0, xml_js_1.kid)(l, "w:isLgl")), p: parsePPr((0, xml_js_1.kid)(l, "w:pPr")), r: parseRPr((0, xml_js_1.kid)(l, "w:rPr")) });
            }
            this.abstract.set(id, lv);
        }
        const numIds = new Set();
        for (const n of (0, xml_js_1.kids)(root, "w:num")) {
            const id = num((0, xml_js_1.attr)(n, "w:numId")), a = num((0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:abstractNumId"), "w:val"));
            if (id === undefined || a === undefined)
                continue;
            if (numIds.has(id)) {
                this.warn("Se ignoró numId duplicado " + id + " en numbering.xml.");
                continue;
            }
            numIds.add(id);
            if (!this.abstract.has(a)) {
                this.warn("Se ignoró numId " + id + " porque referencia abstractNumId inexistente " + a + ".");
                continue;
            }
            this.nums.set(id, a);
            const overrides = new Map();
            for (const override of (0, xml_js_1.kids)(n, "w:lvlOverride")) {
                const ilvl = num((0, xml_js_1.attr)(override, "w:ilvl"));
                if (ilvl === undefined || ilvl < 0 || ilvl > 8) {
                    this.warn("Se ignoró un w:lvlOverride DOCX con nivel inválido para numId " + id + ".");
                    continue;
                }
                if (overrides.has(ilvl)) {
                    this.warn("Se ignoró w:lvlOverride duplicado para numId " + id + ", nivel " + ilvl + ".");
                    continue;
                }
                const item = {};
                const start = num((0, xml_js_1.attr)((0, xml_js_1.kid)(override, "w:startOverride"), "w:val"));
                if (start !== undefined && start > 0)
                    item.start = start;
                else if ((0, xml_js_1.kid)(override, "w:startOverride"))
                    this.warn("Se ignoró un w:startOverride DOCX no positivo para numId " + id + ", nivel " + ilvl + ".");
                const level = (0, xml_js_1.kid)(override, "w:lvl");
                if (level) {
                    item.level = {
                        fmt: (0, xml_js_1.attr)((0, xml_js_1.kid)(level, "w:numFmt"), "w:val") ?? this.abstract.get(a)?.get(ilvl)?.fmt ?? "decimal",
                        text: (0, xml_js_1.attr)((0, xml_js_1.kid)(level, "w:lvlText"), "w:val") ?? this.abstract.get(a)?.get(ilvl)?.text ?? "",
                        start: num((0, xml_js_1.attr)((0, xml_js_1.kid)(level, "w:start"), "w:val")) ?? this.abstract.get(a)?.get(ilvl)?.start ?? 1,
                        restart: (() => {
                            const node = (0, xml_js_1.kid)(level, "w:lvlRestart");
                            const value = node ? num((0, xml_js_1.attr)(node, "w:val")) : undefined;
                            const inherited = this.abstract.get(a)?.get(ilvl)?.restart;
                            if (node && (value === undefined || value < 0 || value > ilvl)) {
                                this.warn("Se ignoró w:lvlRestart inválido en numId " + id + ", nivel " + ilvl + ".");
                                return inherited;
                            }
                            return node ? value : inherited;
                        })(),
                        legal: tog((0, xml_js_1.kid)(level, "w:isLgl")) ?? this.abstract.get(a)?.get(ilvl)?.legal,
                        p: parsePPr((0, xml_js_1.kid)(level, "w:pPr")),
                        r: parseRPr((0, xml_js_1.kid)(level, "w:rPr")),
                    };
                }
                overrides.set(ilvl, item);
            }
            if (overrides.size)
                this.numOverrides.set(id, overrides);
        }
    }
    numberPrefix(numId, ilvl) {
        // OOXML define nueve niveles (0..8). No permitir que un ilvl hostil
        // convierta los contadores en arrays dispersos enormes.
        if (!Number.isInteger(ilvl) || ilvl < 0 || ilvl > 8)
            return null;
        const baseLevel = this.abstract.get(this.nums.get(numId) ?? -1)?.get(ilvl);
        const override = this.numOverrides.get(numId)?.get(ilvl);
        const lv = override?.level ?? baseLevel;
        if (!lv)
            return null;
        const c = this.counters.get(numId) ?? [];
        c[ilvl] = (c[ilvl] === undefined ? override?.start ?? lv.start : c[ilvl] + 1);
        for (let k = ilvl + 1; k < c.length; k++) {
            const deeper = this.numOverrides.get(numId)?.get(k)?.level
                ?? this.abstract.get(this.nums.get(numId) ?? -1)?.get(k);
            // OOXML lvlRestart is one-based; zero means that this level never restarts.
            // When omitted, a level restarts when its immediately preceding level increments.
            const restart = deeper?.restart ?? k;
            if (restart !== 0 && restart === ilvl + 1)
                c[k] = undefined;
        }
        this.counters.set(numId, c);
        if (lv.fmt === "none")
            return { text: "", lvl: lv };
        if (lv.fmt === "bullet") {
            let ch = lv.text || "•";
            if (/[\uf000-\uf0ff]/.test(ch))
                ch = "•";
            else if (ch === "o")
                ch = "◦";
            else if (ch === "§")
                ch = "▪";
            return { text: ch, lvl: lv };
        }
        const text = lv.text.replace(/%(\d)/g, (_, d) => {
            const k = Number(d) - 1;
            const lk = this.numOverrides.get(numId)?.get(k)?.level ?? this.abstract.get(this.nums.get(numId) ?? -1)?.get(k);
            const start = this.numOverrides.get(numId)?.get(k)?.start ?? lk?.start ?? 1;
            return fmtNum(c[k] ?? start, lv.legal ? "decimal" : lk?.fmt ?? "decimal");
        });
        return { text, lvl: lv };
    }
    loadRels(part = "word/document.xml") {
        const m = new Map();
        const slash = part.lastIndexOf("/");
        const xml = this.zip.text(`${part.slice(0, slash)}/_rels/${part.slice(slash + 1)}.rels`);
        if (!xml)
            return m;
        const seenIds = new Set();
        const relRoot = parseDocxXml(xml);
        // OPC permite que el espacio de nombres de relaciones use un prefijo XML
        // arbitrario (o el espacio de nombres predeterminado). No fijar el nombre
        // léxico a "Relationship": el prefijo no forma parte del nombre expandido.
        for (const r of (0, xml_js_1.elems)(relRoot).filter((node) => node.name.split(":").pop() === "Relationship")) {
            const id = (0, xml_js_1.attr)(r, "Id"), target = (0, xml_js_1.attr)(r, "Target"), mode = (0, xml_js_1.attr)(r, "TargetMode");
            if (!id) {
                this.warn("Se ignoró una relación sin Id en " + part + ".");
                continue;
            }
            if (seenIds.has(id)) {
                this.warn("Se ignoraron las relaciones con Id duplicado " + JSON.stringify(id) + " en " + part + ".");
                m.delete(id);
                continue;
            }
            seenIds.add(id);
            if (!target) {
                this.warn("Se ignoró la relación " + JSON.stringify(id) + " sin Target en " + part + ".");
                continue;
            }
            if (mode !== undefined && mode !== "Internal" && mode !== "External") {
                this.warn("Se ignoró la relación " + JSON.stringify(id) + " con TargetMode no válido " + JSON.stringify(mode) + " en " + part + ".");
                continue;
            }
            if (mode === "External") {
                if (((0, xml_js_1.attr)(r, "Type") ?? "").endsWith("/hyperlink")) {
                    this.warn("Se conservó el texto del hipervínculo externo DOCX (relación " + JSON.stringify(id) + "), pero no se creó un enlace clicable en el PDF.");
                }
                continue;
            }
            const resolved = resolveInternalPartPath(part, target);
            if (!resolved) {
                this.warn("Se ignoró el destino interno inseguro " + JSON.stringify(target) + " de la relación " + JSON.stringify(id) + " en " + part + ".");
                continue;
            }
            // A relationship is only useful when its target part actually exists in
            // the OPC package. Reject dangling references instead of deferring errors.
            if (!this.zip.has(resolved)) {
                this.warn("Se ignoró la relación " + JSON.stringify(id) + " cuyo destino interno no existe en el paquete: " + JSON.stringify(resolved) + ".");
                continue;
            }
            m.set(id, resolved);
        }
        return m;
    }
    parseSect(n) {
        const sz = (0, xml_js_1.kid)(n, "w:pgSz"), mg = (0, xml_js_1.kid)(n, "w:pgMar"), colsNode = (0, xml_js_1.kid)(n, "w:cols");
        const rawCount = (0, xml_js_1.attr)(colsNode, "w:num");
        const parsedCount = rawCount === undefined ? 1 : decimalInteger(rawCount);
        const validCount = parsedCount !== undefined && parsedCount >= 1;
        if (!validCount)
            this.warn("El número w:num de columnas de una sección DOCX no es un entero positivo seguro; se usará una sola columna.");
        const rawGap = (0, xml_js_1.attr)(colsNode, "w:space");
        const parsedGap = rawGap === undefined ? 720 : decimalInteger(rawGap);
        const validGap = parsedGap !== undefined && parsedGap >= 0;
        if (!validGap)
            this.warn("La separación w:space de una sección DOCX no es un entero no negativo válido; se usará 720 twips.");
        const pick = (name, type) => {
            const r = (0, xml_js_1.kids)(n, name).find((x) => ((0, xml_js_1.attr)(x, "w:type") ?? "default") === type);
            return r ? (0, xml_js_1.attr)(r, "r:id") : undefined;
        };
        return {
            w: tw((0, xml_js_1.attr)(sz, "w:w")) ?? 595.3, h: tw((0, xml_js_1.attr)(sz, "w:h")) ?? 841.9,
            top: Math.abs(tw((0, xml_js_1.attr)(mg, "w:top")) ?? 72), right: tw((0, xml_js_1.attr)(mg, "w:right")) ?? 72, bottom: Math.abs(tw((0, xml_js_1.attr)(mg, "w:bottom")) ?? 72), left: tw((0, xml_js_1.attr)(mg, "w:left")) ?? 72,
            header: tw((0, xml_js_1.attr)(mg, "w:header")) ?? 36, footer: tw((0, xml_js_1.attr)(mg, "w:footer")) ?? 36,
            cols: validCount && parsedCount > 1 ? { n: parsedCount, gap: (validGap ? parsedGap : 720) / 20 } : undefined,
            headerRef: pick("w:headerReference", "default"), footerRef: pick("w:footerReference", "default"),
            headerFirstRef: pick("w:headerReference", "first"), footerFirstRef: pick("w:footerReference", "first"),
            headerEvenRef: pick("w:headerReference", "even"), footerEvenRef: pick("w:footerReference", "even"),
            titlePg: !!(0, xml_js_1.kid)(n, "w:titlePg"), type: (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:type"), "w:val"),
        };
    }
    // ---------- párrafos
    paragraph(p) {
        const ppr = (0, xml_js_1.kid)(p, "w:pPr");
        const styleId = (0, xml_js_1.attr)((0, xml_js_1.kid)(ppr, "w:pStyle"), "w:val");
        const direct = parsePPr(ppr);
        let pp = merge(this.styleP(styleId), direct);
        const out = [];
        const extras = [];
        let spans = [];
        let prefix = null;
        if (pp.numId && pp.numId > 0) {
            const requestedIlvl = pp.ilvl ?? 0;
            if (!Number.isInteger(requestedIlvl) || requestedIlvl < 0 || requestedIlvl > 8) {
                this.warn(`Se ignoró w:ilvl inválido (${String(requestedIlvl)}) en un párrafo con numId ${pp.numId}.`);
            }
            else {
                prefix = this.numberPrefix(pp.numId, requestedIlvl);
                if (prefix) {
                    const lp = prefix.lvl.p;
                    pp = merge(pp, { left: direct.left ?? lp.left ?? pp.left, hanging: direct.hanging ?? lp.hanging ?? pp.hanging, firstLine: direct.firstLine });
                }
            }
        }
        const baseR = this.styleR(styleId);
        // las tabulaciones se acumulan desde los estilos y el párrafo; "clear" borra una heredada
        const tabMap = new Map();
        for (const t of [...this.chain(styleId ?? this.defaultParaStyle).flatMap((s) => s.p.tabsDef ?? []), ...(direct.tabsDef ?? [])]) {
            if (t.val === "clear")
                tabMap.delete(t.pos);
            else
                tabMap.set(t.pos, t);
        }
        const tabs = [...tabMap.values()].filter((t) => ["left", "center", "right", "decimal"].includes(t.val)).map((t) => ({ pos: t.pos, align: t.val, leader: t.leader === "dot" || t.leader === "hyphen" || t.leader === "underscore" || t.leader === "middleDot" ? t.leader : undefined }));
        const fields = [];
        const makeSpan = (text, rp) => {
            const bold = !!rp.b, ital = !!rp.i;
            const font = bold && ital ? "bolditalic" : bold ? "bold" : ital ? "italic" : "regular";
            const base = rp.sz ?? 11;
            const sup = rp.vert === "superscript", sub = rp.vert === "subscript";
            const hasCjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text);
            const lang = hasCjk && rp.eastAsia ? rp.eastAsia : rp.lang;
            const col = rp.color && rp.color !== "auto" ? "#" + rp.color : "#000000";
            return { family: this.themeFont(rp.tAscii) ?? rp.fAscii ?? rp.fHAnsi, familyEa: this.themeFont(rp.tEa) ?? rp.fEa, familyCs: this.themeFont(rp.tCs) ?? rp.fCs, bg: rp.bg, text: rp.caps ? text.toUpperCase() : text, font, size: sup || sub ? base * 0.65 : base, color: col, underline: rp.u, strike: rp.strike, shift: sup ? base * 0.35 : sub ? -base * 0.15 : undefined, lang };
        };
        const pStyle = () => {
            const rtl = pp.bidi ? true : undefined;
            let align = "start";
            switch (pp.jc) {
                case "center":
                    align = "center";
                    break;
                // en párrafos bidi de Word, «left» significa «inicio» y «right» significa «fin»
                case "right":
                case "end":
                    align = pp.bidi || pp.jc === "end" ? "end" : "right";
                    break;
                case "left":
                case "start":
                    align = pp.bidi || pp.jc === "start" ? "start" : "left";
                    break;
                case "both":
                case "distribute":
                    align = "justify";
                    break;
                default: align = "start";
            }
            if (!pp.bidi && align === "left")
                align = "start";
            const st = { align, rtl, spaceBefore: pp.before ?? 0, spaceAfter: pp.after ?? 0, indentLeft: pp.left ?? 0, indentRight: pp.right ?? 0, firstLine: pp.hanging ? -pp.hanging : pp.firstLine ?? 0, size: baseR.sz ?? 11 };
            const L = pp.line;
            if (L !== undefined) {
                if (pp.lineRule === "exact")
                    st.lineExact = L / 20;
                else if (pp.lineRule === "atLeast")
                    st.lineAtLeast = L / 20;
                else
                    st.lineHeight = L / 240;
            }
            else
                st.lineHeight = 1;
            st.lineNatural = true;
            if (tabs.length)
                st.tabs = tabs;
            if (pp.pBdr) {
                const bd = pp.pBdr;
                st.border = { top: bd.top, left: bd.left, bottom: bd.bottom, right: bd.right };
            }
            if (pp.shd)
                st.shade = pp.shd;
            if (this.defaultTab)
                st.tabDefault = this.defaultTab;
            st.widowControl = pp.widow ?? true;
            st.keepNext = pp.keepNext;
            st.keepLines = pp.keepLines;
            return st;
        };
        const addRun = (r) => {
            const rpr = (0, xml_js_1.kid)(r, "w:rPr");
            const rs = (0, xml_js_1.attr)((0, xml_js_1.kid)(rpr, "w:rStyle"), "w:val");
            const rp = merge(baseR, ...this.chain(rs).map((s) => s.r), parseRPr(rpr));
            let text = "";
            const flush = () => {
                if (!text)
                    return;
                const f = fields[fields.length - 1];
                if (f && (f.phase === "instr" || f.token)) {
                    text = "";
                    return;
                }
                if (!rp.vanish)
                    spans.push(makeSpan(text, rp));
                text = "";
            };
            for (const c of (0, xml_js_1.elems)(r)) {
                switch (c.name) {
                    case "w:t":
                        text += (0, xml_js_1.textOf)(c);
                        break;
                    case "w:tab":
                        text += "\t";
                        break;
                    case "w:br":
                    case "w:cr":
                        if ((0, xml_js_1.attr)(c, "w:type") === "page" || (0, xml_js_1.attr)(c, "w:type") === "column") {
                            flush();
                            out.push({ t: "p", spans, st: pStyle(), pageBreakBefore: false });
                            spans = [];
                            out.push({ t: (0, xml_js_1.attr)(c, "w:type") === "column" ? "cb" : "pb" });
                        }
                        else
                            text += "\n";
                        break;
                    case "w:noBreakHyphen":
                        text += "\u2011";
                        break;
                    case "w:footnoteReference":
                    case "w:endnoteReference":
                        this.warn("Se omitió una referencia a nota al pie o nota final: la importación de notas DOCX todavía no está implementada.");
                        break;
                    case "w:commentReference":
                        this.warn("Se omitió una referencia a comentario DOCX: los comentarios no se incorporan al PDF.");
                        break;
                    case "w:object":
                        this.warn("Se omitió un objeto OLE incrustado en DOCX: los objetos OLE no se importan al PDF.");
                        break;
                    case "w:fldChar": {
                        flush();
                        const ty = (0, xml_js_1.attr)(c, "w:fldCharType");
                        if (ty === "begin")
                            fields.push({ instr: "", phase: "instr", token: null });
                        else if (ty === "separate") {
                            const f = fields[fields.length - 1];
                            if (f) {
                                f.phase = "result";
                                const token = pageFieldToken(f.instr);
                                f.token = this.resolvePageFields ? token : null;
                                if (f.token)
                                    spans.push(makeSpan(f.token, rp));
                                else if (token)
                                    this.warn("Los campos PAGE y NUMPAGES del cuerpo principal conservan su resultado almacenado; no se recalculan durante la paginación.");
                            }
                        }
                        else if (ty === "end")
                            fields.pop();
                        break;
                    }
                    case "w:instrText": {
                        const f = fields[fields.length - 1];
                        if (f)
                            f.instr += (0, xml_js_1.textOf)(c);
                        break;
                    }
                    case "w:drawing":
                    case "w:pict":
                    case "mc:AlternateContent":
                        this.drawing(c, extras, pp);
                        break;
                    default: break;
                }
            }
            flush();
        };
        const walk = (n) => {
            for (const c of (0, xml_js_1.elems)(n)) {
                if (c.name === "w:r")
                    addRun(c);
                else if (c.name === "w:fldSimple") {
                    const tok = pageFieldToken((0, xml_js_1.attr)(c, "w:instr") ?? "");
                    if (tok && this.resolvePageFields)
                        spans.push(makeSpan(tok, baseR));
                    else {
                        if (tok)
                            this.warn("Los campos PAGE y NUMPAGES del cuerpo principal conservan su resultado almacenado; no se recalculan durante la paginación.");
                        walk(c);
                    }
                }
                else if (["w:hyperlink", "w:ins", "w:smartTag", "w:sdt", "w:sdtContent", "w:customXml"].includes(c.name))
                    walk(c);
            }
        };
        walk(p);
        if (prefix)
            spans.unshift(makeSpan(prefix.text + "\t", merge(baseR, prefix.lvl.r)));
        const sp = (0, xml_js_1.kid)(ppr, "w:sectPr");
        const floats = extras.filter((b) => b.t === "float"), inline = extras.filter((b) => b.t !== "float");
        if (spans.length || !inline.length) {
            const st = pStyle();
            if (!spans.length)
                spans.push({ text: "", size: baseR.sz ?? 11 });
            out.push({ t: "p", spans, st, pageBreakBefore: !!pp.pageBreakBefore, styleKey: styleId ?? "", ctx: !!pp.ctx });
        }
        out.push(...inline);
        out.unshift(...floats); // los objetos anclados se colocan al empezar el párrafo de anclaje
        if (sp) {
            this.sections.push(this.parseSect(sp));
            this.secIndex++;
            out.push({ t: "section", index: this.secIndex });
        }
        return out;
    }
    // ---------- dibujos: imágenes, formas con texto, gráficos
    floatSpec(anchor) {
        const emu = (n) => (num(n ? (0, xml_js_1.textOf)(n).trim() : undefined) ?? 0) / EMU;
        const ph = (0, xml_js_1.kid)(anchor, "wp:positionH"), pv = (0, xml_js_1.kid)(anchor, "wp:positionV");
        const al = (n) => { const a = (0, xml_js_1.kid)(n, "wp:align"); return a ? (0, xml_js_1.textOf)(a).trim() : undefined; };
        const wrapEl = (0, xml_js_1.elems)(anchor).find((e) => e.name.startsWith("wp:wrap"));
        const wrap = !wrapEl || wrapEl.name === "wp:wrapNone" ? "none" : wrapEl.name === "wp:wrapTopAndBottom" ? "topbottom" : "square";
        const d = (k) => (num((0, xml_js_1.attr)(anchor, k)) ?? 0) / EMU;
        return {
            relH: (0, xml_js_1.attr)(ph, "relativeFrom") ?? "column", alignH: al(ph), offH: emu((0, xml_js_1.kid)(ph, "wp:posOffset")),
            relV: (0, xml_js_1.attr)(pv, "relativeFrom") ?? "paragraph", alignV: al(pv), offV: emu((0, xml_js_1.kid)(pv, "wp:posOffset")),
            wrap, behind: (0, xml_js_1.attr)(anchor, "behindDoc") === "1", dist: { t: d("distT"), b: d("distB"), l: d("distL"), r: d("distR") },
        };
    }
    drawing(n, out, pp) {
        const root = n.name === "mc:AlternateContent" ? (0, xml_js_1.kid)(n, "mc:Choice") ?? n : n;
        const find = (x, name) => { if (x.name === name)
            return x; for (const c of (0, xml_js_1.elems)(x)) {
            const f = find(c, name);
            if (f)
                return f;
        } return undefined; };
        const ext = find(root, "wp:extent");
        const ew = (num((0, xml_js_1.attr)(ext, "cx")) ?? 0) / EMU, eh = (num((0, xml_js_1.attr)(ext, "cy")) ?? 0) / EMU;
        const anchor = find(root, "wp:anchor");
        const spec = anchor ? this.floatSpec(anchor) : null;
        const posH = anchor ? (0, xml_js_1.textOf)((0, xml_js_1.kid)((0, xml_js_1.kid)(anchor, "wp:positionH") ?? anchor, "wp:align") ?? { name: "", attrs: {}, children: [] }).trim() : "";
        const align = posH === "center" ? "center" : posH === "right" ? "right" : pp.jc === "center" ? "center" : pp.jc === "right" ? "right" : "left";
        const local = [];
        let found = false;
        const visit = (x) => {
            if (x.name === "pic:pic") {
                found = true;
                this.picture(x, local, ew, eh, align);
                return;
            }
            if (x.name === "wps:wsp") {
                found = true;
                const b = this.shape(x, ew, eh, align);
                if (b)
                    local.push(b);
                return;
            }
            if (x.name === "wpg:wgp") {
                found = true;
                const g = this.group(x, ew, eh, align);
                if (g)
                    local.push(g);
                return;
            }
            if (x.name === "c:chart") {
                found = true;
                const b = this.chart((0, xml_js_1.attr)(x, "r:id"), ew, eh, align);
                if (b)
                    local.push(b);
                return;
            }
            if (x.name === "mc:Fallback")
                return;
            if (x.name === "v:shape" || x.name === "v:rect" || x.name === "v:roundrect" || x.name === "v:oval") {
                found = true;
                this.vml(x, local, align);
                return;
            }
            for (const c of (0, xml_js_1.elems)(x))
                visit(c);
        };
        visit(root);
        if (!found)
            this.warn("Elemento gráfico no soportado (SmartArt u objeto incrustado)");
        for (const b of local)
            out.push(spec ? { t: "float", spec, inner: b } : b);
    }
    /** Grupo de formas: cada hijo conserva su posición relativa dentro del grupo. */
    group(x, ew, eh, align) {
        const xf = (0, xml_js_1.kid)((0, xml_js_1.kid)(x, "wpg:grpSpPr"), "a:xfrm");
        const ext = (0, xml_js_1.kid)(xf, "a:ext"), cho = (0, xml_js_1.kid)(xf, "a:chOff"), che = (0, xml_js_1.kid)(xf, "a:chExt");
        const gw = ext ? (num((0, xml_js_1.attr)(ext, "cx")) ?? 0) / EMU : ew, gh = ext ? (num((0, xml_js_1.attr)(ext, "cy")) ?? 0) / EMU : eh;
        const sx = ext && che && num((0, xml_js_1.attr)(che, "cx")) ? (num((0, xml_js_1.attr)(ext, "cx")) ?? 1) / (num((0, xml_js_1.attr)(che, "cx")) ?? 1) : 1;
        const sy = ext && che && num((0, xml_js_1.attr)(che, "cy")) ? (num((0, xml_js_1.attr)(ext, "cy")) ?? 1) / (num((0, xml_js_1.attr)(che, "cy")) ?? 1) : 1;
        const ox = num((0, xml_js_1.attr)(cho, "x")) ?? 0, oy = num((0, xml_js_1.attr)(cho, "y")) ?? 0;
        const children = [];
        for (const c of (0, xml_js_1.elems)(x)) {
            if (c.name === "wpg:grpSpPr" || c.name === "wpg:cNvGrpSpPr")
                continue;
            const spPr = (0, xml_js_1.kid)(c, c.name === "pic:pic" ? "pic:spPr" : "wps:spPr") ?? (0, xml_js_1.kid)(c, "wpg:grpSpPr");
            const cx = (0, xml_js_1.kid)(spPr, "a:xfrm");
            const off = (0, xml_js_1.kid)(cx, "a:off"), ce = (0, xml_js_1.kid)(cx, "a:ext");
            const w = ((num((0, xml_js_1.attr)(ce, "cx")) ?? 0) * sx) / EMU, h = ((num((0, xml_js_1.attr)(ce, "cy")) ?? 0) * sy) / EMU;
            const dx = (((num((0, xml_js_1.attr)(off, "x")) ?? 0) - ox) * sx) / EMU, dy = (((num((0, xml_js_1.attr)(off, "y")) ?? 0) - oy) * sy) / EMU;
            const tmp = [];
            if (c.name === "pic:pic")
                this.picture(c, tmp, w, h, "left");
            else if (c.name === "wps:wsp") {
                const b = this.shape(c, w, h, "left");
                if (b)
                    tmp.push(b);
            }
            else if (c.name === "wpg:wgp") {
                const g = this.group(c, w, h, "left");
                if (g)
                    tmp.push(g);
            }
            for (const b of tmp) {
                if (b.t === "img" || b.t === "box") {
                    b.w = w || b.w;
                    b.h = h || b.h;
                }
                children.push({ b, dx, dy, w: w || ("w" in b ? b.w : 0), h: h || ("h" in b ? b.h : 0) });
            }
        }
        return { t: "group", w: gw || ew, h: gh || eh, align, children };
    }
    /** Marco gris que conserva el tamaño de un objeto que no se puede dibujar (la maquetación no cambia). */
    placeholder(label, w, h, align) {
        return { t: "box", w: w || 100, h: h || 60, kind: "rect", fill: "#F2F2F2", stroke: "#999999", strokeW: 0.5, pad: [4, 4, 4, 4], align, anchor: "ctr",
            blocks: [{ t: "p", spans: [{ text: label, size: 8, color: "#666666" }], st: { align: "center", size: 8 }, pageBreakBefore: false }] };
    }
    picture(x, out, ew, eh, align) {
        const blip = (function f(n) { if (n.name === "a:blip")
            return n; for (const c of (0, xml_js_1.elems)(n)) {
            const r = f(c);
            if (r)
                return r;
        } return undefined; })(x);
        const id = (0, xml_js_1.attr)(blip, "r:embed");
        const xf = (0, xml_js_1.kid)((0, xml_js_1.kid)(x, "pic:spPr"), "a:xfrm");
        const sx = (0, xml_js_1.kid)(xf, "a:ext");
        const w = sx ? (num((0, xml_js_1.attr)(sx, "cx")) ?? 0) / EMU : ew, h = sx ? (num((0, xml_js_1.attr)(sx, "cy")) ?? 0) / EMU : eh;
        const target = id ? this.rels.get(id) : undefined;
        const data = target ? this.zip.read(target) : null;
        if (!data) {
            this.warn((0, xml_js_1.attr)(blip, "r:link") ? "Imagen vinculada a un archivo externo: se dibuja un marco" : `Imagen no encontrada (${id ?? "sin id"}): se dibuja un marco`);
            out.push(this.placeholder("[imagen no disponible]", w, h, align));
            return;
        }
        if (!isSupportedImage(data)) {
            const ext = (target?.split(".").pop() ?? "").toUpperCase();
            this.warn(`Imagen ${ext} no soportada (usa JPG, PNG, GIF o BMP): se dibuja un marco del mismo tamaño`);
            out.push(this.placeholder(`[imagen ${ext} no soportada]`, w, h, align));
            return;
        }
        const sr = (0, xml_js_1.kid)((0, xml_js_1.kid)(x, "pic:blipFill"), "a:srcRect");
        const f = (k) => Math.max(0, (num((0, xml_js_1.attr)(sr, k)) ?? 0) / 100000);
        const crop = sr ? { l: f("l"), t: f("t"), r: f("r"), b: f("b") } : undefined;
        const rot = (num((0, xml_js_1.attr)(xf, "rot")) ?? 0) / 60000;
        out.push({ t: "img", buf: data, w, h, align, crop: crop && (crop.l || crop.t || crop.r || crop.b) ? crop : undefined, rot: rot || undefined });
    }
    shape(x, ew, eh, align) {
        const spPr = (0, xml_js_1.kid)(x, "wps:spPr");
        const sx = (0, xml_js_1.kid)((0, xml_js_1.kid)(spPr, "a:xfrm"), "a:ext");
        const w = sx ? (num((0, xml_js_1.attr)(sx, "cx")) ?? 0) / EMU : ew, h = sx ? (num((0, xml_js_1.attr)(sx, "cy")) ?? 0) / EMU : eh;
        const kind = (0, xml_js_1.attr)((0, xml_js_1.kid)(spPr, "a:prstGeom"), "prst") ?? "rect";
        const style = (0, xml_js_1.kid)(x, "wps:style");
        let fill;
        if ((0, xml_js_1.kid)(spPr, "a:noFill"))
            fill = undefined;
        else if ((0, xml_js_1.kid)(spPr, "a:solidFill"))
            fill = this.clr((0, xml_js_1.kid)(spPr, "a:solidFill"));
        else if (style && (num((0, xml_js_1.attr)((0, xml_js_1.kid)(style, "a:fillRef"), "idx")) ?? 0) > 0)
            fill = this.clr((0, xml_js_1.kid)(style, "a:fillRef"));
        let stroke, strokeW = 0.75;
        const ln = (0, xml_js_1.kid)(spPr, "a:ln");
        if (ln && (0, xml_js_1.kid)(ln, "a:noFill"))
            stroke = undefined;
        else if (ln && (0, xml_js_1.kid)(ln, "a:solidFill")) {
            stroke = this.clr((0, xml_js_1.kid)(ln, "a:solidFill"));
            strokeW = (num((0, xml_js_1.attr)(ln, "w")) ?? 9525) / EMU;
        }
        else if (style && (num((0, xml_js_1.attr)((0, xml_js_1.kid)(style, "a:lnRef"), "idx")) ?? 0) > 0) {
            stroke = this.clr((0, xml_js_1.kid)(style, "a:lnRef"));
            strokeW = (num((0, xml_js_1.attr)(ln, "w")) ?? 12700) / EMU;
        }
        let fillImg;
        const bf = (0, xml_js_1.kid)(spPr, "a:blipFill");
        if (bf) {
            const rid = (0, xml_js_1.attr)((0, xml_js_1.kid)(bf, "a:blip"), "r:embed");
            const dt = rid ? this.rels.get(rid) : undefined;
            const buf = dt ? this.zip.read(dt) : null;
            if (buf && isSupportedImage(buf))
                fillImg = buf;
        }
        const bp = (0, xml_js_1.kid)(x, "wps:bodyPr");
        const ins = (k, d) => (num((0, xml_js_1.attr)(bp, k)) ?? d) / EMU;
        const pad = [ins("lIns", 91440), ins("tIns", 45720), ins("rIns", 91440), ins("bIns", 45720)];
        const tx = (0, xml_js_1.kid)((0, xml_js_1.kid)(x, "wps:txbx"), "w:txbxContent");
        const blocks = tx ? this.blocksOf(tx) : [];
        if (!["rect", "roundRect", "ellipse", "line", "straightConnector1", "flowChartProcess", "snip1Rect", "wedgeRectCallout"].includes(kind))
            this.warn(`Forma «${kind}» dibujada como rectángulo`);
        return { t: "box", w: w || 100, h: h || 40, kind, fill, stroke, strokeW, pad, blocks, align, anchor: (0, xml_js_1.attr)(bp, "anchor"), fillImg };
    }
    /** Cuadros de texto en formato VML antiguo (w:pict). */
    vml(x, out, align) {
        if ((function f(n) { if (n.name === "v:textpath")
            return true; return (0, xml_js_1.elems)(n).some(f); })(x)) {
            this.warn("Texto WordArt / marca de agua de texto: no soportado");
            return;
        }
        const style = (0, xml_js_1.attr)(x, "style") ?? "";
        const dim0 = (k) => { const m = new RegExp(k + ":\\s*([\\d.]+)(pt|in|cm|mm|px)?").exec(style); if (!m)
            return 0; const v = Number(m[1]); const u = m[2] ?? "pt"; return u === "in" ? v * 72 : u === "cm" ? v * 28.35 : u === "mm" ? v * 2.835 : u === "px" ? v * 0.75 : v; };
        const imd = (function f(n) { if (n.name === "v:imagedata")
            return n; for (const c of (0, xml_js_1.elems)(n)) {
            const r = f(c);
            if (r)
                return r;
        } return undefined; })(x);
        if (imd) {
            const rid = (0, xml_js_1.attr)(imd, "r:id"), tg = rid ? this.rels.get(rid) : undefined, buf = tg ? this.zip.read(tg) : null;
            if (buf && isSupportedImage(buf))
                out.push({ t: "img", buf, w: dim0("width"), h: dim0("height"), align });
            else {
                this.warn("Imagen VML/objeto incrustado no soportado: se dibuja un marco");
                out.push(this.placeholder("[objeto no soportado]", dim0("width"), dim0("height"), align));
            }
            return;
        }
        const dim = (k) => { const m = new RegExp(k + ":\\s*([\\d.]+)(pt|in|cm|mm|px)?").exec(style); if (!m)
            return 0; const v = Number(m[1]); const u = m[2] ?? "pt"; return u === "in" ? v * 72 : u === "cm" ? v * 28.35 : u === "mm" ? v * 2.835 : u === "px" ? v * 0.75 : v; };
        const tb = (function f(n) { if (n.name === "w:txbxContent")
            return n; for (const c of (0, xml_js_1.elems)(n)) {
            const r = f(c);
            if (r)
                return r;
        } return undefined; })(x);
        const fill = (0, xml_js_1.attr)(x, "fillcolor"), stroke = (0, xml_js_1.attr)(x, "strokecolor");
        out.push({ t: "box", w: dim("width") || 150, h: dim("height") || 40, kind: x.name === "v:oval" ? "ellipse" : "rect", fill: fill && /^#/.test(fill) ? fill : undefined, stroke: stroke && /^#/.test(stroke) ? stroke : "#000000", strokeW: 0.75, pad: [7.2, 3.6, 7.2, 3.6], blocks: tb ? this.blocksOf(tb) : [], align });
    }
    blocksOf(n) {
        const sp = this.cellP, sr = this.cellR;
        this.cellP = {};
        this.cellR = {};
        const out = [];
        for (const c of (0, xml_js_1.elems)(n)) {
            if (c.name === "w:p")
                out.push(...this.paragraph(c).filter((b) => b.t !== "section"));
            else if (c.name === "w:tbl")
                out.push({ t: "tbl", tbl: this.table(c) });
        }
        this.cellP = sp;
        this.cellR = sr;
        return out;
    }
    chart(id, ew, eh, align) {
        const path = id ? this.rels.get(id) : undefined;
        const xml = path ? this.zip.text(path) : null;
        if (!xml) {
            this.warn("Gráfico no encontrado");
            return null;
        }
        const root = parseDocxXml(xml);
        const ch = (0, xml_js_1.kid)(root, "c:chart");
        const find = (x, name) => { if (x.name === name)
            return x; for (const c of (0, xml_js_1.elems)(x)) {
            const f = find(c, name);
            if (f)
                return f;
        } return undefined; };
        const findAll = (x, name, acc = []) => { if (x.name === name)
            acc.push(x); for (const c of (0, xml_js_1.elems)(x))
            findAll(c, name, acc); return acc; };
        const title = ch && (0, xml_js_1.kid)(ch, "c:title") ? findAll((0, xml_js_1.kid)(ch, "c:title"), "a:t").map(xml_js_1.textOf).join("") : undefined;
        const plot = (0, xml_js_1.kid)(ch, "c:plotArea");
        if (!plot) {
            this.warn("Gráfico sin área de trazado");
            return null;
        }
        const pts = (n) => {
            const out = [];
            if (!n)
                return out;
            for (const p of findAll(n, "c:pt"))
                out[num((0, xml_js_1.attr)(p, "idx")) ?? out.length] = (0, xml_js_1.textOf)((0, xml_js_1.kid)(p, "c:v") ?? p);
            return Array.from(out, (v) => v ?? "");
        };
        for (const c of (0, xml_js_1.elems)(plot)) {
            if (c.name === "c:area3DChart") {
                this.warn("Gráfico de área 3D no soportado: se omite para no perder profundidad o proyección");
                return null;
            }
            let kind = null;
            if (/^c:(bar|bar3D)Chart$/.test(c.name))
                kind = "bar";
            else if (/^c:(line|line3D)Chart$/.test(c.name))
                kind = "line";
            else if (c.name === "c:areaChart")
                kind = "area";
            else if (/^c:(pie|pie3D|doughnut|ofPie)Chart$/.test(c.name))
                kind = "pie";
            if (!kind)
                continue;
            const orientation = kind === "bar" && (0, xml_js_1.attr)((0, xml_js_1.kid)(c, "c:barDir"), "val") === "bar" ? "horizontal" : "vertical";
            const grouping = (0, xml_js_1.attr)((0, xml_js_1.kid)(c, "c:grouping"), "val") ?? "clustered";
            if (grouping === "percentStacked" && kind !== "bar" && kind !== "area") {
                this.warn("Agrupamiento percentStacked no válido para este tipo de gráfico; se omite");
                return null;
            }
            const series = (0, xml_js_1.kids)(c, "c:ser").map((s) => ({
                name: pts((0, xml_js_1.kid)(s, "c:tx"))[0] ?? "",
                values: pts((0, xml_js_1.kid)(s, "c:val") ?? (0, xml_js_1.kid)(s, "c:yVal")).map((v) => Number(v) || 0),
                color: this.clr((0, xml_js_1.kid)((0, xml_js_1.kid)(s, "c:spPr"), "a:solidFill")),
            }));
            if (grouping === "percentStacked") {
                const count = Math.max(0, ...series.map((item) => item.values.length));
                // Escalar antes de sumar evita que valores finitos grandes desborden
                // el denominador a Infinity y conviertan silenciosamente todo a cero.
                const positiveScale = Array.from({ length: count }, (_, i) => series.reduce((max, item) => Math.max(max, Math.max(0, item.values[i] ?? 0)), 0));
                const negativeScale = Array.from({ length: count }, (_, i) => series.reduce((max, item) => Math.max(max, Math.abs(Math.min(0, item.values[i] ?? 0))), 0));
                const positive = Array.from({ length: count }, (_, i) => positiveScale[i]
                    ? series.reduce((sum, item) => sum + Math.max(0, item.values[i] ?? 0) / positiveScale[i], 0)
                    : 0);
                const negative = Array.from({ length: count }, (_, i) => negativeScale[i]
                    ? series.reduce((sum, item) => sum + Math.abs(Math.min(0, item.values[i] ?? 0)) / negativeScale[i], 0)
                    : 0);
                for (const item of series)
                    item.values = item.values.map((value, i) => value >= 0
                        ? (positive[i] ? (value / positiveScale[i]) / positive[i] * 100 : 0)
                        : (negative[i] ? (Math.abs(value) / negativeScale[i]) / negative[i] * -100 : 0));
            }
            const categoryCaches = (0, xml_js_1.kids)(c, "c:ser").map((item) => pts((0, xml_js_1.kid)(item, "c:cat") ?? (0, xml_js_1.kid)(item, "c:xVal")));
            // Los cachés OOXML suelen repetir las categorías en cada serie; si uno
            // está truncado, conserva el caché más completo disponible.
            const cat = categoryCaches.reduce((best, current) => current.length > best.length ? current : best, []);
            const n = Math.max(cat.length, ...series.map((s) => s.values.length), 0);
            const labels = Array.from({ length: n }, (_, i) => cat[i] ?? String(i + 1));
            // OOXML puede tener cachés de valores de distinta longitud entre series.
            // El renderizador necesita una muestra por categoría: las ausentes son cero,
            // no un motivo para abortar toda la conversión DOCX.
            const alignedSeries = series.map((item) => ({
                ...item,
                values: Array.from({ length: n }, (_, index) => item.values[index] ?? 0),
            }));
            return { t: "chart", w: ew || 360, h: eh || 220, align, spec: { kind, title, labels, series: alignedSeries, stacked: grouping === "stacked" || grouping === "percentStacked", percent: grouping === "percentStacked", orientation } };
        }
        this.warn("Tipo de gráfico no soportado (se admiten barras, líneas, áreas y circulares)");
        return null;
    }
    // ---------- tablas
    table(t) {
        const pr = (0, xml_js_1.kid)(t, "w:tblPr");
        const sid = (0, xml_js_1.attr)((0, xml_js_1.kid)(pr, "w:tblStyle"), "w:val");
        const chain = this.chain(sid);
        const styleBorders = merge(...chain.map((s) => s.borders));
        const direct = parseBorders((0, xml_js_1.kid)(pr, "w:tblBorders"));
        const borders = merge(styleBorders, direct);
        const cols = (0, xml_js_1.kids)((0, xml_js_1.kid)(t, "w:tblGrid"), "w:gridCol").map((c) => tw((0, xml_js_1.attr)(c, "w:w")) ?? 50);
        const mar = (0, xml_js_1.kid)(pr, "w:tblCellMar");
        const fp = (0, xml_js_1.kid)(pr, "w:tblpPr");
        const fspec = fp ? {
            relH: { text: "column", margin: "margin", page: "page" }[(0, xml_js_1.attr)(fp, "w:horzAnchor") ?? "text"] ?? "column",
            alignH: (0, xml_js_1.attr)(fp, "w:tblpXSpec"), offH: tw((0, xml_js_1.attr)(fp, "w:tblpX")) ?? 0,
            relV: { text: "paragraph", margin: "margin", page: "page" }[(0, xml_js_1.attr)(fp, "w:vertAnchor") ?? "text"] ?? "paragraph",
            alignV: (0, xml_js_1.attr)(fp, "w:tblpYSpec") === "inline" ? undefined : (0, xml_js_1.attr)(fp, "w:tblpYSpec"), offV: tw((0, xml_js_1.attr)(fp, "w:tblpY")) ?? 0,
            wrap: "square", behind: false,
            dist: { t: tw((0, xml_js_1.attr)(fp, "w:topFromText")) ?? 0, b: tw((0, xml_js_1.attr)(fp, "w:bottomFromText")) ?? 0, l: tw((0, xml_js_1.attr)(fp, "w:leftFromText")) ?? 0, r: tw((0, xml_js_1.attr)(fp, "w:rightFromText")) ?? 0 },
        } : undefined;
        const tbl = { float: fspec, cols, rows: [], borders, jc: (0, xml_js_1.attr)((0, xml_js_1.kid)(pr, "w:jc"), "w:val"), padX: tw((0, xml_js_1.attr)((0, xml_js_1.kid)(mar, "w:left"), "w:w")) ?? 5.4, padY: tw((0, xml_js_1.attr)((0, xml_js_1.kid)(mar, "w:top"), "w:w")) ?? 0 };
        const look = (0, xml_js_1.kid)(pr, "w:tblLook");
        const lv = num((0, xml_js_1.attr)(look, "w:val") ?? "") ?? 0x04a0;
        const firstRow = (0, xml_js_1.attr)(look, "w:firstRow") ? (0, xml_js_1.attr)(look, "w:firstRow") === "1" : (lv & 0x20) !== 0;
        const banded = (0, xml_js_1.attr)(look, "w:noHBand") ? (0, xml_js_1.attr)(look, "w:noHBand") !== "1" : (lv & 0x200) === 0;
        const cond = merge(...chain.map((s) => s.cond));
        // las condiciones de cada estilo se fusionan por tipo
        const condMerged = {};
        for (const s of chain)
            for (const [k, v] of Object.entries(s.cond))
                condMerged[k] = { r: merge(condMerged[k]?.r ?? {}, v.r), p: merge(condMerged[k]?.p ?? {}, v.p), fill: v.fill ?? condMerged[k]?.fill };
        void cond;
        const styleFill = [...chain].reverse().find((s) => s.fill)?.fill;
        const savedP = this.cellP, savedR = this.cellR;
        const baseP = merge(...chain.map((x) => x.p)), baseR = merge(...chain.map((x) => x.r));
        let rowIdx = 0;
        for (const tr of (0, xml_js_1.kids)(t, "w:tr")) {
            const trp = (0, xml_js_1.kid)(tr, "w:trPr");
            const header = !!(0, xml_js_1.kid)(trp, "w:tblHeader");
            const cantSplit = !!(0, xml_js_1.kid)(trp, "w:cantSplit");
            const rh = (0, xml_js_1.kid)(trp, "w:trHeight");
            const minH = rh ? tw((0, xml_js_1.attr)(rh, "w:val")) : undefined;
            const dataIdx = rowIdx - (firstRow ? 1 : 0);
            const cf = firstRow && rowIdx === 0 ? condMerged["firstRow"] : banded && dataIdx >= 0 ? condMerged[dataIdx % 2 === 0 ? "band1Horz" : "band2Horz"] : undefined;
            this.cellP = merge(baseP, cf?.p ?? {});
            this.cellR = merge(baseR, cf?.r ?? {});
            const cells = [];
            const rawGridBefore = (0, xml_js_1.attr)((0, xml_js_1.kid)(trp, "w:gridBefore"), "w:val");
            const parsedGridBefore = rawGridBefore === undefined ? 0 : num(rawGridBefore);
            let gridCursor = parsedGridBefore !== undefined && parsedGridBefore >= 0 && parsedGridBefore <= 1000
                ? parsedGridBefore
                : (rawGridBefore === undefined ? 0 : (this.warn(`gridBefore inválido (${rawGridBefore}); se usa 0`), 0));
            for (const tc of (0, xml_js_1.kids)(tr, "w:tc")) {
                const tp = (0, xml_js_1.kid)(tc, "w:tcPr");
                const rawSpan = (0, xml_js_1.attr)((0, xml_js_1.kid)(tp, "w:gridSpan"), "w:val");
                const parsedSpan = rawSpan === undefined ? 1 : num(rawSpan);
                // Un gridSpan inválido no debe crear geometrías negativas, infinitas
                // ni reservar una cantidad desproporcionada de columnas en el PDF.
                const span = parsedSpan !== undefined && parsedSpan >= 1 && parsedSpan <= 1000
                    ? parsedSpan
                    : (rawSpan === undefined ? 1 : (this.warn(`gridSpan inválido (${rawSpan}); se usa 1`), 1));
                const vm = (0, xml_js_1.kid)(tp, "w:vMerge");
                const rawVmerge = (0, xml_js_1.attr)(vm, "w:val");
                const vmerge = !vm ? null
                    : rawVmerge === undefined || rawVmerge === "continue" ? "cont"
                        : rawVmerge === "restart" ? "restart"
                            : (this.warn(`vMerge inválido (${rawVmerge}); se ignora la combinación vertical`), null);
                const fill = (0, xml_js_1.attr)((0, xml_js_1.kid)(tp, "w:shd"), "w:fill");
                const own = fill && fill !== "auto" ? "#" + fill : undefined;
                const blocks = [];
                const appendCellBlocks = (container) => {
                    for (const child of (0, xml_js_1.elems)(container)) {
                        if (child.name === "w:p") {
                            blocks.push(...this.paragraph(child).filter((block) => block.t !== "section" && block.t !== "pb"));
                        }
                        else if (child.name === "w:tbl") {
                            const savedCellP = this.cellP, savedCellR = this.cellR;
                            blocks.push({ t: "tbl", tbl: this.table(child) });
                            this.cellP = savedCellP;
                            this.cellR = savedCellR;
                        }
                        else if (child.name === "w:sdt") {
                            const content = (0, xml_js_1.kid)(child, "w:sdtContent");
                            if (content)
                                appendCellBlocks(content);
                            else
                                this.warn("Se omitió un control de contenido DOCX sin w:sdtContent.");
                        }
                        else if (["w:ins", "w:moveTo", "w:customXml"].includes(child.name)) {
                            appendCellBlocks(child);
                        }
                    }
                };
                appendCellBlocks(tc);
                const cb = (0, xml_js_1.kid)(tp, "w:tcBorders");
                cells.push({ span, gridStart: gridCursor, vmerge, fill: own ?? cf?.fill ?? (rowIdx === 0 && firstRow ? undefined : styleFill), blocks, borders: cb ? parseBorders(cb) : undefined, valign: (0, xml_js_1.attr)((0, xml_js_1.kid)(tp, "w:vAlign"), "w:val") });
                gridCursor += span;
            }
            // gridAfter representa columnas omitidas al final de la fila. No se
            // dibujan como celdas, pero deben validarse junto con el ancho declarado.
            const rawGridAfter = (0, xml_js_1.attr)((0, xml_js_1.kid)(trp, "w:gridAfter"), "w:val");
            const parsedGridAfter = rawGridAfter === undefined ? 0 : num(rawGridAfter);
            const gridAfter = parsedGridAfter !== undefined && parsedGridAfter >= 0 && parsedGridAfter <= 1000
                ? parsedGridAfter
                : (rawGridAfter === undefined ? 0 : (this.warn(`gridAfter inválido (${rawGridAfter}); se usa 0`), 0));
            if (cols.length && gridCursor + gridAfter > cols.length) {
                this.warn(`La fila ${rowIdx + 1} excede la cuadrícula declarada (${gridCursor + gridAfter} columnas frente a ${cols.length})`);
            }
            tbl.rows.push({ header, cantSplit, minH, cells });
            rowIdx++;
        }
        // Una continuación vertical solo es válida si la fila anterior mantiene
        // activa una celda con el mismo intervalo de columnas (inicio y gridSpan).
        // Las continuaciones huérfanas o con geometría distinta no deben prolongar
        // una combinación ni suprimir/dibujar bordes como si fueran válidas.
        tbl.rows.forEach((row, ri) => {
            if (ri === 0) {
                row.cells.forEach((cell) => { if (cell.vmerge === "cont")
                    cell.vmerge = null; });
                return;
            }
            const up = tbl.rows[ri - 1];
            row.cells.forEach((cell) => {
                if (cell.vmerge !== "cont")
                    return;
                const previousIndex = up.cells.findIndex((previous) => previous.gridStart === cell.gridStart && previous.span === cell.span);
                const previous = previousIndex < 0 ? undefined : up.cells[previousIndex];
                if (!previous || previous.vmerge === null) {
                    cell.vmerge = null;
                    return;
                }
                if (!cell.fill)
                    cell.fill = previous.fill;
            });
        });
        this.cellP = savedP;
        this.cellR = savedR;
        if (!tbl.cols.length)
            tbl.cols = [100];
        return tbl;
    }
    body(body) {
        const out = [];
        const visit = (n) => {
            for (const c of (0, xml_js_1.elems)(n)) {
                if (c.name === "w:p")
                    out.push(...this.paragraph(c));
                else if (c.name === "w:tbl") {
                    const tb = this.table(c);
                    out.push(tb.float ? { t: "float", spec: tb.float, inner: { t: "tbl", tbl: tb } } : { t: "tbl", tbl: tb });
                }
                else if (c.name === "w:sdt") {
                    const content = (0, xml_js_1.kid)(c, "w:sdtContent");
                    if (content)
                        visit(content);
                    else
                        this.warn("Se omitió un control de contenido DOCX sin w:sdtContent.");
                }
                // Tracked insertions/move destinations and custom XML can wrap whole
                // paragraphs or tables at body level, not only runs inside paragraphs.
                // Walk their block children so accepted final-view content is retained.
                else if (["w:ins", "w:moveTo", "w:customXml"].includes(c.name))
                    visit(c);
                else if (c.name === "w:altChunk") {
                    const relationshipId = (0, xml_js_1.attr)(c, "r:id");
                    this.warn("Se omitió contenido w:altChunk de DOCX" + (relationshipId ? " (relación " + JSON.stringify(relationshipId) + ")" : "") + ": la importación de contenido alternativo incrustado todavía no está implementada.");
                }
                else if (c.name === "w:sectPr")
                    this.sections.push(this.parseSect(c));
            }
        };
        visit(body);
        for (let i = 0; i + 1 < out.length; i++) {
            const a = out[i], b = out[i + 1];
            if (a.t === "p" && b.t === "p" && a.ctx && b.ctx && a.styleKey === b.styleKey) {
                a.st.spaceAfter = 0;
                b.st.spaceBefore = 0;
            }
        }
        return out;
    }
}
function adjustLum(hex, mod, off) {
    const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let l = (mx + mn) / 2, h = 0, s = 0;
    if (mx !== mn) {
        const d = mx - mn;
        s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
        h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        h /= 6;
    }
    l = Math.min(1, Math.max(0, l * mod + off));
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    const c = s === 0 ? [l, l, l] : [f(h + 1 / 3), f(h), f(h - 1 / 3)];
    return c.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}
function fmtNum(n, fmt) {
    const roman = (x) => {
        const m = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
        let s = "";
        for (const [v, r] of m)
            while (x >= v) {
                s += r;
                x -= v;
            }
        return s;
    };
    const alpha = (x) => { let s = ""; while (x > 0) {
        x--;
        s = String.fromCharCode(97 + (x % 26)) + s;
        x = Math.floor(x / 26);
    } return s; };
    switch (fmt) {
        case "lowerLetter": return alpha(n);
        case "upperLetter": return alpha(n).toUpperCase();
        case "lowerRoman": return roman(n);
        case "upperRoman": return roman(n).toUpperCase();
        case "decimalZero": return String(n).padStart(2, "0");
        case "hex": return Math.max(0, Math.trunc(n)).toString(16).toUpperCase();
        case "none": return "";
        case "decimalEnclosedCircle":
            // Unicode supplies precomposed circled digits 1–20.
            return n >= 1 && n <= 20 && Number.isInteger(n)
                ? String.fromCodePoint(0x2460 + n - 1) : String(n);
        case "decimalEnclosedParen":
            // Parenthesized digits 1–20 (U+2474–U+2487).
            return n >= 1 && n <= 20 && Number.isInteger(n)
                ? String.fromCodePoint(0x2474 + n - 1) : String(n);
        case "decimalEnclosedFullstop":
            // Digits followed by a full stop (U+2488–U+249B).
            return n >= 1 && n <= 20 && Number.isInteger(n)
                ? String.fromCodePoint(0x2488 + n - 1) : String(n);
        case "decimalFullWidth":
            return String(n).replace(/[0-9]/g, (digit) => String.fromCodePoint(0xff10 + Number(digit)));
        default: return String(n);
    }
}
// ------------------------------------------------------------------ lectura
function readDocx(data) {
    const zip = new zip_js_1.ZipReader(data);
    const xml = zip.text("word/document.xml");
    if (!xml)
        throw new Error("El archivo no contiene word/document.xml (¿es un .docx válido?)");
    const rd = new Reader(zip);
    rd.loadTheme();
    rd.loadStyles();
    rd.loadNumbering();
    rd.rels = rd.loadRels();
    const settings = zip.text("word/settings.xml");
    let evenAndOddHeaders = false;
    if (settings) {
        const settingRoot = parseDocxXml(settings);
        const dt = num((0, xml_js_1.attr)((0, xml_js_1.kid)(settingRoot, "w:defaultTabStop"), "w:val"));
        if (dt)
            rd.defaultTab = dt / 20;
        const evenOdd = (0, xml_js_1.kid)(settingRoot, "w:evenAndOddHeaders");
        evenAndOddHeaders = !!evenOdd && !["0", "false", "off", "no"].includes(((0, xml_js_1.attr)(evenOdd, "w:val") ?? "true").toLowerCase());
    }
    const root = parseDocxXml(xml);
    const bodyNode = (0, xml_js_1.kid)(root, "w:body");
    if (!bodyNode)
        throw new Error("Documento sin cuerpo");
    // PAGE/NUMPAGES are deferred until the final page count is known. This mode
    // applies to body paragraphs, table cells and nested text containers.
    rd.resolvePageFields = true;
    const blocks = rd.body(bodyNode);
    const sections = rd.sections.length ? rd.sections : [{ w: 595.3, h: 841.9, top: 72, right: 72, bottom: 72, left: 72, header: 36, footer: 36 }];
    const core = zip.text("docProps/core.xml");
    let title, author;
    const empty = { name: "", attrs: {}, children: [] };
    if (core) {
        const c = parseDocxXml(core);
        title = (0, xml_js_1.textOf)((0, xml_js_1.kid)(c, "dc:title") ?? empty) || undefined;
        author = (0, xml_js_1.textOf)((0, xml_js_1.kid)(c, "dc:creator") ?? empty) || undefined;
    }
    const loadHF = (ref) => {
        const path = ref ? rd.rels.get(ref) : undefined;
        const x = path ? zip.text(path) : null;
        if (!x || !path)
            return [];
        const out = [];
        const saved = rd.rels;
        const savedPageFieldMode = rd.resolvePageFields;
        rd.rels = rd.loadRels(path); // las imágenes de encabezados y pies están en sus propias relaciones
        rd.resolvePageFields = true;
        try {
            // Los encabezados y pies OOXML admiten tanto párrafos como tablas.
            // Reutilizar el recorrido de bloques del cuerpo evita descartar tablas
            // y conserva también los wrappers sdt/customXml admitidos por el lector.
            out.push(...rd.body(parseDocxXml(x)).filter((b) => b.t === "p" || b.t === "float" || b.t === "img" || b.t === "box" || b.t === "tbl"));
        }
        finally {
            rd.rels = saved;
            rd.resolvePageFields = savedPageFieldMode;
        }
        return out;
    };
    // Cada sección conserva sus propios encabezados y pies. En OOXML, la ausencia
    // de una referencia en una sección posterior significa "vinculado al anterior".
    for (let i = 0; i < sections.length; i++) {
        const current = sections[i], previous = sections[i - 1];
        current.headerBlocks = current.headerRef ? loadHF(current.headerRef) : (previous?.headerBlocks ?? []);
        current.footerBlocks = current.footerRef ? loadHF(current.footerRef) : (previous?.footerBlocks ?? []);
        current.headerFirstBlocks = current.headerFirstRef ? loadHF(current.headerFirstRef) : (previous?.headerFirstBlocks ?? []);
        current.footerFirstBlocks = current.footerFirstRef ? loadHF(current.footerFirstRef) : (previous?.footerFirstBlocks ?? []);
        current.headerEvenBlocks = current.headerEvenRef ? loadHF(current.headerEvenRef) : (previous?.headerEvenBlocks ?? []);
        current.footerEvenBlocks = current.footerEvenRef ? loadHF(current.footerEvenRef) : (previous?.footerEvenBlocks ?? []);
    }
    const s0 = sections[0];
    return { blocks, sections, title, author, evenAndOddHeaders, header: s0.headerBlocks ?? [], footer: s0.footerBlocks ?? [], warnings: rd.warnings };
}
// ------------------------------------------------------------------ dibujo
const sectOpts = (s) => ({ pageSize: [s.w, s.h], margin: { top: s.top, right: s.right, bottom: s.bottom, left: s.left } });
function alignedX(align, width, w) { return align === "center" ? (width - w) / 2 : align === "right" ? width - w : 0; }
/** Prepara una lista de bloques (celda, cuadro de texto…) y devuelve altura y función de dibujo. */
function prepBlocks(doc, blocks, width) {
    const items = [];
    for (const b of blocks) {
        if (b.t === "p") {
            const p = doc.prepareParagraph(b.spans, { ...b.st, spaceBefore: 0 }, width);
            const after = b.st.spaceAfter ?? 0;
            const lineHeights = p.lines.map((line) => line.height);
            const item = {
                h: p.height + after,
                draw: p.draw,
                keepWithNext: b.st.keepNext ?? false,
                split: (maxHeight) => {
                    // Respeta keepLines si el párrafo cabe completo en una página; si
                    // supera una página, se permite el único corte posible por líneas.
                    if (item.h <= maxHeight || (b.st.keepLines && p.height <= maxHeight))
                        return [item];
                    const ranges = [];
                    let start = 0, used = 0;
                    for (let i = 0; i < lineHeights.length; i++) {
                        const lineHeight = lineHeights[i];
                        if (used > 0 && used + lineHeight > maxHeight) {
                            ranges.push({ start, end: i, height: used });
                            start = i;
                            used = 0;
                        }
                        used += lineHeight;
                    }
                    if (start < lineHeights.length)
                        ranges.push({ start, end: lineHeights.length, height: used });
                    // Control de viudas/huérfanas: evita dejar una única línea al inicio
                    // o al final de un fragmento cuando existe margen para reequilibrar.
                    if (b.st.widowControl !== false && ranges.length > 1) {
                        const last = ranges.length - 1, prev = last - 1;
                        if (ranges[last].end - ranges[last].start === 1 && ranges[prev].end - ranges[prev].start > 2) {
                            ranges[prev].end--;
                            ranges[prev].height -= lineHeights[ranges[prev].end];
                            ranges[last].start--;
                            ranges[last].height += lineHeights[ranges[last].start];
                        }
                        if (ranges[0].end - ranges[0].start === 1 && ranges[1].end - ranges[1].start > 2) {
                            ranges[0].end++;
                            ranges[0].height += lineHeights[ranges[0].end - 1];
                            ranges[1].start++;
                            ranges[1].height -= lineHeights[ranges[1].start - 1];
                        }
                    }
                    const chunks = ranges.map((range, index) => {
                        const height = range.height + (index === ranges.length - 1 ? after : 0);
                        const from = range.start, to = range.end;
                        return { h: height, draw: (x, y) => p.drawRange(x, y, from, to) };
                    });
                    return chunks.length > 1 && chunks.every((part) => part.h <= maxHeight) ? chunks : [item];
                }
            };
            items.push(item);
        }
        else if (b.t === "img") {
            const w = Math.min(b.w || width, width), h = b.w ? (b.h * w) / b.w : 40;
            items.push({ h: h + 4, draw: (x, y) => { doc.image(b.buf, { x: x + alignedX(b.align, width, w), y, width: w, height: h, crop: b.crop, rotate: b.rot }); } });
        }
        else if (b.t === "tbl") {
            const T = buildTable(doc, b.tbl, width);
            const h = T.rows.reduce((a, r) => a + r.h, 0);
            items.push({ h: h + 4, draw: (x, y) => { let yy = y; for (const r of T.rows) {
                    r.draw(x + T.off, yy);
                    yy += r.h;
                } } });
        }
        else if (b.t === "box") {
            const it = prepBox(doc, b, width);
            items.push({ h: it.h + 4, draw: (x, y) => it.draw(x + alignedX(b.align, width, Math.min(b.w, width)), y) });
        }
        else if (b.t === "chart") {
            const w = Math.min(b.w, width);
            items.push({ h: b.h + 6, draw: (x, y) => drawChart(doc, b.spec, x + alignedX(b.align, width, w), y, w, b.h) });
        }
        else if (b.t === "group") {
            const w = Math.min(b.w, width);
            items.push({ h: b.h + 4, draw: (x, y) => drawGroup(doc, b, x + alignedX(b.align, width, w), y) });
        }
        else if (b.t === "float")
            items.push(...prepBlocks(doc, [b.inner], width).items);
    }
    return { h: items.reduce((a, i) => a + i.h, 0), items };
}
/** Mide un bloque y devuelve una función para dibujarlo en (x, y) absolutos. */
function measureBlock(doc, b, availW) {
    switch (b.t) {
        case "img": {
            const w = b.w || availW / 2, h = b.h || w * 0.6;
            return { w, h, draw: (x, y) => { doc.image(b.buf, { x, y, width: w, height: h, crop: b.crop, rotate: b.rot }); } };
        }
        case "box": {
            const it = prepBox(doc, b, 1e6);
            return { w: b.w, h: it.h, draw: it.draw };
        }
        case "chart": return { w: b.w, h: b.h, draw: (x, y) => drawChart(doc, b.spec, x, y, b.w, b.h) };
        case "tbl": {
            const T = buildTable(doc, b.tbl, availW);
            const h = T.rows.reduce((a, r) => a + r.h, 0);
            return { w: T.width, h, draw: (x, y) => { let yy = y; for (const r of T.rows) {
                    r.draw(x, yy);
                    yy += r.h;
                } } };
        }
        case "group": return { w: b.w, h: b.h, draw: (x, y) => drawGroup(doc, b, x, y) };
        default: return null;
    }
}
function drawGroup(doc, g, x, y) {
    for (const ch of g.children) {
        const m = measureBlock(doc, ch.b, ch.w || g.w);
        if (m)
            m.draw(x + ch.dx, y + ch.dy);
    }
}
function placeFloat(doc, b, anchorY) {
    const avail = doc.pageWidth - doc.margins.left - doc.margins.right;
    const mm = measureBlock(doc, b.inner, avail);
    if (!mm)
        return;
    const sp = b.spec;
    doc.placeObject({ w: mm.w, h: mm.h, relH: sp.relH, alignH: sp.alignH, offH: sp.offH, relV: sp.relV, alignV: sp.alignV, offV: sp.offV, wrap: sp.wrap, behind: sp.behind, dist: sp.dist, draw: mm.draw }, anchorY);
}
function prepBox(doc, b, maxW) {
    const w = Math.min(b.w, maxW);
    // en elipses el texto cabe en el rectángulo inscrito (≈ 14,6 % de margen por lado)
    const ex = b.kind === "ellipse" ? w * 0.146 : 0, ey = b.kind === "ellipse" ? b.h * 0.146 : 0;
    const pl = b.pad[0] + ex, pt = b.pad[1] + ey, pr = b.pad[2] + ex, pb = b.pad[3] + ey;
    const inner = prepBlocks(doc, b.blocks, Math.max(w - pl - pr, 4));
    const h = Math.max(b.h, inner.h + pt + pb);
    return {
        h,
        draw: (x, y) => {
            const st = { fill: b.fill, stroke: b.stroke, lineWidth: b.strokeW };
            if (b.kind === "ellipse")
                doc.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, st);
            else if (b.kind === "line" || b.kind === "straightConnector1")
                doc.line(x, y + h / 2, x + w, y + h / 2, { stroke: b.stroke ?? "#000000", lineWidth: b.strokeW });
            else if (b.fill || b.stroke)
                doc.rect(x, y, w, h, st);
            if (b.fillImg)
                doc.image(b.fillImg, { x, y, width: w, height: h });
            if (b.fillImg && b.stroke)
                doc.rect(x, y, w, h, { stroke: b.stroke, lineWidth: b.strokeW });
            const free = h - pt - pb - inner.h;
            let yy = y + pt + (b.anchor === "ctr" ? free / 2 : b.anchor === "b" ? free : 0);
            for (const it of inner.items) {
                it.draw(x + pl, yy);
                yy += it.h;
            }
        },
    };
}
function drawChart(doc, s, x, y, w, h) {
    const series = s.series.map((v) => ({ name: v.name, values: v.values, color: v.color }));
    if (s.kind === "bar")
        doc.groupedBarChart({ x, y, width: w, height: h, labels: s.labels, series, title: s.title, stacked: s.stacked, percent: s.percent, orientation: s.orientation });
    else if (s.kind === "line")
        doc.lineChart({ x, y, width: w, height: h, labels: s.labels, series, title: s.title });
    else if (s.kind === "area")
        doc.areaChart({ x, y, width: w, height: h, labels: s.labels, series, title: s.title, stacked: s.stacked, percent: s.percent });
    else
        doc.pieChart({ x, y, width: w, height: h, title: s.title, data: s.labels.map((l, i) => ({ label: l, value: s.series[0]?.values[i] ?? 0 })) });
}
function buildTable(doc, t, avail) {
    const total = t.cols.reduce((a, b) => a + b, 0);
    const k = total > avail ? avail / total : 1;
    const cols = t.cols.map((c) => c * k);
    const width = cols.reduce((a, b) => a + b, 0);
    const off = t.jc === "center" ? (avail - width) / 2 : t.jc === "right" ? avail - width : 0;
    const nrows = t.rows.length, ncols = cols.length;
    const nextCont = (ri, startCol) => {
        const nr = t.rows[ri + 1];
        if (!nr)
            return false;
        const next = nr.cells.find((cell) => cell.gridStart === startCol);
        return next?.vmerge === "cont";
    };
    const rows = t.rows.map((row, ri) => {
        let fallbackCol = 0;
        const infos = row.cells.map((c) => {
            // gridBefore crea un hueco real al inicio de la fila. El renderizador
            // debe conservarlo tanto al calcular el ancho como al ubicar la celda.
            const col = c.gridStart ?? fallbackCol;
            const w = cols.slice(col, col + c.span).reduce((a, b) => a + b, 0);
            const rel = cols.slice(0, col).reduce((a, b) => a + b, 0);
            const info = { c, w, rel, c0: col, c1: col + c.span - 1, p: prepBlocks(doc, c.blocks, Math.max(w - 2 * t.padX, 4)) };
            fallbackCol = col + c.span;
            return info;
        });
        // como Word: contenido + márgenes de celda (0 por defecto) + grosor del borde horizontal
        const h = Math.max(...infos.map((i) => i.p.h), 10, row.minH ?? 0) + 2 * t.padY + (t.borders.insideH?.w ?? t.borders.top?.w ?? 0);
        const edge = (own, tbl) => (own !== undefined ? own : tbl);
        const drawPart = (x, y, height, chunks, first, last) => {
            // gridBefore/gridAfter representan celdas omitidas, no un recorte de la
            // tabla. Sus segmentos deben conservar los bordes exteriores y las
            // líneas horizontales para que la cuadrícula siga cerrada visualmente.
            const tableEdge = (own, fallback) => own !== undefined ? own : fallback;
            const drawGap = (left, gapWidth, outerLeft, outerRight) => {
                if (gapWidth <= 0)
                    return;
                const top = first ? tableEdge(undefined, ri === 0 ? t.borders.top : t.borders.insideH) : undefined;
                const bottom = last ? tableEdge(undefined, ri === nrows - 1 ? t.borders.bottom : t.borders.insideH) : undefined;
                const verticalLeft = outerLeft ? t.borders.left : undefined;
                const verticalRight = outerRight ? t.borders.right : undefined;
                if (top)
                    doc.line(x + left, y, x + left + gapWidth, y, { stroke: top.color, lineWidth: top.w });
                if (bottom)
                    doc.line(x + left, y + height, x + left + gapWidth, y + height, { stroke: bottom.color, lineWidth: bottom.w });
                if (verticalLeft)
                    doc.line(x + left, y, x + left, y + height, { stroke: verticalLeft.color, lineWidth: verticalLeft.w });
                if (verticalRight)
                    doc.line(x + left + gapWidth, y, x + left + gapWidth, y + height, { stroke: verticalRight.color, lineWidth: verticalRight.w });
            };
            const firstInfo = infos[0], lastInfo = infos[infos.length - 1];
            if (!infos.length) {
                // Una fila puede omitir toda la cuadrícula. Aunque no haya celdas que
                // dibujar, sus bordes de tabla siguen delimitando la fila vacía.
                drawGap(0, width, true, true);
            }
            else {
                if (firstInfo && firstInfo.rel > 0)
                    drawGap(0, firstInfo.rel, true, false);
                if (lastInfo) {
                    const end = lastInfo.rel + lastInfo.w;
                    if (end < width)
                        drawGap(end, width - end, false, true);
                }
            }
            for (let ci = 0; ci < infos.length; ci++) {
                const i = infos[ci], cx = x + i.rel;
                if (i.c.fill)
                    doc.rect(cx, y, i.w, height, { fill: i.c.fill });
                const b = t.borders, cb = i.c.borders ?? {};
                const top = !first || i.c.vmerge === "cont" ? null : edge(cb.top, ri === 0 ? b.top : b.insideH);
                const bottom = !last || nextCont(ri, i.c0) ? null : edge(cb.bottom, ri === nrows - 1 ? b.bottom : b.insideH);
                const left = edge(cb.left, i.c0 === 0 ? b.left : b.insideV), right = edge(cb.right, i.c1 === ncols - 1 ? b.right : b.insideV);
                const ln = (e, x1, y1, x2, y2) => { if (e)
                    doc.line(x1, y1, x2, y2, { stroke: e.color, lineWidth: e.w }); };
                ln(top, cx, y, cx + i.w, y);
                ln(bottom, cx, y + height, cx + i.w, y + height);
                ln(left, cx, y, cx, y + height);
                ln(right, cx + i.w, y, cx + i.w, y + height);
                const items = chunks[ci] ?? [];
                let yy = y + t.padY;
                for (const it of items) {
                    it.draw(cx + t.padX, yy);
                    yy += it.h;
                }
            }
        };
        const fullChunks = infos.map((i) => i.p.items);
        const drawMergeEdge = (x, y, side) => {
            for (const i of infos) {
                const applies = side === "top" ? i.c.vmerge === "cont" : nextCont(ri, i.c0);
                if (!applies)
                    continue;
                const cb = i.c.borders ?? {}, own = side === "top" ? cb.top : cb.bottom;
                const tableEdge = side === "top" ? (ri === 0 ? t.borders.top : t.borders.insideH) : (ri === nrows - 1 ? t.borders.bottom : t.borders.insideH);
                const e = edge(own, tableEdge);
                if (e)
                    doc.line(x + i.rel, y, x + i.rel + i.w, y, { stroke: e.color, lineWidth: e.w });
            }
        };
        return {
            header: row.header,
            h,
            drawMergeEdge,
            draw: (x, y) => drawPart(x, y, h, fullChunks, true, true),
            split: (maxHeight) => {
                // Solo se divide entre bloques completos de celda. No se corta un párrafo,
                // imagen, cuadro ni celda combinada por la mitad.
                // w:cantSplit evita dividir la fila cuando cabe en una página. Si la fila
                // completa supera incluso el área imprimible de una página nueva, se
                // permite fragmentarla entre bloques para evitar que el PDF desborde.
                if (h <= maxHeight || row.minH && row.minH > maxHeight || infos.some((i) => i.c.vmerge !== null))
                    return [{
                            header: row.header, h, draw: (x, y) => drawPart(x, y, h, fullChunks, true, true),
                            drawMergeEdge, split: () => []
                        }];
                const innerLimit = maxHeight - 2 * t.padY - 2;
                if (innerLimit <= 0)
                    return [{ header: row.header, h, draw: (x, y) => drawPart(x, y, h, fullChunks, true, true), split: () => [] }];
                const cellChunks = infos.map((info) => {
                    const chunks = [];
                    let current = [], used = 0;
                    const items = info.p.items;
                    for (let index = 0; index < items.length;) {
                        // Mantener juntos títulos y el siguiente párrafo cuando el grupo
                        // completo cabe en una página (w:keepNext).
                        const group = [items[index]];
                        while (group[group.length - 1].keepWithNext && index + group.length < items.length)
                            group.push(items[index + group.length]);
                        const groupHeight = group.reduce((sum, item) => sum + item.h, 0);
                        if (groupHeight <= innerLimit && current.length && used + groupHeight > innerLimit) {
                            chunks.push(current);
                            current = [];
                            used = 0;
                        }
                        for (const original of group) {
                            const parts = original.h > innerLimit && original.split ? original.split(innerLimit) : [original];
                            for (const item of parts) {
                                if (current.length && used + item.h > innerLimit) {
                                    chunks.push(current);
                                    current = [];
                                    used = 0;
                                }
                                current.push(item);
                                used += item.h;
                            }
                        }
                        index += group.length;
                    }
                    if (current.length)
                        chunks.push(current);
                    return chunks;
                });
                const count = Math.max(1, ...cellChunks.map((chunks) => chunks.length));
                const heights = Array.from({ length: count }, (_, index) => Math.max(10, ...cellChunks.map((chunks) => (chunks[index] ?? []).reduce((sum, item) => sum + item.h, 0))) + 2 * t.padY + (t.borders.insideH?.w ?? t.borders.top?.w ?? 0));
                // Si un bloque individual supera el espacio imprimible, sigue siendo atómico:
                // no generar fragmentos que también desbordarían.
                if (heights.some((height) => height > maxHeight))
                    return [{ header: row.header, h, draw: (x, y) => drawPart(x, y, h, fullChunks, true, true), split: () => [] }];
                return heights.map((height, index) => {
                    const chunks = cellChunks.map((parts) => parts[index] ?? []);
                    return {
                        header: row.header, h: height,
                        draw: (x, y) => drawPart(x, y, height, chunks, index === 0, index === count - 1),
                        split: () => []
                    };
                });
            }
        };
    });
    return { off, width, rows };
}
function renderTable(doc, t) {
    const m = doc.margins;
    const avail = doc.pageWidth - m.left - m.right;
    const T = buildTable(doc, t, avail);
    // En OOXML solo las filas de encabezado iniciales forman el bloque que
    // debe repetirse. Una fila marcada más abajo no debe reaparecer en páginas
    // posteriores como si fuera el encabezado de toda la tabla.
    const headers = [];
    for (const row of T.rows) {
        if (!row.header)
            break;
        headers.push(row);
    }
    const headerHeight = headers.reduce((sum, row) => sum + row.h, 0);
    const pageRoom = doc.bottomLimit - m.top;
    const drawAt = (r) => {
        const y = doc.y;
        r.draw(m.left + T.off, y);
        doc.y += r.h;
        return y;
    };
    let previous;
    for (const row of T.rows) {
        const fragments = row.split(pageRoom);
        for (const r of fragments) {
            const mustBreak = doc.y + r.h > doc.bottomLimit && doc.y > m.top + 0.5;
            if (mustBreak) {
                // Una combinación vertical que atraviesa el salto necesita cerrar
                // el borde en la página anterior y volver a abrirlo en la siguiente.
                if (previous)
                    previous.row.drawMergeEdge?.(m.left + T.off, previous.y + previous.row.h, "bottom");
                doc.pageBreak();
                if (!r.header && headers.length && headerHeight + r.h <= pageRoom) {
                    for (const hr of headers)
                        drawAt(hr);
                }
                r.drawMergeEdge?.(m.left + T.off, doc.y, "top");
            }
            const y = drawAt(r);
            previous = { row: r, y };
        }
    }
}
function drawHeaderFooter(doc, model, s, pageIndex, total, sectionPageIndex = 0) {
    const sub = (spans) => spans.map((r) => ({ ...r, text: r.text.replace(/\uE000/g, String(pageIndex + 1)).replace(/\uE001/g, String(total)) }));
    const pm = doc.pageMargins;
    const w = doc.pageWidth - pm.left - pm.right;
    const L = pm.left;
    const imgSize = (b) => { const iw = Math.min(b.w || w, w); return { w: iw, h: b.w ? (b.h * iw) / b.w : 30 }; };
    const firstPage = sectionPageIndex === 0 && !!s.titlePg;
    const evenPage = model.evenAndOddHeaders && (pageIndex + 1) % 2 === 0;
    const header = firstPage ? (s.headerFirstBlocks ?? []) : evenPage ? (s.headerEvenBlocks ?? []) : s.headerBlocks ?? model.header;
    const footer = firstPage ? (s.footerFirstBlocks ?? []) : evenPage ? (s.footerEvenBlocks ?? []) : s.footerBlocks ?? model.footer;
    const tableLayout = (b) => buildTable(doc, b.tbl, w);
    const tableHeight = (b) => b.t === "tbl"
        ? tableLayout(b).rows.reduce((sum, row) => sum + row.h, 0) : 0;
    const drawTableAt = (b, y0) => {
        const layout = tableLayout(b);
        let yy = y0;
        for (const row of layout.rows) {
            row.draw(L + layout.off, yy);
            yy += row.h;
        }
        return yy - y0;
    };
    let y = s.header;
    for (const b of header) {
        if (b.t === "p")
            y += doc.text(sub(b.spans), L, y, { ...b.st, width: w }) + (b.st.spaceAfter ?? 0);
        else if (b.t === "float")
            placeFloat(doc, b, y);
        else if (b.t === "img") {
            const z = imgSize(b);
            doc.image(b.buf, { x: L + alignedX(b.align, w, z.w), y, width: z.w, height: z.h, crop: b.crop, rotate: b.rot });
            y += z.h;
        }
        else if (b.t === "tbl")
            y += drawTableAt(b, y);
    }
    if (footer.length) {
        const prep = footer.map((b) => (b.t === "p" ? doc.prepareParagraph(sub(b.spans), b.st, w) : null));
        const heights = footer.map((b, i) => b.t === "p" ? prep[i].height : b.t === "img" ? imgSize(b).h : b.t === "tbl" ? tableHeight(b) : 0);
        const h = heights.reduce((sum, height) => sum + height, 0);
        let fy = doc.pageHeight - s.footer - h;
        footer.forEach((b, i) => {
            if (b.t === "p") {
                prep[i].draw(L, fy);
                fy += prep[i].height;
            }
            else if (b.t === "float")
                placeFloat(doc, b, fy);
            else if (b.t === "img") {
                const z = imgSize(b);
                doc.image(b.buf, { x: L + alignedX(b.align, w, z.w), y: fy, width: z.w, height: z.h, crop: b.crop, rotate: b.rot });
                fy += z.h;
            }
            else if (b.t === "tbl")
                fy += drawTableAt(b, fy);
        });
    }
}
function renderDocx(doc, model, opts = {}) {
    const s0 = model.sections[0];
    if (opts.continueDoc)
        doc.section({ ...sectOpts(s0), columns: s0.cols });
    else if (s0.cols)
        doc.setColumns(s0.cols.n, s0.cols.gap);
    let curSect = 0;
    // El callback de encabezados se ejecuta al serializar el PDF, después de
    // renderizar todas las secciones. Guardamos la sección propietaria de cada
    // página en vez de consultar curSect (que ya sería la última).
    const pageSections = Array.from({ length: doc.pageCount }, () => 0);
    const pageSectionPages = Array.from({ length: doc.pageCount }, (_, i) => i);
    const sectionStartPages = [0];
    const hasHeaderFooter = model.sections.some((s) => [s.headerBlocks, s.footerBlocks, s.headerFirstBlocks, s.footerFirstBlocks, s.headerEvenBlocks, s.footerEvenBlocks].some((v) => (v?.length ?? 0) > 0));
    doc.setHeaderFooter((d, pi, total) => {
        const sectionIndex = Math.min(pageSections[pi] ?? 0, model.sections.length - 1);
        const section = model.sections[sectionIndex] ?? s0;
        if (hasHeaderFooter)
            drawHeaderFooter(d, model, section, pi, total, pageSectionPages[pi] ?? Math.max(0, pi - (sectionStartPages[sectionIndex] ?? 0)));
        d.drawDeferredPageFields(pi, total);
    });
    const flowItem = (b) => {
        const m = doc.margins, avail = doc.pageWidth - m.left - m.right;
        const { h, items } = prepBlocks(doc, [b], avail);
        doc.ensureRoom(Math.min(h, doc.bottomLimit - m.top));
        let y = doc.y;
        for (const it of items) {
            it.draw(m.left, y);
            y += it.h;
        }
        doc.y = y;
    };
    for (let bi = 0; bi < model.blocks.length; bi++) {
        const b = model.blocks[bi];
        const pagesBefore = doc.pageCount;
        switch (b.t) {
            case "p": {
                if (b.pageBreakBefore && doc.y > doc.margins.top + 0.5)
                    doc.pageBreak();
                if (b.st.keepNext) {
                    // Evalúa la cadena real de párrafos keepNext, no una altura estimada
                    // del siguiente párrafo. Si el grupo cabe en una página pero no en
                    // el espacio restante, comienza completo en la página siguiente.
                    const group = [b];
                    while (group[group.length - 1].st.keepNext && bi + group.length < model.blocks.length) {
                        const next = model.blocks[bi + group.length];
                        if (next.t !== "p" || next.pageBreakBefore)
                            break;
                        group.push(next);
                    }
                    if (group.length > 1) {
                        doc.flushSpace();
                        let groupHeight = 0;
                        let previousAfter = 0;
                        for (const paragraph of group) {
                            const style = paragraph.st;
                            const gap = Math.max(previousAfter, style.spaceBefore ?? 0);
                            const width = style.width ?? doc.contentWidth - (style.indentLeft ?? 0) - (style.indentRight ?? 0);
                            const measured = doc.prepareParagraph(paragraph.spans, style, width);
                            groupHeight += gap + measured.height;
                            previousAfter = style.spaceAfter ?? (style.size ?? 11) * 0.6;
                        }
                        groupHeight += previousAfter;
                        // Un título keepNext seguido directamente de una tabla debe
                        // permanecer con la primera fila de esa tabla cuando ambas caben.
                        const following = model.blocks[bi + group.length];
                        if (group[group.length - 1].st.keepNext && following?.t === "tbl") {
                            const firstRow = buildTable(doc, following.tbl, doc.contentWidth).rows[0];
                            if (firstRow)
                                groupHeight += firstRow.h;
                        }
                        const pageCapacity = doc.bottomLimit - doc.margins.top;
                        if (groupHeight <= pageCapacity && doc.y > doc.margins.top + 0.5 && doc.y + groupHeight > doc.bottomLimit)
                            doc.pageBreak();
                    }
                }
                // El salto del grupo ya se resolvió con las alturas reales; se evita
                // que la heurística individual de keepNext contradiga esa decisión.
                doc.paragraph(b.spans, b.st.keepNext ? { ...b.st, keepNext: false } : b.st);
                break;
            }
            case "img": {
                const maxW = doc.pageWidth - doc.margins.left - doc.margins.right;
                let w = b.w || maxW / 2, h = b.h || w * 0.6;
                if (w > maxW) {
                    h = (h * maxW) / w;
                    w = maxW;
                }
                doc.image(b.buf, { width: w, height: h, align: b.align, crop: b.crop, rotate: b.rot });
                break;
            }
            case "tbl":
                renderTable(doc, b.tbl);
                break;
            case "box":
            case "chart":
            case "group":
                flowItem(b);
                break;
            case "float": {
                // si el párrafo de anclaje empieza en página nueva, el objeto va en esa página
                const nxt = model.blocks.slice(bi + 1).find((x) => x.t !== "float");
                if (nxt && nxt.t === "p" && nxt.pageBreakBefore && doc.y > doc.margins.top + 0.5)
                    doc.pageBreak();
                doc.flushSpace();
                placeFloat(doc, b, doc.y);
                break;
            }
            case "pb":
                doc.pageBreak();
                break;
            case "cb":
                doc.columnBreak();
                break;
            case "section": {
                const next = model.sections[b.index];
                if (next?.type === "nextColumn") {
                    // OOXML nextColumn continúa en la columna siguiente de la página actual.
                    // Cambia después la geometría de columnas sin forzar una página nueva.
                    doc.columnBreak();
                    curSect = b.index;
                    doc.setColumns(next.cols?.n ?? 1, next.cols?.gap);
                }
                else if (next && next.type !== "continuous") {
                    curSect = b.index;
                    doc.section({ ...sectOpts(next), columns: next.cols });
                    sectionStartPages[curSect] = Math.max(0, doc.pageCount - 1);
                    // OOXML oddPage/evenPage pueden requerir una página en blanco
                    // para que la sección comience en el lado correcto.
                    const pageIsOdd = doc.pageCount % 2 === 1;
                    if ((next.type === "oddPage" && !pageIsOdd) || (next.type === "evenPage" && pageIsOdd))
                        doc.addPage();
                }
                else if (next) {
                    curSect = b.index;
                    sectionStartPages[curSect] = Math.max(0, doc.pageCount - 1);
                    doc.setColumns(next.cols?.n ?? 1, next.cols?.gap);
                } // sección continua: solo cambian las columnas
                break;
            }
        }
        for (let page = pagesBefore; page < doc.pageCount; page++) {
            pageSections[page] = curSect;
            pageSectionPages[page] = Math.max(0, page - (sectionStartPages[curSect] ?? 0));
        }
        if (b.t === "section" && doc.pageCount > 0) {
            pageSections[doc.pageCount - 1] = curSect;
            pageSectionPages[doc.pageCount - 1] = Math.max(0, doc.pageCount - 1 - (sectionStartPages[curSect] ?? 0));
        }
    }
}
/** Convierte un .docx a un PdfDocument (usa tamaño de página y márgenes del documento). */
function convertDocx(data, options = {}) {
    const model = readDocx(data);
    const s0 = model.sections[0];
    const doc = new document_js_1.PdfDocument({ ...options, ...sectOpts(s0), title: options.title ?? model.title, author: options.author ?? model.author, landscape: false });
    renderDocx(doc, model);
    return { doc, warnings: model.warnings };
}
/** Añade un .docx a un documento existente (para unir varios archivos). */
function appendDocx(doc, data) {
    const model = readDocx(data);
    renderDocx(doc, model, { continueDoc: true });
    return model.warnings;
}
