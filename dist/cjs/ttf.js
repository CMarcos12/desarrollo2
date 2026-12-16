"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TtfFont = void 0;
class TtfFont {
    sourceData;
    /** Copia aislada de los bytes originales; no expone el buffer interno mutable. */
    get data() { return Buffer.from(this.sourceData); }
    tableRecords = new Map();
    /** Copia de los registros de tabla; editarla no altera los offsets internos. */
    get tables() {
        return new Map([...this.tableRecords].map(([tag, record]) => [tag, { ...record }]));
    }
    unitsPerEm = 1000;
    ascent = 0;
    descent = 0;
    capHeight = 0;
    bbox = [0, 0, 0, 0];
    italicAngle = 0;
    isFixedPitch = false;
    numGlyphs = 0;
    numHMetrics = 0;
    /** Ascenso/descenso de línea (métricas Win de OS/2, como usa Word). */
    lineAscent = 0;
    lineDescent = 0;
    fsType = 0;
    isCollection = false;
    sfntOffset = 0;
    postScriptName = "Font";
    locaLong = false;
    /** Tras `subset()`: glifo original → glifo nuevo. */
    lastSubsetMap = new Map();
    lookup = () => 0;
    cache = new Map();
    /** true si los contornos son CFF (.otf) en lugar de glyf. */
    isCff = false;
    /** true si el CFF es CID-keyed (p. ej. Noto Sans CJK): los códigos del PDF son CID, no GID. */
    cffCidKeyed = false;
    cff = null;
    constructor(data, index = 0) {
        if (!Buffer.isBuffer(data) || data.length < 12)
            throw new Error("Fuente dañada: cabecera SFNT truncada");
        // Keep a private snapshot: lazy glyph/table reads and later font embedding
        // must not observe mutations to the caller's original Buffer.
        this.sourceData = Buffer.from(data);
        data = this.sourceData;
        let base = 0;
        let tag = data.readUInt32BE(0);
        if (tag === 0x74746366) { // colección .ttc
            this.isCollection = true;
            if (data.length < 12)
                throw new Error("Fuente dañada: cabecera TTC truncada");
            const num = data.readUInt32BE(8);
            if (!num || num > 4096 || !Number.isSafeInteger(index) || index < 0 || index >= num) {
                throw new Error(`La colección tiene ${num} fuentes; índice ${index} no válido`);
            }
            if (12 + num * 4 > data.length)
                throw new Error("Fuente dañada: directorio TTC truncado");
            base = data.readUInt32BE(12 + index * 4);
            if (base > data.length - 12)
                throw new Error("Fuente dañada: offset SFNT fuera de la colección");
            tag = data.readUInt32BE(base);
        }
        this.sfntOffset = base;
        if (tag === 0x4f54544f)
            this.isCff = true;
        else if (tag !== 0x00010000 && tag !== 0x74727565)
            throw new Error("Archivo de fuente no válido (se esperaba TrueType u OpenType)");
        const n = data.readUInt16BE(base + 4);
        if (!n || n > 4096 || base + 12 + n * 16 > data.length)
            throw new Error("Fuente dañada: directorio de tablas truncado o excesivo");
        for (let i = 0; i < n; i++) {
            const p = base + 12 + i * 16;
            const name = data.toString("latin1", p, p + 4);
            const offset = data.readUInt32BE(p + 8), length = data.readUInt32BE(p + 12);
            if (offset > data.length || length > data.length - offset)
                throw new Error(`Fuente dañada: tabla '${name}' fuera de los límites`);
            if (this.tableRecords.has(name))
                throw new Error(`Fuente dañada: tabla '${name}' duplicada`);
            this.tableRecords.set(name, { offset, length });
        }
        const required = ["head", "hhea", "maxp", "hmtx", "cmap", ...(this.isCff ? ["CFF "] : ["loca", "glyf"])];
        for (const t of required)
            if (!this.tableRecords.has(t))
                throw new Error(`Falta la tabla '${t}' en la fuente`);
        const headTable = this.tableRecords.get("head"), hheaTable = this.tableRecords.get("hhea");
        const maxpTable = this.tableRecords.get("maxp"), hmtxTable = this.tableRecords.get("hmtx");
        const cmapTable = this.tableRecords.get("cmap");
        if (headTable.length < 54 || hheaTable.length < 36 || maxpTable.length < 6 || cmapTable.length < 4) {
            throw new Error("Fuente dañada: una tabla SFNT obligatoria está truncada");
        }
        const unitsPerEm = data.readUInt16BE(headTable.offset + 18);
        if (unitsPerEm < 16 || unitsPerEm > 16384)
            throw new Error("Fuente dañada: unitsPerEm fuera del rango TrueType");
        const glyphCount = data.readUInt16BE(maxpTable.offset + 4);
        const metricCount = data.readUInt16BE(hheaTable.offset + 34);
        if (!glyphCount || !metricCount || metricCount > glyphCount)
            throw new Error("Fuente dañada: recuento de glifos o métricas horizontales inconsistente");
        const requiredHmtx = metricCount * 4 + (glyphCount - metricCount) * 2;
        if (hmtxTable.length < requiredHmtx)
            throw new Error("Fuente dañada: tabla hmtx insuficiente para sus glifos");
        if (!this.isCff) {
            const locaTable = this.tableRecords.get("loca"), locaFormat = data.readInt16BE(headTable.offset + 50);
            if (locaFormat !== 0 && locaFormat !== 1)
                throw new Error("Fuente dañada: formato de tabla loca desconocido");
            const requiredLoca = (glyphCount + 1) * (locaFormat === 1 ? 4 : 2);
            if (locaTable.length < requiredLoca)
                throw new Error("Fuente dañada: tabla loca truncada");
        }
        const os2Table = this.tableRecords.get("OS/2");
        if (os2Table && os2Table.length < 10)
            throw new Error("Fuente dañada: tabla OS/2 truncada");
        const postTable = this.tableRecords.get("post");
        if (postTable && postTable.length < 16)
            throw new Error("Fuente dañada: tabla post truncada");
        if (this.isCff) {
            const cffTable = this.tableRecords.get("CFF ");
            if (cffTable.length < 4)
                throw new Error("Fuente dañada: tabla CFF truncada");
            this.parseCff();
        }
        const head = this.tableRecords.get("head").offset;
        this.unitsPerEm = data.readUInt16BE(head + 18);
        this.bbox = [
            data.readInt16BE(head + 36), data.readInt16BE(head + 38),
            data.readInt16BE(head + 40), data.readInt16BE(head + 42),
        ];
        this.locaLong = !this.isCff && data.readInt16BE(head + 50) === 1;
        const hhea = this.tableRecords.get("hhea").offset;
        this.ascent = data.readInt16BE(hhea + 4);
        this.descent = data.readInt16BE(hhea + 6);
        this.numHMetrics = data.readUInt16BE(hhea + 34);
        this.numGlyphs = data.readUInt16BE(this.tableRecords.get("maxp").offset + 4);
        const os2 = this.tableRecords.get("OS/2");
        this.lineAscent = this.ascent;
        this.lineDescent = -this.descent;
        this.capHeight = Math.round(this.ascent * 0.7);
        if (os2) {
            this.fsType = data.readUInt16BE(os2.offset + 8);
            if (os2.length >= 78) {
                const useTypo = (data.readUInt16BE(os2.offset + 62) & 0x80) !== 0;
                const wa = data.readUInt16BE(os2.offset + 74), wd = data.readUInt16BE(os2.offset + 76);
                if (useTypo) {
                    this.lineAscent = data.readInt16BE(os2.offset + 68);
                    this.lineDescent = -data.readInt16BE(os2.offset + 70);
                }
                else if (wa + wd > 0) {
                    this.lineAscent = wa;
                    this.lineDescent = wd;
                }
            }
            const ver = data.readUInt16BE(os2.offset);
            if (ver >= 2 && os2.length >= 90) {
                const ch = data.readInt16BE(os2.offset + 88);
                if (ch > 0)
                    this.capHeight = ch;
            }
        }
        const post = this.tableRecords.get("post");
        if (post) {
            this.italicAngle = Math.round((data.readInt32BE(post.offset + 4) / 65536) * 100) / 100;
            this.isFixedPitch = data.readUInt32BE(post.offset + 12) !== 0;
        }
        this.parseName();
        this.parseCmap();
        // OS/2 fsType: 0x0002 prohíbe incrustar; 0x0200 solo permite bitmaps;
        // 0x0100 permite incrustar, pero prohíbe crear subconjuntos.
        if (this.fsType & 0x0002)
            throw new Error("Esta fuente prohíbe su incrustación en documentos (fsType). Usa otra fuente.");
        if (this.fsType & 0x0200)
            throw new Error("Esta fuente solo permite incrustación de mapas de bits (fsType); el conversor necesita contornos vectoriales.");
    }
    parseName() {
        const t = this.tableRecords.get("name");
        if (!t)
            return;
        const d = this.sourceData;
        const count = d.readUInt16BE(t.offset + 2);
        const strOff = t.offset + d.readUInt16BE(t.offset + 4);
        for (let i = 0; i < count; i++) {
            const p = t.offset + 6 + i * 12;
            const platform = d.readUInt16BE(p);
            const nameId = d.readUInt16BE(p + 6);
            if (nameId !== 6)
                continue;
            const len = d.readUInt16BE(p + 8);
            const off = strOff + d.readUInt16BE(p + 10);
            let s = platform === 3 || platform === 0
                ? Buffer.from(d.subarray(off, off + len)).swap16().toString("utf16le")
                : d.toString("latin1", off, off + len);
            s = s.replace(/[^A-Za-z0-9-]/g, "");
            if (s) {
                this.postScriptName = s;
                return;
            }
        }
    }
    parseCmap() {
        const t = this.tableRecords.get("cmap");
        const d = this.sourceData;
        const end = t.offset + t.length;
        const fail = () => { throw new Error("Fuente dañada: tabla cmap Unicode truncada o inconsistente"); };
        if (t.length < 4 || d.readUInt16BE(t.offset) !== 0)
            fail();
        const n = d.readUInt16BE(t.offset + 2);
        if (4 + n * 8 > t.length)
            fail();
        let best = null;
        for (let i = 0; i < n; i++) {
            const p = t.offset + 4 + i * 8;
            const plat = d.readUInt16BE(p), enc = d.readUInt16BE(p + 2);
            const relative = d.readUInt32BE(p + 4);
            if (relative > t.length - 2)
                fail();
            const off = t.offset + relative;
            const format = d.readUInt16BE(off);
            let score = 0;
            if (format === 12 && ((plat === 3 && enc === 10) || plat === 0))
                score = 4;
            else if (format === 4 && plat === 3 && enc === 1)
                score = 3;
            else if (format === 4 && plat === 0)
                score = 2;
            else if (format === 12)
                score = 1;
            if (!score)
                continue;
            let length = 0;
            if (format === 12) {
                if (relative > t.length - 16)
                    fail();
                length = d.readUInt32BE(off + 4);
                if (length < 16 || length > end - off || d.readUInt16BE(off + 2) !== 0)
                    fail();
                const groups = d.readUInt32BE(off + 12);
                if (groups > Math.floor((length - 16) / 12))
                    fail();
                let previousEnd = -1;
                for (let group = 0; group < groups; group++) {
                    const q = off + 16 + group * 12;
                    const start = d.readUInt32BE(q), finish = d.readUInt32BE(q + 4), firstGlyph = d.readUInt32BE(q + 8);
                    if (start > finish || finish > 0x10ffff || start <= previousEnd ||
                        firstGlyph + (finish - start) >= this.numGlyphs)
                        fail();
                    previousEnd = finish;
                }
            }
            else {
                if (relative > t.length - 7)
                    fail();
                length = d.readUInt16BE(off + 2);
                if (length < 16 || length > end - off)
                    fail();
                const segX2 = d.readUInt16BE(off + 6);
                if (!segX2 || (segX2 & 1))
                    fail();
                const segments = segX2 / 2;
                if (16 + segments * 8 > length)
                    fail();
                const endO = off + 14, startO = endO + segX2 + 2;
                const deltaO = startO + segX2, rangeO = deltaO + segX2;
                if (d.readUInt16BE(startO - 2) !== 0)
                    fail();
                let previousEnd = -1;
                for (let segment = 0; segment < segments; segment++) {
                    const start = d.readUInt16BE(startO + segment * 2);
                    const finish = d.readUInt16BE(endO + segment * 2);
                    const range = d.readUInt16BE(rangeO + segment * 2);
                    if (start > finish || finish <= previousEnd)
                        fail();
                    previousEnd = finish;
                    if (range) {
                        const first = rangeO + segment * 2 + range;
                        const last = first + (finish - start) * 2;
                        if (first < rangeO + segments * 2 || last + 2 > off + length)
                            fail();
                        for (let cp = start; cp <= finish; cp++) {
                            const glyph = d.readUInt16BE(first + (cp - start) * 2);
                            if (glyph && ((glyph + d.readInt16BE(deltaO + segment * 2)) & 0xffff) >= this.numGlyphs)
                                fail();
                        }
                    }
                    else {
                        const delta = d.readInt16BE(deltaO + segment * 2);
                        if (((start + delta) & 0xffff) >= this.numGlyphs || ((finish + delta) & 0xffff) >= this.numGlyphs)
                            fail();
                    }
                }
                if (d.readUInt16BE(endO + (segments - 1) * 2) !== 0xffff)
                    fail();
            }
            if (!best || score > best.score)
                best = { off, format, length, score };
        }
        if (!best)
            throw new Error("La fuente no tiene una tabla cmap Unicode utilizable");
        const off = best.off;
        if (best.format === 12) {
            const groups = d.readUInt32BE(off + 12);
            this.lookup = (cp) => {
                if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff)
                    return 0;
                let lo = 0, hi = groups - 1;
                while (lo <= hi) {
                    const mid = (lo + hi) >> 1;
                    const g = off + 16 + mid * 12;
                    const s = d.readUInt32BE(g), e = d.readUInt32BE(g + 4);
                    if (cp < s)
                        hi = mid - 1;
                    else if (cp > e)
                        lo = mid + 1;
                    else
                        return d.readUInt32BE(g + 8) + (cp - s);
                }
                return 0;
            };
        }
        else {
            const segX2 = d.readUInt16BE(off + 6);
            const seg = segX2 / 2;
            const endO = off + 14, startO = endO + segX2 + 2, deltaO = startO + segX2, rangeO = deltaO + segX2;
            this.lookup = (cp) => {
                if (!Number.isInteger(cp) || cp < 0 || cp > 0xffff)
                    return 0;
                let lo = 0, hi = seg - 1;
                while (lo <= hi) {
                    const mid = (lo + hi) >> 1;
                    const end = d.readUInt16BE(endO + mid * 2);
                    const start = d.readUInt16BE(startO + mid * 2);
                    if (cp < start)
                        hi = mid - 1;
                    else if (cp > end)
                        lo = mid + 1;
                    else {
                        const delta = d.readInt16BE(deltaO + mid * 2);
                        const ro = d.readUInt16BE(rangeO + mid * 2);
                        if (ro === 0)
                            return (cp + delta) & 0xffff;
                        const gp = rangeO + mid * 2 + ro + (cp - start) * 2;
                        const g = d.readUInt16BE(gp);
                        return g === 0 ? 0 : (g + delta) & 0xffff;
                    }
                }
                return 0;
            };
        }
    }
    /** Contenido crudo de una tabla (o null). */
    table(tag) {
        const t = this.tableRecords.get(tag);
        return t ? Buffer.from(this.sourceData.subarray(t.offset, t.offset + t.length)) : null;
    }
    hasGlyph(cp) { return this.glyphId(cp) !== 0; }
    /** true cuando OS/2 fsType prohíbe crear subconjuntos de esta fuente. */
    get noSubsetting() { return (this.fsType & 0x0100) !== 0; }
    /** Código de carácter que se escribe en el PDF para un glifo (GID, o CID en CFF CID-keyed). */
    codeOf(gid) {
        return this.cffCidKeyed && this.cff ? this.cff.cids[gid] ?? 0 : gid;
    }
    parseCff() {
        const b = this.table("CFF ");
        const idx = (o) => {
            const count = b.readUInt16BE(o);
            if (!count)
                return { count: 0, offs: [], data: o + 2, end: o + 2 };
            const sz = b[o + 2];
            const offs = [];
            for (let i = 0; i <= count; i++) {
                let v = 0;
                for (let k = 0; k < sz; k++)
                    v = v * 256 + b[o + 3 + i * sz + k];
                offs.push(v);
            }
            const data = o + 3 + (count + 1) * sz - 1;
            return { count, offs, data, end: data + offs[count] };
        };
        const name = idx(b[2]);
        const top = idx(name.end);
        const dict = b.subarray(top.data + top.offs[0], top.data + top.offs[1]);
        const ops = new Map();
        let st = [];
        for (let i = 0; i < dict.length;) {
            const c = dict[i];
            if (c <= 21) {
                const op = c === 12 ? 1200 + dict[++i] : c;
                i++;
                ops.set(op, st);
                st = [];
            }
            else if (c === 28) {
                st.push(dict.readInt16BE(i + 1));
                i += 3;
            }
            else if (c === 29) {
                st.push(dict.readInt32BE(i + 1));
                i += 5;
            }
            else if (c === 30) {
                i++;
                while (i < dict.length && (dict[i] & 0x0f) !== 0x0f && (dict[i] >> 4) !== 0x0f)
                    i++;
                i++;
                st.push(0);
            }
            else if (c >= 32 && c <= 246) {
                st.push(c - 139);
                i++;
            }
            else if (c >= 247 && c <= 250) {
                st.push((c - 247) * 256 + dict[i + 1] + 108);
                i += 2;
            }
            else {
                st.push(-(c - 251) * 256 - dict[i + 1] - 108);
                i += 2;
            }
        }
        const csOff = ops.get(17)?.[0];
        if (!csOff)
            throw new Error("CFF sin CharStrings");
        const cs = idx(csOff);
        this.cffCidKeyed = ops.has(1230);
        const cids = [0];
        const chOff = ops.get(15)?.[0] ?? 0;
        if (this.cffCidKeyed && chOff > 2) {
            const fmt = b[chOff];
            let p = chOff + 1;
            if (fmt === 0)
                for (let g = 1; g < cs.count; g++) {
                    cids.push(b.readUInt16BE(p));
                    p += 2;
                }
            else
                while (cids.length < cs.count) {
                    const first = b.readUInt16BE(p);
                    p += 2;
                    const left = fmt === 1 ? b[p++] : (p += 2, b.readUInt16BE(p - 2));
                    for (let k = 0; k <= left && cids.length < cs.count; k++)
                        cids.push(first + k);
                }
        }
        this.cff = { csStart: cs.data, csOffsets: cs.offs, cids };
    }
    /** Tabla CFF con los glifos no usados vaciados (se mantienen los mismos números de glifo). */
    subsetCff(used) {
        if (this.noSubsetting)
            throw new Error("La licencia de esta fuente prohíbe crear subconjuntos (OS/2 fsType 0x0100).");
        const out = Buffer.from(this.table("CFF "));
        const { csStart, csOffsets } = this.cff;
        used.add(0);
        for (let g = 0; g + 1 < csOffsets.length; g++) {
            if (used.has(g))
                continue;
            const s = csStart + csOffsets[g], e = csStart + csOffsets[g + 1];
            if (e > s) {
                out.fill(0, s, e);
                out[s] = 0x0e;
            } // endchar
        }
        return out;
    }
    glyphId(cp) {
        let g = this.cache.get(cp);
        if (g === undefined) {
            g = this.lookup(cp);
            this.cache.set(cp, g);
        }
        return g;
    }
    advance(gid) {
        const hm = this.tableRecords.get("hmtx").offset;
        const i = gid < this.numHMetrics ? gid : this.numHMetrics - 1;
        return this.sourceData.readUInt16BE(hm + i * 4);
    }
    textWidth(text, size) {
        let w = 0;
        for (const ch of text)
            w += this.advance(this.glyphId(ch.codePointAt(0)));
        return (w * size) / this.unitsPerEm;
    }
    readLoca() {
        const t = this.tableRecords.get("loca");
        const out = [];
        const glyfLength = this.tableRecords.get("glyf").length;
        for (let i = 0; i <= this.numGlyphs; i++) {
            const offset = this.locaLong ? this.sourceData.readUInt32BE(t.offset + i * 4) : this.sourceData.readUInt16BE(t.offset + i * 2) * 2;
            if (offset < (out[out.length - 1] ?? 0) || offset > glyfLength) {
                throw new Error("Fuente dañada: offsets de loca desordenados o fuera de glyf");
            }
            out.push(offset);
        }
        return out;
    }
    /**
     * Extrae una cara TTC como SFNT autónomo sin eliminar tablas ni glifos.
     * DSIG se omite porque su firma deja de ser válida al reconstruir el contenedor.
     */
    fullFont() {
        if (!this.isCollection)
            return Buffer.from(this.sourceData);
        const entries = [...this.tableRecords.entries()]
            .filter(([tag]) => tag !== "DSIG")
            .map(([tag, table]) => [tag, Buffer.from(this.sourceData.subarray(table.offset, table.offset + table.length))]);
        const head = entries.find(([tag]) => tag === "head");
        if (!head || head[1].length < 12)
            throw new Error("Fuente TTC dañada: falta una tabla head válida.");
        head[1].writeUInt32BE(0, 8);
        entries.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
        const count = entries.length;
        let power = 1, selector = 0;
        while (power * 2 <= count) {
            power *= 2;
            selector++;
        }
        let offset = 12 + count * 16;
        const header = Buffer.alloc(offset);
        header.writeUInt32BE(this.sourceData.readUInt32BE(this.sfntOffset), 0);
        header.writeUInt16BE(count, 4);
        header.writeUInt16BE(power * 16, 6);
        header.writeUInt16BE(selector, 8);
        header.writeUInt16BE(count * 16 - power * 16, 10);
        const bodies = [];
        let headOffset = -1;
        entries.forEach(([tag, table], index) => {
            const padded = Buffer.alloc((table.length + 3) & ~3);
            table.copy(padded);
            let checksum = 0;
            for (let p = 0; p < padded.length; p += 4)
                checksum = (checksum + padded.readUInt32BE(p)) >>> 0;
            const record = 12 + index * 16;
            header.write(tag, record, "latin1");
            header.writeUInt32BE(checksum, record + 4);
            header.writeUInt32BE(offset, record + 8);
            header.writeUInt32BE(table.length, record + 12);
            if (tag === "head")
                headOffset = offset;
            bodies.push(padded);
            offset += padded.length;
        });
        if (headOffset < 0)
            throw new Error("Fuente TTC dañada: no se pudo reconstruir la tabla head.");
        const out = Buffer.concat([header, ...bodies]);
        let wholeChecksum = 0;
        for (let p = 0; p < out.length; p += 4)
            wholeChecksum = (wholeChecksum + out.readUInt32BE(p)) >>> 0;
        out.writeUInt32BE((0xB1B0AFBA - wholeChecksum) >>> 0, headOffset + 8);
        return out;
    }
    /**
     * Devuelve una fuente TrueType reducida que conserva los mismos números de glifo
     * (los no usados quedan vacíos). Así el PDF puede usar CIDToGIDMap /Identity.
     */
    subset(used) {
        if (this.noSubsetting)
            throw new Error("La licencia de esta fuente prohíbe crear subconjuntos (OS/2 fsType 0x0100).");
        const d = this.sourceData;
        const loca = this.readLoca();
        const glyf = this.tableRecords.get("glyf");
        used.add(0);
        const queue = [...used];
        while (queue.length) {
            const gid = queue.pop();
            const s = loca[gid], e = loca[gid + 1];
            if (gid >= this.numGlyphs || e <= s)
                continue;
            let p = glyf.offset + s;
            if (d.readInt16BE(p) >= 0)
                continue; // glifo simple
            p += 10;
            for (;;) {
                const flags = d.readUInt16BE(p);
                const idx = d.readUInt16BE(p + 2);
                if (!used.has(idx)) {
                    used.add(idx);
                    queue.push(idx);
                }
                p += 4 + (flags & 1 ? 4 : 2);
                if (flags & 0x08)
                    p += 2;
                else if (flags & 0x40)
                    p += 4;
                else if (flags & 0x80)
                    p += 8;
                if (!(flags & 0x20))
                    break;
            }
        }
        // Recorte real: los glifos se renumeran (0..n-1) y se reescriben los índices de los glifos compuestos
        const order = [...used].filter((g) => g < this.numGlyphs).sort((x, y) => x - y);
        const newIdx = new Map();
        order.forEach((g, i) => newIdx.set(g, i));
        this.lastSubsetMap = newIdx;
        const n = order.length;
        const chunks = [];
        const newLoca = Buffer.alloc((n + 1) * 4);
        let pos = 0;
        order.forEach((g, gi) => {
            newLoca.writeUInt32BE(pos, gi * 4);
            const s = loca[g], e = loca[g + 1];
            if (e > s) {
                const len = e - s;
                const padded = Buffer.alloc((len + 3) & ~3);
                d.copy(padded, 0, glyf.offset + s, glyf.offset + e);
                if (padded.readInt16BE(0) < 0) { // compuesto: renumerar componentes
                    let p = 10;
                    for (;;) {
                        const flags = padded.readUInt16BE(p);
                        padded.writeUInt16BE(newIdx.get(padded.readUInt16BE(p + 2)) ?? 0, p + 2);
                        p += 4 + (flags & 1 ? 4 : 2);
                        if (flags & 0x08)
                            p += 2;
                        else if (flags & 0x40)
                            p += 4;
                        else if (flags & 0x80)
                            p += 8;
                        if (!(flags & 0x20))
                            break;
                    }
                }
                chunks.push(padded);
                pos += padded.length;
            }
        });
        newLoca.writeUInt32BE(pos, n * 4);
        // hmtx nuevo: una métrica completa por glifo conservado
        const hm = this.tableRecords.get("hmtx").offset;
        const newHmtx = Buffer.alloc(n * 4);
        order.forEach((g, gi) => {
            newHmtx.writeUInt16BE(this.advance(g), gi * 4);
            const lsb = g < this.numHMetrics ? d.readInt16BE(hm + g * 4 + 2) : d.readInt16BE(hm + this.numHMetrics * 4 + (g - this.numHMetrics) * 2);
            newHmtx.writeInt16BE(lsb, gi * 4 + 2);
        });
        const copy = (name) => {
            const t = this.tableRecords.get(name);
            return t ? Buffer.from(d.subarray(t.offset, t.offset + t.length)) : null;
        };
        const head = copy("head");
        head.writeUInt32BE(0, 8); // checkSumAdjustment
        head.writeInt16BE(1, 50); // loca largo
        const hhea = copy("hhea");
        hhea.writeUInt16BE(n, 34); // numberOfHMetrics
        const maxp = copy("maxp");
        maxp.writeUInt16BE(n, 4); // numGlyphs
        const out = [["head", head], ["hhea", hhea], ["maxp", maxp],
            ["hmtx", newHmtx], ["loca", newLoca], ["glyf", Buffer.concat(chunks)]];
        for (const opt of ["cvt ", "fpgm", "prep"]) {
            const b = copy(opt);
            if (b)
                out.push([opt, b]);
        }
        out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
        const nt = out.length;
        let pow = 1, log = 0;
        while (pow * 2 <= nt) {
            pow *= 2;
            log++;
        }
        let off = 12 + nt * 16;
        const header = Buffer.alloc(off);
        header.writeUInt32BE(0x00010000, 0);
        header.writeUInt16BE(nt, 4);
        header.writeUInt16BE(pow * 16, 6);
        header.writeUInt16BE(log, 8);
        header.writeUInt16BE(nt * 16 - pow * 16, 10);
        const bodies = [];
        out.forEach(([tag, buf], i) => {
            const padded = Buffer.alloc((buf.length + 3) & ~3);
            buf.copy(padded);
            let sum = 0;
            for (let k = 0; k < padded.length; k += 4)
                sum = (sum + padded.readUInt32BE(k)) >>> 0;
            const p = 12 + i * 16;
            header.write(tag, p, "latin1");
            header.writeUInt32BE(sum, p + 4);
            header.writeUInt32BE(off, p + 8);
            header.writeUInt32BE(buf.length, p + 12);
            bodies.push(padded);
            off += padded.length;
        });
        return Buffer.concat([header, ...bodies]);
    }
}
exports.TtfFont = TtfFont;
