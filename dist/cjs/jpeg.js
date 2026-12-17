"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isJpeg = isJpeg;
exports.validateJpegEnd = validateJpegEnd;
exports.jpegInfo = jpegInfo;
exports.decodeJpeg = decodeJpeg;
function isJpeg(b) {
    return b.length > 3 && b[0] === 0xff && b[1] === 0xd8;
}
/**
 * Comprueba que el flujo JPEG contiene un marcador EOI real después de sus
 * datos de imagen. jpegInfo valida la cabecera, pero los JPEG conservados como
 * DCTDecode no pasan por el decodificador; sin este control un stream truncado
 * podía llegar intacto al PDF.
 */
function validateJpegEnd(buf) {
    if (!isJpeg(buf))
        throw new Error("No es un JPEG válido");
    let p = 2, scanStart = -1;
    // Localiza el primer SOS usando los límites de segmento; no busques FF D9
    // a ciegas en APP payloads, donde esos bytes pueden aparecer como datos.
    while (p + 1 < buf.length) {
        if (buf[p] !== 0xff) {
            p++;
            continue;
        }
        while (p < buf.length && buf[p] === 0xff)
            p++;
        if (p >= buf.length)
            break;
        const marker = buf[p++];
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
            throw new Error("JPEG dañado: marcador de scan fuera de los datos de imagen");
        }
        if (marker === 0xd9)
            break;
        if (marker === 0xd8 || marker === 0x01) {
            if (marker === 0xd8)
                throw new Error("JPEG dañado: marcador SOI duplicado");
            continue;
        }
        if (p + 2 > buf.length)
            break;
        const length = buf.readUInt16BE(p);
        if (length < 2 || length > buf.length - p)
            break;
        if (marker === 0xda) {
            scanStart = p + length;
            break;
        }
        p += length;
    }
    if (scanStart < 0)
        throw new Error("JPEG dañado: no se encontró un segmento SOS completo");
    p = scanStart;
    while (p < buf.length) {
        if (buf[p] !== 0xff) {
            p++;
            continue;
        }
        while (p < buf.length && buf[p] === 0xff)
            p++;
        if (p >= buf.length)
            break;
        const marker = buf[p++];
        // FF00 is byte stuffing; RSTn are legal restart markers inside a scan.
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7))
            continue;
        if (marker === 0xd9) {
            if (p !== buf.length) {
                throw new Error("JPEG dañado: datos posteriores al marcador EOI");
            }
            return;
        }
        if (marker === 0xd8)
            throw new Error("JPEG dañado: marcador SOI duplicado dentro del scan");
        if (marker === 0x01)
            continue;
        if (p + 2 > buf.length)
            break;
        const length = buf.readUInt16BE(p);
        if (length < 2 || length > buf.length - p)
            break;
        // Progressive JPEGs may place tables and another SOS between scans.
        p += length;
    }
    throw new Error("JPEG dañado: flujo de imagen truncado o sin marcador EOI");
}
function jpegInfo(buf) {
    if (!isJpeg(buf))
        throw new Error("No es un JPEG válido");
    const info = { width: 0, height: 0, components: 0, bits: 8, progressive: false, adobe: false, adobeTransform: -1, icc: null, dpi: null };
    const iccParts = new Map();
    let iccCount = 0, iccInvalid = false, p = 2, sawSos = false, adobeSeen = false;
    const componentIds = new Set();
    while (p + 2 <= buf.length) {
        if (buf[p] !== 0xff) {
            p++;
            continue;
        }
        const marker = buf[p + 1];
        if (marker === 0xff) {
            p++;
            continue;
        }
        // SOI is legal only once, at the beginning of the file. Stuffed 0x00
        // bytes and restart markers belong to entropy-coded scans, not the
        // marker stream before SOS; skipping them here can make malformed JPEGs
        // appear eligible for direct DCT embedding.
        if (marker === 0xd8)
            throw new Error("JPEG dañado: marcador SOI duplicado fuera del inicio del archivo");
        if (marker === 0x00)
            throw new Error("JPEG dañado: byte de escape FF00 fuera de un scan");
        if (marker >= 0xd0 && marker <= 0xd7)
            throw new Error("JPEG dañado: marcador de reinicio fuera de un scan");
        if (marker === 0x01) {
            p += 2;
            continue;
        }
        if (marker === 0xd9)
            break;
        if (p + 4 > buf.length)
            throw new Error("JPEG dañado: marcador truncado");
        const len = buf.readUInt16BE(p + 2);
        if (len < 2 || len > buf.length - p - 2)
            throw new Error("JPEG dañado: segmento fuera de los límites");
        const segmentEnd = p + 2 + len;
        if (marker === 0xee) {
            // Adobe APP14 uses a fixed 12-byte payload beginning with "Adobe".
            // A truncated prefix is malformed metadata too: silently ignoring it
            // could change how the following component samples are interpreted.
            const payload = buf.subarray(p + 4, segmentEnd);
            const signature = Buffer.from("Adobe", "latin1");
            const signatureLength = Math.min(payload.length, signature.length);
            const matchesAdobePrefix = signatureLength > 0 &&
                payload.subarray(0, signatureLength).equals(signature.subarray(0, signatureLength));
            if (matchesAdobePrefix) {
                if (payload.length !== 12)
                    throw new Error("JPEG dañado: longitud del segmento Adobe APP14 no válida");
                // Multiple Adobe APP14 markers can disagree about RGB/YCbCr or
                // CMYK/YCCK interpretation. Reject ambiguity instead of silently
                // letting the last marker override earlier metadata.
                if (adobeSeen)
                    throw new Error("JPEG dañado: marcador Adobe APP14 duplicado");
                adobeSeen = true;
                info.adobe = true;
                info.adobeTransform = payload[11];
                if (info.adobeTransform > 2)
                    throw new Error("JPEG dañado: transformación Adobe APP14 no válida");
            }
        }
        if (marker === 0xe0) {
            const payload = buf.subarray(p + 4, segmentEnd);
            const jfif = Buffer.from("JFIF", "latin1");
            const prefixLength = Math.min(payload.length, jfif.length);
            const matchesJfifPrefix = prefixLength > 0 &&
                payload.subarray(0, prefixLength).equals(jfif.subarray(0, prefixLength));
            if (matchesJfifPrefix) {
                // JFIF APP0 has a 14-byte fixed payload followed by exactly
                // 3 * Xthumbnail * Ythumbnail RGB bytes, when a thumbnail exists.
                if (payload.length < 14 || payload[4] !== 0) {
                    throw new Error("JPEG dañado: identificador JFIF truncado o sin terminador NUL");
                }
                const thumbnailBytes = 3 * payload[12] * payload[13];
                if (payload.length !== 14 + thumbnailBytes) {
                    throw new Error("JPEG dañado: longitud del segmento JFIF inconsistente");
                }
                const unit = payload[7], density = payload.readUInt16BE(8);
                if (unit > 2)
                    throw new Error("JPEG dañado: unidad de densidad JFIF no válida");
                if (density > 0)
                    info.dpi = unit === 1 ? density : unit === 2 ? Math.round(density * 2.54) : null;
            }
        }
        if (marker === 0xe2) {
            // APP2 ICC_PROFILE identifiers may be truncated before the complete
            // signature. Treat a matching partial signature as malformed metadata
            // instead of silently embedding the JPEG without its intended profile.
            const payload = buf.subarray(p + 4, segmentEnd);
            const signature = Buffer.from("ICC_PROFILE", "latin1");
            const signatureLength = Math.min(payload.length, signature.length);
            const matchesIccPrefix = signatureLength > 0 &&
                payload.subarray(0, signatureLength).equals(signature.subarray(0, signatureLength));
            if (matchesIccPrefix) {
                // The APP2 identifier is the 12-byte string "ICC_PROFILE\0",
                // followed by sequence/count bytes and a non-empty profile fragment.
                if (payload.length < 15 || payload[11] !== 0) {
                    iccInvalid = true;
                }
                else {
                    const sequence = payload[12], count = payload[13];
                    if (!sequence || !count || sequence > count || (iccCount && iccCount !== count) || iccParts.has(sequence)) {
                        iccInvalid = true;
                    }
                    else {
                        iccCount = count;
                        const part = Buffer.from(payload.subarray(14));
                        if (part.length > 16 * 1024 * 1024 || [...iccParts.values()].reduce((n, v) => n + v.length, 0) > 16 * 1024 * 1024 - part.length) {
                            iccInvalid = true;
                        }
                        else
                            iccParts.set(sequence, part);
                    }
                }
            }
        }
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
            if (marker > 0xc2)
                throw new Error("JPEG aritmético/sin pérdida no soportado");
            if (len < 11)
                throw new Error("JPEG dañado: segmento SOF truncado");
            const components = buf[p + 9];
            if (!components || len !== 8 + 3 * components)
                throw new Error("JPEG dañado: longitud SOF inconsistente");
            // decodeJpeg only implements Gray, RGB and CMYK. Reject unsupported
            // component counts here, before allocating per-component coefficient
            // planes from attacker-controlled sampling factors and image dimensions.
            if (components !== 1 && components !== 3 && components !== 4) {
                throw new Error("Número de componentes JPEG no soportado (se admite 1, 3 o 4)");
            }
            const height = buf.readUInt16BE(p + 5), width = buf.readUInt16BE(p + 7);
            if (!width || !height || width * height > 12_000_000)
                throw new Error("JPEG no válido: dimensiones nulas o límite de píxeles excedido");
            if (info.width || info.height)
                throw new Error("JPEG dañado: múltiples segmentos SOF");
            componentIds.clear();
            let mcuDataUnits = 0;
            for (let i = 0; i < components; i++) {
                const offset = p + 10 + i * 3, componentId = buf[offset], sampling = buf[offset + 1], h = sampling >> 4, v = sampling & 15, tq = buf[offset + 2];
                if (componentIds.has(componentId))
                    throw new Error("JPEG dañado: identificador de componente SOF duplicado");
                componentIds.add(componentId);
                if (!h || !v || h > 4 || v > 4 || tq > 3)
                    throw new Error("JPEG dañado: muestreo o tabla de cuantización no válida");
                mcuDataUnits += h * v;
            }
            // DCT-based JPEG frames are limited to ten data units per MCU. Enforce
            // this before decodeJpeg sizes coefficient arrays from sampling factors.
            if (mcuDataUnits > 10) {
                throw new Error("JPEG dañado: una MCU no puede contener más de 10 bloques de datos");
            }
            const precision = buf[p + 4];
            // The PDF image writer declares /BitsPerComponent 8 and the optional
            // raster decoder uses 8-bit IDCT samples. Do not silently embed a
            // 12-bit JPEG with a contradictory PDF sample-depth declaration.
            if (precision !== 8)
                throw new Error("Solo se admiten JPEG de 8 bits por componente");
            info.progressive = marker === 0xc2;
            info.bits = precision;
            info.height = height;
            info.width = width;
            info.components = components;
        }
        if (marker === 0xda) {
            if (!info.width || len < 8)
                throw new Error("JPEG dañado: SOS sin SOF o truncado");
            const scans = buf[p + 4];
            if (!scans || scans > info.components || len !== 6 + 2 * scans) {
                throw new Error("JPEG dañado: longitud o número de componentes SOS inconsistente");
            }
            const scanIds = new Set();
            for (let i = 0; i < scans; i++) {
                const componentId = buf[p + 5 + i * 2], tableSelector = buf[p + 6 + i * 2];
                if (!componentIds.has(componentId) || scanIds.has(componentId)) {
                    throw new Error("JPEG dañado: componente SOS desconocido o duplicado");
                }
                if ((tableSelector >> 4) > 3 || (tableSelector & 15) > 3) {
                    throw new Error("JPEG dañado: selector de tabla SOS no válido");
                }
                scanIds.add(componentId);
            }
            const spectralStart = buf[p + 5 + scans * 2];
            const spectralEnd = buf[p + 6 + scans * 2];
            const successive = buf[p + 7 + scans * 2];
            const high = successive >> 4, low = successive & 15;
            if (spectralStart > spectralEnd || spectralEnd > 63 || high > 13 || low > 13 ||
                (!info.progressive && (spectralStart !== 0 || spectralEnd !== 63 || high !== 0 || low !== 0)) ||
                (info.progressive && ((spectralStart === 0 && spectralEnd !== 0) ||
                    (spectralStart > 0 && scans !== 1) || (high !== 0 && high !== low + 1)))) {
                throw new Error("JPEG dañado: parámetros espectrales SOS no válidos");
            }
            sawSos = true;
            break;
        }
        p = segmentEnd;
    }
    if (!info.width || !info.height)
        throw new Error("JPEG sin cabecera SOF");
    if (!sawSos)
        throw new Error("JPEG sin inicio de scan SOS");
    if (info.adobe && ((info.components === 1 && info.adobeTransform !== 0) ||
        (info.components === 3 && info.adobeTransform === 2) ||
        (info.components === 4 && info.adobeTransform === 1))) {
        throw new Error("JPEG dañado: transformación Adobe APP14 incompatible con el número de componentes");
    }
    if (iccInvalid) {
        throw new Error("JPEG dañado: segmentos ICC APP2 truncados, duplicados o inconsistentes");
    }
    if (iccCount > 0) {
        if (iccParts.size !== iccCount) {
            throw new Error("JPEG dañado: secuencia ICC APP2 incompleta; falta uno o más fragmentos");
        }
        const parts = [];
        for (let sequence = 1; sequence <= iccCount; sequence++) {
            const part = iccParts.get(sequence);
            if (!part)
                throw new Error("JPEG dañado: secuencia ICC APP2 incompleta o fuera de orden");
            parts.push(part);
        }
        info.icc = Buffer.concat(parts);
    }
    return info;
}
const MAX_JPEG_DECODE_MEMORY = 180 * 1024 * 1024;
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
function buildHuff(counts, vals) {
    if (!Array.isArray(counts) || counts.length !== 16 ||
        counts.some((count) => !Number.isInteger(count) || count < 0 || count > 255)) {
        throw new Error("JPEG dañado: recuentos de tabla Huffman no válidos");
    }
    const total = counts.reduce((sum, count) => sum + count, 0);
    if (total < 1 || total > 256 || !Array.isArray(vals) || vals.length !== total ||
        vals.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) {
        throw new Error("JPEG dañado: símbolos de tabla Huffman truncados o no válidos");
    }
    const maxcode = new Int32Array(17), valptr = new Int32Array(17), mincode = new Int32Array(17);
    let code = 0, k = 0;
    for (let l = 1; l <= 16; l++) {
        const count = counts[l - 1];
        if (code + count >= (1 << l))
            throw new Error("JPEG dañado: tabla Huffman sobreasignada o código de relleno reservado");
        valptr[l] = k;
        mincode[l] = code;
        code += count;
        k += count;
        maxcode[l] = count ? code - 1 : -1;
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
    let restart = 0;
    let hmax = 1, vmax = 1, mcusX = 0, mcusY = 0;
    let p = 2;
    const len = buf.length;
    // estado de bits compartido por los scans
    let pos = 0, bitBuf = 0, bitCnt = 0, hit = false;
    const readBit = () => {
        if (bitCnt === 0) {
            if (hit || pos >= len)
                throw new Error("JPEG dañado: flujo de entropía truncado");
            const b = buf[pos++];
            if (b === 0xff) {
                const nx = buf[pos];
                if (nx === 0)
                    pos++;
                else {
                    pos--;
                    hit = true;
                    throw new Error("JPEG dañado: scan terminó antes de completar los datos de entropía");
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
        if (!h)
            throw new Error("JPEG dañado: tabla Huffman requerida no definida");
        let code = 0;
        for (let l = 1; l <= 16; l++) {
            code = (code << 1) | readBit();
            if (h.maxcode[l] >= 0 && code <= h.maxcode[l])
                return h.vals[h.valptr[l] + code - h.mincode[l]];
        }
        throw new Error("JPEG dañado: código Huffman no definido en la tabla");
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
        if (m === 0xd8 || m === 0x01 || m === 0x00)
            continue;
        if (m >= 0xd0 && m <= 0xd7) {
            throw new Error("JPEG dañado: marcador de reinicio fuera del intervalo DRI");
        }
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
            if (s === end)
                throw new Error("JPEG dañado: segmento DQT vacío");
            while (s < end) {
                if (s >= end)
                    throw new Error("JPEG dañado: tabla de cuantización truncada");
                const selector = buf[s++], pq = selector >> 4, tq = selector & 15;
                if (pq > 1 || tq > 3)
                    throw new Error("JPEG dañado: selector de cuantización no válido");
                const bytesPerValue = pq === 0 ? 1 : 2;
                if (s > end - 64 * bytesPerValue)
                    throw new Error("JPEG dañado: tabla de cuantización truncada");
                const table = new Int32Array(64);
                for (let i = 0; i < 64; i++) {
                    const value = pq === 0 ? buf[s++] : buf.readUInt16BE(s);
                    if (pq === 1)
                        s += 2;
                    if (value === 0)
                        throw new Error("JPEG dañado: los valores de cuantización deben ser distintos de cero");
                    table[i] = value;
                }
                qt[tq] = table;
            }
            if (s !== end)
                throw new Error("JPEG dañado: longitud de tabla de cuantización inconsistente");
        }
        else if (m === 0xc0 || m === 0xc1 || m === 0xc2) {
            const nc = buf[s + 5];
            comps = [];
            for (let i = 0; i < nc; i++) {
                const o = s + 6 + i * 3;
                comps.push({ id: buf[o], h: buf[o + 1] >> 4, v: buf[o + 1] & 15, tq: buf[o + 2], coef: new Int16Array(0), bw: 0, bh: 0, pw: 0, ph: 0, pred: 0, plane: new Uint8Array(0) });
            }
            hmax = Math.max(...comps.map((c) => c.h));
            vmax = Math.max(...comps.map((c) => c.v));
            mcusX = Math.ceil(info.width / (8 * hmax));
            mcusY = Math.ceil(info.height / (8 * vmax));
            let coefficientBytes = 0, samplePlaneBytes = 0;
            for (const c of comps) {
                c.bw = mcusX * c.h;
                c.bh = mcusY * c.v;
                c.pw = c.bw * 8;
                c.ph = c.bh * 8;
                const coefficientLength = c.bw * c.bh * 64;
                const planeLength = c.pw * c.ph;
                if (!Number.isSafeInteger(coefficientLength) || !Number.isSafeInteger(planeLength) ||
                    coefficientLength > MAX_JPEG_DECODE_MEMORY / 2 || planeLength > MAX_JPEG_DECODE_MEMORY) {
                    throw new Error("JPEG no válido: memoria de decodificación excede el límite de seguridad");
                }
                coefficientBytes += coefficientLength * Int16Array.BYTES_PER_ELEMENT;
                samplePlaneBytes += planeLength;
            }
            const outputBytes = info.width * info.height * comps.length;
            // Coefficients remain live while IDCT sample planes are built, and all
            // planes remain live while the interleaved output is assembled. Bound
            // their combined peak before allocating any attacker-sized typed array.
            if (!Number.isSafeInteger(outputBytes) ||
                coefficientBytes + samplePlaneBytes + outputBytes > MAX_JPEG_DECODE_MEMORY) {
                throw new Error("JPEG no válido: memoria de decodificación excede el límite de seguridad");
            }
            for (const c of comps)
                c.coef = new Int16Array(c.bw * c.bh * 64);
        }
        else if (m === 0xc4) {
            if (s === end)
                throw new Error("JPEG dañado: segmento DHT vacío");
            while (s < end) {
                if (s > end - 17)
                    throw new Error("JPEG dañado: segmento DHT truncado");
                const selector = buf[s++], tc = selector >> 4, th = selector & 15;
                if (tc > 1 || th > 3)
                    throw new Error("JPEG dañado: identificador de tabla Huffman no válido");
                const counts = [];
                let total = 0;
                for (let i = 0; i < 16; i++) {
                    const count = buf[s + i];
                    counts.push(count);
                    total += count;
                }
                s += 16;
                if (total < 1 || total > 256 || s > end - total)
                    throw new Error("JPEG dañado: símbolos de tabla Huffman truncados o no válidos");
                const vals = Array.from(buf.subarray(s, s + total));
                s += total;
                if (tc === 0 && vals.some((symbol) => symbol > 11)) {
                    throw new Error("JPEG dañado: categoría DC Huffman fuera del rango de 8 bits");
                }
                if (tc === 1 && vals.some((symbol) => {
                    const run = symbol >> 4, size = symbol & 15;
                    return size > 10 || (size === 0 && run !== 0 && run !== 15);
                })) {
                    throw new Error("JPEG dañado: símbolo AC Huffman no válido para precisión de 8 bits");
                }
                (tc === 0 ? dcT : acT)[th] = buildHuff(counts, vals);
            }
        }
        else if (m === 0xdd) {
            if (segLen !== 4)
                throw new Error("JPEG dañado: longitud DRI no válida");
            restart = buf.readUInt16BE(s);
        }
        else if (m === 0xda) {
            const ns = buf[s];
            s++;
            if (!ns || ns > comps.length || segLen !== 6 + 2 * ns)
                throw new Error("JPEG dañado: longitud o número de componentes SOS no válido");
            const sc = [];
            const seen = new Set();
            for (let i = 0; i < ns; i++) {
                const cs = buf[s], tt = buf[s + 1];
                s += 2;
                const c = comps.find((x) => x.id === cs);
                if (!c || seen.has(cs))
                    throw new Error("JPEG dañado: componente SOS desconocido o duplicado");
                if ((tt >> 4) > 3 || (tt & 15) > 3)
                    throw new Error("JPEG dañado: selector de tabla SOS no válido");
                if (!qt[c.tq])
                    throw new Error("JPEG dañado: falta la tabla de cuantización requerida por un componente");
                seen.add(cs);
                sc.push({ c, dc: dcT[tt >> 4], ac: acT[tt & 15] });
            }
            const ss = buf[s], se = buf[s + 1], ah = buf[s + 2] >> 4, al = buf[s + 2] & 15;
            if (ss > se || se > 63 || ah > 13 || al > 13 ||
                (!info.progressive && (ss !== 0 || se !== 63 || ah !== 0 || al !== 0)) ||
                (info.progressive && ((ss === 0 && se !== 0) || (ss > 0 && ns !== 1) || (ah !== 0 && ah !== al + 1)))) {
                throw new Error("JPEG dañado: parámetros espectrales SOS no válidos");
            }
            p = decodeScan(end, sc, info.progressive, ss, se, ah, al);
            continue;
        }
        p = end;
    }
    // ---------- decodificación de un scan
    function decodeScan(start, sc, prog, ss, se, ah, al) {
        pos = start;
        bitBuf = 0;
        bitCnt = 0;
        hit = false;
        let eobrun = 0;
        let expectedRestart = 0;
        const doRestart = () => {
            // Entropy-coded segments are padded to the next byte with one bits.
            // A restart marker must immediately follow that byte; searching ahead
            // could silently discard corrupt entropy and desynchronize the scan.
            if (bitCnt > 0 && bitBuf !== (1 << bitCnt) - 1) {
                throw new Error("JPEG dañado: bits de relleno no válidos antes del marcador de reinicio");
            }
            bitCnt = 0;
            hit = false;
            if (pos >= len || buf[pos] !== 0xff) {
                throw new Error("JPEG dañado: falta el marcador de reinicio en el límite del intervalo");
            }
            while (pos < len && buf[pos] === 0xff)
                pos++;
            const marker = pos < len ? buf[pos++] : -1;
            if (marker !== 0xd0 + expectedRestart) {
                throw new Error("JPEG dañado: secuencia de marcadores de reinicio incorrecta");
            }
            expectedRestart = (expectedRestart + 1) & 7;
            eobrun = 0;
            for (const component of sc)
                component.c.pred = 0;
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
                            if (k + 16 > 64)
                                throw new Error("JPEG dañado: ejecución ZRL AC excede el bloque de coeficientes");
                            k += 16;
                            continue;
                        }
                        break;
                    }
                    k += r;
                    if (k > 63)
                        throw new Error("JPEG dañado: ejecución AC excede el bloque de coeficientes");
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
                        if (k + 16 > se + 1)
                            throw new Error("JPEG dañado: ejecución ZRL progresiva excede la banda espectral");
                        k += 16;
                        continue;
                    }
                    k += r;
                    if (k > se)
                        throw new Error("JPEG dañado: ejecución AC progresiva excede la banda espectral");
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
                    if (rs & 15) {
                        if ((rs & 15) !== 1)
                            throw new Error("JPEG dañado: símbolo AC de refinamiento debe tener tamaño 1");
                        val = readBit() ? p1 : m1;
                    }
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
        // Any unstuffed marker ends the entropy segment. RST markers are
        // consumed only by doRestart at their exact DRI boundary; leaving them
        // for the outer marker parser makes stray or out-of-order RST fail closed.
        while (pos + 1 < len && !(buf[pos] === 0xff && buf[pos + 1] !== 0))
            pos++;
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
                    // Adobe YCCK stores inverted CMY values through the YCbCr transform.
                    // Decode YCbCr to RGB first, then invert all three channels back to
                    // subtractive CMY; K is stored inverted as well.
                    const [r, g, b] = ycc(v[0], v[1], v[2]);
                    out[o] = clamp(255 - r);
                    out[o + 1] = clamp(255 - g);
                    out[o + 2] = clamp(255 - b);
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
