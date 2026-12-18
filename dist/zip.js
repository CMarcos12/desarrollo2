import { inflateRawSync } from "node:zlib";
/** Lector mínimo de archivos ZIP (almacenado y deflate), suficiente para .docx. */
export class ZipReader {
    buf;
    entries = new Map();
    constructor(buf) {
        this.buf = buf;
        let e = buf.length - 22;
        while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50)
            e--;
        if (e < 0)
            throw new Error("No es un archivo ZIP/DOCX válido");
        const count = buf.readUInt16LE(e + 10);
        let p = buf.readUInt32LE(e + 16);
        for (let i = 0; i < count; i++) {
            if (buf.readUInt32LE(p) !== 0x02014b50)
                throw new Error("ZIP dañado");
            const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
            const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
            const offset = buf.readUInt32LE(p + 42);
            const name = buf.toString("utf8", p + 46, p + 46 + nlen);
            this.entries.set(name, { method, csize, offset });
            p += 46 + nlen + elen + clen;
        }
    }
    has(name) { return this.entries.has(name); }
    names() { return [...this.entries.keys()]; }
    read(name) {
        const e = this.entries.get(name);
        if (!e)
            return null;
        const b = this.buf, p = e.offset;
        if (b.readUInt32LE(p) !== 0x04034b50)
            throw new Error("ZIP dañado");
        const start = p + 30 + b.readUInt16LE(p + 26) + b.readUInt16LE(p + 28);
        const data = b.subarray(start, start + e.csize);
        if (e.method === 0)
            return Buffer.from(data);
        if (e.method === 8)
            return inflateRawSync(data);
        throw new Error(`Método de compresión ZIP no soportado: ${e.method}`);
    }
    text(name) { return this.read(name)?.toString("utf8") ?? null; }
}
