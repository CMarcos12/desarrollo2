import { parsePdfIndirectObject, type ParsedPdfObject, type PdfReference, type PdfValue } from "./pdf-reader.js";
import { readClassicPdfXref, type PdfXrefSection } from "./pdf-xref.js";

/**
 * Lector de archivos PDF con tabla xref clásica.
 * Resuelve objetos indirectos que no sean streams; los streams y xref streams
 * requieren el siguiente nivel del lector y se rechazan explícitamente.
 */
export class PdfClassicReader {
  readonly xref: PdfXrefSection;
  private readonly cache = new Map<number, ParsedPdfObject>();

  constructor(private readonly source: string) {
    this.xref = readClassicPdfXref(source);
  }

  getObject(reference: number | PdfReference): ParsedPdfObject {
    const object = typeof reference === "number" ? reference : reference.object;
    const requestedGeneration = typeof reference === "number" ? undefined : reference.generation;
    if (!Number.isSafeInteger(object) || object < 1) {
      throw new RangeError("El número de objeto PDF debe ser un entero positivo");
    }
    const entry = this.xref.entries.get(object);
    if (!entry || !entry.inUse) throw new Error(\`El objeto PDF \${object} no tiene una entrada xref activa\`);
    if (requestedGeneration !== undefined && requestedGeneration !== entry.generation) {
      throw new Error(\`Generación incorrecta para el objeto PDF \${object}: se solicitó \${requestedGeneration}, existe \${entry.generation}\`);
    }
    const cached = this.cache.get(object);
    if (cached) return cached;
    const parsed = parsePdfIndirectObject(this.source.slice(entry.offset));
    if (parsed.object !== object || parsed.generation !== entry.generation) {
      throw new Error(\`La cabecera del objeto PDF \${object} no coincide con la tabla xref\`);
    }
    this.cache.set(object, parsed);
    return parsed;
  }

  resolve(value: PdfValue): PdfValue {
    if (value !== null && typeof value === "object" && !Array.isArray(value) &&
      "type" in value && value.type === "reference") {
      return this.getObject(value as PdfReference).value;
    }
    return value;
  }

  getRootObject(): ParsedPdfObject {
    const root = this.xref.trailer.entries.get("Root");
    if (root === undefined || root === null || typeof root !== "object" ||
      Array.isArray(root) || !("type" in root) || root.type !== "reference") {
      throw new Error("El trailer PDF no contiene una referencia /Root válida");
    }
    return this.getObject(root as PdfReference);
  }
}
