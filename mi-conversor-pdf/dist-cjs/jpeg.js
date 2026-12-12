"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isJpeg = isJpeg;
exports.jpegInfo = jpegInfo;
exports.decodeJpeg = decodeJpeg;
function isJpeg(b) {
    return b.length > 3 && b[0] === 0xff && b[1] === 0xd8;
}
function jpegInfo(buf) {
    if (!isJpeg(buf))
        throw new Error("No es un JPEG válido");
    const info = { width: 0, height: 0, components: 0, bits: 8, progressive: false, adobe: false, adobeTransform: -1, icc: null, dpi: null };
    const iccParts = new Map();
    let iccTotal = 0, iccBytes = 0, p = 2;
    while (p + 2 <= buf.length) {
        if (buf[p] !== 0xff) {
            p++;
            continue;
        }
        const m = buf[p + 1];
        if (m === 0xff) {
            p++;
            continue;
        }
        if (m === 0xd9)
            break;
        if (m === 0xd8 || m === 0x01 || m === 0x00 || (m >= 0xd0 && m <= 0xd7)) {
            p += 2;
            continue;
        }
        if (p + 4 > buf.length)
            throw new Error("JPEG dañado: cabecera de segmento truncada");
        const len = buf.readUInt16BE(p + 2);
        if (len < 2 || len > buf.length - p - 2)
            throw new Error("JPEG dañado: segmento fuera de los límites");
        if (m === 0xee && len >= 14 && buf.toString("latin1", p + 4, p + 9) === "Adobe") {
            info.adobe = true;
            info.adobeTransform = buf[p + 15];
        }
        if (m === 0xe0 && len >= 16 && buf.toString("latin1", p + 4, p + 8) === "JFIF") {
            const u = buf[p + 11], dx = buf.readUInt16BE(p + 12);
            if (dx > 0)
                info.dpi = u === 1 ? dx : u === 2 ? Math.round(dx * 2.54) : null;
        }
        if (m === 0xe2 && len >= 16 && buf.toString("latin1", p + 4, p + 15) === "ICC_PROFILE" && buf[p + 15] === 0) {
            const seq = buf[p + 16], count = buf[p + 17];
            if (!seq || !count || seq > count || len < 16)
                throw new Error("JPEG: fragmento ICC con secuencia no válida");
            if (iccTotal && iccTotal !== count)
                throw new Error("JPEG: fragmentos ICC con recuentos incompatibles");
            if (iccParts.has(seq))
                throw new Error("JPEG: fragmento ICC duplicado");
            const part = Buffer.from(buf.subarray(p + 18, p + 2 + len));
            iccBytes += part.length;
            if (iccBytes > 64 * 1024 * 1024)
                throw new Error("JPEG: perfil ICC demasiado grande");
            iccTotal = count;
            iccParts.set(seq, part);
        }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
            if (m > 0xc2)
                throw new Error("JPEG aritmético/sin pérdida no soportado");
            if (len < 11)
                throw new Error("JPEG: segmento SOF truncado");
            info.progressive = m === 0xc2;
            info.bits = buf[p + 4];
            info.height = buf.readUInt16BE(p + 5);
            info.width = buf.readUInt16BE(p + 7);
            info.components = buf[p + 9];
            if (len < 8 + info.components * 3)
                throw new Error("JPEG: tabla de componentes SOF truncada");
            const pixels = info.width * info.height;
            if (!info.width || !info.height || !Number.isSafeInteger(pixels) || pixels > 50_000_000)
                throw new Error("JPEG: dimensiones ausentes o demasiado grandes");
            if (![1, 3, 4].includes(info.components))
                throw new Error("Número de componentes JPEG no soportado");
        }
        if (m === 0xda)
            break;
        p += 2 + len;
    }
    if (!info.width || !info.height)
        throw new Error("JPEG sin cabecera SOF");
    if (iccTotal && iccParts.size === iccTotal) {
        const parts = [];
        for (let i = 1; i <= iccTotal; i++) {
            const part = iccParts.get(i);
            if (!part) {
                parts.length = 0;
                break;
            }
            parts.push(part);
        }
        if (parts.length === iccTotal)
            info.icc = Buffer.concat(parts);
    }
    return info;
}
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
function buildHuff(counts, vals) {
    const maxcode = new Int32Array(17), valptr = new Int32Array(17), mincode = new Int32Array(17);
    let code = 0, k = 0;
    for (let l = 1; l <= 16; l++) {
        valptr[l] = k;
        mincode[l] = code;
        code += counts[l - 1];
        k += counts[l - 1];
        maxcode[l] = counts[l - 1] ? code - 1 : -1;
        code <<= 1;
    }
    return { maxcode, valptr, mincode, vals: Uint8Array.from(vals) };
}
// Coseno precalculado para la IDCT
const COS = new Float64Array(64);
for (let x = 0; x < 8; x++)
    for (let u = 0; u < 8; u++)
        COS[x * 8 + u] = (u === 0 ? Math.SQRT1_2 : 1) * Math.cos(((2 * x + 1) * u * Math.PI) / 16) / 2;
function decodeJpeg(buf) {
    const info = jpegInfo(buf);
    if (info.bits !== 8)
        throw new Error("Solo JPEG de 8 bits");
    const qt = [];
    const dcT = [], acT = [];
    let comps = [];
    let restart = 0, sawScan = false;
    let hmax = 1, vmax = 1, mcusX = 0, mcusY = 0;
    let p = 2;
    const len = buf.length;
    // estado de bits compartido por los scans
    let pos = 0, bitBuf = 0, bitCnt = 0, hit = false, truncatedScan = false;
    const readBit = () => {
        if (bitCnt === 0) {
            if (hit)
                return 0;
            if (pos >= len) {
                truncatedScan = true;
                return 0;
            }
            const b = buf[pos++];
            if (b === 0xff) {
                const nx = buf[pos];
                if (nx === 0)
                    pos++;
                else {
                    pos--;
                    hit = true;
                    return 0;
                }
            }
            bitBuf = b;
            bitCnt = 8;
        }
        bitCnt--;
        return (bitBuf >> bitCnt) & 1;
    };
    const receive = (n) => { let v = 0; while (n--)
        v = (v << 1) | readBit(); return v; };
    const extend = (v, n) => (n === 0 ? 0 : v < 1 << (n - 1) ? v - (1 << n) + 1 : v);
    const decodeH = (h) => {
        let code = 0;
        for (let l = 1; l <= 16; l++) {
            code = (code << 1) | readBit();
            if (h.maxcode[l] >= 0 && code <= h.maxcode[l])
                return h.vals[h.valptr[l] + code - h.mincode[l]];
        }
        return 0;
    };
    while (p + 2 <= len) {
        if (buf[p] !== 0xff) {
            p++;
            continue;
        }
        const m = buf[p + 1];
        p += 2;
        if (m === 0xff) {
            p--;
            continue;
        }
        if (m === 0xd8 || m === 0x01 || m === 0x00 || (m >= 0xd0 && m <= 0xd7))
            continue;
        if (m === 0xd9)
            break;
        if (p + 2 > len)
            throw new Error("JPEG dañado: longitud de segmento truncada");
        const segLen = buf.readUInt16BE(p);
        if (segLen < 2 || segLen > len - p)
            throw new Error("JPEG dañado: segmento fuera de los límites");
        let s = p + 2;
        const end = p + segLen;
        if (m === 0xdb) {
            while (s < end) {
                if (s >= end)
                    throw new Error("JPEG: tabla de cuantización truncada");
                const pq = buf[s] >> 4, tq = buf[s] & 15;
                s++;
                if (pq > 1 || tq > 3 || end - s < 64 * (pq ? 2 : 1))
                    throw new Error("JPEG: tabla de cuantización inválida");
                const t = new Int32Array(64);
                for (let i = 0; i < 64; i++) {
                    t[i] = pq ? buf.readUInt16BE(s) : buf[s];
                    s += pq ? 2 : 1;
                }
                qt[tq] = t;
            }
        }
        else if (m === 0xc0 || m === 0xc1 || m === 0xc2) {
            if (end - s < 6)
                throw new Error("JPEG: cabecera SOF truncada");
            const nc = buf[s + 5];
            if (nc !== info.components || end - s < 6 + nc * 3)
                throw new Error("JPEG: componentes SOF truncados");
            comps = [];
            for (let i = 0; i < nc; i++) {
                const o = s + 6 + i * 3, h = buf[o + 1] >> 4, v = buf[o + 1] & 15, tq = buf[o + 2];
                if (!h || !v || h > 4 || v > 4 || tq > 3 || comps.some((c) => c.id === buf[o]))
                    throw new Error("JPEG: muestreo o identificador de componente no válido");
                comps.push({ id: buf[o], h, v, tq, coef: new Int16Array(0), bw: 0, bh: 0, pw: 0, ph: 0, pred: 0, plane: new Uint8Array(0) });
            }
            hmax = Math.max(...comps.map((c) => c.h));
            vmax = Math.max(...comps.map((c) => c.v));
            mcusX = Math.ceil(info.width / (8 * hmax));
            mcusY = Math.ceil(info.height / (8 * vmax));
            let totalBlocks = 0;
            for (const c of comps) {
                c.bw = mcusX * c.h;
                c.bh = mcusY * c.v;
                totalBlocks += c.bw * c.bh;
            }
            if (!Number.isSafeInteger(totalBlocks) || totalBlocks > 2_000_000)
                throw new Error("JPEG: demasiados bloques para decodificar de forma segura");
            for (const c of comps) {
                c.pw = c.bw * 8;
                c.ph = c.bh * 8;
                c.coef = new Int16Array(c.bw * c.bh * 64);
            }
        }
        else if (m === 0xc4) {
            while (s < end) {
                if (s + 17 > end)
                    throw new Error("JPEG: tabla Huffman truncada");
                const tc = buf[s] >> 4, th = buf[s] & 15;
                s++;
                if (tc > 1 || th > 3)
                    throw new Error("JPEG: selector de tabla Huffman no válido");
                const counts = [];
                let total = 0;
                for (let i = 0; i < 16; i++) {
                    counts.push(buf[s + i]);
                    total += buf[s + i];
                }
                s += 16;
                if (total > 256 || total > end - s)
                    throw new Error("JPEG: valores Huffman truncados");
                const vals = Array.from(buf.subarray(s, s + total));
                s += total;
                (tc === 0 ? dcT : acT)[th] = buildHuff(counts, vals);
            }
        }
        else if (m === 0xdd) {
            if (segLen < 4)
                throw new Error("JPEG: segmento DRI truncado");
            restart = buf.readUInt16BE(s);
        }
        else if (m === 0xda) {
            sawScan = true;
            if (!comps.length || s >= end)
                throw new Error("JPEG: scan sin componentes");
            const ns = buf[s++];
            if (!ns || ns > comps.length || end - s < ns * 2 + 3)
                throw new Error("JPEG: cabecera SOS truncada");
            const sc = [];
            const selected = [];
            for (let i = 0; i < ns; i++) {
                const cs = buf[s], tt = buf[s + 1];
                s += 2;
                const c = comps.find((x) => x.id === cs);
                if (!c || (tt >> 4) > 3 || (tt & 15) > 3 || !qt[c.tq])
                    throw new Error("JPEG: componente, cuantización o selector de tabla no válido en SOS");
                selected.push({ c, dc: dcT[tt >> 4], ac: acT[tt & 15], selector: tt });
            }
            const ss = buf[s], se = buf[s + 1], ah = buf[s + 2] >> 4, al = buf[s + 2] & 15;
            for (const item of selected) {
                const needDc = !info.progressive || ss === 0;
                const needAc = !info.progressive || ss > 0;
                if ((needDc && !item.dc) || (needAc && !item.ac))
                    throw new Error("JPEG: falta una tabla Huffman requerida");
                const fallback = item.dc ?? item.ac;
                sc.push({ c: item.c, dc: item.dc ?? fallback, ac: item.ac ?? fallback });
            }
            p = decodeScan(end, sc, info.progressive, ss, se, ah, al);
            continue;
        }
        p = end;
    }
    if (!comps.length || !sawScan)
        throw new Error("JPEG sin datos de imagen decodificables");
    // ---------- decodificación de un scan
    function decodeScan(start, sc, prog, ss, se, ah, al) {
        pos = start;
        bitBuf = 0;
        bitCnt = 0;
        hit = false;
        truncatedScan = false;
        let eobrun = 0;
        const doRestart = () => {
            bitCnt = 0;
            hit = false;
            eobrun = 0;
            while (pos + 1 < len && !(buf[pos] === 0xff && buf[pos + 1] >= 0xd0 && buf[pos + 1] <= 0xd7))
                pos++;
            pos += 2;
            for (const s of sc)
                s.c.pred = 0;
        };
        const decodeBlock = (c, dc, ac, bx, by) => {
            const base = (by * c.bw + bx) * 64, co = c.coef;
            if (!prog) { // secuencial
                const t = decodeH(dc);
                c.pred += extend(receive(t), t);
                co[base] = c.pred;
                for (let k = 1; k < 64;) {
                    const rs = decodeH(ac);
                    const sz = rs & 15, r = rs >> 4;
                    if (sz === 0) {
                        if (r === 15) {
                            k += 16;
                            continue;
                        }
                        break;
                    }
                    k += r;
                    if (k > 63)
                        break;
                    co[base + ZZ[k]] = extend(receive(sz), sz);
                    k++;
                }
                return;
            }
            if (ss === 0) { // DC
                if (ah === 0) {
                    const t = decodeH(dc);
                    c.pred += extend(receive(t), t);
                    co[base] = c.pred * (1 << al);
                }
                else if (readBit())
                    co[base] |= 1 << al;
                return;
            }
            if (ah === 0) { // AC, primera pasada
                if (eobrun > 0) {
                    eobrun--;
                    return;
                }
                for (let k = ss; k <= se;) {
                    const rs = decodeH(ac);
                    const sz = rs & 15, r = rs >> 4;
                    if (sz === 0) {
                        if (r < 15) {
                            eobrun = (1 << r) - 1 + (r ? receive(r) : 0);
                            break;
                        }
                        k += 16;
                        continue;
                    }
                    k += r;
                    if (k > 63)
                        break;
                    co[base + ZZ[k]] = extend(receive(sz), sz) * (1 << al);
                    k++;
                }
                return;
            }
            // AC, refinamiento sucesivo
            const p1 = 1 << al, m1 = -1 << al;
            let k = ss;
            if (eobrun === 0) {
                for (; k <= se; k++) {
                    const rs = decodeH(ac);
                    let r = rs >> 4, val = 0;
                    if (rs & 15)
                        val = readBit() ? p1 : m1;
                    else if (r !== 15) {
                        eobrun = 1 << r;
                        if (r)
                            eobrun += receive(r);
                        break;
                    }
                    do {
                        const z = base + ZZ[k], cv = co[z];
                        if (cv !== 0) {
                            if (readBit() && (cv & p1) === 0)
                                co[z] = cv >= 0 ? cv + p1 : cv + m1;
                        }
                        else if (--r < 0)
                            break;
                        k++;
                    } while (k <= se);
                    if (val && k <= se)
                        co[base + ZZ[k]] = val;
                }
            }
            if (eobrun > 0) {
                for (; k <= se; k++) {
                    const z = base + ZZ[k], cv = co[z];
                    if (cv !== 0 && readBit() && (cv & p1) === 0)
                        co[z] = cv >= 0 ? cv + p1 : cv + m1;
                }
                eobrun--;
            }
        };
        for (const s of sc)
            s.c.pred = 0;
        let count = 0;
        if (sc.length === 1) {
            const { c, dc, ac } = sc[0];
            const bw = Math.ceil(Math.ceil((info.width * c.h) / hmax) / 8);
            const bh = Math.ceil(Math.ceil((info.height * c.v) / vmax) / 8);
            for (let by = 0; by < bh; by++)
                for (let bx = 0; bx < bw; bx++) {
                    if (restart && count > 0 && count % restart === 0)
                        doRestart();
                    decodeBlock(c, dc, ac, bx, by);
                    count++;
                }
        }
        else {
            for (let my = 0; my < mcusY; my++)
                for (let mx = 0; mx < mcusX; mx++) {
                    if (restart && count > 0 && count % restart === 0)
                        doRestart();
                    for (const { c, dc, ac } of sc)
                        for (let v = 0; v < c.v; v++)
                            for (let h = 0; h < c.h; h++)
                                decodeBlock(c, dc, ac, mx * c.h + h, my * c.v + v);
                    count++;
                }
        }
        while (pos + 1 < len && !(buf[pos] === 0xff && buf[pos + 1] !== 0 && !(buf[pos + 1] >= 0xd0 && buf[pos + 1] <= 0xd7)))
            pos++;
        if (truncatedScan)
            throw new Error("JPEG: datos de scan truncados");
        return pos;
    }
    // ---------- cuantización inversa + IDCT de todos los bloques
    const blk = new Float64Array(64), tmp = new Float64Array(64);
    for (const c of comps) {
        const q = qt[c.tq];
        const qn = new Int32Array(64);
        for (let k = 0; k < 64; k++)
            qn[ZZ[k]] = q[k];
        c.plane = new Uint8Array(c.pw * c.ph);
        for (let by = 0; by < c.bh; by++)
            for (let bx = 0; bx < c.bw; bx++) {
                const base = (by * c.bw + bx) * 64;
                for (let i = 0; i < 64; i++)
                    blk[i] = c.coef[base + i] * qn[i];
                for (let v = 0; v < 8; v++)
                    for (let x = 0; x < 8; x++) {
                        let a = 0;
                        for (let u = 0; u < 8; u++)
                            a += COS[x * 8 + u] * blk[v * 8 + u];
                        tmp[v * 8 + x] = a;
                    }
                for (let x = 0; x < 8; x++)
                    for (let y = 0; y < 8; y++) {
                        let a = 0;
                        for (let v = 0; v < 8; v++)
                            a += COS[y * 8 + v] * tmp[v * 8 + x];
                        const val = Math.round(a + 128);
                        c.plane[(by * 8 + y) * c.pw + bx * 8 + x] = val < 0 ? 0 : val > 255 ? 255 : val;
                    }
            }
    }
    // ---------- ensamblar píxeles
    const { width, height } = info;
    const nc = comps.length;
    if (nc !== 1 && nc !== 3 && nc !== 4)
        throw new Error("Número de componentes JPEG no soportado");
    const lin = comps.map((c) => ({
        full: c.h === hmax && c.v === vmax,
        cw: Math.ceil((width * c.h) / hmax),
        ch: Math.ceil((height * c.v) / vmax),
    }));
    const sample = (ci, x, y) => {
        const c = comps[ci], L = lin[ci];
        if (L.full)
            return c.plane[y * c.pw + x];
        const fx = Math.max(0, ((x + 0.5) * c.h) / hmax - 0.5), fy = Math.max(0, ((y + 0.5) * c.v) / vmax - 0.5);
        const x0 = Math.min(Math.floor(fx), L.cw - 1), y0 = Math.min(Math.floor(fy), L.ch - 1);
        const x1 = Math.min(x0 + 1, L.cw - 1), y1 = Math.min(y0 + 1, L.ch - 1);
        const ax = fx - x0, ay = fy - y0, pl = c.plane, w = c.pw;
        const t = pl[y0 * w + x0] * (1 - ax) + pl[y0 * w + x1] * ax;
        const b = pl[y1 * w + x0] * (1 - ax) + pl[y1 * w + x1] * ax;
        return t * (1 - ay) + b * ay;
    };
    const out = new Uint8Array(width * height * nc);
    const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
    const ycc = (Y, cb, cr) => [
        clamp(Y + 1.402 * (cr - 128)),
        clamp(Y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128)),
        clamp(Y + 1.772 * (cb - 128)),
    ];
    const isRgbIds = comps.length === 3 && comps[0].id === 82 && comps[1].id === 71 && comps[2].id === 66;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const v = comps.map((_, i) => sample(i, x, y));
            const o = (y * width + x) * nc;
            if (nc === 1)
                out[o] = clamp(v[0]);
            else if (nc === 3) {
                const noXform = info.adobe ? info.adobeTransform === 0 : isRgbIds;
                const [r, g, b] = noXform ? [clamp(v[0]), clamp(v[1]), clamp(v[2])] : ycc(v[0], v[1], v[2]);
                out[o] = r;
                out[o + 1] = g;
                out[o + 2] = b;
            }
            else if (info.adobe) {
                if (info.adobeTransform === 2) {
                    const [r, g, b] = ycc(v[0], v[1], v[2]);
                    out[o] = r;
                    out[o + 1] = g;
                    out[o + 2] = b;
                    out[o + 3] = clamp(255 - v[3]);
                }
                else {
                    out[o] = clamp(255 - v[0]);
                    out[o + 1] = clamp(255 - v[1]);
                    out[o + 2] = clamp(255 - v[2]);
                    out[o + 3] = clamp(255 - v[3]);
                }
            }
            else {
                out[o] = clamp(v[0]);
                out[o + 1] = clamp(v[1]);
                out[o + 2] = clamp(v[2]);
                out[o + 3] = clamp(v[3]);
            }
        }
    }
    return { width, height, components: nc, data: out };
}
