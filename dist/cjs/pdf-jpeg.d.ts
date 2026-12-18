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
    /** Offset del primer byte del flujo de entropía tras SOS. */
    readonly entropyDataOffset: number;
    readonly restartInterval: number;
}
/** Analiza las tablas y la cabecera de una exploración SOS por índice (base cero). */
export declare function parseJpegScanInfo(data: Uint8Array, scanIndex?: number): PdfJpegScanInfo;
/** Analiza todas las cabeceras SOS de un JPEG, conservando el estado de tablas entre exploraciones. */
export declare function parseJpegScansInfo(data: Uint8Array): PdfJpegScanInfo[];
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
/**
 * Lector del flujo de entropía JPEG. El offset inicial debe apuntar al primer
 * byte posterior a la cabecera SOS; aplica byte-stuffing FF00 y controla RSTn.
 */
export declare class JpegEntropyBitReader {
    private readonly data;
    private offset;
    private currentByte;
    private remainingBits;
    constructor(data: Uint8Array, startOffset: number);
    get byteOffset(): number;
    readBit(): number;
    readBits(count: number): number;
    /** Descarta el resto del byte y consume el marcador de reinicio esperado. */
    readRestartMarker(expectedIndex: number): void;
    /** Valida el relleno final de bits y devuelve el offset del siguiente marcador. */
    finishScan(): number;
    private readEntropyByte;
}
/** Extiende un entero JPEG de magnitud a su valor con signo (regla RECEIVE). */
export declare function extendJpegMagnitude(value: number, size: number): number;
export interface PdfJpegBaselineBlock {
    /** Coeficientes en orden zigzag: índice 0 es DC, 1..63 son AC. */
    readonly coefficientsInZigZagOrder: readonly number[];
    readonly dcPredictor: number;
}
/**
 * Decodifica un bloque secuencial baseline: diferencial DC y run/size AC.
 * Devuelve coeficientes cuantizados; aún no aplica DQT ni IDCT.
 */
export declare function decodeJpegBaselineBlock(reader: JpegEntropyBitReader, dcTable: PdfJpegCanonicalHuffmanTable, acTable: PdfJpegCanonicalHuffmanTable, previousDc: number, precision?: 8 | 12): PdfJpegBaselineBlock;
/** Índices naturales (fila * 8 + columna) del orden zigzag JPEG. */
export declare const JPEG_ZIGZAG_TO_NATURAL: readonly number[];
/** Multiplica coeficientes cuantizados y tabla DQT, ambos en orden zigzag. */
export declare function dequantizeJpegBlock(coefficientsInZigZagOrder: readonly number[], quantizationValuesInZigZagOrder: readonly number[]): number[];
/**
 * IDCT 8x8 de referencia, separable en dos pasadas.
 * Recibe coeficientes en orden natural y devuelve muestras con level shift
 * y saturación al rango de la precisión indicada.
 */
export declare function inverseJpegDctBlock(coefficientsInNaturalOrder: readonly number[], precision?: 8 | 12): number[];
/** Reconstruye las 64 muestras espaciales de un bloque JPEG baseline. */
export declare function reconstructJpegBaselineBlock(coefficientsInZigZagOrder: readonly number[], quantizationValuesInZigZagOrder: readonly number[], precision?: 8 | 12): number[];
export interface PdfJpegBaselineComponentTables {
    readonly componentId: number;
    readonly quantizationValuesInZigZagOrder: readonly number[];
    readonly dcTable: PdfJpegCanonicalHuffmanTable;
    readonly acTable: PdfJpegCanonicalHuffmanTable;
}
/**
 * Resuelve y valida las tablas requeridas para decodificar un componente
 * JPEG baseline secuencial a partir de los metadatos de su exploración.
 */
export declare function prepareJpegBaselineComponent(scan: PdfJpegScanInfo, componentId: number): PdfJpegBaselineComponentTables;
export interface PdfJpegDecodedBaselineBlock {
    readonly samples: readonly number[];
    readonly dcPredictor: number;
}
/** Decodifica, descuantiza y aplica IDCT a un bloque de un componente baseline. */
export declare function decodeAndReconstructJpegBaselineBlock(reader: JpegEntropyBitReader, tables: PdfJpegBaselineComponentTables, previousDc: number): PdfJpegDecodedBaselineBlock;
export interface PdfJpegRgbSample {
    readonly red: number;
    readonly green: number;
    readonly blue: number;
}
/** Convierte una muestra YCbCr JPEG a RGB con saturación de precisión. */
export declare function convertJpegYCbCrToRgb(luminance: number, chromaBlue: number, chromaRed: number, precision?: 8 | 12): PdfJpegRgbSample;
export interface PdfJpegComponentPlaneLayout {
    readonly componentId: number;
    readonly horizontalSampling: number;
    readonly verticalSampling: number;
    readonly width: number;
    readonly height: number;
    readonly paddedWidth: number;
    readonly paddedHeight: number;
    readonly blocksPerMcuHorizontal: number;
    readonly blocksPerMcuVertical: number;
    readonly blockColumns: number;
    readonly blockRows: number;
}
export interface PdfJpegMcuLayout {
    readonly frameWidth: number;
    readonly frameHeight: number;
    readonly maximumHorizontalSampling: number;
    readonly maximumVerticalSampling: number;
    readonly mcuColumns: number;
    readonly mcuRows: number;
    readonly totalMcus: number;
    readonly components: readonly PdfJpegComponentPlaneLayout[];
}
/** Calcula geometría MCU y planos de componentes, sin decodificar el flujo de entropía. */
export declare function calculateJpegMcuLayout(frame: PdfJpegFrameInfo): PdfJpegMcuLayout;
export interface PdfJpegComponentPlane {
    readonly componentId: number;
    readonly width: number;
    readonly height: number;
    readonly paddedWidth: number;
    readonly paddedHeight: number;
    readonly data: Uint8Array;
}
/** Crea un plano de componente con dimensiones visibles, sin padding MCU. */
export declare function createJpegComponentPlane(layout: PdfJpegComponentPlaneLayout, maxPixels?: number): PdfJpegComponentPlane;
/** Copia un bloque IDCT 8×8 en el plano, recortando el padding de los bordes. */
export declare function writeJpegBlockToPlane(plane: PdfJpegComponentPlane, blockX: number, blockY: number, samples: readonly number[]): void;
/** Amplía un plano submuestreado mediante vecino más cercano al tamaño del fotograma. */
export declare function upsampleJpegComponentPlane(plane: PdfJpegComponentPlane, horizontalSampling: number, verticalSampling: number, maximumHorizontalSampling: number, maximumVerticalSampling: number, outputWidth: number, outputHeight: number, maxPixels?: number): Uint8Array;
/** Compone planos ya reconstruidos en una imagen RGB intercalada de 8 bits. */
export declare function renderJpegRgbImage(frame: PdfJpegFrameInfo, planes: readonly PdfJpegComponentPlane[], colorModel: "gray" | "ycbcr", maxPixels?: number): Uint8Array;
export interface PdfJpegDecodedBaselineScan {
    readonly planes: readonly PdfJpegComponentPlane[];
    readonly mcusDecoded: number;
    readonly blocksDecoded: number;
    readonly nextMarkerOffset: number;
}
/**
 * Decodifica una exploración JPEG baseline completa (intercalada o de un
 * componente), incluyendo intervalos restart, y devuelve planos espaciales.
 */
export declare function decodeJpegBaselineScan(data: Uint8Array, scan: PdfJpegScanInfo, maxPixels?: number): PdfJpegDecodedBaselineScan;
