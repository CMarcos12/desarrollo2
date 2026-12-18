import { type PdfValue } from "./pdf-reader.js";
export interface PdfContentOperation {
    readonly operator: string;
    readonly operands: readonly PdfValue[];
}
export interface PdfContentParserOptions {
    readonly maxOperations?: number;
    readonly maxOperands?: number;
}
/**
 * Tokeniza y agrupa operandos y operadores de un content stream PDF.
 * Los datos de inline images se rechazan explícitamente: su bloque binario
 * requiere un escáner específico y no debe interpretarse como sintaxis normal.
 */
export declare function parsePdfContentStream(data: Buffer, options?: PdfContentParserOptions): PdfContentOperation[];
