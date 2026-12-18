"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PdfWriter = void 0;
exports.num = num;
exports.pdfText = pdfText;
const node_zlib_1 = require("node:zlib");
/** Comprueba Latin-1 sin crear un array temporal proporcional al tamaño de la cadena. */
function hasNonLatin1(value) {
    for (let index = 0; index < value.length; index++) {
        if (value.charCodeAt(index) > 0xff)
            return true;
    }
    return false;
}
/** Redondea números para el flujo de contenido PDF (sin notación científica). */
function num(v) {
    // PDF real numbers cannot contain NaN, Infinity or exponent notation.
    // Keep this final serialization boundary defensive even when callers
    // already validate their geometry and color components.
    if (!Number.isFinite(v) || Math.abs(v) >= 1e21) {
        throw new RangeError("Número PDF fuera del rango serializable");
    }
    const r = Number(v.toFixed(3));
    return Object.is(r, -0) ? "0" : String(r);
}
/** Cadena de texto PDF: ASCII entre paréntesis, o UTF-16BE en hexadecimal. */
function pdfText(s) {
    if (typeof s !== "string")
        throw new TypeError("El texto PDF debe ser una cadena");
    // PDF literal strings can safely contain printable ASCII only; escape all
    // delimiters and reverse solidus exactly once at the serialization boundary.
    if (/^[\x20-\x7e]*$/.test(s)) {
        return "(" + s.replace(/[\\()]/g, (m) => "\\" + m) + ")";
    }
    // PDF Unicode text strings are UTF-16BE. JavaScript can contain isolated
    // surrogate code units; reject them rather than emitting ill-formed UTF-16.
    for (let i = 0; i < s.length; i++) {
        const unit = s.charCodeAt(i);
        if (unit >= 0xd800 && unit <= 0xdbff) {
            const next = s.charCodeAt(i + 1);
            if (!(next >= 0xdc00 && next <= 0xdfff))
                throw new Error("Texto PDF contiene un sustituto UTF-16 alto sin pareja");
            i++;
        }
        else if (unit >= 0xdc00 && unit <= 0xdfff) {
            throw new Error("Texto PDF contiene un sustituto UTF-16 bajo sin pareja");
        }
    }
    // Allocate the final UTF-16BE payload once. Building an intermediate UTF-16LE
    // Buffer, swapping it and concatenating the BOM used to retain multiple
    // full-size copies of long metadata strings at the serialization boundary.
    const b = Buffer.allocUnsafe(2 + s.length * 2);
    b[0] = 0xfe;
    b[1] = 0xff;
    for (let i = 0; i < s.length; i++) {
        b.writeUInt16BE(s.charCodeAt(i), 2 + i * 2);
    }
    return "<" + b.toString("hex") + ">";
}
/** Escritor de bajo nivel: numera objetos, comprime flujos y genera la tabla xref. */
/** Decodifica escapes #XX de un nombre PDF para comparar claves por su valor real. */
function decodePdfNameToken(token) {
    let decoded = "";
    for (let i = 0; i < token.length; i++) {
        if (token[i] !== "#") {
            decoded += token[i];
            continue;
        }
        const escape = token.slice(i + 1, i + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(escape)) {
            throw new Error("Nombre PDF contiene un escape hexadecimal #XX no válido");
        }
        decoded += String.fromCharCode(Number.parseInt(escape, 16));
        i += 2;
    }
    return decoded;
}
/** Valida la sintaxis delimitadora y las claves administradas del diccionario de un stream. */
function validateStreamDictionaryEntries(entries, compress) {
    const stack = [];
    const topLevelNames = [];
    let literalDepth = 0;
    let escaped = false;
    let inHexString = false;
    for (let i = 0; i < entries.length; i++) {
        const ch = entries[i];
        if (literalDepth > 0) {
            if (ch === "\n" || ch === "\r") {
                throw new Error("Las entradas del diccionario PDF no pueden contener saltos de línea");
            }
            if (escaped) {
                escaped = false;
                continue;
            }
            if (ch === "\\") {
                escaped = true;
                continue;
            }
            if (ch === "(")
                literalDepth++;
            else if (ch === ")")
                literalDepth--;
            continue;
        }
        if (inHexString) {
            if (ch === ">")
                inHexString = false;
            else if (ch === "\n" || ch === "\r" || /[^0-9a-fA-F\x09\x0c ]/.test(ch)) {
                throw new Error("Cadena hexadecimal PDF con carácter no válido en las entradas del stream");
            }
            continue;
        }
        if (ch === "\n" || ch === "\r" || ch === "%") {
            throw new Error("Las entradas del diccionario PDF no pueden contener saltos de línea ni comentarios");
        }
        if (ch === "(") {
            literalDepth = 1;
            continue;
        }
        if (ch === ")")
            throw new Error("Cadena literal PDF con cierre sin apertura en las entradas del stream");
        if (ch === "<" && entries[i + 1] === "<") {
            stack.push(">>");
            i++;
            continue;
        }
        if (ch === ">" && entries[i + 1] === ">") {
            if (stack.pop() !== ">>") {
                throw new Error("Diccionario PDF anidado sin apertura o con delimitadores cruzados");
            }
            i++;
            continue;
        }
        if (ch === "<") {
            inHexString = true;
            continue;
        }
        if (ch === ">")
            throw new Error("Delimitador hexadecimal PDF inesperado en las entradas del stream");
        if (ch === "[") {
            stack.push("]");
            continue;
        }
        if (ch === "]") {
            if (stack.pop() !== "]")
                throw new Error("Array PDF sin apertura o con delimitadores cruzados en las entradas del stream");
            continue;
        }
        if (stack.length === 0 && ch === "/") {
            let tokenEnd = i + 1;
            while (tokenEnd < entries.length && !/\s/.test(entries[tokenEnd]) &&
                !"()<>[]{}/%".includes(entries[tokenEnd]))
                tokenEnd++;
            if (tokenEnd === i + 1)
                throw new Error("Nombre PDF vacío en las entradas del stream");
            topLevelNames.push(decodePdfNameToken(entries.slice(i + 1, tokenEnd)));
            i = tokenEnd - 1;
        }
    }
    if (literalDepth !== 0 || inHexString || stack.length !== 0) {
        throw new Error("Las entradas del diccionario PDF contienen delimitadores sin cerrar");
    }
    if (topLevelNames.includes("Length")) {
        throw new Error("La longitud del stream PDF la administra PdfWriter y no puede declararse en entries");
    }
    if (compress && topLevelNames.includes("Filter")) {
        throw new Error("Un stream comprimido por PdfWriter no puede declarar otro /Filter");
    }
}
class PdfWriter {
    version = "1.7";
    objs = [];
    alloc() {
        this.objs.push(null);
        return this.objs.length;
    }
    set(n, body) {
        if (!Number.isSafeInteger(n) || n < 1 || n > this.objs.length) {
            throw new RangeError("Número de objeto PDF fuera de los objetos reservados");
        }
        if (typeof body !== "string" && !Buffer.isBuffer(body)) {
            throw new TypeError("El cuerpo de un objeto PDF debe ser texto o Buffer");
        }
        // Object bodies are serialized as raw Latin-1 PDF syntax bytes. Node's
        // latin1 encoder silently truncates code points above U+00FF, which can
        // turn malformed caller input into different PDF operators or strings.
        // Unicode text must be encoded explicitly with pdfText() or supplied as
        // a Buffer containing the intended bytes.
        if (typeof body === "string" && hasNonLatin1(body)) {
            throw new TypeError("El cuerpo de un objeto PDF debe usar solo caracteres Latin-1; codifique el texto Unicode con pdfText() o proporcione un Buffer");
        }
        this.objs[n - 1] = typeof body === "string" ? Buffer.from(body, "latin1") : Buffer.from(body);
    }
    add(body) {
        // Validate and snapshot before reserving an object number. If validation
        // fails, the writer must remain usable and its next object ID unchanged.
        if (typeof body !== "string" && !Buffer.isBuffer(body)) {
            throw new TypeError("El cuerpo de un objeto PDF debe ser texto o Buffer");
        }
        if (typeof body === "string" && hasNonLatin1(body)) {
            throw new TypeError("El cuerpo de un objeto PDF debe usar solo caracteres Latin-1; codifique el texto Unicode con pdfText() o proporcione un Buffer");
        }
        const serialized = typeof body === "string" ? Buffer.from(body, "latin1") : Buffer.from(body);
        this.objs.push(serialized);
        return this.objs.length;
    }
    /** `entries` son pares clave/valor ya serializados, p. ej. "/Type /XObject". */
    addStream(entries, data, compress = true) {
        if (typeof entries !== "string" || hasNonLatin1(entries)) {
            throw new TypeError("Las entradas del diccionario PDF deben usar solo caracteres Latin-1");
        }
        if (!Buffer.isBuffer(data)) {
            throw new TypeError("Los datos del stream PDF deben ser un Buffer");
        }
        if (typeof compress !== "boolean") {
            throw new TypeError("La opción compress del stream PDF debe ser booleana");
        }
        validateStreamDictionaryEntries(entries, compress);
        let d = data;
        let filter = "";
        if (compress) {
            d = (0, node_zlib_1.deflateSync)(data, { level: 9 });
            filter = "/Filter /FlateDecode ";
        }
        const head = Buffer.from(`<< ${entries} ${filter}/Length ${d.length} >>\nstream\n`, "latin1");
        return this.add(Buffer.concat([head, d, Buffer.from("\nendstream", "latin1")]));
    }
    build(root, info, id) {
        // The public version field must never allow header injection or an invalid
        // PDF version token to reach the serialized file header.
        if (typeof this.version !== "string" || !/^(?:1\.[0-7]|2\.0)$/.test(this.version)) {
            throw new Error("Versión PDF no válida; use un valor entre 1.0 y 1.7, o 2.0");
        }
        for (const [label, object] of [["Root", root], ["Info", info]]) {
            if (!Number.isSafeInteger(object) || object < 1 || object > this.objs.length || !this.objs[object - 1]) {
                throw new Error(`Referencia /${label} apunta a un objeto PDF inexistente o sin definir`);
            }
        }
        if (!Buffer.isBuffer(id) || id.length !== 16) {
            throw new Error("El identificador PDF debe ser un digest de 16 bytes");
        }
        const parts = [Buffer.from(`%PDF-${this.version}\n%\xE2\xE3\xCF\xD3\n`, "latin1")];
        let pos = parts[0].length;
        const offsets = [];
        this.objs.forEach((o, i) => {
            if (!o)
                throw new Error(`Objeto ${i + 1} sin definir`);
            // Classic cross-reference tables use fixed-width, ten-decimal-digit
            // byte offsets. Never emit a syntactically wider entry: readers would
            // parse the following generation/free flag at the wrong position.
            if (!Number.isSafeInteger(pos) || pos < 0 || pos > 9_999_999_999) {
                throw new RangeError("Offset PDF excede el límite de diez dígitos de la tabla xref clásica");
            }
            offsets.push(pos);
            const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, "latin1"), o, Buffer.from("\nendobj\n", "latin1")]);
            parts.push(chunk);
            pos += chunk.length;
        });
        if (!Number.isSafeInteger(pos) || pos > 9_999_999_999) {
            throw new RangeError("startxref excede el límite de diez dígitos de la tabla xref clásica");
        }
        let xref = `xref\n0 ${this.objs.length + 1}\n0000000000 65535 f \n`;
        for (const o of offsets)
            xref += String(o).padStart(10, "0") + " 00000 n \n";
        const hex = id.toString("hex");
        xref += `trailer\n<< /Size ${this.objs.length + 1} /Root ${root} 0 R /Info ${info} 0 R /ID [<${hex}> <${hex}>] >>\nstartxref\n${pos}\n%%EOF\n`;
        parts.push(Buffer.from(xref, "latin1"));
        return Buffer.concat(parts);
    }
}
exports.PdfWriter = PdfWriter;
