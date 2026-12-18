"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfClassicReader = void 0;
const node_zlib_1 = require("node:zlib");
const pdf_content_js_1 = require("./pdf-content.js");
const pdf_jpeg_js_1 = require("./pdf-jpeg.js");
const pdf_reader_js_1 = require("./pdf-reader.js");
const pdf_xref_js_1 = require("./pdf-xref.js");
const pdf_cmap_js_1 = require("./pdf-cmap.js");
const PDF_GLYPH_NAMES = {
    space: " ", exclam: "!", quotedbl: String.fromCharCode(34), numbersign: "#", dollar: "$", percent: "%", ampersand: "&",
    quotesingle: "'", parenleft: "(", parenright: ")", asterisk: "*", plus: "+", comma: ",", hyphen: "-",
    period: ".", slash: "/", colon: ":", semicolon: ";", less: "<", equal: "=", greater: ">", question: "?",
    at: "@", bracketleft: "[", backslash: String.fromCharCode(92), bracketright: "]", asciicircum: "^", underscore: "_",
    grave: "`", braceleft: "{", bar: "|", braceright: "}", asciitilde: "~",
    Euro: "€", bullet: "•", ellipsis: "…", endash: "–", emdash: "—", quoteleft: "‘", quoteright: "’",
    quotedblleft: "“", quotedblright: "”", quotedblbase: "„", quotesinglbase: "‚", trademark: "™",
    copyright: "©", registered: "®", degree: "°", plusminus: "±", multiply: "×", divide: "÷",
    exclamdown: "¡", questiondown: "¿", cent: "¢", sterling: "£", yen: "¥", florin: "ƒ",
    section: "§", currency: "¤", fraction: "⁄", guillemotleft: "«", guillemotright: "»",
    guilsinglleft: "‹", guilsinglright: "›", dagger: "†", daggerdbl: "‡", periodcentered: "·",
    paragraph: "¶", perthousand: "‰", acute: "´", circumflex: "ˆ", tilde: "˜",
    macron: "¯", breve: "˘", dotaccent: "˙", dieresis: "¨", ring: "˚", cedilla: "¸",
    hungarumlaut: "˝", ogonek: "˛", caron: "ˇ", ordfeminine: "ª", ordmasculine: "º",
    fi: "ﬁ", fl: "ﬂ", AE: "Æ", ae: "æ", OE: "Œ", oe: "œ", germandbls: "ß", Lslash: "Ł", lslash: "ł",
    Oslash: "Ø", oslash: "ø", Eth: "Ð", eth: "ð", Thorn: "Þ", thorn: "þ", dotlessi: "ı",
    Agrave: "À", Aacute: "Á", Acircumflex: "Â", Atilde: "Ã", Adieresis: "Ä", Aring: "Å",
    Ccedilla: "Ç", Egrave: "È", Eacute: "É", Ecircumflex: "Ê", Edieresis: "Ë",
    Igrave: "Ì", Iacute: "Í", Icircumflex: "Î", Idieresis: "Ï", Ntilde: "Ñ",
    Ograve: "Ò", Oacute: "Ó", Ocircumflex: "Ô", Otilde: "Õ", Odieresis: "Ö",
    Ugrave: "Ù", Uacute: "Ú", Ucircumflex: "Û", Udieresis: "Ü", Yacute: "Ý",
    agrave: "à", aacute: "á", acircumflex: "â", atilde: "ã", adieresis: "ä", aring: "å",
    ccedilla: "ç", egrave: "è", eacute: "é", ecircumflex: "ê", edieresis: "ë",
    igrave: "ì", iacute: "í", icircumflex: "î", idieresis: "ï", ntilde: "ñ",
    ograve: "ò", oacute: "ó", ocircumflex: "ô", otilde: "õ", odieresis: "ö",
    ugrave: "ù", uacute: "ú", ucircumflex: "û", udieresis: "ü", yacute: "ý", ydieresis: "ÿ"
};
function standardEncodingCharacter(code) {
    if (code === 39)
        return "’";
    if (code === 96)
        return "‘";
    if (code >= 32 && code <= 126)
        return String.fromCharCode(code);
    const extendedGlyphs = {
        161: "exclamdown", 162: "cent", 163: "sterling", 164: "fraction", 165: "yen", 166: "florin",
        167: "section", 168: "currency", 169: "quotesingle", 170: "quotedblleft", 171: "guillemotleft",
        172: "guilsinglright", 173: "fi", 174: "fl", 177: "endash", 178: "dagger", 179: "daggerdbl",
        180: "periodcentered", 182: "paragraph", 183: "bullet", 184: "quotesinglbase", 185: "quotedblbase",
        186: "quotedblright", 187: "guillemotright", 188: "ellipsis", 189: "perthousand",
        191: "questiondown", 192: "grave", 193: "acute", 194: "circumflex", 195: "tilde", 196: "macron",
        197: "breve", 198: "dotaccent", 199: "dieresis", 201: "ring", 202: "cedilla", 203: "hungarumlaut",
        204: "ogonek", 205: "caron", 206: "emdash", 207: "AE", 208: "ordfeminine", 209: "Lslash",
        210: "Oslash", 211: "OE", 212: "ordmasculine", 213: "ae", 214: "lslash", 215: "oslash",
        216: "oe", 217: "germandbls"
    };
    const glyphName = extendedGlyphs[code];
    return glyphName === undefined ? undefined : pdfGlyphNameToUnicode(glyphName);
}
function pdfGlyphNameToUnicode(name) {
    const glyph = name.split(".")[0];
    if (glyph.length === 1 && /[A-Za-z]/.test(glyph))
        return glyph;
    if (/^(zero|one|two|three|four|five|six|seven|eight|nine)$/.test(glyph)) {
        return String(["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"].indexOf(glyph));
    }
    const direct = PDF_GLYPH_NAMES[glyph];
    if (direct !== undefined)
        return direct;
    if (glyph.length <= 67 && /^uni(?:[0-9A-Fa-f]{4})+$/.test(glyph)) {
        const units = (glyph.slice(3).match(/.{4}/g) ?? []).map(unit => Number.parseInt(unit, 16));
        let output = "";
        for (let index = 0; index < units.length; index++) {
            const unit = units[index];
            if (unit >= 0xd800 && unit <= 0xdbff) {
                const low = units[index + 1];
                if (low === undefined || low < 0xdc00 || low > 0xdfff)
                    return undefined;
                output += String.fromCharCode(unit, low);
                index++;
            }
            else if (unit >= 0xdc00 && unit <= 0xdfff) {
                return undefined;
            }
            else {
                output += String.fromCharCode(unit);
            }
        }
        return output;
    }
    if (/^u[0-9A-Fa-f]{4,6}$/.test(glyph)) {
        const point = Number.parseInt(glyph.slice(1), 16);
        return point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : undefined;
    }
    return undefined;
}
function validateTrueTypeCmap(data, table, numGlyphs, label) {
    const start = table.offset;
    const end = start + table.length;
    if (table.length < 4 || data.readUInt16BE(start) !== 0) {
        throw new Error(label + " contiene una tabla /cmap con cabecera inválida");
    }
    const recordCount = data.readUInt16BE(start + 2);
    if (recordCount < 1 || 4 + recordCount * 8 > table.length) {
        throw new Error(label + " contiene un directorio /cmap truncado o vacío");
    }
    const seen = new Set();
    for (let index = 0; index < recordCount; index++) {
        const record = start + 4 + index * 8;
        const platform = data.readUInt16BE(record);
        const encoding = data.readUInt16BE(record + 2);
        const relative = data.readUInt32BE(record + 4);
        if (relative < 4 + recordCount * 8 || relative > table.length - 2) {
            throw new Error(label + " contiene un offset /cmap fuera de los límites");
        }
        const key = platform + ":" + encoding + ":" + relative;
        if (seen.has(key))
            continue;
        seen.add(key);
        const sub = start + relative;
        const format = data.readUInt16BE(sub);
        let length;
        if (format === 0 || format === 4 || format === 6) {
            if (relative > table.length - 4)
                throw new Error(label + " contiene una subtabla /cmap truncada");
            length = data.readUInt16BE(sub + 2);
        }
        else if (format === 10 || format === 12 || format === 13) {
            if (relative > table.length - 8)
                throw new Error(label + " contiene una subtabla /cmap truncada");
            length = data.readUInt32BE(sub + 4);
        }
        else if (format === 14) {
            if (relative > table.length - 6)
                throw new Error(label + " contiene una subtabla /cmap formato 14 truncada");
            length = data.readUInt32BE(sub + 2);
        }
        else {
            // Preserve forward compatibility for cmap formats not interpreted here.
            continue;
        }
        if (length < 4 || length > end - sub) {
            throw new Error(label + " contiene una subtabla /cmap fuera de los límites");
        }
        if (format === 0) {
            if (length !== 262) {
                throw new Error(label + " contiene una subtabla /cmap formato 0 de longitud inválida");
            }
            for (let glyphIndex = 0; glyphIndex < 256; glyphIndex++) {
                if (data[sub + 6 + glyphIndex] >= numGlyphs) {
                    throw new Error(label + " contiene un GID /cmap formato 0 inexistente");
                }
            }
        }
        if (format === 6) {
            if (length < 10)
                throw new Error(label + " contiene una subtabla /cmap formato 6 truncada");
            const firstCode = data.readUInt16BE(sub + 6);
            const entryCount = data.readUInt16BE(sub + 8);
            if (firstCode + entryCount > 0x10000 ||
                (entryCount > 0 && firstCode <= 0xdfff && firstCode + entryCount - 1 >= 0xd800) ||
                entryCount > Math.floor((length - 10) / 2)) {
                throw new Error(label + " contiene un array /cmap formato 6 fuera de los límites Unicode");
            }
            for (let glyphIndex = 0; glyphIndex < entryCount; glyphIndex++) {
                if (data.readUInt16BE(sub + 10 + glyphIndex * 2) >= numGlyphs) {
                    throw new Error(label + " contiene un GID /cmap formato 6 inexistente");
                }
            }
        }
        if (format === 10) {
            if (length < 20)
                throw new Error(label + " contiene una subtabla /cmap formato 10 truncada");
            const firstCode = data.readUInt32BE(sub + 12);
            const entryCount = data.readUInt32BE(sub + 16);
            if (firstCode > 0x10ffff || entryCount > 0x110000 - firstCode ||
                entryCount > Math.floor((length - 20) / 2)) {
                throw new Error(label + " contiene un array /cmap formato 10 fuera de los límites Unicode");
            }
            for (let glyphIndex = 0; glyphIndex < entryCount; glyphIndex++) {
                const codePoint = firstCode + glyphIndex;
                const glyph = data.readUInt16BE(sub + 20 + glyphIndex * 2);
                if ((codePoint >= 0xd800 && codePoint <= 0xdfff) || glyph >= numGlyphs) {
                    throw new Error(label + " contiene un punto Unicode o GID /cmap formato 10 inválido");
                }
            }
        }
        if (format === 4) {
            if (length < 16)
                throw new Error(label + " contiene una subtabla /cmap formato 4 truncada");
            const segments = data.readUInt16BE(sub + 6) / 2;
            if (!Number.isInteger(segments) || segments < 1) {
                throw new Error(label + " contiene un segCountX2 /cmap inválido");
            }
            const arraysEnd = 16 + segments * 8;
            if (arraysEnd > length || data.readUInt16BE(sub + 14 + segments * 2) !== 0) {
                throw new Error(label + " contiene arrays /cmap formato 4 inválidos");
            }
            let previousEnd = -1;
            let finalStart = -1;
            let finalEnd = -1;
            let finalDelta = 0;
            let finalRangeOffset = 0;
            const endCodes = sub + 14;
            const startCodes = sub + 16 + segments * 2;
            const deltas = sub + 16 + segments * 4;
            const rangeOffsets = sub + 16 + segments * 6;
            for (let segment = 0; segment < segments; segment++) {
                const first = data.readUInt16BE(startCodes + segment * 2);
                const last = data.readUInt16BE(endCodes + segment * 2);
                const delta = data.readInt16BE(deltas + segment * 2);
                const range = data.readUInt16BE(rangeOffsets + segment * 2);
                // Format 4 segments must be strictly ordered and disjoint. Merely
                // checking endCode allowed overlapping segments with an identical end.
                if (first > last || first <= previousEnd || last <= previousEnd) {
                    throw new Error(label + " contiene segmentos /cmap formato 4 desordenados o solapados");
                }
                // Format 4 addresses BMP code points; surrogate code units are not
                // Unicode scalar values and must never be exposed as character mappings.
                if (first <= 0xdfff && last >= 0xd800) {
                    throw new Error(label + " contiene un segmento /cmap formato 4 que incluye sustitutos Unicode");
                }
                previousEnd = last;
                finalStart = first;
                finalEnd = last;
                finalDelta = delta;
                finalRangeOffset = range;
                // Validate the required terminal segment before interpreting its
                // mapping, so malformed sentinel fields are reported deterministically.
                if (segment === segments - 1 &&
                    (first !== 0xffff || last !== 0xffff || delta !== 1 || range !== 0)) {
                    throw new Error(label + " contiene un segmento sentinel /cmap formato 4 inválido");
                }
                if (range !== 0) {
                    const rangeWord = rangeOffsets + segment * 2;
                    const glyphStart = rangeWord + range;
                    const glyphBytes = (last - first + 1) * 2;
                    const glyphArrayStart = rangeOffsets + segments * 2;
                    if (glyphStart < glyphArrayStart || glyphStart + glyphBytes > sub + length) {
                        throw new Error(label + " contiene idRangeOffset /cmap fuera de los límites o solapa sus arrays");
                    }
                    for (let codePoint = first; codePoint <= last; codePoint++) {
                        const glyphOffset = glyphStart + (codePoint - first) * 2;
                        const rawGlyph = data.readUInt16BE(glyphOffset);
                        if (rawGlyph !== 0 && ((rawGlyph + delta) & 0xffff) >= numGlyphs) {
                            throw new Error(label + " contiene un GID /cmap formato 4 inexistente");
                        }
                    }
                }
                else {
                    for (let codePoint = first; codePoint <= last; codePoint++) {
                        const glyph = (codePoint + delta) & 0xffff;
                        if (glyph >= numGlyphs) {
                            throw new Error(label + " contiene un GID /cmap formato 4 inexistente");
                        }
                    }
                }
            }
            // The required terminal segment maps only U+FFFF to glyph zero.
            if (finalStart !== 0xffff || finalEnd !== 0xffff || finalDelta !== 1 || finalRangeOffset !== 0) {
                throw new Error(label + " contiene un segmento sentinel /cmap formato 4 inválido");
            }
        }
        if (format === 12 || format === 13) {
            if (length < 16)
                throw new Error(label + " contiene una subtabla /cmap formato " + format + " truncada");
            const groups = data.readUInt32BE(sub + 12);
            if (groups > Math.floor((length - 16) / 12)) {
                throw new Error(label + " contiene grupos /cmap fuera de los límites");
            }
            let previousEnd = -1;
            for (let group = 0; group < groups; group++) {
                const at = sub + 16 + group * 12;
                const first = data.readUInt32BE(at);
                const last = data.readUInt32BE(at + 4);
                const glyph = data.readUInt32BE(at + 8);
                const intersectsSurrogates = first <= 0xdfff && last >= 0xd800;
                const glyphRangeEnd = format === 12 ? glyph + (last - first) : glyph;
                if (first > last || last > 0x10ffff || first <= previousEnd ||
                    intersectsSurrogates || first >= 0xd800 && first <= 0xdfff ||
                    glyph >= numGlyphs || glyphRangeEnd >= numGlyphs ||
                    !Number.isSafeInteger(glyphRangeEnd)) {
                    throw new Error(label + " contiene grupos /cmap formato " + format + " inválidos o referencias a glifos inexistentes");
                }
                previousEnd = last;
            }
        }
        if (format === 14) {
            if (length < 10)
                throw new Error(label + " contiene una subtabla /cmap formato 14 truncada");
            const selectorCount = data.readUInt32BE(sub + 6);
            const selectorRecordsEnd = 10 + selectorCount * 11;
            if (selectorCount > Math.floor((length - 10) / 11)) {
                throw new Error(label + " contiene registros de selectores /cmap formato 14 fuera de los límites");
            }
            const isVariationSelector = (point) => (point >= 0xfe00 && point <= 0xfe0f) || (point >= 0xe0100 && point <= 0xe01ef);
            const isUnicodeScalar = (point) => point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff);
            let previousSelector = -1;
            for (let selectorIndex = 0; selectorIndex < selectorCount; selectorIndex++) {
                const record = sub + 10 + selectorIndex * 11;
                const selector = data.readUIntBE(record, 3);
                const defaultOffset = data.readUInt32BE(record + 3);
                const nonDefaultOffset = data.readUInt32BE(record + 7);
                if (!isVariationSelector(selector) || selector <= previousSelector) {
                    throw new Error(label + " contiene selectores de variación /cmap formato 14 inválidos o desordenados");
                }
                previousSelector = selector;
                const defaultRanges = [];
                const nonDefaultPoints = [];
                for (const [kind, relativeOffset] of [["default", defaultOffset], ["non-default", nonDefaultOffset]]) {
                    if (relativeOffset === 0)
                        continue;
                    if (relativeOffset < selectorRecordsEnd || relativeOffset > length - 4) {
                        throw new Error(label + " contiene un offset de secuencia " + kind + " /cmap formato 14 fuera de los límites");
                    }
                    const absolute = sub + relativeOffset;
                    const count = data.readUInt32BE(absolute);
                    const recordSize = kind === "default" ? 4 : 5;
                    if (count > Math.floor((sub + length - absolute - 4) / recordSize)) {
                        throw new Error(label + " contiene registros de secuencia " + kind + " /cmap formato 14 truncados");
                    }
                    let previousCodePoint = -1;
                    for (let item = 0; item < count; item++) {
                        const at = absolute + 4 + item * recordSize;
                        const point = data.readUIntBE(at, 3);
                        const last = kind === "default" ? point + data[at + 3] : point;
                        if (!isUnicodeScalar(point) || !isUnicodeScalar(last) || point <= previousCodePoint) {
                            throw new Error(label + " contiene rangos Unicode /cmap formato 14 inválidos o desordenados");
                        }
                        if (kind === "default") {
                            defaultRanges.push([point, last]);
                        }
                        else {
                            const glyphId = data.readUInt16BE(at + 3);
                            if (glyphId >= numGlyphs) {
                                throw new Error(label + " contiene un GID inexistente en /cmap formato 14");
                            }
                            nonDefaultPoints.push(point);
                        }
                        previousCodePoint = last;
                    }
                }
                // A Unicode scalar cannot be assigned both a default and a non-default
                // mapping for the same variation selector.
                let rangeIndex = 0;
                for (const point of nonDefaultPoints) {
                    while (rangeIndex < defaultRanges.length && defaultRanges[rangeIndex][1] < point)
                        rangeIndex++;
                    if (rangeIndex < defaultRanges.length &&
                        defaultRanges[rangeIndex][0] <= point && point <= defaultRanges[rangeIndex][1]) {
                        throw new Error(label + " contiene asignaciones predeterminadas y no predeterminadas /cmap formato 14 solapadas");
                    }
                }
            }
        }
    }
}
function validateTrueTypeGlyphData(data, loca, glyf, numGlyphs, indexToLocFormat, maxpMetrics, label) {
    const entrySize = indexToLocFormat === 0 ? 2 : 4;
    const requiredLocaLength = (numGlyphs + 1) * entrySize;
    if (loca.length < requiredLocaLength) {
        throw new Error(label + " contiene una tabla /loca truncada");
    }
    const glyphOffsets = [];
    const componentsByGlyph = Array.from({ length: numGlyphs }, () => []);
    const pointsByGlyph = new Array(numGlyphs).fill(0);
    const contoursByGlyph = new Array(numGlyphs).fill(0);
    let previous = 0;
    for (let index = 0; index <= numGlyphs; index++) {
        const at = loca.offset + index * entrySize;
        const current = indexToLocFormat === 0
            ? data.readUInt16BE(at) * 2
            : data.readUInt32BE(at);
        if (current < previous || current > glyf.length) {
            throw new Error(label + " contiene offsets /loca desordenados o fuera de /glyf");
        }
        glyphOffsets.push(current);
        previous = current;
    }
    for (let glyph = 0; glyph < numGlyphs; glyph++) {
        const glyphStart = glyphOffsets[glyph];
        const glyphEnd = glyphOffsets[glyph + 1];
        const glyphLength = glyphEnd - glyphStart;
        if (glyphLength === 0)
            continue;
        if (glyphLength < 10) {
            throw new Error(label + " contiene un registro de glifo /glyf truncado");
        }
        const at = glyf.offset + glyphStart;
        const xMin = data.readInt16BE(at + 2);
        const yMin = data.readInt16BE(at + 4);
        const xMax = data.readInt16BE(at + 6);
        const yMax = data.readInt16BE(at + 8);
        if (xMin > xMax || yMin > yMax) {
            throw new Error(label + " contiene una caja delimitadora /glyf invertida");
        }
        const contours = data.readInt16BE(at);
        if (contours < -1)
            throw new Error(label + " contiene un número de contornos /glyf inválido");
        if (contours >= 0) {
            if (contours > maxpMetrics.maxContours) {
                throw new Error(label + " excede maxContours declarado en /maxp");
            }
            const endpointsEnd = 10 + contours * 2;
            if (endpointsEnd + 2 > glyphLength) {
                throw new Error(label + " contiene endpoints de glifo /glyf truncados");
            }
            let previousEndpoint = -1;
            for (let point = 0; point < contours; point++) {
                const endpoint = data.readUInt16BE(at + 10 + point * 2);
                if (endpoint <= previousEndpoint) {
                    throw new Error(label + " contiene endpoints /glyf no crecientes");
                }
                previousEndpoint = endpoint;
            }
            const instructionLength = data.readUInt16BE(at + endpointsEnd);
            if (instructionLength > maxpMetrics.maxSizeOfInstructions) {
                throw new Error(label + " excede maxSizeOfInstructions declarado en /maxp");
            }
            let cursor = endpointsEnd + 2 + instructionLength;
            if (cursor > glyphLength) {
                throw new Error(label + " contiene instrucciones /glyf truncadas");
            }
            const pointCount = contours === 0 ? 0 : previousEndpoint + 1;
            pointsByGlyph[glyph] = pointCount;
            contoursByGlyph[glyph] = contours;
            if (pointCount > maxpMetrics.maxPoints) {
                throw new Error(label + " excede maxPoints declarado en /maxp");
            }
            const flags = [];
            while (flags.length < pointCount) {
                if (cursor >= glyphLength) {
                    throw new Error(label + " contiene flags de puntos /glyf truncados");
                }
                const flag = data[at + cursor++];
                if ((flag & 0xc0) !== 0) {
                    throw new Error(label + " contiene bits reservados en flags de puntos /glyf");
                }
                flags.push(flag);
                if ((flag & 0x08) !== 0) {
                    if (cursor >= glyphLength) {
                        throw new Error(label + " contiene una repetición de flags /glyf truncada");
                    }
                    const repeat = data[at + cursor++];
                    if (flags.length + repeat > pointCount) {
                        throw new Error(label + " contiene una repetición de flags /glyf excesiva");
                    }
                    for (let repeatIndex = 0; repeatIndex < repeat; repeatIndex++)
                        flags.push(flag);
                }
            }
            for (const flag of flags) {
                if ((flag & 0x02) !== 0)
                    cursor += 1;
                else if ((flag & 0x10) === 0)
                    cursor += 2;
                if (cursor > glyphLength) {
                    throw new Error(label + " contiene coordenadas X /glyf truncadas");
                }
            }
            for (const flag of flags) {
                if ((flag & 0x04) !== 0)
                    cursor += 1;
                else if ((flag & 0x20) === 0)
                    cursor += 2;
                if (cursor > glyphLength) {
                    throw new Error(label + " contiene coordenadas Y /glyf truncadas");
                }
            }
            continue;
        }
        let cursor = 10;
        let flags = 0;
        let hasInstructions = false;
        let components = 0;
        do {
            if (cursor + 4 > glyphLength || ++components > Math.floor(glyphLength / 4)) {
                throw new Error(label + " contiene componentes compuestos /glyf truncados o excesivos");
            }
            flags = data.readUInt16BE(at + cursor);
            if (components > maxpMetrics.maxComponentElements) {
                throw new Error(label + " excede maxComponentElements declarado en /maxp");
            }
            const componentGlyph = data.readUInt16BE(at + cursor + 2);
            const transformFlags = flags & 0x00c8;
            if ((flags & 0xe000) !== 0 ||
                (transformFlags !== 0 && (transformFlags & (transformFlags - 1)) !== 0) ||
                (flags & 0x1800) === 0x1800) {
                throw new Error(label + " contiene flags de transformación compuesta /glyf incompatibles");
            }
            if ((flags & 0x0100) !== 0 && (flags & 0x0020) !== 0) {
                throw new Error(label + " declara instrucciones antes del último componente /glyf");
            }
            if (componentGlyph >= numGlyphs) {
                throw new Error(label + " contiene una referencia a glifo compuesto fuera de /maxp");
            }
            componentsByGlyph[glyph].push(componentGlyph);
            cursor += 4;
            cursor += (flags & 0x0001) !== 0 ? 4 : 2;
            if ((flags & 0x0008) !== 0)
                cursor += 2;
            else if ((flags & 0x0040) !== 0)
                cursor += 4;
            else if ((flags & 0x0080) !== 0)
                cursor += 8;
            if (cursor > glyphLength)
                throw new Error(label + " contiene argumentos o transformaciones /glyf truncados");
            if ((flags & 0x0100) !== 0)
                hasInstructions = true;
        } while ((flags & 0x0020) !== 0);
        if (hasInstructions) {
            if (cursor + 2 > glyphLength)
                throw new Error(label + " carece de longitud de instrucciones compuestas /glyf");
            const instructionLength = data.readUInt16BE(at + cursor);
            if (instructionLength > maxpMetrics.maxSizeOfInstructions) {
                throw new Error(label + " excede maxSizeOfInstructions declarado en /maxp");
            }
            if (cursor + 2 + instructionLength > glyphLength) {
                throw new Error(label + " contiene instrucciones compuestas /glyf truncadas");
            }
        }
    }
    const unresolvedDependencies = new Uint32Array(numGlyphs);
    const compositeParents = Array.from({ length: numGlyphs }, () => []);
    for (let glyph = 0; glyph < numGlyphs; glyph++) {
        unresolvedDependencies[glyph] = componentsByGlyph[glyph].length;
        for (const dependency of componentsByGlyph[glyph])
            compositeParents[dependency].push(glyph);
    }
    const acyclicQueue = [];
    const componentDepth = new Uint32Array(numGlyphs);
    for (let glyph = 0; glyph < numGlyphs; glyph++) {
        if (unresolvedDependencies[glyph] === 0)
            acyclicQueue.push(glyph);
    }
    let acyclicCount = 0;
    for (let cursor = 0; cursor < acyclicQueue.length; cursor++) {
        const glyph = acyclicQueue[cursor];
        acyclicCount++;
        for (const parent of compositeParents[glyph]) {
            componentDepth[parent] = Math.max(componentDepth[parent], componentDepth[glyph] + 1);
            pointsByGlyph[parent] = Math.min(maxpMetrics.maxCompositePoints + 1, pointsByGlyph[parent] + pointsByGlyph[glyph]);
            contoursByGlyph[parent] = Math.min(maxpMetrics.maxCompositeContours + 1, contoursByGlyph[parent] + contoursByGlyph[glyph]);
            unresolvedDependencies[parent]--;
            if (unresolvedDependencies[parent] === 0) {
                if (pointsByGlyph[parent] > maxpMetrics.maxCompositePoints) {
                    throw new Error(label + " excede maxCompositePoints declarado en /maxp");
                }
                if (contoursByGlyph[parent] > maxpMetrics.maxCompositeContours) {
                    throw new Error(label + " excede maxCompositeContours declarado en /maxp");
                }
                acyclicQueue.push(parent);
            }
        }
    }
    if (acyclicCount !== numGlyphs) {
        throw new Error(label + " contiene referencias cíclicas entre glifos compuestos /glyf");
    }
    for (const depth of componentDepth) {
        if (depth > maxpMetrics.maxComponentDepth) {
            throw new Error(label + " excede maxComponentDepth declarado en /maxp");
        }
    }
}
function calculateSfntTableChecksum(data, offset, length, zeroHeadAdjustment) {
    let checksum = 0;
    const paddedLength = Math.ceil(length / 4) * 4;
    for (let position = 0; position < paddedLength; position += 4) {
        let word = 0;
        for (let byte = 0; byte < 4; byte++) {
            const relative = position + byte;
            const isAdjustment = zeroHeadAdjustment && relative >= 8 && relative < 12;
            const value = relative < length && !isAdjustment ? data[offset + relative] : 0;
            word = (word * 256 + value) >>> 0;
        }
        checksum = (checksum + word) >>> 0;
    }
    return checksum >>> 0;
}
function validateSfntOs2Table(data, table, label) {
    const start = table.offset;
    const length = table.length;
    if (length < 2)
        throw new Error(label + " contiene una tabla /OS/2 truncada");
    const version = data.readUInt16BE(start);
    const minimumLength = version === 0 ? 78
        : version === 1 ? 86
            : version >= 2 && version <= 4 ? 96
                : version === 5 ? 100
                    : 0;
    if (minimumLength === 0) {
        throw new Error(label + " contiene una versión /OS/2 no admitida");
    }
    if (length < minimumLength) {
        throw new Error(label + " contiene una tabla /OS/2 truncada para su versión");
    }
    const weightClass = data.readUInt16BE(start + 4);
    const widthClass = data.readUInt16BE(start + 6);
    const firstChar = data.readUInt16BE(start + 64);
    const lastChar = data.readUInt16BE(start + 66);
    if (weightClass < 1 || weightClass > 1000 ||
        widthClass < 1 || widthClass > 9 ||
        firstChar > lastChar) {
        throw new Error(label + " contiene campos /OS/2 fuera de rango");
    }
    if (version >= 2) {
        const xHeight = data.readInt16BE(start + 86);
        const capHeight = data.readInt16BE(start + 88);
        if (xHeight < 0 || capHeight < 0) {
            throw new Error(label + " contiene métricas xHeight/capHeight /OS/2 negativas");
        }
    }
    if (version === 5) {
        const lowerOpticalSize = data.readUInt16BE(start + 96);
        const upperOpticalSize = data.readUInt16BE(start + 98);
        if (lowerOpticalSize > upperOpticalSize) {
            throw new Error(label + " contiene límites ópticos /OS/2 invertidos");
        }
    }
}
function validateSfntNameTable(data, table, label) {
    const start = table.offset;
    const length = table.length;
    if (length < 6)
        throw new Error(label + " contiene una tabla /name truncada");
    const format = data.readUInt16BE(start);
    const count = data.readUInt16BE(start + 2);
    const storageOffset = data.readUInt16BE(start + 4);
    if (format !== 0 && format !== 1) {
        throw new Error(label + " contiene un formato /name no admitido");
    }
    const recordsEnd = 6 + count * 12;
    if (!Number.isSafeInteger(recordsEnd) || recordsEnd > length || storageOffset < recordsEnd || storageOffset > length) {
        throw new Error(label + " contiene un directorio /name o stringOffset fuera de los límites");
    }
    let languageTagCount = 0;
    let languageRecordsEnd = recordsEnd;
    if (format === 1) {
        if (recordsEnd + 2 > length)
            throw new Error(label + " contiene una tabla /name formato 1 truncada");
        languageTagCount = data.readUInt16BE(start + recordsEnd);
        languageRecordsEnd = recordsEnd + 2 + languageTagCount * 4;
        if (!Number.isSafeInteger(languageRecordsEnd) || languageRecordsEnd > length || storageOffset < languageRecordsEnd) {
            throw new Error(label + " contiene registros de idioma /name fuera de los límites");
        }
    }
    for (let index = 0; index < count; index++) {
        const record = start + 6 + index * 12;
        const platform = data.readUInt16BE(record);
        const languageId = data.readUInt16BE(record + 4);
        const stringLength = data.readUInt16BE(record + 8);
        const stringOffset = data.readUInt16BE(record + 10);
        if (format === 1 && languageId >= 0x8000 && languageId - 0x8000 >= languageTagCount) {
            throw new Error(label + " contiene una referencia a idioma /name inexistente");
        }
        if (stringOffset > length - storageOffset || stringLength > length - storageOffset - stringOffset) {
            throw new Error(label + " contiene una cadena /name fuera del almacenamiento");
        }
        if ((platform === 0 || platform === 3) && stringLength % 2 !== 0) {
            throw new Error(label + " contiene una cadena UTF-16BE /name de longitud impar");
        }
    }
    for (let index = 0; index < languageTagCount; index++) {
        const record = start + recordsEnd + 2 + index * 4;
        const stringLength = data.readUInt16BE(record);
        const stringOffset = data.readUInt16BE(record + 2);
        if (stringLength % 2 !== 0 ||
            stringOffset > length - storageOffset ||
            stringLength > length - storageOffset - stringOffset) {
            throw new Error(label + " contiene una etiqueta de idioma /name inválida");
        }
    }
}
function validateSfntMetricTables(data, tables, headerTag, metricsTag, numGlyphs, label) {
    const header = tables.get(headerTag);
    const metrics = tables.get(metricsTag);
    if (!header && !metrics)
        return;
    if (!header || !metrics) {
        throw new Error(label + " debe contener conjuntamente las tablas /" + headerTag + " y /" + metricsTag);
    }
    if (header.length < 36) {
        throw new Error(label + " contiene una tabla /" + headerTag + " truncada");
    }
    const start = header.offset;
    if (data.readUInt32BE(start) !== 0x00010000) {
        throw new Error(label + " contiene una versión /" + headerTag + " no válida");
    }
    const advanceWidthMax = data.readUInt16BE(start + 10);
    const metricDataFormat = data.readInt16BE(start + 32);
    const metricCount = data.readUInt16BE(start + 34);
    if (metricDataFormat !== 0 || metricCount < 1 || metricCount > numGlyphs) {
        throw new Error(label + " contiene campos /" + headerTag + " inválidos");
    }
    for (let offset = 24; offset < 32; offset += 2) {
        if (data.readInt16BE(start + offset) !== 0) {
            throw new Error(label + " contiene campos reservados /" + headerTag + " no nulos");
        }
    }
    const requiredLength = metricCount * 4 + (numGlyphs - metricCount) * 2;
    if (metrics.length < requiredLength) {
        throw new Error(label + " contiene una tabla /" + metricsTag + " truncada para /maxp");
    }
    let actualMaximum = 0;
    for (let index = 0; index < metricCount; index++) {
        const advance = data.readUInt16BE(metrics.offset + index * 4);
        if (advance > actualMaximum)
            actualMaximum = advance;
    }
    if (advanceWidthMax < actualMaximum) {
        throw new Error(label + " declara /" + headerTag + " advanceWidthMax inferior a /" + metricsTag);
    }
}
function validateSfntPostTable(data, table, numGlyphs, label) {
    const start = table.offset;
    const length = table.length;
    if (length < 32)
        throw new Error(label + " contiene una tabla /post truncada");
    const version = data.readUInt32BE(start);
    if (version === 0x00010000 || version === 0x00030000)
        return;
    if (version !== 0x00020000 && version !== 0x00025000 && version !== 0x00040000) {
        throw new Error(label + " contiene una versión /post no admitida");
    }
    if (version === 0x00020000 && length < 34)
        throw new Error(label + " contiene una tabla /post truncada");
    if (numGlyphs === null) {
        throw new Error(label + " requiere /maxp para validar el número de glifos /post");
    }
    if (version === 0x00020000) {
        const declaredGlyphs = data.readUInt16BE(start + 32);
        if (declaredGlyphs !== numGlyphs) {
            throw new Error(label + " declara un número de glifos /post distinto de /maxp");
        }
        const indicesEnd = 34 + declaredGlyphs * 2;
        if (indicesEnd > length)
            throw new Error(label + " contiene índices de glifo /post truncados");
        let maximumCustomIndex = 257;
        for (let glyph = 0; glyph < declaredGlyphs; glyph++) {
            const nameIndex = data.readUInt16BE(start + 34 + glyph * 2);
            if (nameIndex >= 258 && nameIndex > maximumCustomIndex)
                maximumCustomIndex = nameIndex;
        }
        let cursor = start + indicesEnd;
        const customNames = maximumCustomIndex >= 258 ? maximumCustomIndex - 257 : 0;
        for (let index = 0; index < customNames; index++) {
            if (cursor >= start + length)
                throw new Error(label + " contiene nombres personalizados /post truncados");
            const nameLength = data[cursor++];
            if (nameLength === 0) {
                throw new Error(label + " contiene un nombre personalizado /post vacío");
            }
            if (nameLength > 63) {
                throw new Error(label + " contiene un nombre personalizado /post que excede 63 caracteres");
            }
            if (nameLength > start + length - cursor) {
                throw new Error(label + " contiene un nombre personalizado /post fuera de los límites");
            }
            for (let character = 0; character < nameLength; character++) {
                const code = data[cursor + character];
                const valid = (code >= 0x41 && code <= 0x5a) ||
                    (code >= 0x61 && code <= 0x7a) ||
                    (code >= 0x30 && code <= 0x39) || code === 0x2e || code === 0x5f;
                if (!valid) {
                    throw new Error(label + " contiene caracteres no permitidos en un nombre personalizado /post");
                }
            }
            cursor += nameLength;
        }
        return;
    }
    if (version === 0x00025000) {
        if (length < 34)
            throw new Error(label + " contiene una tabla /post formato 2.5 truncada");
        const declaredGlyphs = data.readUInt16BE(start + 32);
        if (declaredGlyphs !== numGlyphs) {
            throw new Error(label + " declara un número de glifos /post distinto de /maxp");
        }
        if (34 + numGlyphs > length) {
            throw new Error(label + " contiene offsets de glifo /post formato 2.5 truncados");
        }
        for (let glyph = 0; glyph < numGlyphs; glyph++) {
            const nameIndex = glyph + data.readInt8(start + 34 + glyph);
            if (nameIndex < 0 || nameIndex > 257) {
                throw new Error(label + " contiene un índice de nombre /post formato 2.5 fuera de rango");
            }
        }
        return;
    }
    if (32 + numGlyphs * 2 > length) {
        throw new Error(label + " contiene códigos de glifo /post formato 4 truncados");
    }
    // Apple format 4 stores printer character codes, not Unicode scalar values.
    // Preserve all 16-bit codes except 0xFFFF, which is the specified no-code marker.
}
function validateSfntGaspTable(data, table, label) {
    const start = table.offset;
    const length = table.length;
    if (length < 4)
        throw new Error(label + " contiene una cabecera /gasp truncada");
    const version = data.readUInt16BE(start);
    const numRanges = data.readUInt16BE(start + 2);
    if (version !== 0 && version !== 1) {
        throw new Error(label + " contiene una versión /gasp no admitida");
    }
    if (numRanges === 0) {
        throw new Error(label + " contiene un número de rangos /gasp inválido");
    }
    const expectedLength = 4 + numRanges * 4;
    if (expectedLength > length) {
        throw new Error(label + " contiene rangos /gasp truncados");
    }
    if (expectedLength < length) {
        throw new Error(label + " contiene bytes sobrantes en la tabla /gasp");
    }
    const allowedFlags = version === 0 ? 0x0003 : 0x000f;
    let previousPpem = -1;
    for (let index = 0; index < numRanges; index++) {
        const at = start + 4 + index * 4;
        const maxPpem = data.readUInt16BE(at);
        const behavior = data.readUInt16BE(at + 2);
        if (maxPpem <= previousPpem) {
            throw new Error(label + " contiene rangos /gasp desordenados o duplicados");
        }
        if ((behavior & ~allowedFlags) !== 0) {
            throw new Error(label + " contiene flags /gasp reservados o no admitidos por su versión");
        }
        previousPpem = maxPpem;
    }
    if (previousPpem !== 0xffff) {
        throw new Error(label + " carece del sentinel final 0xFFFF en /gasp");
    }
}
function validateSfntHdmxTable(data, table, numGlyphs, label) {
    const start = table.offset;
    const length = table.length;
    if (length < 8)
        throw new Error(label + " contiene una cabecera /hdmx truncada");
    const version = data.readUInt16BE(start);
    const numRecords = data.readUInt16BE(start + 2);
    const recordSize = data.readUInt32BE(start + 4);
    if (version !== 0)
        throw new Error(label + " contiene una versión /hdmx no admitida");
    if (numRecords === 0)
        throw new Error(label + " contiene una tabla /hdmx sin registros");
    const minimumRecordSize = 2 + numGlyphs;
    const expectedRecordSize = Math.ceil(minimumRecordSize / 4) * 4;
    if (recordSize !== expectedRecordSize) {
        throw new Error(label + " contiene un sizeDeviceRecord /hdmx incoherente con /maxp");
    }
    const expectedLength = 8 + numRecords * recordSize;
    if (expectedLength > length)
        throw new Error(label + " contiene registros /hdmx truncados");
    if (expectedLength < length)
        throw new Error(label + " contiene bytes sobrantes en /hdmx");
    let previousPpem = 0;
    for (let index = 0; index < numRecords; index++) {
        const at = start + 8 + index * recordSize;
        const ppem = data[at];
        const declaredMaximum = data[at + 1];
        if (ppem === 0 || ppem <= previousPpem) {
            throw new Error(label + " contiene registros /hdmx desordenados o con PPEM inválido");
        }
        let actualMaximum = 0;
        for (let glyph = 0; glyph < numGlyphs; glyph++) {
            actualMaximum = Math.max(actualMaximum, data[at + 2 + glyph]);
        }
        if (declaredMaximum !== actualMaximum) {
            throw new Error(label + " contiene un maxWidth /hdmx incoherente con sus anchos");
        }
        for (let padding = minimumRecordSize; padding < recordSize; padding++) {
            if (data[at + padding] !== 0) {
                throw new Error(label + " contiene padding /hdmx distinto de cero");
            }
        }
        previousPpem = ppem;
    }
}
function validateSfntKernTable(data, table, numGlyphs, label) {
    const start = table.offset;
    const end = start + table.length;
    if (table.length < 4)
        throw new Error(label + " contiene una cabecera /kern truncada");
    // Apple uses a distinct version-1 layout. Do not parse it as the OpenType
    // version-0 table; its 32-bit header is not compatible with this structure.
    if (data.readUInt16BE(start) !== 0)
        return;
    const subtableCount = data.readUInt16BE(start + 2);
    if (subtableCount === 0) {
        throw new Error(label + " contiene una tabla /kern sin subtablas");
    }
    let cursor = start + 4;
    for (let index = 0; index < subtableCount; index++) {
        if (cursor > end - 6)
            throw new Error(label + " contiene una cabecera de subtabla /kern truncada");
        const subVersion = data.readUInt16BE(cursor);
        const subLength = data.readUInt16BE(cursor + 2);
        const coverage = data.readUInt16BE(cursor + 4);
        if (subVersion !== 0 || subLength < 6 || subLength > end - cursor) {
            throw new Error(label + " contiene una subtabla /kern con versión o longitud inválidas");
        }
        if ((coverage & 0x00f0) !== 0) {
            throw new Error(label + " contiene bits reservados en coverage /kern");
        }
        const format = coverage >>> 8;
        if (format === 0) {
            if (subLength < 14)
                throw new Error(label + " contiene una subtabla /kern formato 0 truncada");
            const pairCount = data.readUInt16BE(cursor + 6);
            const power = pairCount === 0 ? 0 : 2 ** Math.floor(Math.log2(pairCount));
            const expectedSearchRange = power * 6;
            const expectedEntrySelector = power === 0 ? 0 : Math.log2(power);
            const expectedRangeShift = (pairCount - power) * 6;
            if (data.readUInt16BE(cursor + 8) !== expectedSearchRange ||
                data.readUInt16BE(cursor + 10) !== expectedEntrySelector ||
                data.readUInt16BE(cursor + 12) !== expectedRangeShift) {
                throw new Error(label + " contiene campos de búsqueda /kern formato 0 incoherentes");
            }
            const expectedLength = 14 + pairCount * 6;
            if (expectedLength !== subLength) {
                throw new Error(label + " contiene pares /kern formato 0 truncados o bytes sobrantes");
            }
            let previousPair = -1;
            for (let pair = 0; pair < pairCount; pair++) {
                const at = cursor + 14 + pair * 6;
                const left = data.readUInt16BE(at);
                const right = data.readUInt16BE(at + 2);
                const value = data.readInt16BE(at + 4);
                const key = left * 0x10000 + right;
                const isAppleSentinel = left === 0xffff && right === 0xffff && value === 0 && pair === pairCount - 1;
                if (key <= previousPair) {
                    throw new Error(label + " contiene pares /kern formato 0 desordenados o duplicados");
                }
                if (!isAppleSentinel && (left >= numGlyphs || right >= numGlyphs)) {
                    throw new Error(label + " contiene un GID inexistente en /kern formato 0");
                }
                if ((left === 0xffff || right === 0xffff) && !isAppleSentinel) {
                    throw new Error(label + " contiene un sentinel /kern formato 0 inválido");
                }
                previousPair = key;
            }
        }
        cursor += subLength;
    }
    if (cursor !== end)
        throw new Error(label + " contiene bytes sobrantes después de las subtablas /kern");
}
function validateSfntFontProgram(data, label, allowOpenTypeCff) {
    if (data.length < 12)
        throw new Error(label + " está truncado: falta la cabecera SFNT");
    const signature = data.readUInt32BE(0);
    const isTrueType = signature === 0x00010000 || signature === 0x74727565;
    const isOpenTypeCff = signature === 0x4f54544f;
    if (!isTrueType && !(allowOpenTypeCff && isOpenTypeCff)) {
        throw new Error(label + " tiene una firma SFNT no válida");
    }
    const tableCount = data.readUInt16BE(4);
    if (tableCount < 1 || tableCount > 4095) {
        throw new Error(label + " declara una cantidad de tablas SFNT no válida");
    }
    const searchPower = 2 ** Math.floor(Math.log2(tableCount));
    const expectedSearchRange = searchPower * 16;
    const expectedEntrySelector = Math.floor(Math.log2(searchPower));
    const expectedRangeShift = tableCount * 16 - expectedSearchRange;
    if (data.readUInt16BE(6) !== expectedSearchRange ||
        data.readUInt16BE(8) !== expectedEntrySelector ||
        data.readUInt16BE(10) !== expectedRangeShift) {
        throw new Error(label + " contiene valores SFNT searchRange/entrySelector/rangeShift incoherentes");
    }
    const directoryEnd = 12 + tableCount * 16;
    if (directoryEnd > data.length)
        throw new Error(label + " tiene un directorio SFNT truncado");
    const tags = new Set();
    const tables = new Map();
    const tableRanges = [];
    let previousTag = "";
    for (let index = 0; index < tableCount; index++) {
        const at = 12 + index * 16;
        const tag = data.toString("ascii", at, at + 4);
        const checksum = data.readUInt32BE(at + 4);
        const offset = data.readUInt32BE(at + 8);
        const length = data.readUInt32BE(at + 12);
        if (tags.has(tag))
            throw new Error(label + " contiene una tabla SFNT duplicada: " + tag);
        if (index > 0 && tag <= previousTag) {
            throw new Error(label + " contiene etiquetas SFNT fuera de orden: " + tag);
        }
        previousTag = tag;
        tags.add(tag);
        if (offset < directoryEnd || offset > data.length || length > data.length - offset) {
            throw new Error(label + " contiene una tabla SFNT fuera de los límites: " + tag);
        }
        if (offset % 4 !== 0) {
            throw new Error(label + " contiene una tabla SFNT sin alineación de 4 bytes: " + tag);
        }
        tables.set(tag, { offset, length, checksum });
        if (length > 0)
            tableRanges.push({ tag, offset, end: offset + length });
    }
    tableRanges.sort((left, right) => left.offset - right.offset || left.end - right.end);
    let furthestEnd = -1;
    let furthestTag = "";
    for (const current of tableRanges) {
        if (current.offset < furthestEnd) {
            throw new Error(label + " contiene tablas SFNT solapadas: " + furthestTag + " y " + current.tag);
        }
        if (current.end > furthestEnd) {
            furthestEnd = current.end;
            furthestTag = current.tag;
        }
    }
    if (isTrueType) {
        const head = tables.get("head");
        const maxp = tables.get("maxp");
        if (!head || head.length < 54 || !maxp || maxp.length < 6) {
            throw new Error(label + " carece de tablas TrueType /head o /maxp válidas");
        }
        const headStart = head.offset;
        if (data.readUInt32BE(headStart) !== 0x00010000 ||
            data.readUInt32BE(headStart + 12) !== 0x5f0f3cf5) {
            throw new Error(label + " contiene una tabla TrueType /head con versión o magicNumber inválidos");
        }
        const unitsPerEm = data.readUInt16BE(headStart + 18);
        const xMin = data.readInt16BE(headStart + 36);
        const yMin = data.readInt16BE(headStart + 38);
        const xMax = data.readInt16BE(headStart + 40);
        const yMax = data.readInt16BE(headStart + 42);
        const fontDirectionHint = data.readInt16BE(headStart + 48);
        const indexToLocFormat = data.readInt16BE(headStart + 50);
        const glyphDataFormat = data.readInt16BE(headStart + 52);
        if (unitsPerEm < 16 || unitsPerEm > 16384 ||
            (indexToLocFormat !== 0 && indexToLocFormat !== 1)) {
            throw new Error(label + " contiene métricas /head fuera de los límites TrueType");
        }
        if (xMin > xMax || yMin > yMax ||
            fontDirectionHint < -2 || fontDirectionHint > 2 ||
            glyphDataFormat !== 0) {
            throw new Error(label + " contiene campos /head inválidos o reservados");
        }
        const maxpStart = maxp.offset;
        const maxpVersion = data.readUInt32BE(maxpStart);
        const numGlyphs = data.readUInt16BE(maxpStart + 4);
        if ((maxpVersion !== 0x00005000 && maxpVersion !== 0x00010000) ||
            (maxpVersion === 0x00010000 && maxp.length < 32) || numGlyphs === 0) {
            throw new Error(label + " contiene una tabla TrueType /maxp inválida");
        }
        const maxpMetrics = maxpVersion === 0x00010000
            ? {
                maxPoints: data.readUInt16BE(maxpStart + 6),
                maxContours: data.readUInt16BE(maxpStart + 8),
                maxCompositePoints: data.readUInt16BE(maxpStart + 10),
                maxCompositeContours: data.readUInt16BE(maxpStart + 12),
                maxSizeOfInstructions: data.readUInt16BE(maxpStart + 26),
                maxComponentElements: data.readUInt16BE(maxpStart + 28),
                maxComponentDepth: data.readUInt16BE(maxpStart + 30)
            }
            : null;
        if (maxpVersion === 0x00010000) {
            const maxZones = data.readUInt16BE(maxpStart + 14);
            if (maxZones !== 1 && maxZones !== 2) {
                throw new Error(label + " contiene maxZones inválido en /maxp");
            }
        }
        validateSfntMetricTables(data, tables, "hhea", "hmtx", numGlyphs, label);
        validateSfntMetricTables(data, tables, "vhea", "vmtx", numGlyphs, label);
        const cmap = tables.get("cmap");
        if (cmap)
            validateTrueTypeCmap(data, cmap, numGlyphs, label);
        const gasp = tables.get("gasp");
        if (gasp)
            validateSfntGaspTable(data, gasp, label);
        const kern = tables.get("kern");
        if (kern)
            validateSfntKernTable(data, kern, numGlyphs, label);
        const hdmx = tables.get("hdmx");
        if (hdmx)
            validateSfntHdmxTable(data, hdmx, numGlyphs, label);
        const loca = tables.get("loca");
        const glyf = tables.get("glyf");
        if (!!loca !== !!glyf) {
            throw new Error(label + " debe contener conjuntamente las tablas /loca y /glyf");
        }
        if (loca && glyf) {
            if (!maxpMetrics) {
                throw new Error(label + " requiere /maxp versión 1.0 para validar contornos /glyf");
            }
            validateTrueTypeGlyphData(data, loca, glyf, numGlyphs, indexToLocFormat, maxpMetrics, label);
        }
    }
    const os2Table = tables.get("OS/2");
    if (os2Table)
        validateSfntOs2Table(data, os2Table, label);
    const nameTable = tables.get("name");
    if (nameTable)
        validateSfntNameTable(data, nameTable, label);
    const postTable = tables.get("post");
    if (postTable) {
        const maxpTable = tables.get("maxp");
        const postGlyphCount = maxpTable && maxpTable.length >= 6
            ? data.readUInt16BE(maxpTable.offset + 4)
            : null;
        validateSfntPostTable(data, postTable, postGlyphCount, label);
    }
    if (!isTrueType) {
        const cff = tables.get("CFF ");
        const cff2 = tables.get("CFF2");
        if (!cff && !cff2)
            throw new Error(label + " declara OpenType CFF sin tabla CFF/CFF2");
        if (cff)
            validateCffFontProgram(data.subarray(cff.offset, cff.offset + cff.length), label + " tabla CFF");
        if (cff2)
            validateCff2FontProgram(data.subarray(cff2.offset, cff2.offset + cff2.length), label + " tabla CFF2");
        const hasMetricTables = ["hhea", "hmtx", "vhea", "vmtx"].some(tag => tables.has(tag));
        if (hasMetricTables) {
            const maxp = tables.get("maxp");
            if (!maxp || maxp.length < 6) {
                throw new Error(label + " requiere /maxp para validar las tablas de métricas OpenType");
            }
            const numGlyphs = data.readUInt16BE(maxp.offset + 4);
            if (numGlyphs === 0)
                throw new Error(label + " contiene una cantidad /maxp de glifos no válida");
            validateSfntMetricTables(data, tables, "hhea", "hmtx", numGlyphs, label);
            validateSfntMetricTables(data, tables, "vhea", "vmtx", numGlyphs, label);
        }
    }
    for (const [tag, table] of tables) {
        const actualChecksum = calculateSfntTableChecksum(data, table.offset, table.length, tag === "head");
        if (actualChecksum !== table.checksum) {
            throw new Error(label + " contiene un checksum SFNT inválido en la tabla " + tag);
        }
    }
}
function readCffIndexEnd(data, offset, label, countBytes, maxEntries = 1_000_000) {
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > data.length - countBytes) {
        throw new Error(label + " tiene un contador INDEX truncado");
    }
    const count = countBytes === 2 ? data.readUInt16BE(offset) : data.readUInt32BE(offset);
    if (count === 0)
        return offset + countBytes;
    if (count > maxEntries || count > Math.floor((data.length - offset) / 2)) {
        throw new Error(label + " declara demasiados objetos INDEX");
    }
    const offSizeOffset = offset + countBytes;
    if (offSizeOffset >= data.length)
        throw new Error(label + " carece de offSize");
    const offSize = data[offSizeOffset];
    if (offSize < 1 || offSize > 4)
        throw new Error(label + " declara un offSize inválido");
    const offsetsCount = count + 1;
    const offsetsBytes = offsetsCount * offSize;
    const dataStart = offSizeOffset + 1 + offsetsBytes;
    if (!Number.isSafeInteger(dataStart) || dataStart > data.length) {
        throw new Error(label + " tiene una tabla de offsets truncada");
    }
    let previous = 0;
    for (let index = 0; index < offsetsCount; index++) {
        const at = offSizeOffset + 1 + index * offSize;
        let current = 0;
        for (let byte = 0; byte < offSize; byte++)
            current = current * 256 + data[at + byte];
        if (!Number.isSafeInteger(current) || current < 1 ||
            (index === 0 && current !== 1) || (index > 0 && current <= previous)) {
            throw new Error(label + " contiene offsets INDEX no crecientes o inválidos");
        }
        previous = current;
    }
    const end = dataStart + previous - 1;
    if (!Number.isSafeInteger(end) || end > data.length) {
        throw new Error(label + " declara objetos INDEX fuera de los límites");
    }
    return end;
}
function validateCffFontProgram(data, label) {
    if (data.length < 4 || data[0] !== 1 || data[1] !== 0 ||
        data[2] < 4 || data[2] > data.length || data[3] < 1 || data[3] > 4) {
        throw new Error(label + " no contiene una cabecera CFF 1.x válida");
    }
    let offset = data[2];
    const nameEnd = readCffIndexEnd(data, offset, label + " Name INDEX", 2);
    if (nameEnd === offset + 2)
        throw new Error(label + " Name INDEX no puede estar vacío");
    offset = nameEnd;
    const topDictEnd = readCffIndexEnd(data, offset, label + " Top DICT INDEX", 2);
    if (topDictEnd === offset + 2)
        throw new Error(label + " Top DICT INDEX no puede estar vacío");
    offset = topDictEnd;
    offset = readCffIndexEnd(data, offset, label + " String INDEX", 2);
    readCffIndexEnd(data, offset, label + " Global Subr INDEX", 2);
}
function validateCff2FontProgram(data, label) {
    if (data.length < 5 || data[0] !== 2 || data[1] !== 0 ||
        data[2] < 5 || data[2] > data.length) {
        throw new Error(label + " no contiene una cabecera CFF2 válida");
    }
    const topDictLength = data.readUInt16BE(3);
    const topDictEnd = data[2] + topDictLength;
    if (topDictLength < 1 || !Number.isSafeInteger(topDictEnd) || topDictEnd > data.length) {
        throw new Error(label + " declara un Top DICT CFF2 vacío o fuera de los límites");
    }
    readCffIndexEnd(data, topDictEnd, label + " Global Subr INDEX CFF2", 4);
}
function dictionaryNumber(dictionary, key, fallback) {
    const value = dictionary.entries.get(key);
    if (value === undefined)
        return fallback;
    if (typeof value !== "number" || !Number.isSafeInteger(value)) {
        throw new Error("/DecodeParms /" + key + " debe ser un entero");
    }
    return value;
}
function paethPredictor(left, above, upperLeft) {
    const estimate = left + above - upperLeft;
    const dl = Math.abs(estimate - left);
    const da = Math.abs(estimate - above);
    const dul = Math.abs(estimate - upperLeft);
    return dl <= da && dl <= dul ? left : da <= dul ? above : upperLeft;
}
function decodePngPredictor(data, predictor, colors, bits, columns, limit) {
    if (!Number.isSafeInteger(colors) || colors < 1 || !Number.isSafeInteger(columns) ||
        columns < 1 || ![1, 2, 4, 8, 16].includes(bits)) {
        throw new Error("Parámetros PNG predictor fuera de rango");
    }
    const rowBits = colors * bits * columns;
    if (!Number.isSafeInteger(rowBits) || rowBits < 1)
        throw new Error("Dimensiones PNG predictor fuera de rango");
    const rowBytes = Math.ceil(rowBits / 8);
    const pixelBits = colors * bits;
    if (!Number.isSafeInteger(rowBytes) || rowBytes < 1 || !Number.isSafeInteger(pixelBits)) {
        throw new Error("Tamaño de fila PNG inválido");
    }
    const bytesPerPixel = Math.max(1, Math.ceil(pixelBits / 8));
    const tagged = predictor === 15;
    const stride = rowBytes + (tagged ? 1 : 0);
    if (!Number.isSafeInteger(stride) || data.length % stride !== 0)
        throw new Error("Datos incompletos en filas del predictor PNG");
    const rows = data.length / stride;
    const outputLength = rows * rowBytes;
    if (!Number.isSafeInteger(outputLength) || outputLength > limit) {
        throw new Error("El stream decodificado supera el límite configurado");
    }
    const output = Buffer.alloc(outputLength);
    for (let row = 0; row < rows; row++) {
        const sourceOffset = row * stride;
        const targetOffset = row * rowBytes;
        const filter = tagged ? data[sourceOffset] : predictor - 10;
        if (filter < 0 || filter > 4)
            throw new Error("Tipo de filtro PNG inválido");
        for (let i = 0; i < rowBytes; i++) {
            const raw = data[sourceOffset + (tagged ? 1 : 0) + i];
            const left = i >= bytesPerPixel ? output[targetOffset + i - bytesPerPixel] : 0;
            const above = row > 0 ? output[targetOffset - rowBytes + i] : 0;
            const upperLeft = row > 0 && i >= bytesPerPixel ? output[targetOffset - rowBytes + i - bytesPerPixel] : 0;
            let value = raw;
            if (filter === 1)
                value += left;
            else if (filter === 2)
                value += above;
            else if (filter === 3)
                value += Math.floor((left + above) / 2);
            else if (filter === 4)
                value += paethPredictor(left, above, upperLeft);
            output[targetOffset + i] = value & 0xff;
        }
    }
    return output;
}
function decodeTiffPredictor(data, colors, bits, columns, limit) {
    if (!Number.isSafeInteger(colors) || colors < 1 || !Number.isSafeInteger(columns) ||
        columns < 1 || ![1, 2, 4, 8, 16].includes(bits)) {
        throw new Error("Parámetros no válidos para TIFF predictor 2");
    }
    const samplesPerRow = colors * columns;
    const rowBits = samplesPerRow * bits;
    const rowBytes = Math.ceil(rowBits / 8);
    if (!Number.isSafeInteger(samplesPerRow) || !Number.isSafeInteger(rowBits) ||
        !Number.isSafeInteger(rowBytes) || rowBytes < 1 || data.length % rowBytes !== 0) {
        throw new Error("Tamaño de fila TIFF predictor inválido");
    }
    if (data.length > limit)
        throw new Error("El stream decodificado supera el límite configurado");
    const output = Buffer.from(data);
    const modulus = 2 ** bits;
    const mask = modulus - 1;
    const readSample = (row, sample) => {
        if (bits === 8)
            return output[row + sample];
        if (bits === 16)
            return output.readUInt16BE(row + sample * 2);
        const bitOffset = sample * bits;
        const shift = 8 - bits - (bitOffset % 8);
        return (output[row + Math.floor(bitOffset / 8)] >>> shift) & mask;
    };
    const writeSample = (row, sample, value) => {
        if (bits === 8)
            output[row + sample] = value;
        else if (bits === 16)
            output.writeUInt16BE(value, row + sample * 2);
        else {
            const bitOffset = sample * bits;
            const byteOffset = row + Math.floor(bitOffset / 8);
            const shift = 8 - bits - (bitOffset % 8);
            const fieldMask = mask << shift;
            output[byteOffset] = (output[byteOffset] & ~fieldMask) | ((value & mask) << shift);
        }
    };
    for (let row = 0; row < data.length; row += rowBytes) {
        for (let sample = colors; sample < samplesPerRow; sample++) {
            writeSample(row, sample, (readSample(row, sample) + readSample(row, sample - colors)) & mask);
        }
    }
    return output;
}
function decodeAsciiHex(data, limit) {
    let digits = "";
    let ended = false;
    for (const byte of data) {
        if (byte === 0 || byte === 9 || byte === 10 || byte === 12 || byte === 13 || byte === 32)
            continue;
        if (byte === 0x3e) {
            ended = true;
            break;
        }
        const char = String.fromCharCode(byte);
        if (!/[0-9a-fA-F]/.test(char))
            throw new Error("Byte inválido en /ASCIIHexDecode");
        digits += char;
        if (Math.ceil(digits.length / 2) > limit)
            throw new Error("El stream decodificado supera el límite configurado");
    }
    if (!ended)
        throw new Error("Falta el marcador EOD '>' en /ASCIIHexDecode");
    if (digits.length % 2)
        digits += "0";
    return Buffer.from(digits, "hex");
}
function decodeAscii85(data, limit) {
    let start = 0, end = data.length;
    while (start < end && [0, 9, 10, 12, 13, 32].includes(data[start]))
        start++;
    if (data[start] === 0x3c && data[start + 1] === 0x7e)
        start += 2;
    const output = [];
    let group = [];
    let ended = false;
    for (let i = start; i < end; i++) {
        const c = data[i];
        if ([0, 9, 10, 12, 13, 32].includes(c))
            continue;
        if (c === 0x7e && data[i + 1] === 0x3e) {
            ended = true;
            end = i;
            break;
        }
        if (c === 0x7a) {
            if (group.length !== 0)
                throw new Error("El código z de /ASCII85Decode solo puede aparecer entre grupos");
            output.push(0, 0, 0, 0);
        }
        else if (c >= 0x21 && c <= 0x75) {
            group.push(c - 0x21);
            if (group.length === 5) {
                let value = 0;
                for (const digit of group)
                    value = value * 85 + digit;
                if (value > 0xffffffff)
                    throw new Error("Grupo fuera de rango en /ASCII85Decode");
                output.push((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);
                group = [];
            }
        }
        else
            throw new Error("Byte inválido en /ASCII85Decode");
        if (output.length > limit)
            throw new Error("El stream decodificado supera el límite configurado");
    }
    if (!ended)
        throw new Error("Falta el marcador EOD '~>' en /ASCII85Decode");
    if (group.length === 1)
        throw new Error("Grupo final incompleto en /ASCII85Decode");
    if (group.length > 1) {
        const original = group.length;
        while (group.length < 5)
            group.push(84);
        let value = 0;
        for (const digit of group)
            value = value * 85 + digit;
        if (value > 0xffffffff)
            throw new Error("Grupo final fuera de rango en /ASCII85Decode");
        const bytes = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
        output.push(...bytes.slice(0, original - 1));
    }
    if (output.length > limit)
        throw new Error("El stream decodificado supera el límite configurado");
    return Buffer.from(output);
}
function decodeRunLength(data, limit) {
    const output = [];
    let position = 0, ended = false;
    while (position < data.length) {
        const length = data[position++];
        if (length === 128) {
            ended = true;
            break;
        }
        if (length <= 127) {
            const count = length + 1;
            if (position + count > data.length)
                throw new Error("Literal truncado en /RunLengthDecode");
            for (let i = 0; i < count; i++)
                output.push(data[position++]);
        }
        else {
            if (position >= data.length)
                throw new Error("Repetición truncada en /RunLengthDecode");
            const value = data[position++];
            for (let i = 0; i < 257 - length; i++)
                output.push(value);
        }
        if (output.length > limit)
            throw new Error("El stream decodificado supera el límite configurado");
    }
    if (!ended)
        throw new Error("Falta el marcador EOD en /RunLengthDecode");
    return Buffer.from(output);
}
function decodeLzw(data, earlyChange, limit) {
    if (earlyChange !== 0 && earlyChange !== 1)
        throw new Error("/EarlyChange debe ser 0 o 1");
    const prefix = new Int16Array(4096);
    const suffix = new Uint8Array(4096);
    const stack = new Uint8Array(4097);
    let bitPosition = 0;
    let codeSize = 9;
    let nextCode = 258;
    let previous = -1;
    let ended = false;
    const output = [];
    const readCode = () => {
        if (bitPosition + codeSize > data.length * 8)
            return null;
        let value = 0;
        for (let i = 0; i < codeSize; i++) {
            const bit = bitPosition++;
            value = (value << 1) | ((data[bit >> 3] >> (7 - (bit & 7))) & 1);
        }
        return value;
    };
    while (true) {
        const code = readCode();
        if (code === null)
            break;
        if (code === 256) {
            codeSize = 9;
            nextCode = 258;
            previous = -1;
            continue;
        }
        if (code === 257) {
            ended = true;
            break;
        }
        if (code > nextCode || code >= 4096 || (code === nextCode && previous < 0)) {
            throw new Error("Código inválido en /LZWDecode");
        }
        let first;
        let stackLength = 0;
        let current = code;
        if (code === nextCode) {
            let walk = previous;
            while (walk >= 258) {
                if (stackLength >= stack.length)
                    throw new Error("Cadena LZW circular o excesiva");
                stack[stackLength++] = suffix[walk];
                walk = prefix[walk];
            }
            if (walk < 0 || walk > 255)
                throw new Error("Prefijo LZW inválido");
            first = walk;
            stack[stackLength++] = first;
            for (let left = 0, right = stackLength - 1; left < right; left++, right--) {
                const tmp = stack[left];
                stack[left] = stack[right];
                stack[right] = tmp;
            }
            if (output.length + stackLength + 1 > limit)
                throw new Error("El stream decodificado supera el límite configurado");
            for (let i = 0; i < stackLength; i++)
                output.push(stack[i]);
            output.push(first);
        }
        else {
            let walk = current;
            while (walk >= 258) {
                if (walk >= nextCode || stackLength >= stack.length)
                    throw new Error("Cadena LZW inválida");
                stack[stackLength++] = suffix[walk];
                walk = prefix[walk];
            }
            if (walk < 0 || walk > 255)
                throw new Error("Prefijo LZW inválido");
            first = walk;
            stack[stackLength++] = first;
            if (output.length + stackLength > limit)
                throw new Error("El stream decodificado supera el límite configurado");
            for (let i = stackLength - 1; i >= 0; i--)
                output.push(stack[i]);
        }
        if (previous >= 0 && nextCode < 4096) {
            prefix[nextCode] = previous;
            suffix[nextCode] = first;
            nextCode++;
            if (codeSize < 12 && nextCode + earlyChange === (1 << codeSize))
                codeSize++;
        }
        previous = code;
    }
    if (!ended)
        throw new Error("Falta el marcador EOD en /LZWDecode");
    return Buffer.from(output);
}
function filterName(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value) ||
        !("type" in value) || value.type !== "name")
        throw new Error("Cada elemento de /Filter debe ser un nombre PDF");
    return value.value;
}
function applyDecodeParameters(data, parameters, limit) {
    if (parameters === undefined || parameters === null)
        return data;
    if (typeof parameters !== "object" || Array.isArray(parameters) ||
        !("type" in parameters) || parameters.type !== "dictionary") {
        throw new Error("/DecodeParms debe ser null o un diccionario para un filtro único");
    }
    const dictionary = parameters;
    const predictor = dictionaryNumber(dictionary, "Predictor", 1);
    if (predictor === 1)
        return data;
    const colors = dictionaryNumber(dictionary, "Colors", 1);
    const bits = dictionaryNumber(dictionary, "BitsPerComponent", 8);
    const columns = dictionaryNumber(dictionary, "Columns", 1);
    if (predictor >= 10 && predictor <= 15)
        return decodePngPredictor(data, predictor, colors, bits, columns, limit);
    if (predictor === 2)
        return decodeTiffPredictor(data, colors, bits, columns, limit);
    throw new Error("Valor /Predictor no soportado: " + predictor);
}
class PdfClassicReader {
    source;
    xref;
    validateFontStructures;
    cache = new Map();
    loading = new Set();
    toUnicodeCache = new Map();
    cidEncodingCache = new Map();
    identityCidEncodingCache;
    constructor(source, options = {}) {
        this.source = source;
        this.validateFontStructures = options.validateFontStructures ?? false;
        this.xref = (0, pdf_xref_js_1.readPdfXref)(source);
    }
    getObject(reference) {
        const object = typeof reference === "number" ? reference : reference.object;
        const requestedGeneration = typeof reference === "number" ? undefined : reference.generation;
        if (!Number.isSafeInteger(object) || object < 1) {
            throw new RangeError("El número de objeto PDF debe ser un entero positivo");
        }
        const entry = this.xref.entries.get(object);
        if (!entry || !entry.inUse)
            throw new Error(`El objeto PDF ${object} no tiene una entrada xref activa`);
        if (requestedGeneration !== undefined && requestedGeneration !== entry.generation) {
            throw new Error(`Generación incorrecta para el objeto PDF ${object}: se solicitó ${requestedGeneration}, existe ${entry.generation}`);
        }
        const cached = this.cache.get(object);
        if (cached)
            return cached;
        if (this.loading.has(object))
            throw new Error(`Referencia circular al resolver el objeto PDF ${object}`);
        if (entry.objectStream !== undefined) {
            this.loading.add(object);
            try {
                return this.getCompressedObject(object, entry.objectStream, entry.objectIndex ?? -1);
            }
            finally {
                this.loading.delete(object);
            }
        }
        this.loading.add(object);
        try {
            const parsed = (0, pdf_reader_js_1.parsePdfIndirectObject)(this.source.slice(entry.offset), 100, (lengthValue) => this.resolveStreamLength(lengthValue));
            if (parsed.object !== object || parsed.generation !== entry.generation) {
                throw new Error(`La cabecera del objeto PDF ${object} no coincide con la tabla xref`);
            }
            this.cache.set(object, parsed);
            return parsed;
        }
        finally {
            this.loading.delete(object);
        }
    }
    getCompressedObject(object, objectStreamNumber, objectIndex) {
        if (!Number.isSafeInteger(objectIndex) || objectIndex < 0)
            throw new Error('Índice inválido en object stream para objeto PDF ' + object);
        const streamEntry = this.xref.entries.get(objectStreamNumber);
        if (!streamEntry || !streamEntry.inUse || streamEntry.objectStream !== undefined)
            throw new Error('El object stream ' + objectStreamNumber + ' no es un objeto PDF directo');
        const streamObject = this.getObject(objectStreamNumber);
        const streamValue = streamObject.value;
        if (streamValue === null || typeof streamValue !== 'object' || Array.isArray(streamValue) || !('type' in streamValue) || streamValue.type !== 'stream')
            throw new Error('El objeto ' + objectStreamNumber + ' no contiene un stream');
        const dictionary = streamValue.dictionary;
        const streamType = dictionary.entries.get('Type');
        if (streamType === null || typeof streamType !== 'object' || Array.isArray(streamType) || !('type' in streamType) || streamType.type !== 'name' || streamType.value !== 'ObjStm')
            throw new Error('El objeto ' + objectStreamNumber + ' no es un /Type /ObjStm válido');
        const count = dictionaryNumber(dictionary, 'N', -1);
        const first = dictionaryNumber(dictionary, 'First', -1);
        if (!Number.isSafeInteger(count) || count < 1 || count > 1_000_000 || !Number.isSafeInteger(first) || first < 0)
            throw new Error('/N o /First inválido en object stream ' + objectStreamNumber);
        const decoded = this.getStream(objectStreamNumber);
        if (first > decoded.length)
            throw new Error('/First excede los datos de object stream ' + objectStreamNumber);
        const headerParser = new pdf_reader_js_1.PdfValueParser(decoded.subarray(0, first).toString('latin1'));
        const objectNumbers = [];
        const offsets = [];
        const seenObjectNumbers = new Set();
        for (let i = 0; i < count; i++) {
            const number = headerParser.parseValue();
            const relativeOffset = headerParser.parseValue();
            if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 1 ||
                typeof relativeOffset !== 'number' || !Number.isSafeInteger(relativeOffset) || relativeOffset < 0) {
                throw new Error('Cabecera inválida en object stream ' + objectStreamNumber);
            }
            if (seenObjectNumbers.has(number))
                throw new Error('Número de objeto duplicado en object stream ' + objectStreamNumber);
            seenObjectNumbers.add(number);
            if ((i === 0 && relativeOffset !== 0) || (i > 0 && relativeOffset <= offsets[i - 1])) {
                throw new Error('Offsets no crecientes en object stream ' + objectStreamNumber);
            }
            if (relativeOffset >= decoded.length - first)
                throw new Error('Offset fuera de rango en object stream ' + objectStreamNumber);
            objectNumbers.push(number);
            offsets.push(relativeOffset);
        }
        // /First delimita exactamente el final de la cabecera: solo puede quedar
        // espacio PDF o comentarios antes del primer objeto comprimido.
        const headerRemainder = decoded.subarray(headerParser.offset, first).toString('latin1')
            .replace(/%[^\r\n]*(?:\r\n|\r|\n|$)/g, '')
            .replace(/[\x00\x09\x0a\x0c\x0d\x20]/g, '');
        if (headerRemainder.length !== 0) {
            throw new Error('Contenido residual en la cabecera del object stream ' + objectStreamNumber);
        }
        if (objectNumbers[objectIndex] !== object) {
            throw new Error('El índice del objeto ' + object + ' no coincide con la cabecera del object stream');
        }
        const start = first + offsets[objectIndex];
        const nextOffset = objectIndex + 1 < count ? offsets[objectIndex + 1] : decoded.length - first;
        if (nextOffset <= offsets[objectIndex] || first + nextOffset > decoded.length) {
            throw new Error('Offset fuera de rango para objeto comprimido ' + object);
        }
        const parser = new pdf_reader_js_1.PdfValueParser(decoded.subarray(start, first + nextOffset).toString('latin1'));
        const value = parser.parseCompleteValue();
        const parsed = { object, generation: 0, value, endOffset: start + parser.offset };
        this.cache.set(object, parsed);
        return parsed;
    }
    resolveStreamLength(value) {
        const resolved = value !== null && typeof value === "object" && !Array.isArray(value) &&
            "type" in value && value.type === "reference" ? this.getObject(value).value : value;
        if (typeof resolved !== "number" || !Number.isSafeInteger(resolved) || resolved < 0) {
            throw new Error("El /Length indirecto del stream PDF no resuelve a un entero no negativo");
        }
        return resolved;
    }
    /**
     * Valida y expone los metadatos esenciales de un XObject de imagen.
     * No decodifica el formato de imagen ni altera sus bytes comprimidos.
     */
    getImageStream(reference, maxPixels = 100_000_000) {
        if (!Number.isSafeInteger(maxPixels) || maxPixels < 1) {
            throw new RangeError("El límite de píxeles de imagen debe ser un entero positivo");
        }
        const stream = this.getRawStream(reference);
        const subtype = stream.dictionary.entries.get("Subtype");
        const resolvedSubtype = subtype === undefined ? undefined : this.resolve(subtype);
        if (resolvedSubtype === undefined || resolvedSubtype === null ||
            typeof resolvedSubtype !== "object" || Array.isArray(resolvedSubtype) ||
            !("type" in resolvedSubtype) || resolvedSubtype.type !== "name" ||
            resolvedSubtype.value !== "Image") {
            throw new Error("El stream PDF no es un XObject /Subtype /Image");
        }
        const readPositiveInteger = (key) => {
            const raw = stream.dictionary.entries.get(key);
            if (raw === undefined)
                throw new Error("Falta /" + key + " en el XObject de imagen");
            const value = this.resolve(raw);
            if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
                throw new Error("/" + key + " inválido en el XObject de imagen");
            }
            return value;
        };
        const width = readPositiveInteger("Width");
        const height = readPositiveInteger("Height");
        if (width > Math.floor(maxPixels / height)) {
            throw new Error("El XObject de imagen supera el límite de píxeles configurado");
        }
        const maskValue = stream.dictionary.entries.get("ImageMask");
        const resolvedMask = maskValue === undefined ? false : this.resolve(maskValue);
        if (typeof resolvedMask !== "boolean")
            throw new Error("/ImageMask debe ser booleano");
        const bitsValue = stream.dictionary.entries.get("BitsPerComponent");
        const resolvedBits = bitsValue === undefined ? (resolvedMask ? 1 : undefined) : this.resolve(bitsValue);
        if (typeof resolvedBits !== "number" || ![1, 2, 4, 8, 16].includes(resolvedBits) ||
            (resolvedMask && resolvedBits !== 1)) {
            throw new Error("/BitsPerComponent inválido o ausente en el XObject de imagen");
        }
        const colorSpaceValue = stream.dictionary.entries.get("ColorSpace");
        const colorSpace = colorSpaceValue === undefined ? undefined : this.resolve(colorSpaceValue);
        if (colorSpace === undefined && !resolvedMask) {
            throw new Error("Falta /ColorSpace en el XObject de imagen");
        }
        if (resolvedMask && colorSpace !== undefined) {
            throw new Error("Un XObject /ImageMask no puede declarar /ColorSpace");
        }
        if (colorSpace !== undefined && colorSpace !== null &&
            !Array.isArray(colorSpace) &&
            (typeof colorSpace !== "object" || colorSpace.type !== "name")) {
            throw new Error("/ColorSpace debe ser un nombre o un array PDF");
        }
        return {
            stream,
            width,
            height,
            bitsPerComponent: resolvedBits,
            imageMask: resolvedMask,
            ...(colorSpace === undefined ? {} : { colorSpace })
        };
    }
    /**
     * Lee dimensiones y componentes de un XObject JPEG /DCTDecode.
     * La imagen permanece codificada: este método no reconstruye píxeles.
     */
    getJpegFrameInfo(reference) {
        const image = this.getImageStream(reference);
        const filterValue = image.stream.dictionary.entries.get("Filter");
        const filter = filterValue === undefined ? undefined : this.resolve(filterValue);
        if (filter === null || filter === undefined || typeof filter !== "object" ||
            Array.isArray(filter) || !("type" in filter) || filter.type !== "name" ||
            (filter.value !== "DCTDecode" && filter.value !== "DCT")) {
            throw new Error("El XObject de imagen no utiliza el filtro /DCTDecode");
        }
        const info = (0, pdf_jpeg_js_1.parseJpegFrameInfo)(image.stream.data);
        if (info.width !== image.width || info.height !== image.height) {
            throw new Error("Las dimensiones JPEG no coinciden con /Width y /Height del XObject");
        }
        return info;
    }
    /**
     * Analiza tablas JPEG y cabecera SOS de un XObject /DCTDecode.
     * No decodifica todavía los coeficientes del flujo de entropía.
     */
    getJpegScanInfo(reference) {
        const image = this.getImageStream(reference);
        const filterValue = image.stream.dictionary.entries.get("Filter");
        const filter = filterValue === undefined ? undefined : this.resolve(filterValue);
        if (filter === null || filter === undefined || typeof filter !== "object" ||
            Array.isArray(filter) || !("type" in filter) || filter.type !== "name" ||
            (filter.value !== "DCTDecode" && filter.value !== "DCT")) {
            throw new Error("El XObject de imagen no utiliza el filtro /DCTDecode");
        }
        const info = (0, pdf_jpeg_js_1.parseJpegScanInfo)(image.stream.data);
        if (info.frame.width !== image.width || info.frame.height !== image.height) {
            throw new Error("Las dimensiones JPEG no coinciden con /Width y /Height del XObject");
        }
        return info;
    }
    /**
     * Decodifica una exploración baseline SOS de un XObject /DCTDecode a planos
     * de componentes, respetando el presupuesto de píxeles indicado.
     */
    getJpegBaselineScan(reference, maxPixels = 100_000_000) {
        const scan = this.getJpegScanInfo(reference);
        const stream = this.getRawStream(reference);
        return (0, pdf_jpeg_js_1.decodeJpegBaselineScan)(stream.data, scan, maxPixels);
    }
    /**
     * Decodifica una imagen JPEG baseline de PDF hasta RGB intercalado.
     * El modelo de color se exige explícitamente para no adivinar la semántica DCT.
     */
    getJpegBaselineRgbImage(reference, colorModel, maxPixels = 100_000_000) {
        // Conserva las validaciones del XObject: tipo de filtro y dimensiones PDF/JPEG.
        const firstScan = this.getJpegScanInfo(reference);
        const stream = this.getRawStream(reference);
        const scans = (0, pdf_jpeg_js_1.parseJpegScansInfo)(stream.data);
        if (scans.length === 0 || scans[0].entropyDataOffset !== firstScan.entropyDataOffset) {
            throw new Error("No se pudo validar la primera exploración SOS del XObject JPEG");
        }
        const frame = scans[0].frame;
        const decodedPlanes = new Map();
        let expectedMarkerOffset = scans[0].entropyDataOffset;
        for (const [index, scan] of scans.entries()) {
            if (scan.frame.width !== frame.width || scan.frame.height !== frame.height ||
                scan.frame.frameMarker !== 0xc0 || scan.frame.precision !== 8) {
                throw new Error("Las exploraciones no pertenecen a un mismo fotograma JPEG baseline de 8 bits");
            }
            if (scan.components.length === 0 ||
                scan.components.some(component => decodedPlanes.has(component.componentId))) {
                throw new Error("Componente JPEG duplicado o ausente en la secuencia SOS");
            }
            const decoded = (0, pdf_jpeg_js_1.decodeJpegBaselineScan)(stream.data, scan, maxPixels);
            for (const plane of decoded.planes)
                decodedPlanes.set(plane.componentId, plane);
            expectedMarkerOffset = decoded.nextMarkerOffset;
            if (index + 1 < scans.length) {
                const next = scans[index + 1];
                let cursor = expectedMarkerOffset;
                while (cursor < stream.data.length && stream.data[cursor] === 0xff)
                    cursor++;
                if (cursor >= stream.data.length || stream.data[cursor] !== 0xda ||
                    next.entropyDataOffset <= cursor) {
                    throw new Error("Secuencia SOS JPEG incoherente entre exploraciones");
                }
            }
        }
        if (frame.componentIds.some(id => !decodedPlanes.has(id)) ||
            decodedPlanes.size !== frame.components) {
            throw new Error("La secuencia JPEG baseline no reconstruye todos los componentes");
        }
        let markerCursor = expectedMarkerOffset;
        while (markerCursor < stream.data.length && stream.data[markerCursor] === 0xff)
            markerCursor++;
        if (expectedMarkerOffset >= stream.data.length || stream.data[expectedMarkerOffset] !== 0xff ||
            markerCursor >= stream.data.length || stream.data[markerCursor] !== 0xd9) {
            throw new Error("La secuencia JPEG no termina en EOI; no se puede asegurar una imagen completa");
        }
        const planes = frame.componentIds.map(id => decodedPlanes.get(id));
        return {
            width: frame.width,
            height: frame.height,
            data: (0, pdf_jpeg_js_1.renderJpegRgbImage)(frame, planes, colorModel, maxPixels)
        };
    }
    /**
     * Devuelve el stream codificado original sin aplicar /Filter.
     * Útil para conservar imágenes JPEG/JPX y otros datos que deban procesarse
     * en una etapa posterior sin pérdida ni conversión implícita.
     */
    getRawStream(reference) {
        const parsed = this.getObject(reference);
        const value = parsed.value;
        if (value === null || typeof value !== "object" || Array.isArray(value) ||
            !("type" in value) || value.type !== "stream") {
            throw new Error("El objeto PDF solicitado no contiene un stream");
        }
        return value;
    }
    /** Devuelve los bytes de un stream; FlateDecode se expande con límite de memoria. */
    getStream(reference, maxDecodedBytes = 256 * 1024 * 1024) {
        if (!Number.isSafeInteger(maxDecodedBytes) || maxDecodedBytes < 1) {
            throw new RangeError("El límite de salida del stream debe ser un entero positivo");
        }
        const object = this.getObject(reference);
        const value = object.value;
        if (value === null || typeof value !== "object" || Array.isArray(value) ||
            !("type" in value) || value.type !== "stream") {
            throw new Error("El objeto PDF solicitado no contiene un stream");
        }
        const stream = value;
        const filter = stream.dictionary.entries.get("Filter");
        if (filter === undefined) {
            if (stream.data.length > maxDecodedBytes)
                throw new Error("El stream PDF supera el límite de memoria configurado");
            return Buffer.from(stream.data);
        }
        const filters = Array.isArray(filter) ? filter : [filter];
        const parametersValue = stream.dictionary.entries.get("DecodeParms");
        const parameters = Array.isArray(parametersValue) ? parametersValue :
            (parametersValue === undefined || parametersValue === null ? filters.map(() => null) : [parametersValue]);
        if (parameters.length !== filters.length)
            throw new Error("/DecodeParms no coincide con la cantidad de filtros");
        let decoded = Buffer.from(stream.data);
        for (let index = 0; index < filters.length; index++) {
            const name = filterName(filters[index]);
            const params = parameters[index];
            if (name === "FlateDecode" || name === "Fl") {
                const predictor = params !== null && params !== undefined &&
                    typeof params === "object" && !Array.isArray(params) && "type" in params &&
                    params.type === "dictionary" ? dictionaryNumber(params, "Predictor", 1) : 1;
                const inflateLimit = predictor === 1 ? maxDecodedBytes :
                    Math.min(Number.MAX_SAFE_INTEGER, maxDecodedBytes * 2 + 1024 * 1024);
                try {
                    decoded = (0, node_zlib_1.inflateSync)(decoded, { maxOutputLength: inflateLimit });
                }
                catch (error) {
                    throw new Error("No se pudo descomprimir el stream /FlateDecode o excede el límite configurado", { cause: error });
                }
                decoded = applyDecodeParameters(decoded, params, maxDecodedBytes);
            }
            else if (name === "LZWDecode" || name === "LZW") {
                const dictionary = params !== null && params !== undefined &&
                    typeof params === "object" && !Array.isArray(params) && "type" in params &&
                    params.type === "dictionary" ? params : undefined;
                const earlyChange = dictionary ? dictionaryNumber(dictionary, "EarlyChange", 1) : 1;
                decoded = decodeLzw(decoded, earlyChange, maxDecodedBytes);
                decoded = applyDecodeParameters(decoded, params, maxDecodedBytes);
            }
            else {
                if (params !== null && params !== undefined) {
                    const p = params;
                    if (p === null || typeof p !== "object" || Array.isArray(p) || !("type" in p) || p.type !== "dictionary" ||
                        dictionaryNumber(p, "Predictor", 1) !== 1) {
                        throw new Error("/DecodeParms no soportado para el filtro /" + name);
                    }
                }
                if (name === "ASCIIHexDecode" || name === "AHx")
                    decoded = decodeAsciiHex(decoded, maxDecodedBytes);
                else if (name === "ASCII85Decode" || name === "A85")
                    decoded = decodeAscii85(decoded, maxDecodedBytes);
                else if (name === "RunLengthDecode" || name === "RL")
                    decoded = decodeRunLength(decoded, maxDecodedBytes);
                else
                    throw new Error("Filtro PDF no soportado: /" + name);
            }
            if (decoded.length > maxDecodedBytes)
                throw new Error("El stream decodificado supera el límite configurado");
        }
        return decoded;
    }
    resolve(value) {
        if (value !== null && typeof value === "object" && !Array.isArray(value) &&
            "type" in value && value.type === "reference") {
            return this.getObject(value).value;
        }
        return value;
    }
    /**
     * Recorre el árbol de páginas y aplica los atributos heredados de nodos /Pages.
     * Rechaza ciclos, nodos compartidos, relaciones /Parent incoherentes y /Count incorrectos.
     */
    getPages(maxPages = 100_000, maxDepth = 100) {
        if (!Number.isSafeInteger(maxPages) || maxPages < 1) {
            throw new RangeError("El límite de páginas debe ser un entero positivo");
        }
        if (!Number.isSafeInteger(maxDepth) || maxDepth < 1 || maxDepth > 1000) {
            throw new RangeError("La profundidad máxima del árbol de páginas debe estar entre 1 y 1000");
        }
        const catalog = this.getRootObject().value;
        if (catalog === null || typeof catalog !== "object" || Array.isArray(catalog) ||
            !("type" in catalog) || catalog.type !== "dictionary") {
            throw new Error("El objeto /Root no es un diccionario de catálogo PDF");
        }
        const catalogType = catalog.entries.get("Type");
        if (catalogType === undefined || catalogType === null || typeof catalogType !== "object" ||
            Array.isArray(catalogType) || !("type" in catalogType) ||
            catalogType.type !== "name" || catalogType.value !== "Catalog") {
            throw new Error("El diccionario /Root debe declarar /Type /Catalog");
        }
        const pagesRoot = catalog.entries.get("Pages");
        if (pagesRoot === undefined || pagesRoot === null || typeof pagesRoot !== "object" ||
            Array.isArray(pagesRoot) || !("type" in pagesRoot) || pagesRoot.type !== "reference") {
            throw new Error("El catálogo PDF no contiene una referencia /Pages válida");
        }
        const seen = new Set();
        const result = [];
        const readDictionary = (value, label) => {
            const resolved = this.resolve(value);
            if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved) ||
                !("type" in resolved) || resolved.type !== "dictionary") {
                throw new Error(label + " debe resolver a un diccionario PDF");
            }
            return resolved;
        };
        const readBox = (value, label) => {
            const resolved = this.resolve(value);
            if (!Array.isArray(resolved) || resolved.length !== 4 ||
                resolved.some(coordinate => typeof coordinate !== "number" || !Number.isFinite(coordinate))) {
                throw new Error(label + " debe ser un array de cuatro coordenadas numéricas finitas");
            }
            const [left, bottom, right, top] = resolved;
            if (right <= left || top <= bottom)
                throw new Error(label + " tiene coordenadas invertidas o un área nula");
            return [left, bottom, right, top];
        };
        const readInherited = (dictionary, parent) => {
            const media = dictionary.entries.get("MediaBox");
            const crop = dictionary.entries.get("CropBox");
            const resources = dictionary.entries.get("Resources");
            const rotate = dictionary.entries.get("Rotate");
            let nextRotate = parent.rotate;
            if (rotate !== undefined) {
                const resolved = this.resolve(rotate);
                if (typeof resolved !== "number" || !Number.isSafeInteger(resolved) || resolved % 90 !== 0) {
                    throw new Error("/Rotate debe ser un entero múltiplo de 90");
                }
                nextRotate = ((resolved % 360) + 360) % 360;
            }
            let nextResources = parent.resources;
            if (resources !== undefined) {
                const resolved = this.resolve(resources);
                if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved) ||
                    !("type" in resolved) || resolved.type !== "dictionary") {
                    throw new Error("/Resources debe resolver a un diccionario PDF");
                }
                nextResources = resolved;
            }
            return {
                mediaBox: media === undefined ? parent.mediaBox : readBox(media, "/MediaBox"),
                cropBox: crop === undefined ? parent.cropBox : readBox(crop, "/CropBox"),
                resources: nextResources,
                rotate: nextRotate
            };
        };
        const visit = (reference, expectedParent, inherited, depth) => {
            if (depth > maxDepth)
                throw new Error("Se excedió la profundidad máxima del árbol de páginas PDF");
            const key = reference.object + ":" + reference.generation;
            if (seen.has(key))
                throw new Error("El árbol de páginas PDF contiene un ciclo o un nodo duplicado: " + key);
            seen.add(key);
            const parsed = this.getObject(reference);
            const dictionary = readDictionary(parsed.value, "El nodo " + key);
            const type = dictionary.entries.get("Type");
            if (type === undefined || type === null || typeof type !== "object" ||
                Array.isArray(type) || !("type" in type) || type.type !== "name" ||
                (type.value !== "Pages" && type.value !== "Page")) {
                throw new Error("El nodo " + key + " debe declarar /Type /Pages o /Page");
            }
            const parentValue = dictionary.entries.get("Parent");
            if (expectedParent === undefined) {
                if (parentValue !== undefined)
                    throw new Error("La raíz /Pages no debe declarar /Parent");
            }
            else {
                if (parentValue === undefined || parentValue === null || typeof parentValue !== "object" ||
                    Array.isArray(parentValue) || !("type" in parentValue) || parentValue.type !== "reference" ||
                    parentValue.object !== expectedParent.object || parentValue.generation !== expectedParent.generation) {
                    throw new Error("La referencia /Parent del nodo " + key + " no coincide con su padre");
                }
            }
            const nextInherited = readInherited(dictionary, inherited);
            if (type.value === "Page") {
                if (dictionary.entries.has("Kids") || dictionary.entries.has("Count")) {
                    throw new Error("Un nodo /Page no puede declarar /Kids ni /Count");
                }
                if (result.length >= maxPages)
                    throw new Error("El documento supera el límite de páginas configurado");
                if (!nextInherited.mediaBox)
                    throw new Error("La página " + key + " no tiene /MediaBox heredado ni propio");
                const rawCropBox = nextInherited.cropBox ?? nextInherited.mediaBox;
                const mediaBox = nextInherited.mediaBox;
                const cropBox = [
                    Math.max(rawCropBox[0], mediaBox[0]),
                    Math.max(rawCropBox[1], mediaBox[1]),
                    Math.min(rawCropBox[2], mediaBox[2]),
                    Math.min(rawCropBox[3], mediaBox[3])
                ];
                if (cropBox[2] <= cropBox[0] || cropBox[3] <= cropBox[1]) {
                    throw new Error("/CropBox no tiene intersección visible con /MediaBox en la página " + key);
                }
                result.push({
                    object: parsed.object,
                    generation: parsed.generation,
                    dictionary,
                    mediaBox,
                    cropBox,
                    ...(nextInherited.resources === undefined ? {} : { resources: nextInherited.resources }),
                    rotate: nextInherited.rotate
                });
                return 1;
            }
            const countValue = dictionary.entries.get("Count");
            const count = countValue === undefined ? undefined : this.resolve(countValue);
            if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
                throw new Error("/Count inválido en nodo /Pages " + key);
            }
            const kidsValue = dictionary.entries.get("Kids");
            const kids = kidsValue === undefined ? undefined : this.resolve(kidsValue);
            if (!Array.isArray(kids))
                throw new Error("/Kids debe ser un array en nodo /Pages " + key);
            let actualCount = 0;
            for (const child of kids) {
                if (child === null || typeof child !== "object" || Array.isArray(child) ||
                    !("type" in child) || child.type !== "reference") {
                    throw new Error("Cada elemento de /Kids debe ser una referencia indirecta");
                }
                actualCount += visit(child, reference, nextInherited, depth + 1);
            }
            if (actualCount !== count) {
                throw new Error("/Count no coincide con las páginas descendientes del nodo " + key +
                    ": declarado " + count + ", encontrado " + actualCount);
            }
            return actualCount;
        };
        visit(pagesRoot, undefined, { rotate: 0 }, 0);
        return result;
    }
    /**
     * Recupera los streams de contenido de una página en el orden PDF definido.
     * Cada stream se decodifica por separado y el presupuesto limita la suma de bytes.
     */
    getPageContentStreams(page, maxDecodedBytes = 256 * 1024 * 1024) {
        if (!Number.isSafeInteger(maxDecodedBytes) || maxDecodedBytes < 1) {
            throw new RangeError("El límite de contenido de página debe ser un entero positivo");
        }
        if (page === null || typeof page !== "object" || !Number.isSafeInteger(page.object) ||
            page.object < 1 || !Number.isSafeInteger(page.generation) || page.generation < 0 ||
            page.dictionary === undefined || page.dictionary.type !== "dictionary") {
            throw new TypeError("Se requiere una página PDF válida obtenida del lector");
        }
        const type = page.dictionary.entries.get("Type");
        if (type === undefined || type === null || typeof type !== "object" ||
            Array.isArray(type) || !("type" in type) || type.type !== "name" || type.value !== "Page") {
            throw new Error("El objeto proporcionado no es un diccionario /Type /Page");
        }
        const contents = page.dictionary.entries.get("Contents");
        if (contents === undefined)
            return [];
        let items;
        if (contents !== null && typeof contents === "object" && !Array.isArray(contents) &&
            "type" in contents && contents.type === "reference") {
            const target = this.getObject(contents).value;
            if (target !== null && typeof target === "object" && !Array.isArray(target) &&
                "type" in target && target.type === "stream") {
                items = [contents];
            }
            else if (Array.isArray(target)) {
                items = target;
            }
            else {
                throw new Error("/Contents indirecto debe apuntar a un stream o a un array de referencias");
            }
        }
        else if (Array.isArray(contents)) {
            items = contents;
        }
        else {
            throw new Error("/Contents debe ser una referencia a stream o un array de referencias");
        }
        const output = [];
        let total = 0;
        for (const item of items) {
            if (item === null || typeof item !== "object" || Array.isArray(item) ||
                !("type" in item) || item.type !== "reference") {
                throw new Error("Cada elemento de /Contents debe ser una referencia indirecta a stream");
            }
            const remaining = Math.max(1, maxDecodedBytes - total);
            const decoded = this.getStream(item, remaining);
            total += decoded.length;
            if (total > maxDecodedBytes) {
                throw new Error("El contenido decodificado de la página supera el límite configurado");
            }
            output.push(decoded);
        }
        return output;
    }
    /**
     * Interpreta la secuencia léxica de operadores y operandos de las páginas.
     * No ejecuta operadores gráficos ni decodifica todavía cadenas mediante fuentes.
     */
    getPageContentOperations(page, options = {}) {
        const maxDecodedBytes = options.maxDecodedBytes ?? 256 * 1024 * 1024;
        const streams = this.getPageContentStreams(page, maxDecodedBytes);
        const output = [];
        const maxOperations = options.maxOperations ?? 1_000_000;
        const maxOperands = options.maxOperands ?? 10_000;
        if (!Number.isSafeInteger(maxOperations) || maxOperations < 1 ||
            !Number.isSafeInteger(maxOperands) || maxOperands < 1) {
            throw new RangeError("Los límites del parser de contenido deben ser enteros positivos");
        }
        for (let streamIndex = 0; streamIndex < streams.length; streamIndex++) {
            const operations = (0, pdf_content_js_1.parsePdfContentStream)(streams[streamIndex], {
                maxOperations: Math.max(1, maxOperations - output.length),
                maxOperands
            });
            for (const operation of operations) {
                output.push({ streamIndex, operator: operation.operator, operands: [...operation.operands] });
            }
            if (output.length > maxOperations) {
                throw new Error("La página supera el límite de operaciones configurado");
            }
        }
        return output;
    }
    /** Decodifica fuentes simples cuando declaran explícitamente WinAnsi o MacRoman. */
    getSimpleFontUnicode(page, fontResourceName, bytes) {
        if (page.resources === undefined)
            return undefined;
        const asDictionary = (value, label) => {
            const resolved = this.resolve(value);
            if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved) ||
                !("type" in resolved) || resolved.type !== "dictionary") {
                throw new Error(label + " debe resolver a un diccionario PDF");
            }
            return resolved;
        };
        const resources = asDictionary(page.resources, "/Resources");
        const fontValue = resources.entries.get("Font");
        if (fontValue === undefined)
            return undefined;
        const fonts = asDictionary(fontValue, "/Resources /Font");
        const fontValueEntry = fonts.entries.get(fontResourceName);
        if (fontValueEntry === undefined)
            throw new Error("No existe el recurso de fuente /" + fontResourceName);
        const font = asDictionary(fontValueEntry, "La fuente /" + fontResourceName);
        const subtype = font.entries.get("Subtype");
        if (subtype === undefined || subtype === null || typeof subtype !== "object" ||
            !("type" in subtype) || subtype.type !== "name" ||
            !["Type1", "MMType1", "TrueType", "Type3"].includes(subtype.value))
            return undefined;
        const encodingValue = font.entries.get("Encoding");
        let baseEncoding = "StandardEncoding";
        let differences;
        if (encodingValue !== undefined) {
            const encoding = this.resolve(encodingValue);
            if (encoding !== null && typeof encoding === "object" && !Array.isArray(encoding) &&
                "type" in encoding && encoding.type === "name") {
                baseEncoding = encoding.value;
            }
            else if (encoding !== null && typeof encoding === "object" && !Array.isArray(encoding) &&
                "type" in encoding && encoding.type === "dictionary") {
                const baseValue = encoding.entries.get("BaseEncoding");
                if (baseValue !== undefined) {
                    const resolvedBase = this.resolve(baseValue);
                    if (resolvedBase !== null && typeof resolvedBase === "object" && "type" in resolvedBase &&
                        resolvedBase.type === "name")
                        baseEncoding = resolvedBase.value;
                }
                const differencesValue = encoding.entries.get("Differences");
                if (differencesValue !== undefined) {
                    const resolvedDifferences = this.resolve(differencesValue);
                    if (!Array.isArray(resolvedDifferences))
                        throw new Error("/Encoding /Differences debe ser un array");
                    differences = resolvedDifferences;
                }
            }
            else {
                throw new Error("/Encoding de la fuente simple debe ser un nombre o diccionario");
            }
        }
        const label = baseEncoding === "WinAnsiEncoding" ? "windows-1252" :
            baseEncoding === "MacRomanEncoding" ? "macintosh" : undefined;
        const standard = baseEncoding === "StandardEncoding";
        if (label === undefined && !standard)
            return undefined;
        let unicode;
        if (standard) {
            unicode = Array.from(bytes, byte => standardEncodingCharacter(byte) ?? "").join("");
        }
        else {
            const decoded = Array.from(new TextDecoder(label).decode(bytes));
            if (label === "windows-1252") {
                // Node's WHATWG TextDecoder may expose 0x80..0x9F as C1 controls
                // on builds without the Windows-1252 index. PDF WinAnsi requires
                // the Adobe/Windows punctuation mappings in this range.
                const winAnsiHigh = [
                    "€", undefined, "‚", "ƒ", "„", "…", "†", "‡",
                    "ˆ", "‰", "Š", "‹", "Œ", undefined, "Ž", undefined,
                    undefined, "‘", "’", "“", "”", "•", "–", "—",
                    "˜", "™", "š", "›", "œ", undefined, "ž", "Ÿ"
                ];
                for (let index = 0; index < bytes.length; index++) {
                    const byte = bytes[index];
                    if (byte >= 0x80 && byte <= 0x9f) {
                        const mapped = winAnsiHigh[byte - 0x80];
                        if (mapped === undefined)
                            return undefined;
                        decoded[index] = mapped;
                    }
                }
            }
            unicode = decoded.join("");
        }
        if (differences === undefined)
            return standard && Array.from(bytes, standardEncodingCharacter).some(character => character === undefined) ? undefined : unicode;
        const overrides = new Map();
        let code = -1;
        for (const entry of differences) {
            if (typeof entry === "number") {
                if (!Number.isInteger(entry) || entry < 0 || entry > 255)
                    throw new Error("/Differences contiene un código fuera de 0..255");
                code = entry;
            }
            else if (entry !== null && typeof entry === "object" && !Array.isArray(entry) &&
                "type" in entry && entry.type === "name") {
                if (code < 0 || code > 255)
                    throw new Error("/Differences requiere un código inicial antes de los nombres");
                const mapped = pdfGlyphNameToUnicode(entry.value);
                if (mapped === undefined)
                    return undefined;
                overrides.set(code++, mapped);
            }
            else {
                throw new Error("/Differences solo admite enteros y nombres PDF");
            }
        }
        if (overrides.size === 0)
            return standard && Array.from(bytes, standardEncodingCharacter).some(character => character === undefined) ? undefined : unicode;
        // /Differences maps character codes (byte values), not text positions.
        // Decode the original byte sequence so sparse/high codes override the right glyph.
        const baseCharacters = Array.from(unicode);
        const characters = Array.from(bytes, (byte, index) => overrides.get(byte) ?? baseCharacters[index] ?? "");
        if (characters.some(character => character.length === 0))
            return undefined;
        return characters.join("");
    }
    /** Decodifica los bytes de una fuente Type0 a CIDs sin inferir Unicode. */
    getFontCidCodes(page, fontResourceName, bytes) {
        if (page.resources === undefined)
            return undefined;
        const asDictionary = (value, label) => {
            const resolved = this.resolve(value);
            if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved) ||
                !("type" in resolved) || resolved.type !== "dictionary") {
                throw new Error(label + " debe resolver a un diccionario PDF");
            }
            return resolved;
        };
        const resources = asDictionary(page.resources, "/Resources");
        const fontValue = resources.entries.get("Font");
        if (fontValue === undefined)
            return undefined;
        const fonts = asDictionary(fontValue, "/Resources /Font");
        const fontValueEntry = fonts.entries.get(fontResourceName);
        if (fontValueEntry === undefined) {
            throw new Error("No existe el recurso de fuente /" + fontResourceName + " en /Resources /Font");
        }
        const font = asDictionary(fontValueEntry, "La fuente /" + fontResourceName);
        const subtype = font.entries.get("Subtype");
        if (subtype === null || typeof subtype !== "object" || Array.isArray(subtype) ||
            !("type" in subtype) || subtype.type !== "name" || subtype.value !== "Type0") {
            return undefined;
        }
        const encodingValue = font.entries.get("Encoding");
        if (encodingValue === undefined) {
            throw new Error("La fuente Type0 /" + fontResourceName + " debe declarar /Encoding");
        }
        if (encodingValue !== null && typeof encodingValue === "object" &&
            !Array.isArray(encodingValue) && "type" in encodingValue &&
            encodingValue.type === "reference") {
            this.getRawStream(encodingValue);
        }
        else if (encodingValue === null || typeof encodingValue !== "object" ||
            Array.isArray(encodingValue) || !("type" in encodingValue) ||
            encodingValue.type !== "name" || encodingValue.value.length === 0) {
            throw new Error("/Encoding de la fuente Type0 /" + fontResourceName + " debe ser un nombre o una referencia a CMap stream");
        }
        const descendantsValue = font.entries.get("DescendantFonts");
        if (descendantsValue === undefined) {
            throw new Error("La fuente Type0 /" + fontResourceName + " debe declarar /DescendantFonts");
        }
        const descendants = this.resolve(descendantsValue);
        if (!Array.isArray(descendants) || descendants.length !== 1) {
            throw new Error("/DescendantFonts de la fuente Type0 /" + fontResourceName + " debe contener exactamente una fuente CID");
        }
        const descendant = asDictionary(descendants[0], "/DescendantFonts de la fuente Type0 /" + fontResourceName);
        const descendantType = descendant.entries.get("Type");
        if (descendantType === null || typeof descendantType !== "object" ||
            Array.isArray(descendantType) || !("type" in descendantType) ||
            descendantType.type !== "name" || descendantType.value !== "Font") {
            throw new Error("La fuente CID descendiente debe declarar /Type /Font");
        }
        const descendantSubtype = descendant.entries.get("Subtype");
        if (descendantSubtype === null || typeof descendantSubtype !== "object" ||
            Array.isArray(descendantSubtype) || !("type" in descendantSubtype) ||
            descendantSubtype.type !== "name" ||
            (descendantSubtype.value !== "CIDFontType0" && descendantSubtype.value !== "CIDFontType2")) {
            throw new Error("La fuente descendiente Type0 debe ser /CIDFontType0 o /CIDFontType2");
        }
        if (this.validateFontStructures) {
            const cidToGidMap = descendant.entries.get("CIDToGIDMap");
            if (descendantSubtype.value === "CIDFontType0" && cidToGidMap !== undefined) {
                throw new Error("/CIDToGIDMap solo es válido para /CIDFontType2");
            }
            if (descendantSubtype.value === "CIDFontType2" && cidToGidMap !== undefined) {
                if (cidToGidMap !== null && typeof cidToGidMap === "object" &&
                    !Array.isArray(cidToGidMap) && "type" in cidToGidMap && cidToGidMap.type === "name") {
                    if (cidToGidMap.value !== "Identity") {
                        throw new Error("/CIDToGIDMap debe ser /Identity o una referencia a stream");
                    }
                }
                else if (cidToGidMap !== null && typeof cidToGidMap === "object" &&
                    !Array.isArray(cidToGidMap) && "type" in cidToGidMap && cidToGidMap.type === "reference") {
                    const resolvedMap = this.resolve(cidToGidMap);
                    if (resolvedMap !== null && typeof resolvedMap === "object" && !Array.isArray(resolvedMap) &&
                        "type" in resolvedMap && resolvedMap.type === "name") {
                        if (resolvedMap.value !== "Identity") {
                            throw new Error("/CIDToGIDMap indirecto solo admite /Identity");
                        }
                    }
                    else {
                        const mapBytes = this.getStream(cidToGidMap, 16 * 1024 * 1024);
                        if (mapBytes.length === 0 || mapBytes.length % 2 !== 0) {
                            throw new Error("El stream /CIDToGIDMap debe contener pares de bytes GID y no estar vacío");
                        }
                    }
                }
                else {
                    throw new Error("/CIDToGIDMap debe ser /Identity o una referencia a stream");
                }
            }
            const descendantBaseFont = descendant.entries.get("BaseFont");
            if (descendantBaseFont === undefined || descendantBaseFont === null ||
                typeof descendantBaseFont !== "object" || Array.isArray(descendantBaseFont) ||
                !("type" in descendantBaseFont) || descendantBaseFont.type !== "name" ||
                descendantBaseFont.value.length === 0) {
                throw new Error("La fuente CID descendiente debe declarar un /BaseFont no vacío");
            }
            const cidSystemInfoValue = descendant.entries.get("CIDSystemInfo");
            if (cidSystemInfoValue === undefined) {
                throw new Error("La fuente CID descendiente debe declarar /CIDSystemInfo");
            }
            const cidSystemInfo = asDictionary(cidSystemInfoValue, "Fuente CID /CIDSystemInfo");
            for (const key of ["Registry", "Ordering"]) {
                const value = cidSystemInfo.entries.get(key);
                const resolved = value === undefined ? undefined : this.resolve(value);
                if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved) ||
                    !("type" in resolved) || resolved.type !== "string" || resolved.bytes.length === 0) {
                    throw new Error("Fuente CID /CIDSystemInfo /" + key + " debe ser una cadena no vacía");
                }
            }
            const supplementValue = cidSystemInfo.entries.get("Supplement");
            const supplement = supplementValue === undefined ? undefined : this.resolve(supplementValue);
            if (typeof supplement !== "number" || !Number.isSafeInteger(supplement) || supplement < 0) {
                throw new Error("Fuente CID /CIDSystemInfo /Supplement debe ser un entero no negativo");
            }
            const descriptorValue = descendant.entries.get("FontDescriptor");
            if (descriptorValue === undefined) {
                throw new Error("La fuente CID descendiente debe declarar /FontDescriptor");
            }
            const descriptor = asDictionary(descriptorValue, "Fuente CID /FontDescriptor");
            const descriptorType = descriptor.entries.get("Type");
            if (descriptorType === null || typeof descriptorType !== "object" ||
                Array.isArray(descriptorType) || !("type" in descriptorType) ||
                descriptorType.type !== "name" || descriptorType.value !== "FontDescriptor") {
                throw new Error("El descriptor CID debe declarar /Type /FontDescriptor");
            }
            const descriptorName = descriptor.entries.get("FontName");
            if (descriptorName === null || typeof descriptorName !== "object" ||
                Array.isArray(descriptorName) || !("type" in descriptorName) ||
                descriptorName.type !== "name" || descriptorName.value.length === 0) {
                throw new Error("El descriptor CID debe declarar /FontName como nombre PDF no vacío");
            }
            const flags = descriptor.entries.get("Flags");
            if (typeof flags !== "number" || !Number.isSafeInteger(flags) || flags < 0) {
                throw new Error("El descriptor CID /Flags debe ser un entero no negativo");
            }
            const fontBBoxValue = descriptor.entries.get("FontBBox");
            const fontBBox = fontBBoxValue === undefined ? undefined : this.resolve(fontBBoxValue);
            if (!Array.isArray(fontBBox) || fontBBox.length !== 4 ||
                fontBBox.some(value => typeof value !== "number" || !Number.isFinite(value)) ||
                fontBBox[0] > fontBBox[2] ||
                fontBBox[1] > fontBBox[3]) {
                throw new Error("El descriptor CID /FontBBox debe contener cuatro números finitos en orden");
            }
            for (const key of ["ItalicAngle", "Ascent", "Descent", "StemV"]) {
                const value = descriptor.entries.get(key);
                if (typeof value !== "number" || !Number.isFinite(value) ||
                    (key === "StemV" && value < 0)) {
                    throw new Error("El descriptor CID /" + key + " debe ser un número finito válido");
                }
            }
            const embeddedFontKeys = ["FontFile", "FontFile2", "FontFile3"];
            const embeddedFontEntries = embeddedFontKeys.filter(key => descriptor.entries.has(key));
            if (embeddedFontEntries.length > 1) {
                throw new Error("El descriptor CID no puede declarar más de un stream FontFile");
            }
            for (const key of embeddedFontEntries) {
                if (key === "FontFile") {
                    throw new Error("/FontFile no es válido para un descriptor de fuente CID");
                }
                if (key === "FontFile2" && descendantSubtype.value !== "CIDFontType2") {
                    throw new Error("/FontFile2 solo es válido para /CIDFontType2");
                }
                const value = descriptor.entries.get(key);
                if (value === null || typeof value !== "object" || Array.isArray(value) ||
                    !("type" in value) || value.type !== "reference") {
                    throw new Error("El descriptor CID /" + key + " debe ser una referencia a stream");
                }
                if (key === "FontFile2") {
                    const fontProgram = this.getStream(value, 64 * 1024 * 1024);
                    validateSfntFontProgram(fontProgram, "El programa /FontFile2", false);
                }
                else {
                    const embeddedStream = this.getRawStream(value);
                    const fontFileSubtype = embeddedStream.dictionary.entries.get("Subtype");
                    if (fontFileSubtype === null || typeof fontFileSubtype !== "object" ||
                        Array.isArray(fontFileSubtype) || !("type" in fontFileSubtype) ||
                        fontFileSubtype.type !== "name" ||
                        !["Type1C", "CIDFontType0C", "OpenType"].includes(fontFileSubtype.value)) {
                        throw new Error("El stream /FontFile3 debe declarar un /Subtype de fuente compacto válido");
                    }
                    if (fontFileSubtype.value === "OpenType") {
                        const fontProgram = this.getStream(value, 64 * 1024 * 1024);
                        validateSfntFontProgram(fontProgram, "El programa OpenType /FontFile3", true);
                    }
                    else {
                        if (descendantSubtype.value !== "CIDFontType0") {
                            throw new Error("/FontFile3 /" + fontFileSubtype.value + " solo es válido para /CIDFontType0");
                        }
                        const fontProgram = this.getStream(value, 64 * 1024 * 1024);
                        validateCffFontProgram(fontProgram, "El programa CFF /FontFile3");
                    }
                }
            }
        }
        const encoding = font.entries.get("Encoding");
        if (encoding === null || typeof encoding !== "object" || Array.isArray(encoding) ||
            !("type" in encoding)) {
            throw new Error("La fuente Type0 /" + fontResourceName + " requiere un /Encoding válido");
        }
        if (encoding.type === "name") {
            if (encoding.value !== "Identity-H" && encoding.value !== "Identity-V") {
                throw new Error("CMap predefinido /" + encoding.value + " no soportado todavía; no se inferirán CIDs");
            }
            if (bytes.length % 2 !== 0) {
                throw new Error("La codificación /" + encoding.value + " requiere una cantidad par de bytes por código CID");
            }
            const cids = [];
            for (let offset = 0; offset < bytes.length; offset += 2) {
                cids.push(bytes.readUInt16BE(offset));
            }
            return cids;
        }
        if (encoding.type !== "reference") {
            throw new Error("/Encoding Type0 debe ser un nombre o una referencia a CMap stream");
        }
        const reference = encoding;
        return this.readCidEncodingCMap(reference, new Set()).decode(bytes);
    }
    /** CMap CID Identity-H/Identity-V: códigos de 16 bits asignados al mismo CID. */
    createIdentityCidCMap() {
        if (this.identityCidEncodingCache !== undefined)
            return this.identityCidEncodingCache;
        const mappings = new Map();
        for (let cid = 0; cid <= 0xffff; cid++)
            mappings.set(cid.toString(16).padStart(4, "0").toUpperCase(), cid);
        this.identityCidEncodingCache = {
            mappings,
            codeSpaceRanges: [{ start: "0000", end: "FFFF" }],
            decode(data) {
                if (!Buffer.isBuffer(data))
                    throw new TypeError("Los códigos CID deben ser un Buffer");
                if (data.length % 2 !== 0)
                    throw new Error("Identity-H/V requiere una cantidad par de bytes");
                const result = [];
                for (let offset = 0; offset < data.length; offset += 2)
                    result.push(data.readUInt16BE(offset));
                return result;
            }
        };
        return this.identityCidEncodingCache;
    }
    /** Resuelve CMaps predefinidos Identity y /UseCMap con caché, ciclos y profundidad acotada. */
    readCidEncodingCMap(reference, visiting) {
        const cacheKey = reference.object + ":" + reference.generation;
        const cached = this.cidEncodingCache.get(cacheKey);
        if (cached)
            return cached;
        if (visiting.has(cacheKey))
            throw new Error("Cadena circular de /UseCMap en " + cacheKey);
        if (visiting.size >= 32)
            throw new Error("La cadena /UseCMap supera 32 niveles");
        visiting.add(cacheKey);
        try {
            const stream = this.getRawStream(reference);
            const baseValue = stream.dictionary.entries.get("UseCMap");
            const data = this.getStream(reference, 16 * 1024 * 1024);
            const source = data.toString("latin1");
            const contentBase = source.match(/\/(Identity-[HV])\s+usecmap\b/i)?.[1];
            let baseCMap;
            if (baseValue !== undefined) {
                if (baseValue !== null && typeof baseValue === "object" && !Array.isArray(baseValue) &&
                    "type" in baseValue && baseValue.type === "reference") {
                    baseCMap = this.readCidEncodingCMap(baseValue, visiting);
                }
                else if (baseValue !== null && typeof baseValue === "object" && !Array.isArray(baseValue) &&
                    "type" in baseValue && baseValue.type === "name" &&
                    (baseValue.value === "Identity-H" || baseValue.value === "Identity-V")) {
                    baseCMap = this.createIdentityCidCMap();
                }
                else {
                    throw new Error("/UseCMap CID solo admite streams indirectos o /Identity-H y /Identity-V; otros nombres predefinidos no están soportados");
                }
            }
            if (contentBase !== undefined) {
                if (baseCMap !== undefined)
                    throw new Error("El CMap CID declara /UseCMap tanto en el stream como en su contenido");
                baseCMap = this.createIdentityCidCMap();
            }
            const cmap = (0, pdf_cmap_js_1.parsePdfCidCMap)(data, {
                maxInputBytes: 16 * 1024 * 1024,
                maxEntries: 1_000_000,
                ...(baseCMap === undefined ? {} : { baseCMap })
            });
            this.cidEncodingCache.set(cacheKey, cmap);
            return cmap;
        }
        finally {
            visiting.delete(cacheKey);
        }
    }
    /** Resuelve y cachea el mapa /ToUnicode de un recurso de fuente de página. */
    getFontToUnicodeCMap(page, fontResourceName) {
        if (page.resources === undefined)
            return undefined;
        const asDictionary = (value, label) => {
            const resolved = this.resolve(value);
            if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved) ||
                !("type" in resolved) || resolved.type !== "dictionary") {
                throw new Error(label + " debe resolver a un diccionario PDF");
            }
            return resolved;
        };
        const resources = asDictionary(page.resources, "/Resources");
        const fontValue = resources.entries.get("Font");
        if (fontValue === undefined)
            return undefined;
        const fonts = asDictionary(fontValue, "/Resources /Font");
        const fontValueEntry = fonts.entries.get(fontResourceName);
        if (fontValueEntry === undefined) {
            throw new Error("No existe el recurso de fuente /" + fontResourceName + " en /Resources /Font");
        }
        const font = asDictionary(fontValueEntry, "La fuente /" + fontResourceName);
        const subtype = font.entries.get("Subtype");
        if (subtype === undefined || subtype === null || typeof subtype !== "object" ||
            Array.isArray(subtype) || !("type" in subtype) || subtype.type !== "name") {
            throw new Error("La fuente /" + fontResourceName + " debe declarar un /Subtype válido");
        }
        const toUnicode = font.entries.get("ToUnicode");
        if (toUnicode === undefined)
            return undefined;
        if (toUnicode === null || typeof toUnicode !== "object" || Array.isArray(toUnicode) ||
            !("type" in toUnicode) || toUnicode.type !== "reference") {
            throw new Error("/ToUnicode de la fuente /" + fontResourceName + " debe ser una referencia a stream");
        }
        return this.readToUnicodeCMap(toUnicode, new Set());
    }
    /** Resuelve /UseCMap de streams indirectos, con detección de ciclos y caché. */
    readToUnicodeCMap(reference, visiting) {
        const cacheKey = reference.object + ":" + reference.generation;
        const cached = this.toUnicodeCache.get(cacheKey);
        if (cached)
            return cached;
        if (visiting.has(cacheKey))
            throw new Error("Cadena circular de /UseCMap en " + cacheKey);
        if (visiting.size >= 32)
            throw new Error("La cadena /UseCMap supera 32 niveles");
        visiting.add(cacheKey);
        try {
            const stream = this.getRawStream(reference);
            const baseValue = stream.dictionary.entries.get("UseCMap");
            let baseCMap;
            if (baseValue !== undefined) {
                if (baseValue === null || typeof baseValue !== "object" || Array.isArray(baseValue) ||
                    !("type" in baseValue) || baseValue.type !== "reference") {
                    throw new Error("/UseCMap debe ser una referencia a stream CMap; los CMaps predefinidos por nombre aún no están soportados");
                }
                baseCMap = this.readToUnicodeCMap(baseValue, visiting);
            }
            const bytes = this.getStream(reference, 16 * 1024 * 1024);
            const cmap = (0, pdf_cmap_js_1.parsePdfToUnicodeCMap)(bytes, {
                maxInputBytes: 16 * 1024 * 1024,
                maxEntries: 1_000_000,
                ...(baseCMap === undefined ? {} : { baseCMap })
            });
            this.toUnicodeCache.set(cacheKey, cmap);
            return cmap;
        }
        finally {
            visiting.delete(cacheKey);
        }
    }
    /**
     * Extrae las cadenas de los operadores de texto y conserva sus bytes originales.
     * Si el recurso de fuente activo tiene /ToUnicode, también devuelve el texto Unicode
     * decodificado; nunca adivina una codificación cuando ese mapa no existe.
     */
    getPageTextRuns(page, options = {}) {
        const maxDecodedBytes = options.maxDecodedBytes ?? 256 * 1024 * 1024;
        const maxOperations = options.maxOperations ?? 1_000_000;
        const maxOperands = options.maxOperands ?? 10_000;
        const maxFormDepth = options.maxFormDepth ?? 32;
        if (!Number.isSafeInteger(maxDecodedBytes) || maxDecodedBytes < 1 ||
            !Number.isSafeInteger(maxOperations) || maxOperations < 1 ||
            !Number.isSafeInteger(maxOperands) || maxOperands < 1 ||
            !Number.isSafeInteger(maxFormDepth) || maxFormDepth < 0 || maxFormDepth > 100) {
            throw new RangeError("Los límites de extracción de texto PDF deben ser enteros positivos y maxFormDepth no puede superar 100");
        }
        const pageStreams = this.getPageContentStreams(page, maxDecodedBytes);
        const operations = [];
        for (let streamIndex = 0; streamIndex < pageStreams.length; streamIndex++) {
            const parsed = (0, pdf_content_js_1.parsePdfContentStream)(pageStreams[streamIndex], {
                maxOperations: Math.max(1, maxOperations - operations.length),
                maxOperands
            });
            for (const operation of parsed) {
                operations.push({ streamIndex, operator: operation.operator, operands: [...operation.operands] });
            }
            if (operations.length > maxOperations) {
                throw new Error("La página supera el límite de operaciones configurado");
            }
        }
        const output = [];
        let operationCount = operations.length;
        let nextStreamIndex = operations.reduce((maximum, operation) => Math.max(maximum, operation.streamIndex + 1), 0);
        let decodedFormBytes = pageStreams.reduce((total, stream) => total + stream.length, 0);
        const activeForms = new Set();
        const asDictionary = (value, label) => {
            const resolved = this.resolve(value);
            if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved) ||
                !("type" in resolved) || resolved.type !== "dictionary") {
                throw new Error(label + " debe resolver a un diccionario PDF");
            }
            return resolved;
        };
        const processOperations = (items, resources, initialFont, depth, streamBase) => {
            let activeFont = initialFont;
            let inTextObject = false;
            const fontStack = [];
            const resourcePage = resources === undefined
                ? page
                : { ...page, resources };
            for (const operation of items) {
                if (operation.operator === "BT") {
                    if (operation.operands.length !== 0)
                        throw new Error("El operador BT no admite operandos");
                    if (inTextObject)
                        throw new Error("No se permite anidar operadores BT");
                    inTextObject = true;
                    continue;
                }
                if (operation.operator === "ET") {
                    if (operation.operands.length !== 0)
                        throw new Error("El operador ET no admite operandos");
                    if (!inTextObject)
                        throw new Error("El operador ET no tiene un BT correspondiente");
                    inTextObject = false;
                    continue;
                }
                if (operation.operator === "q") {
                    if (inTextObject)
                        throw new Error("El operador q no está permitido dentro de un objeto de texto BT/ET");
                    if (operation.operands.length !== 0)
                        throw new Error("El operador q no admite operandos");
                    fontStack.push(activeFont);
                    continue;
                }
                if (operation.operator === "Q") {
                    if (inTextObject)
                        throw new Error("El operador Q no está permitido dentro de un objeto de texto BT/ET");
                    if (operation.operands.length !== 0)
                        throw new Error("El operador Q no admite operandos");
                    if (fontStack.length === 0)
                        throw new Error("El operador Q no tiene un q correspondiente en el mismo content stream");
                    activeFont = fontStack.pop();
                    continue;
                }
                if (operation.operator === "Tf") {
                    if (!inTextObject)
                        throw new Error("El operador Tf debe aparecer dentro de un objeto de texto BT/ET");
                    const fontName = operation.operands[0];
                    if (operation.operands.length !== 2 || fontName === null || typeof fontName !== "object" ||
                        Array.isArray(fontName) || !("type" in fontName) || fontName.type !== "name" ||
                        typeof operation.operands[1] !== "number" || !Number.isFinite(operation.operands[1])) {
                        throw new Error("El operador Tf requiere un nombre de recurso y un tamaño de fuente numérico");
                    }
                    activeFont = fontName.value;
                    continue;
                }
                if (operation.operator === "Do") {
                    if (inTextObject)
                        throw new Error("El operador Do no está permitido dentro de un objeto de texto BT/ET");
                    if (operation.operands.length !== 1 || operation.operands[0] === null ||
                        typeof operation.operands[0] !== "object" || Array.isArray(operation.operands[0]) ||
                        !("type" in operation.operands[0]) || operation.operands[0].type !== "name") {
                        throw new Error("El operador Do requiere exactamente un nombre de recurso XObject");
                    }
                    if (resources === undefined)
                        throw new Error("El operador Do no puede resolverse sin /Resources");
                    const resourceDictionary = asDictionary(resources, "/Resources");
                    const xObjectValue = resourceDictionary.entries.get("XObject");
                    if (xObjectValue === undefined)
                        throw new Error("El operador Do requiere /Resources /XObject");
                    const xObjects = asDictionary(xObjectValue, "/Resources /XObject");
                    const entry = xObjects.entries.get(operation.operands[0].value);
                    if (entry === undefined || entry === null || typeof entry !== "object" ||
                        Array.isArray(entry) || !("type" in entry) || entry.type !== "reference") {
                        throw new Error("El recurso XObject invocado por Do debe ser una referencia indirecta");
                    }
                    const reference = entry;
                    const key = reference.object + ":" + reference.generation;
                    const stream = this.getRawStream(reference);
                    const subtype = stream.dictionary.entries.get("Subtype");
                    if (subtype === null || typeof subtype !== "object" || Array.isArray(subtype) ||
                        !("type" in subtype) || subtype.type !== "name") {
                        throw new Error("El XObject invocado por Do no declara /Subtype");
                    }
                    if (subtype.value === "Image")
                        continue;
                    if (subtype.value !== "Form")
                        continue;
                    if (depth >= maxFormDepth)
                        throw new Error("La anidación de Form XObjects supera el límite configurado");
                    if (activeForms.has(key))
                        throw new Error("Referencia circular entre Form XObjects: " + key);
                    const formResourcesValue = stream.dictionary.entries.get("Resources");
                    const formResources = formResourcesValue === undefined
                        ? resources
                        : asDictionary(formResourcesValue, "Form XObject /Resources");
                    const remaining = maxDecodedBytes - decodedFormBytes;
                    if (remaining < 1)
                        throw new Error("Los Form XObjects superan el presupuesto de bytes decodificados");
                    const data = this.getStream(reference, remaining);
                    decodedFormBytes += data.length;
                    const parsed = (0, pdf_content_js_1.parsePdfContentStream)(data, {
                        maxOperations: Math.max(1, maxOperations - operationCount),
                        maxOperands
                    });
                    operationCount += parsed.length;
                    if (operationCount > maxOperations) {
                        throw new Error("El documento supera el límite de operaciones de contenido configurado");
                    }
                    const formStreamIndex = nextStreamIndex++;
                    activeForms.add(key);
                    try {
                        processOperations(parsed.map(operation => ({ streamIndex: 0, operator: operation.operator, operands: [...operation.operands] })), formResources, activeFont, depth + 1, formStreamIndex);
                    }
                    finally {
                        activeForms.delete(key);
                    }
                    continue;
                }
                if (operation.operator !== "Tj" && operation.operator !== "TJ" &&
                    operation.operator !== "'" && operation.operator !== "\"")
                    continue;
                let strings;
                if (operation.operator === "Tj" || operation.operator === "'") {
                    if (operation.operands.length !== 1) {
                        throw new Error("El operador " + operation.operator + " requiere exactamente una cadena PDF");
                    }
                    strings = operation.operands;
                }
                else if (operation.operator === "\"") {
                    if (operation.operands.length !== 3 ||
                        typeof operation.operands[0] !== "number" || typeof operation.operands[1] !== "number") {
                        throw new Error("El operador de texto de comillas dobles requiere dos números y una cadena PDF");
                    }
                    strings = [operation.operands[2]];
                }
                else {
                    if (operation.operands.length !== 1 || !Array.isArray(operation.operands[0])) {
                        throw new Error("El operador TJ requiere exactamente un array PDF");
                    }
                    strings = operation.operands[0];
                }
                if (!inTextObject) {
                    throw new Error("El operador " + operation.operator + " debe aparecer dentro de un objeto de texto BT/ET");
                }
                for (let partIndex = 0; partIndex < strings.length; partIndex++) {
                    const value = strings[partIndex];
                    if (value !== null && typeof value === "object" && !Array.isArray(value) &&
                        "type" in value && value.type === "string") {
                        const bytes = Buffer.from(value.bytes);
                        const cmap = activeFont === undefined ? undefined : this.getFontToUnicodeCMap(resourcePage, activeFont);
                        const cidCodes = activeFont === undefined
                            ? undefined : this.getFontCidCodes(resourcePage, activeFont, bytes);
                        const simpleUnicode = cmap === undefined && cidCodes === undefined && activeFont !== undefined
                            ? this.getSimpleFontUnicode(resourcePage, activeFont, bytes) : undefined;
                        output.push({
                            operator: operation.operator,
                            streamIndex: streamBase + operation.streamIndex,
                            partIndex,
                            bytes,
                            ...(activeFont === undefined ? {} : { fontResourceName: activeFont }),
                            ...(cidCodes === undefined ? {} : { cidCodes }),
                            ...(cmap !== undefined ? { unicode: cmap.decode(bytes) } :
                                simpleUnicode === undefined ? {} : { unicode: simpleUnicode })
                        });
                    }
                    else if (operation.operator === "TJ" && typeof value === "number") {
                        continue;
                    }
                    else {
                        throw new Error("Operador de texto " + operation.operator + " contiene un operando que no es cadena PDF");
                    }
                }
            }
            if (inTextObject)
                throw new Error("El content stream termina sin cerrar el objeto de texto con ET");
        };
        processOperations(operations, page.resources, undefined, 0, 0);
        return output;
    }
    getRootObject() {
        const root = this.xref.trailer.entries.get("Root");
        if (root === undefined || root === null || typeof root !== "object" ||
            Array.isArray(root) || !("type" in root) || root.type !== "reference") {
            throw new Error("El trailer PDF no contiene una referencia /Root válida");
        }
        return this.getObject(root);
    }
}
exports.PdfClassicReader = PdfClassicReader;
