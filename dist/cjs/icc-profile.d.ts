/**
 * Gestión de color ICC escrita desde cero.
 * Lee perfiles ICC v2/v4 (matriz/TRC, LUT mft1/mft2 y mAB/mBA) y convierte colores
 * entre perfiles (p. ej. sRGB → CMYK de imprenta) con intención de renderizado y
 * compensación de punto negro opcional.
 */
export type Intent = "perceptual" | "relative" | "saturation" | "absolute";
declare const CLUT_OWNED_SAMPLES: unique symbol;
export declare class Clut {
    readonly grid: readonly number[];
    readonly outCh: number;
    private readonly samples;
    private readonly cellStrides;
    private readonly subGrid4;
    private readonly subStrides4;
    private readonly scratchFractions;
    /** Defensive snapshot; mutations to the returned array never affect eval(). */
    get data(): Float32Array;
    constructor(grid: number[], outCh: number, data: Float32Array, ownership?: typeof CLUT_OWNED_SAMPLES);
    private static fromOwnedSamples;
    static fromFunction(n: number, inCh: number, outCh: number, fn: (i: number[], o: number[]) => void): Clut;
    private tetra;
    /** Interpolación tetraédrica para 3 entradas y multilineal para 4 entradas. */
    eval(inp: ArrayLike<number>, out: Float64Array): void;
}
export declare class IccProfile {
    readonly space: string;
    readonly pcs: string;
    readonly version: number;
    readonly channels: number;
    private tags;
    private matrix;
    private trc;
    private cache;
    private mediaWhitePointCache;
    private mediaBlackPointCache;
    private readonly data;
    /** Returns a defensive copy; consumers cannot mutate a parsed profile's bytes. */
    get buf(): Buffer;
    constructor(input: Buffer);
    /**
     * Comprueba los tags comunes obligatorios de un perfil ICC de salida PDF/X.
     * Se mantiene separado del parser genérico porque perfiles de origen y fixtures
     * de transformación no tienen por qué ser perfiles de salida de imprenta.
     */
    validatePdfxOutputProfile(requireOutputDeviceClass?: boolean): void;
    static parse(b: Buffer): IccProfile;
    private lut;
    /** Media white point ICC expresado en PCS XYZ; se devuelve una copia defensiva. */
    mediaWhitePointXYZ(): [number, number, number];
    /**
     * Media black point ICC (bkpt), disponible como dato de compensación en perfiles v2.
     * El tag es opcional; los perfiles v4 usan la estimación derivada de su transformación.
     * Se devuelve una copia defensiva para evitar mutaciones del estado cacheado.
     */
    mediaBlackPointXYZ(): [number, number, number] | null;
    /** Valores de dispositivo (0-1) → XYZ PCS; la intención absoluta devuelve nCIEXYZ. */
    toXyz(v: number[], intent: Intent): [number, number, number];
    /** XYZ PCS → valores de dispositivo (0-1); la intención absoluta recibe nCIEXYZ. */
    fromXyz(xyz: [number, number, number], intent: Intent): number[];
    /** Descripción legible del perfil (etiqueta 'desc'). */
    description(): string;
    /** True when the profile has a matrix/TRC model usable for its colorimetric transform. */
    isMatrixTrcProfile(): boolean;
    hasLut(dir: "A2B" | "B2A"): boolean;
    /** Compare the private ICC snapshots without allocating defensive buffer copies. */
    isByteIdenticalTo(other: IccProfile): boolean;
}
export interface TransformOptions {
    intent?: Intent;
    blackPointCompensation?: boolean;
}
export declare class ColorTransform {
    readonly src: IccProfile;
    readonly dst: IccProfile;
    private link;
    private readonly identity;
    private readonly inCh;
    private readonly outCh;
    private readonly opts;
    private bpc;
    constructor(src: IccProfile, dst: IccProfile, opts?: TransformOptions);
    /**
     * Punto negro para BPC: el bkpt heredado solo se consulta en intención relativa.
     * El punto PCS se neutraliza en Lab antes de escalar, evitando introducir un tinte
     * de negro en toda la transformación; perceptual/saturation derivan el negro de
     * sus propias LUT, y v4 nunca consume el tag obsoleto.
     */
    private blackOf;
    private exact;
    /** Convierte un color (componentes 0-1). */
    convertColor(v: number[]): number[];
    /** Convierte un buffer de píxeles de 8 bits (entrelazado). */
    convertBytes(input: Uint8Array): Uint8Array;
}
export {};
