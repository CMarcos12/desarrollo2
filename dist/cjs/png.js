"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPng = isPng;
exports.pngInfo = pngInfo;
exports.decodePng = decodePng;
const node_zlib_1 = require("node:zlib");
const icc_js_1 = require("./icc.js");
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_PNG_PIXELS = 12_000_000;
const MAX_PNG_CHUNKS = 100_000;
const MAX_PNG_DECODE_MEMORY = 128 * 1024 * 1024;
function pngCrc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++)
            crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
}
/** Lee los chunks comprobando límites, orden básico y CRC antes de exponer sus datos. */
function readPngChunks(buf) {
    if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE))
        throw new Error("No es un PNG válido");
    const chunks = [];
    const seen = new Set();
    let p = 8, sawHeader = false, sawEnd = false, sawIdat = false, idatEnded = false;
    while (p < buf.length) {
        if (p > buf.length - 12)
            throw new Error("PNG dañado: cabecera de chunk truncada");
        const len = buf.readUInt32BE(p);
        if (len > buf.length - p - 12)
            throw new Error("PNG dañado: chunk fuera de los límites del archivo");
        const type = buf.toString("latin1", p + 4, p + 8);
        if (!/^[A-Za-z]{4}$/.test(type))
            throw new Error("PNG dañado: tipo de chunk no válido");
        // El tercer carácter tiene reservado el bit de compatibilidad y debe ser mayúscula.
        if (type[2] !== type[2].toUpperCase())
            throw new Error("PNG dañado: bit reservado del tipo de chunk no válido");
        const critical = type.charCodeAt(0) >= 65 && type.charCodeAt(0) <= 90;
        if (critical && !["IHDR", "PLTE", "IDAT", "IEND"].includes(type)) {
            throw new Error(`PNG no válido: chunk crítico desconocido ${type}`);
        }
        const body = buf.subarray(p + 8, p + 8 + len);
        const expectedCrc = buf.readUInt32BE(p + 8 + len);
        if (pngCrc32(buf.subarray(p + 4, p + 8 + len)) !== expectedCrc) {
            throw new Error(`PNG dañado: CRC incorrecto en ${type}`);
        }
        if (!sawHeader && type !== "IHDR")
            throw new Error("PNG dañado: IHDR debe ser el primer chunk");
        if (type === "IHDR") {
            if (sawHeader || len !== 13)
                throw new Error("PNG dañado: IHDR duplicado o con longitud incorrecta");
            sawHeader = true;
        }
        const header = chunks[0]?.body;
        const colorType = header?.[9], depth = header?.[8];
        if (["PLTE", "tRNS", "iCCP", "pHYs", "sRGB", "gAMA", "cHRM", "cICP"].includes(type)) {
            if (seen.has(type))
                throw new Error(`PNG dañado: chunk ${type} duplicado`);
            seen.add(type);
        }
        if (type === "PLTE") {
            if (sawIdat || seen.has("tRNS"))
                throw new Error("PNG dañado: PLTE debe preceder a tRNS e IDAT");
            if (colorType === 0 || colorType === 4)
                throw new Error("PNG no válido: PLTE no está permitido para escala de grises");
            if (len < 3 || len > 768 || len % 3 !== 0)
                throw new Error("PNG no válido: longitud de PLTE incorrecta");
            if (colorType === 3 && len / 3 > (1 << depth))
                throw new Error("PNG no válido: PLTE excede la profundidad de color");
        }
        if (type === "tRNS") {
            if (sawIdat)
                throw new Error("PNG dañado: tRNS debe preceder a IDAT");
            if (colorType === 4 || colorType === 6)
                throw new Error("PNG no válido: tRNS no está permitido con canal alfa");
            if (colorType === 3 && !seen.has("PLTE"))
                throw new Error("PNG no válido: tRNS indexado requiere PLTE previo");
            // Validate transparency metadata in the shared chunk reader, not only
            // in decodePng: pngInfo is also used on paths that never inflate pixels.
            if (colorType === 0 && len !== 2 || colorType === 2 && len !== 6 ||
                colorType === 3 && (!header || len < 1 || len > chunks.find(chunk => chunk.type === "PLTE").body.length / 3)) {
                throw new Error("Chunk tRNS no válido: longitud de tRNS incorrecta para el tipo de color");
            }
            // Grayscale/RGB transparency keys are 16-bit fields, but must fit
            // the sample precision declared by IHDR (also in metadata-only reads).
            if ((colorType === 0 || colorType === 2) && header) {
                const maxSample = (1 << depth) - 1;
                for (let offset = 0; offset < len; offset += 2) {
                    if (body.readUInt16BE(offset) > maxSample) {
                        throw new Error("Chunk tRNS contiene una muestra transparente fuera de la profundidad PNG");
                    }
                }
            }
        }
        if (type === "iCCP") {
            if (sawIdat || seen.has("PLTE"))
                throw new Error("PNG dañado: iCCP debe preceder a PLTE e IDAT");
        }
        if (type === "sRGB") {
            if (len !== 1 || body[0] > 3)
                throw new Error("PNG dañado: sRGB debe contener un intent de representación entre 0 y 3");
            if (sawIdat || seen.has("PLTE"))
                throw new Error("PNG dañado: sRGB debe preceder a PLTE e IDAT");
        }
        if (type === "gAMA") {
            if (len !== 4 || body.readUInt32BE(0) === 0)
                throw new Error("PNG dañado: gAMA debe contener un valor gamma no nulo de cuatro bytes");
            if (sawIdat || seen.has("PLTE"))
                throw new Error("PNG dañado: gAMA debe preceder a PLTE e IDAT");
        }
        if (type === "cHRM") {
            if (len !== 32)
                throw new Error("PNG dañado: cHRM debe contener ocho coordenadas de cuatro bytes");
            if (sawIdat || seen.has("PLTE"))
                throw new Error("PNG dañado: cHRM debe preceder a PLTE e IDAT");
            const coordinates = Array.from({ length: 8 }, (_, index) => body.readUInt32BE(index * 4));
            for (let index = 0; index < 8; index += 2) {
                const x = coordinates[index], y = coordinates[index + 1];
                if (x > 100000 || y === 0 || y > 100000 || x + y > 100000) {
                    throw new Error("PNG dañado: cHRM contiene una cromaticidad fuera del dominio CIE xy");
                }
            }
        }
        if (type === "cICP") {
            if (len !== 4)
                throw new Error("PNG dañado: cICP debe contener cuatro bytes");
            if (sawIdat || seen.has("PLTE"))
                throw new Error("PNG dañado: cICP debe preceder a PLTE e IDAT");
        }
        if (type === "pHYs") {
            if (len !== 9 || body[8] > 1)
                throw new Error("PNG dañado: pHYs debe contener 9 bytes y una unidad válida (0 o 1)");
            if (sawIdat)
                throw new Error("PNG dañado: pHYs debe preceder a IDAT");
        }
        if (type === "IDAT") {
            if (idatEnded)
                throw new Error("PNG dañado: chunks IDAT no contiguos");
            sawIdat = true;
        }
        else if (sawIdat && type !== "IEND")
            idatEnded = true;
        if (type === "IEND") {
            if (len !== 0 || !sawIdat)
                throw new Error("PNG dañado: IEND inválido o sin datos IDAT");
            sawEnd = true;
            p += 12;
            if (p !== buf.length)
                throw new Error("PNG dañado: datos posteriores a IEND");
            break;
        }
        if (chunks.length >= MAX_PNG_CHUNKS) {
            throw new Error(`PNG supera el máximo de seguridad de ${MAX_PNG_CHUNKS} chunks`);
        }
        chunks.push({ type, body });
        p += 12 + len;
    }
    if (!sawHeader || !sawEnd)
        throw new Error("PNG dañado: falta IHDR o IEND");
    if (chunks[0]?.body[9] === 3 && !seen.has("PLTE")) {
        throw new Error("PNG no válido: las imágenes indexadas requieren una paleta (chunk PLTE)");
    }
    return chunks;
}
function validatePngHeader(body) {
    const width = body.readUInt32BE(0), height = body.readUInt32BE(4), depth = body[8], colorType = body[9];
    const validDepths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
    if (!width || !height || !Number.isSafeInteger(width * height) || width * height > MAX_PNG_PIXELS) {
        throw new Error("PNG no válido: dimensiones nulas o límite de píxeles excedido");
    }
    if (!validDepths[colorType]?.includes(depth) || body[10] !== 0 || body[11] !== 0 || body[12] > 1) {
        throw new Error("PNG no válido: profundidad, color o método de compresión/filtro/entrelazado no soportado");
    }
    return { width, height, depth, colorType, interlace: body[12] };
}
function isPng(b) {
    return b.length >= 8 && b.subarray(0, 8).equals(PNG_SIGNATURE);
}
/** Descomprime un iCCP válido. Un perfil presente pero comprimido de forma inválida nunca se descarta silenciosamente. */
function decodeIccp(body) {
    const nameEnd = body.indexOf(0);
    if (nameEnd < 1 || nameEnd > 79) {
        throw new Error("PNG dañado: nombre de perfil iCCP ausente o fuera del límite de 1–79 bytes");
    }
    let previousSpace = false;
    for (let i = 0; i < nameEnd; i++) {
        const byte = body[i];
        const validCharacter = (byte >= 32 && byte <= 126) || (byte >= 161 && byte <= 255);
        const isSpace = byte === 32;
        if (!validCharacter || (isSpace && (i === 0 || i === nameEnd - 1 || previousSpace))) {
            throw new Error("PNG dañado: nombre de perfil iCCP contiene caracteres no permitidos");
        }
        previousSpace = isSpace;
    }
    if (nameEnd + 2 >= body.length) {
        throw new Error("PNG dañado: datos iCCP comprimidos ausentes o truncados");
    }
    if (body[nameEnd + 1] !== 0) {
        throw new Error("PNG dañado: método de compresión iCCP no soportado");
    }
    try {
        // iCCP contiene un único flujo zlib. No aceptar bytes finales ni un
        // segundo flujo concatenado que inflateSync podría dejar sin consumir.
        const compressed = body.subarray(nameEnd + 2);
        const result = (0, node_zlib_1.inflateSync)(compressed, {
            maxOutputLength: 16 * 1024 * 1024,
            info: true,
        });
        if (result.engine.bytesWritten !== compressed.length) {
            throw new Error("datos sobrantes después del flujo zlib iCCP");
        }
        return result.buffer;
    }
    catch (error) {
        if (error instanceof Error && error.message.includes("datos sobrantes"))
            throw error;
        throw new Error(`PNG dañado: perfil iCCP comprimido no válido: ${error instanceof Error ? error.message : String(error)}`);
    }
}
/** El iCCP tiene prioridad sobre sRGB según PNG Third Edition. */
function pngColorProfile(chunks, colorType) {
    const cICP = chunks.find(chunk => chunk.type === "cICP");
    if (cICP) {
        const [primaries, transfer, matrix, fullRange] = cICP.body;
        if (![1, 4, 5, 8, 13].includes(transfer) || matrix !== 0 ||
            (fullRange !== 0 && fullRange !== 1) || ![1, 9, 12].includes(primaries)) {
            throw new Error("PNG cICP no compatible: se admiten transferencias gamma 2.2, gamma 2.8, lineal, BT.709 o sRGB, rango completo o limitado, matriz identidad y primarias BT.709, BT.2020 o Display P3");
        }
        const isFullRange = fullRange === 1;
        if (colorType === 0 || colorType === 4) {
            return { icc: transfer === 13 && isFullRange
                    ? (0, icc_js_1.buildGraySrgbProfile)()
                    : (0, icc_js_1.buildPngGrayTransferProfile)(transfer, isFullRange) };
        }
        if (primaries === 1 && transfer === 13 && isFullRange)
            return { icc: (0, icc_js_1.buildSrgbProfile)() };
        const chromaticities = primaries === 1
            ? [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000]
            : primaries === 12
                ? [31270, 32900, 68000, 32000, 26500, 69000, 15000, 6000]
                : [31270, 32900, 70800, 29200, 17000, 79700, 13100, 4600];
        return { icc: transfer === 13 && isFullRange
                ? (0, icc_js_1.buildPngRgbSrgbProfile)(chromaticities)
                : (0, icc_js_1.buildPngRgbTransferProfile)(chromaticities, transfer, isFullRange) };
    }
    const embedded = chunks.find(chunk => chunk.type === "iCCP");
    if (embedded)
        return { icc: decodeIccp(embedded.body) };
    const makeSrgb = () => colorType === 0 || colorType === 4 ? (0, icc_js_1.buildGraySrgbProfile)() : (0, icc_js_1.buildSrgbProfile)();
    const srgb = chunks.find(chunk => chunk.type === "sRGB");
    if (srgb) {
        const renderingIntent = ["perceptual", "relative", "saturation", "absolute"][srgb.body[0]];
        return { icc: makeSrgb(), renderingIntent };
    }
    const gamma = chunks.find(chunk => chunk.type === "gAMA");
    const chromaticities = chunks.find(chunk => chunk.type === "cHRM");
    if (!gamma && !chromaticities)
        return { icc: null };
    const isGray = colorType === 0 || colorType === 4;
    if (isGray) {
        if (gamma)
            return { icc: (0, icc_js_1.buildPngGrayProfile)(gamma.body.readUInt32BE(0)) };
        return { icc: null, warning: "cHRM no define una curva de transferencia para esta imagen gris; no se generó un perfil ICC de origen." };
    }
    if (!gamma || !chromaticities) {
        return { icc: null, warning: "PNG RGB contiene gAMA/cHRM incompletos; no puede construirse un perfil ICC de origen sin ambos chunks." };
    }
    const srgbValues = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];
    const matchesSrgbGamma = gamma.body.readUInt32BE(0) === 45455;
    const matchesSrgbChromaticities = srgbValues.every((value, index) => chromaticities.body.readUInt32BE(index * 4) === value);
    if (matchesSrgbGamma && matchesSrgbChromaticities)
        return { icc: makeSrgb() };
    const coordinates = Array.from({ length: 8 }, (_, index) => chromaticities.body.readUInt32BE(index * 4));
    return { icc: (0, icc_js_1.buildPngRgbProfile)(gamma.body.readUInt32BE(0), coordinates) };
}
/** Datos mínimos de un PNG sin decodificarlo (dimensiones, ICC, ppp). */
function pngInfo(buf) {
    const chunks = readPngChunks(buf);
    const header = chunks[0];
    const { width, height } = validatePngHeader(header.body);
    const colorProfile = pngColorProfile(chunks, header.body[9]);
    const icc = colorProfile.icc;
    let dpi = null;
    for (const chunk of chunks) {
        if (chunk.type === "pHYs" && chunk.body.length === 9 && chunk.body[8] === 1) {
            dpi = Math.round(chunk.body.readUInt32BE(0) * 0.0254);
        }
    }
    return { width, height, icc, dpi, renderingIntent: colorProfile.renderingIntent, colorWarning: colorProfile.warning };
}
function unfilter(raw, off, w, h, bitsPerPx) {
    const bpp = Math.max(1, bitsPerPx >> 3);
    const stride = Math.ceil((w * bitsPerPx) / 8);
    const img = Buffer.alloc(stride * h);
    if (!Number.isSafeInteger(stride * h) || stride * h > raw.length || off < 0 || off > raw.length - (stride + 1) * h) {
        throw new Error("PNG dañado: pasada de imagen truncada");
    }
    for (let y = 0; y < h; y++) {
        const f = raw[off + y * (stride + 1)];
        if (f > 4)
            throw new Error("PNG dañado: filtro de fila desconocido");
        const src = off + y * (stride + 1) + 1;
        const dst = y * stride;
        for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? img[dst + x - bpp] : 0;
            const b = y > 0 ? img[dst - stride + x] : 0;
            const c = x >= bpp && y > 0 ? img[dst - stride + x - bpp] : 0;
            let v = raw[src + x];
            if (f === 1)
                v += a;
            else if (f === 2)
                v += b;
            else if (f === 3)
                v += (a + b) >> 1;
            else if (f === 4) {
                const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
                v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            img[dst + x] = v & 255;
        }
    }
    return { img, used: (stride + 1) * h };
}
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
function decodePng(buf) {
    const chunks = readPngChunks(buf);
    const header = validatePngHeader(chunks[0].body);
    const { width, height, depth, interlace } = header;
    const ctype = header.colorType;
    let palette = null;
    let trns = null;
    const colorProfile = pngColorProfile(chunks, header.colorType);
    const icc = colorProfile.icc;
    let dpi = null;
    const idat = [];
    for (const chunk of chunks) {
        const body = chunk.body;
        if (chunk.type === "PLTE")
            palette = body;
        else if (chunk.type === "tRNS")
            trns = body;
        else if (chunk.type === "pHYs" && body.length === 9 && body[8] === 1)
            dpi = Math.round(body.readUInt32BE(0) * 0.0254);
        else if (chunk.type === "IDAT")
            idat.push(body);
    }
    const chPerPx = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
    if (!chPerPx)
        throw new Error("Tipo de color PNG no soportado");
    if (ctype === 3 && (!palette || palette.length === 0 || palette.length % 3 !== 0 || palette.length > 768)) {
        throw new Error("PNG indexado con paleta no válida");
    }
    if (palette && (palette.length === 0 || palette.length % 3 !== 0 || palette.length > 768))
        throw new Error("Paleta PNG no válida");
    if (trns && (ctype === 0 && trns.length !== 2 || ctype === 2 && trns.length !== 6 || ctype === 3 && (!palette || trns.length < 1 || trns.length > palette.length / 3) || ctype === 4 || ctype === 6)) {
        throw new Error("Chunk tRNS no válido para el tipo de color PNG");
    }
    const bitsPerPx = chPerPx * depth;
    const stride = Math.ceil((width * bitsPerPx) / 8);
    const passDimensions = interlace ? ADAM7.map(([xs, ys, dx, dy]) => ({
        width: Math.max(0, Math.ceil((width - xs) / dx)),
        height: Math.max(0, Math.ceil((height - ys) / dy))
    })) : [{ width, height }];
    const expectedRaw = passDimensions.reduce((total, pass) => total + (pass.width && pass.height ? (Math.ceil(pass.width * bitsPerPx / 8) + 1) * pass.height : 0), 0);
    const rasterBytes = stride * height;
    const outputBytes = width * height * (ctype === 0 || ctype === 4 ? 1 : 3);
    const alphaBytes = ctype === 4 || ctype === 6 || trns ? width * height : 0;
    const maxPassBytes = interlace ? Math.max(0, ...passDimensions.map(pass => pass.width && pass.height ? Math.ceil(pass.width * bitsPerPx / 8) * pass.height : 0)) : 0;
    const compressedBytes = idat.reduce((total, chunk) => total + chunk.length, 0);
    // Cuenta simultáneamente IDAT concatenado, raster inflado, imagen filtrada,
    // pasada Adam7 temporal y buffers finales. El Buffer de entrada ya existe
    // y no se vuelve a contabilizar.
    const peakDecodeBytes = expectedRaw + compressedBytes + rasterBytes +
        outputBytes + alphaBytes + maxPassBytes;
    if (!Number.isSafeInteger(expectedRaw) || expectedRaw <= 0 ||
        !Number.isSafeInteger(peakDecodeBytes) || peakDecodeBytes > MAX_PNG_DECODE_MEMORY) {
        throw new Error("PNG no válido: memoria de decodificación excede el límite de seguridad");
    }
    let inflated;
    try {
        // PNG IDAT contiene exactamente un flujo zlib concatenado entre chunks.
        // Node puede aceptar bytes posteriores al fin del flujo; comparar el
        // consumo real evita admitir payloads ambiguos o datos ocultos al final.
        inflated = (0, node_zlib_1.inflateSync)(Buffer.concat(idat), {
            maxOutputLength: expectedRaw + 1,
            info: true,
        });
    }
    catch {
        throw new Error("PNG dañado: flujo IDAT inválido o tamaño descomprimido excesivo");
    }
    if (inflated.engine.bytesWritten !== compressedBytes) {
        throw new Error("PNG dañado: datos sobrantes después del flujo zlib IDAT");
    }
    const raw = inflated.buffer;
    if (raw.length !== expectedRaw)
        throw new Error("PNG dañado: tamaño de datos descomprimidos incorrecto");
    let img;
    if (!interlace)
        img = unfilter(raw, 0, width, height, bitsPerPx).img;
    else {
        // Adam7: se reconstruye la imagen completa copiando cada píxel de su pasada
        img = Buffer.alloc(stride * height);
        let off = 0;
        for (const [xs, ys, dx, dy] of ADAM7) {
            const pw = Math.ceil((width - xs) / dx), ph = Math.ceil((height - ys) / dy);
            if (pw <= 0 || ph <= 0)
                continue;
            const { img: pass, used } = unfilter(raw, off, pw, ph, bitsPerPx);
            off += used;
            const ps = Math.ceil((pw * bitsPerPx) / 8);
            for (let y = 0; y < ph; y++)
                for (let x = 0; x < pw; x++) {
                    const X = xs + x * dx, Y = ys + y * dy;
                    if (bitsPerPx >= 8)
                        pass.copy(img, Y * stride + X * (bitsPerPx >> 3), y * ps + x * (bitsPerPx >> 3), y * ps + (x + 1) * (bitsPerPx >> 3));
                    else {
                        const sb = x * bitsPerPx, db = X * bitsPerPx;
                        const v = (pass[y * ps + (sb >> 3)] >> (8 - bitsPerPx - (sb & 7))) & ((1 << bitsPerPx) - 1);
                        img[Y * stride + (db >> 3)] |= v << (8 - bitsPerPx - (db & 7));
                    }
                }
        }
    }
    const maxv = (1 << depth) - 1;
    const sampleRaw = (row, idx) => {
        const base = row * stride;
        if (depth === 8)
            return img[base + idx];
        if (depth === 16)
            return img.readUInt16BE(base + idx * 2);
        const bit = idx * depth;
        return (img[base + (bit >> 3)] >> (8 - depth - (bit & 7))) & maxv;
    };
    const sample = (row, idx) => depth === 16 ? sampleRaw(row, idx) >>> 8 : sampleRaw(row, idx);
    const scale = (v) => (depth === 8 || depth === 16 ? v : Math.round((v * 255) / maxv));
    const n = width * height;
    let channels = 1;
    let data;
    let alpha = null;
    if (ctype === 3) {
        if (!palette)
            throw new Error("PNG indexado sin paleta");
        channels = 3;
        data = new Uint8Array(n * 3);
        if (trns)
            alpha = new Uint8Array(n).fill(255);
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const i = sample(y, x), o = y * width + x;
                if (i * 3 + 2 >= palette.length)
                    throw new Error("PNG dañado: índice de paleta fuera de rango");
                data[o * 3] = palette[i * 3];
                data[o * 3 + 1] = palette[i * 3 + 1];
                data[o * 3 + 2] = palette[i * 3 + 2];
                if (alpha && trns && i < trns.length)
                    alpha[o] = trns[i];
            }
    }
    else if (ctype === 0 || ctype === 4) {
        data = new Uint8Array(n);
        if (ctype === 4 || trns)
            alpha = new Uint8Array(n);
        const transparentGray = ctype === 0 && trns ? trns.readUInt16BE(0) : -1;
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const o = y * width + x, grayIndex = x * chPerPx;
                data[o] = scale(sample(y, grayIndex));
                if (ctype === 4)
                    alpha[o] = sample(y, grayIndex + 1);
                else if (alpha)
                    alpha[o] = sampleRaw(y, grayIndex) === transparentGray ? 0 : 255;
            }
    }
    else {
        channels = 3;
        data = new Uint8Array(n * 3);
        if (ctype === 6 || trns)
            alpha = new Uint8Array(n);
        const transparentRgb = ctype === 2 && trns ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)] : null;
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const o = y * width + x, pixel = x * chPerPx;
                for (let k = 0; k < 3; k++)
                    data[o * 3 + k] = sample(y, pixel + k);
                if (ctype === 6)
                    alpha[o] = sample(y, pixel + 3);
                else if (alpha && transparentRgb) {
                    alpha[o] = transparentRgb.every((v, k) => sampleRaw(y, pixel + k) === v) ? 0 : 255;
                }
            }
    }
    return { width, height, channels, data, alpha, icc, dpi, renderingIntent: colorProfile.renderingIntent, colorWarning: colorProfile.warning };
}
