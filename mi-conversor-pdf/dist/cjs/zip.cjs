"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZipReader = void 0;
const node_zlib_1 = require("node:zlib");
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++)
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[n] = c >>> 0;
}
function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data)
        crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}
/** Decodifica nombres sin aceptar UTF-8 roto ni rutas ZIP ambiguas. */
function decodeEntryName(bytes, flags) {
    const utf8 = (flags & 0x0800) !== 0;
    const name = bytes.toString("utf8");
    if (utf8 && !Buffer.from(name, "utf8").equals(bytes)) {
        throw new Error("Nombre de entrada ZIP con UTF-8 inválido");
    }
    if (!utf8 && bytes.some((byte) => byte > 0x7f)) {
        throw new Error("Nombre ZIP con codificación heredada no soportada");
    }
    if (!name || name.startsWith("/") || name.includes("\\") || /[\u0000-\u001f\u007f]/.test(name) || /[:?#]/.test(name)) {
        throw new Error(`Nombre de entrada ZIP no válido: ${JSON.stringify(name)}`);
    }
    const path = name.endsWith("/") ? name.slice(0, -1) : name;
    if (!path || path.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
        throw new Error(`Ruta de entrada ZIP no válida: ${JSON.stringify(name)}`);
    }
    return name;
}
/** Lector ZIP acotado y validado para paquetes OOXML/DOCX (almacenado y deflate). */
class ZipReader {
    buf;
    entries = new Map();
    centralOffset = 0;
    constructor(buf, options = {}) {
        this.buf = buf;
        const maxEntrySize = options.maxEntrySize ?? 256 * 1024 * 1024;
        const maxTotalUncompressedSize = options.maxTotalUncompressedSize ?? 512 * 1024 * 1024;
        const maxEntries = options.maxEntries ?? 100_000;
        for (const [label, value] of [["maxEntrySize", maxEntrySize], ["maxTotalUncompressedSize", maxTotalUncompressedSize], ["maxEntries", maxEntries]]) {
            if (!Number.isSafeInteger(value) || value < 0)
                throw new Error(`Límite ZIP inválido: ${label}`);
        }
        if (!Buffer.isBuffer(buf) || buf.length < 22)
            throw new Error("No es un archivo ZIP/DOCX válido");
        // El EOCD solo puede estar dentro de los últimos 65.535 bytes de comentario + 22 bytes fijos.
        let eocd = -1;
        const min = Math.max(0, buf.length - 22 - 0xffff);
        for (let p = buf.length - 22; p >= min; p--) {
            if (buf.readUInt32LE(p) !== 0x06054b50)
                continue;
            const commentLength = buf.readUInt16LE(p + 20);
            const candidateCentralSize = buf.readUInt32LE(p + 12);
            const candidateCentralOffset = buf.readUInt32LE(p + 16);
            // La firma también puede aparecer dentro del comentario ZIP. Exigir que
            // el comentario termine al final y que el directorio central llegue justo
            // hasta este EOCD evita aceptar esa firma interna como fin del archivo.
            if (p + 22 + commentLength === buf.length &&
                candidateCentralOffset + candidateCentralSize === p) {
                eocd = p;
                break;
            }
        }
        if (eocd < 0)
            throw new Error("No es un archivo ZIP/DOCX válido");
        const disk = buf.readUInt16LE(eocd + 4);
        const centralDisk = buf.readUInt16LE(eocd + 6);
        const diskEntries = buf.readUInt16LE(eocd + 8);
        const totalEntries = buf.readUInt16LE(eocd + 10);
        const centralSize = buf.readUInt32LE(eocd + 12);
        const centralOffset = buf.readUInt32LE(eocd + 16);
        if (disk !== 0 || centralDisk !== 0 || diskEntries !== totalEntries) {
            throw new Error("ZIP multidisco no soportado");
        }
        if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
            throw new Error("ZIP64 no soportado");
        }
        const centralEnd = centralOffset + centralSize;
        this.centralOffset = centralOffset;
        if (!Number.isSafeInteger(centralEnd) || centralOffset < 0 || centralEnd > eocd) {
            throw new Error("Directorio central ZIP fuera de los límites del archivo");
        }
        if (totalEntries > maxEntries)
            throw new Error(`El ZIP supera el máximo de entradas permitido (${maxEntries})`);
        let totalUncompressed = 0;
        let p = centralOffset;
        for (let i = 0; i < totalEntries; i++) {
            if (p + 46 > centralEnd || buf.readUInt32LE(p) !== 0x02014b50) {
                throw new Error("Directorio central ZIP dañado");
            }
            const flags = buf.readUInt16LE(p + 8);
            const method = buf.readUInt16LE(p + 10);
            const crc = buf.readUInt32LE(p + 16);
            const csize = buf.readUInt32LE(p + 20);
            const usize = buf.readUInt32LE(p + 24);
            const nameLength = buf.readUInt16LE(p + 28);
            const extraLength = buf.readUInt16LE(p + 30);
            const commentLength = buf.readUInt16LE(p + 32);
            const startDisk = buf.readUInt16LE(p + 34);
            const offset = buf.readUInt32LE(p + 42);
            const end = p + 46 + nameLength + extraLength + commentLength;
            if (end > centralEnd || nameLength === 0)
                throw new Error("Entrada ZIP truncada");
            if (startDisk !== 0)
                throw new Error("Entrada ZIP multidisco no soportada");
            if (csize === 0xffffffff || usize === 0xffffffff || offset === 0xffffffff) {
                throw new Error("ZIP64 no soportado");
            }
            // Este lector solo implementa ZIP almacenado/deflate sin cifrado ni
            // extensiones de datos parcheados. Rechazar bits no soportados evita
            // tratar contenido cifrado como si fueran bytes comprimidos ordinarios.
            // Solo se admiten los bits 1-2 (opciones deflate), 3 (descriptor)
            // y 11 (nombres UTF-8). El resto son extensiones/reservas no implementadas.
            const unsupportedFlags = flags & ~0x080e;
            if (unsupportedFlags !== 0)
                throw new Error(`Indicadores ZIP no soportados (0x${unsupportedFlags.toString(16)}): ${buf.toString("utf8", p + 46, p + 46 + nameLength)}`);
            if (method !== 0 && method !== 8)
                throw new Error(`Método de compresión ZIP no soportado: ${method}`);
            // Las opciones 1-2 solo tienen significado con deflate.
            if (method !== 8 && (flags & 0x0006) !== 0) {
                throw new Error(`Opciones deflate inválidas para método ZIP ${method}: ${buf.toString("utf8", p + 46, p + 46 + nameLength)}`);
            }
            // En ZIP almacenado, los tamaños comprimido y original son idénticos.
            if (method === 0 && csize !== usize) {
                throw new Error(`Tamaños comprimido y descomprimido incompatibles para entrada ZIP almacenada: ${buf.toString("utf8", p + 46, p + 46 + nameLength)}`);
            }
            if (usize > maxEntrySize)
                throw new Error(`La entrada ZIP ${buf.toString("utf8", p + 46, p + 46 + nameLength)} supera el tamaño descomprimido máximo (${maxEntrySize} bytes)`);
            totalUncompressed += usize;
            if (!Number.isSafeInteger(totalUncompressed) || totalUncompressed > maxTotalUncompressedSize) {
                throw new Error(`El ZIP supera el tamaño descomprimido acumulado máximo (${maxTotalUncompressedSize} bytes)`);
            }
            const name = decodeEntryName(buf.subarray(p + 46, p + 46 + nameLength), flags);
            if (this.entries.has(name))
                throw new Error(`Entrada ZIP duplicada: ${name}`);
            this.entries.set(name, { method, flags, crc, csize, usize, offset, name });
            p = end;
        }
        if (p !== centralEnd)
            throw new Error("Tamaño del directorio central ZIP inconsistente");
        // Validar todos los registros locales al abrir el paquete, no solo cuando
        // el consumidor solicita una entrada concreta.
        const localRanges = [];
        for (const entry of this.entries.values()) {
            const local = entry.offset;
            if (!Number.isSafeInteger(local) || local < 0 || local + 30 > centralOffset ||
                buf.readUInt32LE(local) !== 0x04034b50) {
                throw new Error(`Cabecera local ZIP dañada: ${entry.name}`);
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
                throw new Error(`Cabecera local ZIP incompatible: ${entry.name}`);
            }
            if (nameLength === 0 || dataStart > centralOffset ||
                decodeEntryName(buf.subarray(nameStart, nameStart + nameLength), localFlags) !== entry.name) {
                throw new Error(`Nombre o campos de cabecera local ZIP inconsistentes: ${entry.name}`);
            }
            if ((entry.flags & 0x0008) === 0 &&
                (localCrc !== entry.crc || localCsize !== entry.csize || localUsize !== entry.usize)) {
                throw new Error(`CRC o tamaños de cabecera local ZIP incompatibles: ${entry.name}`);
            }
            const dataEnd = dataStart + entry.csize;
            if (!Number.isSafeInteger(dataEnd) || dataEnd < dataStart || dataEnd > centralOffset) {
                throw new Error(`Datos ZIP fuera de los límites del archivo: ${entry.name}`);
            }
            let recordEnd = dataEnd;
            if ((entry.flags & 0x0008) !== 0) {
                const unsignedMatches = dataEnd + 12 <= centralOffset &&
                    buf.readUInt32LE(dataEnd) === entry.crc &&
                    buf.readUInt32LE(dataEnd + 4) === entry.csize &&
                    buf.readUInt32LE(dataEnd + 8) === entry.usize;
                const signedMatches = dataEnd + 16 <= centralOffset &&
                    buf.readUInt32LE(dataEnd) === 0x08074b50 &&
                    buf.readUInt32LE(dataEnd + 4) === entry.crc &&
                    buf.readUInt32LE(dataEnd + 8) === entry.csize &&
                    buf.readUInt32LE(dataEnd + 12) === entry.usize;
                if (unsignedMatches)
                    recordEnd += 12;
                else if (signedMatches)
                    recordEnd += 16;
                else
                    throw new Error(`Descriptor de datos ZIP incompatible: ${entry.name}`);
            }
            localRanges.push({ start: local, end: recordEnd, name: entry.name });
        }
        localRanges.sort((left, right) => left.start - right.start || left.end - right.end);
        for (let i = 1; i < localRanges.length; i++) {
            const previous = localRanges[i - 1];
            const current = localRanges[i];
            if (current.start < previous.end) {
                throw new Error(`Registros locales ZIP solapados: ${previous.name} y ${current.name}`);
            }
        }
    }
    has(name) { return this.entries.has(name); }
    names() { return [...this.entries.keys()]; }
    read(name) {
        const entry = this.entries.get(name);
        if (!entry)
            return null;
        const b = this.buf;
        const p = entry.offset;
        if (p < 0 || p + 30 > b.length || b.readUInt32LE(p) !== 0x04034b50) {
            throw new Error(`Cabecera local ZIP dañada: ${name}`);
        }
        const localFlags = b.readUInt16LE(p + 6);
        const localMethod = b.readUInt16LE(p + 8);
        const localCrc = b.readUInt32LE(p + 14);
        const localCsize = b.readUInt32LE(p + 18);
        const localUsize = b.readUInt32LE(p + 22);
        const localNameLength = b.readUInt16LE(p + 26);
        const localExtraLength = b.readUInt16LE(p + 28);
        const nameStart = p + 30;
        const dataStart = nameStart + localNameLength + localExtraLength;
        const dataEnd = dataStart + entry.csize;
        if (localFlags !== entry.flags || localMethod !== entry.method) {
            throw new Error(`Cabecera local ZIP incompatible: ${name}`);
        }
        // Sin bit 3, el encabezado local debe repetir CRC y tamaños del directorio central.
        // Con bit 3 activo, esos valores pueden estar en el descriptor posterior a los datos.
        if ((entry.flags & 0x0008) === 0 &&
            (localCrc !== entry.crc || localCsize !== entry.csize || localUsize !== entry.usize)) {
            throw new Error(`CRC o tamaños de cabecera local ZIP incompatibles: ${name}`);
        }
        if (dataStart > b.length || dataEnd > b.length || dataEnd < dataStart || dataEnd > this.centralOffset) {
            throw new Error(`Datos ZIP fuera de los límites del archivo: ${name}`);
        }
        const localName = decodeEntryName(b.subarray(nameStart, nameStart + localNameLength), localFlags);
        if (localName !== entry.name)
            throw new Error(`Nombre de entrada ZIP inconsistente: ${name}`);
        // El descriptor de datos (bit 3) va inmediatamente después del flujo comprimido.
        // Se admiten las variantes ZIP con firma 0x08074b50 y sin ella.
        if ((entry.flags & 0x0008) !== 0) {
            const unsignedMatches = dataEnd + 12 <= this.centralOffset &&
                b.readUInt32LE(dataEnd) === entry.crc &&
                b.readUInt32LE(dataEnd + 4) === entry.csize &&
                b.readUInt32LE(dataEnd + 8) === entry.usize;
            const signedMatches = dataEnd + 16 <= this.centralOffset &&
                b.readUInt32LE(dataEnd) === 0x08074b50 &&
                b.readUInt32LE(dataEnd + 4) === entry.crc &&
                b.readUInt32LE(dataEnd + 8) === entry.csize &&
                b.readUInt32LE(dataEnd + 12) === entry.usize;
            // Comprobar primero la forma sin firma evita confundir un CRC igual a 0x08074b50
            // con la firma opcional del descriptor.
            if (!unsignedMatches && !signedMatches) {
                throw new Error(`Descriptor de datos ZIP incompatible: ${name}`);
            }
        }
        const compressed = b.subarray(dataStart, dataEnd);
        let data;
        if (entry.method === 0) {
            data = Buffer.from(compressed);
        }
        else {
            try {
                data = (0, node_zlib_1.inflateRawSync)(compressed, { maxOutputLength: Math.max(1, entry.usize) });
            }
            catch (error) {
                const reason = error instanceof Error ? error.message : String(error);
                throw new Error(`No se pudo descomprimir la entrada ZIP ${name}: ${reason}`);
            }
        }
        if (data.length !== entry.usize) {
            throw new Error(`Tamaño descomprimido ZIP incorrecto: ${name}`);
        }
        if (crc32(data) !== entry.crc)
            throw new Error(`CRC-32 ZIP incorrecto: ${name}`);
        return data;
    }
    text(name) { return this.read(name)?.toString("utf8") ?? null; }
}
exports.ZipReader = ZipReader;
