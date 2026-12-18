/** Genera el perfil ICC de escala de grises con la misma curva de transferencia sRGB. */
export declare function buildGraySrgbProfile(): Buffer;
/** Construye un perfil ICC RGB desde los extremos CIEXYZ 2.30 y gamma 16.16 de BITMAPV5HEADER. */
export declare function buildBmpCalibratedRgbProfile(endpoints: readonly number[], gammaExponents: readonly number[]): Buffer;
/** Perfil ICC Gray generado desde el gamma PNG (gAMA), con PCS D50. */
export declare function buildPngGrayProfile(gammaValue: number): Buffer;
/** Perfil ICC RGB desde gamma PNG y primarios cHRM. */
export declare function buildPngRgbProfile(gammaValue: number, chromaticities: readonly number[]): Buffer;
/** Perfil ICC RGB con curva sRGB y primarios cHRM (Display P3, BT.2020, etc.). */
export declare function buildPngRgbSrgbProfile(chromaticities: readonly number[]): Buffer;
/** Perfil ICC RGB para una transferencia cICP SDR y cromaticidades cHRM. */
export declare function buildPngRgbTransferProfile(chromaticities: readonly number[], transferFunction: number, fullRange?: boolean): Buffer;
/** Perfil ICC Gray para una transferencia cICP SDR. */
export declare function buildPngGrayTransferProfile(transferFunction: number, fullRange?: boolean): Buffer;
export declare function buildSrgbProfile(): Buffer;
