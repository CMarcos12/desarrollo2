"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZipReader = void 0;
const node_zlib_1 = require("node:zlib");
const EOCD = 0x06054b50, CENTRAL = 0x02014b50, LOCAL = 0x04034b50, DESCRIPTOR = 0x08074b50;
const MAX_ENTRY_SIZE = 256 * 1024 * 1024;
function decodeEntryName(bytes, flags) {
    const utf8 = (flags & 0x0800) !== 0;
    const name = bytes.toString("utf8");
    if (utf8 && !Buffer.from(name, "utf8").equals(bytes))
        throw new Error("Nombre de entrada ZIP con UTF-8 inválido");
    if (!utf8 && bytes.some((byte) => byte > 0x7f))
        throw new Error("Nombre ZIP con codificación heredada no soportada");
    if (!name || name.startsWith("/") || name.includes("\\") || /[\u0000-\u001f\u007f]/.test(name) || /[:?#]/.test(name)) {
        throw new Error("Nombre de entrada ZIP no válido: " + JSON.stringify(name));
    }
    const path = name.endsWith("/") ? name.slice(0, -1) : name;
    if (!path || path.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
        throw new Error("Ruta de entrada ZIP no válida: " + JSON.stringify(name));
    }
    return name;
}
function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++)
            crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
}
function need(b, p, n) {
    if (!Number.isSafeInteger(p) || !Number.isSafeInteger(n) || p < 0 || n < 0 || p > b.length - n) {
        throw new Error("ZIP dañado: estructura truncada o fuera de límites");
    }
}
class ZipReader {
    buf;
    entries = new Map();
    centralOffset = 0;
    constructor(buf, options = {}) {
        this.buf = buf;
        const maxEntrySize = options.maxEntrySize ?? MAX_ENTRY_SIZE;
        const maxTotalUncompressedSize = options.maxTotalUncompressedSize ?? 512 * 1024 * 1024;
        const maxEntries = options.maxEntries ?? 100_000;
        for (const [label, value] of [["maxEntrySize", maxEntrySize], ["maxTotalUncompressedSize", maxTotalUncompressedSize], ["maxEntries", maxEntries]]) {
            if (!Number.isSafeInteger(value) || value < 0)
                throw new Error("Límite ZIP inválido: " + label);
        }
        if (!Buffer.isBuffer(buf) || buf.length < 22)
            throw new Error("No es un archivo ZIP/DOCX válido");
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
            const name = decodeEntryName(buf.subarray(p + 46, p + 46 + nl), flags);
            if (this.entries.has(name))
                throw new Error("ZIP dañado: nombre duplicado");
            this.entries.set(name, { method, crc, csize, usize, offset, flags, name });
            p += size;
        }
        if (p !== cdOffset + cdSize)
            throw new Error("ZIP dañado: tamaño del directorio central incorrecto");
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
        if (decodeEntryName(b.subarray(p + 30, p + 30 + nl), flags) !== e.name) {
            throw new Error("ZIP dañado: nombre local distinto del directorio central");
        }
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
                data = (0, node_zlib_1.inflateRawSync)(compressed, { maxOutputLength: Math.max(1, e.usize) });
            }
            catch {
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
    text(name) { return this.read(name)?.toString("utf8") ?? null; }
}
exports.ZipReader = ZipReader;
