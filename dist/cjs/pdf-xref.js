"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findPdfStartXref = findPdfStartXref;
exports.parseClassicPdfXref = parseClassicPdfXref;
exports.readClassicPdfXref = readClassicPdfXref;
exports.parsePdfXrefStream = parsePdfXrefStream;
exports.readPdfXref = readPdfXref;
const node_zlib_1 = require("node:zlib");
const pdf_reader_js_1 = require("./pdf-reader.js");
function fail(message, offset) {
    throw new Error(`Tabla xref PDF inválida${offset === undefined ? "" : ` en byte ${offset}`}: ${message}`);
}
/** Los offsets PDF son offsets de bytes; esta API representa cada byte con un carácter Latin-1. */
function assertLatin1(data) {
    if (typeof data !== "string")
        throw new TypeError("El PDF debe proporcionarse como cadena Latin-1");
    for (let i = 0; i < data.length; i++) {
        if (data.charCodeAt(i) > 0xff) {
            throw new TypeError("El contenido PDF debe estar codificado en Latin-1 (un carácter por byte)");
        }
    }
}
function isWhite(c) {
    return c === 0 || c === 9 || c === 10 || c === 12 || c === 13 || c === 32;
}
function skipWhite(data, at) {
    while (at < data.length && isWhite(data.charCodeAt(at)))
        at++;
    return at;
}
/** Encuentra el último startxref y devuelve el offset de la sección xref. */
function findPdfStartXref(data) {
    assertLatin1(data);
    let marker = -1;
    let from = data.length;
    while (from > 0) {
        const found = data.lastIndexOf("startxref", from - 1);
        if (found < 0)
            break;
        const before = found === 0 ? -1 : data.charCodeAt(found - 1);
        const after = data.charCodeAt(found + 9);
        if ((found === 0 || isWhite(before)) && (found + 9 === data.length || isWhite(after))) {
            marker = found;
            break;
        }
        from = found;
    }
    if (marker < 0)
        fail("no se encontró startxref");
    let cursor = skipWhite(data, marker + 9);
    const start = cursor;
    while (cursor < data.length && data.charCodeAt(cursor) >= 48 && data.charCodeAt(cursor) <= 57)
        cursor++;
    if (cursor === start)
        fail("startxref no contiene un offset numérico", marker);
    const offset = Number(data.slice(start, cursor));
    if (!Number.isSafeInteger(offset) || offset < 0 || offset >= data.length) {
        fail("offset startxref fuera del archivo", marker);
    }
    cursor = skipWhite(data, cursor);
    if (data.slice(cursor, cursor + 5) !== "%%EOF")
        fail("falta %%EOF después de startxref", cursor);
    return offset;
}
function readUnsignedToken(data, cursor, label) {
    cursor.value = skipWhite(data, cursor.value);
    const start = cursor.value;
    while (cursor.value < data.length) {
        const c = data.charCodeAt(cursor.value);
        if (c < 48 || c > 57)
            break;
        cursor.value++;
    }
    if (cursor.value === start)
        fail(`se esperaba ${label}`, cursor.value);
    const value = Number(data.slice(start, cursor.value));
    if (!Number.isSafeInteger(value))
        fail(`${label} fuera de rango`, start);
    return value;
}
function readLine(data, cursor) {
    const start = cursor.value;
    while (cursor.value < data.length && data[cursor.value] !== "\n" && data[cursor.value] !== "\r")
        cursor.value++;
    const line = data.slice(start, cursor.value);
    if (data[cursor.value] === "\r")
        cursor.value++;
    if (data[cursor.value] === "\n")
        cursor.value++;
    return line;
}
function expectWord(data, cursor, expected) {
    cursor.value = skipWhite(data, cursor.value);
    if (data.slice(cursor.value, cursor.value + expected.length) !== expected) {
        fail(`se esperaba ${expected}`, cursor.value);
    }
    const end = cursor.value + expected.length;
    if (end < data.length && !isWhite(data.charCodeAt(end)))
        fail(`token ${expected} sin delimitador`, cursor.value);
    cursor.value = end;
}
/**
 * Lee una tabla xref clásica (no xref stream) en el offset indicado.
 * Valida offsets, generaciones, estados y que las entradas activas apunten
 * a la cabecera del objeto indirecto correspondiente.
 */
function parseClassicPdfXref(data, offset) {
    assertLatin1(data);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset >= data.length)
        fail("offset xref fuera del archivo", offset);
    const cursor = { value: offset };
    expectWord(data, cursor, "xref");
    const entries = new Map();
    let sawTrailer = false;
    while (cursor.value < data.length) {
        cursor.value = skipWhite(data, cursor.value);
        if (data.slice(cursor.value, cursor.value + 7) === "trailer" &&
            (cursor.value + 7 === data.length || isWhite(data.charCodeAt(cursor.value + 7)))) {
            cursor.value += 7;
            sawTrailer = true;
            break;
        }
        if (cursor.value >= data.length || data.charCodeAt(cursor.value) < 48 || data.charCodeAt(cursor.value) > 57) {
            fail("falta trailer o cabecera de subsección xref", cursor.value);
        }
        const first = readUnsignedToken(data, cursor, "primer número de objeto");
        const count = readUnsignedToken(data, cursor, "cantidad de entradas");
        if (first > 2_147_483_647 || count > 2_147_483_648 || first + count > 2_147_483_648) {
            fail("subsección xref fuera de rango", cursor.value);
        }
        cursor.value = skipWhite(data, cursor.value);
        for (let i = 0; i < count; i++) {
            const line = readLine(data, cursor);
            const match = /^(\d{10})[ \t]+(\d{5})[ \t]+([nf])[ \t]*$/.exec(line);
            if (!match)
                fail(`entrada xref malformada en objeto ${first + i}`, cursor.value - line.length);
            const object = first + i;
            const objectOffset = Number(match[1]);
            const generation = Number(match[2]);
            const inUse = match[3] === "n";
            if (entries.has(object))
                fail(`objeto ${object} duplicado en tabla xref`, cursor.value);
            if (generation > 65_535)
                fail(`generación fuera de rango para objeto ${object}`, cursor.value);
            if (inUse) {
                if (objectOffset <= 0 || objectOffset >= data.length)
                    fail(`offset inválido para objeto ${object}`, cursor.value);
                const header = /^\s*(\d+)[ \t]+(\d+)[ \t]+obj(?:\s|$)/.exec(data.slice(objectOffset, Math.min(data.length, objectOffset + 80)));
                if (!header || Number(header[1]) !== object || Number(header[2]) !== generation) {
                    fail(`el offset del objeto ${object} no apunta a su cabecera declarada`, objectOffset);
                }
            }
            entries.set(object, { object, generation, offset: objectOffset, inUse });
        }
    }
    if (!sawTrailer)
        fail("falta trailer después de las subsecciones xref", cursor.value);
    cursor.value = skipWhite(data, cursor.value);
    const parser = new pdf_reader_js_1.PdfValueParser(data.slice(cursor.value));
    const trailerValue = parser.parseValue();
    if (trailerValue === null || typeof trailerValue !== "object" || Array.isArray(trailerValue) ||
        !("type" in trailerValue) || trailerValue.type !== "dictionary") {
        fail("trailer debe contener un diccionario", cursor.value);
    }
    const trailer = trailerValue;
    const size = trailer.entries.get("Size");
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > 2_147_483_648) {
        fail("el trailer debe declarar /Size como entero positivo", cursor.value);
    }
    for (const object of entries.keys()) {
        if (object >= size)
            fail(`objeto ${object} fuera del /Size declarado`, cursor.value);
    }
    return { entries, trailer, offset };
}
/** Resuelve la tabla xref clásica indicada por el último startxref del archivo. */
function readClassicPdfXref(data) {
    return parseClassicPdfXref(data, findPdfStartXref(data));
}
function dictValue(dictionary, key) {
    return dictionary.entries.get(key);
}
function integerValue(value, label, minimum = 0) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
        fail(`/${label} debe ser un entero válido`);
    }
    return value;
}
function decodeXrefStream(stream) {
    const filter = stream.dictionary.entries.get("Filter");
    if (filter === undefined)
        return Buffer.from(stream.data);
    const name = filter !== null && typeof filter === "object" && !Array.isArray(filter) &&
        "type" in filter && filter.type === "name" ? filter.value : "";
    if (name !== "FlateDecode" && name !== "Fl")
        fail("filtro no soportado en xref stream");
    let decoded;
    try {
        decoded = (0, node_zlib_1.inflateSync)(stream.data, { maxOutputLength: 256 * 1024 * 1024 });
    }
    catch (error) {
        throw new Error("No se pudo descomprimir el xref stream", { cause: error });
    }
    const params = stream.dictionary.entries.get("DecodeParms");
    if (params === undefined || params === null)
        return decoded;
    if (typeof params !== "object" || Array.isArray(params) || !("type" in params) || params.type !== "dictionary") {
        fail("/DecodeParms inválido en xref stream");
    }
    const predictor = integerValue(params.entries.get("Predictor") ?? 1, "Predictor", 1);
    if (predictor === 1)
        return decoded;
    if (predictor < 10 || predictor > 15)
        fail("predictor no soportado en xref stream");
    const colors = integerValue(params.entries.get("Colors") ?? 1, "Colors", 1);
    const bits = integerValue(params.entries.get("BitsPerComponent") ?? 8, "BitsPerComponent", 1);
    const columns = integerValue(params.entries.get("Columns") ?? 1, "Columns", 1);
    if (bits !== 8)
        fail("xref stream solo admite predictor PNG de 8 bits");
    const rowBytes = colors * columns;
    const taggedRows = predictor === 15;
    const rowStride = rowBytes + (taggedRows ? 1 : 0);
    if (!Number.isSafeInteger(rowBytes) || rowBytes < 1 ||
        !Number.isSafeInteger(rowStride) || decoded.length % rowStride !== 0) {
        fail("filas inválidas en predictor de xref stream");
    }
    const output = Buffer.alloc((decoded.length / rowStride) * rowBytes);
    let source = 0, target = 0;
    while (source < decoded.length) {
        const tag = taggedRows ? decoded[source++] : predictor - 10;
        if (tag < 0 || tag > 4)
            fail("filtro PNG inválido en xref stream");
        for (let i = 0; i < rowBytes; i++) {
            const raw = decoded[source++];
            const left = i >= colors ? output[target + i - colors] : 0;
            const up = target >= rowBytes ? output[target + i - rowBytes] : 0;
            const upperLeft = target >= rowBytes && i >= colors ? output[target + i - rowBytes - colors] : 0;
            let value = raw;
            if (tag === 1)
                value += left;
            else if (tag === 2)
                value += up;
            else if (tag === 3)
                value += Math.floor((left + up) / 2);
            else if (tag === 4) {
                const p = left + up - upperLeft;
                const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upperLeft);
                value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upperLeft;
            }
            output[target + i] = value & 255;
        }
        target += rowBytes;
    }
    return output;
}
/** Analiza un objeto stream /Type /XRef y sus entradas binarias /W e /Index. */
function parsePdfXrefStream(data, offset) {
    assertLatin1(data);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset >= data.length)
        fail("offset xref stream fuera del archivo", offset);
    const parsed = (0, pdf_reader_js_1.parsePdfIndirectObject)(data.slice(offset));
    const value = parsed.value;
    if (value === null || typeof value !== "object" || Array.isArray(value) || !("type" in value) || value.type !== "stream") {
        fail("startxref no apunta a un objeto stream", offset);
    }
    const stream = value;
    const type = stream.dictionary.entries.get("Type");
    if (type === null || typeof type !== "object" || Array.isArray(type) || !("type" in type) ||
        type.type !== "name" || type.value !== "XRef")
        fail("el stream no declara /Type /XRef", offset);
    const size = integerValue(dictValue(stream.dictionary, "Size"), "Size", 1);
    const widths = dictValue(stream.dictionary, "W");
    if (!Array.isArray(widths) || widths.length !== 3)
        fail("/W debe contener tres anchos");
    const w = widths.map((item, index) => integerValue(item, `W[${index}]`));
    if (w.some(width => width > 8) || w.reduce((sum, width) => sum + width, 0) < 1)
        fail("anchos /W fuera de rango");
    const indexValue = dictValue(stream.dictionary, "Index");
    let ranges;
    if (indexValue === undefined)
        ranges = [0, size];
    else {
        if (!Array.isArray(indexValue) || indexValue.length === 0 || indexValue.length % 2 !== 0)
            fail("/Index debe contener pares de enteros");
        ranges = indexValue.map((item, index) => integerValue(item, `Index[${index}]`));
    }
    let entryCount = 0;
    for (let i = 0; i < ranges.length; i += 2) {
        if (ranges[i] + ranges[i + 1] > size || ranges[i] + ranges[i + 1] > 2_147_483_648)
            fail("/Index excede /Size");
        entryCount += ranges[i + 1];
    }
    const rowWidth = w.reduce((sum, width) => sum + width, 0);
    if (!Number.isSafeInteger(entryCount * rowWidth) || entryCount * rowWidth > 256 * 1024 * 1024)
        fail("xref stream demasiado grande");
    const bytes = decodeXrefStream(stream);
    if (bytes.length !== entryCount * rowWidth)
        fail("longitud de datos no coincide con /W e /Index");
    const entries = new Map();
    let position = 0;
    const readField = (width) => {
        let value = 0;
        for (let i = 0; i < width; i++) {
            value = value * 256 + bytes[position++];
            if (!Number.isSafeInteger(value))
                fail("campo xref fuera de rango");
        }
        return value;
    };
    for (let range = 0; range < ranges.length; range += 2) {
        for (let object = ranges[range]; object < ranges[range] + ranges[range + 1]; object++) {
            const entryType = w[0] === 0 ? 1 : readField(w[0]);
            const field2 = readField(w[1]);
            const field3 = readField(w[2]);
            if (entries.has(object))
                fail(`objeto ${object} duplicado en xref stream`);
            if (entryType === 0) {
                if (field3 > 65_535)
                    fail("generación libre fuera de rango");
                entries.set(object, { object, generation: field3, offset: field2, inUse: false });
            }
            else if (entryType === 1) {
                if (field2 <= 0 || field2 >= data.length || field3 > 65_535)
                    fail(`entrada xref inválida para objeto ${object}`);
                const header = /^\s*(\d+)[ \t]+(\d+)[ \t]+obj(?:\s|$)/.exec(data.slice(field2, Math.min(data.length, field2 + 80)));
                if (!header || Number(header[1]) !== object || Number(header[2]) !== field3)
                    fail(`offset xref no apunta al objeto ${object}`, field2);
                entries.set(object, { object, generation: field3, offset: field2, inUse: true });
            }
            else if (entryType === 2) {
                if (field2 < 1 || field2 >= size || field3 > 2_147_483_647)
                    fail(`referencia a object stream inválida para objeto ${object}`);
                entries.set(object, { object, generation: 0, offset: 0, inUse: true, objectStream: field2, objectIndex: field3 });
            }
            else
                fail(`tipo de entrada xref desconocido: ${entryType}`);
        }
    }
    for (const object of entries.keys())
        if (object >= size)
            fail(`objeto ${object} fuera de /Size`);
    return { entries, trailer: stream.dictionary, offset };
}
function trailerOffset(trailer, key, dataLength) {
    const value = trailer.entries.get(key);
    if (value === undefined)
        return undefined;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value >= dataLength) {
        fail(`/${key} debe apuntar a una sección xref válida`);
    }
    return value;
}
function mergeTrailer(primary, supplemental, older) {
    const entries = new Map();
    if (older)
        for (const [key, value] of older.entries)
            entries.set(key, value);
    if (supplemental)
        for (const [key, value] of supplemental.entries)
            if (!entries.has(key))
                entries.set(key, value);
    for (const [key, value] of primary.entries)
        entries.set(key, value);
    return { type: "dictionary", entries };
}
/**
 * Lee la cadena xref activa. Las entradas de la revisión más reciente prevalecen;
 * /XRefStm complementa su tabla clásica y /Prev incorpora revisiones anteriores.
 */
function readPdfXref(data) {
    if (typeof data !== "string")
        throw new TypeError("El PDF debe proporcionarse como cadena Latin-1");
    const initialOffset = findPdfStartXref(data);
    const visited = new Set();
    const readAt = (offset, depth) => {
        if (depth > 100)
            fail("cadena /Prev demasiado profunda", offset);
        if (visited.has(offset))
            fail("ciclo detectado en la cadena xref", offset);
        visited.add(offset);
        const probe = skipWhite(data, offset);
        const classic = data.slice(probe, probe + 4) === "xref";
        const current = classic ? parseClassicPdfXref(data, offset) : parsePdfXrefStream(data, offset);
        let supplemental;
        if (classic) {
            const hybridOffset = trailerOffset(current.trailer, "XRefStm", data.length);
            if (hybridOffset !== undefined) {
                if (visited.has(hybridOffset))
                    fail("ciclo detectado en /XRefStm", hybridOffset);
                if (hybridOffset >= offset) {
                    fail("/XRefStm debe apuntar al stream suplementario anterior a la tabla xref clásica", hybridOffset);
                }
                visited.add(hybridOffset);
                supplemental = parsePdfXrefStream(data, hybridOffset);
            }
        }
        const previousOffset = trailerOffset(current.trailer, "Prev", data.length);
        if (previousOffset !== undefined && previousOffset > offset) {
            fail("/Prev debe apuntar a una revisión xref anterior, no posterior", previousOffset);
        }
        const older = previousOffset === undefined ? undefined : readAt(previousOffset, depth + 1);
        const entries = new Map();
        if (older)
            for (const [object, entry] of older.entries)
                entries.set(object, entry);
        if (supplemental)
            for (const [object, entry] of supplemental.entries)
                entries.set(object, entry);
        for (const [object, entry] of current.entries) {
            if (!supplemental?.entries.has(object))
                entries.set(object, entry);
        }
        return {
            entries,
            trailer: mergeTrailer(current.trailer, supplemental?.trailer, older?.trailer),
            offset
        };
    };
    return readAt(initialOffset, 0);
}
