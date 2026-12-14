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
const tw = (v) => (v === undefined || v === "" || isNaN(Number(v)) ? undefined : Number(v) / 20);
const num = (v) => (v === undefined || isNaN(Number(v)) ? undefined : Number(v));
const tog = (n) => {
    if (!n)
        return undefined;
    const v = (0, xml_js_1.attr)(n, "w:val");
    return !(v === "0" || v === "false" || v === "off" || v === "none");
};
const EMU = 12700;
function safeExternalUri(target) {
    if (target.length > 2048 || /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(target))
        return undefined;
    try {
        const uri = new URL(target);
        if (!["http:", "https:", "mailto:"].includes(uri.protocol) || uri.username || uri.password
            || /[\u0000-\u0020\u007f]/.test(target))
            return undefined;
        return uri.href;
    }
    catch {
        return undefined;
    }
}
function hyperlinkFieldTarget(instruction) {
    const match = /^HYPERLINK\s+(?:"((?:[^"]|"")*)"|(\S+))/i.exec(instruction.trim());
    const raw = match?.[1]?.replace(/""/g, '"') ?? match?.[2];
    return raw ? safeExternalUri(raw) : undefined;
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
    const ol = num((0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:outlineLvl"), "w:val"));
    if (ol !== undefined && Number.isInteger(ol) && ol >= 0 && ol <= 9)
        p.outlineLevel = ol === 9 ? -1 : ol;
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
    const map = { "w:top": "top", "w:left": "left", "w:start": "start", "w:bottom": "bottom", "w:right": "right", "w:end": "end", "w:insideH": "insideH", "w:insideV": "insideV", "w:tl2br": "tl2br", "w:tr2bl": "tr2bl" };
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
    externalRels = new Map();
    theme = new Map();
    themeFonts = {};
    warnings = [];
    warned = new Set();
    sections = [];
    secIndex = 0;
    cellP = {};
    cellR = {};
    defaultTab = 0;
    headingSeq = 0;
    reservedBookmarkNames = new Set();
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
    /** Márgenes OOXML de celda; los lados ausentes heredan el nivel inferior. */
    parseCellMargins(node) {
        if (!node)
            return undefined;
        const read = (side) => {
            const edge = (0, xml_js_1.kid)(node, "w:" + side);
            if (!edge)
                return undefined;
            const type = (0, xml_js_1.attr)(edge, "w:type") ?? "dxa";
            if (type === "nil")
                return 0;
            const raw = num((0, xml_js_1.attr)(edge, "w:w"));
            if (type !== "dxa" || raw === undefined || !Number.isSafeInteger(raw) || raw < 0 || raw > 31680) {
                this.warn("w:tcMar contiene un margen o una unidad no válida; se usa el margen heredado para ese lado");
                return undefined;
            }
            return raw / 20;
        };
        const result = {};
        for (const side of ["top", "right", "bottom", "left", "start", "end"]) {
            const value = read(side);
            if (value !== undefined)
                result[side] = value;
        }
        return result;
    }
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
                const tcPr = (0, xml_js_1.kid)(c, "w:tcPr");
                const sh = (0, xml_js_1.attr)((0, xml_js_1.kid)(tcPr, "w:shd"), "w:fill");
                cond[(0, xml_js_1.attr)(c, "w:type") ?? ""] = {
                    r: parseRPr((0, xml_js_1.kid)(c, "w:rPr")), p: parsePPr((0, xml_js_1.kid)(c, "w:pPr")),
                    fill: sh && sh !== "auto" ? "#" + sh : undefined,
                    borders: parseBorders((0, xml_js_1.kid)(tcPr, "w:tcBorders")),
                    valign: (0, xml_js_1.attr)((0, xml_js_1.kid)(tcPr, "w:vAlign"), "w:val"),
                    margins: this.parseCellMargins((0, xml_js_1.kid)(tcPr, "w:tcMar")),
                };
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
        const external = new Map();
        const seen = new Set();
        const ambiguous = new Set();
        const slash = part.lastIndexOf("/");
        const xml = this.zip.text(`${part.slice(0, slash)}/_rels/${part.slice(slash + 1)}.rels`);
        if (!xml) {
            this.externalRels = external;
            return m;
        }
        for (const r of (0, xml_js_1.kids)((0, xml_js_1.parseXml)(xml), "Relationship")) {
            const id = (0, xml_js_1.attr)(r, "Id"), target = (0, xml_js_1.attr)(r, "Target");
            if (!id)
                continue;
            // Relationship IDs must be unique in an OPC relationships part. Never let
            // a later duplicate silently replace an earlier target in the lookup map.
            if (seen.has(id)) {
                m.delete(id);
                external.delete(id);
                ambiguous.add(id);
                this.warn(`Relación DOCX ignorada por tener un identificador duplicado: ${id}`);
                continue;
            }
            seen.add(id);
            const targetMode = (0, xml_js_1.attr)(r, "TargetMode");
            if (targetMode !== undefined && targetMode !== "Internal" && targetMode !== "External") {
                this.warn(`Relación DOCX ignorada por tener TargetMode no válido: ${id}`);
                continue;
            }
            if (ambiguous.has(id) || !target)
                continue;
            if (targetMode === "External") {
                const type = (0, xml_js_1.attr)(r, "Type") ?? "";
                if (type.endsWith("/hyperlink")) {
                    const normalized = safeExternalUri(target);
                    if (normalized)
                        external.set(id, normalized);
                    else
                        this.warn(`Hipervínculo DOCX externo ignorado por tener un destino no seguro: ${id}`);
                }
                continue;
            }
            // OPC relationship targets are URI references relative to the owning part.
            // Resolve dot segments and decode each URI path segment before ZIP lookup.
            if (target.includes("\\") || target.includes("?") || target.includes("#") || target.startsWith("//") || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)) {
                this.warn(`Relación DOCX ignorada por tener una ruta no válida: ${id}`);
                continue;
            }
            const segments = target.startsWith("/") ? [] : part.slice(0, slash).split("/").filter(Boolean);
            let valid = true;
            for (const raw of target.split("/")) {
                if (!raw)
                    continue;
                let segment;
                try {
                    segment = decodeURIComponent(raw);
                }
                catch {
                    valid = false;
                    break;
                }
                if (!segment || segment === ".")
                    continue;
                if (segment === "..") {
                    if (!segments.length) {
                        valid = false;
                        break;
                    }
                    segments.pop();
                }
                else if (segment.includes("/") || segment.includes("\\") || /[\u0000-\u001f\u007f]/.test(segment)) {
                    valid = false;
                    break;
                }
                else
                    segments.push(segment);
            }
            if (!valid || !segments.length) {
                this.warn(`Relación DOCX ignorada por salir del paquete o tener una ruta inválida: ${id}`);
                continue;
            }
            m.set(id, segments.join("/"));
        }
        this.externalRels = external;
        return m;
    }
    parseSect(n) {
        const sz = (0, xml_js_1.kid)(n, "w:pgSz"), mg = (0, xml_js_1.kid)(n, "w:pgMar");
        const pick = (name, variant) => {
            const r = (0, xml_js_1.kids)(n, name).find((x) => ((0, xml_js_1.attr)(x, "w:type") ?? "default") === variant);
            return r ? (0, xml_js_1.attr)(r, "r:id") : undefined;
        };
        return {
            w: tw((0, xml_js_1.attr)(sz, "w:w")) ?? 595.3, h: tw((0, xml_js_1.attr)(sz, "w:h")) ?? 841.9,
            top: Math.abs(tw((0, xml_js_1.attr)(mg, "w:top")) ?? 72), right: tw((0, xml_js_1.attr)(mg, "w:right")) ?? 72, bottom: Math.abs(tw((0, xml_js_1.attr)(mg, "w:bottom")) ?? 72), left: tw((0, xml_js_1.attr)(mg, "w:left")) ?? 72,
            header: tw((0, xml_js_1.attr)(mg, "w:header")) ?? 36, footer: tw((0, xml_js_1.attr)(mg, "w:footer")) ?? 36,
            cols: (() => {
                const node = (0, xml_js_1.kid)(n, "w:cols");
                const count = num((0, xml_js_1.attr)(node, "w:num")) ?? 1;
                if (count <= 1)
                    return undefined;
                const defaultGap = (num((0, xml_js_1.attr)(node, "w:space")) ?? 720) / 20;
                const children = node ? (0, xml_js_1.elems)(node).filter((child) => child.name === "w:col") : [];
                const unequal = ["0", "false", "off", "no"].includes(((0, xml_js_1.attr)(node, "w:equalWidth") ?? "").toLowerCase());
                if (unequal && children.length === count) {
                    const widths = children.map((child) => tw((0, xml_js_1.attr)(child, "w:w")) ?? Number.NaN);
                    const gaps = children.slice(0, -1).map((child) => tw((0, xml_js_1.attr)(child, "w:space")) ?? defaultGap);
                    const usable = (tw((0, xml_js_1.attr)(sz, "w:w")) ?? 595.3) - (tw((0, xml_js_1.attr)(mg, "w:left")) ?? 72) - (tw((0, xml_js_1.attr)(mg, "w:right")) ?? 72);
                    const used = widths.reduce((sum, width) => sum + width, 0) + gaps.reduce((sum, gap) => sum + gap, 0);
                    if (widths.every((width) => Number.isFinite(width) && width > 0) && gaps.every((gap) => Number.isFinite(gap) && gap >= 0) && used <= usable + 0.01) {
                        return { n: count, gap: defaultGap, widths, gaps };
                    }
                    this.warn("Los anchos explícitos de w:cols son inválidos o exceden el ancho imprimible; se usarán columnas uniformes.");
                }
                else if (unequal) {
                    this.warn("w:cols declara anchos desiguales, pero no contiene una definición w:col completa; se usarán columnas uniformes.");
                }
                return { n: count, gap: defaultGap };
            })(),
            headerRef: pick("w:headerReference", "default"), footerRef: pick("w:footerReference", "default"),
            headerFirstRef: pick("w:headerReference", "first"), footerFirstRef: pick("w:footerReference", "first"),
            headerEvenRef: pick("w:headerReference", "even"), footerEvenRef: pick("w:footerReference", "even"),
            titlePg: !!(0, xml_js_1.kid)(n, "w:titlePg"),
            pageNumStart: (() => {
                const raw = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:pgNumType"), "w:start");
                if (raw === undefined)
                    return undefined;
                const value = Number(raw);
                if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 0 || value > 32767) {
                    this.warn("Numeración de página DOCX ignorada: w:start debe estar entre 0 y 32767.");
                    return undefined;
                }
                return value;
            })(),
            pageNumFmt: (() => {
                const raw = (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:pgNumType"), "w:fmt");
                if (raw === undefined)
                    return undefined;
                if (["decimal", "decimalZero", "upperRoman", "lowerRoman", "upperLetter", "lowerLetter"].includes(raw))
                    return raw;
                this.warn("Formato de numeración de página DOCX no soportado; se usará decimal.");
                return undefined;
            })(),
            type: (0, xml_js_1.attr)((0, xml_js_1.kid)(n, "w:type"), "w:val"),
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
        let pendingAnchor;
        const makeSpan = (text, rp, href, anchor) => {
            const bold = !!rp.b, ital = !!rp.i;
            const font = bold && ital ? "bolditalic" : bold ? "bold" : ital ? "italic" : "regular";
            const base = rp.sz ?? 11;
            const sup = rp.vert === "superscript", sub = rp.vert === "subscript";
            const hasCjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text);
            const lang = hasCjk && rp.eastAsia ? rp.eastAsia : rp.lang;
            const col = rp.color && rp.color !== "auto" ? "#" + rp.color : "#000000";
            return { family: this.themeFont(rp.tAscii) ?? rp.fAscii ?? rp.fHAnsi, familyEa: this.themeFont(rp.tEa) ?? rp.fEa, familyCs: this.themeFont(rp.tCs) ?? rp.fCs, bg: rp.bg, text: rp.caps ? text.toUpperCase() : text, font, size: sup || sub ? base * 0.65 : base, color: col, underline: rp.u, strike: rp.strike, shift: sup ? base * 0.35 : sub ? -base * 0.15 : undefined, lang, href, anchor };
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
                const bd = pp.pBdr, visual = resolveTableBorders(bd, !!pp.bidi);
                st.border = { top: bd.top, left: visual.left, bottom: bd.bottom, right: visual.right };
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
        const addRun = (r, inHyperlink = false, href) => {
            const rpr = (0, xml_js_1.kid)(r, "w:rPr");
            const rs = (0, xml_js_1.attr)((0, xml_js_1.kid)(rpr, "w:rStyle"), "w:val");
            // Word aplica el estilo Hyperlink (azul y subrayado) por defecto; el formato
            // explícito del run sigue teniendo prioridad sobre este estilo implícito.
            const rp = merge(baseR, ...this.chain(rs).map((s) => s.r), inHyperlink ? { color: "0563C1", u: true } : {}, parseRPr(rpr));
            let text = "";
            const flush = () => {
                if (!text)
                    return;
                const f = fields[fields.length - 1];
                if (f && (f.phase === "instr" || f.token)) {
                    text = "";
                    return;
                }
                if (!rp.vanish) {
                    spans.push(makeSpan(text, rp, href ?? f?.href, pendingAnchor));
                    pendingAnchor = undefined;
                }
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
                                if (!f.token && t.startsWith("HYPERLINK")) {
                                    const local = /\\l\s+"([^"]+)"/i.exec(f.instr)?.[1];
                                    f.href = local && /^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(local) ? `#${local}` : hyperlinkFieldTarget(f.instr);
                                    if (!f.href)
                                        this.warn("Campo HYPERLINK DOCX ignorado por tener un destino externo o interno no seguro o no compatible.");
                                }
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
        const walk = (n, inHyperlink = false, href) => {
            for (const c of (0, xml_js_1.elems)(n)) {
                if (c.name === "w:r")
                    addRun(c, inHyperlink, href);
                else if (c.name === "w:bookmarkStart") {
                    const name = (0, xml_js_1.attr)(c, "w:name");
                    if (name && /^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(name))
                        pendingAnchor = name;
                    else
                        this.warn("Marcador DOCX ignorado por tener un nombre no válido para destino PDF.");
                }
                else if (c.name === "w:bookmarkEnd") { /* el límite final no requiere salida PDF */ }
                else if (c.name === "w:hyperlink") {
                    const rid = (0, xml_js_1.attr)(c, "r:id");
                    const target = rid ? this.externalRels.get(rid) : undefined;
                    const anchor = (0, xml_js_1.attr)(c, "w:anchor");
                    const internal = anchor && /^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(anchor) ? `#${anchor}` : undefined;
                    if (!target && !internal)
                        this.warn("Hipervínculo DOCX interno o sin relación externa segura conservado como texto azul subrayado, sin destino PDF.");
                    walk(c, true, target ?? internal);
                }
                else if (c.name === "w:fldSimple") {
                    const t = ((0, xml_js_1.attr)(c, "w:instr") ?? "").trim().toUpperCase();
                    const tok = t.startsWith("NUMPAGES") ? "\uE001" : t.startsWith("PAGE") ? "\uE000" : null;
                    if (tok)
                        spans.push(makeSpan(tok, baseR));
                    else
                        walk(c);
                }
                else if (["w:ins", "w:smartTag", "w:sdt", "w:sdtContent", "w:customXml"].includes(c.name))
                    walk(c, inHyperlink, href);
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
            const styleHeading = /^(?:heading)([1-9])$/i.exec(styleId ?? "");
            const outlineLevel = pp.outlineLevel !== undefined ? pp.outlineLevel : styleHeading ? Number(styleHeading[1]) - 1 : -1;
            const headingTitle = spans.map((span) => span.text).join("").replace(/[\uE000\uE001]/g, "").replace(/\s+/g, " ").trim();
            let outline;
            if (outlineLevel >= 0 && outlineLevel <= 8 && headingTitle) {
                const existing = spans.find((span) => !!span.anchor)?.anchor;
                let destination = existing;
                if (!destination) {
                    do {
                        destination = `__docx_heading_${++this.headingSeq}`;
                    } while (this.reservedBookmarkNames.has(destination));
                    this.reservedBookmarkNames.add(destination);
                    const target = spans.find((span) => span.text.length > 0) ?? spans[0];
                    target.anchor = destination;
                }
                outline = { title: headingTitle.slice(0, 512), level: outlineLevel + 1, destination };
            }
            out.push({ t: "p", spans, st, pageBreakBefore: !!pp.pageBreakBefore, styleKey: styleId ?? "", ctx: !!pp.ctx, outline });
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
        const rawWrapSide = (0, xml_js_1.attr)(wrapEl, "wrapText") ?? "bothSides";
        const wrapSide = rawWrapSide === "left" ? "left" : rawWrapSide === "right" ? "right" : rawWrapSide === "largest" ? "largest" : "both";
        if (!["bothSides", "left", "right", "largest"].includes(rawWrapSide))
            this.warn(`wp:wrapText "${rawWrapSide}" no reconocido; se usa bothSides`);
        let wrap;
        if (!wrapEl || wrapEl.name === "wp:wrapNone")
            wrap = "none";
        else if (wrapEl.name === "wp:wrapTopAndBottom")
            wrap = "topbottom";
        else if (wrapEl.name === "wp:wrapSquare")
            wrap = "square";
        else if (wrapEl.name === "wp:wrapTight" || wrapEl.name === "wp:wrapThrough")
            wrap = "square";
        else {
            this.warn(`El ajuste de imagen ${wrapEl.name.replace("wp:", "")} no está implementado; se aproxima mediante ajuste rectangular`);
            wrap = "square";
        }
        let polygon;
        if (wrapEl && (wrapEl.name === "wp:wrapTight" || wrapEl.name === "wp:wrapThrough")) {
            const poly = (0, xml_js_1.kid)(wrapEl, "wp:wrapPolygon");
            const start = (0, xml_js_1.kid)(poly, "wp:start");
            const rawPoints = [
                ...(start ? [start] : []),
                ...(0, xml_js_1.kids)(poly, "wp:lineTo"),
            ].map((point) => ({ x: num((0, xml_js_1.attr)(point, "x")), y: num((0, xml_js_1.attr)(point, "y")) }));
            if (rawPoints.length >= 3 && rawPoints.every((point) => point.x !== undefined && point.y !== undefined && Number.isFinite(point.x) && Number.isFinite(point.y)
                && point.x >= 0 && point.x <= 21600 && point.y >= 0 && point.y <= 21600)) {
                polygon = rawPoints.map((point) => ({ x: point.x / 21600, y: point.y / 21600 }));
            }
            else if (wrapEl) {
                this.warn(`${wrapEl.name.replace("wp:", "")} no contiene un wrapPolygon válido; se usa exclusión rectangular`);
            }
        }
        const d = (k) => (num((0, xml_js_1.attr)(anchor, k)) ?? 0) / EMU;
        const simpleEnabled = /^(?:1|true|on)$/i.test((0, xml_js_1.attr)(anchor, "simplePos") ?? "");
        const simpleNode = (0, xml_js_1.kid)(anchor, "wp:simplePos");
        let simplePos;
        if (simpleEnabled) {
            const sx = num((0, xml_js_1.attr)(simpleNode, "x")), sy = num((0, xml_js_1.attr)(simpleNode, "y"));
            if (sx !== undefined && sy !== undefined && Number.isFinite(sx) && Number.isFinite(sy) && sx >= 0 && sy >= 0) {
                simplePos = { x: sx / EMU, y: sy / EMU };
            }
            else
                this.warn("wp:anchor usa simplePos pero sus coordenadas x/y no son válidas; se usa positionH/positionV");
        }
        const rawRelH = (0, xml_js_1.attr)(ph, "relativeFrom") ?? "column";
        const rawRelV = (0, xml_js_1.attr)(pv, "relativeFrom") ?? "paragraph";
        const validH = new Set(["page", "margin", "column", "character", "leftMargin", "rightMargin", "insideMargin", "outsideMargin"]);
        const validV = new Set(["page", "margin", "paragraph", "line", "topMargin", "bottomMargin", "insideMargin", "outsideMargin"]);
        let relH = rawRelH, relV = rawRelV;
        if (!validH.has(rawRelH)) {
            this.warn(`relativeFrom horizontal "${rawRelH}" no reconocido; se usa column`);
            relH = "column";
        }
        if (rawRelH === "character") {
            this.warn("relativeFrom horizontal character no está implementado; se aproxima respecto a column");
            relH = "column";
        }
        if (rawRelH === "insideMargin" || rawRelH === "outsideMargin")
            this.warn(`relativeFrom horizontal ${rawRelH} se aproxima al margen físico; no se resuelven márgenes espejo por página`);
        if (!validV.has(rawRelV)) {
            this.warn(`relativeFrom vertical "${rawRelV}" no reconocido; se usa paragraph`);
            relV = "paragraph";
        }
        if ((0, xml_js_1.attr)(anchor, "allowOverlap") !== undefined && /^(?:0|false|off)$/i.test((0, xml_js_1.attr)(anchor, "allowOverlap")))
            this.warn("wp:anchor allowOverlap=false no está implementado; el motor no impide colisiones entre objetos");
        if ((0, xml_js_1.attr)(anchor, "layoutInCell") !== undefined && /^(?:0|false|off)$/i.test((0, xml_js_1.attr)(anchor, "layoutInCell")))
            this.warn("wp:anchor layoutInCell=false no está implementado; no se permite que el objeto escape del contexto de celda");
        return {
            relH, alignH: al(ph), offH: emu((0, xml_js_1.kid)(ph, "wp:posOffset")),
            relV, alignV: al(pv), offV: emu((0, xml_js_1.kid)(pv, "wp:posOffset")),
            simplePos, wrap, polygon, wrapSide, behind: /^(?:1|true|on)$/i.test((0, xml_js_1.attr)(anchor, "behindDoc") ?? ""), dist: { t: d("distT"), b: d("distB"), l: d("distL"), r: d("distR") },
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
        const bidiVisual = !!tog((0, xml_js_1.kid)(pr, "w:bidiVisual"));
        const tableMargin = (side) => {
            const logical = side === "left" ? (bidiVisual ? "end" : "start")
                : side === "right" ? (bidiVisual ? "start" : "end") : undefined;
            const node = (0, xml_js_1.kid)(mar, "w:" + side) ?? (logical ? (0, xml_js_1.kid)(mar, "w:" + logical) : undefined);
            if (!node)
                return side === "left" || side === "right" ? 5.4 : 0;
            const type = (0, xml_js_1.attr)(node, "w:type") ?? "dxa";
            if (type === "nil")
                return 0;
            const raw = num((0, xml_js_1.attr)(node, "w:w"));
            if (type !== "dxa" || raw === undefined || !Number.isSafeInteger(raw) || raw < 0 || raw > 31680) {
                this.warn("w:tblCellMar contiene un margen o una unidad no válida; se usa el margen predeterminado para ese lado");
                return side === "left" || side === "right" ? 5.4 : 0;
            }
            return raw / 20;
        };
        const cellMargins = {
            top: tableMargin("top"), right: tableMargin("right"),
            bottom: tableMargin("bottom"), left: tableMargin("left"),
        };
        const indNode = (0, xml_js_1.kid)(pr, "w:tblInd");
        const indValue = num((0, xml_js_1.attr)(indNode, "w:w"));
        const indType = (0, xml_js_1.attr)(indNode, "w:type") ?? "dxa";
        let indent;
        if (indNode) {
            if (indType === "dxa" && indValue !== undefined && Number.isSafeInteger(indValue) && indValue >= 0 && indValue <= 31680)
                indent = indValue / 20;
            else
                this.warn("w:tblInd contiene una unidad o un valor no compatible; se ignora la sangría de tabla");
        }
        const fp = (0, xml_js_1.kid)(pr, "w:tblpPr");
        const fspec = fp ? {
            relH: { text: "column", margin: "margin", page: "page" }[(0, xml_js_1.attr)(fp, "w:horzAnchor") ?? "text"] ?? "column",
            alignH: (0, xml_js_1.attr)(fp, "w:tblpXSpec"), offH: tw((0, xml_js_1.attr)(fp, "w:tblpX")) ?? 0,
            relV: { text: "paragraph", margin: "margin", page: "page" }[(0, xml_js_1.attr)(fp, "w:vertAnchor") ?? "text"] ?? "paragraph",
            alignV: (0, xml_js_1.attr)(fp, "w:tblpYSpec") === "inline" ? undefined : (0, xml_js_1.attr)(fp, "w:tblpYSpec"), offV: tw((0, xml_js_1.attr)(fp, "w:tblpY")) ?? 0,
            wrap: "square", wrapSide: "both", behind: false,
            dist: { t: tw((0, xml_js_1.attr)(fp, "w:topFromText")) ?? 0, b: tw((0, xml_js_1.attr)(fp, "w:bottomFromText")) ?? 0, l: tw((0, xml_js_1.attr)(fp, "w:leftFromText")) ?? 0, r: tw((0, xml_js_1.attr)(fp, "w:rightFromText")) ?? 0 },
        } : undefined;
        const tbl = { float: fspec, indent, cols, rows: [], borders, jc: (0, xml_js_1.attr)((0, xml_js_1.kid)(pr, "w:jc"), "w:val"), cellMargins, bidiVisual };
        const look = (0, xml_js_1.kid)(pr, "w:tblLook");
        const rawLook = (0, xml_js_1.attr)(look, "w:val");
        const lv = rawLook === undefined ? 0x04a0
            : /^[0-9a-f]{1,4}$/i.test(rawLook) ? Number.parseInt(rawLook, 16)
                : (this.warn("w:tblLook contiene una máscara hexadecimal no válida; se ignora la máscara y solo se usan los indicadores explícitos disponibles"), 0x0600);
        const lookFlag = (name, bit) => {
            const value = (0, xml_js_1.attr)(look, "w:" + name);
            if (value !== undefined)
                return value !== "0" && value !== "false" && value !== "off";
            return (lv & bit) !== 0;
        };
        const firstRow = lookFlag("firstRow", 0x20);
        const lastRow = lookFlag("lastRow", 0x40);
        const banded = !lookFlag("noHBand", 0x200);
        const firstColumn = lookFlag("firstColumn", 0x80);
        const lastColumn = lookFlag("lastColumn", 0x100);
        const bandedColumns = !lookFlag("noVBand", 0x400);
        // Las condiciones de cada estilo se fusionan por tipo
        const condMerged = {};
        for (const s of chain)
            for (const [k, v] of Object.entries(s.cond))
                condMerged[k] = {
                    r: merge(condMerged[k]?.r ?? {}, v.r), p: merge(condMerged[k]?.p ?? {}, v.p),
                    fill: v.fill ?? condMerged[k]?.fill,
                    borders: merge(condMerged[k]?.borders ?? {}, v.borders ?? {}),
                    valign: v.valign ?? condMerged[k]?.valign,
                    margins: merge(condMerged[k]?.margins ?? {}, v.margins ?? {}),
                };
        const styleFill = [...chain].reverse().find((s) => s.fill)?.fill;
        const savedP = this.cellP, savedR = this.cellR;
        const baseP = merge(...chain.map((x) => x.p)), baseR = merge(...chain.map((x) => x.r));
        const tableRows = (0, xml_js_1.kids)(t, "w:tr");
        // Los estilos de última columna se determinan contra la cuadrícula completa,
        // no contra la cantidad de celdas de cada fila (que puede ser irregular).
        const inferredGridColumns = Math.max(1, ...tableRows.map((tr) => {
            const trp = (0, xml_js_1.kid)(tr, "w:trPr");
            const rawBefore = num((0, xml_js_1.attr)((0, xml_js_1.kid)(trp, "w:gridBefore"), "w:val"));
            const rawAfter = num((0, xml_js_1.attr)((0, xml_js_1.kid)(trp, "w:gridAfter"), "w:val"));
            const before = rawBefore !== undefined && Number.isSafeInteger(rawBefore) && rawBefore >= 0 && rawBefore <= 256 ? rawBefore : 0;
            const after = rawAfter !== undefined && Number.isSafeInteger(rawAfter) && rawAfter >= 0 && rawAfter <= 256 ? rawAfter : 0;
            const count = (0, xml_js_1.kids)(tr, "w:tc").reduce((sum, tc) => {
                const raw = num((0, xml_js_1.attr)((0, xml_js_1.kid)((0, xml_js_1.kid)(tc, "w:tcPr"), "w:gridSpan"), "w:val")) ?? 1;
                return sum + (Number.isSafeInteger(raw) && raw >= 1 && raw <= 256 ? raw : 1);
            }, 0);
            return Math.min(256, before + count + after);
        }));
        const gridColumnCount = Math.max(cols.length, inferredGridColumns);
        let rowIdx = 0;
        let headerSequenceEnded = false;
        for (const tr of tableRows) {
            const trp = (0, xml_js_1.kid)(tr, "w:trPr");
            const cantSplitNode = (0, xml_js_1.kid)(trp, "w:cantSplit");
            const cantSplit = !!cantSplitNode && tog(cantSplitNode);
            const headerNode = (0, xml_js_1.kid)(trp, "w:tblHeader");
            const declaresHeader = tog(headerNode) === true;
            if (!declaresHeader)
                headerSequenceEnded = true;
            else if (headerSequenceEnded)
                this.warn("w:tblHeader aparece después de una fila no encabezado; Word solo repite el bloque contiguo de encabezados al inicio de la tabla");
            const header = declaresHeader && !headerSequenceEnded;
            const rh = (0, xml_js_1.kid)(trp, "w:trHeight");
            const rawHeight = rh ? tw((0, xml_js_1.attr)(rh, "w:val")) : undefined;
            const heightRule = (0, xml_js_1.attr)(rh, "w:hRule") ?? "atLeast";
            const validHeight = rawHeight !== undefined && Number.isFinite(rawHeight) && rawHeight >= 0;
            if (rh && !validHeight)
                this.warn("w:trHeight contiene una altura no válida; se ignora");
            if (rh && heightRule !== "atLeast" && heightRule !== "exact" && heightRule !== "auto")
                this.warn("w:trHeight usa una regla no compatible (" + heightRule + "); se interpreta como atLeast");
            const minH = validHeight && heightRule !== "exact" && heightRule !== "auto" ? rawHeight : undefined;
            const exactH = validHeight && heightRule === "exact" ? rawHeight : undefined;
            const dataIdx = rowIdx - (firstRow ? 1 : 0);
            const isLastRow = rowIdx === tableRows.length - 1;
            const cf = firstRow && rowIdx === 0 ? condMerged["firstRow"]
                : lastRow && isLastRow ? condMerged["lastRow"]
                    : banded && dataIdx >= 0 ? condMerged[dataIdx % 2 === 0 ? "band1Horz" : "band2Horz"] : undefined;
            this.cellP = merge(baseP, cf?.p ?? {});
            this.cellR = merge(baseR, cf?.r ?? {});
            const cells = [];
            const gridBeforeNode = (0, xml_js_1.kid)(trp, "w:gridBefore");
            const gridAfterNode = (0, xml_js_1.kid)(trp, "w:gridAfter");
            const rawGridBefore = num((0, xml_js_1.attr)(gridBeforeNode, "w:val"));
            const rawGridAfter = num((0, xml_js_1.attr)(gridAfterNode, "w:val"));
            const validGridBefore = rawGridBefore !== undefined && Number.isSafeInteger(rawGridBefore) && rawGridBefore >= 0 && rawGridBefore <= 256;
            const validGridAfter = rawGridAfter !== undefined && Number.isSafeInteger(rawGridAfter) && rawGridAfter >= 0 && rawGridAfter <= 256;
            const gridBefore = validGridBefore ? rawGridBefore : 0;
            const gridAfter = validGridAfter ? rawGridAfter : 0;
            if (gridBeforeNode && !validGridBefore)
                this.warn("Valor w:gridBefore inválido; se ignora");
            if (gridAfterNode && !validGridAfter)
                this.warn("Valor w:gridAfter inválido; se ignora");
            const rowCells = (0, xml_js_1.kids)(tr, "w:tc");
            if (gridBefore > 0 && Number.isSafeInteger(gridBefore) && gridBefore <= 256) {
                cells.push({ span: gridBefore, vmerge: null, blocks: [] });
            }
            let columnIndex = gridBefore;
            for (const tc of rowCells) {
                const tp = (0, xml_js_1.kid)(tc, "w:tcPr");
                const spanNode = (0, xml_js_1.kid)(tp, "w:gridSpan");
                const rawSpan = spanNode ? num((0, xml_js_1.attr)(spanNode, "w:val")) : 1;
                const span = rawSpan !== undefined && Number.isSafeInteger(rawSpan) && rawSpan >= 1 && rawSpan <= 256
                    ? rawSpan
                    : 1;
                if (spanNode && span !== rawSpan)
                    this.warn("w:gridSpan contiene una extensión no válida; se usa una columna");
                const vm = (0, xml_js_1.kid)(tp, "w:vMerge");
                const mergeValue = (0, xml_js_1.attr)(vm, "w:val");
                let vmerge = null;
                if (vm) {
                    // OOXML ST_Merge admite restart y continue; si falta w:val,
                    // el valor predeterminado es continue. No interpretar cualquier
                    // cadena desconocida como una continuación válida.
                    if (mergeValue === undefined || mergeValue === "continue")
                        vmerge = "cont";
                    else if (mergeValue === "restart")
                        vmerge = "restart";
                    else
                        this.warn(`w:vMerge contiene el valor no válido "${mergeValue}"; se ignora la combinación vertical`);
                }
                const fill = (0, xml_js_1.attr)((0, xml_js_1.kid)(tp, "w:shd"), "w:fill");
                const own = fill && fill !== "auto" ? "#" + fill : undefined;
                const colCondName = firstColumn && columnIndex === 0 ? "firstColumn"
                    : lastColumn && columnIndex + span >= gridColumnCount ? "lastColumn"
                        : bandedColumns && columnIndex % 2 === 0 ? "band1Vert"
                            : bandedColumns ? "band2Vert" : "";
                const colCf = condMerged[colCondName];
                const isFirstCol = firstColumn && columnIndex === 0;
                const isLastCol = lastColumn && columnIndex + span >= gridColumnCount;
                const cornerName = rowIdx === 0 && firstRow && isFirstCol ? "nwCell"
                    : isLastRow && lastRow && isFirstCol ? "swCell"
                        : rowIdx === 0 && firstRow && isLastCol ? "neCell"
                            : isLastRow && lastRow && isLastCol ? "seCell" : "";
                const cornerCf = condMerged[cornerName];
                const savedCellP = this.cellP, savedCellR = this.cellR;
                this.cellP = merge(baseP, cf?.p ?? {}, colCf?.p ?? {}, cornerCf?.p ?? {});
                this.cellR = merge(baseR, cf?.r ?? {}, colCf?.r ?? {}, cornerCf?.r ?? {});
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
                const cm = (0, xml_js_1.kid)(tp, "w:tcMar");
                const conditionalMargins = merge(cf?.margins ?? {}, colCf?.margins ?? {}, cornerCf?.margins ?? {});
                const directMargins = this.parseCellMargins(cm);
                const mergedMargins = merge(conditionalMargins, directMargins ?? {});
                const hasMarginSpec = !!cm || !!cf?.margins || !!colCf?.margins || !!cornerCf?.margins;
                const margins = hasMarginSpec ? {
                    top: mergedMargins.top, right: mergedMargins.right,
                    bottom: mergedMargins.bottom, left: mergedMargins.left,
                    ...(mergedMargins.start !== undefined ? { start: mergedMargins.start } : {}),
                    ...(mergedMargins.end !== undefined ? { end: mergedMargins.end } : {}),
                } : undefined;
                const conditionalBorders = merge(cf?.borders ?? {}, colCf?.borders ?? {}, cornerCf?.borders ?? {});
                const directBorders = cb ? parseBorders(cb) : undefined;
                const borders = directBorders ? merge(conditionalBorders, directBorders) : Object.keys(conditionalBorders).length ? conditionalBorders : undefined;
                const rawVAlign = (0, xml_js_1.attr)((0, xml_js_1.kid)(tp, "w:vAlign"), "w:val") ?? cornerCf?.valign ?? colCf?.valign ?? cf?.valign;
                const valign = rawVAlign === undefined || ["top", "center", "bottom"].includes(rawVAlign) ? rawVAlign : undefined;
                if (rawVAlign !== undefined && valign === undefined) {
                    this.warn(`w:vAlign "${rawVAlign}" no es válido; se usa la alineación superior`);
                }
                cells.push({ span, vmerge, fill: own ?? cornerCf?.fill ?? colCf?.fill ?? cf?.fill ?? styleFill, blocks, borders, valign, margins });
                this.cellP = savedCellP;
                this.cellR = savedCellR;
                columnIndex += span;
            }
            if (gridAfter > 0 && Number.isSafeInteger(gridAfter) && gridAfter <= 256) {
                cells.push({ span: gridAfter, vmerge: null, blocks: [] });
            }
            tbl.rows.push({ header, minH, exactH, cantSplit, cells });
            rowIdx++;
        }
        // Una combinación vertical solo continúa en filas adyacentes y debe conservar
        // exactamente el mismo intervalo de cuadrícula (columna inicial + gridSpan).
        // Se reconstruye el conjunto activo en cada fila: una celda normal o ausente
        // termina la combinación y nunca se permite que reaparezca varias filas después.
        let activeMerges = new Map();
        for (const row of tbl.rows) {
            const nextMerges = new Map();
            let start = 0;
            for (const cell of row.cells) {
                const key = `${start}:${cell.span}`;
                if (cell.vmerge === "restart") {
                    nextMerges.set(key, cell.fill);
                }
                else if (cell.vmerge === "cont") {
                    if (activeMerges.has(key)) {
                        if (!cell.fill)
                            cell.fill = activeMerges.get(key);
                        nextMerges.set(key, cell.fill ?? activeMerges.get(key));
                    }
                    else {
                        this.warn("w:vMerge de continuación no tiene una celda de origen adyacente con el mismo intervalo de cuadrícula; se ignora");
                        cell.vmerge = null;
                    }
                }
                start += cell.span;
            }
            activeMerges = nextMerges;
        }
        this.cellP = savedP;
        this.cellR = savedR;
        if (!tbl.cols.length) {
            const inferred = Math.max(1, ...tbl.rows.map((row) => row.cells.reduce((sum, cell) => sum + cell.span, 0)));
            tbl.cols = Array.from({ length: Math.min(inferred, 256) }, () => 100);
            this.warn("La tabla DOCX no incluye w:tblGrid; se infirieron anchos uniformes para sus columnas");
        }
        else if (tbl.cols.length < gridColumnCount) {
            const missing = gridColumnCount - tbl.cols.length;
            tbl.cols.push(...Array.from({ length: missing }, () => 100));
            this.warn("w:tblGrid tiene menos columnas que las filas; se añadieron anchos uniformes para las columnas faltantes");
        }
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
    const evenAndOddHeaders = settings ? !!(0, xml_js_1.kid)((0, xml_js_1.parseXml)(settings), "w:evenAndOddHeaders") : false;
    if (settings) {
        const dt = num((0, xml_js_1.attr)((0, xml_js_1.kid)((0, xml_js_1.parseXml)(settings), "w:defaultTabStop"), "w:val"));
        if (dt)
            rd.defaultTab = dt / 20;
    }
    const root = (0, xml_js_1.parseXml)(xml);
    const reserveBookmarkNames = (node) => {
        if (node.name === "w:bookmarkStart") {
            const name = (0, xml_js_1.attr)(node, "w:name");
            if (name && /^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(name))
                rd.reservedBookmarkNames.add(name);
        }
        for (const child of (0, xml_js_1.elems)(node))
            reserveBookmarkNames(child);
    };
    reserveBookmarkNames(root);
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
        const path = ref ? rd.rels.get(ref) : undefined;
        const x = path ? zip.text(path) : null;
        if (!x || !path)
            return [];
        const out = [];
        const saved = rd.rels, savedExternal = rd.externalRels;
        rd.rels = rd.loadRels(path); // las imágenes de encabezados y pies están en sus propias relaciones
        for (const c of (0, xml_js_1.elems)((0, xml_js_1.parseXml)(x))) {
            if (c.name === "w:p")
                out.push(...rd.paragraph(c).filter((b) => ["p", "float", "img", "box", "chart", "group"].includes(b.t)));
            else if (c.name === "w:tbl")
                out.push({ t: "tbl", tbl: rd.table(c) });
        }
        rd.rels = saved;
        rd.externalRels = savedExternal;
        return out;
    };
    // In OOXML, sections without an explicit reference inherit the previous section's header/footer.
    let inheritedHeader, inheritedFooter;
    let inheritedHeaderFirst, inheritedFooterFirst;
    let inheritedHeaderEven, inheritedFooterEven;
    const sectionModels = sections.map((section) => {
        inheritedHeader = section.headerRef ?? inheritedHeader;
        inheritedFooter = section.footerRef ?? inheritedFooter;
        inheritedHeaderFirst = section.headerFirstRef ?? inheritedHeaderFirst;
        inheritedFooterFirst = section.footerFirstRef ?? inheritedFooterFirst;
        inheritedHeaderEven = section.headerEvenRef ?? inheritedHeaderEven;
        inheritedFooterEven = section.footerEvenRef ?? inheritedFooterEven;
        return {
            ...section,
            headerBlocks: loadHF(inheritedHeader), footerBlocks: loadHF(inheritedFooter),
            headerFirstBlocks: loadHF(inheritedHeaderFirst), footerFirstBlocks: loadHF(inheritedFooterFirst),
            headerEvenBlocks: loadHF(inheritedHeaderEven), footerEvenBlocks: loadHF(inheritedFooterEven),
        };
    });
    const s0 = sectionModels[0];
    return { blocks, sections: sectionModels, title, author, header: s0.headerBlocks ?? [], footer: s0.footerBlocks ?? [], warnings: rd.warnings, evenAndOddHeaders };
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
            if (b.st.keepLines) {
                // w:keepLines makes the complete paragraph an indivisible table-cell item.
                // This lets a row fragment move it to the next page instead of cutting it.
                items.push({
                    h: p.height + (b.st.spaceAfter ?? 0),
                    draw: (x, y) => p.drawLines(0, p.lines.length, x, y),
                });
            }
            else {
                p.lines.forEach((line, index) => {
                    const last = index === p.lines.length - 1;
                    items.push({
                        h: line.height + (last ? b.st.spaceAfter ?? 0 : 0),
                        draw: (x, y) => p.drawLines(index, index + 1, x, y),
                    });
                });
            }
        }
        else if (b.t === "img") {
            const w = Math.min(b.w || width, width), h = b.w ? (b.h * w) / b.w : 40;
            items.push({ h: h + 4, draw: (x, y) => { doc.image(b.buf, { x: x + alignedX(b.align, width, w), y, width: w, height: h, crop: b.crop, rotate: b.rot }); } });
        }
        else if (b.t === "tbl") {
            const T = buildTable(doc, b.tbl, width);
            const firstDataIndex = T.rows.findIndex((row) => !row.header);
            const headerRows = firstDataIndex < 0 ? T.rows : T.rows.slice(0, firstDataIndex);
            const dataRows = firstDataIndex < 0 ? [] : T.rows.slice(firstDataIndex);
            const headerHeight = headerRows.reduce((sum, row) => sum + row.h, 0);
            const drawRows = (rows, x, y) => {
                let yy = y;
                for (const row of rows) {
                    row.draw(x + T.off, yy);
                    yy += row.h;
                }
            };
            // La tabla completa se mantiene como un elemento lógico para que sus
            // encabezados puedan repetirse cuando la fila contenedora se fragmente.
            // En cada continuación se reserva primero la altura del bloque w:tblHeader.
            const nestedTable = {
                h: T.rows.reduce((sum, row) => sum + row.h, 0),
                draw: (x, y) => drawRows(T.rows, x, y),
                split: (maxHeight, firstMaxHeight = maxHeight) => {
                    if (!Number.isFinite(maxHeight) || maxHeight <= 0 || !Number.isFinite(firstMaxHeight) || firstMaxHeight <= 0) {
                        throw new RangeError("La altura disponible para fragmentar una tabla DOCX anidada no es válida.");
                    }
                    const fragments = [];
                    let rowIndex = 0;
                    let firstFragment = true;
                    while (rowIndex < dataRows.length) {
                        const capacity = firstFragment ? Math.min(maxHeight, firstMaxHeight) : maxHeight;
                        if (headerHeight > capacity + 0.01) {
                            throw new Error("Las cabeceras de una tabla DOCX anidada superan la altura imprimible disponible.");
                        }
                        const selected = [...headerRows];
                        let used = headerHeight;
                        let dataCount = 0;
                        let emittedSplitRow = false;
                        while (rowIndex < dataRows.length) {
                            const row = dataRows[rowIndex];
                            if (used + row.h <= capacity + 0.01) {
                                selected.push(row);
                                used += row.h;
                                dataCount++;
                                rowIndex++;
                                continue;
                            }
                            const rowCapacity = capacity - headerHeight;
                            if (dataCount === 0 && row.split && rowCapacity > 0) {
                                const rowFragments = row.split(rowCapacity, rowCapacity);
                                if (rowFragments.length) {
                                    for (const rowFragment of rowFragments) {
                                        const pageRows = [...headerRows, rowFragment];
                                        fragments.push({
                                            h: headerHeight + rowFragment.h,
                                            draw: (x, y) => drawRows(pageRows, x, y),
                                        });
                                    }
                                    rowIndex++;
                                    emittedSplitRow = true;
                                }
                            }
                            break;
                        }
                        if (emittedSplitRow) {
                            firstFragment = false;
                            continue;
                        }
                        if (dataCount === 0) {
                            throw new Error("Una fila de tabla DOCX anidada no cabe con sus cabeceras repetidas y no se puede fragmentar.");
                        }
                        fragments.push({
                            h: used,
                            draw: (x, y) => drawRows(selected, x, y),
                        });
                        firstFragment = false;
                    }
                    return fragments;
                },
            };
            items.push(nestedTable);
            items.push({ h: 4, draw: () => undefined });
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
                    r.draw(x + T.off, yy);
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
    doc.placeObject({ w: mm.w, h: mm.h, relH: sp.relH, alignH: sp.alignH, offH: sp.offH, relV: sp.relV, alignV: sp.alignV, offV: sp.offV, simplePos: sp.simplePos, wrap: sp.wrap, polygon: sp.polygon, wrapSide: sp.wrapSide, behind: sp.behind, dist: sp.dist, draw: mm.draw }, anchorY);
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
        doc.groupedBarChart({ x, y, width: w, height: h, labels: s.labels, series, title: s.title, stacked: s.stacked });
    else if (s.kind === "line")
        doc.lineChart({ x, y, width: w, height: h, labels: s.labels, series, title: s.title });
    else
        doc.pieChart({ x, y, width: w, height: h, title: s.title, data: s.labels.map((l, i) => ({ label: l, value: s.series[0]?.values[i] ?? 0 })) });
}
/** Resuelve los bordes lógicos OOXML al lado físico según la dirección visual de la tabla. */
function resolveTableBorders(borders, rtl) {
    const left = borders.left !== undefined ? borders.left : rtl ? borders.end : borders.start;
    const right = borders.right !== undefined ? borders.right : rtl ? borders.start : borders.end;
    return { ...borders, left, right };
}
function buildTable(doc, t, avail) {
    const indent = Math.min(t.indent ?? 0, Math.max(0, avail - 4));
    const usable = Math.max(avail - indent, 4);
    const total = t.cols.reduce((a, b) => a + b, 0);
    const k = total > usable ? usable / total : 1;
    const cols = t.cols.map((c) => c * k);
    const width = cols.reduce((a, b) => a + b, 0);
    const off = indent + (t.jc === "center" ? (usable - width) / 2 : t.jc === "right" ? usable - width : 0);
    const nrows = t.rows.length, ncols = cols.length;
    // Prefijar la cuadrícula y las continuaciones evita volver a recorrer
    // columnas por cada celda al construir tablas anchas.
    const colOffsets = [0];
    for (const colWidth of cols)
        colOffsets.push(colOffsets[colOffsets.length - 1] + colWidth);
    const nextMergeCells = t.rows.map((row) => {
        const active = new Set();
        let startCol = 0;
        for (const cell of row.cells) {
            if (cell.vmerge === "cont")
                active.add(`${startCol}:${cell.span}`);
            startCol += cell.span;
        }
        return active;
    });
    const nextCont = (ri, startCol, span) => nextMergeCells[ri + 1]?.has(`${startCol}:${span}`) ?? false;
    const tableBorders = resolveTableBorders(t.borders, !!t.bidiVisual);
    const rows = t.rows.map((row, ri) => {
        let col = 0;
        const infos = row.cells.map((c) => {
            const rel = colOffsets[col] ?? width;
            const end = colOffsets[col + c.span] ?? width;
            const w = Math.max(0, end - rel);
            const logicalLeft = t.bidiVisual ? c.margins?.end : c.margins?.start;
            const logicalRight = t.bidiVisual ? c.margins?.start : c.margins?.end;
            const ml = c.margins?.left ?? logicalLeft ?? t.cellMargins.left;
            const mr = c.margins?.right ?? logicalRight ?? t.cellMargins.right;
            const mt = c.margins?.top ?? t.cellMargins.top, mb = c.margins?.bottom ?? t.cellMargins.bottom;
            const info = { c, w, rel, c0: col, c1: col + c.span - 1, ml, mr, mt, mb, p: prepBlocks(doc, c.blocks, Math.max(w - ml - mr, 4)) };
            col += c.span;
            return info;
        });
        // como Word: contenido + márgenes de celda (0 por defecto) + grosor del borde horizontal
        const contentHeight = Math.max(...infos.map((i) => i.p.h + i.mt + i.mb), 10) + (t.borders.insideH?.w ?? t.borders.top?.w ?? 0);
        // exact fija la geometría de la fila aunque el contenido no quepa; atLeast es una altura mínima.
        const h = row.exactH ?? Math.max(contentHeight, row.minH ?? 0);
        const edge = (own, tbl) => (own !== undefined ? own : tbl);
        const drawCells = (x, y, rowHeight, parts, first, last) => {
            for (let ci = 0; ci < infos.length; ci++) {
                const i = infos[ci], cx = x + i.rel;
                if (i.c.fill)
                    doc.rect(cx, y, i.w, rowHeight, { fill: i.c.fill });
                const b = tableBorders;
                const cb = resolveTableBorders(i.c.borders ?? {}, !!t.bidiVisual);
                const top = i.c.vmerge === "cont" ? null : edge(first ? cb.top : undefined, first ? (ri === 0 ? b.top : b.insideH) : b.insideH);
                const bottom = nextCont(ri, i.c0, i.c.span) ? null : edge(last ? cb.bottom : undefined, last && ri === nrows - 1 ? b.bottom : b.insideH);
                const left = edge(cb.left, i.c0 === 0 ? b.left : b.insideV), right = edge(cb.right, i.c1 === ncols - 1 ? b.right : b.insideV);
                const ln = (e, x1, y1, x2, y2) => { if (e)
                    doc.line(x1, y1, x2, y2, { stroke: e.color, lineWidth: e.w }); };
                ln(top, cx, y, cx + i.w, y);
                ln(bottom, cx, y + rowHeight, cx + i.w, y + rowHeight);
                ln(left, cx, y, cx, y + rowHeight);
                ln(right, cx + i.w, y, cx + i.w, y + rowHeight);
                if (first && last) {
                    ln(cb.tl2br, cx, y, cx + i.w, y + rowHeight);
                    ln(cb.tr2bl, cx + i.w, y, cx, y + rowHeight);
                }
                const contentHeight = parts[ci].reduce((sum, item) => sum + item.h, 0);
                // En una celda w:vMerge, Word alinea el contenido respecto de toda la celda combinada, no solo de su primera fila.
                // Una celda combinada puede abarcar más de una página. Su contenido
                // solo se dibuja en la fila de inicio: aplicar aquí la alineación respecto
                // de toda la combinación lo desplazaría fuera de la página y lo perdería.
                // Conservamos top-align en ese caso; center/bottom solo se aplican cuando
                // la combinación completa cabe desde el origen actual hasta el margen.
                const mergedHeight = i.c.mergeHeight ?? rowHeight;
                const alignHeight = y + mergedHeight <= doc.bottomLimit + 0.01 ? mergedHeight : rowHeight;
                const free = Math.max(0, alignHeight - i.mt - i.mb - contentHeight);
                const valignOffset = first && last
                    ? i.c.valign === "center" ? free / 2 : i.c.valign === "bottom" ? free : 0
                    : 0;
                let yy = y + i.mt + valignOffset;
                for (const item of parts[ci]) {
                    item.draw(cx + i.ml, yy);
                    yy += item.h;
                }
            }
        };
        const draw = (x, y) => drawCells(x, y, h, infos.map((i) => i.p.items), true, true);
        const split = (maxHeight, firstMaxHeight = maxHeight) => {
            if (!Number.isFinite(maxHeight) || maxHeight <= 0 || !Number.isFinite(firstMaxHeight))
                throw new RangeError("La altura disponible para fragmentar una fila DOCX no es válida.");
            // Mantener cursores sobre las listas originales evita Array.shift() por
            // cada línea: shift desplaza todos los elementos restantes y vuelve O(n²)
            // la fragmentación de párrafos largos en documentos multipágina.
            // Copias locales: keepNext puede medir una fila antes de renderizarla y
            // el fragmentador puede invocarse más de una vez con capacidades distintas.
            const itemLists = infos.map((info) => [...info.p.items]);
            const itemIndexes = infos.map(() => 0);
            const fragments = [];
            while (infos.some((_, ci) => itemIndexes[ci] < itemLists[ci].length)) {
                const parts = [];
                let fragmentHeight = 10;
                let fragmentLimit = fragments.length === 0 ? Math.min(maxHeight, Math.max(0, firstMaxHeight)) : maxHeight;
                if (fragments.length === 0 && fragmentLimit < maxHeight) {
                    // An indivisible keepLines paragraph may fit on a fresh page but not in
                    // the small remainder after the preceding content. In that case start
                    // the row fragment on the next page instead of failing the conversion.
                    const firstItemsFit = (limit) => infos.every((info, ci) => {
                        const first = itemLists[ci][itemIndexes[ci]];
                        return !first || first.h + info.mt + info.mb <= limit + 0.01;
                    });
                    if (!firstItemsFit(fragmentLimit) && firstItemsFit(maxHeight))
                        fragmentLimit = maxHeight;
                }
                for (let ci = 0; ci < infos.length; ci++) {
                    const info = infos[ci], items = itemLists[ci];
                    const capacity = fragmentLimit - info.mt - info.mb;
                    const selected = [];
                    let used = 0;
                    let itemIndex = itemIndexes[ci];
                    // Si el siguiente bloque es una fila de tabla anidada que por sí
                    // sola excede el fragmento, delegar su división a su propia tabla.
                    if (itemIndex < items.length && capacity > 0 &&
                        items[itemIndex].h > capacity + 0.01 && items[itemIndex].split) {
                        const nestedFragments = items[itemIndex].split(capacity, capacity);
                        if (nestedFragments.length)
                            items.splice(itemIndex, 1, ...nestedFragments);
                    }
                    while (itemIndex < items.length && used + items[itemIndex].h <= capacity + 0.01) {
                        const item = items[itemIndex++];
                        selected.push(item);
                        used += item.h;
                    }
                    itemIndexes[ci] = itemIndex;
                    if (!selected.length && itemIndex < items.length) {
                        throw new Error("Una imagen, tabla anidada u otro bloque indivisible de una celda DOCX supera la altura imprimible; no se puede fragmentar automáticamente.");
                    }
                    parts.push(selected);
                    fragmentHeight = Math.max(fragmentHeight, used + info.mt + info.mb);
                }
                if (parts.every((part) => part.length === 0))
                    throw new Error("No fue posible avanzar al fragmentar una fila de tabla DOCX.");
                fragments.push({ parts, h: fragmentHeight });
            }
            for (let ci = 0; ci < itemLists.length; ci++) {
                if (itemIndexes[ci] !== itemLists[ci].length) {
                    throw new Error(`La fragmentación DOCX dejó elementos sin consumir en la celda ${ci}: ${itemIndexes[ci]} de ${itemLists[ci].length}.`);
                }
            }
            return fragments.map((fragment, index) => ({
                header: row.header,
                h: fragment.h,
                draw: (x, y) => drawCells(x, y, fragment.h, fragment.parts, index === 0, index === fragments.length - 1),
            }));
        };
        return { header: row.header, h, draw, split: row.cantSplit ? undefined : split };
    });
    // Calcular alturas combinadas en una pasada inversa O(celdas). Cada fila
    // conserva únicamente las continuaciones activas para la fila siguiente.
    // Así evitamos volver a recorrer todas las filas futuras por cada restart.
    let nextMergeHeights = new Map();
    for (let ri = t.rows.length - 1; ri >= 0; ri--) {
        const currentMergeHeights = new Map();
        let startCol = 0;
        for (const cell of t.rows[ri].cells) {
            const key = `${startCol}:${cell.span}`;
            const followingHeight = nextMergeHeights.get(key) ?? 0;
            if (cell.vmerge === "cont") {
                currentMergeHeights.set(key, rows[ri].h + followingHeight);
            }
            else if (cell.vmerge === "restart") {
                cell.mergeHeight = rows[ri].h + followingHeight;
            }
            startCol += cell.span;
        }
        nextMergeHeights = currentMergeHeights;
    }
    return { off, width, rows };
}
function renderTable(doc, t) {
    const m = doc.margins;
    const avail = doc.pageWidth - m.left - m.right;
    const T = buildTable(doc, t, avail);
    const headers = T.rows.filter((r) => r.header);
    const drawAt = (r) => { r.draw(doc.margins.left + T.off, doc.y); doc.y += r.h; };
    // A previous data row means this table has already occupied the current page.
    // Oversized rows must then start cleanly; a heading before the table is different:
    // its first fragment should use the remaining room to honor keepNext.
    let hasDrawnDataRow = false;
    for (const r of T.rows) {
        const pageCapacity = doc.bottomLimit - doc.pageMargins.top;
        let columnCapacity = doc.bottomLimit - doc.columnTop;
        // Una sección continua puede iniciar sus columnas por debajo del margen superior.
        // Si una fila cabe en una página completa pero no en esa retícula reducida,
        // comienza en una página nueva en lugar de fragmentarla innecesariamente.
        if (r.h > columnCapacity + 0.01 && r.h <= pageCapacity + 0.01 &&
            doc.columnTop > doc.pageMargins.top + 0.5) {
            doc.pageBreak();
            hasDrawnDataRow = false;
            columnCapacity = doc.bottomLimit - doc.columnTop;
        }
        if (r.h > columnCapacity + 0.01 && r.split) {
            // Una fila que supera la página completa debe comenzar en una página limpia.
            // Así cada fragmento dispone de una altura predecible y las cabeceras repetidas
            // no pueden empujar el texto fuera del área imprimible.
            const repeatHeight = r.header ? 0 : headers.reduce((sum, header) => sum + header.h, 0);
            // If earlier data rows from this table already occupy the page, preserve
            // the established behavior and start this oversized row on a clean page.
            // Otherwise (for example, a keepNext heading immediately before the table),
            // use the remaining room for its first fragment so the heading stays attached.
            const fullFragmentCapacity = columnCapacity - repeatHeight;
            const needsInitialBreak = hasDrawnDataRow;
            if (needsInitialBreak) {
                doc.columnBreak();
                if (!r.header)
                    for (const header of headers)
                        drawAt(header);
            }
            const firstFragmentCapacity = needsInitialBreak ? fullFragmentCapacity : Math.min(fullFragmentCapacity, doc.bottomLimit - doc.y);
            const fragments = r.split(fullFragmentCapacity, firstFragmentCapacity);
            if (!fragments.length) {
                if (r.h > pageCapacity + 0.01)
                    throw new Error("La fila DOCX no contiene fragmentos de texto paginables y supera la altura imprimible.");
                drawAt(r);
                continue;
            }
            for (const fragment of fragments) {
                if (doc.y + fragment.h > doc.bottomLimit + 0.01) {
                    doc.columnBreak();
                    if (!r.header)
                        for (const header of headers)
                            drawAt(header);
                }
                if (doc.y + fragment.h > doc.bottomLimit + 0.01) {
                    throw new Error("La cabecera repetida de una tabla DOCX no deja espacio suficiente para continuar una fila fragmentada.");
                }
                drawAt(fragment);
            }
            if (!r.header)
                hasDrawnDataRow = true;
            continue;
        }
        if (doc.y + r.h > doc.bottomLimit && doc.y > doc.margins.top + 0.5) {
            doc.columnBreak();
            if (!r.header)
                for (const hr of headers)
                    drawAt(hr);
        }
        if (doc.y + r.h > doc.bottomLimit + 0.01) {
            throw new Error("Una fila DOCX supera la altura imprimible y contiene bloques que no se pueden dividir automáticamente.");
        }
        drawAt(r);
        if (!r.header)
            hasDrawnDataRow = true;
    }
}
function drawHeaderFooter(doc, model, s, pageIndex, total, firstPageOfSection, pageNumber) {
    const sub = (spans) => spans.map((r) => ({ ...r, text: r.text.replace(/\uE000/g, pageNumber).replace(/\uE001/g, String(total)) }));
    const pm = doc.pageMargins;
    const w = doc.pageWidth - pm.left - pm.right;
    const L = pm.left;
    const imgSize = (b) => { const iw = Math.min(b.w || w, w); return { w: iw, h: b.w ? (b.h * iw) / b.w : 30 }; };
    const first = firstPageOfSection && s.titlePg;
    const even = !!model.evenAndOddHeaders && (pageIndex + 1) % 2 === 0;
    const headerBlocks = first ? (s.headerFirstBlocks ?? []) : even ? (s.headerEvenBlocks?.length ? s.headerEvenBlocks : s.headerBlocks ?? model.header) : (s.headerBlocks ?? model.header);
    const footerBlocks = first ? (s.footerFirstBlocks ?? []) : even ? (s.footerEvenBlocks?.length ? s.footerEvenBlocks : s.footerBlocks ?? model.footer) : (s.footerBlocks ?? model.footer);
    const substituteFields = (b) => {
        if (b.t === "p")
            return { ...b, spans: sub(b.spans) };
        if (b.t === "tbl")
            return { ...b, tbl: { ...b.tbl, rows: b.tbl.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => ({ ...cell, blocks: cell.blocks.map(substituteFields) })) })) } };
        if (b.t === "box")
            return { ...b, blocks: b.blocks.map(substituteFields) };
        if (b.t === "float")
            return { ...b, inner: substituteFields(b.inner) };
        if (b.t === "group")
            return { ...b, children: b.children.map((child) => ({ ...child, b: substituteFields(child.b) })) };
        return b;
    };
    const prepared = (blocks) => blocks.map(substituteFields).map((b) => {
        if (b.t === "p") {
            const p = doc.prepareParagraph(b.spans, b.st, w);
            return { h: p.height + (b.st.spaceAfter ?? 0), draw: (x, y) => p.draw(x, y) };
        }
        if (b.t === "img") {
            const z = imgSize(b);
            return { h: z.h, draw: (x, y) => doc.image(b.buf, { x: x + alignedX(b.align, w, z.w), y, width: z.w, height: z.h, crop: b.crop, rotate: b.rot }) };
        }
        if (b.t === "float")
            return { h: 0, draw: (_x, y) => placeFloat(doc, b, y) };
        if (b.t === "tbl") {
            const T = buildTable(doc, b.tbl, w), h = T.rows.reduce((a, r) => a + r.h, 0);
            return { h, draw: (x, y) => { let yy = y; for (const r of T.rows) {
                    r.draw(x + T.off, yy);
                    yy += r.h;
                } } };
        }
        if (b.t === "box" || b.t === "chart" || b.t === "group") {
            const m = measureBlock(doc, b, w);
            if (m)
                return { h: m.h, draw: (x, y) => m.draw(x + alignedX(b.align, w, m.w), y) };
        }
        return { h: 0, draw: (_x, _y) => undefined };
    });
    let y = s.header;
    for (const item of prepared(headerBlocks)) {
        item.draw(L, y);
        y += item.h;
    }
    const footerItems = prepared(footerBlocks);
    const footerHeight = footerItems.reduce((a, item) => a + item.h, 0);
    let fy = doc.pageHeight - s.footer - footerHeight;
    for (const item of footerItems) {
        item.draw(L, fy);
        fy += item.h;
    }
}
function collectBlockAnchors(blocks, names) {
    for (const block of blocks) {
        if (block.t === "p") {
            for (const span of block.spans) {
                if (span.anchor)
                    names.add(span.anchor);
            }
        }
        else if (block.t === "tbl") {
            for (const row of block.tbl.rows)
                for (const cell of row.cells)
                    collectBlockAnchors(cell.blocks, names);
        }
        else if (block.t === "box")
            collectBlockAnchors(block.blocks, names);
        else if (block.t === "float")
            collectBlockAnchors([block.inner], names);
        else if (block.t === "group")
            for (const child of block.children)
                collectBlockAnchors([child.b], names);
    }
}
function remapBlockAnchors(blocks, names) {
    for (const block of blocks) {
        if (block.t === "p") {
            for (const span of block.spans) {
                if (span.anchor && names.has(span.anchor))
                    span.anchor = names.get(span.anchor);
                if (span.href?.startsWith("#") && names.has(span.href.slice(1)))
                    span.href = `#${names.get(span.href.slice(1))}`;
            }
            if (block.outline && names.has(block.outline.destination))
                block.outline.destination = names.get(block.outline.destination);
        }
        else if (block.t === "tbl")
            for (const row of block.tbl.rows)
                for (const cell of row.cells)
                    remapBlockAnchors(cell.blocks, names);
        else if (block.t === "box")
            remapBlockAnchors(block.blocks, names);
        else if (block.t === "float")
            remapBlockAnchors([block.inner], names);
        else if (block.t === "group")
            for (const child of block.children)
                remapBlockAnchors([child.b], names);
    }
}
function renderDocx(doc, model, opts = {}) {
    const s0 = model.sections[0];
    if (opts.continueDoc) {
        // Cada DOCX añadido conserva sus enlaces internos sin colisionar con los nombres
        // de marcador de documentos anteriores que ya forman parte del mismo PDF.
        const existingNames = new Set();
        collectBlockAnchors(model.blocks, existingNames);
        const remapped = new Map();
        for (const name of existingNames)
            remapped.set(name, doc.uniqueDestinationName("docx_dest", existingNames));
        remapBlockAnchors(model.blocks, remapped);
        doc.section({ ...sectOpts(s0), columns: s0.cols });
    }
    else if (s0.cols) {
        if (s0.cols.widths)
            doc.setColumnWidths(s0.cols.widths, s0.cols.gaps);
        else
            doc.setColumns(s0.cols.n, s0.cols.gap);
    }
    let curSect = 0;
    const pageSections = new Map([[0, 0]]);
    const sectionFirstPages = new Map([[0, 0]]);
    const hasSectionHeadersOrFooters = model.sections.some((section) => section.headerBlocks?.length || section.footerBlocks?.length ||
        section.headerFirstBlocks?.length || section.footerFirstBlocks?.length ||
        section.headerEvenBlocks?.length || section.footerEvenBlocks?.length);
    doc.setHeaderFooter(model.header.length || model.footer.length || hasSectionHeadersOrFooters
        ? (d, pi, total) => { const si = pageSections.get(pi) ?? 0; const section = model.sections[si] ?? s0; const first = sectionFirstPages.get(si) ?? 0; const value = (section.pageNumStart ?? first + 1) + pi - first; drawHeaderFooter(d, model, section, pi, total, pi === first, fmtNum(value, section.pageNumFmt ?? "decimal")); }
        : null);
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
    // Register outline entries before layout so headings nested in tables, text boxes,
    // floating objects and grouped drawings participate in the document navigation tree.
    const registerOutlines = (blocks) => {
        for (const block of blocks) {
            if (block.t === "p" && block.outline)
                doc.addOutlineItem(block.outline.title, block.outline.level, block.outline.destination);
            else if (block.t === "tbl")
                for (const row of block.tbl.rows)
                    for (const cell of row.cells)
                        registerOutlines(cell.blocks);
            else if (block.t === "box")
                registerOutlines(block.blocks);
            else if (block.t === "float")
                registerOutlines([block.inner]);
            else if (block.t === "group")
                for (const child of block.children)
                    registerOutlines([child.b]);
        }
    };
    registerOutlines(model.blocks);
    for (let bi = 0; bi < model.blocks.length; bi++) {
        const b = model.blocks[bi];
        // Word's keepNext applies to the following paragraph. Measure the complete
        // consecutive paragraph chain before drawing its first member so a heading
        // cannot be stranded at the foot of a page by itself.
        if (b.t === "p" && b.st.keepNext && !b.pageBreakBefore) {
            let end = bi;
            let tableAfter;
            while (end < model.blocks.length - 1) {
                const current = model.blocks[end];
                const next = model.blocks[end + 1];
                if (current.t !== "p" || !current.st.keepNext || (next.t === "p" && next.pageBreakBefore))
                    break;
                if (next.t === "p") {
                    end++;
                    continue;
                }
                // Word commonly uses keepNext on a heading immediately before a table.
                // Keep the heading with the table's first row, not the entire table,
                // because the remaining rows may legitimately continue on later pages.
                if (next.t === "tbl")
                    tableAfter = next;
                break;
            }
            if (end > bi || tableAfter) {
                const availableWidth = doc.pageWidth - doc.margins.left - doc.margins.right;
                const group = prepBlocks(doc, model.blocks.slice(bi, end + 1), availableWidth);
                let groupHeight = group.items.reduce((sum, item) => sum + item.h, 0);
                if (tableAfter) {
                    const table = buildTable(doc, tableAfter.tbl, availableWidth);
                    const columnCapacity = doc.bottomLimit - doc.columnTop;
                    const headerRows = table.rows.filter((row) => row.header);
                    const headerHeight = headerRows.reduce((sum, row) => sum + row.h, 0);
                    const firstDataIndex = table.rows.findIndex((row) => !row.header);
                    if (firstDataIndex >= 0) {
                        const firstDataRow = table.rows[firstDataIndex];
                        const leadingRowsHeight = table.rows.slice(0, firstDataIndex).reduce((sum, row) => sum + row.h, 0);
                        // Reserve the active column's actual height, not the full page height:
                        // continuous sections may begin below the page's top margin.
                        const firstFragmentCapacity = columnCapacity - groupHeight - leadingRowsHeight - headerHeight;
                        const fullFragmentCapacity = columnCapacity - headerHeight;
                        const firstDataHeight = firstDataRow.h > firstFragmentCapacity && firstDataRow.split
                            ? firstDataRow.split(fullFragmentCapacity, firstFragmentCapacity)[0]?.h ?? firstDataRow.h
                            : firstDataRow.h;
                        groupHeight += leadingRowsHeight + firstDataHeight;
                    }
                    else if (table.rows[0]) {
                        groupHeight += table.rows[0].h;
                    }
                }
                const pageCapacity = doc.bottomLimit - doc.pageMargins.top;
                const columnCapacity = doc.bottomLimit - doc.columnTop;
                if (groupHeight <= columnCapacity &&
                    doc.y > doc.columnTop + 0.5 && doc.y + groupHeight > doc.bottomLimit + 0.5) {
                    // A keepNext chain only needs to move to the next flow column when the
                    // complete chain fits that column's actual height.
                    doc.columnBreak();
                }
                else if (groupHeight > columnCapacity && groupHeight <= pageCapacity &&
                    doc.columnTop > doc.pageMargins.top + 0.5) {
                    // A continuous section may begin low on the page. If the chain fits a
                    // fresh page but cannot fit any column in this shortened grid, start
                    // a new page instead of sending it to another equally short column.
                    doc.pageBreak();
                }
            }
        }
        const firstPage = doc.pageCount;
        switch (b.t) {
            case "p": {
                if (b.pageBreakBefore && doc.y > doc.margins.top + 0.5)
                    doc.pageBreak();
                doc.paragraph(b.spans, b.st);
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
                if (next && next.type !== "continuous") {
                    curSect = b.index;
                    doc.section({ ...sectOpts(next), columns: next.cols, startOn: next.type === "oddPage" ? "odd" : next.type === "evenPage" ? "even" : undefined });
                    sectionFirstPages.set(curSect, doc.pageCount - 1);
                }
                else if (next) {
                    curSect = b.index;
                    if (next.cols?.widths)
                        doc.setColumnWidths(next.cols.widths, next.cols.gaps);
                    else
                        doc.setColumns(next.cols?.n ?? 1, next.cols?.gap);
                    sectionFirstPages.set(curSect, doc.pageCount - 1);
                } // sección continua: solo cambian las columnas
                break;
            }
        }
        for (let pi = firstPage; pi < doc.pageCount; pi++)
            pageSections.set(pi, curSect);
        // A section may replace the initial empty page without increasing pageCount.
        // Always assign the current page too, including continuous section breaks.
        if (b.t === "section")
            pageSections.set(doc.pageCount - 1, curSect);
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
