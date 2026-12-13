"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZipReader = void 0;
const node_zlib_1 = require("node:zlib");
const MAX_ENTRIES = 10_000;
const MAX_ENTRY_SIZE = 128 * 1024 * 1024;
const MAX_TOTAL_SIZE = 512 * 1024 * 1024;
const MAX_COMMENT = 0xffff;
const EOCD_MIN = 22;
const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
    }
    return table;
})();
function crc32(data) {
    let c = 0xffffffff;
    for (const byte of data)
        c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
class ZipReader {
    buf;
    entries = new Map();
    centralOffset = 0;
    constructor(buf) {
        this.buf = buf;
        if (!Buffer.isBuffer(buf) || buf.length < EOCD_MIN)
            throw new Error("No es un archivo ZIP/DOCX válido");
        // El EOCD solo puede estar dentro de los últimos 65.535 bytes de comentario + cabecera.
        let eocd = -1;
        const min = Math.max(0, buf.length - EOCD_MIN - MAX_COMMENT);
        for (let p = buf.length - EOCD_MIN; p >= min; p--) {
            if (buf.readUInt32LE(p) !== EOCD_SIG)
                continue;
            const commentLength = buf.readUInt16LE(p + 20);
            if (p + EOCD_MIN + commentLength === buf.length) {
                eocd = p;
                break;
            }
        }
        if (eocd < 0)
            throw new Error("ZIP inválido: no se encuentra el directorio central");
        const disk = buf.readUInt16LE(eocd + 4);
        const centralDisk = buf.readUInt16LE(eocd + 6);
        const diskCount = buf.readUInt16LE(eocd + 8);
        const count = buf.readUInt16LE(eocd + 10);
        const centralSize = buf.readUInt32LE(eocd + 12);
        const centralOffset = buf.readUInt32LE(eocd + 16);
        if (disk !== 0 || centralDisk !== 0 || diskCount !== count)
            throw new Error("ZIP multidisco no soportado");
        if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff)
            throw new Error("ZIP64 no está soportado");
        if (count > MAX_ENTRIES)
            throw new Error(`ZIP con demasiadas entradas (máximo ${MAX_ENTRIES})`);
        if (centralOffset + centralSize > eocd || centralOffset + centralSize < centralOffset)
            throw new Error("ZIP dañado: directorio central fuera de los límites");
        this.centralOffset = centralOffset;
        const centralEnd = centralOffset + centralSize;
        let p = centralOffset;
        let totalSize = 0;
        const localOffsets = new Set();
        for (let i = 0; i < count; i++) {
            if (p + 46 > centralOffset + centralSize || buf.readUInt32LE(p) !== CENTRAL_SIG)
                throw new Error("ZIP dañado: entrada del directorio central inválida");
            const flags = buf.readUInt16LE(p + 8);
            const method = buf.readUInt16LE(p + 10);
            const crc = buf.readUInt32LE(p + 16);
            const csize = buf.readUInt32LE(p + 20);
            const usize = buf.readUInt32LE(p + 24);
            const nlen = buf.readUInt16LE(p + 28);
            const elen = buf.readUInt16LE(p + 30);
            const clen = buf.readUInt16LE(p + 32);
            const startDisk = buf.readUInt16LE(p + 34);
            const offset = buf.readUInt32LE(p + 42);
            const end = p + 46 + nlen + elen + clen;
            if (end > centralOffset + centralSize || end < p)
                throw new Error("ZIP dañado: metadatos de entrada truncados");
            if (startDisk !== 0)
                throw new Error("ZIP multidisco no soportado");
            if (offset === 0xffffffff || csize === 0xffffffff || usize === 0xffffffff)
                throw new Error("ZIP64 no está soportado");
            if (offset >= centralOffset)
                throw new Error("ZIP dañado: la cabecera local apunta dentro del directorio central");
            if (localOffsets.has(offset))
                throw new Error("ZIP ambiguo: referencia duplicada a la misma cabecera local");
            localOffsets.add(offset);
            if (method !== 0 && method !== 8)
                throw new Error(`Método de compresión ZIP no soportado: ${method}`);
            // Solo se admiten UTF-8, descriptor de datos y las opciones estándar de DEFLATE.
            // Los bits de cifrado fuerte, datos parcheados y opciones reservadas alteran
            // la interpretación de los datos y no deben ignorarse silenciosamente.
            const supportedFlags = method === 8 ? 0x080e : 0x0808;
            if (flags & ~supportedFlags)
                throw new Error("ZIP usa indicadores generales no soportados (cifrado, formato extendido o bits reservados)");
            if (usize > MAX_ENTRY_SIZE)
                throw new Error(`Entrada ZIP demasiado grande (máximo ${MAX_ENTRY_SIZE} bytes)`);
            totalSize += usize;
            if (totalSize > MAX_TOTAL_SIZE)
                throw new Error(`Contenido ZIP descomprimido demasiado grande (máximo ${MAX_TOTAL_SIZE} bytes)`);
            const name = buf.toString("utf8", p + 46, p + 46 + nlen);
            if (this.entries.has(name))
                throw new Error(`ZIP ambiguo: entrada duplicada '${name}'`);
            this.entries.set(name, { method, flags, csize, usize, crc, offset });
            p = end;
        }
        if (p !== centralEnd)
            throw new Error("ZIP dañado: el tamaño del directorio central no coincide con sus entradas");
        // Comprueba que los registros locales ocupen regiones independientes.
        // Un directorio central puede apuntar a offsets distintos y aun así declarar
        // bloques comprimidos que se pisan entre sí o invaden la siguiente cabecera.
        const ordered = [...this.entries.values()].sort((a, b) => a.offset - b.offset);
        for (let i = 0; i < ordered.length; i++) {
            const entry = ordered[i];
            const local = entry.offset;
            if (local + 30 > centralOffset)
                throw new Error("ZIP dañado: cabecera local truncada");
            const nameLength = buf.readUInt16LE(local + 26);
            const extraLength = buf.readUInt16LE(local + 28);
            const dataStart = local + 30 + nameLength + extraLength;
            const dataEnd = dataStart + entry.csize;
            if (dataStart > centralOffset || dataEnd < dataStart || dataEnd > centralOffset)
                throw new Error("ZIP dañado: región de datos local fuera de los límites");
            let recordEnd = dataEnd;
            if (entry.flags & 0x0008) {
                if (recordEnd + 12 > centralOffset)
                    throw new Error("ZIP dañado: descriptor de datos truncado");
                recordEnd += buf.readUInt32LE(recordEnd) === 0x08074b50 ? 16 : 12;
                if (recordEnd > centralOffset)
                    throw new Error("ZIP dañado: descriptor de datos fuera de los límites");
            }
            const nextOffset = ordered[i + 1]?.offset ?? centralOffset;
            if (recordEnd > nextOffset)
                throw new Error("ZIP ambiguo: los registros locales se solapan");
        }
    }
    has(name) { return this.entries.has(name); }
    names() { return [...this.entries.keys()]; }
    read(name) {
        const e = this.entries.get(name);
        if (!e)
            return null;
        const b = this.buf, p = e.offset;
        if (p + 30 > b.length || b.readUInt32LE(p) !== LOCAL_SIG)
            throw new Error(`ZIP dañado: cabecera local inválida para '${name}'`);
        const localFlags = b.readUInt16LE(p + 6);
        const localMethod = b.readUInt16LE(p + 8);
        const nlen = b.readUInt16LE(p + 26);
        const elen = b.readUInt16LE(p + 28);
        const start = p + 30 + nlen + elen;
        const end = start + e.csize;
        if (localFlags !== e.flags || localMethod !== e.method)
            throw new Error(`ZIP dañado: cabecera local no coincide para '${name}'`);
        // Sin descriptor de datos, la cabecera local también debe coincidir con el directorio central.
        // Se omite esta comparación cuando el bit 3 está activo: en ese caso los valores
        // pueden estar en un descriptor posterior a los datos comprimidos.
        if (!(e.flags & 0x0008)) {
            const localCrc = b.readUInt32LE(p + 14);
            const localCsize = b.readUInt32LE(p + 18);
            const localUsize = b.readUInt32LE(p + 22);
            if (localCrc !== e.crc || localCsize !== e.csize || localUsize !== e.usize)
                throw new Error(`ZIP dañado: CRC o tamaños de cabecera local no coinciden para '${name}'`);
        }
        if (start > b.length || end > this.centralOffset || end < start)
            throw new Error(`ZIP dañado: datos truncados para '${name}'`);
        if (e.flags & 0x0008) {
            // El descriptor posterior a los datos puede llevar la firma opcional 0x08074b50.
            let descriptor = end;
            if (descriptor + 12 > this.centralOffset)
                throw new Error(`ZIP dañado: descriptor de datos truncado para '${name}'`);
            if (b.readUInt32LE(descriptor) === 0x08074b50)
                descriptor += 4;
            if (descriptor + 12 > this.centralOffset)
                throw new Error(`ZIP dañado: descriptor de datos truncado para '${name}'`);
            if (b.readUInt32LE(descriptor) !== e.crc ||
                b.readUInt32LE(descriptor + 4) !== e.csize ||
                b.readUInt32LE(descriptor + 8) !== e.usize)
                throw new Error(`ZIP dañado: descriptor de datos no coincide para '${name}'`);
        }
        const localName = b.toString("utf8", p + 30, p + 30 + nlen);
        if (localName !== name)
            throw new Error(`ZIP dañado: nombre local no coincide para '${name}'`);
        const data = b.subarray(start, end);
        let result;
        if (e.method === 0) {
            if (e.csize !== e.usize)
                throw new Error(`ZIP dañado: tamaño inválido para '${name}'`);
            result = Buffer.from(data);
        }
        else {
            try {
                result = (0, node_zlib_1.inflateRawSync)(data, { maxOutputLength: Math.max(1, e.usize) });
            }
            catch {
                throw new Error(`ZIP dañado o entrada excede el tamaño declarado: '${name}'`);
            }
        }
        if (result.length !== e.usize)
            throw new Error(`ZIP dañado: tamaño descomprimido incorrecto para '${name}'`);
        if (crc32(result) !== e.crc)
            throw new Error(`ZIP dañado: CRC32 incorrecto para '${name}'`);
        return result;
    }
    text(name) { return this.read(name)?.toString("utf8") ?? null; }
}
exports.ZipReader = ZipReader;
