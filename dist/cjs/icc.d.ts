/** Genera el perfil ICC de escala de grises con la misma curva de transferencia sRGB. */
export declare function buildGraySrgbProfile(): Buffer;
/** Perfil ICC Gray generado desde el gamma PNG (gAMA), con PCS D50. */
export declare function buildPngGrayProfile(gammaValue: number): Buffer;
/** Perfil ICC RGB desde gamma PNG y primarios cHRM. */
export declare function buildPngRgbProfile(gammaValue: number, chromaticities: readonly number[]): Buffer;
/** Perfil ICC RGB con curva sRGB y primarios cHRM (Display P3, BT.2020, etc.). */
export declare function buildPngRgbSrgbProfile(chromaticities: readonly number[]): Buffer;
export declare function buildSrgbProfile(): Buffer;
