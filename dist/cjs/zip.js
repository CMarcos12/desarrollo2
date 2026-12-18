"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZipReader = void 0;
const node_zlib_1 = require("node:zlib");
const EOCD = 0x06054b50, CENTRAL = 0x02014b50, LOCAL = 0x04034b50, DESCRIPTOR = 0x08074b50;
const MAX_ENTRY_SIZE = 256 * 1024 * 1024;
const CP437_HIGH = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";
/** ZIP define CP437 como codificación heredada cuando el bit UTF-8 no está activado. */
function decodeEntryName(bytes, flags) {
    const utf8 = (flags & 0x0800) !== 0;
    let name;
    if (utf8) {
        name = bytes.toString("utf8");
        if (!Buffer.from(name, "utf8").equals(bytes))
            throw new Error("Nombre de entrada ZIP con UTF-8 inválido");
    }
    else {
        name = Array.from(bytes, (byte) => byte < 0x80
            ? String.fromCharCode(byte)
            : CP437_HIGH[byte - 0x80]).join("");
    }
    if (!name || name.startsWith("/") || name.includes("\\") || /[\u0000-\u001f\u007f]/.test(name) || /[:?#]/.test(name)) {
        throw new Error("Nombre de entrada ZIP no válido: " + JSON.stringify(name));
    }
    const path = name.endsWith("/") ? name.slice(0, -1) : name;
    if (!path || path.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
        throw new Error("Ruta de entrada ZIP no válida: " + JSON.stringify(name));
    }
    return name;
}
// Tabla CRC-32/ISO-HDLC compartida: reduce ocho iteraciones por byte a una
// consulta y una operación XOR, importante al validar entradas ZIP grandes.
const CRC32_TABLE = new Uint32Array(256);
for (let value = 0; value < CRC32_TABLE.length; value++) {
    let crc = value;
    for (let bit = 0; bit < 8; bit++)
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    CRC32_TABLE[value] = crc >>> 0;
}
function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data)
        crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}
function need(b, p, n) {
    if (!Number.isSafeInteger(p) || !Number.isSafeInteger(n) || p < 0 || n < 0 || p > b.length - n) {
        throw new Error("ZIP dañado: estructura truncada o fuera de límites");
    }
}
/** Comprueba el encuadre TLV de cada campo extra ZIP antes de ignorar su contenido. */
function validateExtraFields(buf, start, length, entryName, kind) {
    const end = start + length;
    if (!Number.isSafeInteger(end) || start < 0 || end > buf.length) {
        throw new Error(`Campos extra ZIP fuera de límites (${kind}): ${entryName}`);
    }
    let offset = start;
    while (offset < end) {
        if (end - offset < 4) {
            throw new Error(`Campo extra ZIP truncado (${kind}): ${entryName}`);
        }
        const fieldLength = buf.readUInt16LE(offset + 2);
        offset += 4;
        if (fieldLength > end - offset) {
            throw new Error(`Longitud de campo extra ZIP fuera de límites (${kind}): ${entryName}`);
        }
        offset += fieldLength;
    }
}
/** Aplica Unicode Path 0x7075 solo con versión 1 y CRC coincidente. */
function decodeEntryNameWithUnicodePath(buf, start, length, rawName, flags) {
    // APPNOTE: cuando el bit 11 declara que el nombre ya está codificado en UTF-8,
    // ese nombre es autoritativo y el campo Unicode Path 0x7075 debe ignorarse.
    // No permitir que un extra obsoleto o contradictorio cambie la ruta efectiva.
    if ((flags & 0x0800) !== 0)
        return decodeEntryName(rawName, flags);
    const end = start + length;
    let name;
    let seen = false;
    for (let offset = start; offset < end;) {
        const id = buf.readUInt16LE(offset), fieldLength = buf.readUInt16LE(offset + 2), data = offset + 4;
        if (id === 0x7075) {
            if (seen)
                throw new Error("Campo Unicode Path ZIP duplicado");
            seen = true;
            if (fieldLength < 5)
                throw new Error("Campo Unicode Path ZIP truncado");
            if (buf[data] === 1 && buf.readUInt32LE(data + 1) === crc32(rawName))
                name = decodeEntryName(buf.subarray(data + 5, data + fieldLength), 0x0800);
        }
        offset = data + fieldLength;
    }
    return name === undefined ? decodeEntryName(rawName, flags) : name;
}
/**
 * XML declarations describe the bytes, not just the decoded JavaScript string.
 * This reader deliberately supports UTF-8 and UTF-16 only; accepting a
 * conflicting or unsupported declaration would silently corrupt OOXML text.
 */
function validateDeclaredXmlEncoding(decoded, entryName, actual, bigEndian) {
    const declaration = /^\uFEFF?<\?xml[ \t\n]+[^?]*\?>/i.exec(decoded)?.[0];
    if (!declaration)
        return decoded;
    const match = /[ \t\n]encoding[ \t\n]*=[ \t\n]*(["\'])([^"\']+)\1/i.exec(declaration);
    if (!match)
        return decoded;
    const label = match[2].toUpperCase();
    const compatible = actual === "utf8"
        ? label === "UTF-8"
        : label === "UTF-16" || (label === "UTF-16LE" && !bigEndian) || (label === "UTF-16BE" && bigEndian);
    if (!compatible) {
        throw new Error(`La entrada ZIP ${entryName} declara la codificación ${match[2]}, incompatible con sus bytes o no soportada.`);
    }
    return decoded;
}
class ZipReader {
    entries = new Map();
    centralOffset = 0;
    buf;
    constructor(buf, options = {}) {
        const maxEntrySize = options.maxEntrySize ?? MAX_ENTRY_SIZE;
        const maxTotalUncompressedSize = options.maxTotalUncompressedSize ?? 512 * 1024 * 1024;
        const maxEntries = options.maxEntries ?? 100_000;
        for (const [label, value] of [["maxEntrySize", maxEntrySize], ["maxTotalUncompressedSize", maxTotalUncompressedSize], ["maxEntries", maxEntries]]) {
            if (!Number.isSafeInteger(value) || value < 0)
                throw new Error("Límite ZIP inválido: " + label);
        }
        if (!Buffer.isBuffer(buf) || buf.length < 22)
            throw new Error("No es un archivo ZIP/DOCX válido");
        // Snapshot the archive: callers must not be able to mutate validated
        // central/local headers or compressed bytes after construction.
        this.buf = Buffer.from(buf);
        buf = this.buf;
        const min = Math.max(0, buf.length - 22 - 0xffff);
        let end = -1;
        // El comentario puede contener la firma EOCD. Exigimos comentario completo
        // y directorio central contiguo para no confundir esos bytes con el EOCD real.
        for (let p = buf.length - 22; p >= min; p--) {
            if (buf.readUInt32LE(p) !== EOCD)
                continue;
            const comment = buf.readUInt16LE(p + 20);
            const cdSize = buf.readUInt32LE(p + 12);
            const cdOffset = buf.readUInt32LE(p + 16);
            if (p + 22 + comment === buf.length && cdSize !== 0xffffffff &&
                cdOffset !== 0xffffffff && cdOffset + cdSize === p) {
                end = p;
                break;
            }
        }
        if (end < 0)
            throw new Error("No es un archivo ZIP/DOCX válido");
        need(buf, end, 22);
        const disk = buf.readUInt16LE(end + 4), cdDisk = buf.readUInt16LE(end + 6);
        const diskCount = buf.readUInt16LE(end + 8), count = buf.readUInt16LE(end + 10);
        const cdSize = buf.readUInt32LE(end + 12), cdOffset = buf.readUInt32LE(end + 16);
        const comment = buf.readUInt16LE(end + 20);
        need(buf, end + 22, comment);
        if (end + 22 + comment !== buf.length || disk !== 0 || cdDisk !== 0 || diskCount !== count) {
            throw new Error("ZIP dañado: directorio final inconsistente o ZIP multidisco");
        }
        if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
            throw new Error("ZIP64 no está soportado");
        }
        need(buf, cdOffset, cdSize);
        if (cdOffset + cdSize !== end)
            throw new Error("ZIP dañado: límites del directorio central inconsistentes");
        this.centralOffset = cdOffset;
        if (count > maxEntries)
            throw new Error("El ZIP supera el máximo de entradas permitido (" + maxEntries + ")");
        let totalUncompressed = 0;
        let p = cdOffset;
        for (let i = 0; i < count; i++) {
            need(buf, p, 46);
            if (buf.readUInt32LE(p) !== CENTRAL)
                throw new Error("ZIP dañado: entrada central inválida");
            const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
            const crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
            const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
            const diskNo = buf.readUInt16LE(p + 34), offset = buf.readUInt32LE(p + 42), size = 46 + nl + el + cl;
            need(buf, p, size);
            if (diskNo !== 0 || csize === 0xffffffff || usize === 0xffffffff || offset === 0xffffffff) {
                throw new Error("ZIP64 o entrada multidisco no está soportado");
            }
            if (flags & 0x41)
                throw new Error("ZIP cifrado no está soportado");
            const unsupportedFlags = flags & ~0x080e; // deflate options, descriptor and UTF-8 are supported.
            if (unsupportedFlags !== 0) {
                throw new Error(`Indicadores ZIP no soportados (0x${unsupportedFlags.toString(16)}): ${buf.toString("utf8", p + 46, p + 46 + nl)}`);
            }
            if (method !== 0 && method !== 8)
                throw new Error(`Método de compresión ZIP no soportado: ${method}`);
            if (method !== 8 && (flags & 0x0006) !== 0) {
                throw new Error(`Opciones deflate inválidas para método ZIP ${method}: ${buf.toString("utf8", p + 46, p + 46 + nl)}`);
            }
            if (usize > maxEntrySize)
                throw new Error("La entrada ZIP supera el tamaño descomprimido máximo (" + maxEntrySize + " bytes)");
            totalUncompressed += usize;
            if (!Number.isSafeInteger(totalUncompressed) || totalUncompressed > maxTotalUncompressedSize) {
                throw new Error("El ZIP supera el tamaño descomprimido acumulado máximo (" + maxTotalUncompressedSize + " bytes)");
            }
            const rawName = buf.subarray(p + 46, p + 46 + nl);
            const extraStart = p + 46 + nl;
            validateExtraFields(buf, extraStart, el, "ZIP central", "central");
            const name = decodeEntryNameWithUnicodePath(buf, extraStart, el, rawName, flags);
            if (this.entries.has(name))
                throw new Error("ZIP dañado: nombre duplicado");
            this.entries.set(name, { method, crc, csize, usize, offset, flags, name });
            p += size;
        }
        if (p !== cdOffset + cdSize)
            throw new Error("ZIP dañado: tamaño del directorio central incorrecto");
        // Validar todos los registros locales al abrir el paquete, incluso si el
        // consumidor nunca solicita una entrada concreta.
        const localRanges = [];
        for (const entry of this.entries.values()) {
            const local = entry.offset;
            if (!Number.isSafeInteger(local) || local < 0 || local + 30 > cdOffset || buf.readUInt32LE(local) !== LOCAL) {
                throw new Error("Cabecera local ZIP dañada: " + entry.name);
            }
            const localFlags = buf.readUInt16LE(local + 6);
            const localMethod = buf.readUInt16LE(local + 8);
            const localCrc = buf.readUInt32LE(local + 14);
            const localCsize = buf.readUInt32LE(local + 18);
            const localUsize = buf.readUInt32LE(local + 22);
            const nameLength = buf.readUInt16LE(local + 26);
            const extraLength = buf.readUInt16LE(local + 28);
            const nameStart = local + 30;
            const dataStart = nameStart + nameLength + extraLength;
            if (localFlags !== entry.flags || localMethod !== entry.method) {
                throw new Error("Cabecera local ZIP incompatible: " + entry.name);
            }
            const localExtraStart = nameStart + nameLength;
            if (nameLength === 0 || dataStart > cdOffset)
                throw new Error("Nombre o campos de cabecera local ZIP inconsistentes: " + entry.name);
            validateExtraFields(buf, localExtraStart, extraLength, entry.name, "local");
            if (decodeEntryNameWithUnicodePath(buf, localExtraStart, extraLength, buf.subarray(nameStart, nameStart + nameLength), localFlags) !== entry.name)
                throw new Error("Nombre o campos de cabecera local ZIP inconsistentes: " + entry.name);
            const descriptor = (entry.flags & 0x0008) !== 0;
            if (!descriptor && (localCrc !== entry.crc || localCsize !== entry.csize || localUsize !== entry.usize)) {
                throw new Error("CRC o tamaños de cabecera local ZIP incompatibles: " + entry.name);
            }
            if (descriptor && ((localCrc !== 0 && localCrc !== entry.crc) ||
                (localCsize !== 0 && localCsize !== entry.csize) || (localUsize !== 0 && localUsize !== entry.usize))) {
                throw new Error("Descriptor local ZIP inconsistente: " + entry.name);
            }
            const dataEnd = dataStart + entry.csize;
            if (!Number.isSafeInteger(dataEnd) || dataEnd < dataStart || dataEnd > cdOffset) {
                throw new Error("Datos ZIP fuera de los límites del archivo: " + entry.name);
            }
            let recordEnd = dataEnd;
            if (descriptor) {
                const unsignedMatches = dataEnd + 12 <= cdOffset &&
                    buf.readUInt32LE(dataEnd) === entry.crc &&
                    buf.readUInt32LE(dataEnd + 4) === entry.csize &&
                    buf.readUInt32LE(dataEnd + 8) === entry.usize;
                const signedMatches = dataEnd + 16 <= cdOffset &&
                    buf.readUInt32LE(dataEnd) === DESCRIPTOR &&
                    buf.readUInt32LE(dataEnd + 4) === entry.crc &&
                    buf.readUInt32LE(dataEnd + 8) === entry.csize &&
                    buf.readUInt32LE(dataEnd + 12) === entry.usize;
                if (unsignedMatches)
                    recordEnd += 12;
                else if (signedMatches)
                    recordEnd += 16;
                else
                    throw new Error("Descriptor de datos ZIP incompatible: " + entry.name);
            }
            localRanges.push({ start: local, end: recordEnd, name: entry.name });
        }
        localRanges.sort((left, right) => left.start - right.start || left.end - right.end);
        for (let i = 1; i < localRanges.length; i++) {
            const previous = localRanges[i - 1];
            const current = localRanges[i];
            if (current.start < previous.end) {
                throw new Error("Registros locales ZIP solapados: " + previous.name + " y " + current.name);
            }
        }
    }
    has(name) { return this.entries.has(name); }
    names() { return [...this.entries.keys()]; }
    read(name) {
        const e = this.entries.get(name);
        if (!e)
            return null;
        const b = this.buf, p = e.offset;
        need(b, p, 30);
        if (b.readUInt32LE(p) !== LOCAL)
            throw new Error("ZIP dañado: cabecera local inválida");
        const flags = b.readUInt16LE(p + 6), method = b.readUInt16LE(p + 8);
        const nl = b.readUInt16LE(p + 26), el = b.readUInt16LE(p + 28), start = p + 30 + nl + el;
        need(b, p + 30, nl + el);
        need(b, start, e.csize);
        if (start + e.csize > this.centralOffset || method !== e.method || flags !== e.flags) {
            throw new Error("ZIP dañado: cabecera local incompatible");
        }
        if (decodeEntryNameWithUnicodePath(b, p + 30 + nl, el, b.subarray(p + 30, p + 30 + nl), flags) !== e.name)
            throw new Error("ZIP dañado: nombre local distinto del directorio central");
        const descriptor = !!(e.flags & 0x08);
        const localCrc = b.readUInt32LE(p + 14), localCsize = b.readUInt32LE(p + 18), localUsize = b.readUInt32LE(p + 22);
        if (!descriptor && (localCrc !== e.crc || localCsize !== e.csize || localUsize !== e.usize)) {
            throw new Error("ZIP dañado: tamaños o CRC de cabecera local inconsistentes");
        }
        if (descriptor && ((localCrc !== 0 && localCrc !== e.crc) ||
            (localCsize !== 0 && localCsize !== e.csize) || (localUsize !== 0 && localUsize !== e.usize))) {
            throw new Error("ZIP dañado: descriptor local inconsistente");
        }
        if (descriptor) {
            const dp = start + e.csize;
            need(b, dp, 12);
            // La firma del descriptor es opcional. El CRC puede coincidir legítimamente
            // con esos mismos cuatro bytes, por lo que se prueban ambas disposiciones.
            const matchesDescriptor = (offset) => offset + 12 <= this.centralOffset &&
                b.readUInt32LE(offset) === e.crc &&
                b.readUInt32LE(offset + 4) === e.csize &&
                b.readUInt32LE(offset + 8) === e.usize;
            const withoutSignature = matchesDescriptor(dp);
            const withSignature = b.readUInt32LE(dp) === DESCRIPTOR && matchesDescriptor(dp + 4);
            if (!withoutSignature && !withSignature) {
                throw new Error("ZIP dañado: descriptor de datos no coincide con el directorio central");
            }
        }
        const compressed = b.subarray(start, start + e.csize);
        let data;
        if (e.method === 0) {
            if (e.csize !== e.usize)
                throw new Error("ZIP dañado: tamaño almacenado inconsistente");
            data = Buffer.from(compressed);
        }
        else if (e.method === 8) {
            try {
                // info:true exposes the number of compressed input bytes consumed.
                // ZIP's compressed-size field delimits the DEFLATE stream exactly;
                // accepting ignored trailing bytes makes malformed payloads ambiguous.
                const result = (0, node_zlib_1.inflateRawSync)(compressed, {
                    maxOutputLength: Math.max(1, e.usize),
                    info: true,
                });
                if (result.engine.bytesWritten !== compressed.length) {
                    throw new Error("ZIP dañado: datos sobrantes después del flujo deflate");
                }
                data = result.buffer;
            }
            catch (error) {
                if (error instanceof Error && error.message.includes("datos sobrantes"))
                    throw error;
                throw new Error("ZIP dañado: flujo deflate inválido o tamaño descomprimido excesivo");
            }
        }
        else {
            throw new Error(`Método de compresión ZIP no soportado: ${e.method}`);
        }
        if (data.length !== e.usize)
            throw new Error("ZIP dañado: tamaño descomprimido incorrecto");
        if (crc32(data) !== e.crc)
            throw new Error("ZIP dañado: CRC-32 incorrecto");
        return data;
    }
    text(name) {
        const data = this.read(name);
        if (data === null)
            return null;
        // OPC/OOXML XML parts may use UTF-8 or UTF-16. Detect UTF-16 byte order
        // from its BOM when present, or from the XML '<' byte signature otherwise.
        // Keep UTF-8 as the default for ordinary ZIP text entries.
        let payload = data;
        let encoding = "utf8";
        let bigEndian = false;
        if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
            payload = data.subarray(2);
            encoding = "utf16le";
        }
        else if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) {
            payload = data.subarray(2);
            encoding = "utf16le";
            bigEndian = true;
        }
        else if (data.length >= 4 && data[0] === 0x3c && data[1] === 0x00 && data[3] === 0x00) {
            encoding = "utf16le";
        }
        else if (data.length >= 4 && data[0] === 0x00 && data[1] === 0x3c && data[2] === 0x00) {
            encoding = "utf16le";
            bigEndian = true;
        }
        if (encoding === "utf16le") {
            if ((payload.length & 1) !== 0) {
                throw new Error(`La entrada ZIP ${name} no contiene UTF-16 válido (longitud impar).`);
            }
            if (bigEndian)
                payload = Buffer.from(payload).swap16();
            const decoded = payload.toString("utf16le");
            if (!Buffer.from(decoded, "utf16le").equals(payload)) {
                throw new Error(`La entrada ZIP ${name} no contiene UTF-16 válido.`);
            }
            return validateDeclaredXmlEncoding(decoded, name, "utf16", bigEndian);
        }
        const decoded = data.toString("utf8");
        // Buffer's UTF-8 decoder replaces malformed byte sequences with U+FFFD.
        // Reject lossy decoding instead of silently changing document text,
        // relationship targets or metadata.
        if (!Buffer.from(decoded, "utf8").equals(data)) {
            throw new Error(`La entrada ZIP ${name} no contiene UTF-8 válido.`);
        }
        return validateDeclaredXmlEncoding(decoded, name, "utf8", false);
    }
}
exports.ZipReader = ZipReader;
