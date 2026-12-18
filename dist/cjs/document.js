"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfDocument = exports.PALETTE = void 0;
exports.buildIccTransformCacheKey = buildIccTransformCacheKey;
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
const MAX_PDF_A3_ATTACHMENT_BYTES = 64 * 1024 * 1024;
// Derive a cache key from an unambiguous, length-delimited pair of ICC profiles.
// Hashing src || dst without framing leaves the pair encoding ambiguous even
// when the digest itself is collision-resistant.
function buildIccTransformCacheKey(src, dst, intent, blackPointCompensation) {
    if (!Buffer.isBuffer(src) || !Buffer.isBuffer(dst))
        throw new Error("Los perfiles ICC de la clave deben ser Buffer.");
    const srcLength = Buffer.allocUnsafe(4);
    const dstLength = Buffer.allocUnsafe(4);
    srcLength.writeUInt32BE(src.length);
    dstLength.writeUInt32BE(dst.length);
    return (0, node_crypto_1.createHash)("sha256")
        .update(srcLength).update(src)
        .update(dstLength).update(dst)
        .update(intent, "ascii")
        .update(blackPointCompensation ? Buffer.from([1]) : Buffer.from([0]))
        .digest("hex");
}
// PDF text strings encoded as UTF-16BE must contain Unicode scalar values.
// JavaScript strings can contain lone surrogate code units; reject them
// instead of serializing malformed PDF strings.
function isWellFormedUnicode(value) {
    for (let index = 0; index < value.length; index++) {
        const unit = value.charCodeAt(index);
        if (unit >= 0xd800 && unit <= 0xdbff) {
            const next = value.charCodeAt(index + 1);
            if (!(next >= 0xdc00 && next <= 0xdfff))
                return false;
            index++;
        }
        else if (unit >= 0xdc00 && unit <= 0xdfff) {
            return false;
        }
    }
    return true;
}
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
/** Rechaza series de gráficos incoherentes antes de escribir operaciones PDF. */
function validateChartData(kind, data) {
    if (!Array.isArray(data) || data.length === 0) {
        throw new Error("El gráfico requiere al menos un dato o una serie.");
    }
    if (kind === "bar" || kind === "pie") {
        let pieTotal = 0;
        let hasPositivePieValue = false;
        for (const [index, item] of data.entries()) {
            if (!item || typeof item !== "object" || typeof item.label !== "string" ||
                typeof item.value !== "number" || !Number.isFinite(item.value)) {
                throw new Error(`Dato ${index + 1} del gráfico requiere una etiqueta de texto y un valor numérico finito.`);
            }
            if (kind === "pie") {
                if (item.value < 0)
                    throw new Error("El gráfico de sectores no admite valores negativos.");
                pieTotal += item.value;
                if (!Number.isFinite(pieTotal))
                    throw new Error("La suma de valores del gráfico de sectores debe ser finita.");
                if (item.value > 0)
                    hasPositivePieValue = true;
            }
        }
        if (kind === "pie" && !hasPositivePieValue) {
            throw new Error("El gráfico de sectores requiere al menos un valor positivo.");
        }
        return;
    }
    for (const [index, item] of data.entries()) {
        if (!item || typeof item !== "object" || typeof item.name !== "string" ||
            !Array.isArray(item.values) || item.values.length === 0 ||
            item.values.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
            throw new Error(`Serie ${index + 1} del gráfico requiere nombre, valores y números finitos.`);
        }
    }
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
    spotSpaces = new Map();
    deviceNSpaces = new Map();
    pages = [];
    deferredPageFields = new Map();
    page;
    cursor = 0;
    finished = false;
    /** true si la página actual empezó por un salto automático (Word suprime ahí el espacio previo). */
    naturalTop = false;
    /** Espacio posterior del último párrafo: se funde (máximo) con el espacio previo del siguiente, como en Word. */
    pendingAfter = 0;
    /** Columnas de texto: n columnas con separación `gap`; márgenes de página en `baseM`. */
    cols = { n: 1, gap: 0, idx: 0, top: 0 };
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
    outputRgbProfile = null; // perfil RGB de salida (PDF/A)
    cmykBack = null; // perfil CMYK para convertir a RGB (PDF/A)
    cmOpts = { intent: "relative", blackPointCompensation: true };
    /** Distinguish an explicit BPC choice from the intent-dependent default. */
    cmBpcExplicit = false;
    /** Bound retained 3D/4D CLUTs when a document embeds many distinct ICC profiles. */
    static MAX_CACHED_COLOR_TRANSFORMS = 8;
    tcache = new Map();
    pageOverprint = new Set();
    cmx = null; // RGB → CMYK con perfil
    cmxBack = null; // CMYK → RGB con perfil
    unmanagedCmykFallback = false; // se usó conversión RGB→CMYK aproximada sin perfil ICC
    unmanagedCmykToRgbFallback = false; // valores CMYK vectoriales/spot sin perfil ICC de origen al emitir RGB
    unmanagedCmykImageSource = false; // imagen CMYK sin perfil de origen, asumida como perfil de salida
    unmanagedGrayToCmykFallback = false; // escala de grises interpretada como tinta K sin perfil ICC de origen
    /** Máximo TAC especificado por un único color vectorial/texto; no modela solapamientos geométricos. */
    maxVectorTac = null;
    attachments;
    /** Defensive snapshot used both for ICC transforms and the embedded OutputIntent. */
    iccCmyk;
    /** Security/output switches are snapshotted; mutating the caller's options later must not weaken validation. */
    requireIccColorManagement;
    compress;
    overprintBlackText;
    outputConditionIdentifier;
    outputCondition;
    /** Document metadata is captured at construction so caller mutations cannot rewrite the PDF. */
    title;
    author;
    subject;
    keywords;
    creator;
    lang;
    profileName;
    fontCatalog;
    constructor(options = {}) {
        this.options = options;
        // Validate caller-supplied PDF metadata at the API boundary, not only when
        // toBuffer() eventually serializes the Info dictionary and catalog.
        for (const [name, value] of Object.entries({
            title: options.title,
            author: options.author,
            subject: options.subject,
            keywords: options.keywords,
            creator: options.creator,
            lang: options.lang,
        })) {
            if (value !== undefined && typeof value !== "string") {
                throw new TypeError(`${name} debe ser texto.`);
            }
        }
        if (options.iccCmyk !== undefined && !Buffer.isBuffer(options.iccCmyk)) {
            throw new Error("iccCmyk debe ser un Buffer ICC.");
        }
        this.iccCmyk = options.iccCmyk === undefined ? null : Buffer.from(options.iccCmyk);
        if (options.requireIccColorManagement !== undefined && typeof options.requireIccColorManagement !== "boolean") {
            throw new Error("requireIccColorManagement debe ser booleano.");
        }
        if (options.overprintBlackText !== undefined && typeof options.overprintBlackText !== "boolean") {
            throw new Error("overprintBlackText debe ser booleano.");
        }
        this.requireIccColorManagement = options.requireIccColorManagement ?? false;
        this.compress = options.compress;
        this.overprintBlackText = options.overprintBlackText;
        this.profileName = options.profile ?? "pdf";
        this.fontCatalog = options.fontCatalog;
        const profile = this.profileName;
        this.spec = PROFILES[profile];
        if (!this.spec)
            throw new Error(`Perfil desconocido: ${profile}`);
        if (options.requireIccColorManagement && this.spec.colorSpace !== "cmyk") {
            throw new Error("requireIccColorManagement solo está disponible para perfiles de salida CMYK.");
        }
        this.attachments = this.validateAttachments(options.attachments);
        // ISO 15930 exige un OutputIntent con perfil ICC de destino; declarar
        // únicamente un identificador de condición no convierte el archivo en PDF/X.
        if (this.spec.pdfx && !this.iccCmyk)
            throw new Error("PDF/X necesita un perfil ICC CMYK incrustable (iccCmyk) para su OutputIntent.");
        if (this.spec.pdfx && options.outputConditionIdentifier !== undefined && (typeof options.outputConditionIdentifier !== "string" || !options.outputConditionIdentifier.trim()))
            throw new Error("PDF/X requiere un OutputConditionIdentifier de texto no vacío para identificar la condición de salida.");
        if (this.spec.pdfx && options.outputCondition !== undefined && (typeof options.outputCondition !== "string" || !options.outputCondition.trim()))
            throw new Error("PDF/X requiere un OutputCondition de texto no vacío cuando se especifica.");
        this.outputConditionIdentifier = options.outputConditionIdentifier;
        this.outputCondition = options.outputCondition;
        this.title = options.title;
        this.author = options.author;
        this.subject = options.subject;
        this.keywords = options.keywords;
        this.creator = options.creator;
        this.lang = options.lang;
        if (this.iccCmyk) {
            const bytes = this.iccCmyk;
            if (bytes.length < 132 || bytes.readUInt32BE(0) < 132 || bytes.readUInt32BE(0) > bytes.length ||
                bytes.toString("latin1", 36, 40) !== "acsp") {
                throw new Error("El perfil ICC indicado está truncado o no tiene una cabecera ICC válida.");
            }
            if (this.spec.pdfx) {
                if (bytes.toString("latin1", 12, 16) !== "prtr") {
                    throw new Error("PDF/X requiere un perfil ICC de clase Output (prtr) para el OutputIntent; los perfiles de monitor (mntr) no son válidos.");
                }
                if (bytes.toString("latin1", 16, 20) !== "CMYK") {
                    throw new Error("PDF/X requiere un perfil ICC de salida CMYK de cuatro componentes.");
                }
                if (!["Lab ", "XYZ "].includes(bytes.toString("latin1", 20, 24))) {
                    throw new Error("PDF/X requiere que el PCS del perfil ICC sea Lab o XYZ.");
                }
            }
            const profile = icc_profile_js_1.IccProfile.parse(bytes);
            if (profile.space !== "CMYK")
                throw new Error("El archivo ICC indicado no es un perfil CMYK válido.");
            if (this.spec.pdfx || (this.requireIccColorManagement && this.spec.colorSpace === "cmyk")) {
                // Strict generic CMYK output accepts a destination profile after its
                // own class-specific diagnostics; PDF/X additionally requires prtr.
                profile.validatePdfxOutputProfile(Boolean(this.spec.pdfx));
            }
        }
        this.w.version = this.spec.version;
        this.catalogObj = this.w.alloc();
        this.pagesObj = this.w.alloc();
        const mg = options.margin ?? 56.7;
        this.m = typeof mg === "number" ? { top: mg, right: mg, bottom: mg, left: mg } : { ...mg };
        this.validateMargins(this.m);
        this.bleed = options.bleed ?? 0;
        if (!Number.isFinite(this.bleed) || this.bleed < 0)
            throw new Error("El sangrado debe ser un número finito no negativo.");
        // PageSize may be a caller-owned mutable tuple. Snapshot it so later
        // mutations cannot silently change the geometry of pageBreak()/addPage().
        this.defaultSize = Array.isArray(options.pageSize)
            ? [options.pageSize[0], options.pageSize[1]]
            : options.pageSize ?? "A4";
        if (options.landscape !== undefined && typeof options.landscape !== "boolean")
            throw new Error("La orientación de página debe ser booleana.");
        this.defaultLandscape = options.landscape;
        const documentDate = options.date ?? new Date();
        if (!(documentDate instanceof Date) || !Number.isFinite(documentDate.getTime()))
            throw new Error("La fecha del documento no es válida.");
        // Date objects are mutable even when held by a readonly property. Snapshot
        // the timestamp so caller mutation cannot make XMP, Info and attachment
        // ModDate disagree between construction and serialization.
        this.date = new Date(documentDate.getTime());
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
    validateAttachments(input) {
        if (input === undefined)
            return [];
        if (!Array.isArray(input))
            throw new Error("attachments debe ser un arreglo de archivos asociados.");
        if (input.length > 1000)
            throw new Error("PDF/A-3 admite como máximo 1000 archivos asociados por documento.");
        if (input.length && this.spec.pdfa !== 3)
            throw new Error("Los archivos asociados solo están permitidos en PDF/A-3b.");
        // Check the aggregate payload before cloning any caller-owned Buffer. A
        // per-file count alone permits a small number of enormous attachments to
        // exhaust memory during document construction and serialization.
        let totalBytes = 0;
        for (let index = 0; index < input.length; index++) {
            if (!Object.prototype.hasOwnProperty.call(input, index)) {
                throw new Error(`Archivo asociado ${index + 1} ausente: attachments no puede ser un arreglo disperso.`);
            }
            const attachment = input[index];
            if (!attachment || typeof attachment !== "object" || !Buffer.isBuffer(attachment.data)) {
                throw new Error(`El contenido del archivo asociado ${index + 1} debe ser un Buffer.`);
            }
            totalBytes += attachment.data.length;
            if (totalBytes > MAX_PDF_A3_ATTACHMENT_BYTES) {
                throw new Error(`El tamaño total de los archivos asociados supera el límite de seguridad de ${MAX_PDF_A3_ATTACHMENT_BYTES / (1024 * 1024)} MiB.`);
            }
        }
        const seen = new Set();
        return Array.from({ length: input.length }, (_, index) => {
            // Array.prototype.map skips holes. A sparse public input would otherwise
            // survive validation and fail later while building the PDF/A-3 name tree.
            if (!Object.prototype.hasOwnProperty.call(input, index)) {
                throw new Error(`Archivo asociado ${index + 1} ausente: attachments no puede ser un arreglo disperso.`);
            }
            const attachment = input[index];
            if (!attachment || typeof attachment !== "object")
                throw new Error(`Archivo asociado ${index + 1} no válido.`);
            const filename = attachment.filename;
            if (typeof filename !== "string" || !filename.trim() || filename.length > 255 || filename === "." || filename === ".." ||
                !isWellFormedUnicode(filename) ||
                /[\\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(filename)) {
                throw new Error(`Nombre de archivo asociado ${index + 1} no válido o contiene una ruta/caracteres de control.`);
            }
            const normalized = filename.normalize("NFC");
            // PDF file specifications carry a filename in PDF text strings. Bound
            // its encoded UTF-8 size as well as JS code units (multibyte names count).
            if (Buffer.byteLength(normalized, "utf8") > 255) {
                throw new Error(`Nombre de archivo asociado ${index + 1} supera 255 bytes UTF-8.`);
            }
            const key = normalized.toLocaleLowerCase("en-US");
            if (seen.has(key))
                throw new Error(`Nombre de archivo asociado duplicado: ${normalized}`);
            seen.add(key);
            if (!Buffer.isBuffer(attachment.data))
                throw new Error(`El contenido de ${normalized} debe ser un Buffer.`);
            if (typeof attachment.mimeType !== "string" || !/^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(attachment.mimeType)) {
                throw new Error(`MIME type no válido para el archivo asociado ${normalized}.`);
            }
            if (!["Source", "Data", "Alternative", "Supplement", "Unspecified"].includes(attachment.relationship)) {
                throw new Error(`AFRelationship no válido para el archivo asociado ${normalized}.`);
            }
            if (attachment.description !== undefined &&
                (typeof attachment.description !== "string" ||
                    !isWellFormedUnicode(attachment.description) ||
                    Buffer.byteLength(attachment.description, "utf8") > 4096 ||
                    /[\u0000-\u001f\u007f]/u.test(attachment.description))) {
                throw new Error(`Descripción no válida para el archivo asociado ${normalized} (máximo 4096 bytes UTF-8 y sin controles).`);
            }
            if (attachment.modDate !== undefined && (!(attachment.modDate instanceof Date) || !Number.isFinite(attachment.modDate.getTime()))) {
                throw new Error(`ModDate no válida para el archivo asociado ${normalized}.`);
            }
            return { ...attachment, filename: normalized, data: Buffer.from(attachment.data), modDate: attachment.modDate ? new Date(attachment.modDate.getTime()) : undefined };
        });
    }
    buildAssociatedFiles() {
        if (!this.attachments.length)
            return "";
        const stringBytes = (value) => /^[\x20-\x7e]*$/.test(value)
            ? Buffer.from(value, "latin1")
            : Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(value, "utf16le").swap16()]);
        const items = [...this.attachments].sort((a, b) => Buffer.compare(stringBytes(a.filename), stringBytes(b.filename)));
        const names = [], associated = [];
        for (const item of items) {
            const mimeName = item.mimeType.replace(/[^A-Za-z0-9_.+-]/g, (character) => `#${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
            const checksum = (0, node_crypto_1.createHash)("md5").update(item.data).digest("hex").toUpperCase();
            const modDate = this.datePdf(item.modDate ?? this.date);
            const embedded = this.w.addStream(`/Type /EmbeddedFile /Subtype /${mimeName} /Params << /Size ${item.data.length} /CheckSum <${checksum}> /ModDate (${modDate}) >>`, item.data, this.compress !== false);
            const fileSpec = this.w.add(`<< /Type /Filespec /F ${(0, pdf_js_1.pdfText)(item.filename)} /UF ${(0, pdf_js_1.pdfText)(item.filename)} /Desc ${(0, pdf_js_1.pdfText)(item.description ?? item.filename)} /AFRelationship /${item.relationship} /EF << /F ${embedded} 0 R /UF ${embedded} 0 R >> >>`);
            names.push(`${(0, pdf_js_1.pdfText)(item.filename)} ${fileSpec} 0 R`);
            associated.push(`${fileSpec} 0 R`);
        }
        const nameTree = this.w.add(`<< /Names [${names.join(" ")}] /Limits [${(0, pdf_js_1.pdfText)(items[0].filename)} ${(0, pdf_js_1.pdfText)(items[items.length - 1].filename)}] >>`);
        return `/AF [${associated.join(" ")}] /Names << /EmbeddedFiles ${nameTree} 0 R >>`;
    }
    validateMargins(m) {
        for (const key of ["top", "right", "bottom", "left"]) {
            if (!Number.isFinite(m[key]) || m[key] < 0)
                throw new Error("Los márgenes deben ser números finitos no negativos.");
        }
    }
    setupColorManagement() {
        this.srgbProfile = icc_profile_js_1.IccProfile.parse((0, icc_js_1.buildSrgbProfile)());
        this.outputRgbProfile = this.srgbProfile;
        const cm = this.options.colorManagement;
        if (cm !== undefined && typeof cm !== "boolean" &&
            (!cm || typeof cm !== "object" || Array.isArray(cm))) {
            throw new Error("colorManagement debe ser booleano u objeto de opciones ICC.");
        }
        if (cm && typeof cm === "object") {
            if (cm.cmykProfile !== undefined && !Buffer.isBuffer(cm.cmykProfile)) {
                throw new Error("colorManagement.cmykProfile debe ser un Buffer ICC.");
            }
            if (cm.rgbProfile !== undefined && !Buffer.isBuffer(cm.rgbProfile)) {
                throw new Error("colorManagement.rgbProfile debe ser un Buffer ICC.");
            }
            if (cm.intent !== undefined && !["perceptual", "relative", "saturation", "absolute"].includes(cm.intent)) {
                throw new Error("colorManagement.intent debe ser perceptual, relative, saturation o absolute.");
            }
            if (cm.blackPointCompensation !== undefined && typeof cm.blackPointCompensation !== "boolean") {
                throw new Error("colorManagement.blackPointCompensation debe ser booleano.");
            }
            if (cm.intent === "absolute" && cm.blackPointCompensation === true) {
                throw new Error("La intención ICC absoluta no admite compensación de punto negro (BPC).");
            }
        }
        if ((this.spec.pdfx || this.requireIccColorManagement) && cm === false) {
            throw new Error("PDF/X no permite desactivar la gestión ICC; requireIccColorManagement también exige mantenerla activa.");
        }
        if (cm === false)
            return;
        // Snapshot caller-owned profile buffers before parsing. ICC transforms
        // may retain profile data for deferred pixel conversions during document use.
        const obj = typeof cm === "object" ? {
            ...cm,
            cmykProfile: cm.cmykProfile ? Buffer.from(cm.cmykProfile) : undefined,
            rgbProfile: cm.rgbProfile ? Buffer.from(cm.rgbProfile) : undefined,
        } : {};
        // In RGB-output profiles (including PDF/A), rgbProfile describes the
        // destination/output condition. It must also be used by the PDF/A
        // OutputIntent, even when no CMYK source profile was supplied.
        const configuredRgb = obj.rgbProfile ? icc_profile_js_1.IccProfile.parse(obj.rgbProfile) : this.srgbProfile;
        if (configuredRgb.space !== "RGB ") {
            throw new Error(this.spec.colorSpace === "rgb"
                ? "El perfil ICC RGB de salida debe ser RGB."
                : "El perfil ICC RGB de origen debe ser RGB.");
        }
        if (this.spec.colorSpace === "rgb")
            this.outputRgbProfile = configuredRgb;
        if (this.spec.pdfx && obj.cmykProfile && !obj.cmykProfile.equals(this.iccCmyk)) {
            throw new Error("PDF/X exige que el perfil CMYK de conversión coincida exactamente con el ICC del OutputIntent.");
        }
        const cmykBuf = this.spec.pdfx ? this.iccCmyk : obj.cmykProfile ?? (this.spec.colorSpace === "cmyk" ? this.iccCmyk : undefined);
        if (!cmykBuf) {
            if (this.spec.colorSpace === "cmyk" && this.requireIccColorManagement) {
                throw new Error("CMYK con gestión ICC estricta requiere un perfil ICC CMYK de destino (iccCmyk o colorManagement.cmykProfile).");
            }
            return;
        }
        if (this.requireIccColorManagement && this.spec.colorSpace === "cmyk") {
            if (cmykBuf.toString("latin1", 12, 16) !== "prtr") {
                throw new Error("La gestión ICC estricta CMYK requiere un perfil de destino de clase Output (prtr).");
            }
            if (!["Lab ", "XYZ "].includes(cmykBuf.toString("latin1", 20, 24))) {
                throw new Error("La gestión ICC estricta CMYK requiere un PCS ICC Lab o XYZ.");
            }
        }
        const rgb = this.spec.colorSpace === "rgb" ? this.outputRgbProfile : configuredRgb;
        const cmyk = icc_profile_js_1.IccProfile.parse(cmykBuf);
        if (rgb.space !== "RGB ")
            throw new Error("El perfil ICC RGB de gestión de color debe ser RGB.");
        if (cmyk.space !== "CMYK")
            throw new Error("El perfil ICC de gestión de color debe ser CMYK.");
        this.cmBpcExplicit = obj.blackPointCompensation !== undefined;
        this.cmOpts = { intent: obj.intent ?? "relative", blackPointCompensation: obj.blackPointCompensation ?? (obj.intent ?? "relative") === "relative" };
        if (this.spec.colorSpace === "cmyk") {
            this.rgbDefault = rgb;
            this.outCmyk = cmyk;
            this.cmx = new icc_profile_js_1.ColorTransform(rgb, cmyk, this.cmOpts);
        }
        else {
            this.cmykBack = cmyk;
            this.cmxBack = new icc_profile_js_1.ColorTransform(cmyk, this.outputRgbProfile, this.cmOpts);
        }
    }
    // ---------- conversión de imágenes con perfil
    transform(src, dst, intent) {
        const effectiveIntent = intent ?? this.cmOpts.intent;
        const blackPointCompensation = this.cmBpcExplicit
            ? this.cmOpts.blackPointCompensation
            : effectiveIntent === "relative";
        const key = buildIccTransformCacheKey(src.buf, dst.buf, effectiveIntent, blackPointCompensation);
        let t = this.tcache.get(key);
        if (t) {
            // Map insertion order is the LRU order: refresh a hit without rebuilding
            // its potentially expensive 4D CLUT.
            this.tcache.delete(key);
            this.tcache.set(key, t);
            return t;
        }
        t = new icc_profile_js_1.ColorTransform(src, dst, { intent: effectiveIntent, blackPointCompensation });
        if (this.tcache.size >= PdfDocument.MAX_CACHED_COLOR_TRANSFORMS) {
            const oldest = this.tcache.keys().next().value;
            if (oldest !== undefined)
                this.tcache.delete(oldest);
        }
        this.tcache.set(key, t);
        return t;
    }
    parseIcc(buf, space) {
        if (!buf)
            return null;
        try {
            const p = icc_profile_js_1.IccProfile.parse(buf);
            if (p.space !== space) {
                if (this.spec.pdfx || this.requireIccColorManagement) {
                    throw new Error(`el perfil declara ${p.space} y la imagen requiere ${space}`);
                }
                return null;
            }
            return p;
        }
        catch (error) {
            if (this.spec.pdfx || this.requireIccColorManagement) {
                const context = this.spec.pdfx ? "PDF/X" : "CMYK con gestión ICC estricta";
                throw new Error(`${context}: el perfil ICC incrustado en una imagen no es válido: ${error instanceof Error ? error.message : String(error)}`);
            }
            return null;
        }
    }
    grayBytesToCmyk(data) {
        if (!(data instanceof Uint8Array))
            throw new Error("Buffer de escala de grises inválido.");
        const out = new Uint8Array(data.length * 4);
        for (let i = 0; i < data.length; i++)
            out[i * 4 + 3] = 255 - data[i];
        return out;
    }
    convertPixels(data, from, prof, intent) {
        const target = this.spec.colorSpace;
        try {
            if (target === "cmyk") {
                if (from === "RGB ") {
                    if (this.outCmyk)
                        return this.transform(prof ?? this.rgbDefault ?? this.srgbProfile, this.outCmyk, intent).convertBytes(data);
                    this.unmanagedCmykFallback = true;
                    return (0, color_js_1.rgbBytesToCmyk)(data);
                }
                if (from === "GRAY") {
                    if (prof && this.outCmyk)
                        return this.transform(prof, this.outCmyk, intent).convertBytes(data);
                    if (this.requireIccColorManagement) {
                        throw new Error("La imagen en escala de grises no contiene un perfil ICC de origen; la gestión ICC estricta no puede asumir su condición de impresión.");
                    }
                    this.unmanagedGrayToCmykFallback = true;
                    return this.grayBytesToCmyk(data);
                }
                if (this.requireIccColorManagement && !prof) {
                    throw new Error("La imagen CMYK no contiene un perfil ICC de origen; la gestión ICC estricta no puede asumir su condición de impresión.");
                }
                return prof && this.outCmyk
                    ? (prof.isByteIdenticalTo(this.outCmyk) ? new Uint8Array(data) : this.transform(prof, this.outCmyk, intent).convertBytes(data))
                    : data;
            }
            const outputRgb = this.outputRgbProfile ?? this.srgbProfile;
            if (from === "CMYK") {
                const src = prof ?? this.cmykBack;
                if (src)
                    return this.transform(src, outputRgb, intent).convertBytes(data);
                return this.toOutputRgbBytes((0, color_js_1.cmykBytesToRgb)(data), intent);
            }
            return prof ? this.transform(prof, outputRgb, intent).convertBytes(data) : this.toOutputRgbBytes(data, intent);
        }
        catch (error) {
            if (this.spec.pdfx || this.requireIccColorManagement) {
                throw new Error(`Falló la conversión ICC ${from.trim()} → ${target.toUpperCase()}: ${error instanceof Error ? error.message : String(error)}`);
            }
            if (from === "RGB " && target === "cmyk")
                this.unmanagedCmykFallback = true;
            if (from === "GRAY" && target === "cmyk") {
                this.unmanagedGrayToCmykFallback = true;
                return this.grayBytesToCmyk(data);
            }
            return from === "RGB " ? (target === "cmyk" ? (0, color_js_1.rgbBytesToCmyk)(data) : this.toOutputRgbBytes(data, intent))
                : from === "GRAY" ? data : this.toOutputRgbBytes((0, color_js_1.cmykBytesToRgb)(data), intent);
        }
    }
    toOutputRgbBytes(data, intent) {
        const output = this.outputRgbProfile ?? this.srgbProfile;
        if (!this.srgbProfile || output.isByteIdenticalTo(this.srgbProfile))
            return new Uint8Array(data);
        return this.transform(this.srgbProfile, output, intent).convertBytes(data);
    }
    toOutputRgbComponents(rgb) {
        const output = this.outputRgbProfile ?? this.srgbProfile;
        if (!this.srgbProfile || output.isByteIdenticalTo(this.srgbProfile))
            return rgb;
        return this.transform(this.srgbProfile, output).convertColor(rgb.map((value) => value / 255))
            .map((value) => Math.round(value * 255));
    }
    isOutputRgbLike(p) {
        // Compare profile bytes, not untrusted description metadata.
        const output = this.outputRgbProfile ?? this.srgbProfile;
        return output !== null && p.isByteIdenticalTo(output);
    }
    hasCustomRgbOutput() {
        return !!this.outputRgbProfile && !!this.srgbProfile &&
            !this.outputRgbProfile.isByteIdenticalTo(this.srgbProfile);
    }
    static maxTac(cmyk, alpha) {
        let m = 0;
        for (let i = 0, pixel = 0; i + 3 < cmyk.length; i += 4, pixel++) {
            // A fully transparent pixel is not painted. Its hidden CMYK sample must
            // not inflate the image's ink-coverage preflight result.
            if (alpha && alpha[pixel] === 0)
                continue;
            const sum = cmyk[i] + cmyk[i + 1] + cmyk[i + 2] + cmyk[i + 3];
            if (sum > m)
                m = sum;
        }
        // TAC is a safety limit: round upward so quantization can never hide an over-limit pixel.
        return Math.ceil((m / 255) * 100);
    }
    recordVectorTac(components) {
        if (this.spec.colorSpace !== "cmyk")
            return;
        const tac = components.reduce((sum, value) => sum + value, 0) * 100;
        if (!Number.isFinite(tac))
            return;
        // This is a preflight upper bound, not a display estimate: never round ink coverage down.
        const rounded = Math.ceil(tac);
        this.maxVectorTac = this.maxVectorTac === null ? rounded : Math.max(this.maxVectorTac, rounded);
    }
    cmykOf(c, recordTac = true) {
        if (typeof c === "object" && !Array.isArray(c)) {
            const components = (0, color_js_1.toCmyk)(c);
            if (recordTac)
                this.recordVectorTac(components);
            return components;
        }
        const [r, g, b] = (0, color_js_1.toRgb)(c);
        // En modo ICC, también los neutros RGB deben atravesar el perfil de origen
        // y el de salida. La asignación directa a K solo es un fallback sin gestión.
        if (r === g && g === b && !this.cmx) {
            // A neutral shortcut still bypasses ICC management. Mark it as an
            // unmanaged conversion so preflight cannot silently present it as
            // print-managed CMYK (including when colorManagement=false).
            this.unmanagedCmykFallback = true;
            const components = [0, 0, 0, 1 - r / 255];
            if (recordTac)
                this.recordVectorTac(components);
            return components;
        }
        if (this.cmx) {
            const components = this.cmx.convertColor([r / 255, g / 255, b / 255]);
            if (recordTac)
                this.recordVectorTac(components);
            return components;
        }
        if (this.requireIccColorManagement) {
            throw new Error("CMYK con gestión ICC estricta no admite conversión RGB aproximada: configure un perfil ICC de destino.");
        }
        this.unmanagedCmykFallback = true;
        const components = (0, color_js_1.toCmyk)(c);
        if (recordTac)
            this.recordVectorTac(components);
        return components;
    }
    /** Convierte una tinta CMYK a componentes RGB continuos para funciones PDF. */
    rgbUnitOfCmyk(c) {
        if (this.cmxBack) {
            return this.cmxBack.convertColor([c.c / 100, c.m / 100, c.y / 100, c.k / 100])
                .map((value) => Math.min(1, Math.max(0, value)));
        }
        // Without a source CMYK profile this remains a compatibility preview;
        // preserve the warning so preflight never reports it as color-managed.
        this.unmanagedCmykToRgbFallback = true;
        return this.toOutputRgbComponents((0, color_js_1.toRgb)(c)).map((value) => value / 255);
    }
    rgbOf(c) {
        if ((0, color_js_1.isSpotColor)(c)) {
            return this.rgbUnitOfCmyk(c.alternate).map((value) => Math.round(value * 255));
        }
        if ((0, color_js_1.isDeviceNColor)(c)) {
            if (!this.cmxBack)
                this.unmanagedCmykToRgbFallback = true;
            return this.toOutputRgbComponents((0, color_js_1.toRgb)(c));
        }
        if (typeof c === "object" && !Array.isArray(c)) {
            return this.rgbUnitOfCmyk(c).map((value) => Math.round(value * 255));
        }
        return this.toOutputRgbComponents((0, color_js_1.toRgb)(c));
    }
    // ------------------------------------------------------------------ páginas
    addPage(size, landscape) {
        const s = size ?? this.defaultSize;
        const dimensions = typeof s === "string" ? SIZES[s] : s;
        if (!Array.isArray(dimensions) || dimensions.length !== 2 ||
            !Number.isFinite(dimensions[0]) || !Number.isFinite(dimensions[1]) ||
            dimensions[0] <= 0 || dimensions[1] <= 0) {
            throw new Error(`Tamaño de página desconocido o inválido: ${String(s)}`);
        }
        if (landscape !== undefined && typeof landscape !== "boolean")
            throw new Error("La orientación de página debe ser booleana.");
        let [pw, ph] = dimensions;
        if (landscape ?? this.defaultLandscape)
            [pw, ph] = [Math.max(pw, ph), Math.min(pw, ph)];
        if (this.m.left + this.m.right >= pw || this.m.top + this.m.bottom >= ph) {
            throw new Error("Los márgenes deben dejar un área imprimible positiva dentro de la página.");
        }
        this.page = { floats: [], ops: [], fonts: new Set(), images: new Map(), colorSpaces: new Map(), w: pw, h: ph };
        this.pages.push(this.page);
        this.cursor = this.m.top;
        this.naturalTop = false;
        this.pendingAfter = 0;
        if (this.cols.n > 1) {
            this.cols.idx = 0;
            this.cols.top = this.m.top;
            this.applyColumn();
        }
        return this;
    }
    pageBreak() { return this.addPage(); }
    get colWidth() {
        const b = this.baseM ?? this.m, pw = this.page.w;
        return (pw - b.left - b.right - this.cols.gap * (this.cols.n - 1)) / this.cols.n;
    }
    applyColumn() {
        if (this.cols.n <= 1 || !this.baseM)
            return;
        const left = this.baseM.left + this.cols.idx * (this.colWidth + this.cols.gap);
        this.m = { ...this.baseM, left, right: this.page.w - (left + this.colWidth) };
    }
    /** Salto automático: pasa a la columna siguiente o, si no hay, a una página nueva. */
    breakPage() {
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
        if (!Number.isSafeInteger(n) || n < 1)
            throw new Error("El número de columnas debe ser un entero positivo seguro.");
        if (!Number.isFinite(gap) || gap < 0)
            throw new Error("La separación entre columnas debe ser finita y no negativa.");
        const base = this.baseM ?? this.m;
        if (this.page.w - base.left - base.right - gap * (n - 1) <= 0)
            throw new Error("Las columnas no dejan un ancho imprimible positivo.");
        if (!this.baseM)
            this.baseM = { ...this.m };
        this.flushSpace();
        this.cols = { n, gap, idx: 0, top: this.cursor };
        if (n <= 1) {
            this.m = { ...this.baseM };
            this.baseM = null;
        }
        else
            this.applyColumn();
        return this;
    }
    /** Márgenes de la página completa (sin tener en cuenta las columnas). */
    get pageMargins() { return { ...(this.baseM ?? this.m) }; }
    /** Inicia una sección nueva (en página nueva) con tamaño y márgenes propios. */
    section(o = {}) {
        if (o.landscape !== undefined && typeof o.landscape !== "boolean")
            throw new Error("La orientación de página debe ser booleana.");
        const nextSize = o.pageSize ?? this.defaultSize;
        const dimensions = typeof nextSize === "string" ? SIZES[nextSize] : nextSize;
        if (!Array.isArray(dimensions) || dimensions.length !== 2 ||
            !Number.isFinite(dimensions[0]) || !Number.isFinite(dimensions[1]) ||
            dimensions[0] <= 0 || dimensions[1] <= 0) {
            throw new Error(`Tamaño de página desconocido o inválido: ${String(nextSize)}`);
        }
        // Si la sección no especifica orientación, conserva la orientación activa.
        const nextLandscape = o.landscape ?? this.defaultLandscape ?? false;
        const [pageWidth, pageHeight] = nextLandscape
            ? [Math.max(dimensions[0], dimensions[1]), Math.min(dimensions[0], dimensions[1])]
            : [dimensions[0], dimensions[1]];
        // Si venimos de columnas, baseM conserva los márgenes reales de página;
        // this.m contiene márgenes internos ajustados a la columna activa.
        const currentMargins = this.baseM ?? this.m;
        const nextMargins = o.margin === undefined
            ? { ...currentMargins }
            : typeof o.margin === "number"
                ? { top: o.margin, right: o.margin, bottom: o.margin, left: o.margin }
                : { ...o.margin };
        this.validateMargins(nextMargins);
        if (nextMargins.left + nextMargins.right >= pageWidth ||
            nextMargins.top + nextMargins.bottom >= pageHeight) {
            throw new Error("Los márgenes deben dejar un área imprimible positiva dentro de la página.");
        }
        if (o.columns !== undefined) {
            if (!o.columns || !Number.isSafeInteger(o.columns.n) || o.columns.n < 1) {
                throw new Error("El número de columnas debe ser un entero positivo seguro.");
            }
            const gap = o.columns.gap ?? 18;
            if (!Number.isFinite(gap) || gap < 0) {
                throw new Error("La separación entre columnas debe ser finita y no negativa.");
            }
            if (pageWidth - nextMargins.left - nextMargins.right - gap * (o.columns.n - 1) <= 0) {
                throw new Error("Las columnas no dejan un ancho imprimible positivo.");
            }
        }
        // Validar todas las opciones antes de alterar el estado del documento.
        this.defaultSize = Array.isArray(nextSize) ? [nextSize[0], nextSize[1]] : nextSize;
        this.defaultLandscape = o.landscape ?? this.defaultLandscape;
        this.m = nextMargins;
        this.baseM = null;
        this.cols = { n: 1, gap: 0, idx: 0, top: 0 };
        // si la página actual sigue vacía se reutiliza
        if (!this.page.ops.length && this.pages.length === 1) {
            this.pages.pop();
        }
        this.addPage();
        if (o.columns && o.columns.n > 1)
            this.setColumns(o.columns.n, o.columns.gap);
        return this;
    }
    /** Función que dibuja encabezados y pies en cada página (se ejecuta al generar el PDF). */
    setHeaderFooter(fn) { this.headerFooter = fn; return this; }
    /** Inserta los campos PAGE/NUMPAGES del cuerpo cuando ya se conoce el total de páginas. */
    drawDeferredPageFields(pageIndex, totalPages) {
        const page = this.pages[pageIndex];
        if (!page)
            return;
        const fields = this.deferredPageFields.get(page);
        if (!fields?.length)
            return;
        for (const field of fields) {
            const value = field.kind === "page" ? String(pageIndex + 1) : String(totalPages);
            this.text([{ ...field.style, text: value }], field.x, field.y, { width: field.width });
        }
        this.deferredPageFields.delete(page);
    }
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
    get margins() { return { ...this.m }; }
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
    iccCmykColorSpaceObject = null;
    /** Registra un espacio ICCBased CMYK para etiquetar los valores de dispositivo con el perfil de destino. */
    registerOutputIccColorSpace() {
        if (!this.outCmyk || this.spec.pdfx)
            throw new Error("No hay un perfil ICC CMYK disponible para etiquetar el espacio de color.");
        if (this.iccCmykColorSpaceObject === null) {
            const profile = this.w.addStream("/N 4 /Alternate /DeviceCMYK", this.outCmyk.buf);
            this.iccCmykColorSpaceObject = this.w.add(`[/ICCBased ${profile} 0 R]`);
        }
        this.page.colorSpaces.set("CSICC", this.iccCmykColorSpaceObject);
        return "CSICC";
    }
    registerSpotColor(input) {
        // Color is a public structural type: callers can construct object literals
        // and bypass spotColor(). Revalidate at the PDF serialization boundary.
        const c = (0, color_js_1.spotColor)(input.name, input.alternate, input.tint, { overprint: input.overprint });
        // PDF/A uses an sRGB OutputIntent in this writer. Its Separation
        // alternate must therefore be RGB (or independently ICCBased), never
        // an uncharacterized DeviceCMYK space under an RGB output condition.
        const pdfaRgb = this.spec.pdfa;
        const alternate = pdfaRgb
            ? this.rgbUnitOfCmyk(c.alternate)
            : this.cmykOf(c.alternate, false);
        const alternateKey = alternate.map(pdf_js_1.num).join(",");
        let entry = this.spotSpaces.get(c.name);
        if (entry && entry.alternate !== alternateKey) {
            throw new Error(`La tinta plana "${c.name}" se declaró con dos colores alternativos CMYK diferentes.`);
        }
        if (!entry) {
            // A zero Separation tint means no ink. In RGB this is paper white;
            // in CMYK it is the absence of all process inks (all zeros).
            const zero = Array(alternate.length).fill(pdfaRgb ? "1" : "0").join(" ");
            const fn = this.w.add(`<< /FunctionType 2 /Domain [0 1] /C0 [${zero}] /C1 [${alternate.map(pdf_js_1.num).join(" ")}] /N 1 >>`);
            const encodedName = "/" + [...Buffer.from(c.name, "utf8")].map((b) => {
                const ch = String.fromCharCode(b);
                return /[A-Za-z0-9_.-]/.test(ch) ? ch : "#" + b.toString(16).padStart(2, "0").toUpperCase();
            }).join("");
            const alternateSpace = pdfaRgb
                ? "/DeviceRGB"
                : this.outCmyk && !this.spec.pdfx ? `/${this.registerOutputIccColorSpace()}` : "/DeviceCMYK";
            const object = this.w.add(`[/Separation ${encodedName} ${alternateSpace} ${fn} 0 R]`);
            entry = { resource: "CS" + (this.spotSpaces.size + this.deviceNSpaces.size + 1), object, alternate: alternateKey };
            this.spotSpaces.set(c.name, entry);
        }
        this.page.colorSpaces.set(entry.resource, entry.object);
        return entry.resource;
    }
    registerDeviceNColor(input) {
        // Validate even structurally-typed literals; factory validation alone is
        // insufficient because JavaScript callers can bypass the helper. Do not
        // coerce strings/iterables into arrays: the PDF color-space arity is exact.
        if (!Array.isArray(input.names) || !Array.isArray(input.alternates) || !Array.isArray(input.tints)) {
            throw new Error("DeviceN requiere arrays de nombres, alternativos CMYK y tints.");
        }
        const c = (0, color_js_1.deviceNColor)(Array.from(input.names), Array.from(input.alternates), Array.from(input.tints), { overprint: input.overprint });
        const key = JSON.stringify({ names: c.names, alternates: c.alternates });
        let entry = this.deviceNSpaces.get(key);
        if (!entry) {
            const n = c.names.length;
            const pdfaRgb = this.spec.pdfa;
            const components = pdfaRgb ? ["r", "g", "b"] : ["c", "m", "y", "k"];
            const alternateValues = pdfaRgb
                ? c.alternates.map((alternate) => this.rgbUnitOfCmyk(alternate))
                : c.alternates.map((alternate) => this.cmykOf(alternate, false));
            // PDF calculator functions have a restricted operator set: keep the
            // tint inputs on the stack and use only copy/exch/mul/sub/roll/pop.
            // RGB alternates are reflectances; CMYK alternates are ink coverages.
            const expressions = components.map((_component, componentIndex) => {
                const terms = [`${n} copy`, "1"];
                for (let i = n - 1; i >= 0; i--) {
                    const alternate = alternateValues[i][componentIndex];
                    const coefficient = pdfaRgb ? 1 - alternate : alternate;
                    terms.push(`exch ${(0, pdf_js_1.num)(coefficient)} mul 1 exch sub mul`);
                }
                if (!pdfaRgb)
                    terms.push("1 exch sub");
                // Move the new output ahead of the retained tint inputs so the next
                // component can duplicate the original tints rather than prior output.
                terms.push(`${n + 1} -1 roll`);
                return terms.join(" ");
            });
            const program = "{ " + expressions.join(" ") + " " + Array(n).fill("pop").join(" ") + " }";
            const domain = Array(n).fill("0 1").join(" ");
            const range = Array(components.length).fill("0 1").join(" ");
            const fn = this.w.addStream(`/FunctionType 4 /Domain [${domain}] /Range [${range}]`, Buffer.from(program, "ascii"), false);
            const encodedNames = c.names.map((name) => "/" + [...Buffer.from(name, "utf8")].map((b) => {
                const ch = String.fromCharCode(b);
                return /[A-Za-z0-9_.-]/.test(ch) ? ch : "#" + b.toString(16).padStart(2, "0").toUpperCase();
            }).join("")).join(" ");
            const colorantEntries = c.names.map((name, index) => {
                const spot = {
                    kind: "spot",
                    name,
                    alternate: c.alternates[index],
                    tint: 1,
                    overprint: false,
                };
                this.registerSpotColor(spot);
                const separation = this.spotSpaces.get(name);
                if (!separation)
                    throw new Error(`No se pudo registrar el colorante DeviceN "${name}".`);
                const encodedName = "/" + [...Buffer.from(name, "utf8")].map((b) => {
                    const ch = String.fromCharCode(b);
                    return /[A-Za-z0-9_.-]/.test(ch) ? ch : "#" + b.toString(16).padStart(2, "0").toUpperCase();
                }).join("");
                return `${encodedName} ${separation.object} 0 R`;
            });
            const attributes = this.w.add(`<< /Colorants << ${colorantEntries.join(" ")} >> >>`);
            const alternateSpace = pdfaRgb
                ? "/DeviceRGB"
                : this.outCmyk && !this.spec.pdfx ? `/${this.registerOutputIccColorSpace()}` : "/DeviceCMYK";
            const object = this.w.add(`[/DeviceN [${encodedNames}] ${alternateSpace} ${fn} 0 R ${attributes} 0 R]`);
            entry = { resource: "CS" + (this.spotSpaces.size + this.deviceNSpaces.size + 1), object };
            this.deviceNSpaces.set(key, entry);
        }
        this.page.colorSpaces.set(entry.resource, entry.object);
        return entry.resource;
    }
    fillOp(c) {
        if ((0, color_js_1.isSpotColor)(c)) {
            this.recordVectorTac([c.tint]);
            const resource = this.registerSpotColor(c);
            if (c.overprint)
                this.pageOverprint.add(this.page);
            return `${c.overprint ? "/GSov gs " : ""}/${resource} cs ${(0, pdf_js_1.num)(c.tint)} scn`;
        }
        if ((0, color_js_1.isDeviceNColor)(c)) {
            this.recordVectorTac(c.tints);
            const resource = this.registerDeviceNColor(c);
            if (c.overprint)
                this.pageOverprint.add(this.page);
            return `${c.overprint ? "/GSov gs " : ""}/${resource} cs ${c.tints.map(pdf_js_1.num).join(" ")} scn`;
        }
        if (this.spec.colorSpace === "cmyk") {
            const components = this.cmykOf(c).map(pdf_js_1.num).join(" ");
            if (this.outCmyk && !this.spec.pdfx)
                return `/${this.registerOutputIccColorSpace()} cs ${components} scn`;
            return components + " k";
        }
        return this.rgbOf(c).map((v) => (0, pdf_js_1.num)(v / 255)).join(" ") + " rg";
    }
    strokeOp(c) {
        if ((0, color_js_1.isSpotColor)(c)) {
            this.recordVectorTac([c.tint]);
            const resource = this.registerSpotColor(c);
            if (c.overprint)
                this.pageOverprint.add(this.page);
            return `${c.overprint ? "/GSov gs " : ""}/${resource} CS ${(0, pdf_js_1.num)(c.tint)} SCN`;
        }
        if ((0, color_js_1.isDeviceNColor)(c)) {
            this.recordVectorTac(c.tints);
            const resource = this.registerDeviceNColor(c);
            if (c.overprint)
                this.pageOverprint.add(this.page);
            return `${c.overprint ? "/GSov gs " : ""}/${resource} CS ${c.tints.map(pdf_js_1.num).join(" ")} SCN`;
        }
        if (this.spec.colorSpace === "cmyk") {
            const components = this.cmykOf(c).map(pdf_js_1.num).join(" ");
            if (this.outCmyk && !this.spec.pdfx)
                return `/${this.registerOutputIccColorSpace()} CS ${components} SCN`;
            return components + " K";
        }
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
        const cat = this.fontCatalog;
        let found = null, fallback = null;
        // 1) la familia que pide el texto (con sustitutas de medidas equivalentes)
        if (cat && family) {
            const f = cat.font(family, key);
            if (f) {
                const r = { ttf: f.ttf, fauxBold: f.fauxBold, fauxItalic: f.fauxItalic };
                fallback = r;
                if (f.ttf.hasGlyph(cp))
                    found = r;
            }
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
                if (pass === 1)
                    fallback ??= r;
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
        const res = found ?? fallback;
        if (!res)
            throw new Error("No hay fuente disponible: indica options.fonts.regular, options.fontCatalog o instala fuentes en el sistema");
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
            for (const k of ["font", "size", "color", "underline", "strike", "shift", "lang", "family", "familyEa", "familyCs", "bg"])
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
            if (tk.kind === "word" && (tk.text === "\uE000" || tk.text === "\uE001")) {
                const fields = this.deferredPageFields.get(this.page) ?? [];
                fields.push({ x: pen, y: yTop, kind: tk.text === "\uE000" ? "page" : "pages", style: tk.style, width: tk.width });
                this.deferredPageFields.set(this.page, fields);
                pen += w;
                continue;
            }
            if (tk.style.bg && !tk.hang && tk.kind !== "break") {
                const sz = tk.style.size, tt = tk.rf.ttf;
                this.rect(pen, baseline - (tt.lineAscent / tt.unitsPerEm) * sz, w, ((tt.lineAscent + tt.lineDescent) / tt.unitsPerEm) * sz, { fill: tk.style.bg });
            }
            if (tk.kind === "word")
                this.drawToken(tk, pen, baseline);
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
    get overprint() { return this.overprintBlackText ?? this.spec.colorSpace === "cmyk"; }
    isPureK(c) { if ((0, color_js_1.isSpotColor)(c) || (0, color_js_1.isDeviceNColor)(c))
        return false; const k = this.cmykOf(c); return k[0] === 0 && k[1] === 0 && k[2] === 0 && k[3] === 1; }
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
        const drawRange = (x, y, start, end) => {
            let yy = y;
            for (let i = start; i < Math.min(end, lines.length); i++) {
                const l = lines[i], f = i === 0 ? st.firstLine ?? 0 : 0;
                this.drawLayoutLine(l, x + il + (l.rtl ? 0 : f), yy, w - f, this.lineAlign(st));
                yy += l.height;
            }
        };
        return { height, lines, draw: (x, y) => drawRange(x, y, 0, lines.length), drawRange };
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
                const x0 = f.x - f.dl, x1 = f.x + f.w + f.dr;
                segs = segs.flatMap(([p, q]) => (x1 <= p || x0 >= q ? [[p, q]] : [[p, Math.min(q, x0)], [Math.max(p, x1), q]].filter(([s, e]) => e - s > 1)));
            }
            const best = segs.sort((s1, s2) => s2[1] - s2[0] - (s1[1] - s1[0]))[0];
            if (best && best[1] - best[0] >= Math.min(40, R - L))
                return { l: best[0], r: best[1] };
            this.cursor = Math.max(...ex.map((f) => f.y + f.h + f.db));
            this.ensureSpace(h);
        }
        return { l: L, r: R };
    }
    /** Registra un objeto flotante: el texto de los párrafos siguientes lo rodeará. */
    addExclusion(r, mode, dist = { t: 0, b: 0, l: 0, r: 0 }) {
        this.page.floats.push({ ...r, mode, dt: dist.t, db: dist.b, dl: dist.l, dr: dist.r });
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
        const vOrig = (rel) => {
            switch (rel) {
                case "page": return [0, PH];
                case "topMargin":
                case "insideMargin": return [0, m.top];
                case "bottomMargin":
                case "outsideMargin": return [PH - m.bottom, PH];
                case "paragraph":
                case "line": return [ay, ay];
                default: return [m.top, PH - m.bottom]; // margin
            }
        };
        const [hs, he] = hOrig(o.relH ?? "column"), [vs, ve] = vOrig(o.relV ?? "paragraph");
        let x = hs + (o.offH ?? 0), y = vs + (o.offV ?? 0);
        if (o.alignH)
            x = o.alignH === "center" ? hs + (he - hs - o.w) / 2 : o.alignH === "right" || o.alignH === "outside" ? he - o.w : hs;
        if (o.alignV)
            y = o.alignV === "center" ? vs + (ve - vs - o.h) / 2 : o.alignV === "bottom" ? ve - o.h : vs;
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
        if (o.wrap === "square" || o.wrap === "topbottom")
            this.addExclusion({ x, y, w: o.w, h: o.h }, o.wrap, o.dist);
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
        const useIccCmyk = target === "cmyk" && !!this.outCmyk && !this.spec.pdfx;
        const name = `Im${this.images.size + 1}`;
        const mk = (obj, w, h, cs, o = {}) => ({ name, obj, w, h, cs, dpi: null, hasAlpha: false, converted: false, profile: "—", tac: null, placements: [], ...o });
        let res;
        if ((0, jpeg_js_1.isJpeg)(buf)) {
            const info = (0, jpeg_js_1.jpegInfo)(buf);
            (0, jpeg_js_1.validateJpegEnd)(buf);
            const csName = { 1: "DeviceGray", 3: "DeviceRGB", 4: "DeviceCMYK" }[info.components];
            if (!csName)
                throw new Error("JPEG con un número de componentes no soportado");
            const prof = info.components === 3 ? this.parseIcc(info.icc, "RGB ") : info.components === 4 ? this.parseIcc(info.icc, "CMYK") : info.components === 1 ? this.parseIcc(info.icc, "GRAY") : null;
            const pname = prof ? prof.description() || "perfil incrustado" : "ninguno";
            // En modo estricto, rechazar la ausencia del perfil de origen antes de
            // intentar decodificar el raster: el metadato de color es requisito
            // independiente de que el JPEG contenga tablas DQT/DHT completas.
            if (info.components === 4 && this.requireIccColorManagement && !prof) {
                throw new Error("La imagen CMYK no contiene perfil ICC de origen; la gestión ICC estricta requiere un perfil incrustado.");
            }
            if (info.components === 4 && target === "cmyk" && useIccCmyk && !prof)
                this.unmanagedCmykImageSource = true;
            let convert = false;
            if (info.components === 1)
                convert = target === "cmyk" || (target === "rgb" && !!prof);
            else if (info.components === 3)
                convert = target === "cmyk" ||
                    (target === "rgb" && (prof ? !this.isOutputRgbLike(prof) : this.hasCustomRgbOutput()));
            else if (info.components === 4)
                convert = target === "rgb" || (this.requireIccColorManagement && !prof) || (!!prof && !!this.outCmyk && !prof.isByteIdenticalTo(this.outCmyk));
            if (!convert) {
                const decode = info.components === 4 && info.adobe ? "/Decode [1 0 1 0 1 0 1 0] " : "";
                const imageCs = info.components === 4 && useIccCmyk ? "CSICC" : csName;
                const obj = this.w.addStream(`/Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /${imageCs} /BitsPerComponent 8 /Filter /DCTDecode ${decode}`, buf, false);
                // A retained CMYK DCT stream still needs a TAC measurement for preflight.
                // Decode only for analysis; keep the original JPEG bytes and /DCTDecode in the PDF.
                let tac = null, tacWarning;
                if (info.components === 4 && target === "cmyk") {
                    try {
                        tac = PdfDocument.maxTac((0, jpeg_js_1.decodeJpeg)(buf).data);
                    }
                    catch (error) {
                        tacWarning = `No se pudo medir el TAC del JPEG CMYK conservado: ${error instanceof Error ? error.message : String(error)}`;
                    }
                }
                res = mk(obj, info.width, info.height, imageCs, { dpi: info.dpi, tac, tacWarning, profile: imageCs === "CSICC" && this.outCmyk ? (this.unmanagedCmykImageSource ? `sin perfil ICC de origen; asumida condición de salida: ${this.outCmyk.description() || "perfil ICC de destino"}` : (this.outCmyk.description() || "perfil ICC de destino")) : pname });
            }
            else {
                const dj = (0, jpeg_js_1.decodeJpeg)(buf);
                let out, cs;
                if (dj.components === 1) {
                    out = this.convertPixels(dj.data, "GRAY", prof);
                    // An untagged grayscale JPEG remains a one-channel DeviceGray image.
                    // Only a real ICC Gray→RGB transform produces three-channel DeviceRGB bytes.
                    cs = target === "cmyk" ? (useIccCmyk ? "CSICC" : "DeviceCMYK") : (prof ? "DeviceRGB" : "DeviceGray");
                }
                else if (dj.components === 3) {
                    out = this.convertPixels(dj.data, "RGB ", prof);
                    cs = target === "cmyk" ? (useIccCmyk ? "CSICC" : "DeviceCMYK") : "DeviceRGB";
                }
                else {
                    out = this.convertPixels(dj.data, "CMYK", prof);
                    cs = target === "cmyk" ? (useIccCmyk ? "CSICC" : "DeviceCMYK") : "DeviceRGB";
                }
                res = mk(this.xobj(dj.width, dj.height, cs, out), dj.width, dj.height, cs, { dpi: info.dpi, converted: true, profile: cs === "CSICC" && this.outCmyk ? (this.outCmyk.description() || "perfil ICC de destino") : pname, tac: cs === "DeviceCMYK" || cs === "CSICC" ? PdfDocument.maxTac(out) : null });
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
            const prof = img.channels === 3 ? this.parseIcc(img.icc, "RGB ") : img.channels === 1 ? this.parseIcc(img.icc, "GRAY") : null;
            if (img.colorWarning && target === "cmyk" && (this.requireIccColorManagement || this.spec.pdfx)) {
                throw new Error("La gestión ICC estricta no puede convertir la imagen PNG: " + img.colorWarning);
            }
            let cs = "DeviceGray", out = data, converted = false;
            if (img.channels === 1 && target === "cmyk") {
                out = this.convertPixels(data, "GRAY", prof, img.renderingIntent);
                cs = useIccCmyk ? "CSICC" : "DeviceCMYK";
                converted = true;
            }
            else if (img.channels === 1 && target === "rgb" && prof) {
                out = this.convertPixels(data, "GRAY", prof, img.renderingIntent);
                cs = "DeviceRGB";
                converted = true;
            }
            else if (img.channels === 3) {
                if (target === "cmyk") {
                    out = this.convertPixels(data, "RGB ", prof, img.renderingIntent);
                    cs = useIccCmyk ? "CSICC" : "DeviceCMYK";
                    converted = true;
                }
                else {
                    cs = "DeviceRGB";
                    if (prof ? !this.isOutputRgbLike(prof) : this.hasCustomRgbOutput()) {
                        out = this.convertPixels(data, "RGB ", prof, img.renderingIntent);
                        converted = true;
                    }
                }
            }
            const sm = useSmask ? this.xobj(img.width, img.height, "DeviceGray", alpha) : 0;
            res = mk(this.xobj(img.width, img.height, cs, out, sm ? `/SMask ${sm} 0 R ` : ""), img.width, img.height, cs, {
                dpi: img.dpi ?? null, hasAlpha: useSmask, converted, colorWarning: img.colorWarning, profile: cs === "CSICC" && this.outCmyk ? (this.outCmyk.description() || "perfil ICC de destino") : prof ? prof.description() || "perfil incrustado" : "ninguno", tac: cs === "DeviceCMYK" || cs === "CSICC" ? PdfDocument.maxTac(out, useSmask ? alpha : null) : null,
            });
        }
        else
            throw new Error("Formato de imagen no soportado (JPG, PNG, GIF o BMP)");
        this.images.set(key, res);
        return res;
    }
    image(src, o = {}) {
        for (const [name, value] of [["x", o.x], ["y", o.y]]) {
            if (value !== undefined && !Number.isFinite(value))
                throw new Error(`La coordenada de imagen ${name} debe ser finita.`);
        }
        for (const [name, value] of [["width", o.width], ["height", o.height]]) {
            if (value !== undefined && (!Number.isFinite(value) || value <= 0))
                throw new Error(`La dimensión de imagen ${name} debe ser finita y positiva.`);
        }
        if (o.rotate !== undefined && !Number.isFinite(o.rotate))
            throw new Error("La rotación de imagen debe ser finita.");
        if (o.align !== undefined && !["left", "center", "right", "start", "end"].includes(o.align))
            throw new Error("Alineación de imagen desconocida.");
        if (o.crop) {
            const { l, t, r, b } = o.crop;
            if (![l, t, r, b].every(v => Number.isFinite(v) && v >= 0 && v < 1) || l + r >= 1 || t + b >= 1) {
                throw new Error("El recorte de imagen debe usar fracciones finitas no negativas y dejar un área visible.");
            }
        }
        const im = this.registerImage(typeof src === "string" ? (0, node_fs_1.readFileSync)(src) : src);
        if (im.cs === "CSICC")
            this.registerOutputIccColorSpace();
        const cr = o.crop, visFrac = cr ? 1 - cr.l - cr.r : 1, visFracV = cr ? 1 - cr.t - cr.b : 1;
        const ratio = (im.h * visFracV) / (im.w * visFrac);
        if (!Number.isFinite(ratio) || ratio <= 0)
            throw new Error("La proporción visible de la imagen debe ser finita y positiva.");
        let w = o.width, h = o.height;
        if (w === undefined && h === undefined) {
            w = Math.min(im.w * visFrac * 0.75, this.contentWidth);
            h = w * ratio;
        }
        else if (w === undefined)
            w = h / ratio;
        else if (h === undefined)
            h = w * ratio;
        if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
            throw new Error("Las dimensiones calculadas de la imagen deben ser finitas y positivas.");
        }
        const flow = o.y === undefined;
        // al girar, el objeto ocupa su caja envolvente
        const th = ((o.rotate ?? 0) * Math.PI) / 180;
        const bounds = () => o.rotate
            ? { width: Math.abs(w * Math.cos(th)) + Math.abs(h * Math.sin(th)), height: Math.abs(w * Math.sin(th)) + Math.abs(h * Math.cos(th)) }
            : { width: w, height: h };
        let { width: bw, height: bh } = bounds();
        if (![bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) {
            throw new Error("La caja envolvente de la imagen debe tener dimensiones finitas y positivas.");
        }
        if (flow) {
            const avail = this.bottom() - this.top();
            if (bh > avail) {
                const k = avail / bh;
                w *= k;
                h *= k;
                // La caja envolvente también debe recalcularse: las dimensiones
                // anteriores corresponden a la imagen sin escalar y desajustan
                // alineación, desplazamiento vertical y cursor tras una rotación.
                ({ width: bw, height: bh } = bounds());
                if (![w, h, bw, bh].every(Number.isFinite) || w <= 0 || h <= 0 || bw <= 0 || bh <= 0) {
                    throw new Error("El ajuste de tamaño de la imagen produjo dimensiones no finitas o no positivas.");
                }
            }
            this.ensureSpace(Math.min(bh, avail));
        }
        let x = o.x ?? (o.align === "center" ? this.m.left + (this.contentWidth - bw) / 2 : o.align === "right" || o.align === "end" ? this.m.left + this.contentWidth - bw : this.m.left);
        let y = o.y ?? this.cursor;
        if (flow && o.rotate) {
            x += (bw - w) / 2;
            y += (bh - h) / 2;
        }
        this.page.images.set(im.name, im.obj);
        im.placements.push({ w: w, h: h, pixelW: im.w * visFrac, pixelH: im.h * visFracV });
        // matriz de dibujo: imagen completa (más grande si hay recorte) recortada a la caja visible
        const fw = w / visFrac, fh = h / visFracV;
        const fx = x - (cr ? cr.l * fw : 0), fy = y - (cr ? cr.t * fh : 0);
        const matrixValues = [x, y, w, h, fw, fh, fx, fy, x + w, y + h, fy + fh];
        if (o.rotate) {
            const angle = (-o.rotate * Math.PI) / 180;
            const cosine = Math.cos(angle), sine = Math.sin(angle);
            const cx = x + w / 2, cy = this.py(y + h / 2);
            matrixValues.push(cx, cy);
            for (const px of [x, x + w])
                for (const py of [this.py(y), this.py(y + h)]) {
                    const dx = px - cx, dy = py - cy;
                    matrixValues.push(cx + cosine * dx - sine * dy, cy + sine * dx + cosine * dy);
                }
        }
        if (!matrixValues.every(Number.isFinite) || fw <= 0 || fh <= 0) {
            throw new Error("La matriz de colocación de la imagen contiene coordenadas o dimensiones no finitas.");
        }
        this.page.images.set(im.name, im.obj);
        im.placements.push({ w, h, pixelW: im.w * visFrac, pixelH: im.h * visFracV });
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
        if (!o || !Array.isArray(o.rows) || (o.headers !== undefined && !Array.isArray(o.headers))) {
            throw new Error("Las filas y cabeceras de la tabla deben ser arreglos válidos.");
        }
        if (o.rows.some((row) => !Array.isArray(row))) {
            throw new Error("Cada fila de la tabla debe ser un arreglo.");
        }
        const size = o.fontSize ?? 10, pad = o.padding ?? 4;
        if (!Number.isFinite(size) || size <= 0)
            throw new Error("El tamaño de fuente de la tabla debe ser finito y positivo.");
        if (!Number.isFinite(pad) || pad < 0)
            throw new Error("El relleno de la tabla debe ser finito y no negativo.");
        const ncols = Math.max(o.headers?.length ?? 0, ...o.rows.map((r) => r.length));
        if (!ncols)
            return this;
        const totalW = o.width ?? this.contentWidth, x0 = o.x ?? this.m.left;
        if (!Number.isFinite(totalW) || totalW <= 0)
            throw new Error("El ancho de la tabla debe ser finito y positivo.");
        if (!Number.isFinite(x0))
            throw new Error("La coordenada X de la tabla debe ser finita.");
        const weights = o.columnWidths ?? Array(ncols).fill(1);
        if (!Array.isArray(weights) || weights.length !== ncols ||
            weights.some((weight) => !Number.isFinite(weight) || weight <= 0)) {
            throw new Error("Los pesos de las columnas deben ser finitos, positivos y coincidir con el número de columnas.");
        }
        const sum = weights.reduce((a, b) => a + b, 0);
        if (!Number.isFinite(sum) || sum <= 0)
            throw new Error("La suma de los pesos de las columnas debe ser finita y positiva.");
        const widths = weights.map((wt) => (wt / sum) * totalW);
        if (widths.some((width) => !Number.isFinite(width) || width <= 0 || pad * 2 >= width)) {
            throw new Error("El ancho de cada columna debe ser positivo y mayor que el doble del relleno.");
        }
        const border = o.borderColor ?? "#999999";
        const draw = (cells, header, idx) => {
            const st = { font: header ? "bold" : "regular", size, lineHeight: 1.25, color: header ? o.headerColor ?? "#000000" : "#000000", rtl: o.rtl, lang: o.lang };
            const lines = Array.from({ length: ncols }, (_, i) => this.layout(String(cells[i] ?? ""), st, Math.max(widths[i] - 2 * pad, 4)));
            const h = Math.max(...lines.map((ls) => ls.reduce((a, l) => a + l.height, 0))) + 2 * pad;
            if (this.cursor + h > this.bottom() && this.cursor > this.top() + 0.5) {
                this.addPage();
                if ((o.repeatHeader ?? true) && o.headers && !header)
                    draw(o.headers, true, -1);
            }
            // en tablas RTL las columnas se disponen de derecha a izquierda
            let cx = o.rtl ? x0 + totalW : x0;
            for (let i = 0; i < ncols; i++) {
                const fill = header ? o.headerFill ?? "#E6E6E6" : o.zebra && idx % 2 === 1 ? o.zebra : undefined;
                const colX = o.rtl ? cx - widths[i] : cx;
                this.rect(colX, this.cursor, widths[i], h, { fill, stroke: border, lineWidth: 0.5 });
                let yy = this.cursor + pad;
                for (const l of lines[i]) {
                    this.drawLayoutLine(l, colX + pad, yy, widths[i] - 2 * pad, o.align?.[i] ?? "start");
                    yy += l.height;
                }
                cx += o.rtl ? -widths[i] : widths[i];
            }
            this.cursor += h;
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
        validateChartData("bar", o?.data);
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
        if (!Array.isArray(o?.labels) || o.labels.length === 0 || o.labels.some((label) => typeof label !== "string")) {
            throw new Error("El gráfico agrupado requiere al menos una etiqueta de categoría de texto.");
        }
        validateChartData("grouped", o?.series);
        if (o.series.some((series) => series.values.length !== o.labels.length)) {
            throw new Error("Cada serie del gráfico agrupado debe tener un valor por etiqueta.");
        }
        const W = o.width ?? this.contentWidth, H = o.height ?? 220;
        const { x, y, flow } = this.place(H, o.x, o.y);
        const legendH = o.series.length > 1 ? 16 : 0;
        if (o.orientation === "horizontal") {
            const top = y + (o.title ? 24 : 8) + legendH, bottom = y + H - 8;
            const leftMargin = Math.min(104, Math.max(36, W * 0.28), W * 0.42);
            const left = x + leftMargin, right = x + W - 10;
            if (o.title)
                this.label(o.title, x + W / 2, y + 10, { size: 12, font: "bold", align: "center", color: "#000000" });
            const n = o.labels.length;
            let lo = 0, hi = 0;
            for (let i = 0; i < n; i++) {
                if (o.stacked) {
                    let pos = 0, neg = 0;
                    for (const series of o.series) {
                        const value = series.values[i] ?? 0;
                        if (value >= 0)
                            pos += value;
                        else
                            neg += value;
                    }
                    hi = Math.max(hi, pos);
                    lo = Math.min(lo, neg);
                }
                else
                    for (const series of o.series) {
                        const value = series.values[i] ?? 0;
                        hi = Math.max(hi, value);
                        lo = Math.min(lo, value);
                    }
            }
            const scale = niceScale(lo, hi, 5);
            const xOf = (value) => left + ((value - scale.min) / (scale.max - scale.min)) * (right - left);
            for (let value = scale.min; value <= scale.max + scale.step / 1000; value += scale.step) {
                const xx = xOf(value);
                this.line(xx, top, xx, bottom, { stroke: "#DDDDDD", lineWidth: 0.5 });
                this.label(fmt(value) + (o.percent ? "%" : ""), xx, bottom + 1, { align: "center" });
            }
            this.line(xOf(0), top, xOf(0), bottom, { stroke: "#666666", lineWidth: 0.8 });
            const slot = (bottom - top) / n, groupHeight = slot * 0.72;
            const barHeight = o.stacked ? groupHeight : groupHeight / o.series.length;
            for (let i = 0; i < n; i++) {
                const groupTop = top + slot * i + (slot - groupHeight) / 2;
                this.label(this.fit(o.labels[i] ?? "", left - x - 8, 8), left - 8, groupTop + groupHeight / 2, { align: "right" });
                let positiveBase = 0, negativeBase = 0;
                o.series.forEach((series, seriesIndex) => {
                    const value = series.values[i] ?? 0;
                    let start, end;
                    if (o.stacked) {
                        if (value >= 0) {
                            start = positiveBase;
                            end = positiveBase + value;
                            positiveBase = end;
                        }
                        else {
                            start = negativeBase;
                            end = negativeBase + value;
                            negativeBase = end;
                        }
                    }
                    else {
                        start = 0;
                        end = value;
                    }
                    const yy = o.stacked ? groupTop : groupTop + barHeight * seriesIndex;
                    const color = series.color ?? exports.PALETTE[seriesIndex % exports.PALETTE.length];
                    this.rect(Math.min(xOf(start), xOf(end)), yy, Math.abs(xOf(end) - xOf(start)), barHeight, { fill: color, stroke: "#FFFFFF", lineWidth: 0.4 });
                });
            }
            if (legendH) {
                let lx = left;
                o.series.forEach((series, seriesIndex) => {
                    this.rect(lx, y + (o.title ? 24 : 8) + 3, 8, 8, { fill: series.color ?? exports.PALETTE[seriesIndex % exports.PALETTE.length] });
                    this.label(series.name, lx + 12, y + (o.title ? 24 : 8) + 7);
                    lx += 20 + this.measure(series.name, 8) + 10;
                });
            }
            if (flow)
                this.cursor += H + 10;
            return this;
        }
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
            this.label(fmt(v) + (o.percent ? "%" : ""), left - 4, yOf(v), { align: "right" });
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
    areaChart(o) {
        if (!Array.isArray(o?.labels) || o.labels.length === 0 || o.labels.some((label) => typeof label !== "string")) {
            throw new Error("El gráfico de áreas requiere al menos una etiqueta de categoría de texto.");
        }
        validateChartData("line", o?.series);
        if (o.series.some((series) => series.values.length !== o.labels.length)) {
            throw new Error("Cada serie del gráfico de áreas debe tener un valor por etiqueta.");
        }
        const W = o.width ?? this.contentWidth, H = o.height ?? 220;
        const { x, y, flow } = this.place(H, o.x, o.y);
        const legendH = o.series.length > 1 ? 16 : 0;
        const top = y + (o.title ? 24 : 8) + legendH, bottom = y + H - 22, left = x + 44, right = x + W - 12;
        if (o.title)
            this.label(o.title, x + W / 2, y + 10, { size: 12, font: "bold", align: "center", color: "#000000" });
        const n = o.labels.length;
        const bases = o.labels.map((_, i) => {
            let positive = 0, negative = 0;
            for (const series of o.series) {
                const value = series.values[i];
                if (o.stacked) {
                    if (value >= 0)
                        positive += value;
                    else
                        negative += value;
                }
            }
            return { positive, negative };
        });
        const min = o.stacked ? Math.min(0, ...bases.map(v => v.negative)) : Math.min(0, ...o.series.flatMap(s => s.values));
        const max = o.stacked ? Math.max(0, ...bases.map(v => v.positive)) : Math.max(0, ...o.series.flatMap(s => s.values));
        const sc = niceScale(min, max, 5);
        const yOf = (v) => bottom - ((v - sc.min) / (sc.max - sc.min)) * (bottom - top);
        for (let v = sc.min; v <= sc.max + sc.step / 1000; v += sc.step) {
            this.line(left, yOf(v), right, yOf(v), { stroke: "#DDDDDD", lineWidth: 0.5 });
            this.label(fmt(v) + (o.percent ? "%" : ""), left - 4, yOf(v), { align: "right" });
        }
        this.line(left, yOf(0), right, yOf(0), { stroke: "#666666", lineWidth: 0.8 });
        const xOf = (i) => left + 12 + (n > 1 ? ((right - left - 24) * i) / (n - 1) : (right - left - 24) / 2);
        const slot = (right - left) / n;
        o.labels.forEach((label, i) => this.label(this.fit(label, slot - 2, 8), xOf(i), bottom + 11, { align: "center" }));
        const positive = new Array(n).fill(0), negative = new Array(n).fill(0);
        o.series.forEach((series, si) => {
            const color = series.color ?? exports.PALETTE[si % exports.PALETTE.length];
            const upper = [], lower = [];
            series.values.forEach((value, i) => {
                const start = o.stacked ? (value >= 0 ? positive[i] : negative[i]) : 0;
                const end = start + value;
                if (o.stacked) {
                    if (value >= 0)
                        positive[i] = end;
                    else
                        negative[i] = end;
                }
                upper.push([xOf(i), yOf(end)]);
                lower.push([xOf(i), yOf(start)]);
            });
            this.polygon([...upper, ...lower.reverse()], { fill: color, stroke: color, lineWidth: 0.7 }, true);
            this.polygon(upper, { stroke: color, lineWidth: 1.2 }, false);
        });
        if (legendH) {
            let lx = left;
            o.series.forEach((series, si) => {
                this.rect(lx, y + (o.title ? 24 : 8) + 3, 8, 8, { fill: series.color ?? exports.PALETTE[si % exports.PALETTE.length] });
                this.label(series.name, lx + 12, y + (o.title ? 24 : 8) + 7);
                lx += 20 + this.measure(series.name, 8) + 10;
            });
        }
        if (flow)
            this.cursor += H + 10;
        return this;
    }
    lineChart(o) {
        if (!Array.isArray(o?.labels) || o.labels.length === 0 || o.labels.some((label) => typeof label !== "string")) {
            throw new Error("El gráfico de líneas requiere al menos una etiqueta de categoría de texto.");
        }
        validateChartData("line", o?.series);
        if (o.series.some((series) => series.values.length !== o.labels.length)) {
            throw new Error("Cada serie del gráfico de líneas debe tener un valor por etiqueta.");
        }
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
        validateChartData("pie", o?.data);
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
    datePdf(date = this.date) {
        const d = date, p = (n) => String(n).padStart(2, "0");
        return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}+00'00'`;
    }
    xmp(title, documentId, instanceId) {
        const e = (s) => {
            // XML 1.0 Char production permits TAB, LF, CR, valid BMP scalar values,
            // and supplementary code points. Iterating by code point accepts valid
            // surrogate pairs but rejects isolated UTF-16 surrogates.
            for (const character of s) {
                const codePoint = character.codePointAt(0);
                const allowed = codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d
                    || (codePoint >= 0x20 && codePoint <= 0xd7ff)
                    || (codePoint >= 0xe000 && codePoint <= 0xfffd)
                    || (codePoint >= 0x10000 && codePoint <= 0x10ffff);
                if (!allowed) {
                    throw new Error("Los metadatos XMP contienen caracteres no permitidos por XML 1.0.");
                }
            }
            return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        };
        const iso = this.date.toISOString().replace(/\.\d{3}Z$/, "Z");
        const language = e(this.lang ?? "en-US");
        let d = `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${e(title)}</rdf:li></rdf:Alt></dc:title><dc:language><rdf:Bag><rdf:li>${language}</rdf:li></rdf:Bag></dc:language>`;
        if (this.author)
            d += `<dc:creator><rdf:Seq><rdf:li>${e(this.author)}</rdf:li></rdf:Seq></dc:creator>`;
        if (this.subject)
            d += `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${e(this.subject)}</rdf:li></rdf:Alt></dc:description>`;
        d += `</rdf:Description>`;
        d += `<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Producer>${e(config_js_1.PRODUCER)}</pdf:Producer>${this.spec.pdfx ? "<pdf:Trapped>False</pdf:Trapped>" : ""}${this.keywords ? `<pdf:Keywords>${e(this.keywords)}</pdf:Keywords>` : ""}</rdf:Description>`;
        if (this.spec.pdfx)
            d += `<rdf:Description rdf:about="" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"><xmpMM:DocumentID>uuid:${documentId}</xmpMM:DocumentID><xmpMM:InstanceID>uuid:${instanceId}</xmpMM:InstanceID><xmpMM:VersionID>1</xmpMM:VersionID><xmpMM:RenditionClass>default</xmpMM:RenditionClass></rdf:Description>`;
        d += `<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreatorTool>${e(this.creator ?? config_js_1.PRODUCER)}</xmp:CreatorTool><xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:MetadataDate>${iso}</xmp:MetadataDate></rdf:Description>`;
        if (this.spec.pdfa)
            d += `<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"><pdfaid:part>${this.spec.pdfa}</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>`;
        // The Adobe PDF/X extension schema (pdfx) is used by the 2003 profiles.
        // ISO 15930-7 introduces the distinct pdfxid schema for PDF/X-4 and later.
        // GTS_PDFXConformance is intentionally omitted: it belongs to the legacy
        // PDF/X-1a:2001 identification mechanism, not the supported 2003 and PDF/X-4 profiles.
        if (this.spec.pdfx === "1a" || this.spec.pdfx === "3") {
            const version = this.spec.pdfx === "1a" ? "PDF/X-1a:2003" : "PDF/X-3:2003";
            d += `<rdf:Description rdf:about="" xmlns:pdfx="http://ns.adobe.com/pdfx/1.3/"><pdfx:GTS_PDFXVersion>${version}</pdfx:GTS_PDFXVersion></rdf:Description>`;
        }
        else if (this.spec.pdfx === "4") {
            d += `<rdf:Description rdf:about="" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/"><pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion></rdf:Description>`;
        }
        return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${d}</rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>`;
    }
    buildFont(en) {
        const w = this.w, t = en.ttf;
        const tag = (0, node_crypto_1.createHash)("md5").update(t.postScriptName + en.res).digest("hex").slice(0, 6).toUpperCase().replace(/[0-9]/g, (c) => "GHIJKLMNOP"[+c]);
        const base = `${tag}+${t.postScriptName}`;
        const k = 1000 / t.unitsPerEm, r = (v) => Math.round(v * k);
        const noSubsetting = t.noSubsetting;
        let sub, ff;
        if (t.isCff) {
            sub = noSubsetting ? Buffer.from(t.table("CFF ")) : t.subsetCff(en.used);
            ff = w.addStream("/Subtype /CIDFontType0C", sub);
        }
        else {
            sub = noSubsetting ? t.fullFont() : t.subset(en.used);
            ff = w.addStream(`/Length1 ${sub.length}`, sub);
        }
        const flags = 32 | (t.isFixedPitch ? 1 : 0) | (t.italicAngle !== 0 ? 64 : 0);
        const gids = [...en.used].sort((a, b) => a - b);
        // CIDSet: mapa de bits con los CID presentes en la fuente recortada (obligatorio en PDF/A-1, y exacto porque el recorte renumera glifos)
        const cids = [...gids.map((g) => t.codeOf(g)), ...en.dups.keys()];
        const cidBits = Buffer.alloc((Math.max(...cids) >> 3) + 1);
        for (const c of cids)
            cidBits[c >> 3] |= 0x80 >> (c & 7);
        const withCidSet = !noSubsetting && (this.spec.pdfa === 1 || (!this.spec.pdfa && !this.spec.pdfx && !t.isCff)); // CIDSet solo para subconjuntos; PDF/X no lo exige y una fuente completa no es subset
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
                map.writeUInt16BE(noSubsetting ? g : (gm.get(g) ?? 0), t.codeOf(g) * 2);
            for (const [c, g] of en.dups)
                map.writeUInt16BE(noSubsetting ? g : (gm.get(g) ?? 0), c * 2);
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
        const title = this.title ?? "Sin título";
        const fontObjs = new Map();
        for (const en of this.entries.values())
            if (en.used.size)
                fontObjs.set(en, this.buildFont(en));
        const gsOv = this.pageOverprint.size ? w.add("<< /Type /ExtGState /OP true /op true /OPM 1 >>") : 0;
        const b = this.bleed;
        const pageObjs = [];
        for (const pg of this.pages) {
            const body = (b ? `1 0 0 1 ${(0, pdf_js_1.num)(b)} ${(0, pdf_js_1.num)(b)} cm\n` : "") + pg.ops.join("\n");
            const content = w.addStream("", Buffer.from(body, "latin1"), this.compress !== false);
            const fnt = [...pg.fonts].map((en) => `/${en.res} ${fontObjs.get(en)} 0 R`).join(" ");
            const xo = [...pg.images].map(([n, ob]) => `/${n} ${ob} 0 R`).join(" ");
            const gsRes = this.pageOverprint.has(pg) ? `/ExtGState << /GSov ${gsOv} 0 R >>` : "";
            const colorSpaces = [...pg.colorSpaces].map(([name, object]) => `/${name} ${object} 0 R`).join(" ");
            const colorRes = colorSpaces ? `/ColorSpace << ${colorSpaces} >>` : "";
            const res = `<< /ProcSet [/PDF /Text /ImageB /ImageC] ${fnt ? `/Font << ${fnt} >>` : ""} ${xo ? `/XObject << ${xo} >>` : ""} ${colorRes} ${gsRes} >>`;
            const mw = pg.w + 2 * b, mh = pg.h + 2 * b;
            const boxes = sp.pdfx || b ? ` /TrimBox [${(0, pdf_js_1.num)(b)} ${(0, pdf_js_1.num)(b)} ${(0, pdf_js_1.num)(b + pg.w)} ${(0, pdf_js_1.num)(b + pg.h)}] /BleedBox [0 0 ${(0, pdf_js_1.num)(mw)} ${(0, pdf_js_1.num)(mh)}]` : "";
            pageObjs.push(w.add(`<< /Type /Page /Parent ${this.pagesObj} 0 R /MediaBox [0 0 ${(0, pdf_js_1.num)(mw)} ${(0, pdf_js_1.num)(mh)}]${boxes} /Resources ${res} /Contents ${content} 0 R >>`));
        }
        w.set(this.pagesObj, `<< /Type /Pages /Kids [${pageObjs.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjs.length} >>`);
        let outputIntent = "";
        if (sp.pdfa) {
            const outputProfile = this.outputRgbProfile?.buf ?? (0, icc_js_1.buildSrgbProfile)();
            const isSrgbOutput = this.srgbProfile !== null && outputProfile.equals(this.srgbProfile.buf);
            const condition = isSrgbOutput ? "sRGB" : "Custom RGB profile";
            const icc = w.addStream("/N 3 /Alternate /DeviceRGB", outputProfile);
            const oi = w.add(`<< /Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier ${(0, pdf_js_1.pdfText)(condition)} /RegistryName (http://www.color.org) /Info ${(0, pdf_js_1.pdfText)(condition)} /DestOutputProfile ${icc} 0 R >>`);
            outputIntent = `/OutputIntents [${oi} 0 R]`;
        }
        if (sp.pdfx) {
            const cond = this.outputCondition ?? this.outputConditionIdentifier ?? "Custom";
            const id = this.outputConditionIdentifier ?? "Custom";
            const icc = w.addStream("/N 4 /Alternate /DeviceCMYK", this.iccCmyk);
            const oi = w.add(`<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier ${(0, pdf_js_1.pdfText)(id)} /OutputCondition ${(0, pdf_js_1.pdfText)(cond)} /RegistryName (http://www.color.org) /Info ${(0, pdf_js_1.pdfText)(cond)} /DestOutputProfile ${icc} 0 R >>`);
            outputIntent = `/OutputIntents [${oi} 0 R]`;
        }
        const documentId = (0, node_crypto_1.randomUUID)();
        const instanceId = (0, node_crypto_1.randomUUID)();
        const id = Buffer.from(instanceId.replace(/-/g, ""), "hex");
        const xmpObj = sp.pdfa || sp.pdfx ? w.addStream("/Type /Metadata /Subtype /XML", Buffer.from(this.xmp(title, documentId, instanceId), "utf8"), false) : 0;
        const associatedFiles = this.buildAssociatedFiles();
        w.set(this.catalogObj, `<< /Type /Catalog /Pages ${this.pagesObj} 0 R /Lang ${(0, pdf_js_1.pdfText)(this.lang ?? "en-US")} ${outputIntent} ${xmpObj ? `/Metadata ${xmpObj} 0 R` : ""} ${associatedFiles} >>`);
        const gts = sp.pdfx === "1a" ? "/GTS_PDFXVersion (PDF/X-1a:2003)"
            : sp.pdfx === "3" ? "/GTS_PDFXVersion (PDF/X-3:2003)"
                : sp.pdfx === "4" ? "/GTS_PDFXVersion (PDF/X-4)" : "";
        const d = this.datePdf();
        const info = w.add(`<< /Title ${(0, pdf_js_1.pdfText)(title)}${this.author ? ` /Author ${(0, pdf_js_1.pdfText)(this.author)}` : ""}${this.subject ? ` /Subject ${(0, pdf_js_1.pdfText)(this.subject)}` : ""}${this.keywords ? ` /Keywords ${(0, pdf_js_1.pdfText)(this.keywords)}` : ""} /Creator ${(0, pdf_js_1.pdfText)(this.creator ?? config_js_1.PRODUCER)} /Producer ${(0, pdf_js_1.pdfText)(config_js_1.PRODUCER)} /CreationDate (${d}) /ModDate (${d}) /Trapped /False ${gts} >>`);
        return w.build(this.catalogObj, info, id);
    }
    /**
     * Verificación previa: qué espacios de color, fuentes e imágenes (con su resolución real y tinta total)
     * contiene el documento. Llámalo antes de `toBuffer()`.
     */
    report() {
        const sp = this.spec, warnings = [];
        let rgb = 0, cmyk = 0, gray = 0, spot = 0;
        for (const pg of this.pages)
            for (const op of pg.ops) {
                rgb += (op.match(/ (?:rg|RG)$/gm) ?? []).length;
                const iccCmyk = (op.match(/\/CSICC\s+(?:cs|CS)\b/g) ?? []).length;
                cmyk += (op.match(/ (?:k|K)$/gm) ?? []).length + iccCmyk;
                gray += (op.match(/ (?:g|G)$/gm) ?? []).length;
                spot += Math.max(0, (op.match(/ (?:scn|SCN)$/gm) ?? []).length - iccCmyk);
            }
        const images = [...this.images.values()].map((im) => {
            const ppis = im.placements.flatMap((p) => [(p.pixelW / p.w) * 72, (p.pixelH / p.h) * 72]).filter((v) => Number.isFinite(v));
            const exactMinPpi = ppis.length ? Math.min(...ppis) : null;
            const minPpi = exactMinPpi === null ? null : Math.round(exactMinPpi), maxPpi = ppis.length ? Math.round(Math.max(...ppis)) : null;
            const print = sp.colorSpace === "cmyk";
            // El aviso compara el valor sin redondear: 99,6 ppp no debe pasar
            // inadvertido solo porque el informe lo presenta como 100 ppp.
            if (exactMinPpi !== null && exactMinPpi < (print ? 200 : 100))
                warnings.push(`Imagen ${im.name} (${im.w}×${im.h} px): resolución efectiva baja (${minPpi} ppp).`);
            if (print && im.cs === "DeviceRGB")
                warnings.push(`Imagen ${im.name}: contiene RGB en un perfil CMYK.`);
            if (im.colorWarning)
                warnings.push(`Imagen ${im.name}: ${im.colorWarning}`);
            if (im.tacWarning)
                warnings.push(`Imagen ${im.name}: ${im.tacWarning}`);
            if (!sp.transparency && im.hasAlpha)
                warnings.push(`Imagen ${im.name}: conserva una máscara alfa en un perfil que no admite transparencia.`);
            if (im.tac !== null && im.tac > 330)
                warnings.push(`Imagen ${im.name}: tinta total hasta ${im.tac} % (suele recomendarse ≤ 300–330 %).`);
            return { name: im.name, pixels: `${im.w}×${im.h}`, colorSpace: im.cs === "CSICC" ? "CMYK (ICCBased)" : im.cs.replace("Device", ""), profile: im.profile, converted: im.converted, hasAlpha: im.hasAlpha, minPpi, maxPpi, tac: im.tac, uses: im.placements.length };
        });
        if (sp.colorSpace === "rgb" && this.unmanagedCmykToRgbFallback) {
            warnings.push("Se utilizó conversión CMYK→RGB aproximada sin perfil ICC CMYK de origen; los alternativos y colores CMYK no tienen una conversión colorimétrica fiable. Configure colorManagement.cmykProfile.");
        }
        if (sp.colorSpace === "cmyk" && this.unmanagedCmykFallback) {
            warnings.push("Se utilizó conversión RGB→CMYK aproximada sin perfiles ICC de origen/destino; no debe considerarse una conversión colorimétrica de imprenta.");
        }
        if (sp.colorSpace === "cmyk" && this.unmanagedCmykImageSource) {
            warnings.push("Una imagen JPEG CMYK no contiene perfil ICC de origen; sus valores se conservaron y se interpretan como pertenecientes al perfil ICC de salida. No se realizó una conversión colorimétrica de origen.");
        }
        if (sp.colorSpace === "cmyk" && this.unmanagedGrayToCmykFallback) {
            warnings.push("Se asignó escala de grises a tinta negra K sin perfil ICC de origen; no debe considerarse una conversión colorimétrica de imprenta.");
        }
        if (sp.colorSpace === "cmyk" && rgb > 0)
            warnings.push(`Se encontraron ${rgb} operadores de color RGB en un perfil CMYK.`);
        if (this.maxVectorTac !== null && this.maxVectorTac > 330)
            warnings.push(`Color vectorial/texto con tinta total de ${this.maxVectorTac} % (suele recomendarse ≤ 300–330 %). El valor es por color individual y no suma solapamientos entre objetos.`);
        if ((sp.pdfa || sp.pdfx) && ![...this.entries.values()].every((e) => e.used.size >= 0))
            warnings.push("Fuentes sin incrustar.");
        const fonts = [...this.entries.values()].map((e) => ({ name: e.ttf.postScriptName, embedded: true, glyphs: e.used.size }));
        return { profile: this.profileName, colorSpace: sp.colorSpace, pages: this.pages.length, fonts, images, colorOperators: { rgb, cmyk, gray, spot }, maxVectorTac: this.maxVectorTac, warnings, ok: warnings.length === 0 };
    }
    save(path) {
        (0, node_fs_1.writeFileSync)(path, this.toBuffer());
    }
}
exports.PdfDocument = PdfDocument;
