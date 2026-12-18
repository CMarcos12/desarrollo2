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
