export interface PdfJpegFrameInfo {
    readonly width: number;
    readonly height: number;
    readonly precision: number;
    readonly components: number;
    readonly componentIds: readonly number[];
    readonly samplingFactors: readonly {
        readonly horizontal: number;
        readonly vertical: number;
        readonly quantizationTable: number;
    }[];
    readonly frameMarker: number;
    readonly progressive: boolean;
}
/**
 * Lee la cabecera de un JPEG hasta encontrar un marcador SOF.
 * No decodifica coeficientes ni reconstruye píxeles.
 */
export declare function parseJpegFrameInfo(data: Uint8Array): PdfJpegFrameInfo;
export interface PdfJpegHuffmanTableInfo {
    readonly tableClass: "dc" | "ac";
    readonly tableId: number;
    readonly codeCounts: readonly number[];
    readonly symbols: readonly number[];
}
export interface PdfJpegQuantizationTableInfo {
    readonly tableId: number;
    readonly precision: 8 | 16;
    readonly values: readonly number[];
}
export interface PdfJpegScanInfo {
    readonly frame: PdfJpegFrameInfo;
    readonly quantizationTables: readonly PdfJpegQuantizationTableInfo[];
    readonly huffmanTables: readonly PdfJpegHuffmanTableInfo[];
    readonly components: readonly {
        readonly componentId: number;
        readonly dcTable: number;
        readonly acTable: number;
    }[];
    readonly spectralStart: number;
    readonly spectralEnd: number;
    readonly successiveApproximationHigh: number;
    readonly successiveApproximationLow: number;
}
/**
 * Analiza las tablas DQT/DHT y la cabecera SOS de un JPEG.
 * Los datos de entropía posteriores a SOS se dejan intactos para la etapa
 * posterior de decodificación Huffman.
 */
export declare function parseJpegScanInfo(data: Uint8Array): PdfJpegScanInfo;
export interface PdfJpegCanonicalHuffmanTable {
    readonly tableClass: "dc" | "ac";
    readonly tableId: number;
    readonly minCode: readonly number[];
    readonly maxCode: readonly number[];
    readonly valueOffset: readonly number[];
    readonly symbols: readonly number[];
}
/** Construye los rangos de códigos canónicos para decodificación bit a bit. */
export declare function buildJpegHuffmanLookup(table: PdfJpegHuffmanTableInfo): PdfJpegCanonicalHuffmanTable;
/** Decodifica un símbolo Huffman JPEG leyendo como máximo 16 bits. */
export declare function decodeJpegHuffmanSymbol(table: PdfJpegCanonicalHuffmanTable, readBit: () => number): number;
