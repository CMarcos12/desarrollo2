import { type PdfTextRun } from "./pdf-content.js";
import { type PdfJpegFrameInfo, type PdfJpegScanInfo, type PdfJpegDecodedBaselineScan } from "./pdf-jpeg.js";
import { type ParsedPdfObject, type PdfDictionary, type PdfReference, type PdfStream, type PdfValue } from "./pdf-reader.js";
import { type PdfXrefSection } from "./pdf-xref.js";
export interface PdfImageStream {
    readonly stream: PdfStream;
    readonly width: number;
    readonly height: number;
    readonly bitsPerComponent: number;
    readonly imageMask: boolean;
    readonly colorSpace?: PdfValue;
}
/** Página resuelta desde el árbol /Pages, con atributos heredados aplicados. */
export interface PdfPageInfo {
    readonly object: number;
    readonly generation: number;
    readonly dictionary: PdfDictionary;
    readonly mediaBox: readonly [number, number, number, number];
    readonly cropBox: readonly [number, number, number, number];
    readonly resources?: PdfValue;
    readonly rotate: number;
}
/**
 * Lector PDF propio con tablas xref clásicas y xref streams.
 * Resuelve objetos indirectos, incluidos los comprimidos en /ObjStm, y decodifica
 * filtros de streams implementados. Los formatos no soportados se rechazan.
 */
export interface PdfClassicReaderOptions {
    /** Activa la validación estructural estricta de fuentes Type0/CID durante la extracción. */
    readonly validateFontStructures?: boolean;
}
export declare class PdfClassicReader {
    private readonly source;
    readonly xref: PdfXrefSection;
    private readonly validateFontStructures;
    private readonly cache;
    private readonly loading;
    private readonly toUnicodeCache;
    private readonly cidEncodingCache;
    private identityCidEncodingCache?;
    constructor(source: string, options?: PdfClassicReaderOptions);
    getObject(reference: number | PdfReference): ParsedPdfObject;
    private getCompressedObject;
    private resolveStreamLength;
    /**
     * Valida y expone los metadatos esenciales de un XObject de imagen.
     * No decodifica el formato de imagen ni altera sus bytes comprimidos.
     */
    getImageStream(reference: number | PdfReference, maxPixels?: number): PdfImageStream;
    /**
     * Lee dimensiones y componentes de un XObject JPEG /DCTDecode.
     * La imagen permanece codificada: este método no reconstruye píxeles.
     */
    getJpegFrameInfo(reference: number | PdfReference): PdfJpegFrameInfo;
    /**
     * Analiza tablas JPEG y cabecera SOS de un XObject /DCTDecode.
     * No decodifica todavía los coeficientes del flujo de entropía.
     */
    getJpegScanInfo(reference: number | PdfReference): PdfJpegScanInfo;
    /**
     * Decodifica una exploración baseline SOS de un XObject /DCTDecode a planos
     * de componentes, respetando el presupuesto de píxeles indicado.
     */
    getJpegBaselineScan(reference: number | PdfReference, maxPixels?: number): PdfJpegDecodedBaselineScan;
    /**
     * Decodifica una imagen JPEG baseline de PDF hasta RGB intercalado.
     * El modelo de color se exige explícitamente para no adivinar la semántica DCT.
     */
    getJpegBaselineRgbImage(reference: number | PdfReference, colorModel: "gray" | "ycbcr", maxPixels?: number): {
        readonly width: number;
        readonly height: number;
        readonly data: Uint8Array;
    };
    /**
     * Devuelve el stream codificado original sin aplicar /Filter.
     * Útil para conservar imágenes JPEG/JPX y otros datos que deban procesarse
     * en una etapa posterior sin pérdida ni conversión implícita.
     */
    getRawStream(reference: number | PdfReference): PdfStream;
    /** Devuelve los bytes de un stream; FlateDecode se expande con límite de memoria. */
    getStream(reference: number | PdfReference, maxDecodedBytes?: number): Buffer;
    resolve(value: PdfValue): PdfValue;
    /**
     * Recorre el árbol de páginas y aplica los atributos heredados de nodos /Pages.
     * Rechaza ciclos, nodos compartidos, relaciones /Parent incoherentes y /Count incorrectos.
     */
    getPages(maxPages?: number, maxDepth?: number): PdfPageInfo[];
    /**
     * Recupera los streams de contenido de una página en el orden PDF definido.
     * Cada stream se decodifica por separado y el presupuesto limita la suma de bytes.
     */
    getPageContentStreams(page: PdfPageInfo, maxDecodedBytes?: number): Buffer[];
    /**
     * Interpreta la secuencia léxica de operadores y operandos de las páginas.
     * No ejecuta operadores gráficos ni decodifica todavía cadenas mediante fuentes.
     */
    getPageContentOperations(page: PdfPageInfo, options?: {
        maxDecodedBytes?: number;
        maxOperations?: number;
        maxOperands?: number;
    }): Array<{
        streamIndex: number;
        operator: string;
        operands: PdfValue[];
    }>;
    /** Decodifica fuentes simples cuando declaran explícitamente WinAnsi o MacRoman. */
    private getSimpleFontUnicode;
    /** Decodifica los bytes de una fuente Type0 a CIDs sin inferir Unicode. */
    private getFontCidCodes;
    /** CMap CID Identity-H/Identity-V: códigos de 16 bits asignados al mismo CID. */
    private createIdentityCidCMap;
    /** Resuelve CMaps predefinidos Identity y /UseCMap con caché, ciclos y profundidad acotada. */
    private readCidEncodingCMap;
    /** Resuelve y cachea el mapa /ToUnicode de un recurso de fuente de página. */
    private getFontToUnicodeCMap;
    /** Resuelve /UseCMap de streams indirectos, con detección de ciclos y caché. */
    private readToUnicodeCMap;
    /**
     * Extrae las cadenas de los operadores de texto y conserva sus bytes originales.
     * Si el recurso de fuente activo tiene /ToUnicode, también devuelve el texto Unicode
     * decodificado; nunca adivina una codificación cuando ese mapa no existe.
     */
    getPageTextRuns(page: PdfPageInfo, options?: {
        maxDecodedBytes?: number;
        maxOperations?: number;
        maxOperands?: number;
        maxFormDepth?: number;
    }): PdfTextRun[];
    getRootObject(): ParsedPdfObject;
}
