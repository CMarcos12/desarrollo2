"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseJpegFrameInfo = parseJpegFrameInfo;
const JPEG_FRAME_MARKERS = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
]);
/**
 * Lee la cabecera de un JPEG hasta encontrar un marcador SOF.
 * No decodifica coeficientes ni reconstruye píxeles.
 */
function parseJpegFrameInfo(data) {
    if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) {
        throw new Error("JPEG inválido: falta el marcador SOI");
    }
    let offset = 2;
    while (offset < data.length) {
        if (data[offset] !== 0xff)
            throw new Error("JPEG inválido: se esperaba un marcador");
        while (offset < data.length && data[offset] === 0xff)
            offset++;
        if (offset >= data.length)
            throw new Error("JPEG truncado al leer un marcador");
        const marker = data[offset++];
        if (marker === 0x00)
            throw new Error("JPEG inválido: byte de relleno fuera de datos de entropía");
        if (marker === 0xd9)
            throw new Error("JPEG inválido: EOI antes de un marcador SOF");
        if (marker === 0xd8)
            throw new Error("JPEG inválido: SOI duplicado");
        if (marker >= 0xd0 && marker <= 0xd7 || marker === 0x01)
            continue;
        if (offset + 2 > data.length)
            throw new Error("JPEG truncado al leer longitud de segmento");
        const segmentLength = data[offset] * 256 + data[offset + 1];
        if (segmentLength < 2 || offset + segmentLength > data.length) {
            throw new Error("JPEG inválido: longitud de segmento fuera de rango");
        }
        if (JPEG_FRAME_MARKERS.has(marker)) {
            if (segmentLength < 8)
                throw new Error("JPEG inválido: segmento SOF demasiado corto");
            const precision = data[offset + 2];
            const height = data[offset + 3] * 256 + data[offset + 4];
            const width = data[offset + 5] * 256 + data[offset + 6];
            const components = data[offset + 7];
            if (precision !== 8 && precision !== 12)
                throw new Error("JPEG inválido: precisión de muestra no admitida");
            if (width < 1 || height < 1)
                throw new Error("JPEG inválido: dimensiones de fotograma nulas");
            if (components < 1 || components > 4 || segmentLength !== 8 + 3 * components) {
                throw new Error("JPEG inválido: número de componentes o longitud SOF incorrectos");
            }
            const componentIds = [];
            const samplingFactors = [];
            const seen = new Set();
            for (let i = 0; i < components; i++) {
                const base = offset + 8 + i * 3;
                const id = data[base];
                const sampling = data[base + 1];
                const horizontal = sampling >> 4;
                const vertical = sampling & 0x0f;
                const quantizationTable = data[base + 2];
                if (seen.has(id) || horizontal < 1 || horizontal > 4 || vertical < 1 || vertical > 4 ||
                    quantizationTable > 3) {
                    throw new Error("JPEG inválido: descriptor de componente SOF incorrecto");
                }
                seen.add(id);
                componentIds.push(id);
                samplingFactors.push({ horizontal, vertical, quantizationTable });
            }
            return {
                width, height, precision, components, componentIds, samplingFactors,
                frameMarker: marker,
                progressive: marker === 0xc2 || marker === 0xc6 || marker === 0xca || marker === 0xce
            };
        }
        if (marker === 0xda)
            throw new Error("JPEG inválido: SOS antes de un marcador SOF");
        offset += segmentLength;
    }
    throw new Error("JPEG inválido: no se encontró un marcador SOF");
}
