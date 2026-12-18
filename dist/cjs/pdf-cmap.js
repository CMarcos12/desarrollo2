"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsePdfCidCMap = parsePdfCidCMap;
exports.parsePdfToUnicodeCMap = parsePdfToUnicodeCMap;
function fail(message) {
    throw new Error("CMap PDF inválido: " + message);
}
function hexBytes(value, label) {
    if (!value || !/^[0-9a-fA-F]+$/.test(value)) {
        fail(label + " debe contener dígitos hexadecimales");
    }
    // PDF hex strings with an odd nibble are padded on the right with zero.
    return Buffer.from(value.length % 2 === 0 ? value : value + "0", "hex");
}
function sourceNumber(bytes) {
    if (bytes.length < 1 || bytes.length > 4)
        fail("los códigos fuente deben ocupar entre 1 y 4 bytes");
    return bytes.readUIntBE(0, bytes.length);
}
function sourceKey(bytes) {
    return bytes.toString("hex").toUpperCase();
}
function decodeUtf16Be(bytes) {
    if (bytes.length % 2 !== 0)
        fail("un destino Unicode UTF-16BE tiene longitud impar");
    let output = "";
    for (let i = 0; i < bytes.length; i += 2) {
        const unit = bytes.readUInt16BE(i);
        if (unit >= 0xd800 && unit <= 0xdbff) {
            if (i + 3 >= bytes.length)
                fail("par sustituto UTF-16BE incompleto");
            const low = bytes.readUInt16BE(i + 2);
            if (low < 0xdc00 || low > 0xdfff)
                fail("par sustituto UTF-16BE inválido");
            output += String.fromCodePoint(0x10000 + ((unit - 0xd800) << 10) + low - 0xdc00);
            i += 2;
        }
        else if (unit >= 0xdc00 && unit <= 0xdfff) {
            fail("sustituto bajo UTF-16BE sin pareja");
        }
        else
            output += String.fromCharCode(unit);
    }
    return output;
}
function incrementBytes(bytes, amount) {
    const result = Buffer.from(bytes);
    let carry = amount;
    for (let i = result.length - 1; i >= 0 && carry > 0; i--) {
        const sum = result[i] + (carry % 256);
        carry = Math.floor(carry / 256) + Math.floor(sum / 256);
        result[i] = sum & 255;
    }
    if (carry > 0)
        fail("desbordamiento al expandir un destino bfrange");
    return result;
}
function blockBodies(source, begin, end) {
    const starts = [...source.matchAll(new RegExp("\\b" + begin + "\\b", "g"))].length;
    const ends = [...source.matchAll(new RegExp("\\b" + end + "\\b", "g"))].length;
    if (starts !== ends)
        fail("bloques " + begin + "/" + end + " incompletos");
    const expression = new RegExp("(?:^|\\s)(\\d+)\\s+" + begin + "\\b([\\s\\S]*?)\\b" + end + "\\b", "g");
    const blocks = [...source.matchAll(expression)].map(match => ({
        body: match[2],
        declaredCount: Number(match[1])
    }));
    if (blocks.length !== starts)
        fail("falta el contador entero antes de " + begin);
    for (const block of blocks) {
        if (!Number.isSafeInteger(block.declaredCount))
            fail("contador inválido en bloque " + begin);
    }
    return blocks;
}
function tokens(body) {
    const clean = body.replace(/%[^\r\n]*/g, "");
    const result = [];
    const expression = /<([0-9a-fA-F]+)>|(\[|\])/g;
    let position = 0;
    for (const match of clean.matchAll(expression)) {
        if (clean.slice(position, match.index).trim())
            fail("token inesperado dentro de bloque CMap");
        result.push(match[1] !== undefined ? "<" + match[1] + ">" : match[2]);
        position = match.index + match[0].length;
    }
    if (clean.slice(position).trim())
        fail("contenido residual en bloque CMap");
    return result;
}
function parseHexToken(token, label) {
    if (!token.startsWith("<") || !token.endsWith(">"))
        fail("se esperaba un código hexadecimal para " + label);
    return hexBytes(token.slice(1, -1), label);
}
function cidTokens(body) {
    const clean = body.replace(/%[^\r\n]*/g, "");
    const result = [];
    const expression = /<([0-9a-fA-F]+)>|(\d+)/g;
    let position = 0;
    for (const match of clean.matchAll(expression)) {
        if (clean.slice(position, match.index).trim())
            fail("token inesperado dentro de bloque CMap CID");
        result.push(match[1] !== undefined ? "<" + match[1] + ">" : match[2]);
        position = match.index + match[0].length;
    }
    if (clean.slice(position).trim())
        fail("contenido residual en bloque CMap CID");
    return result;
}
/**
 * Analiza CMaps de codificación CID (begincidchar/begincidrange).
 * No ejecuta PostScript ni resuelve nombres CMap predefinidos.
 */
function parsePdfCidCMap(input, options = {}) {
    const maxInputBytes = options.maxInputBytes ?? 16 * 1024 * 1024;
    const maxEntries = options.maxEntries ?? 1_000_000;
    if (!Number.isSafeInteger(maxInputBytes) || maxInputBytes < 1 ||
        !Number.isSafeInteger(maxEntries) || maxEntries < 1) {
        throw new RangeError("Los límites del CMap CID deben ser enteros positivos");
    }
    if (!Buffer.isBuffer(input) && typeof input !== "string") {
        throw new TypeError("El CMap CID debe ser Buffer o string");
    }
    const source = Buffer.isBuffer(input) ? input.toString("latin1") : input;
    if ([...source].some(character => character.charCodeAt(0) > 0xff)) {
        fail("el CMap CID string debe representar bytes Latin-1");
    }
    if (Buffer.byteLength(source, "latin1") > maxInputBytes)
        fail("el CMap CID supera el límite de entrada");
    const syntax = source.replace(/%[^\r\n]*/g, "");
    const baseCMap = options.baseCMap;
    if (/\busecmap\b/.test(syntax) && baseCMap === undefined) {
        fail("usecmap requiere resolver explícitamente el CMap base antes del análisis CID");
    }
    const codeSpaceRanges = [...(baseCMap?.codeSpaceRanges ?? [])];
    if (codeSpaceRanges.length > maxEntries)
        fail("el CMap CID base supera el límite de rangos codespace");
    const mappings = new Map(baseCMap?.mappings ?? []);
    if (mappings.size > maxEntries)
        fail("el CMap CID base supera el límite de asignaciones");
    const localMappings = new Set();
    for (const block of blockBodies(syntax, "begincodespacerange", "endcodespacerange")) {
        const values = cidTokens(block.body);
        if (values.length === 0 || values.length % 2 !== 0 ||
            values.length / 2 !== block.declaredCount) {
            fail("contador o cantidad incorrecta en begincodespacerange CID");
        }
        for (let i = 0; i < values.length; i += 2) {
            const start = parseHexToken(values[i], "inicio codespace CID");
            const end = parseHexToken(values[i + 1], "fin codespace CID");
            if (start.length !== end.length || sourceNumber(start) > sourceNumber(end)) {
                fail("intervalo codespace CID incoherente");
            }
            codeSpaceRanges.push({ start: sourceKey(start), end: sourceKey(end) });
            if (codeSpaceRanges.length > maxEntries)
                fail("el CMap CID supera el límite de rangos codespace");
        }
    }
    const add = (code, cid) => {
        if (code.length < 1 || code.length > 4)
            fail("los códigos CID fuente deben ocupar entre 1 y 4 bytes");
        if (!Number.isSafeInteger(cid) || cid < 0 || cid > 0xffff)
            fail("CID fuera del intervalo 0..65535");
        const key = sourceKey(code);
        if (localMappings.has(key))
            fail("código CID duplicado: <" + key + ">");
        localMappings.add(key);
        mappings.set(key, cid);
        if (mappings.size > maxEntries)
            fail("el CMap CID supera el límite de asignaciones");
    };
    for (const block of blockBodies(syntax, "begincidchar", "endcidchar")) {
        const values = cidTokens(block.body);
        if (values.length === 0 || values.length % 2 !== 0 ||
            values.length / 2 !== block.declaredCount) {
            fail("contador o cantidad incorrecta en begincidchar");
        }
        for (let i = 0; i < values.length; i += 2) {
            if (!/^\d+$/.test(values[i + 1]))
                fail("CID debe ser un entero decimal");
            add(parseHexToken(values[i], "código cidchar"), Number(values[i + 1]));
        }
    }
    for (const block of blockBodies(syntax, "begincidrange", "endcidrange")) {
        const values = cidTokens(block.body);
        if (values.length === 0 || values.length % 3 !== 0 ||
            values.length / 3 !== block.declaredCount) {
            fail("contador o cantidad incorrecta en begincidrange");
        }
        for (let i = 0; i < values.length; i += 3) {
            const start = parseHexToken(values[i], "inicio cidrange");
            const end = parseHexToken(values[i + 1], "fin cidrange");
            const first = sourceNumber(start), last = sourceNumber(end);
            if (start.length !== end.length || last < first)
                fail("intervalo cidrange incoherente");
            if (last - first + 1 > maxEntries - mappings.size)
                fail("rango cidrange supera el límite de asignaciones");
            if (!/^\d+$/.test(values[i + 2]))
                fail("CID inicial de cidrange debe ser un entero decimal");
            const firstCid = Number(values[i + 2]);
            if (!Number.isSafeInteger(firstCid) || firstCid < 0 || firstCid + last - first > 0xffff) {
                fail("rango CID excede el intervalo 0..65535");
            }
            for (let offset = 0; offset <= last - first; offset++) {
                add(incrementBytes(start, offset), firstCid + offset);
            }
        }
    }
    if (codeSpaceRanges.length === 0)
        fail("falta begincodespacerange en CMap CID");
    if (mappings.size === 0)
        fail("no se encontraron asignaciones cidchar/cidrange");
    const rangesByLength = new Map();
    for (const range of codeSpaceRanges) {
        const length = range.start.length / 2;
        const group = rangesByLength.get(length) ?? [];
        group.push({
            start: sourceNumber(Buffer.from(range.start, "hex")),
            end: sourceNumber(Buffer.from(range.end, "hex")),
            prefixMaxEnd: 0
        });
        rangesByLength.set(length, group);
    }
    for (const group of rangesByLength.values()) {
        group.sort((a, b) => a.start - b.start);
        let maximumEnd = -1;
        for (const range of group) {
            maximumEnd = Math.max(maximumEnd, range.end);
            range.prefixMaxEnd = maximumEnd;
        }
    }
    const inCodeSpace = (code) => {
        const group = rangesByLength.get(code.length);
        if (group === undefined)
            return false;
        const value = sourceNumber(code);
        let low = 0, high = group.length;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (group[middle].start <= value)
                low = middle + 1;
            else
                high = middle;
        }
        return low > 0 && group[low - 1].prefixMaxEnd >= value;
    };
    for (const key of mappings.keys()) {
        if (!inCodeSpace(Buffer.from(key, "hex")))
            fail("código CID fuera de codespace: <" + key + ">");
    }
    const lengths = [...rangesByLength.keys()].sort((a, b) => b - a);
    return {
        mappings,
        codeSpaceRanges: codeSpaceRanges.map(range => ({ ...range })),
        decode(data) {
            if (!Buffer.isBuffer(data))
                throw new TypeError("Los códigos CID deben ser un Buffer");
            const result = [];
            for (let position = 0; position < data.length;) {
                let matched = false;
                for (const length of lengths) {
                    if (position + length > data.length)
                        continue;
                    const code = data.subarray(position, position + length);
                    if (!inCodeSpace(code))
                        continue;
                    result.push(mappings.get(sourceKey(code)) ?? 0);
                    position += length;
                    matched = true;
                    break;
                }
                if (!matched)
                    fail("secuencia CID fuera de codespace en byte " + position);
            }
            return result;
        }
    };
}
function parsePdfToUnicodeCMap(input, options = {}) {
    const maxInputBytes = options.maxInputBytes ?? 16 * 1024 * 1024;
    const maxEntries = options.maxEntries ?? 1_000_000;
    if (!Number.isSafeInteger(maxInputBytes) || maxInputBytes < 1 ||
        !Number.isSafeInteger(maxEntries) || maxEntries < 1) {
        throw new RangeError("Los límites del CMap deben ser enteros positivos");
    }
    if (!Buffer.isBuffer(input) && typeof input !== "string")
        throw new TypeError("El CMap debe ser Buffer o string");
    const source = Buffer.isBuffer(input) ? input.toString("latin1") : input;
    if ([...source].some(character => character.charCodeAt(0) > 0xff)) {
        fail("el CMap string debe representar bytes Latin-1, no texto UTF-8");
    }
    if (Buffer.byteLength(source, "latin1") > maxInputBytes)
        fail("el CMap supera el límite de entrada");
    const syntax = source.replace(/%[^\r\n]*/g, "");
    const baseCMap = options.baseCMap;
    if (/\busecmap\b/.test(syntax) && !baseCMap)
        fail("usecmap requiere un CMap base resuelto");
    const mappings = new Map(baseCMap?.mappings ?? []);
    const localMappings = new Set();
    const codeSpaceRanges = [...(baseCMap?.codeSpaceRanges ?? [])];
    let entryCount = mappings.size;
    if (entryCount > maxEntries || codeSpaceRanges.length > maxEntries)
        fail("el CMap base supera los límites de entradas");
    for (const block of blockBodies(syntax, "begincodespacerange", "endcodespacerange")) {
        const values = tokens(block.body);
        if (values.length === 0 || values.length % 2 !== 0)
            fail("cantidad incorrecta de códigos codespace");
        if (values.length / 2 !== block.declaredCount)
            fail("el contador begincodespacerange no coincide con sus rangos");
        for (let i = 0; i < values.length; i += 2) {
            const start = parseHexToken(values[i], "codespace inicial");
            const end = parseHexToken(values[i + 1], "codespace final");
            if (start.length !== end.length || sourceNumber(start) > sourceNumber(end))
                fail("intervalo codespace incoherente");
            codeSpaceRanges.push({ start: sourceKey(start), end: sourceKey(end) });
            if (codeSpaceRanges.length > maxEntries)
                fail("el CMap supera el límite de rangos codespace");
        }
    }
    const addMapping = (code, destination) => {
        if (code.length < 1 || code.length > 4)
            fail("longitud de código fuente no soportada");
        const key = sourceKey(code);
        if (localMappings.has(key))
            fail("código fuente duplicado: <" + key + ">");
        localMappings.add(key);
        mappings.set(key, decodeUtf16Be(destination));
        entryCount++;
        if (entryCount > maxEntries)
            fail("el CMap supera el límite de entradas");
    };
    for (const block of blockBodies(syntax, "beginbfchar", "endbfchar")) {
        const values = tokens(block.body);
        if (values.length === 0 || values.length % 2 !== 0)
            fail("cantidad incorrecta de pares bfchar");
        if (values.length / 2 !== block.declaredCount)
            fail("el contador beginbfchar no coincide con sus pares");
        for (let i = 0; i < values.length; i += 2) {
            addMapping(parseHexToken(values[i], "código bfchar"), parseHexToken(values[i + 1], "destino bfchar"));
        }
    }
    for (const block of blockBodies(syntax, "beginbfrange", "endbfrange")) {
        const values = tokens(block.body);
        let i = 0;
        let rangeCount = 0;
        while (i < values.length) {
            rangeCount++;
            if (i + 2 >= values.length)
                fail("entrada bfrange incompleta");
            const start = parseHexToken(values[i++], "inicio bfrange");
            const end = parseHexToken(values[i++], "fin bfrange");
            const first = sourceNumber(start), last = sourceNumber(end);
            if (start.length !== end.length || last < first)
                fail("intervalo bfrange incoherente");
            const count = last - first + 1;
            if (!Number.isSafeInteger(count) || count > maxEntries - entryCount)
                fail("rango bfrange supera el límite de entradas");
            const destination = values[i++];
            if (destination === "[") {
                for (let offset = 0; offset < count; offset++) {
                    if (i >= values.length || values[i] === "]")
                        fail("lista de destinos bfrange incompleta");
                    addMapping(incrementBytes(start, offset), parseHexToken(values[i++], "destino bfrange"));
                }
                if (values[i++] !== "]")
                    fail("lista de destinos bfrange sin cierre");
            }
            else {
                const firstDestination = parseHexToken(destination, "destino bfrange");
                for (let offset = 0; offset < count; offset++) {
                    addMapping(incrementBytes(start, offset), incrementBytes(firstDestination, offset));
                }
            }
        }
        if (rangeCount !== block.declaredCount)
            fail("el contador beginbfrange no coincide con sus rangos");
    }
    if (codeSpaceRanges.length === 0)
        fail("falta begincodespacerange");
    if (mappings.size === 0)
        fail("no se encontraron asignaciones bfchar/bfrange");
    const rangesByLength = new Map();
    for (const range of codeSpaceRanges) {
        const start = sourceNumber(Buffer.from(range.start, "hex"));
        const end = sourceNumber(Buffer.from(range.end, "hex"));
        const length = range.start.length / 2;
        const group = rangesByLength.get(length) ?? [];
        group.push({ start, end, prefixMaxEnd: end });
        rangesByLength.set(length, group);
    }
    for (const group of rangesByLength.values()) {
        group.sort((a, b) => a.start - b.start);
        let maximumEnd = -1;
        for (const range of group) {
            maximumEnd = Math.max(maximumEnd, range.end);
            range.prefixMaxEnd = maximumEnd;
        }
    }
    const hasCodeSpace = (code) => {
        const group = rangesByLength.get(code.length);
        if (!group)
            return false;
        const value = sourceNumber(code);
        let low = 0, high = group.length;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (group[middle].start <= value)
                low = middle + 1;
            else
                high = middle;
        }
        return low > 0 && group[low - 1].prefixMaxEnd >= value;
    };
    for (const key of mappings.keys()) {
        if (!hasCodeSpace(Buffer.from(key, "hex")))
            fail("código asignado fuera de los codespace: <" + key + ">");
    }
    const codeLengths = [...rangesByLength.keys()].sort((a, b) => b - a);
    return {
        mappings,
        codeSpaceRanges: codeSpaceRanges.map(range => ({ ...range })),
        decode(data) {
            if (!Buffer.isBuffer(data))
                throw new TypeError("Los códigos de texto deben ser un Buffer");
            let output = "";
            for (let position = 0; position < data.length;) {
                let matched = false;
                for (const length of codeLengths) {
                    if (position + length > data.length)
                        continue;
                    const candidate = data.subarray(position, position + length);
                    if (!hasCodeSpace(candidate))
                        continue;
                    output += mappings.get(sourceKey(candidate)) ?? "\uFFFD";
                    position += length;
                    matched = true;
                    break;
                }
                if (!matched)
                    fail("secuencia de código fuera de los codespace en byte " + position);
            }
            return output;
        }
    };
}
