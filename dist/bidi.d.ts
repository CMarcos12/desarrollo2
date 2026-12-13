/**
 * Algoritmo bidireccional (UAX #9, reglas implícitas) escrito desde cero.
 * Trabaja sobre un arreglo de caracteres (puntos de código).
 */
type BC = "L" | "R" | "AL" | "EN" | "ES" | "ET" | "AN" | "CS" | "NSM" | "BN" | "B" | "S" | "WS" | "ON";
export declare function bidiClass(ch: string): BC;
export declare const mirrorChar: (c: string) => string;
export interface BidiResult {
    levels: number[];
    paragraphLevel: number;
}
/** Dirección del párrafo según el primer carácter fuerte (regla P2/P3). */
export declare function firstStrongRtl(chars: string[]): boolean | null;
export declare function resolveBidi(chars: string[], forceRtl?: boolean): BidiResult;
/** L2: orden visual de los índices de una línea. */
export declare function visualOrder(levels: number[]): number[];
export {};
