"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfValueParser = void 0;
exports.parsePdfValue = parsePdfValue;
exports.parsePdfIndirectObject = parsePdfIndirectObject;
const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
/** Parser de valores PDF sobre una cadena Latin-1 (un carácter por byte). */
class PdfValueParser {
    source;
    maxDepth;
    position = 0;
    depth = 0;
    constructor(source, maxDepth = 100) {
        this.source = source;
        this.maxDepth = maxDepth;
        if (typeof source !== "string")
            throw new TypeError("El contenido PDF debe ser una cadena Latin-1");
        for (let i = 0; i < source.length; i++) {
            if (source.charCodeAt(i) > 0xff)
                throw new TypeError("El contenido PDF debe estar codificado en Latin-1");
        }
        if (!Number.isSafeInteger(maxDepth) || maxDepth < 1 || maxDepth > 1000) {
            throw new RangeError("La profundidad máxima del parser PDF debe estar entre 1 y 1000");
        }
    }
    get offset() { return this.position; }
    parseCompleteValue() {
        const value = this.parseValue();
        this.skipSpace();
        if (this.position !== this.source.length)
            this.fail("contenido adicional después del valor PDF");
        return value;
    }
    fail(message) {
        throw new Error(`PDF inválido en byte ${this.position}: ${message}`);
    }
    skipSpace() {
        while (this.position < this.source.length) {
            const c = this.source.charCodeAt(this.position);
            if (WHITE.has(c)) {
                this.position++;
                continue;
            }
            if (c === 0x25) {
                while (this.position < this.source.length && this.source.charCodeAt(this.position) !== 10 &&
                    this.source.charCodeAt(this.position) !== 13)
                    this.position++;
                continue;
            }
            break;
        }
    }
    isBoundary(position) {
        if (position >= this.source.length)
            return true;
        const c = this.source.charCodeAt(position);
        return WHITE.has(c) || DELIMITERS.has(c);
    }
    readWord() {
        const start = this.position;
        while (this.position < this.source.length && !this.isBoundary(this.position))
            this.position++;
        if (start === this.position)
            this.fail("se esperaba un token");
        return this.source.slice(start, this.position);
    }
    enter() {
        this.depth++;
        if (this.depth > this.maxDepth)
            this.fail("se excedió la profundidad máxima de anidamiento");
    }
    leave() { this.depth--; }
    parseValue() {
        this.skipSpace();
        const c = this.source.charCodeAt(this.position);
        if (!Number.isFinite(c))
            this.fail("valor PDF ausente");
        if (c === 0x2f)
            return this.parseName();
        if (c === 0x28)
            return this.parseLiteralString();
        if (c === 0x3c) {
            if (this.source[this.position + 1] === "<")
                return this.parseDictionary();
            return this.parseHexString();
        }
        if (c === 0x5b)
            return this.parseArray();
        if (c === 0x5d || c === 0x29 || c === 0x3e)
            this.fail("delimitador de cierre inesperado");
        const word = this.readWord();
        if (word === "null")
            return null;
        if (word === "true")
            return true;
        if (word === "false")
            return false;
        if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
            const value = Number(word);
            if (!Number.isFinite(value))
                this.fail("número fuera de rango");
            if (Number.isInteger(value) && Number.isSafeInteger(value)) {
                const afterFirst = this.position;
                this.skipSpace();
                const secondStart = this.position;
                const second = this.readOptionalWord();
                if (second !== null && /^\d+$/.test(second) && Number.isSafeInteger(Number(second))) {
                    this.skipSpace();
                    if (this.source[this.position] === "R" && this.isBoundary(this.position + 1)) {
                        this.position++;
                        const generation = Number(second);
                        if (value < 0 || generation < 0 || value > 2_147_483_647 || generation > 65_535) {
                            this.fail("referencia indirecta fuera de rango");
                        }
                        return { type: "reference", object: value, generation };
                    }
                }
                this.position = afterFirst;
                void secondStart;
            }
            return value;
        }
        this.fail(`palabra no válida como valor PDF: ${word}`);
    }
    readOptionalWord() {
        if (this.position >= this.source.length || this.isBoundary(this.position))
            return null;
        return this.readWord();
    }
    parseName() {
        this.position++;
        const bytes = [];
        while (this.position < this.source.length && !this.isBoundary(this.position)) {
            const c = this.source.charCodeAt(this.position++);
            if (c !== 0x23) {
                bytes.push(c);
                continue;
            }
            const pair = this.source.slice(this.position, this.position + 2);
            if (!/^[0-9a-fA-F]{2}$/.test(pair))
                this.fail("escape #XX no válido en nombre PDF");
            bytes.push(Number.parseInt(pair, 16));
            this.position += 2;
        }
        return { type: "name", value: Buffer.from(bytes).toString("latin1") };
    }
    parseLiteralString() {
        this.position++;
        const bytes = [];
        let nesting = 1;
        while (this.position < this.source.length) {
            let c = this.source.charCodeAt(this.position++);
            if (c === 0x5c) {
                if (this.position >= this.source.length)
                    this.fail("escape incompleto en cadena literal");
                c = this.source.charCodeAt(this.position++);
                if (c === 13) {
                    if (this.source.charCodeAt(this.position) === 10)
                        this.position++;
                    continue;
                }
                if (c === 10)
                    continue;
                const escapes = { 0x6e: 10, 0x72: 13, 0x74: 9, 0x62: 8, 0x66: 12, 0x28: 40, 0x29: 41, 0x5c: 92 };
                if (escapes[c] !== undefined) {
                    bytes.push(escapes[c]);
                    continue;
                }
                if (c >= 0x30 && c <= 0x37) {
                    let octal = String.fromCharCode(c);
                    for (let n = 0; n < 2 && this.position < this.source.length; n++) {
                        const next = this.source.charCodeAt(this.position);
                        if (next < 0x30 || next > 0x37)
                            break;
                        octal += this.source[this.position++];
                    }
                    bytes.push(Number.parseInt(octal, 8) & 0xff);
                    continue;
                }
                bytes.push(c);
                continue;
            }
            if (c === 0x28) {
                nesting++;
                bytes.push(c);
                continue;
            }
            if (c === 0x29) {
                nesting--;
                if (nesting === 0)
                    return { type: "string", bytes: Buffer.from(bytes), hex: false };
                bytes.push(c);
                continue;
            }
            // ISO 32000 normalizes unescaped CR and CRLF line endings in literal
            // strings to one LF byte. Escaped line continuations are handled above.
            if (c === 0x0d) {
                if (this.source.charCodeAt(this.position) === 0x0a)
                    this.position++;
                bytes.push(0x0a);
                continue;
            }
            bytes.push(c);
        }
        this.fail("cadena literal sin cerrar");
    }
    parseHexString() {
        this.position++;
        let hex = "";
        while (this.position < this.source.length) {
            const c = this.source[this.position++];
            if (c === ">") {
                if (hex.length % 2)
                    hex += "0";
                return { type: "string", bytes: Buffer.from(hex, "hex"), hex: true };
            }
            if (WHITE.has(c.charCodeAt(0)))
                continue;
            if (!/[0-9a-fA-F]/.test(c))
                this.fail("carácter no hexadecimal en cadena PDF");
            hex += c;
        }
        this.fail("cadena hexadecimal sin cerrar");
    }
    parseArray() {
        this.enter();
        this.position++;
        const values = [];
        try {
            while (true) {
                this.skipSpace();
                if (this.position >= this.source.length)
                    this.fail("array sin cerrar");
                if (this.source[this.position] === "]") {
                    this.position++;
                    return values;
                }
                values.push(this.parseValue());
            }
        }
        finally {
            this.leave();
        }
    }
    parseDictionary() {
        this.enter();
        this.position += 2;
        const entries = new Map();
        try {
            while (true) {
                this.skipSpace();
                if (this.source.slice(this.position, this.position + 2) === ">>") {
                    this.position += 2;
                    return { type: "dictionary", entries };
                }
                if (this.position >= this.source.length)
                    this.fail("diccionario sin cerrar");
                if (this.source[this.position] !== "/")
                    this.fail("la clave del diccionario debe ser un nombre PDF");
                const key = this.parseName().value;
                if (entries.has(key))
                    this.fail(`clave duplicada en diccionario: /${key}`);
                this.skipSpace();
                if (this.position >= this.source.length || this.source.slice(this.position, this.position + 2) === ">>") {
                    this.fail(`falta el valor de la clave /${key}`);
                }
                entries.set(key, this.parseValue());
            }
        }
        finally {
            this.leave();
        }
    }
    /** Analiza un objeto indirecto y deja el offset justo después de endobj. */
    parseIndirectObject(resolveLength) {
        this.skipSpace();
        // PDF whitespace is exactly NUL, TAB, LF, FF, CR and SPACE. JavaScript\s
        // also accepts Unicode separators and vertical tab, which are not PDF syntax.
        const header = /^(\d+)[\x00\x09\x0a\x0c\x0d ]+(\d+)[\x00\x09\x0a\x0c\x0d ]+obj/.exec(this.source.slice(this.position));
        if (!header || !this.isBoundary(this.position + header[0].length)) {
            this.fail("se esperaba la cabecera «n g obj»");
        }
        const object = Number(header[1]), generation = Number(header[2]);
        if (!Number.isSafeInteger(object) || object < 1 || object > 2_147_483_647 ||
            !Number.isSafeInteger(generation) || generation < 0 || generation > 65_535) {
            this.fail("identificador de objeto indirecto fuera de rango");
        }
        this.position += header[0].length;
        let value = this.parseValue();
        if (value !== null && typeof value === "object" && !Array.isArray(value) &&
            "type" in value && value.type === "dictionary") {
            let probe = this.position;
            while (probe < this.source.length && WHITE.has(this.source.charCodeAt(probe)))
                probe++;
            if (this.source.slice(probe, probe + 6) === "stream" &&
                (this.source[probe + 6] === "\r" || this.source[probe + 6] === "\n")) {
                probe += 6;
                if (this.source[probe] === "\r" && this.source[probe + 1] === "\n")
                    probe += 2;
                else
                    probe++;
                const lengthValue = value.entries.get("Length");
                const length = typeof lengthValue === "number" ? lengthValue :
                    (resolveLength ? resolveLength(lengthValue) : NaN);
                if (!Number.isSafeInteger(length) || length < 0 || probe + length > this.source.length) {
                    this.fail("el stream requiere /Length entero válido y dentro del archivo");
                }
                const bytes = Buffer.from(this.source.slice(probe, probe + length), "latin1");
                this.position = probe + length;
                if (this.source[this.position] === "\r")
                    this.position++;
                if (this.source[this.position] === "\n")
                    this.position++;
                if (this.source.slice(this.position, this.position + 9) !== "endstream" ||
                    !this.isBoundary(this.position + 9)) {
                    this.fail("falta endstream en la posición indicada por /Length");
                }
                this.position += 9;
                value = { type: "stream", dictionary: value, data: bytes };
            }
        }
        this.skipSpace();
        if (this.source.slice(this.position, this.position + 6) !== "endobj" ||
            !this.isBoundary(this.position + 6)) {
            this.fail("falta endobj después del objeto indirecto");
        }
        this.position += 6;
        return { object, generation, value, endOffset: this.position };
    }
}
exports.PdfValueParser = PdfValueParser;
function parsePdfValue(source, maxDepth = 100) {
    return new PdfValueParser(source, maxDepth).parseCompleteValue();
}
function parsePdfIndirectObject(source, maxDepth = 100, resolveLength) {
    return new PdfValueParser(source, maxDepth).parseIndirectObject(resolveLength);
}
