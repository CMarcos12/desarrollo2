"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findPdfStartXref = findPdfStartXref;
exports.parseClassicPdfXref = parseClassicPdfXref;
exports.readClassicPdfXref = readClassicPdfXref;
const pdf_reader_js_1 = require("./pdf-reader.js");
function fail(message, offset) {
    throw new Error(`Tabla xref PDF inválida${offset === undefined ? "" : ` en byte ${offset}`}: ${message}`);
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
    if (typeof data !== "string")
        throw new TypeError("El PDF debe proporcionarse como cadena Latin-1");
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
    if (typeof data !== "string")
        throw new TypeError("El PDF debe proporcionarse como cadena Latin-1");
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
