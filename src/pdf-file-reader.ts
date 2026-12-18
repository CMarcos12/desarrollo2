import { inflateSync } from "node:zlib";
import { parsePdfIndirectObject, type ParsedPdfObject, type PdfReference, type PdfStream, type PdfValue } from "./pdf-reader.js";
import { readClassicPdfXref, type PdfXrefSection } from "./pdf-xref.js";

/**
 * Lector de archivos PDF con tabla xref clásica.
 * Resuelve objetos indirectos que no sean streams; los streams y xref streams
 * requieren el siguiente nivel del lector y se rechazan explícitamente.
 */
export class PdfClassicReader {
  readonly xref: PdfXrefSection;
  private readonly cache = new Map<number, ParsedPdfObject>();
  private readonly loading = new Set<number>();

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
    if (!entry || !entry.inUse) throw new Error(`El objeto PDF ${object} no tiene una entrada xref activa`);
    if (requestedGeneration !== undefined && requestedGeneration !== entry.generation) {
      throw new Error(`Generación incorrecta para el objeto PDF ${object}: se solicitó ${requestedGeneration}, existe ${entry.generation}`);
    }
    const cached = this.cache.get(object);
    if (cached) return cached;
    if (this.loading.has(object)) throw new Error(`Referencia circular al resolver el objeto PDF ${object}`);
    this.loading.add(object);
    try {
      const parsed = parsePdfIndirectObject(this.source.slice(entry.offset), 100, (lengthValue) => this.resolveStreamLength(lengthValue));
      if (parsed.object !== object || parsed.generation !== entry.generation) {
        throw new Error(`La cabecera del objeto PDF ${object} no coincide con la tabla xref`);
      }
      this.cache.set(object, parsed);
      return parsed;
    } finally {
      this.loading.delete(object);
    }
  }

  private resolveStreamLength(value: PdfValue): number {
    const resolved = value !== null && typeof value === "object" && !Array.isArray(value) &&
      "type" in value && value.type === "reference" ? this.getObject(value as PdfReference).value : value;
    if (typeof resolved !== "number" || !Number.isSafeInteger(resolved) || resolved < 0) {
      throw new Error("El /Length indirecto del stream PDF no resuelve a un entero no negativo");
    }
    return resolved;
  }

  /** Devuelve los bytes de un stream; FlateDecode se expande con límite de memoria. */
  getStream(reference: number | PdfReference, maxDecodedBytes = 256 * 1024 * 1024): Buffer {
    if (!Number.isSafeInteger(maxDecodedBytes) || maxDecodedBytes < 1) {
      throw new RangeError("El límite de salida del stream debe ser un entero positivo");
    }
    const object = this.getObject(reference);
    const value = object.value;
    if (value === null || typeof value !== "object" || Array.isArray(value) ||
      !("type" in value) || value.type !== "stream") {
      throw new Error("El objeto PDF solicitado no contiene un stream");
    }
    const stream = value as PdfStream;
    const filter = stream.dictionary.entries.get("Filter");
    if (filter === undefined) {
      if (stream.data.length > maxDecodedBytes) throw new Error("El stream PDF supera el límite de memoria configurado");
      return Buffer.from(stream.data);
    }
    const decodeParameters = stream.dictionary.entries.get("DecodeParms");
    if (decodeParameters !== undefined && decodeParameters !== null &&
      !(Array.isArray(decodeParameters) && decodeParameters.every((item) => item === null))) {
      throw new Error("El stream PDF usa /DecodeParms; los predictores aún no están implementados");
    }
    const filters = Array.isArray(filter) ? filter : [filter];
    if (filters.length !== 1) throw new Error("La cadena de filtros PDF aún no está soportada; solo se admite un filtro");
    const name = filters[0];
    if (name === null || typeof name !== "object" || Array.isArray(name) ||
      !("type" in name) || name.type !== "name" ||
      (name.value !== "FlateDecode" && name.value !== "Fl")) {
      throw new Error("Filtro PDF no soportado: se admite únicamente /FlateDecode");
    }
    try {
      return inflateSync(stream.data, { maxOutputLength: maxDecodedBytes });
    } catch (error) {
      throw new Error("No se pudo descomprimir el stream /FlateDecode o excede el límite configurado", { cause: error });
    }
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
