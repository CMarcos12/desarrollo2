"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfDocument = exports.PALETTE = void 0;
const node_fs_1 = require("node:fs");
const node_crypto_1 = require("node:crypto");
const pdf_js_1 = require("./pdf.js");
const ttf_js_1 = require("./ttf.js");
const textlayout_js_1 = require("./textlayout.js");
const color_js_1 = require("./color.js");
const png_js_1 = require("./png.js");
const gif_js_1 = require("./gif.js");
const bmp_js_1 = require("./bmp.js");
const jpeg_js_1 = require("./jpeg.js");
const icc_js_1 = require("./icc.js");
const icc_profile_js_1 = require("./icc-profile.js");
const shape_js_1 = require("./shape.js");
const config_js_1 = require("./config.js");
const PROFILES = {
    pdf: { version: "1.7", colorSpace: "rgb", transparency: true },
    cmyk: { version: "1.6", colorSpace: "cmyk", transparency: true },
    "pdfa-1b": { version: "1.4", colorSpace: "rgb", transparency: false, pdfa: 1 },
    "pdfa-2b": { version: "1.7", colorSpace: "rgb", transparency: true, pdfa: 2 },
    "pdfa-3b": { version: "1.7", colorSpace: "rgb", transparency: true, pdfa: 3 },
    "pdfx-1a": { version: "1.4", colorSpace: "cmyk", transparency: false, pdfx: "1a" },
    "pdfx-3": { version: "1.4", colorSpace: "cmyk", transparency: false, pdfx: "3" },
    "pdfx-4": { version: "1.6", colorSpace: "cmyk", transparency: true, pdfx: "4" },
};
const SIZES = {
    A3: [841.89, 1190.55], A4: [595.28, 841.89], A5: [419.53, 595.28], Letter: [612, 792], Legal: [612, 1008],
};
exports.PALETTE = ["#4E79A7", "#F28E2B", "#E15759", "#76B7B2", "#59A14F", "#EDC948", "#B07AA1", "#FF9DA7"];
function niceNum(x, round) {
    const exp = Math.floor(Math.log10(x));
    const f = x / Math.pow(10, exp);
    const nf = round ? (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) : f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return nf * Math.pow(10, exp);
}
function niceScale(min, max, ticks) {
    if (max === min)
        max = min + 1;
    const range = niceNum(max - min, false);
    const step = niceNum(range / (ticks - 1), true);
    return { min: Math.floor(min / step) * step, max: Math.ceil(max / step) * step, step };
}
const fmt = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));
class PdfDocument {
    options;
    spec;
    w = new pdf_js_1.PdfWriter();
    catalogObj;
    pagesObj;
    families = [];
    entries = new Map();
    pickCache = new Map();
    provider = { pick: (cp, key, lang, family) => this.pickFont(cp, key, lang, family) };
    images = new Map();
    pages = [];
    destinations = new Map();
    processedAnchors = new WeakSet();
    outlineEntries = [];
    generatedDestinationSequence = 0;
    generatedDestinationNames = new Set();
    page;
    cursor = 0;
    finished = false;
    /** true si la página actual empezó por un salto automático (Word suprime ahí el espacio previo). */
    naturalTop = false;
    /** Espacio posterior del último párrafo: se funde (máximo) con el espacio previo del siguiente, como en Word. */
    pendingAfter = 0;
    /** Columnas de texto: n columnas con separación `gap`; márgenes de página en `baseM`. */
    cols = { n: 1, gap: 0, idx: 0, top: 0, bottoms: [], widths: undefined, gaps: undefined };
    baseM = null;
    m;
    defaultSize;
    defaultLandscape;
    headerFooter = null;
    bleed;
    date;
    outCmyk = null; // perfil CMYK de salida
    rgbDefault = null; // perfil RGB de origen por defecto
    srgbProfile = null;
    cmykBack = null; // perfil CMYK para convertir a RGB (PDF/A)
    cmOpts = { intent: "relative", blackPointCompensation: true };
    tcache = new Map();
    pageOverprint = new Set();
    linkWarnings = new Set();
    cmx = null; // RGB → CMYK con perfil
    cmxBack = null; // CMYK → RGB con perfil
    constructor(options = {}) {
        this.options = options;
        const profile = options.profile ?? "pdf";
        this.spec = PROFILES[profile];
        if (!this.spec)
            throw new Error(`Perfil desconocido: ${profile}`);
        if (this.spec.pdfx && !options.iccCmyk)
            throw new Error("PDF/X requiere un perfil ICC CMYK de salida (iccCmyk). outputConditionIdentifier identifica la condición de impresión, pero no sustituye al perfil ICC.");
        if (options.iccCmyk) {
            try {
                const p = icc_profile_js_1.IccProfile.parse(options.iccCmyk);
                if (p.space !== "CMYK")
                    throw new Error("El espacio de color no es CMYK");
            }
            catch (error) {
                throw new Error("El archivo iccCmyk no es un perfil ICC CMYK válido: " + (error instanceof Error ? error.message : String(error)));
            }
        }
        this.w.version = this.spec.version;
        this.catalogObj = this.w.alloc();
        this.pagesObj = this.w.alloc();
        const mg = options.margin ?? 56.7;
        this.m = typeof mg === "number" ? { top: mg, right: mg, bottom: mg, left: mg } : mg;
        this.bleed = options.bleed ?? 0;
        this.defaultSize = options.pageSize ?? "A4";
        this.defaultLandscape = options.landscape;
        this.date = options.date ?? new Date();
        this.setupColorManagement();
        const load = (rec) => {
            const m = new Map();
            for (const k of ["regular", "bold", "italic", "bolditalic"]) {
                const src = rec?.[k];
                if (src)
                    m.set(k, "data" in src ? new ttf_js_1.TtfFont(src.data, src.index ?? 0) : new ttf_js_1.TtfFont(src));
            }
            return { fonts: m, lang: rec?.lang };
        };
        this.families.push(load(options.fonts));
        for (const f of options.fallbackFonts ?? [])
            this.families.push(load(f));
        this.addPage();
    }
    setupColorManagement() {
        this.srgbProfile = icc_profile_js_1.IccProfile.parse((0, icc_js_1.buildSrgbProfile)());
        const cm = this.options.colorManagement;
        if (cm === false)
            return;
        const obj = typeof cm === "object" ? cm : {};
        const cmykBuf = obj.cmykProfile ?? (this.spec.colorSpace === "cmyk" ? this.options.iccCmyk : undefined);
        if (!cmykBuf)
            return;
        const rgb = obj.rgbProfile ? icc_profile_js_1.IccProfile.parse(obj.rgbProfile) : this.srgbProfile;
        const cmyk = icc_profile_js_1.IccProfile.parse(cmykBuf);
        if (cmyk.space !== "CMYK")
            throw new Error("El perfil ICC de gestión de color debe ser CMYK.");
        this.cmOpts = { intent: obj.intent ?? "relative", blackPointCompensation: obj.blackPointCompensation ?? (obj.intent ?? "relative") === "relative" };
        this.rgbDefault = rgb;
        if (this.spec.colorSpace === "cmyk") {
            this.outCmyk = cmyk;
            this.cmx = new icc_profile_js_1.ColorTransform(rgb, cmyk, this.cmOpts);
        }
        else {
            this.cmykBack = cmyk;
            this.cmxBack = new icc_profile_js_1.ColorTransform(cmyk, rgb, this.cmOpts);
        }
    }
    // ---------- conversión de imágenes con perfil
    transform(src, dst) {
        const key = (0, node_crypto_1.createHash)("md5").update(src.buf).update(dst.buf).digest("hex");
        let t = this.tcache.get(key);
        if (!t) {
            t = new icc_profile_js_1.ColorTransform(src, dst, this.cmOpts);
            this.tcache.set(key, t);
        }
        return t;
    }
    parseIcc(buf, space) {
        if (!buf)
            return null;
        try {
            const p = icc_profile_js_1.IccProfile.parse(buf);
            return p.space === space ? p : null;
        }
        catch {
            return null;
        }
    }
    convertPixels(data, from, prof) {
        const target = this.spec.colorSpace;
        try {
            if (target === "cmyk") {
                if (from === "RGB ")
                    return this.outCmyk ? this.transform(prof ?? this.rgbDefault ?? this.srgbProfile, this.outCmyk).convertBytes(data) : (0, color_js_1.rgbBytesToCmyk)(data);
                return prof && this.outCmyk ? this.transform(prof, this.outCmyk).convertBytes(data) : data;
            }
            if (from === "CMYK") {
                const src = prof ?? this.cmykBack;
                return src ? this.transform(src, this.rgbDefault ?? this.srgbProfile).convertBytes(data) : (0, color_js_1.cmykBytesToRgb)(data);
            }
            return prof ? this.transform(prof, this.srgbProfile).convertBytes(data) : data;
        }
        catch {
            return from === "RGB " ? (target === "cmyk" ? (0, color_js_1.rgbBytesToCmyk)(data) : data) : (0, color_js_1.cmykBytesToRgb)(data);
        }
    }
    isSrgbLike(p) { return /srgb/i.test(p.description()); }
    static maxTac(cmyk) {
        let m = 0;
        for (let i = 0; i + 3 < cmyk.length; i += 4) {
            const s = cmyk[i] + cmyk[i + 1] + cmyk[i + 2] + cmyk[i + 3];
            if (s > m)
                m = s;
        }
        return Math.round((m / 255) * 100);
    }
    cmykOf(c) {
        if (typeof c === "object" && !Array.isArray(c))
            return (0, color_js_1.toCmyk)(c);
        const [r, g, b] = (0, color_js_1.toRgb)(c);
        if (r === g && g === b)
            return [0, 0, 0, 1 - r / 255]; // neutros: solo tinta negra
        return this.cmx ? this.cmx.convertColor([r / 255, g / 255, b / 255]) : (0, color_js_1.toCmyk)(c);
    }
    rgbOf(c) {
        if (typeof c === "object" && !Array.isArray(c) && this.cmxBack) {
            return this.cmxBack.convertColor([c.c / 100, c.m / 100, c.y / 100, c.k / 100]).map((v) => Math.round(v * 255));
        }
        return (0, color_js_1.toRgb)(c);
    }
    // ------------------------------------------------------------------ páginas
    addPage(size, landscape) {
        const s = size ?? this.defaultSize;
        let [pw, ph] = typeof s === "string" ? SIZES[s] : s;
        if (!pw)
            throw new Error(`Tamaño de página desconocido: ${String(s)}`);
        if (landscape ?? this.defaultLandscape)
            [pw, ph] = [Math.max(pw, ph), Math.min(pw, ph)];
        this.page = { floats: [], ops: [], fonts: new Set(), images: new Map(), annotations: [], w: pw, h: ph };
        this.pages.push(this.page);
        this.cursor = this.m.top;
        this.naturalTop = false;
        this.pendingAfter = 0;
        if (this.cols.n > 1) {
            this.cols.idx = 0;
            this.cols.top = this.m.top;
            this.cols.bottoms = Array(this.cols.n).fill(this.cols.top);
            this.applyColumn();
        }
        return this;
    }
    pageBreak() { return this.addPage(); }
    get colWidth() {
        if (this.cols.widths)
            return this.cols.widths[this.cols.idx];
        const b = this.baseM ?? this.m, pw = this.page.w;
        return (pw - b.left - b.right - this.cols.gap * (this.cols.n - 1)) / this.cols.n;
    }
    applyColumn() {
        if (this.cols.n <= 1 || !this.baseM)
            return;
        let left = this.baseM.left;
        if (this.cols.widths) {
            for (let i = 0; i < this.cols.idx; i++)
                left += this.cols.widths[i] + (this.cols.gaps?.[i] ?? 0);
        }
        else
            left += this.cols.idx * (this.colWidth + this.cols.gap);
        this.m = { ...this.baseM, left, right: this.page.w - (left + this.colWidth) };
    }
    /** Salto automático: pasa a la columna siguiente o, si no hay, a una página nueva. */
    breakPage() {
        if (this.cols.n > 1)
            this.cols.bottoms[this.cols.idx] = Math.max(this.cols.bottoms[this.cols.idx] ?? this.cols.top, this.cursor);
        if (this.cols.n > 1 && this.cols.idx < this.cols.n - 1) {
            this.cols.idx++;
            this.applyColumn();
            this.cursor = this.cols.top;
            this.pendingAfter = 0;
        }
        else
            this.addPage();
        this.naturalTop = true;
    }
    /** Salto de columna explícito. */
    columnBreak() {
        if (this.cols.n > 1)
            this.cols.bottoms[this.cols.idx] = Math.max(this.cols.bottoms[this.cols.idx] ?? this.cols.top, this.cursor);
        if (this.cols.n > 1 && this.cols.idx < this.cols.n - 1) {
            this.cols.idx++;
            this.applyColumn();
            this.cursor = this.cols.top;
            this.pendingAfter = 0;
        }
        else
            this.addPage();
        return this;
    }
    /** Reparte el texto en `n` columnas a partir de la posición actual (n = 1 vuelve a una sola columna). */
    setColumns(n, gap = 18) {
        if (!Number.isInteger(n) || n < 1)
            throw new RangeError("El número de columnas debe ser un entero mayor o igual que 1.");
        if (!Number.isFinite(gap) || gap < 0)
            throw new RangeError("La separación entre columnas debe ser un número finito no negativo.");
        const base = this.baseM ?? this.m;
        if (n > 1 && this.page.w - base.left - base.right - gap * (n - 1) <= 0)
            throw new RangeError("El número de columnas y su separación no dejan ancho disponible para el texto.");
        if (!this.baseM)
            this.baseM = { ...this.m };
        this.flushSpace();
        // Una sección continua no puede volver al margen superior de otra columna:
        // comienza después del contenido más bajo de la sección multicolumna anterior.
        // Así se evita superponer texto al pasar de varias columnas a una o a otra retícula.
        if (this.cols.n > 1)
            this.cursor = Math.max(this.cursor, ...this.cols.bottoms);
        this.cols = { n, gap, idx: 0, top: this.cursor, bottoms: Array(n).fill(this.cursor), widths: undefined, gaps: undefined };
        if (n <= 1) {
            this.m = { ...this.baseM };
            this.baseM = null;
        }
        else
            this.applyColumn();
        return this;
    }
    /** Configura columnas DOCX de anchos explícitos (puntos) y separaciones entre columnas. */
    setColumnWidths(widths, gaps) {
        if (!Array.isArray(widths) || widths.length < 2 || widths.some((w) => !Number.isFinite(w) || w <= 0))
            throw new RangeError("Los anchos de columna deben contener al menos dos valores finitos positivos.");
        const columnGaps = gaps ?? Array(widths.length - 1).fill(18);
        if (!Array.isArray(columnGaps) || columnGaps.length !== widths.length - 1 || columnGaps.some((g) => !Number.isFinite(g) || g < 0))
            throw new RangeError("Debe indicarse una separación finita no negativa entre cada par de columnas.");
        const base = this.baseM ?? this.m;
        const available = this.page.w - base.left - base.right;
        const used = widths.reduce((sum, width) => sum + width, 0) + columnGaps.reduce((sum, gap) => sum + gap, 0);
        if (used > available + 0.01)
            throw new RangeError("Los anchos y separaciones de columnas exceden el ancho imprimible de la página.");
        if (!this.baseM)
            this.baseM = { ...this.m };
        this.flushSpace();
        if (this.cols.n > 1)
            this.cursor = Math.max(this.cursor, ...this.cols.bottoms);
        this.cols = { n: widths.length, gap: 0, idx: 0, top: this.cursor, bottoms: Array(widths.length).fill(this.cursor), widths: [...widths], gaps: [...columnGaps] };
        this.applyColumn();
        return this;
    }
    /** Márgenes de la página completa (sin tener en cuenta las columnas). */
    get pageMargins() { return this.baseM ?? this.m; }
    /** Coordenada vertical donde comienza el flujo de la columna activa. */
    get columnTop() { return this.cols.n > 1 ? this.cols.top : this.m.top; }
    /** Inicia una sección nueva (en página nueva) con tamaño y márgenes propios. */
    section(o = {}) {
        const previousSize = [this.page.w, this.page.h];
        if (o.pageSize)
            this.defaultSize = o.pageSize;
        // Si la sección no especifica orientación, conserva la de la sección anterior/documento.
        if (o.landscape !== undefined)
            this.defaultLandscape = o.landscape;
        this.baseM = null;
        this.cols = { n: 1, gap: 0, idx: 0, top: 0, bottoms: [], widths: undefined, gaps: undefined };
        if (o.margin !== undefined)
            this.m = typeof o.margin === "number" ? { top: o.margin, right: o.margin, bottom: o.margin, left: o.margin } : o.margin;
        // si la página inicial sigue vacía se reutiliza
        if (!this.page.ops.length && !this.page.floats.length && this.pages.length === 1) {
            this.pages.pop();
        }
        // OOXML puede exigir que la sección comience en una página impar o par.
        // Se conserva una página en blanco con el tamaño de la sección anterior cuando hace falta.
        const desiredParity = o.startOn === "odd" ? 0 : o.startOn === "even" ? 1 : null;
        if (desiredParity !== null && this.pages.length % 2 !== desiredParity)
            this.addPage(previousSize, false);
        this.addPage();
        if (o.columns && o.columns.n > 1) {
            if (o.columns.widths)
                this.setColumnWidths(o.columns.widths, o.columns.gaps);
            else
                this.setColumns(o.columns.n, o.columns.gap);
        }
        return this;
    }
    /** Función que dibuja encabezados y pies en cada página (se ejecuta al generar el PDF). */
    setHeaderFooter(fn) { this.headerFooter = fn; return this; }
    /** Ejecuta `fn` con la página indicada como activa (para dibujar encabezados). */
    withPage(index, fn) {
        const keep = this.page, keepY = this.cursor;
        this.page = this.pages[index];
        try {
            fn();
        }
        finally {
            this.page = keep;
            this.cursor = keepY;
        }
    }
    get margins() { return this.m; }
    /** Reserva espacio: salta de página si no caben `h` puntos. */
    ensureRoom(h) { this.ensureSpace(h); }
    get bottomLimit() { return this.bottom(); }
    get pageCount() { return this.pages.length; }
    get pageWidth() { return this.page.w; }
    get pageHeight() { return this.page.h; }
    get contentWidth() { return this.page.w - this.m.left - this.m.right; }
    get left() { return this.m.left; }
    get y() { return this.cursor; }
    set y(v) { this.cursor = v; }
    top() { return this.cols.n > 1 ? this.cols.top : this.m.top; }
    bottom() { return this.page.h - this.m.bottom; }
    ensureSpace(h) {
        if (this.pendingAfter) {
            this.cursor += this.pendingAfter;
            this.pendingAfter = 0;
        }
        if (this.cursor + h > this.bottom() && this.cursor > this.top() + 0.5)
            this.breakPage();
    }
    spacer(h) { this.flushSpace(); this.cursor += h; return this; }
    /** Aplica el espacio pendiente del párrafo anterior (antes de colocar un objeto en el flujo). */
    flushSpace() { if (this.pendingAfter) {
        this.cursor += this.pendingAfter;
        this.pendingAfter = 0;
    } }
    // ------------------------------------------------------------------ color
    fillOp(c) {
        if (this.spec.colorSpace === "cmyk")
            return this.cmykOf(c).map(pdf_js_1.num).join(" ") + " k";
        return this.rgbOf(c).map((v) => (0, pdf_js_1.num)(v / 255)).join(" ") + " rg";
    }
    strokeOp(c) {
        if (this.spec.colorSpace === "cmyk")
            return this.cmykOf(c).map(pdf_js_1.num).join(" ") + " K";
        return this.rgbOf(c).map((v) => (0, pdf_js_1.num)(v / 255)).join(" ") + " RG";
    }
    // ------------------------------------------------------------------ fuentes y texto
    resolveIn(fam, key) {
        const reg = fam.get("regular");
        if (!reg)
            return null;
        const e = fam.get(key);
        if (e)
            return { ttf: e, fauxBold: false, fauxItalic: false };
        if (key === "bolditalic") {
            const b = fam.get("bold"), i = fam.get("italic");
            if (b)
                return { ttf: b, fauxBold: false, fauxItalic: true };
            if (i)
                return { ttf: i, fauxBold: true, fauxItalic: false };
            return { ttf: reg, fauxBold: true, fauxItalic: true };
        }
        return { ttf: reg, fauxBold: key === "bold", fauxItalic: key === "italic" };
    }
    pickFont(cp, key, lang, family) {
        const ck = cp + ":" + key + ":" + (lang ?? "") + ":" + (family ?? "");
        const hit = this.pickCache.get(ck);
        if (hit)
            return hit;
        const cat = this.options.fontCatalog;
        let found = null;
        // 1) la familia que pide el texto (con sustitutas de medidas equivalentes)
        if (cat && family) {
            const f = cat.font(family, key);
            if (f && f.ttf.hasGlyph(cp))
                found = { ttf: f.ttf, fauxBold: f.fauxBold, fauxItalic: f.fauxItalic };
        }
        // 2) fuentes indicadas por el usuario (la del idioma primero)
        const base = lang?.split("-")[0];
        for (const pass of found ? [] : [0, 1]) {
            for (const fam of this.families) {
                if (pass === 0 && !(fam.lang && base && fam.lang.split("-")[0] === base))
                    continue;
                const r = this.resolveIn(fam.fonts, key);
                if (!r)
                    continue;
                if (r.ttf.hasGlyph(cp)) {
                    found = r;
                    break;
                }
            }
            if (found)
                break;
        }
        // 3) fuentes del sistema adecuadas a la escritura del carácter
        if (!found && cat) {
            const sc = (0, shape_js_1.scriptOf)(String.fromCodePoint(cp));
            for (const f of cat.fallbackFor(sc === "common" ? "latin" : sc, lang, key))
                if (f.ttf.hasGlyph(cp)) {
                    found = { ttf: f.ttf, fauxBold: f.fauxBold, fauxItalic: f.fauxItalic };
                    break;
                }
        }
        const res = found;
        if (!res) {
            const code = "U+" + cp.toString(16).toUpperCase().padStart(4, "0");
            throw new Error(`No hay una fuente instalada o configurada que contenga el carácter ${code} (${String.fromCodePoint(cp)}). Añade una fuente de respaldo con options.fallbackFonts o instala una fuente compatible con esa escritura.`);
        }
        this.pickCache.set(ck, res);
        return res;
    }
    entryOf(t) {
        let e = this.entries.get(t);
        if (!e) {
            e = { ttf: t, used: new Set(), texts: new Map(), res: `F${this.entries.size + 1}`, alloc: new Map(), dups: new Map(), nextDup: t.numGlyphs };
            this.entries.set(t, e);
        }
        return e;
    }
    mkStyle(st, color) {
        return { font: st.font ?? "regular", size: st.size ?? 11, color: color ?? st.color ?? "#000000", lang: st.lang, underline: st.underline, strike: st.strike };
    }
    spansOf(content, st) {
        const base = this.mkStyle(st);
        if (typeof content === "string")
            return [{ text: content, style: base }];
        return content.map((r) => {
            const style = { ...base };
            for (const k of ["font", "size", "color", "underline", "strike", "shift", "lang", "family", "familyEa", "familyCs", "bg", "href", "anchor"])
                if (r[k] !== undefined)
                    style[k] = r[k];
            return { text: r.text, style };
        });
    }
    layout(content, st, width) {
        return (0, textlayout_js_1.layoutParagraph)(this.spansOf(content, st), this.provider, { width, rtl: st.rtl, lineHeight: st.lineHeight ?? 1.3, firstLine: st.firstLine ?? 0, lineExact: st.lineExact, lineAtLeast: st.lineAtLeast, natural: st.lineNatural, tabs: st.tabs, tabSize: st.tabDefault });
    }
    /** Solo las escrituras índicas reordenan glifos respecto al texto: ahí hace falta ActualText. En RTL los lectores ya reordenan bien con ToUnicode. */
    /**
     * Código que se escribe en el PDF para un glifo. Si el mismo glifo representa textos distintos
     * (p. ej. la «ي» árabe y la «ی» persa), se le da otro código y se mapea con CIDToGIDMap,
     * para que copiar y buscar texto devuelva el carácter correcto.
     */
    codeFor(en, g) {
        if (en.ttf.isCff) {
            if (g.text && !en.texts.has(g.code))
                en.texts.set(g.code, g.text);
            return g.code;
        }
        const key = g.gid + "|" + g.text;
        const hit = en.alloc.get(key);
        if (hit !== undefined)
            return hit;
        const existing = en.texts.get(g.gid);
        let c = g.gid;
        if (g.text === "" || existing === undefined || existing === g.text) {
            if (g.text && existing === undefined)
                en.texts.set(g.gid, g.text);
        }
        else if (en.nextDup < 65535) {
            c = en.nextDup++;
            en.dups.set(c, g.gid);
            en.texts.set(c, g.text);
        }
        en.alloc.set(key, c);
        return c;
    }
    static COMPLEX = new Set(["devanagari", "bengali", "tamil"]);
    drawToken(tk, x, baseline) {
        if (!tk.glyphs.length)
            return;
        const st = tk.style, size = st.size, upm = tk.rf.ttf.unitsPerEm, k = size / upm;
        const entry = this.entryOf(tk.rf.ttf);
        this.page.fonts.add(entry);
        const codes = tk.glyphs.map((g) => { entry.used.add(g.gid); return this.codeFor(entry, g); });
        const by = this.page.h - (baseline - (st.shift ?? 0));
        const skew = tk.rf.fauxItalic ? "0.21" : "0";
        const hex = (c) => c.toString(16).padStart(4, "0");
        const complex = PdfDocument.COMPLEX.has(tk.script);
        const out = ["q", this.fillOp(st.color)];
        if (this.overprint && this.spec.colorSpace === "cmyk" && this.isPureK(st.color)) {
            out.push("/GSov gs");
            this.pageOverprint.add(this.page);
        }
        if (complex && tk.text.trim())
            out.push(`/Span << /ActualText ${(0, pdf_js_1.pdfText)(tk.text)} >> BDC`);
        out.push("BT", `/${entry.res} ${(0, pdf_js_1.num)(size)} Tf`);
        if (tk.rf.fauxBold)
            out.push("2 Tr", this.strokeOp(st.color), `${(0, pdf_js_1.num)(size * 0.03)} w`);
        let pen = x;
        let group = [];
        let gx = x;
        const flush = () => {
            if (!group.length)
                return;
            out.push(`1 0 ${skew} 1 ${(0, pdf_js_1.num)(gx)} ${(0, pdf_js_1.num)(by)} Tm`, `[${group.map((v) => (typeof v === "number" ? (0, pdf_js_1.num)(v) : v)).join(" ")}] TJ`);
            group = [];
        };
        for (let gi = 0; gi < tk.glyphs.length; gi++) {
            const g = tk.glyphs[gi], code = codes[gi];
            if (g.xOff !== 0 || g.yOff !== 0) {
                flush();
                out.push(`1 0 ${skew} 1 ${(0, pdf_js_1.num)(pen + g.xOff * k)} ${(0, pdf_js_1.num)(by + g.yOff * k)} Tm`, `[<${hex(code)}>] TJ`);
                gx = pen + g.xAdv * k;
            }
            else {
                if (!group.length)
                    gx = pen;
                group.push(`<${hex(code)}>`);
                const w0 = Math.round((tk.rf.ttf.advance(g.gid) * 1000) / upm), a = (g.xAdv * 1000) / upm;
                if (Math.abs(w0 - a) >= 0.05)
                    group.push(Math.round((w0 - a) * 100) / 100);
            }
            pen += g.xAdv * k;
        }
        flush();
        out.push("ET");
        if (complex && tk.text.trim())
            out.push("EMC");
        out.push("Q");
        this.page.ops.push(out.join("\n"));
    }
    /** Puntos (o guiones) de relleno entre el texto y una tabulación, alineados a la derecha del hueco. */
    drawLeader(tk, x, w, baseline) {
        const ch = { dot: ".", hyphen: "-", underscore: "_", middleDot: "\u00b7" }[tk.leader ?? ""];
        if (!ch)
            return;
        const probe = this.layout(ch, { font: tk.style.font, size: tk.style.size, color: tk.style.color, family: tk.style.family }, 1e6)[0]?.tokens[0];
        if (!probe || probe.width <= 0)
            return;
        const n = Math.floor(w / probe.width) - (ch === "." ? 0 : 0);
        if (n < 1)
            return;
        const run = this.layout(ch.repeat(n), { font: tk.style.font, size: tk.style.size, color: tk.style.color }, 1e6)[0]?.tokens[0];
        if (run)
            this.drawToken(run, x + w - run.width, baseline);
    }
    /** Dibuja una línea ya diseñada dentro de la caja [left, left+avail] con su borde superior en yTop. */
    drawLayoutLine(line, left, yTop, avail, align) {
        const rtl = line.rtl;
        const a = align === "start" ? (rtl ? "right" : "left") : align === "end" ? (rtl ? "left" : "right") : align;
        const trailShift = rtl ? line.trailing : 0;
        let x0, extra = 0;
        if (a === "right")
            x0 = left + avail - line.width - trailShift;
        else if (a === "center")
            x0 = left + (avail - line.width) / 2 - trailShift;
        else {
            x0 = left - trailShift;
            if (a === "justify" && !line.last && avail > line.width) {
                const nSp = line.tokens.filter((t) => t.kind === "space" && !t.hang).length;
                if (nSp)
                    extra = (avail - line.width) / nSp;
            }
            if (a === "justify")
                x0 = left - trailShift;
        }
        const baseline = line.natural ? yTop + line.height - line.descent : yTop + (line.height - (line.ascent + line.descent)) / 2 + line.ascent;
        let pen = x0;
        for (const tk of line.tokens) {
            const w = tk.width + (tk.kind === "space" && !tk.hang ? extra : 0);
            if (tk.style.bg && !tk.hang && tk.kind !== "break") {
                const sz = tk.style.size, tt = tk.rf.ttf;
                this.rect(pen, baseline - (tt.lineAscent / tt.unitsPerEm) * sz, w, ((tt.lineAscent + tt.lineDescent) / tt.unitsPerEm) * sz, { fill: tk.style.bg });
            }
            if (tk.kind === "word")
                this.drawToken(tk, pen, baseline);
            if (tk.style.anchor && tk.kind === "word" && !this.processedAnchors.has(tk.style)) {
                this.processedAnchors.add(tk.style);
                if (!/^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(tk.style.anchor)) {
                    this.linkWarnings.add(`Se ignoró un destino PDF con nombre no válido: ${tk.style.anchor.slice(0, 80)}.`);
                }
                else if (this.spec.pdfx) {
                    this.linkWarnings.add("Se omitieron destinos con nombre porque el perfil PDF/X seleccionado no admite navegación interactiva.");
                }
                else if (this.destinations.has(tk.style.anchor)) {
                    this.linkWarnings.add(`Se ignoró un destino PDF duplicado: ${tk.style.anchor}.`);
                }
                else {
                    this.destinations.set(tk.style.anchor, { page: this.pages.indexOf(this.page), x: pen, y: this.page.h - yTop });
                }
            }
            if (tk.style.href && tk.kind !== "break" && w > 0) {
                const href = tk.style.href;
                const internal = href.startsWith("#") && /^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(href.slice(1));
                let safe = internal;
                if (!internal) {
                    try {
                        const parsed = new URL(href);
                        safe = href.length <= 2048 && ["http:", "https:", "mailto:"].includes(parsed.protocol)
                            && !parsed.username && !parsed.password && !/[\u0000-\u0020\u007f]/.test(href);
                    }
                    catch {
                        safe = false;
                    }
                }
                if (safe && !this.spec.pdfx) {
                    const top = yTop, bottom = yTop + line.height;
                    this.page.annotations.push({ rect: [pen, this.page.h - bottom, pen + w, this.page.h - top], ...(internal ? { dest: href.slice(1) } : { uri: href }) });
                }
                else if (safe && this.spec.pdfx) {
                    this.linkWarnings.add("Se omitieron anotaciones URI o destinos internos porque el perfil PDF/X seleccionado no admite estos enlaces en la salida.");
                }
            }
            if (tk.kind === "tab" && tk.leader && w > 3)
                this.drawLeader(tk, pen, w, baseline);
            if (!tk.hang && tk.kind !== "break" && (tk.style.underline || tk.style.strike)) {
                const sz = tk.style.size, by = this.page.h - (baseline - (tk.style.shift ?? 0));
                const ln = (yy) => {
                    this.page.ops.push(`q ${this.strokeOp(tk.style.color)} ${(0, pdf_js_1.num)(sz * 0.06)} w ${(0, pdf_js_1.num)(pen)} ${(0, pdf_js_1.num)(by + yy)} m ${(0, pdf_js_1.num)(pen + w)} ${(0, pdf_js_1.num)(by + yy)} l S Q`);
                };
                if (tk.style.underline)
                    ln(-sz * 0.12);
                if (tk.style.strike)
                    ln(sz * 0.3);
            }
            pen += w;
        }
    }
    get overprint() { return this.options.overprintBlackText ?? this.spec.colorSpace === "cmyk"; }
    isPureK(c) { const k = this.cmykOf(c); return k[0] === 0 && k[1] === 0 && k[2] === 0 && k[3] === 1; }
    lineAlign(st) { return st.align ?? "start"; }
    /** Texto en posición absoluta. Devuelve la altura usada. */
    text(content, x, y, st = {}) {
        const width = st.width ?? this.page.w - x - this.m.right;
        const lines = this.layout(content, st, width);
        let yy = y;
        lines.forEach((l, i) => {
            const f = i === 0 ? st.firstLine ?? 0 : 0;
            this.drawLayoutLine(l, x + (l.rtl ? 0 : f), yy, width - f, this.lineAlign(st));
            yy += l.height;
        });
        return yy - y;
    }
    /** Prepara un párrafo sin dibujarlo: devuelve su altura y una función para dibujarlo en (x, y). */
    prepareParagraph(content, st, width) {
        const il = st.indentLeft ?? 0, ir = st.indentRight ?? 0;
        const w = width - il - ir;
        const lines = this.layout(content, st, w);
        const height = lines.reduce((a, l) => a + l.height, 0);
        const drawLines = (start, end, x, y) => {
            let yy = y;
            for (let i = start; i < end; i++) {
                const l = lines[i];
                const f = i === 0 ? st.firstLine ?? 0 : 0;
                this.drawLayoutLine(l, x + il + (l.rtl ? 0 : f), yy, w - f, this.lineAlign(st));
                yy += l.height;
            }
        };
        return {
            height, lines, draw: (x, y) => drawLines(0, lines.length, x, y), drawLines,
        };
    }
    /** Intersecciones horizontales de un contorno OOXML normalizado (regla par-impar). */
    polygonIntervals(points, y) {
        const xs = [];
        for (let i = 0; i < points.length; i++) {
            const a = points[i], b = points[(i + 1) % points.length];
            if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
                xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
            }
        }
        xs.sort((a, b) => a - b);
        const intervals = [];
        for (let i = 0; i + 1 < xs.length; i += 2)
            if (xs[i + 1] - xs[i] > 0.0001)
                intervals.push([xs[i], xs[i + 1]]);
        return intervals;
    }
    /** Devuelve las franjas horizontales que el polígono ocupa durante toda la altura de una línea. */
    polygonBandIntervals(f, y0, y1) {
        if (!f.polygon?.length || f.h <= 0)
            return [[f.x - f.dl, f.x + f.w + f.dr]];
        const top = Math.max(0, Math.min(1, (y0 - f.y) / f.h));
        const bottom = Math.max(0, Math.min(1, (y1 - f.y) / f.h));
        const samples = new Set([top, bottom, (top + bottom) / 2]);
        for (const p of f.polygon)
            if (p.y >= top && p.y <= bottom)
                samples.add(p.y);
        const ys = [...samples].sort((a, b) => a - b);
        for (let i = 0; i + 1 < ys.length; i++)
            samples.add((ys[i] + ys[i + 1]) / 2);
        const intervals = [...samples].flatMap((v) => this.polygonIntervals(f.polygon, v)
            .map(([a, b]) => [f.x + a * f.w - f.dl, f.x + b * f.w + f.dr]));
        if (!intervals.length)
            return [];
        // Fusionar intervalos solapados: cada banda de texto debe evitar la unión de
        // todas las secciones del contorno que atraviesa su altura.
        intervals.sort((a, b) => a[0] - b[0]);
        const merged = [];
        for (const interval of intervals) {
            const last = merged[merged.length - 1];
            if (last && interval[0] <= last[1] + 0.01)
                last[1] = Math.max(last[1], interval[1]);
            else
                merged.push([...interval]);
        }
        return merged;
    }
    /** Zonas ocupadas por objetos flotantes: devuelve el hueco horizontal libre para una línea en (y, h). */
    freeSpan(y, h, L, R) {
        for (let guard = 0; guard < 30; guard++) {
            const ex = this.page.floats.filter((f) => f.y - f.dt < this.cursor + h - 0.01 && f.y + f.h + f.db > this.cursor + 0.01 && f.x + f.w + f.dr > L && f.x - f.dl < R);
            if (!ex.length)
                return { l: L, r: R };
            const tb = ex.filter((f) => f.mode === "topbottom");
            if (tb.length) {
                this.cursor = Math.max(...tb.map((f) => f.y + f.h + f.db));
                this.ensureSpace(h);
                continue;
            }
            let segs = [[L, R]];
            for (const f of ex) {
                const intervals = f.polygon
                    ? this.polygonBandIntervals(f, this.cursor, this.cursor + h)
                    : [[f.x - f.dl, f.x + f.w + f.dr]];
                for (const [x0, x1] of intervals) {
                    segs = segs.flatMap(([p, q]) => (x1 <= p || x0 >= q ? [[p, q]] : [[p, Math.min(q, x0)], [Math.max(p, x1), q]].filter(([s, e]) => e - s > 1)));
                }
            }
            // wrapText=left/right restringe el flujo al lado indicado del objeto.
            // bothSides y largest eligen el tramo horizontal más ancho disponible.
            const square = ex.filter((f) => f.mode === "square");
            const side = square.find((f) => f.side === "left" || f.side === "right")?.side;
            const edgeLeft = square.length ? Math.min(...square.map((f) => f.x - f.dl)) : L;
            const edgeRight = square.length ? Math.max(...square.map((f) => f.x + f.w + f.dr)) : R;
            const eligible = side === "left" ? segs.filter(([, b]) => b <= edgeLeft + 0.01)
                : side === "right" ? segs.filter(([a]) => a >= edgeRight - 0.01) : segs;
            if ((side === "left" || side === "right") && !eligible.length) {
                // No cabe texto en el lado solicitado: continuar debajo del objeto,
                // nunca colocar texto en el lado opuesto contradiciendo wrapText.
                this.cursor = Math.max(...square.map((f) => f.y + f.h + f.db));
                this.ensureSpace(h);
                continue;
            }
            const best = eligible.sort((s1, s2) => s2[1] - s2[0] - (s1[1] - s1[0]))[0];
            if (best && best[1] - best[0] >= Math.min(40, R - L))
                return { l: best[0], r: best[1] };
            this.cursor = Math.max(...ex.map((f) => f.y + f.h + f.db));
            this.ensureSpace(h);
        }
        return { l: L, r: R };
    }
    /** Registra un objeto flotante: el texto de los párrafos siguientes lo rodeará. */
    addExclusion(r, mode, dist = { t: 0, b: 0, l: 0, r: 0 }, side = "both", polygon) {
        this.page.floats.push({ ...r, mode, side, polygon, dt: dist.t, db: dist.b, dl: dist.l, dr: dist.r });
    }
    /** Dibuja `fn` detrás del texto de la página actual. */
    behind(fn) {
        const saved = this.page.ops;
        this.page.ops = [];
        try {
            fn();
        }
        finally {
            const mine = this.page.ops;
            this.page.ops = saved;
            saved.unshift(...mine);
        }
    }
    /**
     * Coloca un objeto anclado (imagen, cuadro, tabla…) en una posición exacta, como hace Word:
     * relativa a la página, al margen, a la columna o al párrafo de anclaje.
     */
    placeObject(o, anchorY) {
        const m = this.m, PW = this.page.w, PH = this.page.h, ay = anchorY ?? this.cursor;
        const hOrig = (rel) => {
            switch (rel) {
                case "page": return [0, PW];
                case "leftMargin":
                case "insideMargin": return [0, m.left];
                case "rightMargin":
                case "outsideMargin": return [PW - m.right, PW];
                default: return [m.left, PW - m.right]; // margin, column, character
            }
        };
        const vOrig = (rel, anchor = ay) => {
            switch (rel) {
                case "page": return [0, PH];
                case "topMargin":
                case "insideMargin": return [0, m.top];
                case "bottomMargin":
                case "outsideMargin": return [PH - m.bottom, PH];
                case "paragraph":
                case "line": return [anchor, anchor];
                default: return [m.top, PH - m.bottom]; // margin
            }
        };
        const [hs, he] = hOrig(o.relH ?? "column");
        const resolveY = (anchor) => {
            const [vs, ve] = vOrig(o.relV ?? "paragraph", anchor);
            let value = vs + (o.offV ?? 0);
            if (o.alignV)
                value = o.alignV === "center" ? vs + (ve - vs - o.h) / 2 : o.alignV === "bottom" ? ve - o.h : vs;
            return value;
        };
        let x = hs + (o.offH ?? 0), y = resolveY(ay);
        if (o.alignH)
            x = o.alignH === "center" ? hs + (he - hs - o.w) / 2 : o.alignH === "right" || o.alignH === "outside" ? he - o.w : hs;
        // wp:simplePos usa coordenadas absolutas de página y prevalece sobre positionH/positionV.
        if (o.simplePos) {
            x = o.simplePos.x;
            y = o.simplePos.y;
        }
        // Los objetos top/bottom anclados a un párrafo no deben invadir el margen inferior:
        // si no caben, pasan a la siguiente columna/página junto con el párrafo de anclaje.
        const flowTop = this.cols.n > 1 ? this.cols.top : this.m.top;
        if (!o.simplePos && !o.behind && o.wrap === "topbottom" && (o.relV === "paragraph" || o.relV === "line")
            && this.cursor > flowTop + 0.5 && y + o.h + (o.dist?.b ?? 0) > this.bottomLimit) {
            this.breakPage();
            y = resolveY(this.cursor);
        }
        // el objeto se mantiene dentro de la página
        if (x + o.w > PW)
            x = PW - o.w;
        if (y + o.h > PH)
            y = PH - o.h;
        if (x < 0)
            x = 0;
        if (y < 0)
            y = 0;
        if (o.behind)
            this.behind(() => o.draw(x, y));
        else
            o.draw(x, y);
        // behindDoc places the object underneath text; it must not reserve text-flow space.
        if (!o.behind && (o.wrap === "square" || o.wrap === "topbottom"))
            this.addExclusion({ x, y, w: o.w, h: o.h }, o.wrap, o.dist, o.wrapSide ?? "both", o.polygon);
        return { x, y };
    }
    onPage(pg, fn) {
        const keep = this.page, keepY = this.cursor;
        this.page = pg;
        try {
            fn();
        }
        finally {
            this.page = keep;
            this.cursor = keepY;
        }
    }
    /** Pinta fondo y bordes de un tramo de párrafo en su página (detrás del texto). */
    paintParBox(pg, y0, y1, x0, x1, st, first, last) {
        const b = st.border ?? {}, sp = (e) => (e ? (e.space ?? 0) + e.w : 0);
        const top = y0 - (first ? sp(b.top) : 0), bot = y1 + (last ? sp(b.bottom) : 0), L = x0 - sp(b.left), R = x1 + sp(b.right);
        this.onPage(pg, () => this.behind(() => {
            if (st.shade)
                this.rect(L, top, R - L, bot - top, { fill: st.shade });
            const ln = (e, ax, ay, bx, by) => { if (e)
                this.line(ax, ay, bx, by, { stroke: e.color, lineWidth: e.w }); };
            if (first)
                ln(b.top, L, top, R, top);
            if (last)
                ln(b.bottom, L, bot, R, bot);
            ln(b.left, L, top, L, bot);
            ln(b.right, R, top, R, bot);
        }));
    }
    /** Párrafo con salto de línea y de página automáticos; rodea los objetos flotantes y evita viudas y huérfanas. */
    paragraph(content, st = {}) {
        const il = st.indentLeft ?? 0, ir = st.indentRight ?? 0;
        const width = st.width ?? this.contentWidth - il - ir;
        const gap = Math.max(this.pendingAfter, st.spaceBefore ?? 0);
        this.pendingAfter = 0;
        if (gap && !(this.naturalTop && this.cursor <= this.top() + 0.5))
            this.cursor += gap;
        const L = (0, textlayout_js_1.prepareLayout)(this.spansOf(content, st), this.provider, { width, rtl: st.rtl, lineHeight: st.lineHeight ?? 1.3, firstLine: st.firstLine ?? 0, lineExact: st.lineExact, lineAtLeast: st.lineAtLeast, natural: st.lineNatural, tabs: st.tabs, tabSize: st.tabDefault });
        const left0 = this.m.left + il, right0 = left0 + width;
        const hEst = st.lineExact ?? (st.size ?? 11) * (st.lineHeight ?? 1.3) * (st.lineNatural ? 1.2 : 1);
        const widow = st.widowControl ?? true;
        const f0 = st.firstLine ?? 0;
        const hasBox = !!(st.shade || st.border);
        const bx = { started: false, first: true, pg: this.page, y0: 0, y1: 0, x0: 0, x1: 0 };
        const note = (h) => {
            if (!hasBox)
                return;
            if (bx.started && (bx.pg !== this.page || bx.x0 !== this.m.left + il)) {
                this.paintParBox(bx.pg, bx.y0, bx.y1, bx.x0, bx.x1, st, bx.first, false);
                bx.started = false;
                bx.first = false;
            }
            if (!bx.started) {
                bx.started = true;
                bx.pg = this.page;
                bx.y0 = this.cursor;
                bx.x0 = this.m.left + il;
                bx.x1 = bx.x0 + width;
            }
            bx.y1 = this.cursor + h;
        };
        const endBox = () => { if (hasBox && bx.started)
            this.paintParBox(bx.pg, bx.y0, bx.y1, bx.x0, bx.x1, st, bx.first, true); };
        if (this.page.floats.length === 0 && (widow || st.keepLines || st.keepNext)) {
            // sin objetos flotantes: se conoce el párrafo entero y se decide dónde cortar la página
            const lines = [];
            while (!L.done) {
                const ln = L.next(Math.max(width - (lines.length === 0 ? f0 : 0), 1), il + (lines.length === 0 ? f0 : 0));
                if (!ln)
                    break;
                lines.push(ln);
            }
            const n = lines.length, total = lines.reduce((a, l) => a + l.height, 0), room = this.bottom() - this.cursor;
            let k = 0, acc = 0;
            while (k < n && acc + lines[k].height <= room + 0.01) {
                acc += lines[k].height;
                k++;
            }
            let brk = -1;
            if (k < n) {
                if (st.keepLines && total <= this.bottom() - this.top())
                    brk = 0;
                else if (widow && n >= 2)
                    brk = k <= 1 ? 0 : n - k === 1 ? (k - 1 >= 2 ? k - 1 : 0) : k;
            }
            else if (st.keepNext && total + 2 * hEst > room)
                brk = 0;
            lines.forEach((line, i) => {
                const l = line;
                if (i === brk && (brk > 0 || this.cursor > this.top() + 0.5))
                    this.breakPage();
                else
                    this.ensureSpace(l.height);
                const f = i === 0 ? f0 : 0;
                note(l.height);
                this.drawLayoutLine(l, this.m.left + il + (l.rtl ? 0 : f), this.cursor, width - f, this.lineAlign(st));
                this.cursor += l.height;
            });
            endBox();
            this.pendingAfter = st.spaceAfter ?? (st.size ?? 11) * 0.6;
            return this;
        }
        let idx = 0;
        while (!L.done) {
            this.ensureSpace(hEst);
            const lc = this.m.left + il;
            const { l, r } = this.freeSpan(this.cursor, hEst, lc, lc + width);
            const f = idx === 0 ? f0 : 0;
            const avail = r - l - f;
            const line = L.next(Math.max(avail, 1), l - this.m.left + f);
            if (!line)
                break;
            this.ensureSpace(line.height);
            note(line.height);
            this.drawLayoutLine(line, l + (line.rtl ? 0 : f), this.cursor, avail, this.lineAlign(st));
            this.cursor += line.height;
            idx++;
        }
        endBox();
        this.pendingAfter = st.spaceAfter ?? (st.size ?? 11) * 0.6;
        return this;
    }
    /** Reserva un nombre único para destinos creados por conversiones que se añaden al mismo PDF. */
    uniqueDestinationName(prefix = "destination", reservedNames = []) {
        if (this.finished)
            throw new Error("El documento ya fue generado");
        const safePrefix = prefix.replace(/[^A-Za-z0-9_.:-]/g, "_").replace(/^[^A-Za-z_]+/, "").slice(0, 48) || "destination";
        const reserved = new Set(reservedNames);
        let name;
        do {
            name = `__${safePrefix}_${++this.generatedDestinationSequence}`;
        } while (reserved.has(name) || this.destinations.has(name) || this.generatedDestinationNames.has(name));
        this.generatedDestinationNames.add(name);
        return name;
    }
    /** Añade una entrada al panel de marcadores PDF. El destino debe existir como RichSpan.anchor. */
    addOutlineItem(title, level, destination) {
        if (this.finished)
            throw new Error("El documento ya fue generado");
        const cleanTitle = title.trim();
        if (!cleanTitle || cleanTitle.length > 512 || /[\u0000-\u001f\u007f]/.test(cleanTitle))
            throw new Error("El título del marcador PDF debe tener entre 1 y 512 caracteres imprimibles.");
        if (!Number.isInteger(level) || level < 1 || level > 9)
            throw new Error("El nivel del marcador PDF debe estar entre 1 y 9.");
        if (!/^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(destination))
            throw new Error("El destino del marcador PDF no tiene un nombre válido.");
        if (this.spec.pdfx) {
            this.linkWarnings.add("Se omitieron los marcadores de navegación porque el perfil PDF/X seleccionado no admite navegación interactiva.");
            return this;
        }
        this.outlineEntries.push({ title: cleanTitle, level, destination });
        return this;
    }
    heading(str, level = 1, st = {}) {
        const size = st.size ?? [24, 18, 14, 12][Math.min(Math.max(level, 1), 4) - 1];
        if (this.cursor > this.top() + 0.5)
            this.cursor += size * 0.5;
        this.ensureSpace(size * 2.6); // evita títulos huérfanos al final de página
        return this.paragraph(str, { font: "bold", size, spaceAfter: size * 0.4, ...st });
    }
    /** Ancho (en puntos) de un texto de una línea. */
    measure(s, size = 11, font = "regular") {
        const l = (0, textlayout_js_1.layoutParagraph)([{ text: s, style: { font, size, color: "#000000" } }], this.provider, { width: 1e9 });
        return l.reduce((a, x) => Math.max(a, x.width), 0);
    }
    rule(color = "#999999") {
        this.ensureSpace(10);
        this.line(this.m.left, this.cursor + 4, this.m.left + this.contentWidth, this.cursor + 4, { stroke: color, lineWidth: 0.7 });
        this.cursor += 10;
        return this;
    }
    // ------------------------------------------------------------------ formas
    paint(s, close = false) {
        const hasFill = s.fill !== undefined, hasStroke = s.stroke !== undefined || !hasFill;
        const pre = [];
        if (hasFill)
            pre.push(this.fillOp(s.fill));
        if (hasStroke) {
            pre.push(this.strokeOp(s.stroke ?? "#000000"), `${(0, pdf_js_1.num)(s.lineWidth ?? 1)} w`);
            if (s.dash)
                pre.push(`[${s.dash.map(pdf_js_1.num).join(" ")}] 0 d`);
        }
        const op = hasFill && hasStroke ? (close ? "b" : "B") : hasFill ? "f" : close ? "s" : "S";
        return pre.join("\n") + "\n@PATH@\n" + op;
    }
    emit(path, s, close = false) {
        this.page.ops.push("q\n" + this.paint(s, close).replace("@PATH@", path) + "\nQ");
    }
    py(y) { return this.page.h - y; }
    rect(x, y, w, h, s = {}) {
        this.emit(`${(0, pdf_js_1.num)(x)} ${(0, pdf_js_1.num)(this.py(y + h))} ${(0, pdf_js_1.num)(w)} ${(0, pdf_js_1.num)(h)} re`, s);
        return this;
    }
    line(x1, y1, x2, y2, s = {}) {
        this.emit(`${(0, pdf_js_1.num)(x1)} ${(0, pdf_js_1.num)(this.py(y1))} m ${(0, pdf_js_1.num)(x2)} ${(0, pdf_js_1.num)(this.py(y2))} l`, { stroke: "#000000", ...s, fill: undefined });
        return this;
    }
    polygon(pts, s = {}, close = true) {
        const path = pts.map(([x, y], i) => `${(0, pdf_js_1.num)(x)} ${(0, pdf_js_1.num)(this.py(y))} ${i ? "l" : "m"}`).join(" ") + (close ? " h" : "");
        this.emit(path, s, false);
        return this;
    }
    ellipse(cx, cy, rx, ry, s = {}) {
        const k = 0.5522847498;
        const P = (x, y) => `${(0, pdf_js_1.num)(cx + x)} ${(0, pdf_js_1.num)(this.py(cy + y))}`;
        const path = `${P(rx, 0)} m ${P(rx, ry * k)} ${P(rx * k, ry)} ${P(0, ry)} c ${P(-rx * k, ry)} ${P(-rx, ry * k)} ${P(-rx, 0)} c ${P(-rx, -ry * k)} ${P(-rx * k, -ry)} ${P(0, -ry)} c ${P(rx * k, -ry)} ${P(rx, -ry * k)} ${P(rx, 0)} c h`;
        this.emit(path, s);
        return this;
    }
    circle(cx, cy, r, s = {}) { return this.ellipse(cx, cy, r, r, s); }
    // ------------------------------------------------------------------ imágenes
    xobj(w, h, cs, data, extra = "") {
        return this.w.addStream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /${cs} /BitsPerComponent 8 ${extra}`, Buffer.from(data));
    }
    registerImage(buf) {
        const key = (0, node_crypto_1.createHash)("sha1").update(buf).digest("hex");
        const hit = this.images.get(key);
        if (hit)
            return hit;
        const target = this.spec.colorSpace;
        const name = `Im${this.images.size + 1}`;
        const mk = (obj, w, h, cs, o = {}) => ({ name, obj, w, h, cs, dpi: null, hasAlpha: false, converted: false, profile: "—", tac: null, placements: [], ...o });
        let res;
        if ((0, jpeg_js_1.isJpeg)(buf)) {
            const info = (0, jpeg_js_1.jpegInfo)(buf);
            const csName = { 1: "DeviceGray", 3: "DeviceRGB", 4: "DeviceCMYK" }[info.components];
            if (!csName)
                throw new Error("JPEG con un número de componentes no soportado");
            const prof = info.components === 3 ? this.parseIcc(info.icc, "RGB ") : info.components === 4 ? this.parseIcc(info.icc, "CMYK") : null;
            const pname = prof ? prof.description() || "perfil incrustado" : "ninguno";
            let convert = false;
            if (info.components === 3)
                convert = target === "cmyk" || (!!prof && !this.isSrgbLike(prof));
            else if (info.components === 4)
                convert = target === "rgb" || (!!prof && !!this.outCmyk && !prof.buf.equals(this.outCmyk.buf));
            if (!convert) {
                const decode = info.components === 4 && info.adobe ? "/Decode [1 0 1 0 1 0 1 0] " : "";
                const obj = this.w.addStream(`/Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /${csName} /BitsPerComponent 8 /Filter /DCTDecode ${decode}`, buf, false);
                res = mk(obj, info.width, info.height, csName, { dpi: info.dpi, profile: pname });
            }
            else {
                const dj = (0, jpeg_js_1.decodeJpeg)(buf);
                let out, cs;
                if (dj.components === 3) {
                    out = this.convertPixels(dj.data, "RGB ", prof);
                    cs = target === "cmyk" ? "DeviceCMYK" : "DeviceRGB";
                }
                else {
                    out = this.convertPixels(dj.data, "CMYK", prof);
                    cs = target === "cmyk" ? "DeviceCMYK" : "DeviceRGB";
                }
                res = mk(this.xobj(dj.width, dj.height, cs, out), dj.width, dj.height, cs, { dpi: info.dpi, converted: true, profile: pname, tac: cs === "DeviceCMYK" ? PdfDocument.maxTac(out) : null });
            }
        }
        else if ((0, png_js_1.isPng)(buf) || (0, gif_js_1.isGif)(buf) || (0, bmp_js_1.isBmp)(buf)) {
            const img = (0, png_js_1.isPng)(buf) ? (0, png_js_1.decodePng)(buf) : (0, gif_js_1.isGif)(buf) ? (0, gif_js_1.decodeGif)(buf) : (0, bmp_js_1.decodeBmp)(buf);
            const data = img.data;
            let alpha = img.alpha;
            if (alpha && alpha.every((a) => a === 255))
                alpha = null;
            const useSmask = !!alpha && this.spec.transparency;
            if (alpha && !useSmask) {
                // Sin transparencia (PDF/A-1, PDF/X-1a/3): se mezcla con fondo blanco
                for (let i = 0; i < alpha.length; i++)
                    for (let k = 0; k < img.channels; k++) {
                        const j = i * img.channels + k;
                        data[j] = Math.round((data[j] * alpha[i]) / 255 + 255 * (1 - alpha[i] / 255));
                    }
            }
            const prof = img.channels === 3 ? this.parseIcc(img.icc, "RGB ") : null;
            let cs = "DeviceGray", out = data, converted = false;
            if (img.channels === 3) {
                if (target === "cmyk") {
                    out = this.convertPixels(data, "RGB ", prof);
                    cs = "DeviceCMYK";
                    converted = true;
                }
                else {
                    cs = "DeviceRGB";
                    if (prof && !this.isSrgbLike(prof)) {
                        out = this.convertPixels(data, "RGB ", prof);
                        converted = true;
                    }
                }
            }
            const sm = useSmask ? this.xobj(img.width, img.height, "DeviceGray", alpha) : 0;
            res = mk(this.xobj(img.width, img.height, cs, out, sm ? `/SMask ${sm} 0 R ` : ""), img.width, img.height, cs, {
                dpi: img.dpi ?? null, hasAlpha: !!alpha, converted, profile: prof ? prof.description() || "perfil incrustado" : "ninguno", tac: cs === "DeviceCMYK" ? PdfDocument.maxTac(out) : null,
            });
        }
        else
            throw new Error("Formato de imagen no soportado (JPG, PNG, GIF o BMP)");
        this.images.set(key, res);
        return res;
    }
    image(src, o = {}) {
        const im = this.registerImage(typeof src === "string" ? (0, node_fs_1.readFileSync)(src) : src);
        const cr = o.crop, visFrac = cr ? Math.max(0.01, 1 - cr.l - cr.r) : 1, visFracV = cr ? Math.max(0.01, 1 - cr.t - cr.b) : 1;
        const ratio = (im.h * visFracV) / (im.w * visFrac);
        let w = o.width, h = o.height;
        if (w === undefined && h === undefined) {
            w = Math.min(im.w * visFrac * 0.75, this.contentWidth);
            h = w * ratio;
        }
        else if (w === undefined)
            w = h / ratio;
        else if (h === undefined)
            h = w * ratio;
        const flow = o.y === undefined;
        // al girar, el objeto ocupa su caja envolvente
        const th = ((o.rotate ?? 0) * Math.PI) / 180;
        const bw = o.rotate ? Math.abs(w * Math.cos(th)) + Math.abs(h * Math.sin(th)) : w;
        const bh = o.rotate ? Math.abs(w * Math.sin(th)) + Math.abs(h * Math.cos(th)) : h;
        if (flow) {
            const avail = this.bottom() - this.top();
            if (bh > avail) {
                const k = avail / bh;
                w *= k;
                h *= k;
            }
            this.ensureSpace(Math.min(bh, avail));
        }
        let x = o.x ?? (o.align === "center" ? this.m.left + (this.contentWidth - bw) / 2 : o.align === "right" ? this.m.left + this.contentWidth - bw : this.m.left);
        let y = o.y ?? this.cursor;
        if (flow && o.rotate) {
            x += (bw - w) / 2;
            y += (bh - h) / 2;
        }
        this.page.images.set(im.name, im.obj);
        im.placements.push({ w: w, h: h });
        // matriz de dibujo: imagen completa (más grande si hay recorte) recortada a la caja visible
        const fw = w / visFrac, fh = h / visFracV;
        const fx = x - (cr ? cr.l * fw : 0), fy = y - (cr ? cr.t * fh : 0);
        let pre = "", post = "";
        if (o.rotate) {
            const a = (-o.rotate * Math.PI) / 180, cx = x + w / 2, cy = this.py(y + h / 2);
            pre = `q 1 0 0 1 ${(0, pdf_js_1.num)(cx)} ${(0, pdf_js_1.num)(cy)} cm ${(0, pdf_js_1.num)(Math.cos(a))} ${(0, pdf_js_1.num)(Math.sin(a))} ${(0, pdf_js_1.num)(-Math.sin(a))} ${(0, pdf_js_1.num)(Math.cos(a))} 0 0 cm 1 0 0 1 ${(0, pdf_js_1.num)(-cx)} ${(0, pdf_js_1.num)(-cy)} cm `;
            post = " Q";
        }
        const clip = cr ? `${(0, pdf_js_1.num)(x)} ${(0, pdf_js_1.num)(this.py(y + h))} ${(0, pdf_js_1.num)(w)} ${(0, pdf_js_1.num)(h)} re W n ` : "";
        this.page.ops.push(`${pre}q ${clip}${(0, pdf_js_1.num)(fw)} 0 0 ${(0, pdf_js_1.num)(fh)} ${(0, pdf_js_1.num)(fx)} ${(0, pdf_js_1.num)(this.py(fy + fh))} cm /${im.name} Do Q${post}`);
        if (flow)
            this.cursor += (o.rotate ? bh : h) + 8;
        return { x, y, width: w, height: h };
    }
    // ------------------------------------------------------------------ tablas
    table(o) {
        if (!o || typeof o !== "object" || !Array.isArray(o.rows)) {
            throw new TypeError("La tabla requiere una opción rows que sea un arreglo de filas.");
        }
        if (o.headers !== undefined && !Array.isArray(o.headers)) {
            throw new TypeError("headers debe ser un arreglo de valores de celda.");
        }
        const validAlign = (v) => typeof v === "string" && ["left", "center", "right", "start", "end", "justify"].includes(v);
        const validVAlign = (v) => v === "top" || v === "center" || v === "bottom";
        const validColor = (v) => typeof v === "string"
            || (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n)))
            || (!!v && typeof v === "object" && ["c", "m", "y", "k"].every((key) => typeof v[key] === "number" && Number.isFinite(v[key])));
        const spanOf = (v) => typeof v === "object" ? v.colSpan ?? 1 : 1;
        const logicalColumns = (row) => row.reduce((n, v) => n + spanOf(v), 0);
        const validCell = (v) => {
            if (typeof v === "string")
                return true;
            if (typeof v === "number")
                return Number.isFinite(v);
            if (!v || typeof v !== "object" || Array.isArray(v))
                return false;
            const cell = v;
            return (typeof cell.text === "string" || (typeof cell.text === "number" && Number.isFinite(cell.text)))
                && (cell.bold === undefined || typeof cell.bold === "boolean")
                && (cell.fontSize === undefined || (typeof cell.fontSize === "number" && Number.isFinite(cell.fontSize) && cell.fontSize > 0))
                && (cell.align === undefined || validAlign(cell.align))
                && (cell.valign === undefined || validVAlign(cell.valign))
                && (cell.colSpan === undefined || (Number.isInteger(cell.colSpan) && cell.colSpan >= 1))
                && (cell.fill === undefined || validColor(cell.fill))
                && (cell.color === undefined || validColor(cell.color));
        };
        if (o.headers?.some((v) => typeof v !== "string" && !(!!v && typeof v === "object" && !Array.isArray(v) && validCell(v)))) {
            throw new TypeError("headers debe contener cadenas u objetos TableCell válidos con text.");
        }
        for (let r = 0; r < o.rows.length; r++) {
            const row = o.rows[r];
            if (!Array.isArray(row) || row.some((v) => !validCell(v))) {
                throw new TypeError(`La fila ${r + 1} debe ser un arreglo de cadenas o números finitos, u objetos TableCell válidos con text.`);
            }
        }
        const size = o.fontSize ?? 10, pad = o.padding ?? 4;
        if (!Number.isFinite(size) || size <= 0)
            throw new RangeError("fontSize debe ser un número finito mayor que cero.");
        if (!Number.isFinite(pad) || pad < 0)
            throw new RangeError("padding debe ser un número finito no negativo.");
        const ncols = Math.max(o.headers ? logicalColumns(o.headers) : 0, ...o.rows.map(logicalColumns));
        if (!ncols)
            return this;
        const totalW = o.width ?? this.contentWidth, x0 = o.x ?? this.m.left;
        if (!Number.isFinite(totalW) || totalW <= 0)
            throw new RangeError("width debe ser un número finito mayor que cero.");
        if (!Number.isFinite(x0) || !Number.isFinite(x0 + totalW))
            throw new RangeError("x y el extremo derecho de la tabla deben ser números finitos.");
        const weights = o.columnWidths ?? Array(ncols).fill(1);
        if (!Array.isArray(weights) || weights.length !== ncols
            || weights.some((wt) => !Number.isFinite(wt) || wt <= 0)) {
            throw new RangeError("columnWidths debe contener un peso finito mayor que cero por cada columna.");
        }
        const sum = weights.reduce((a, b) => a + b, 0);
        if (!Number.isFinite(sum) || sum <= 0)
            throw new RangeError("La suma de columnWidths debe ser finita y mayor que cero.");
        const widths = weights.map((wt) => (wt / sum) * totalW);
        if (widths.some((w) => !Number.isFinite(w) || w <= 2 * pad)) {
            throw new RangeError("El ancho de cada columna debe ser mayor que el doble del padding.");
        }
        if (o.align !== undefined && (!Array.isArray(o.align) || o.align.length > ncols
            || o.align.some((a) => !["left", "center", "right", "start", "end", "justify"].includes(a)))) {
            throw new TypeError("align debe contener alineaciones válidas y no superar el número de columnas.");
        }
        if (o.valign !== undefined && (!Array.isArray(o.valign) || o.valign.length > ncols
            || o.valign.some((a) => !["top", "center", "bottom"].includes(a)))) {
            throw new TypeError("valign debe contener valores top, center o bottom y no superar el número de columnas.");
        }
        const border = o.borderColor ?? "#999999";
        let repeatedHeaderHeight = 0;
        const draw = (cells, header, idx) => {
            const cellOptions = Array.from({ length: ncols }, () => ({ text: "" }));
            const spans = Array(ncols).fill(1);
            const covered = Array(ncols).fill(false);
            let logicalColumn = 0;
            for (const value of cells) {
                const cell = typeof value === "object" ? value : { text: value };
                const span = cell.colSpan ?? 1;
                if (logicalColumn + span > ncols)
                    throw new RangeError("colSpan supera el número de columnas de la tabla.");
                cellOptions[logicalColumn] = cell;
                spans[logicalColumn] = span;
                for (let offset = 1; offset < span; offset++)
                    covered[logicalColumn + offset] = true;
                logicalColumn += span;
            }
            const spanWidth = (index) => widths.slice(index, index + spans[index]).reduce((a, b) => a + b, 0);
            const remaining = Array.from({ length: ncols }, (_, i) => {
                if (covered[i])
                    return [];
                const cell = cellOptions[i];
                const st = {
                    font: header || cell.bold ? "bold" : "regular",
                    size: cell.fontSize ?? size, lineHeight: 1.25,
                    color: cell.color ?? (header ? o.headerColor ?? "#000000" : "#000000"),
                    rtl: o.rtl, lang: o.lang,
                };
                return this.layout(String(cell.text), st, spanWidth(i) - 2 * pad);
            });
            if (header)
                repeatedHeaderHeight = Math.max(0, ...remaining.map((lines) => lines.reduce((height, line) => height + line.height, 0))) + 2 * pad;
            // Mantiene juntas las filas que caben en una página completa después de reservar
            // el espacio de la cabecera repetida. Las filas más altas siguen fragmentándose.
            if (!header && o.keepRows) {
                const rowHeight = Math.max(0, ...remaining.map((lines) => lines.reduce((height, line) => height + line.height, 0))) + 2 * pad;
                const pageCapacity = this.bottom() - this.top() - (o.headers ? repeatedHeaderHeight : 0);
                const available = this.bottom() - this.cursor;
                if (rowHeight <= pageCapacity + 0.01 && rowHeight > available + 0.01 && this.cursor > this.top() + 0.5) {
                    this.addPage();
                    if ((o.repeatHeader ?? true) && o.headers)
                        draw(o.headers, true, -1);
                }
            }
            let first = true;
            // Una fila alta se divide en fragmentos: nunca se dibuja fuera del área imprimible.
            // Cada columna conserva su orden de líneas; el alto de cada fragmento lo determina la
            // columna que más texto necesita en ese fragmento.
            let stalledPage = -1;
            while (first || remaining.some((ls) => ls.length > 0)) {
                const available = this.bottom() - this.cursor - 2 * pad;
                const chunks = remaining.map((ls) => {
                    let height = 0, count = 0;
                    while (count < ls.length && height + ls[count].height <= available + 0.01) {
                        height += ls[count].height;
                        count++;
                    }
                    return ls.splice(0, count);
                });
                if (chunks.every((part) => part.length === 0) && (remaining.some((ls) => ls.length > 0) || available < -0.01)) {
                    if (this.pages.length === stalledPage || this.cursor <= this.top() + 0.5 && stalledPage >= 0) {
                        throw new Error("La fila de tabla no cabe en el área imprimible ni siquiera después de repetir la cabecera.");
                    }
                    if (this.cursor > this.top() + 0.5) {
                        this.addPage();
                        if ((o.repeatHeader ?? true) && o.headers && !header)
                            draw(o.headers, true, -1);
                        stalledPage = this.pages.length;
                        continue;
                    }
                    throw new Error("La altura útil de página es insuficiente para una línea de tabla.");
                }
                const h = Math.max(0, ...chunks.map((part) => part.reduce((a, l) => a + l.height, 0))) + 2 * pad;
                // en tablas RTL las columnas se disponen de derecha a izquierda
                let cx = o.rtl ? x0 + totalW : x0;
                for (let i = 0; i < ncols; i++) {
                    if (covered[i])
                        continue;
                    const cell = cellOptions[i];
                    const cellWidth = spanWidth(i);
                    const fill = cell.fill ?? (header ? o.headerFill ?? "#E6E6E6" : o.zebra && idx % 2 === 1 ? o.zebra : undefined);
                    const colX = o.rtl ? cx - cellWidth : cx;
                    this.rect(colX, this.cursor, cellWidth, h, { fill, stroke: border, lineWidth: 0.5 });
                    const cellHeight = chunks[i].reduce((height, line) => height + line.height, 0);
                    const freeHeight = Math.max(0, h - 2 * pad - cellHeight);
                    const valign = cell.valign ?? o.valign?.[i] ?? "top";
                    let yy = this.cursor + pad + (valign === "center" ? freeHeight / 2 : valign === "bottom" ? freeHeight : 0);
                    for (const l of chunks[i]) {
                        this.drawLayoutLine(l, colX + pad, yy, cellWidth - 2 * pad, cell.align ?? o.align?.[i] ?? "start");
                        yy += l.height;
                    }
                    cx += o.rtl ? -cellWidth : cellWidth;
                }
                this.cursor += h;
                first = false;
                stalledPage = -1;
                if (remaining.some((ls) => ls.length > 0)) {
                    this.addPage();
                    if ((o.repeatHeader ?? true) && o.headers && !header)
                        draw(o.headers, true, -1);
                    stalledPage = this.pages.length;
                }
            }
        };
        if (o.headers)
            draw(o.headers, true, -1);
        o.rows.forEach((r, i) => draw(r, false, i));
        this.cursor += 10;
        return this;
    }
    // ------------------------------------------------------------------ gráficos
    place(h, x, y) {
        if (y !== undefined)
            return { x: x ?? this.m.left, y, flow: false };
        this.ensureSpace(h);
        return { x: x ?? this.m.left, y: this.cursor, flow: true };
    }
    label(s, x, yc, o = {}) {
        const size = o.size ?? 8, st = { size, font: o.font, color: o.color ?? "#333333", lineHeight: 1.25 };
        const lines = this.layout(s, st, 1e6);
        const l = lines[0], w = l.width;
        const left = o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x;
        this.drawLayoutLine(l, left, yc - l.height / 2, w + 1, "left");
    }
    fit(s, maxW, size) {
        if (this.measure(s, size) <= maxW)
            return s;
        const cs = Array.from(s);
        while (cs.length > 1 && this.measure(cs.join("") + "...", size) > maxW)
            cs.pop();
        return cs.join("") + "...";
    }
    barChart(o) {
        const W = o.width ?? this.contentWidth, H = o.height ?? 200;
        const { x, y, flow } = this.place(H, o.x, o.y);
        const top = y + (o.title ? 24 : 8), bottom = y + H - 22, left = x + 44, right = x + W - 8;
        if (o.title)
            this.label(o.title, x + W / 2, y + 10, { size: 12, font: "bold", align: "center", color: "#000000" });
        const vals = o.data.map((d) => d.value);
        const sc = niceScale(Math.min(0, ...vals), Math.max(0, ...vals), 5);
        const yOf = (v) => bottom - ((v - sc.min) / (sc.max - sc.min)) * (bottom - top);
        for (let v = sc.min; v <= sc.max + sc.step / 1000; v += sc.step) {
            this.line(left, yOf(v), right, yOf(v), { stroke: "#DDDDDD", lineWidth: 0.5 });
            this.label(fmt(v), left - 4, yOf(v), { align: "right" });
        }
        this.line(left, yOf(0), right, yOf(0), { stroke: "#666666", lineWidth: 0.8 });
        const slot = (right - left) / o.data.length, bw = slot * 0.6;
        o.data.forEach((d, i) => {
            const x0 = left + slot * i + (slot - bw) / 2;
            this.rect(x0, Math.min(yOf(d.value), yOf(0)), bw, Math.abs(yOf(d.value) - yOf(0)), { fill: d.color ?? o.color ?? exports.PALETTE[0] });
            this.label(this.fit(d.label, slot - 2, 8), left + slot * (i + 0.5), bottom + 11, { align: "center" });
            if (o.showValues)
                this.label(fmt(d.value), left + slot * (i + 0.5), yOf(Math.max(d.value, 0)) - 7, { align: "center" });
        });
        if (flow)
            this.cursor += H + 10;
        return this;
    }
    /** Barras con varias series (agrupadas o apiladas) y leyenda. */
    groupedBarChart(o) {
        const W = o.width ?? this.contentWidth, H = o.height ?? 220;
        const { x, y, flow } = this.place(H, o.x, o.y);
        const legendH = o.series.length > 1 ? 16 : 0;
        const top = y + (o.title ? 24 : 8) + legendH, bottom = y + H - 22, left = x + 44, right = x + W - 8;
        if (o.title)
            this.label(o.title, x + W / 2, y + 10, { size: 12, font: "bold", align: "center", color: "#000000" });
        const n = o.labels.length || Math.max(...o.series.map((s) => s.values.length));
        let lo = 0, hi = 0;
        for (let i = 0; i < n; i++) {
            if (o.stacked) {
                let pos = 0, neg = 0;
                for (const s of o.series) {
                    const v = s.values[i] ?? 0;
                    if (v >= 0)
                        pos += v;
                    else
                        neg += v;
                }
                hi = Math.max(hi, pos);
                lo = Math.min(lo, neg);
            }
            else
                for (const s of o.series) {
                    const v = s.values[i] ?? 0;
                    hi = Math.max(hi, v);
                    lo = Math.min(lo, v);
                }
        }
        const sc = niceScale(lo, hi, 5);
        const yOf = (v) => bottom - ((v - sc.min) / (sc.max - sc.min)) * (bottom - top);
        for (let v = sc.min; v <= sc.max + sc.step / 1000; v += sc.step) {
            this.line(left, yOf(v), right, yOf(v), { stroke: "#DDDDDD", lineWidth: 0.5 });
            this.label(fmt(v), left - 4, yOf(v), { align: "right" });
        }
        this.line(left, yOf(0), right, yOf(0), { stroke: "#666666", lineWidth: 0.8 });
        const slot = (right - left) / n, gw = slot * 0.72;
        const bw = o.stacked ? gw : gw / o.series.length;
        for (let i = 0; i < n; i++) {
            const gx = left + slot * i + (slot - gw) / 2;
            let posBase = 0, negBase = 0;
            o.series.forEach((s, si) => {
                const v = s.values[i] ?? 0, c = s.color ?? exports.PALETTE[si % exports.PALETTE.length];
                let y0, y1;
                if (o.stacked) {
                    if (v >= 0) {
                        y0 = posBase;
                        y1 = posBase + v;
                        posBase = y1;
                    }
                    else {
                        y0 = negBase;
                        y1 = negBase + v;
                        negBase = y1;
                    }
                }
                else {
                    y0 = 0;
                    y1 = v;
                }
                const bx = o.stacked ? gx : gx + bw * si;
                this.rect(bx, Math.min(yOf(y0), yOf(y1)), bw, Math.abs(yOf(y1) - yOf(y0)), { fill: c, stroke: "#FFFFFF", lineWidth: 0.4 });
            });
            this.label(this.fit(o.labels[i] ?? "", slot - 2, 8), left + slot * (i + 0.5), bottom + 11, { align: "center" });
        }
        if (legendH) {
            let lx = left;
            o.series.forEach((s, si) => {
                this.rect(lx, y + (o.title ? 24 : 8) + 3, 8, 8, { fill: s.color ?? exports.PALETTE[si % exports.PALETTE.length] });
                this.label(s.name, lx + 12, y + (o.title ? 24 : 8) + 7);
                lx += 20 + this.measure(s.name, 8) + 10;
            });
        }
        if (flow)
            this.cursor += H + 10;
        return this;
    }
    lineChart(o) {
        const W = o.width ?? this.contentWidth, H = o.height ?? 220;
        const { x, y, flow } = this.place(H, o.x, o.y);
        const legendH = o.series.length > 1 ? 16 : 0;
        const top = y + (o.title ? 24 : 8) + legendH, bottom = y + H - 22, left = x + 44, right = x + W - 12;
        if (o.title)
            this.label(o.title, x + W / 2, y + 10, { size: 12, font: "bold", align: "center", color: "#000000" });
        const all = o.series.flatMap((s) => s.values);
        const sc = niceScale(Math.min(...all), Math.max(...all), 5);
        const yOf = (v) => bottom - ((v - sc.min) / (sc.max - sc.min)) * (bottom - top);
        for (let v = sc.min; v <= sc.max + sc.step / 1000; v += sc.step) {
            this.line(left, yOf(v), right, yOf(v), { stroke: "#DDDDDD", lineWidth: 0.5 });
            this.label(fmt(v), left - 4, yOf(v), { align: "right" });
        }
        this.line(left, bottom, right, bottom, { stroke: "#666666", lineWidth: 0.8 });
        const n = o.labels.length;
        const xOf = (i) => left + 12 + (n > 1 ? ((right - left - 24) * i) / (n - 1) : (right - left - 24) / 2);
        const slot = (right - left) / n;
        o.labels.forEach((l, i) => this.label(this.fit(l, slot - 2, 8), xOf(i), bottom + 11, { align: "center" }));
        o.series.forEach((s, si) => {
            const c = s.color ?? exports.PALETTE[si % exports.PALETTE.length];
            this.polygon(s.values.map((v, i) => [xOf(i), yOf(v)]), { stroke: c, lineWidth: 1.8 }, false);
            s.values.forEach((v, i) => this.circle(xOf(i), yOf(v), 2.6, { fill: c }));
        });
        if (legendH) {
            let lx = left;
            o.series.forEach((s, si) => {
                this.rect(lx, y + (o.title ? 24 : 8) + 3, 8, 8, { fill: s.color ?? exports.PALETTE[si % exports.PALETTE.length] });
                this.label(s.name, lx + 12, y + (o.title ? 24 : 8) + 7);
                lx += 20 + this.measure(s.name, 8) + 10;
            });
        }
        if (flow)
            this.cursor += H + 10;
        return this;
    }
    pieChart(o) {
        const W = o.width ?? this.contentWidth, H = o.height ?? 200;
        const { x, y, flow } = this.place(H, o.x, o.y);
        const tH = o.title ? 24 : 6;
        if (o.title)
            this.label(o.title, x + W / 2, y + 10, { size: 12, font: "bold", align: "center", color: "#000000" });
        const r = Math.min(H - tH - 6, W * 0.5) / 2, cx = x + r + 12, cy = y + tH + r;
        const total = o.data.reduce((a, d) => a + Math.max(d.value, 0), 0) || 1;
        let ang = -Math.PI / 2;
        o.data.forEach((d, i) => {
            const sweep = (Math.max(d.value, 0) / total) * Math.PI * 2;
            if (sweep <= 0)
                return;
            const steps = Math.max(2, Math.ceil(sweep / 0.05));
            const pts = [[cx, cy]];
            for (let k = 0; k <= steps; k++)
                pts.push([cx + r * Math.cos(ang + (sweep * k) / steps), cy + r * Math.sin(ang + (sweep * k) / steps)]);
            this.polygon(pts, { fill: d.color ?? exports.PALETTE[i % exports.PALETTE.length], stroke: "#FFFFFF", lineWidth: 1 });
            ang += sweep;
        });
        const lx = cx + r + 24;
        o.data.forEach((d, i) => {
            const ly = y + tH + 8 + i * 15;
            this.rect(lx, ly - 4, 9, 9, { fill: d.color ?? exports.PALETTE[i % exports.PALETTE.length] });
            this.label(this.fit(`${d.label} (${Math.round((Math.max(d.value, 0) / total) * 1000) / 10}%)`, x + W - lx - 14, 9), lx + 14, ly, { size: 9 });
        });
        if (flow)
            this.cursor += H + 10;
        return this;
    }
    // ------------------------------------------------------------------ salida
    datePdf() {
        const d = this.date, p = (n) => String(n).padStart(2, "0");
        return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}+00'00'`;
    }
    xmp(title) {
        const e = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const iso = this.date.toISOString().replace(/\.\d{3}Z$/, "+00:00");
        const o = this.options;
        let d = `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${e(title)}</rdf:li></rdf:Alt></dc:title>`;
        if (o.author)
            d += `<dc:creator><rdf:Seq><rdf:li>${e(o.author)}</rdf:li></rdf:Seq></dc:creator>`;
        if (o.subject)
            d += `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${e(o.subject)}</rdf:li></rdf:Alt></dc:description>`;
        d += `</rdf:Description>`;
        d += `<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>${e(config_js_1.PRODUCER)}</pdf:Producer>${o.keywords ? `<pdf:Keywords>${e(o.keywords)}</pdf:Keywords>` : ""}</rdf:Description>`;
        d += `<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>${e(o.creator ?? config_js_1.PRODUCER)}</xmp:CreatorTool><xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:MetadataDate>${iso}</xmp:MetadataDate></rdf:Description>`;
        if (this.spec.pdfa)
            d += `<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>${this.spec.pdfa}</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>`;
        if (this.spec.pdfx === "4")
            d += `<rdf:Description rdf:about="" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/"><pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion></rdf:Description>`;
        return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${d}</rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>`;
    }
    buildFont(en) {
        const w = this.w, t = en.ttf;
        const tag = (0, node_crypto_1.createHash)("md5").update(t.postScriptName + en.res).digest("hex").slice(0, 6).toUpperCase().replace(/[0-9]/g, (c) => "GHIJKLMNOP"[+c]);
        const base = `${tag}+${t.postScriptName}`;
        const k = 1000 / t.unitsPerEm, r = (v) => Math.round(v * k);
        let sub, ff;
        if (t.isCff) {
            sub = t.subsetCff(en.used);
            ff = w.addStream("/Subtype /CIDFontType0C", sub);
        }
        else {
            sub = t.subset(en.used);
            ff = w.addStream(`/Length1 ${sub.length}`, sub);
        }
        const flags = 32 | (t.isFixedPitch ? 1 : 0) | (t.italicAngle !== 0 ? 64 : 0);
        const gids = [...en.used].sort((a, b) => a - b);
        // CIDSet: mapa de bits con los CID presentes en la fuente recortada (obligatorio en PDF/A-1, y exacto porque el recorte renumera glifos)
        const cids = [...gids.map((g) => t.codeOf(g)), ...en.dups.keys()];
        const cidBits = Buffer.alloc((Math.max(...cids) >> 3) + 1);
        for (const c of cids)
            cidBits[c >> 3] |= 0x80 >> (c & 7);
        const withCidSet = this.spec.pdfa === 1 || (!t.isCff && !this.spec.pdfa); // obligatorio en PDF/A-1; opcional (y se omite) en PDF/A-2/3; en CFF el programa conserva todos los glifos
        const cidSetRef = withCidSet ? ` /CIDSet ${w.addStream("", cidBits)} 0 R` : "";
        const fd = w.add(`<< /Type /FontDescriptor /FontName /${base} /Flags ${flags} /FontBBox [${t.bbox.map(r).join(" ")}] /ItalicAngle ${t.italicAngle} /Ascent ${r(t.lineAscent)} /Descent ${r(-t.lineDescent)} /CapHeight ${r(t.capHeight)} /StemV 80${cidSetRef} /${t.isCff ? "FontFile3" : "FontFile2"} ${ff} 0 R >>`);
        const W = [...gids.map((g) => `${t.codeOf(g)} [${r(t.advance(g))}]`), ...[...en.dups.entries()].sort((a, b) => a[0] - b[0]).map(([c, g]) => `${c} [${r(t.advance(g))}]`)].join(" ");
        let c2g = "";
        if (!t.isCff) {
            // CID (código del texto) → glifo del programa recortado
            const gm = t.lastSubsetMap;
            const maxCode = Math.max(...cids);
            const map = Buffer.alloc((maxCode + 1) * 2);
            for (const g of gids)
                map.writeUInt16BE(gm.get(g) ?? 0, g * 2);
            for (const [c, g] of en.dups)
                map.writeUInt16BE(gm.get(g) ?? 0, c * 2);
            c2g = ` /CIDToGIDMap ${w.addStream("", map)} 0 R`;
        }
        const sub2 = t.isCff ? "CIDFontType0" : "CIDFontType2";
        const cid = w.add(`<< /Type /Font /Subtype /${sub2} /BaseFont /${base} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${fd} 0 R /DW 1000 /W [${W}]${c2g} >>`);
        const entries = [...en.texts.entries()].sort((a, b) => a[0] - b[0]);
        let cm = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n";
        for (let i = 0; i < entries.length; i += 100) {
            const chunk = entries.slice(i, i + 100);
            cm += `${chunk.length} beginbfchar\n`;
            for (const [code, txt] of chunk) {
                const u = Buffer.from(txt, "utf16le").swap16().toString("hex");
                cm += `<${code.toString(16).padStart(4, "0")}> <${u}>\n`;
            }
            cm += "endbfchar\n";
        }
        cm += "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
        const tu = w.addStream("", Buffer.from(cm, "latin1"));
        return w.add(`<< /Type /Font /Subtype /Type0 /BaseFont /${base} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>`);
    }
    toBuffer() {
        if (this.finished)
            throw new Error("El documento ya fue generado");
        this.finished = true;
        if (this.headerFooter) {
            const total = this.pages.length;
            for (let i = 0; i < total; i++)
                this.withPage(i, () => this.headerFooter(this, i, total));
        }
        const w = this.w, o = this.options, sp = this.spec;
        const title = o.title ?? "Sin título";
        const fontObjs = new Map();
        for (const en of this.entries.values())
            if (en.used.size)
                fontObjs.set(en, this.buildFont(en));
        const gsOv = this.pageOverprint.size ? w.add("<< /Type /ExtGState /OP true /op true /OPM 1 >>") : 0;
        const b = this.bleed;
        const pageObjs = [];
        for (const pg of this.pages) {
            const body = (b ? `1 0 0 1 ${(0, pdf_js_1.num)(b)} ${(0, pdf_js_1.num)(b)} cm\n` : "") + pg.ops.join("\n");
            const content = w.addStream("", Buffer.from(body, "latin1"), o.compress !== false);
            const annots = pg.annotations.flatMap((a) => {
                const rect = [a.rect[0] + b, a.rect[1] + b, a.rect[2] + b, a.rect[3] + b].map(pdf_js_1.num).join(" ");
                if (a.dest) {
                    if (!this.destinations.has(a.dest)) {
                        this.linkWarnings.add(`Se omitió un enlace interno porque no existe el marcador PDF "${a.dest}".`);
                        return [];
                    }
                    return [w.add(`<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] /F 4 /Dest ${(0, pdf_js_1.pdfText)(a.dest)} >>`)];
                }
                const action = w.add(`<< /S /URI /URI ${(0, pdf_js_1.pdfText)(a.uri ?? "")} >>`);
                return [w.add(`<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] /F 4 /A ${action} 0 R >>`)];
            });
            const fnt = [...pg.fonts].map((en) => `/${en.res} ${fontObjs.get(en)} 0 R`).join(" ");
            const xo = [...pg.images].map(([n, ob]) => `/${n} ${ob} 0 R`).join(" ");
            const gsRes = this.pageOverprint.has(pg) ? `/ExtGState << /GSov ${gsOv} 0 R >>` : "";
            const res = `<< /ProcSet [/PDF /Text /ImageB /ImageC] ${fnt ? `/Font << ${fnt} >>` : ""} ${xo ? `/XObject << ${xo} >>` : ""} ${gsRes} >>`;
            const mw = pg.w + 2 * b, mh = pg.h + 2 * b;
            const boxes = sp.pdfx || b ? ` /TrimBox [${(0, pdf_js_1.num)(b)} ${(0, pdf_js_1.num)(b)} ${(0, pdf_js_1.num)(b + pg.w)} ${(0, pdf_js_1.num)(b + pg.h)}] /BleedBox [0 0 ${(0, pdf_js_1.num)(mw)} ${(0, pdf_js_1.num)(mh)}]` : "";
            pageObjs.push(w.add(`<< /Type /Page /Parent ${this.pagesObj} 0 R /MediaBox [0 0 ${(0, pdf_js_1.num)(mw)} ${(0, pdf_js_1.num)(mh)}]${boxes} /Resources ${res} /Contents ${content} 0 R${annots.length ? ` /Annots [${annots.map((n) => `${n} 0 R`).join(" ")}]` : ""} >>`));
        }
        w.set(this.pagesObj, `<< /Type /Pages /Kids [${pageObjs.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjs.length} >>`);
        let outputIntent = "";
        if (sp.pdfa) {
            const icc = w.addStream("/N 3 /Alternate /DeviceRGB", (0, icc_js_1.buildSrgbProfile)());
            const oi = w.add(`<< /Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB) /RegistryName (http://www.color.org) /Info (sRGB) /DestOutputProfile ${icc} 0 R >>`);
            outputIntent = `/OutputIntents [${oi} 0 R]`;
        }
        if (sp.pdfx) {
            const cond = o.outputCondition ?? o.outputConditionIdentifier ?? "Custom";
            const id = o.outputConditionIdentifier ?? "Custom";
            const icc = o.iccCmyk ? w.addStream("/N 4 /Alternate /DeviceCMYK", o.iccCmyk) : 0;
            const oi = w.add(`<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier ${(0, pdf_js_1.pdfText)(id)} /OutputCondition ${(0, pdf_js_1.pdfText)(cond)} /RegistryName (http://www.color.org) /Info ${(0, pdf_js_1.pdfText)(cond)}${icc ? ` /DestOutputProfile ${icc} 0 R` : ""} >>`);
            outputIntent = `/OutputIntents [${oi} 0 R]`;
        }
        const xmpObj = sp.pdfa || sp.pdfx === "4" ? w.addStream("/Type /Metadata /Subtype /XML", Buffer.from(this.xmp(title), "utf8"), false) : 0;
        const namedDests = [...this.destinations.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, d]) => `${(0, pdf_js_1.pdfText)(name)} [${pageObjs[d.page]} 0 R /XYZ ${(0, pdf_js_1.num)(d.x)} ${(0, pdf_js_1.num)(d.y)} null]`).join(" ");
        const destTree = namedDests ? `/Names << /Dests << /Names [${namedDests}] >> >>` : "";
        const outlineRoots = [];
        const outlineStack = [];
        for (const entry of this.outlineEntries) {
            if (!this.destinations.has(entry.destination)) {
                this.linkWarnings.add(`Se omitió el marcador PDF "${entry.title}" porque no existe su destino "${entry.destination}".`);
                continue;
            }
            const node = { ...entry, children: [] };
            while (outlineStack.length && outlineStack[outlineStack.length - 1].level >= node.level)
                outlineStack.pop();
            if (outlineStack.length)
                outlineStack[outlineStack.length - 1].children.push(node);
            else
                outlineRoots.push(node);
            outlineStack.push(node);
        }
        const countDescendants = (node) => node.children.reduce((n, child) => n + 1 + countDescendants(child), 0);
        const outlineRootObj = outlineRoots.length ? w.alloc() : 0;
        const allocateOutline = (nodes) => { for (const node of nodes) {
            node.obj = w.alloc();
            allocateOutline(node.children);
        } };
        allocateOutline(outlineRoots);
        const writeOutlineSiblings = (nodes, parentObj) => {
            nodes.forEach((node, index) => {
                const childCount = countDescendants(node);
                const prev = index > 0 ? ` /Prev ${nodes[index - 1].obj} 0 R` : "";
                const next = index + 1 < nodes.length ? ` /Next ${nodes[index + 1].obj} 0 R` : "";
                const first = node.children[0]?.obj, last = node.children[node.children.length - 1]?.obj;
                w.set(node.obj, `<< /Title ${(0, pdf_js_1.pdfText)(node.title)} /Parent ${parentObj} 0 R${prev}${next} /Dest ${(0, pdf_js_1.pdfText)(node.destination)}${first ? ` /First ${first} 0 R /Last ${last} 0 R /Count ${childCount}` : ""} >>`);
                writeOutlineSiblings(node.children, node.obj);
            });
        };
        let outlineTree = "";
        if (outlineRootObj) {
            writeOutlineSiblings(outlineRoots, outlineRootObj);
            const first = outlineRoots[0].obj, last = outlineRoots[outlineRoots.length - 1].obj;
            const total = outlineRoots.reduce((n, node) => n + 1 + countDescendants(node), 0);
            w.set(outlineRootObj, `<< /Type /Outlines /First ${first} 0 R /Last ${last} 0 R /Count ${total} >>`);
            outlineTree = `/Outlines ${outlineRootObj} 0 R /PageMode /UseOutlines`;
        }
        w.set(this.catalogObj, `<< /Type /Catalog /Pages ${this.pagesObj} 0 R /Lang ${(0, pdf_js_1.pdfText)(o.lang ?? "en-US")} ${destTree} ${outlineTree} ${outputIntent} ${xmpObj ? `/Metadata ${xmpObj} 0 R` : ""} >>`);
        const gts = sp.pdfx === "1a" ? "/GTS_PDFXVersion (PDF/X-1a:2003) /GTS_PDFXConformance (PDF/X-1a:2003)"
            : sp.pdfx === "3" ? "/GTS_PDFXVersion (PDF/X-3:2003)"
                : sp.pdfx === "4" ? "/GTS_PDFXVersion (PDF/X-4)" : "";
        const d = this.datePdf();
        const info = w.add(`<< /Title ${(0, pdf_js_1.pdfText)(title)}${o.author ? ` /Author ${(0, pdf_js_1.pdfText)(o.author)}` : ""}${o.subject ? ` /Subject ${(0, pdf_js_1.pdfText)(o.subject)}` : ""}${o.keywords ? ` /Keywords ${(0, pdf_js_1.pdfText)(o.keywords)}` : ""} /Creator ${(0, pdf_js_1.pdfText)(o.creator ?? config_js_1.PRODUCER)} /Producer ${(0, pdf_js_1.pdfText)(config_js_1.PRODUCER)} /CreationDate (${d}) /ModDate (${d}) /Trapped /False ${gts} >>`);
        const id = (0, node_crypto_1.createHash)("md5").update(title + d + String(this.pages.length) + String(Math.random())).digest();
        return w.build(this.catalogObj, info, id);
    }
    /**
     * Diagnóstico preliminar de colores, fuentes e imágenes. `ok` significa que no se detectaron
     * advertencias de esta revisión; NO certifica conformidad PDF/A ni PDF/X.
     */
    report() {
        const sp = this.spec, warnings = [...this.linkWarnings];
        let rgb = 0, cmyk = 0, gray = 0;
        for (const pg of this.pages)
            for (const op of pg.ops) {
                rgb += (op.match(/ (?:rg|RG)$/gm) ?? []).length;
                cmyk += (op.match(/ (?:k|K)$/gm) ?? []).length;
                gray += (op.match(/ (?:g|G)$/gm) ?? []).length;
            }
        const images = [...this.images.values()].map((im) => {
            const ppis = im.placements.map((p) => (im.w / p.w) * 72).filter((v) => isFinite(v));
            const minPpi = ppis.length ? Math.round(Math.min(...ppis)) : null, maxPpi = ppis.length ? Math.round(Math.max(...ppis)) : null;
            const print = sp.colorSpace === "cmyk";
            if (minPpi !== null && minPpi < (print ? 200 : 100))
                warnings.push(`Imagen ${im.name} (${im.w}×${im.h} px): resolución efectiva baja (${minPpi} ppp).`);
            if (print && im.cs === "DeviceRGB")
                warnings.push(`Imagen ${im.name}: contiene RGB en un perfil CMYK.`);
            if (im.tac !== null && im.tac > 330)
                warnings.push(`Imagen ${im.name}: tinta total hasta ${im.tac} % (suele recomendarse ≤ 300–330 %).`);
            return { name: im.name, pixels: `${im.w}×${im.h}`, colorSpace: im.cs.replace("Device", ""), profile: im.profile, converted: im.converted, hasAlpha: im.hasAlpha, minPpi, maxPpi, tac: im.tac, uses: im.placements.length };
        });
        if (sp.colorSpace === "cmyk" && rgb > 0)
            warnings.push(`Se encontraron ${rgb} operadores de color RGB en un perfil CMYK.`);
        const fonts = [...this.entries.values()].map((e) => ({ name: e.ttf.postScriptName, embedded: true, glyphs: e.used.size }));
        return { profile: this.options.profile ?? "pdf", colorSpace: sp.colorSpace, pages: this.pages.length, fonts, images, colorOperators: { rgb, cmyk, gray }, warnings, ok: warnings.length === 0 };
    }
    save(path) {
        (0, node_fs_1.writeFileSync)(path, this.toBuffer());
    }
}
exports.PdfDocument = PdfDocument;
