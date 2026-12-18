import { PdfValueParser, type PdfValue } from "./pdf-reader.js";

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
export function parsePdfContentStream(
  data: Buffer,
  options: PdfContentParserOptions = {}
): PdfContentOperation[] {
  if (!Buffer.isBuffer(data)) throw new TypeError("El content stream debe ser un Buffer");
  const maxOperations = options.maxOperations ?? 1_000_000;
  const maxOperands = options.maxOperands ?? 10_000;
  if (!Number.isSafeInteger(maxOperations) || maxOperations < 1 ||
    !Number.isSafeInteger(maxOperands) || maxOperands < 1) {
    throw new RangeError("Los límites del parser de contenido deben ser enteros positivos");
  }

  const source = data.toString("latin1");
  const operands: PdfValue[] = [];
  const operations: PdfContentOperation[] = [];
  let position = 0;

  const isWhite = (code: number): boolean =>
    code === 0 || code === 9 || code === 10 || code === 12 || code === 13 || code === 32;
  const isDelimiter = (code: number): boolean =>
    code === 0x28 || code === 0x29 || code === 0x3c || code === 0x3e ||
    code === 0x5b || code === 0x5d || code === 0x7b || code === 0x7d ||
    code === 0x2f || code === 0x25;

  while (position < source.length) {
    while (position < source.length) {
      const code = source.charCodeAt(position);
      if (isWhite(code)) { position++; continue; }
      if (code === 0x25) {
        while (position < source.length && source.charCodeAt(position) !== 10 &&
          source.charCodeAt(position) !== 13) position++;
        continue;
      }
      break;
    }
    if (position >= source.length) break;

    const current = source[position];
    const beginsValue = current === "/" || current === "(" || current === "[" ||
      current === "<" || /^[+\-.0-9]$/.test(current) ||
      source.startsWith("true", position) || source.startsWith("false", position) ||
      source.startsWith("null", position);
    if (beginsValue) {
      const parser = new PdfValueParser(source.slice(position));
      const value = parser.parseValue();
      if (parser.offset < 1) throw new Error("El parser PDF no avanzó al leer un operando");
      position += parser.offset;
      operands.push(value);
      if (operands.length > maxOperands) {
        throw new Error("El content stream supera el límite de operandos por operador");
      }
      continue;
    }

    const start = position;
    while (position < source.length && !isWhite(source.charCodeAt(position)) &&
      !isDelimiter(source.charCodeAt(position))) position++;
    if (start === position) {
      // Los operadores de comilla simple y doble son tokens válidos.
      if (current === "'" || current === '"') position++;
      else throw new Error("Delimitador inesperado en content stream en byte " + position);
    }
    const operator = source.slice(start, position);
    if (!operator) throw new Error("Operador vacío en content stream");
    if (operator === "BI") {
      throw new Error("Inline images (BI/ID/EI) todavía no están soportadas por el parser de contenido");
    }
    operations.push({ operator, operands: operands.splice(0, operands.length) });
    if (operations.length > maxOperations) {
      throw new Error("El content stream supera el límite de operaciones configurado");
    }
  }

  if (operands.length !== 0) {
    throw new Error("El content stream termina con operandos sin operador");
  }
  return operations;
}
