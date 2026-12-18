import { type PdfValue } from "./pdf-reader.js";
export interface PdfContentOperation {
    readonly operator: string;
    readonly operands: readonly PdfValue[];
}
export interface PdfTextRun {
    readonly operator: "Tj" | "TJ" | "'" | "\"";
    readonly streamIndex: number;
    /** Posición de la cadena dentro de los operandos (0 para Tj y comillas). */
    readonly partIndex: number;
    /** Bytes PDF originales de la cadena de texto. */
    readonly bytes: Buffer;
    /** Nombre del recurso de fuente activo, cuando el content stream lo declara con Tf. */
    readonly fontResourceName?: string;
    /** Códigos CID obtenidos de la codificación de una fuente Type0, cuando puede resolverse. */
    readonly cidCodes?: readonly number[];
    /** Texto Unicode decodificado mediante /ToUnicode o una codificación simple compatible, si está disponible. */
    readonly unicode?: string;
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
