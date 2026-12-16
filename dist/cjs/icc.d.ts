/** Genera el perfil ICC de escala de grises con la misma curva de transferencia sRGB. */
export declare function buildGraySrgbProfile(): Buffer;
/** Perfil ICC Gray generado desde el gamma PNG (gAMA), con PCS D50. */
export declare function buildPngGrayProfile(gammaValue: number): Buffer;
/** Perfil ICC RGB matricial generado desde gAMA y las cromaticidades cHRM del PNG. */
export declare function buildPngRgbProfile(gammaValue: number, chromaticities: readonly number[]): Buffer;
export declare function buildSrgbProfile(): Buffer;
