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
const zip_js_1 = require("./zip.cjs");
const xml_js_1 = require("./xml.cjs");
const document_js_1 = require("./document.cjs");
// Los atributos numéricos OOXML usan literales decimales, no la gramática
// permisiva de Number() (que también acepta hex, exponentes e Infinity).
const DECIMAL_VALUE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const num = (v) => {
    if (v === undefined || !DECIMAL_VALUE.test(v))
        return undefined;
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : undefined;
};
const tw = (v) => {
    const parsed = num(v);
    return parsed === undefined ? undefined : parsed / 20;
};
const tog = (n) => {
    if (!n)
        return undefined;
    const v = (0, xml_js_1.attr)(n, "w:val");
    return !(v === "0" || v === "false" || v === "off" || v === "none");
};
const EMU = 12700;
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
        p.ilvl = num((0, xml_js_1.attr)((0, xml_js_1.kid)(np, "w:ilvl"), "w:val")) ?? 0;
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
    // Los destinos OPC son URI relativas. Decodificar una sola vez antes de
    // normalizar segmentos evita que %2e%2e o separadores codificados eludan
    // la comprobación de que la ruta permanece dentro del paquete.
    if (!target || /[\\?#\u0000-\u001f\u007f]/.test(target) || target.startsWith("//"))
        return undefined;
    let decoded;
    try {
        decoded = decodeURIComponent(target);
    }
    catch {
        // Una secuencia % incompleta o UTF-8 porcentual inválido no es una URI OPC válida.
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
        // Dos puntos en un segmento pueden introducir esquemas URI o rutas de unidad.
        if (segment.includes(":"))
            return undefined;
        parts.push(segment);
    }
    return parts.length ? parts.join("/") : undefined;
}
class Reader {
    zip;
    styles = new Map();
    defaultP = {};
    defaultR = {};
    defaultParaStyle = "Normal";
    abstract = new Map();
    nums = new Map();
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
        const tree = (0, xml_js_1.parseXml)(xml);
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
        const root = (0, xml_js_1.parseXml)(xml);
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
        const root = (0, xml_js_1.parseXml)(xml);
        for (const a of (0, xml_js_1.kids)(root, "w:abstractNum")) {
            const id = num((0, xml_js_1.attr)(a, "w:abstractNumId"));
            if (id === undefined)
                continue;
            const lv = new Map();
            for (const l of (0, xml_js_1.kids)(a, "w:lvl")) {
                const il = num((0, xml_js_1.attr)(l, "w:ilvl")) ?? 0;
                lv.set(il, { fmt: (0, xml_js_1.attr)((0, xml_js_1.kid)(l, "w:numFmt"), "w:val") ?? "decimal", text: (0, xml_js_1.attr)((0, xml_js_1.kid)(l, "w:lvlText"), "w:val") ?? "", start: num((0, xml_js_1.attr)((0, xml_js_1.kid)(l, "w:start"), "w:val")) ?? 1, p: parsePPr((0, xml_js_1.kid)(l, "w:pPr")), r: parseRPr((0, xml_js_1.kid)(l, "w:rPr")) });
            }
            this.abstract.set(id, lv);
        }
        for (const n of (0, xml_js_1.kids)(root, "w:num")) {
            const id = num((0, xml_js_1.attr)(n, "w:numId")), a = num((0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:abstractNumId"), "w:val"));
            if (id !== undefined && a !== undefined)
                this.nums.set(id, a);
        }
    }
    numberPrefix(numId, ilvl) {
        const lv = this.abstract.get(this.nums.get(numId) ?? -1)?.get(ilvl);
        if (!lv)
            return null;
        const c = this.counters.get(numId) ?? [];
        c[ilvl] = (c[ilvl] === undefined ? lv.start : c[ilvl] + 1);
        for (let k = ilvl + 1; k < c.length; k++)
            c[k] = undefined;
        this.counters.set(numId, c);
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
            const lk = this.abstract.get(this.nums.get(numId) ?? -1)?.get(k);
            return fmtNum(c[k] ?? lk?.start ?? 1, lk?.fmt ?? "decimal");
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
        const invalidIds = new Set();
        for (const r of (0, xml_js_1.kids)((0, xml_js_1.parseXml)(xml), "Relationship")) {
            const id = (0, xml_js_1.attr)(r, "Id"), t = (0, xml_js_1.attr)(r, "Target"), mode = (0, xml_js_1.attr)(r, "TargetMode");
            if (!id) {
                this.warn(`Se ignoró una relación sin Id en ${part}.`);
                continue;
            }
            if (seenIds.has(id)) {
                // La unicidad también se aplica a relaciones externas e inválidas:
                // no permitir que el orden de los nodos cambie el destino efectivo.
                this.warn(`Se ignoraron las relaciones con Id duplicado "${id}" en ${part}.`);
                invalidIds.add(id);
                m.delete(id);
                continue;
            }
            seenIds.add(id);
            if (!t) {
                this.warn(`Se ignoró la relación "${id}" sin Target en ${part}.`);
                invalidIds.add(id);
                continue;
            }
            if (mode !== undefined && mode !== "Internal" && mode !== "External") {
                this.warn(`Se ignoró la relación "${id}" con TargetMode no válido "${mode}" en ${part}.`);
                invalidIds.add(id);
                continue;
            }
            if (mode === "External")
                continue;
            const resolved = resolveInternalPartPath(part, t);
            if (!resolved) {
                this.warn(`Se ignoró el destino interno inseguro "${t}" de la relación "${id}" en ${part}.`);
                invalidIds.add(id);
                continue;
            }
            m.set(id, resolved);
        }
        return m;
    }
    parseSect(n) {
        const sz = (0, xml_js_1.kid)(n, "w:pgSz"), mg = (0, xml_js_1.kid)(n, "w:pgMar");
        const rawW = tw((0, xml_js_1.attr)(sz, "w:w")) ?? 595.3, rawH = tw((0, xml_js_1.attr)(sz, "w:h")) ?? 841.9;
        const rawOrientation = (0, xml_js_1.attr)(sz, "w:orient");
        if (rawOrientation !== undefined && rawOrientation !== "portrait" && rawOrientation !== "landscape") {
            this.warn(`La orientación w:orient="${rawOrientation}" de una sección DOCX no es válida; se inferirá a partir de las dimensiones.`);
        }
        const landscape = rawOrientation === "landscape" || (rawOrientation !== "portrait" && rawW > rawH);
        // En OOXML la orientación y las dimensiones deben ser coherentes. Algunos
        // generadores escriben el par ancho/alto sin intercambiarlo al cambiar orient.
        const swap = (rawOrientation === "landscape" && rawW < rawH) || (rawOrientation === "portrait" && rawW > rawH);
        const pageW = swap ? rawH : rawW, pageH = swap ? rawW : rawH;
        const pick = (name, type) => {
            const r = (0, xml_js_1.kids)(n, name).find((x) => ((0, xml_js_1.attr)(x, "w:type") ?? "default") === type);
            return r ? (0, xml_js_1.attr)(r, "r:id") : undefined;
        };
        const rawSectionType = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:type"), "w:val");
        const allowedSectionTypes = ["nextPage", "nextColumn", "continuous", "evenPage", "oddPage"];
        const sectionType = rawSectionType === undefined || rawSectionType === "nextPage"
            ? "nextPage"
            : allowedSectionTypes.includes(rawSectionType) ? rawSectionType : "nextPage";
        if (rawSectionType !== undefined && !allowedSectionTypes.includes(rawSectionType)) {
            this.warn("El tipo de salto de sección DOCX w:type=\"" + rawSectionType + "\" no es válido; se usará nextPage.");
        }
        return {
            w: pageW, h: pageH, landscape,
            top: Math.abs(tw((0, xml_js_1.attr)(mg, "w:top")) ?? 72), right: tw((0, xml_js_1.attr)(mg, "w:right")) ?? 72, bottom: Math.abs(tw((0, xml_js_1.attr)(mg, "w:bottom")) ?? 72), left: tw((0, xml_js_1.attr)(mg, "w:left")) ?? 72,
            header: tw((0, xml_js_1.attr)(mg, "w:header")) ?? 36, footer: tw((0, xml_js_1.attr)(mg, "w:footer")) ?? 36,
            cols: (() => {
                const c = (0, xml_js_1.kid)(n, "w:cols");
                const rawCount = (0, xml_js_1.attr)(c, "w:num");
                // ST_DecimalNumber es un entero decimal, no cualquier literal que Number()
                // pueda interpretar (p. ej. "2.0", "2e0" o "0x2").
                const parsedCount = rawCount === undefined
                    ? 1
                    : (/^[+-]?[0-9]+$/.test(rawCount) ? num(rawCount) : undefined);
                if (parsedCount === undefined || !Number.isSafeInteger(parsedCount) || parsedCount < 1) {
                    this.warn("El número w:num de columnas de una sección DOCX no es un entero positivo seguro; se usará una sola columna.");
                    return undefined;
                }
                const count = parsedCount;
                if (count === 1)
                    return undefined;
                // OOXML define equalWidth=true por defecto. Las anchuras individuales
                // solo son significativas cuando Word declara explícitamente columnas desiguales.
                const equalWidth = (0, xml_js_1.attr)(c, "w:equalWidth");
                const validEqualWidth = equalWidth === undefined || ["0", "1", "false", "true", "off", "on"].includes(equalWidth);
                if (!validEqualWidth)
                    this.warn(`El valor w:equalWidth="${equalWidth}" no es un booleano OOXML válido; se usarán columnas uniformes.`);
                const unequal = equalWidth === "0" || equalWidth === "false" || equalWidth === "off";
                const colNodes = unequal ? (0, xml_js_1.kids)(c, "w:col") : [];
                // ST_TwipsMeasure también tiene sintaxis decimal entera; Number() por sí
                // solo aceptaría exponentes, fracciones y literales hexadecimales.
                const strictTwips = (raw) => {
                    if (raw === undefined || !/^[+-]?[0-9]+$/.test(raw))
                        return undefined;
                    const value = Number(raw);
                    return Number.isSafeInteger(value) ? value : undefined;
                };
                const explicitTwips = colNodes.map((col) => strictTwips((0, xml_js_1.attr)(col, "w:w")));
                const validWidths = explicitTwips.length === count
                    && explicitTwips.every((v) => v !== undefined && v > 0);
                const explicit = validWidths ? explicitTwips.map((v) => v / 20) : [];
                if (unequal && colNodes.length && !validWidths) {
                    this.warn("La sección DOCX declara columnas desiguales, pero la lista w:col no contiene una anchura positiva válida para cada columna; se usarán anchuras uniformes.");
                }
                const rawGap = (0, xml_js_1.attr)(c, "w:space");
                const parsedGap = strictTwips(rawGap);
                const validGap = rawGap === undefined || (parsedGap !== undefined && Number.isFinite(parsedGap) && parsedGap >= 0);
                if (!validGap)
                    this.warn("La separación w:space de una sección DOCX no es válida; se usará el valor predeterminado de 720 twips.");
                return { n: count, gap: validGap ? (parsedGap ?? 720) / 20 : 36,
                    widths: validWidths ? explicit : undefined, separator: tog((0, xml_js_1.kid)(c, "w:sep")) ?? false };
            })(),
            headerRef: pick("w:headerReference", "default"), footerRef: pick("w:footerReference", "default"),
            headerFirstRef: pick("w:headerReference", "first"), footerFirstRef: pick("w:footerReference", "first"),
            headerEvenRef: pick("w:headerReference", "even"), footerEvenRef: pick("w:footerReference", "even"),
            titlePage: tog((0, xml_js_1.kid)(n, "w:titlePg")) ?? false, type: sectionType,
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
            prefix = this.numberPrefix(pp.numId, pp.ilvl ?? 0);
            if (prefix) {
                const lp = prefix.lvl.p;
                pp = merge(pp, { left: direct.left ?? lp.left ?? pp.left, hanging: direct.hanging ?? lp.hanging ?? pp.hanging, firstLine: direct.firstLine });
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
                    case "w:fldChar": {
                        flush();
                        const ty = (0, xml_js_1.attr)(c, "w:fldCharType");
                        if (ty === "begin")
                            fields.push({ instr: "", phase: "instr", token: null });
                        else if (ty === "separate") {
                            const f = fields[fields.length - 1];
                            if (f) {
                                f.phase = "result";
                                const t = f.instr.trim().toUpperCase();
                                f.token = t.startsWith("NUMPAGES") ? "\uE001" : t.startsWith("PAGE") ? "\uE000" : null;
                                if (f.token)
                                    spans.push(makeSpan(f.token, rp));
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
                    const t = ((0, xml_js_1.attr)(c, "w:instr") ?? "").trim().toUpperCase();
                    const tok = t.startsWith("NUMPAGES") ? "\uE001" : t.startsWith("PAGE") ? "\uE000" : null;
                    if (tok)
                        spans.push(makeSpan(tok, baseR));
                    else
                        walk(c);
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
        const dim0 = (k) => { const m = new RegExp(k + ":\\s*([\d.]+)(pt|in|cm|mm|px)?").exec(style); if (!m)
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
        const dim = (k) => { const m = new RegExp(k + ":\\s*([\d.]+)(pt|in|cm|mm|px)?").exec(style); if (!m)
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
        const root = (0, xml_js_1.parseXml)(xml);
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
            let kind = null;
            if (/^c:(bar|bar3D)Chart$/.test(c.name))
                kind = "bar";
            else if (/^c:(line|line3D|area|area3D|scatter|radar)Chart$/.test(c.name))
                kind = "line";
            else if (/^c:(pie|pie3D|doughnut|ofPie)Chart$/.test(c.name))
                kind = "pie";
            if (!kind)
                continue;
            if (kind === "bar" && (0, xml_js_1.attr)((0, xml_js_1.kid)(c, "c:barDir"), "val") === "bar")
                this.warn("Gráfico de barras horizontales: se dibuja con columnas verticales");
            const grouping = (0, xml_js_1.attr)((0, xml_js_1.kid)(c, "c:grouping"), "val") ?? "clustered";
            const series = (0, xml_js_1.kids)(c, "c:ser").map((s) => ({
                name: pts((0, xml_js_1.kid)(s, "c:tx"))[0] ?? "",
                values: pts((0, xml_js_1.kid)(s, "c:val") ?? (0, xml_js_1.kid)(s, "c:yVal")).map((v) => Number(v) || 0),
                color: this.clr((0, xml_js_1.kid)((0, xml_js_1.kid)(s, "c:spPr"), "a:solidFill")),
            }));
            const cat = pts((0, xml_js_1.kid)((0, xml_js_1.kids)(c, "c:ser")[0], "c:cat") ?? (0, xml_js_1.kid)((0, xml_js_1.kids)(c, "c:ser")[0], "c:xVal"));
            const n = Math.max(cat.length, ...series.map((s) => s.values.length), 0);
            const labels = Array.from({ length: n }, (_, i) => cat[i] ?? String(i + 1));
            return { t: "chart", w: ew || 360, h: eh || 220, align, spec: { kind, title, labels, series, stacked: grouping === "stacked" || grouping === "percentStacked" } };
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
            // Ambos son elementos on/off OOXML: la mera presencia no basta,
            // porque w:val="0"/"false"/"off" desactiva expresamente la propiedad.
            const header = tog((0, xml_js_1.kid)(trp, "w:tblHeader")) === true;
            const cantSplit = tog((0, xml_js_1.kid)(trp, "w:cantSplit")) === true;
            const rh = (0, xml_js_1.kid)(trp, "w:trHeight");
            // Con hRule=auto (valor predeterminado), w:val no fija ni limita la
            // altura de fila. atLeast y exact sí aportan una altura explícita;
            // exact se conserva como mínimo para no recortar contenido más alto.
            const heightRule = (0, xml_js_1.attr)(rh, "w:hRule") ?? "auto";
            const minH = rh && heightRule !== "auto" ? tw((0, xml_js_1.attr)(rh, "w:val")) : undefined;
            const dataIdx = rowIdx - (firstRow ? 1 : 0);
            const cf = firstRow && rowIdx === 0 ? condMerged["firstRow"] : banded && dataIdx >= 0 ? condMerged[dataIdx % 2 === 0 ? "band1Horz" : "band2Horz"] : undefined;
            this.cellP = merge(baseP, cf?.p ?? {});
            this.cellR = merge(baseR, cf?.r ?? {});
            const cells = [];
            for (const tc of (0, xml_js_1.kids)(tr, "w:tc")) {
                const tp = (0, xml_js_1.kid)(tc, "w:tcPr");
                const gridSpanNode = (0, xml_js_1.kid)(tp, "w:gridSpan");
                const rawSpanValue = gridSpanNode ? ((0, xml_js_1.attr)(gridSpanNode, "w:val") ?? "") : undefined;
                const rawSpan = rawSpanValue === undefined ? undefined : Number(rawSpanValue);
                const span = rawSpanValue === undefined ? 1 :
                    rawSpan !== undefined && /^[0-9]+$/.test(rawSpanValue) && Number.isSafeInteger(rawSpan) && rawSpan > 0 ? rawSpan : 1;
                if (rawSpanValue !== undefined && (rawSpan === undefined || !/^[0-9]+$/.test(rawSpanValue) || span !== rawSpan)) {
                    this.warn(`Tabla DOCX: w:gridSpan (valor ${rawSpanValue}) no es un entero decimal positivo seguro; se tratará como una celda de una columna.`);
                }
                const vm = (0, xml_js_1.kid)(tp, "w:vMerge");
                const rawMergeValue = vm ? (0, xml_js_1.attr)(vm, "w:val") : undefined;
                let vmerge = null;
                if (vm) {
                    if (rawMergeValue === undefined || rawMergeValue === "continue")
                        vmerge = "cont";
                    else if (rawMergeValue === "restart")
                        vmerge = "restart";
                    else
                        this.warn(`Tabla DOCX: w:vMerge (valor ${rawMergeValue}) no es "restart" ni "continue"; se tratará como celda independiente.`);
                }
                const fill = (0, xml_js_1.attr)((0, xml_js_1.kid)(tp, "w:shd"), "w:fill");
                const own = fill && fill !== "auto" ? "#" + fill : undefined;
                const blocks = [];
                for (const c of (0, xml_js_1.elems)(tc)) {
                    if (c.name === "w:p")
                        blocks.push(...this.paragraph(c).filter((b) => b.t !== "section" && b.t !== "pb"));
                    else if (c.name === "w:tbl") {
                        const sp2 = this.cellP, sr2 = this.cellR;
                        blocks.push({ t: "tbl", tbl: this.table(c) });
                        this.cellP = sp2;
                        this.cellR = sr2;
                    }
                }
                const cb = (0, xml_js_1.kid)(tp, "w:tcBorders");
                cells.push({ span, vmerge, fill: own ?? cf?.fill ?? (rowIdx === 0 && firstRow ? undefined : styleFill), blocks, borders: cb ? parseBorders(cb) : undefined, valign: (0, xml_js_1.attr)((0, xml_js_1.kid)(tp, "w:vAlign"), "w:val") });
            }
            tbl.rows.push({ header, cantSplit, minH, cells });
            rowIdx++;
        }
        // Las continuaciones de combinación vertical deben corresponder a la
        // misma columna inicial y abarcar exactamente las mismas columnas que
        // la celda superior. Si el DOCX está mal formado, no ocultamos bordes ni
        // propagamos formato desde una celda que no es su origen.
        const starts = (cells) => {
            let c = 0;
            return cells.map((x) => { const k = c; c += x.span; return k; });
        };
        tbl.rows.forEach((row, ri) => {
            if (ri === 0) {
                for (const cell of row.cells) {
                    if (cell.vmerge === "cont") {
                        this.warn("Tabla DOCX: combinación vertical continuada sin una fila anterior de origen; se tratará como celda independiente.");
                        cell.vmerge = null;
                    }
                }
                return;
            }
            const sc = starts(row.cells), up = tbl.rows[ri - 1], su = starts(up.cells);
            row.cells.forEach((cell, ci) => {
                if (cell.vmerge !== "cont")
                    return;
                const upperIndex = su.indexOf(sc[ci]);
                const upper = upperIndex >= 0 ? up.cells[upperIndex] : undefined;
                if (!upper || upper.span !== cell.span || (upper.vmerge !== "restart" && upper.vmerge !== "cont")) {
                    this.warn("Tabla DOCX: continuación de combinación vertical sin celda de origen compatible; se tratará como celda independiente.");
                    cell.vmerge = null;
                    return;
                }
                if (!cell.fill)
                    cell.fill = upper.fill;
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
                else if (c.name === "w:sdt")
                    visit((0, xml_js_1.kid)(c, "w:sdtContent") ?? c);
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
        default: return String(n);
    }
}
// ------------------------------------------------------------------ lectura
function readDocx(data, zipOptions = {}) {
    const zip = new zip_js_1.ZipReader(data, zipOptions);
    const xml = zip.text("word/document.xml");
    if (!xml)
        throw new Error("El archivo no contiene word/document.xml (¿es un .docx válido?)");
    const rd = new Reader(zip);
    rd.loadTheme();
    rd.loadStyles();
    rd.loadNumbering();
    rd.rels = rd.loadRels();
    const settings = zip.text("word/settings.xml");
    const settingsRoot = settings ? (0, xml_js_1.parseXml)(settings) : undefined;
    if (settingsRoot) {
        const dt = num((0, xml_js_1.attr)((0, xml_js_1.kid)(settingsRoot, "w:defaultTabStop"), "w:val"));
        if (dt)
            rd.defaultTab = dt / 20;
    }
    const evenAndOddHeaders = tog((0, xml_js_1.kid)(settingsRoot, "w:evenAndOddHeaders")) ?? false;
    const root = (0, xml_js_1.parseXml)(xml);
    const bodyNode = (0, xml_js_1.kid)(root, "w:body");
    if (!bodyNode)
        throw new Error("Documento sin cuerpo");
    const blocks = rd.body(bodyNode);
    const sections = rd.sections.length ? rd.sections : [{ w: 595.3, h: 841.9, top: 72, right: 72, bottom: 72, left: 72, header: 36, footer: 36 }];
    const core = zip.text("docProps/core.xml");
    let title, author;
    const empty = { name: "", attrs: {}, children: [] };
    if (core) {
        const c = (0, xml_js_1.parseXml)(core);
        title = (0, xml_js_1.textOf)((0, xml_js_1.kid)(c, "dc:title") ?? empty) || undefined;
        author = (0, xml_js_1.textOf)((0, xml_js_1.kid)(c, "dc:creator") ?? empty) || undefined;
    }
    const loadHF = (ref) => {
        if (ref === undefined)
            return [];
        const path = rd.rels.get(ref);
        if (!path) {
            rd.warn(`Encabezado o pie DOCX: la relación "${ref}" no existe en word/_rels/document.xml.rels; la variante quedará vacía.`);
            return [];
        }
        const x = zip.text(path);
        if (x === null) {
            rd.warn(`Encabezado o pie DOCX: la relación "${ref}" apunta a "${path}", pero el archivo no está presente en el paquete; la variante quedará vacía.`);
            return [];
        }
        const out = [];
        const saved = rd.rels;
        rd.rels = rd.loadRels(path); // las imágenes de encabezados y pies están en sus propias relaciones
        for (const c of (0, xml_js_1.elems)((0, xml_js_1.parseXml)(x)))
            if (c.name === "w:p")
                out.push(...rd.paragraph(c).filter((b) => b.t === "p" || b.t === "float" || b.t === "img" || b.t === "box"));
        rd.rels = saved;
        return out;
    };
    // Cada variante se hereda de forma independiente entre secciones. La activación
    // de first/even se decide al dibujar, según titlePg y settings del documento.
    const sectionsWithHeaders = [];
    sections.forEach((section, index) => {
        const previous = sectionsWithHeaders[index - 1];
        sectionsWithHeaders.push({
            ...section,
            headerBlocks: section.headerRef ? loadHF(section.headerRef) : previous?.headerBlocks ?? [],
            footerBlocks: section.footerRef ? loadHF(section.footerRef) : previous?.footerBlocks ?? [],
            headerFirstBlocks: section.headerFirstRef ? loadHF(section.headerFirstRef) : previous?.headerFirstBlocks ?? [],
            footerFirstBlocks: section.footerFirstRef ? loadHF(section.footerFirstRef) : previous?.footerFirstBlocks ?? [],
            headerEvenBlocks: section.headerEvenRef ? loadHF(section.headerEvenRef) : previous?.headerEvenBlocks ?? [],
            footerEvenBlocks: section.footerEvenRef ? loadHF(section.footerEvenRef) : previous?.footerEvenBlocks ?? [],
            // Un archivo de encabezado/pie puede existir y estar vacío: eso significa
            // "no dibujar nada", no "usar la variante predeterminada". La definición
            // también se hereda cuando la sección siguiente omite su referencia.
            headerFirstDefined: section.headerFirstRef !== undefined || previous?.headerFirstDefined === true,
            footerFirstDefined: section.footerFirstRef !== undefined || previous?.footerFirstDefined === true,
            headerEvenDefined: section.headerEvenRef !== undefined || previous?.headerEvenDefined === true,
            footerEvenDefined: section.footerEvenRef !== undefined || previous?.footerEvenDefined === true,
        });
    });
    const s0 = sectionsWithHeaders[0];
    return { blocks, sections: sectionsWithHeaders, title, author, header: s0.headerBlocks ?? [], footer: s0.footerBlocks ?? [], evenAndOddHeaders, warnings: rd.warnings };
}
// ------------------------------------------------------------------ dibujo
const sectOpts = (s) => ({ pageSize: [s.w, s.h], landscape: s.landscape, margin: { top: s.top, right: s.right, bottom: s.bottom, left: s.left } });
function alignedX(align, width, w) { return align === "center" ? (width - w) / 2 : align === "right" ? width - w : 0; }
/** Prepara una lista de bloques (celda, cuadro de texto…) y devuelve altura y función de dibujo. */
function prepBlocks(doc, blocks, width) {
    const items = [];
    for (const b of blocks) {
        if (b.t === "p") {
            const p = doc.prepareParagraph(b.spans, { ...b.st, spaceBefore: 0 }, width);
            const parts = p.lines.map((line, index) => ({
                h: line.height,
                draw: (x, y) => p.drawRange(x, y, index, index + 1),
            }));
            const after = b.st.spaceAfter ?? 0;
            if (after > 0)
                parts.push({ h: after, draw: () => undefined });
            items.push({ h: p.height + after, parts, draw: (x, y) => {
                    let yy = y;
                    for (const part of parts) {
                        part.draw(x, yy);
                        yy += part.h;
                    }
                } });
        }
        else if (b.t === "img") {
            const w = Math.min(b.w || width, width), h = b.w ? (b.h * w) / b.w : 40;
            items.push({ h: h + 4, draw: (x, y, forceTop = false) => { doc.image(b.buf, { x: x + alignedX(b.align, width, w), y, width: w, height: h, crop: b.crop, rotate: b.rot }); } });
        }
        else if (b.t === "tbl") {
            const T = buildTable(doc, b.tbl, width);
            const h = T.rows.reduce((a, r) => a + r.h, 0);
            items.push({
                h: h + 4,
                draw: (x, y) => { let yy = y; for (const r of T.rows) {
                    r.draw(x + T.off, yy);
                    yy += r.h;
                } },
                // Una tabla anidada puede contribuir líneas/filas a la fragmentación
                // de la celda exterior. Se conserva cada fila como unidad y solo se
                // subdividen las filas largas que ya admiten el algoritmo de texto.
                splitParts: (maxHeight) => {
                    const limit = maxHeight - 4;
                    if (limit < 8)
                        return null;
                    const parts = [];
                    for (const row of T.rows) {
                        if (row.h <= limit + 0.1) {
                            parts.push({ h: row.h, draw: (x, y) => row.draw(x + T.off, y) });
                            continue;
                        }
                        const fragments = row.header ? null : row.split?.(limit);
                        if (!fragments?.length)
                            return null;
                        for (const fragment of fragments) {
                            parts.push({ h: fragment.h, draw: (x, y) => fragment.draw(x + T.off, y) });
                        }
                    }
                    parts.push({ h: 4, draw: () => undefined });
                    return parts;
                },
            });
        }
        else if (b.t === "box") {
            const it = prepBox(doc, b, width);
            items.push({
                h: it.h + 4,
                draw: (x, y) => it.draw(x + alignedX(b.align, width, Math.min(b.w, width)), y),
                splitParts: (maxHeight) => {
                    const parts = it.splitParts?.(maxHeight - 4);
                    if (!parts?.length)
                        return null;
                    const offset = alignedX(b.align, width, Math.min(b.w, width));
                    const aligned = parts.map((part) => ({
                        h: part.h,
                        draw: (x, y) => part.draw(x + offset, y),
                    }));
                    aligned.push({ h: 4, draw: () => undefined });
                    return aligned;
                },
            });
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
        // Solo se fragmentan cuadros rectangulares sencillos con contenido de flujo.
        // Elipses, conectores, rellenos de imagen y anclajes verticales se mantienen
        // atómicos porque repetirlos por fragmentos cambiaría su geometría.
        splitParts: (maxHeight) => {
            if (b.kind !== "rect" || b.fillImg || (b.anchor && b.anchor !== "t") || maxHeight < 8)
                return null;
            const stream = [];
            let offset = 0;
            const append = (item) => {
                stream.push({ start: offset, end: offset + item.h, item });
                offset += item.h;
            };
            if (pt > 0)
                append({ h: pt, draw: () => undefined });
            for (const item of inner.items) {
                const fragments = item.parts ?? item.splitParts?.(maxHeight);
                if (!fragments?.length)
                    return null;
                for (const fragment of fragments)
                    append(fragment);
            }
            const trailing = pb + Math.max(0, h - inner.h - pt - pb);
            if (trailing > 0)
                append({ h: trailing, draw: () => undefined });
            if (!stream.length)
                return null;
            const parts = [];
            let cursor = 0;
            while (cursor < offset - 0.1) {
                let end = cursor;
                let firstPart = -1, lastPart = -1;
                for (let i = 0; i < stream.length; i++) {
                    const part = stream[i];
                    if (part.start < cursor - 0.1)
                        continue;
                    if (part.end <= cursor + maxHeight + 0.1) {
                        if (firstPart < 0)
                            firstPart = i;
                        lastPart = i + 1;
                        end = part.end;
                    }
                    else
                        break;
                }
                if (end <= cursor + 0.1)
                    return null;
                const start = cursor, finish = end;
                const first = parts.length === 0;
                const last = finish >= offset - 0.1;
                const height = finish - start;
                parts.push({
                    h: height,
                    draw: (x, y) => {
                        if (b.fill)
                            doc.rect(x, y, w, height, { fill: b.fill });
                        if (b.stroke && b.strokeW > 0) {
                            const line = (x1, y1, x2, y2) => {
                                doc.line(x1, y1, x2, y2, { stroke: b.stroke, lineWidth: b.strokeW });
                            };
                            line(x, y, x, y + height);
                            line(x + w, y, x + w, y + height);
                            if (first)
                                line(x, y, x + w, y);
                            if (last)
                                line(x, y + height, x + w, y + height);
                        }
                        for (let i = firstPart; i < lastPart; i++) {
                            const part = stream[i];
                            part.item.draw(x + pl, y + part.start - start);
                        }
                    },
                });
                cursor = finish;
            }
            return parts;
        },
    };
}
function drawChart(doc, s, x, y, w, h) {
    const series = s.series.map((v) => ({ name: v.name, values: v.values, color: v.color }));
    if (s.kind === "bar")
        doc.groupedBarChart({ x, y, width: w, height: h, labels: s.labels, series, title: s.title, stacked: s.stacked });
    else if (s.kind === "line")
        doc.lineChart({ x, y, width: w, height: h, labels: s.labels, series, title: s.title });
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
        let c = 0;
        for (const cell of nr.cells) {
            if (c === startCol)
                return cell.vmerge === "cont";
            c += cell.span;
        }
        return false;
    };
    const rows = t.rows.map((row, ri) => {
        let col = 0;
        const infos = row.cells.map((c) => {
            const w = cols.slice(col, col + c.span).reduce((a, b) => a + b, 0);
            const rel = cols.slice(0, col).reduce((a, b) => a + b, 0);
            const info = { c, w, rel, c0: col, c1: col + c.span - 1, p: prepBlocks(doc, c.blocks, Math.max(w - 2 * t.padX, 4)) };
            col += c.span;
            return info;
        });
        // como Word: contenido + márgenes de celda (0 por defecto) + grosor del borde horizontal
        const h = Math.max(...infos.map((i) => i.p.h), 10, row.minH ?? 0) + 2 * t.padY + (t.borders.insideH?.w ?? t.borders.top?.w ?? 0);
        const edge = (own, tbl) => (own !== undefined ? own : tbl);
        const result = {
            header: row.header,
            cantSplit: row.cantSplit,
            h,
            draw: (x, y, forceTop = false) => {
                for (const i of infos) {
                    const cx = x + i.rel;
                    if (i.c.fill)
                        doc.rect(cx, y, i.w, h, { fill: i.c.fill });
                    const b = t.borders, cb = i.c.borders ?? {};
                    const top = i.c.vmerge === "cont" ? (forceTop ? edge(cb.top, b.top) : null) : edge(cb.top, ri === 0 ? b.top : b.insideH);
                    const bottom = nextCont(ri, i.c0) ? null : edge(cb.bottom, ri === nrows - 1 ? b.bottom : b.insideH);
                    const left = edge(cb.left, i.c0 === 0 ? b.left : b.insideV), right = edge(cb.right, i.c1 === ncols - 1 ? b.right : b.insideV);
                    const ln = (e, x1, y1, x2, y2) => { if (e)
                        doc.line(x1, y1, x2, y2, { stroke: e.color, lineWidth: e.w }); };
                    ln(top, cx, y, cx + i.w, y);
                    ln(bottom, cx, y + h, cx + i.w, y + h);
                    ln(left, cx, y, cx, y + h);
                    ln(right, cx + i.w, y, cx + i.w, y + h);
                    const inner = h - 2 * t.padY, free = inner - i.p.h;
                    let yy = y + t.padY + (i.c.valign === "center" ? free / 2 : i.c.valign === "bottom" ? free : 0);
                    for (const it of i.p.items) {
                        it.draw(cx + t.padX, yy);
                        yy += it.h;
                    }
                }
            },
        };
        result.split = (maxHeight, firstMaxHeight = maxHeight) => {
            const borderH = t.borders.insideH?.w ?? t.borders.top?.w ?? 0;
            const maxContent = maxHeight - 2 * t.padY - borderH;
            const maxFirstContent = Math.min(maxContent, firstMaxHeight - 2 * t.padY - borderH);
            const contentH = Math.max(...infos.map((i) => i.p.h), 10);
            // Se fragmentan párrafos preparados línea a línea y tablas anidadas
            // cuyas filas pueden conservarse completas o subdividirse por texto.
            // Imágenes, gráficos y cuadros permanecen atómicos.
            if (maxContent < 8 || maxFirstContent < 8 || (row.minH ?? 0) > contentH + 0.5)
                return null;
            const rawStreams = infos.map((info) => {
                const parts = [];
                let offset = 0;
                for (const item of info.p.items) {
                    const itemParts = item.parts ?? item.splitParts?.(maxContent);
                    if (!itemParts)
                        return null;
                    for (const part of itemParts) {
                        parts.push({ start: offset, end: offset + part.h, item: part });
                        offset += part.h;
                    }
                }
                return parts;
            });
            if (rawStreams.some((stream) => stream === null))
                return null;
            const streams = rawStreams;
            if (!streams.length)
                return null;
            // Cada celda mantiene su propio avance vertical. No exigimos que las
            // líneas de columnas distintas terminen en la misma coordenada: con
            // fuentes/tamaños diferentes esa intersección puede no existir.
            const streamHeights = streams.map((stream) => stream.at(-1)?.end ?? 0);
            const positions = streams.map(() => 0);
            const ranges = [];
            while (positions.some((position, index) => position < streamHeights[index] - 0.1)) {
                const cells = streams.map((stream, index) => {
                    const start = positions[index];
                    if (start >= streamHeights[index] - 0.1) {
                        return { start: streamHeights[index], end: streamHeights[index], firstPart: stream.length, lastPart: stream.length };
                    }
                    let firstPart = -1;
                    let lastPart = -1;
                    let end;
                    for (let partIndex = 0; partIndex < stream.length; partIndex++) {
                        const part = stream[partIndex];
                        if (part.start < start - 0.1)
                            continue;
                        if (part.end <= start + (ranges.length === 0 ? maxFirstContent : maxContent) + 0.1) {
                            if (firstPart < 0)
                                firstPart = partIndex;
                            lastPart = partIndex + 1;
                            end = part.end;
                        }
                        else
                            break;
                    }
                    if (end === undefined)
                        return null;
                    return { start, end, firstPart, lastPart };
                });
                if (cells.some((cell) => cell === null))
                    return null;
                const segments = cells;
                const contentHeight = Math.max(0, ...segments.map((cell) => cell.end - cell.start));
                if (contentHeight < 0.1)
                    return null;
                segments.forEach((cell, index) => { positions[index] = cell.end; });
                const last = positions.every((position, index) => position >= streamHeights[index] - 0.1);
                ranges.push({ cells: segments, contentHeight, last });
            }
            if (ranges.length < 2)
                return null;
            return ranges.map((range, fragmentIndex) => {
                const first = fragmentIndex === 0;
                const last = range.last;
                const fragmentHeight = range.contentHeight + 2 * t.padY + borderH;
                return {
                    header: false,
                    h: fragmentHeight,
                    draw: (x, y, forceTop = false) => {
                        for (let cellIndex = 0; cellIndex < infos.length; cellIndex++) {
                            const info = infos[cellIndex], cx = x + info.rel, cb = info.c.borders ?? {}, b = t.borders;
                            const cellRange = range.cells[cellIndex];
                            if (info.c.fill)
                                doc.rect(cx, y, info.w, fragmentHeight, { fill: info.c.fill });
                            const top = first
                                ? (info.c.vmerge === "cont" ? (forceTop ? edge(cb.top, b.top) : null) : edge(cb.top, ri === 0 ? b.top : b.insideH))
                                : (forceTop ? edge(cb.top, b.top) : edge(cb.top, b.insideH));
                            const bottom = last
                                ? (nextCont(ri, info.c0) ? null : edge(cb.bottom, ri === nrows - 1 ? b.bottom : b.insideH))
                                : edge(cb.bottom, b.insideH);
                            const left = edge(cb.left, info.c0 === 0 ? b.left : b.insideV);
                            const right = edge(cb.right, info.c1 === ncols - 1 ? b.right : b.insideV);
                            const ln = (e, x1, y1, x2, y2) => { if (e)
                                doc.line(x1, y1, x2, y2, { stroke: e.color, lineWidth: e.w }); };
                            ln(top, cx, y, cx + info.w, y);
                            ln(bottom, cx, y + fragmentHeight, cx + info.w, y + fragmentHeight);
                            ln(left, cx, y, cx, y + fragmentHeight);
                            ln(right, cx + info.w, y, cx + info.w, y + fragmentHeight);
                            const stream = streams[cellIndex];
                            for (let partIndex = cellRange.firstPart; partIndex < cellRange.lastPart; partIndex++) {
                                const part = stream[partIndex];
                                part.item.draw(cx + t.padX, y + t.padY + part.start - cellRange.start);
                            }
                        }
                    },
                };
            });
        };
        return result;
    });
    return { off, width, rows };
}
function renderTable(doc, t) {
    const m = doc.margins;
    const avail = doc.pageWidth - m.left - m.right;
    const T = buildTable(doc, t, avail);
    // OOXML solo permite repetir como cabecera el bloque contiguo de filas
    // marcado desde el inicio de la tabla. Una fila marcada más abajo no debe
    // reaparecer artificialmente en todas las páginas posteriores.
    const headers = [];
    for (const row of T.rows) {
        if (!row.header)
            break;
        headers.push(row);
    }
    const pageCapacity = doc.bottomLimit - m.top;
    const headerHeight = headers.reduce((sum, row) => sum + row.h, 0);
    if (headerHeight > pageCapacity + 0.5) {
        throw new Error(`El encabezado de la tabla (${headerHeight.toFixed(1)} pt) supera el alto útil de página (${pageCapacity.toFixed(1)} pt); no es posible paginar esta tabla sin dividir sus filas.`);
    }
    const drawAt = (r, forceTop = false) => { r.draw(doc.margins.left + T.off, doc.y, forceTop); doc.y += r.h; };
    for (let rowIndex = 0; rowIndex < T.rows.length; rowIndex++) {
        const r = T.rows[rowIndex];
        // Solo las filas del bloque inicial contiguo son cabeceras repetibles.
        // Una marca w:tblHeader aislada en medio se dibuja como fila normal.
        const repeatedHeader = rowIndex < headers.length;
        const required = r.h + (!repeatedHeader && headers.length ? headerHeight : 0);
        if (r.cantSplit && doc.y + r.h > doc.bottomLimit + 0.5 && doc.y > m.top + 0.5) {
            doc.columnBreak();
            if (!repeatedHeader)
                for (const hr of headers)
                    drawAt(hr);
        }
        if (required > pageCapacity + 0.5) {
            if (r.cantSplit) {
                throw new Error(`La fila ${rowIndex + 1} de la tabla está marcada w:cantSplit y no cabe completa en el alto útil disponible (${required.toFixed(1)} pt). Se cancela la conversión para evitar dividir una fila que Word indicó como indivisible.`);
            }
            const fragments = !repeatedHeader ? r.split?.(pageCapacity - headerHeight, doc.bottomLimit - doc.y) : null;
            if (!fragments?.length) {
                throw new Error(`La fila ${rowIndex + 1} de la tabla (${r.h.toFixed(1)} pt${!r.header && headers.length ? ` más ${headerHeight.toFixed(1)} pt de encabezado` : ""}) supera el alto útil de página (${pageCapacity.toFixed(1)} pt). Solo se pueden dividir filas compuestas por párrafos de texto y tablas anidadas cuyas filas sean fragmentables; imágenes, gráficos, cuadros y alturas mínimas explícitas siguen siendo indivisibles. Se cancela la conversión para evitar recortar contenido.`);
            }
            for (let fragmentIndex = 0; fragmentIndex < fragments.length; fragmentIndex++) {
                const fragment = fragments[fragmentIndex];
                let forceTop = false;
                if (doc.y + fragment.h > doc.bottomLimit && doc.y > m.top + 0.5) {
                    doc.columnBreak();
                    for (const hr of headers)
                        drawAt(hr);
                    forceTop = true;
                }
                else if (fragmentIndex > 0) {
                    // Una continuación no debe quedarse en el espacio residual de la página.
                    doc.columnBreak();
                    for (const hr of headers)
                        drawAt(hr);
                    forceTop = true;
                }
                fragment.draw(doc.margins.left + T.off, doc.y, forceTop);
                doc.y += fragment.h;
            }
            continue;
        }
        if (doc.y + r.h > doc.bottomLimit && doc.y > m.top + 0.5) {
            doc.columnBreak();
            if (!repeatedHeader)
                for (const hr of headers)
                    drawAt(hr);
            // Si una combinación vertical continúa tras el salto, la celda de esta
            // página necesita un borde superior visible aunque OOXML lo suprima
            // dentro de la combinación en el flujo continuo.
            drawAt(r, true);
            continue;
        }
        drawAt(r);
    }
}
function drawHeaderFooter(doc, model, s, pageIndex, total, sectionFirstPage) {
    const sub = (spans) => spans.map((r) => ({ ...r, text: r.text.replace(/\uE000/g, String(pageIndex + 1)).replace(/\uE001/g, String(total)) }));
    // Usa la geometría de la sección a la que pertenece esta página.
    const w = doc.pageWidth - s.left - s.right;
    const L = s.left;
    const isFirstPage = s.titlePage === true && pageIndex === sectionFirstPage;
    const isEvenPage = model.evenAndOddHeaders === true && (pageIndex + 1) % 2 === 0;
    const useFirstHeader = isFirstPage && (s.headerFirstDefined === true || (s.headerFirstBlocks?.length ?? 0) > 0);
    const useEvenHeader = !useFirstHeader && isEvenPage && (s.headerEvenDefined === true || (s.headerEvenBlocks?.length ?? 0) > 0);
    const useFirstFooter = isFirstPage && (s.footerFirstDefined === true || (s.footerFirstBlocks?.length ?? 0) > 0);
    const useEvenFooter = !useFirstFooter && isEvenPage && (s.footerEvenDefined === true || (s.footerEvenBlocks?.length ?? 0) > 0);
    const header = useFirstHeader ? s.headerFirstBlocks ?? []
        : useEvenHeader ? s.headerEvenBlocks ?? []
            : s.headerBlocks ?? model.header;
    const footer = useFirstFooter ? s.footerFirstBlocks ?? []
        : useEvenFooter ? s.footerEvenBlocks ?? []
            : s.footerBlocks ?? model.footer;
    const imgSize = (b) => { const iw = Math.min(b.w || w, w); return { w: iw, h: b.w ? (b.h * iw) / b.w : 30 }; };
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
    }
    if (footer.length) {
        const prep = footer.map((b) => (b.t === "p" ? doc.prepareParagraph(sub(b.spans), b.st, w) : null));
        const h = footer.reduce((a, b, i) => a + (b.t === "p" ? prep[i].height : b.t === "img" ? imgSize(b).h : 0), 0);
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
        });
    }
}
function renderDocx(doc, model, opts = {}) {
    const s0 = model.sections[0];
    if (opts.continueDoc)
        doc.section({ ...sectOpts(s0), columns: s0.cols });
    else if (s0.cols)
        doc.setColumns(s0.cols.n, s0.cols.gap, s0.cols.widths, s0.cols.separator);
    const sectionStarts = [{ page: 0, index: 0 }];
    const hasSectionHeaders = model.sections.some((section) => section.headerBlocks?.length || section.footerBlocks?.length || section.headerFirstBlocks?.length || section.footerFirstBlocks?.length || section.headerEvenBlocks?.length || section.footerEvenBlocks?.length || section.headerFirstDefined || section.footerFirstDefined || section.headerEvenDefined || section.footerEvenDefined);
    const hasHeaderFooter = hasSectionHeaders || model.header.length > 0 || model.footer.length > 0;
    doc.setHeaderFooter(hasHeaderFooter ? (d, pi, total) => {
        let index = 0;
        for (const start of sectionStarts) {
            if (start.page > pi)
                break;
            index = start.index;
        }
        const start = [...sectionStarts].reverse().find((entry) => entry.index === index);
        drawHeaderFooter(d, model, model.sections[index] ?? s0, pi, total, start?.page ?? 0);
    } : null);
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
        switch (b.t) {
            case "p": {
                if (b.pageBreakBefore && doc.y > doc.margins.top + 0.5)
                    doc.pageBreak();
                if (b.st.keepNext) {
                    // OOXML keepNext forma cadenas: reservar el bloque contiguo completo,
                    // no solo dos líneas estimadas del párrafo actual. Una ruptura explícita
                    // pageBreakBefore en el siguiente párrafo termina la cadena.
                    let chainHeight = 0;
                    let previousAfter = 0;
                    let chainLength = 0;
                    for (let j = bi; j < model.blocks.length; j++) {
                        const next = model.blocks[j];
                        if (next.t !== "p" || (j > bi && next.pageBreakBefore))
                            break;
                        if (j === bi)
                            chainHeight += next.st.spaceBefore ?? 0;
                        else
                            chainHeight += Math.max(previousAfter, next.st.spaceBefore ?? 0);
                        chainHeight += doc.prepareParagraph(next.spans, next.st, doc.contentWidth).height;
                        previousAfter = next.st.spaceAfter ?? 0;
                        chainLength++;
                        if (!next.st.keepNext)
                            break;
                    }
                    const columnCapacity = doc.bottomLimit - doc.margins.top;
                    if (chainLength > 1 && chainHeight <= columnCapacity)
                        doc.ensureRoom(chainHeight);
                }
                const following = model.blocks[bi + 1];
                // Un salto de página explícito del párrafo siguiente prevalece sobre
                // keepNext: no se debe empujar el párrafo actual a una página extra.
                const keepNextSuperseded = following?.t === "p" && following.pageBreakBefore;
                doc.paragraph(b.spans, keepNextSuperseded ? { ...b.st, keepNext: false } : b.st);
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
                    const previous = model.sections[b.index - 1] ?? s0;
                    const geometryKeys = ["w", "h", "top", "right", "bottom", "left", "header", "footer"];
                    const geometryChanged = geometryKeys.some((key) => {
                        const a = previous[key], z = next[key];
                        return typeof a === "number" && typeof z === "number" && Math.abs(a - z) > 0.01;
                    }) || previous.landscape !== next.landscape;
                    const previousCols = previous.cols;
                    const nextCols = next.cols;
                    const columnsChanged = !!previousCols !== !!nextCols || (!!previousCols && !!nextCols &&
                        (previousCols.n !== nextCols.n || previousCols.gap !== nextCols.gap ||
                            previousCols.separator !== nextCols.separator ||
                            JSON.stringify(previousCols.widths ?? null) !== JSON.stringify(nextCols.widths ?? null)));
                    if (geometryChanged || columnsChanged) {
                        model.warnings.push("La sección DOCX " + (b.index + 1) + " usa nextColumn pero cambia la geometría o la distribución de columnas; se inicia una página nueva para aplicar la configuración sin alterar columnas ya ocupadas.");
                        doc.section({ ...sectOpts(next), columns: next.cols });
                        sectionStarts.push({ page: doc.pageCount - 1, index: b.index });
                    }
                    else {
                        // No reiniciar setColumns aquí: eso iniciaría una distribución nueva
                        // debajo de la columna más profunda, en vez de ocupar la siguiente.
                        // El encabezado/pie es una propiedad de la página física, no de cada
                        // columna: si la sección empieza en otra columna de la página actual,
                        // la cabecera de esa página sigue perteneciendo a la sección anterior.
                        // Si el salto de columna cae al final de la última columna, addPage()
                        // ya habrá creado la página donde sí debe aplicarse la nueva sección.
                        const pageBeforeColumnBreak = doc.pageCount;
                        doc.columnBreak();
                        const sectionHeaderPage = doc.pageCount > pageBeforeColumnBreak
                            ? doc.pageCount - 1
                            : doc.pageCount;
                        sectionStarts.push({ page: sectionHeaderPage, index: b.index });
                    }
                }
                else if (next && next.type !== "continuous") {
                    const nextPageNumber = doc.pageCount + 1;
                    const wantsEven = next.type === "evenPage";
                    const wantsOdd = next.type === "oddPage";
                    if ((wantsEven && nextPageNumber % 2 !== 0) || (wantsOdd && nextPageNumber % 2 !== 1))
                        doc.pageBreak();
                    doc.section({ ...sectOpts(next), columns: next.cols, reuseEmptyPage: model.blocks[bi - 1]?.t === "pb" });
                    sectionStarts.push({ page: doc.pageCount - 1, index: b.index });
                }
                else if (next) {
                    const previous = model.sections[b.index - 1] ?? s0;
                    const geometryKeys = ["w", "h", "top", "right", "bottom", "left", "header", "footer"];
                    const geometryChanged = geometryKeys.some((key) => {
                        const a = previous[key], z = next[key];
                        return typeof a === "number" && typeof z === "number" && Math.abs(a - z) > 0.01;
                    }) || previous.landscape !== next.landscape;
                    if (geometryChanged) {
                        // Una sección continua comparte la página física. Si cambia su geometría,
                        // no se puede representar fielmente en una única página PDF; se promueve
                        // a una sección de página nueva y se deja constancia al consumidor.
                        model.warnings.push("La sección DOCX " + (b.index + 1) + " está marcada como continua pero cambia el tamaño, los márgenes o la posición de encabezado/pie; se inicia una página nueva para evitar una geometría de página incorrecta.");
                        doc.section({ ...sectOpts(next), columns: next.cols });
                        sectionStarts.push({ page: doc.pageCount - 1, index: b.index });
                    }
                    else {
                        doc.setColumns(next.cols?.n ?? 1, next.cols?.gap, next.cols?.widths, next.cols?.separator);
                        // Una sección continuous que empieza después de un pageBreak explícito
                        // pertenece a la página recién creada. En cambio, si empieza a mitad
                        // de página o en otra columna, su cabecera empieza en la página siguiente.
                        sectionStarts.push({ page: doc.isAtPageStart ? doc.pageCount - 1 : doc.pageCount, index: b.index });
                    }
                }
                break;
            }
        }
    }
}
/** Convierte un .docx a un PdfDocument (usa tamaño de página y márgenes del documento). */
function convertDocx(data, options = {}, zipOptions = {}) {
    const model = readDocx(data, zipOptions);
    const s0 = model.sections[0];
    const doc = new document_js_1.PdfDocument({ ...options, ...sectOpts(s0), title: options.title ?? model.title, author: options.author ?? model.author, landscape: s0.landscape });
    renderDocx(doc, model);
    return { doc, warnings: model.warnings };
}
/** Añade un .docx a un documento existente (para unir varios archivos). */
function appendDocx(doc, data, zipOptions = {}) {
    const model = readDocx(data, zipOptions);
    renderDocx(doc, model, { continueDoc: true });
    return model.warnings;
}
