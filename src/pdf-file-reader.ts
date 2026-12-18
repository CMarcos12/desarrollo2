import { inflateSync } from "node:zlib";
import { parsePdfIndirectObject, type ParsedPdfObject, type PdfDictionary, type PdfReference, type PdfStream, type PdfValue } from "./pdf-reader.js";
import { readClassicPdfXref, type PdfXrefSection } from "./pdf-xref.js";

function dictionaryNumber(dictionary: PdfDictionary, key: string, fallback: number): number {
  const value = dictionary.entries.get(key);
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new Error("/DecodeParms /" + key + " debe ser un entero");
  }
  return value;
}

function paethPredictor(left: number, above: number, upperLeft: number): number {
  const estimate = left + above - upperLeft;
  const dl = Math.abs(estimate - left);
  const da = Math.abs(estimate - above);
  const dul = Math.abs(estimate - upperLeft);
  return dl <= da && dl <= dul ? left : da <= dul ? above : upperLeft;
}

function decodePngPredictor(data: Buffer, predictor: number, colors: number, bits: number, columns: number, limit: number): Buffer {
  if (colors < 1 || columns < 1 || ![1, 2, 4, 8, 16].includes(bits)) {
    throw new Error("Parámetros PNG predictor fuera de rango");
  }
  const rowBits = colors * bits * columns;
  if (!Number.isSafeInteger(rowBits) || rowBits < 1) throw new Error("Dimensiones PNG predictor fuera de rango");
  const rowBytes = Math.ceil(rowBits / 8);
  const bytesPerPixel = Math.max(1, Math.ceil(colors * bits / 8));
  if (!Number.isSafeInteger(rowBytes) || rowBytes < 1) throw new Error("Tamaño de fila PNG inválido");
  const tagged = predictor === 15;
  const stride = rowBytes + (tagged ? 1 : 0);
  if (data.length % stride !== 0) throw new Error("Datos incompletos en filas del predictor PNG");
  const rows = data.length / stride;
  if (rows * rowBytes > limit) throw new Error("El stream decodificado supera el límite configurado");
  const output = Buffer.alloc(rows * rowBytes);
  for (let row = 0; row < rows; row++) {
    const sourceOffset = row * stride;
    const targetOffset = row * rowBytes;
    const filter = tagged ? data[sourceOffset] : predictor - 10;
    if (filter < 0 || filter > 4) throw new Error("Tipo de filtro PNG inválido");
    for (let i = 0; i < rowBytes; i++) {
      const raw = data[sourceOffset + (tagged ? 1 : 0) + i];
      const left = i >= bytesPerPixel ? output[targetOffset + i - bytesPerPixel] : 0;
      const above = row > 0 ? output[targetOffset - rowBytes + i] : 0;
      const upperLeft = row > 0 && i >= bytesPerPixel ? output[targetOffset - rowBytes + i - bytesPerPixel] : 0;
      let value = raw;
      if (filter === 1) value += left;
      else if (filter === 2) value += above;
      else if (filter === 3) value += Math.floor((left + above) / 2);
      else if (filter === 4) value += paethPredictor(left, above, upperLeft);
      output[targetOffset + i] = value & 0xff;
    }
  }
  return output;
}

function decodeTiffPredictor(data: Buffer, colors: number, bits: number, columns: number, limit: number): Buffer {
  if (colors < 1 || columns < 1 || ![8, 16].includes(bits)) {
    throw new Error("TIFF predictor 2 admite actualmente componentes de 8 o 16 bits");
  }
  const bytesPerSample = bits / 8;
  const rowBytes = colors * columns * bytesPerSample;
  const pixelBytes = colors * bytesPerSample;
  if (!Number.isSafeInteger(rowBytes) || rowBytes < 1 || data.length % rowBytes !== 0) {
    throw new Error("Tamaño de fila TIFF predictor inválido");
  }
  if (data.length > limit) throw new Error("El stream decodificado supera el límite configurado");
  const output = Buffer.from(data);
  const modulus = bits === 8 ? 0x100 : 0x10000;
  for (let row = 0; row < data.length; row += rowBytes) {
    for (let i = pixelBytes; i < rowBytes; i += bytesPerSample) {
      const current = bits === 8 ? output[row + i] : output.readUInt16BE(row + i);
      const previous = bits === 8 ? output[row + i - pixelBytes] : output.readUInt16BE(row + i - pixelBytes);
      const decoded = (current + previous) % modulus;
      if (bits === 8) output[row + i] = decoded;
      else output.writeUInt16BE(decoded, row + i);
    }
  }
  return output;
}

function applyDecodeParameters(data: Buffer, parameters: PdfValue | undefined, limit: number): Buffer {
  if (parameters === undefined || parameters === null) return data;
  if (typeof parameters !== "object" || Array.isArray(parameters) ||
    !("type" in parameters) || parameters.type !== "dictionary") {
    throw new Error("/DecodeParms debe ser null o un diccionario para un filtro único");
  }
  const dictionary = parameters as PdfDictionary;
  const predictor = dictionaryNumber(dictionary, "Predictor", 1);
  if (predictor === 1) return data;
  const colors = dictionaryNumber(dictionary, "Colors", 1);
  const bits = dictionaryNumber(dictionary, "BitsPerComponent", 8);
  const columns = dictionaryNumber(dictionary, "Columns", 1);
  if (predictor >= 10 && predictor <= 15) return decodePngPredictor(data, predictor, colors, bits, columns, limit);
  if (predictor === 2) return decodeTiffPredictor(data, colors, bits, columns, limit);
  throw new Error("Valor /Predictor no soportado: " + predictor);
}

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
    const filters = Array.isArray(filter) ? filter : [filter];
    if (filters.length !== 1) throw new Error("La cadena de filtros PDF aún no está soportada; solo se admite un filtro");
    const name = filters[0];
    if (name === null || typeof name !== "object" || Array.isArray(name) ||
      !("type" in name) || name.type !== "name" ||
      (name.value !== "FlateDecode" && name.value !== "Fl")) {
      throw new Error("Filtro PDF no soportado: se admite únicamente /FlateDecode");
    }
    const parameters = stream.dictionary.entries.get("DecodeParms");
    const predictor = parameters !== undefined && parameters !== null &&
      typeof parameters === "object" && !Array.isArray(parameters) && "type" in parameters &&
      parameters.type === "dictionary" ? dictionaryNumber(parameters as PdfDictionary, "Predictor", 1) : 1;
    const inflateLimit = predictor === 1 ? maxDecodedBytes :
      Math.min(Number.MAX_SAFE_INTEGER, maxDecodedBytes * 2 + 1024 * 1024);
    let inflated: Buffer;
    try {
      inflated = inflateSync(stream.data, { maxOutputLength: inflateLimit });
    } catch (error) {
      throw new Error("No se pudo descomprimir el stream /FlateDecode o excede el límite configurado", { cause: error });
    }
    return applyDecodeParameters(inflated, parameters, maxDecodedBytes);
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
