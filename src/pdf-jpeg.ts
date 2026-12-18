export interface PdfJpegFrameInfo {
  readonly width: number;
  readonly height: number;
  readonly precision: number;
  readonly components: number;
  readonly componentIds: readonly number[];
  readonly samplingFactors: readonly { readonly horizontal: number; readonly vertical: number; readonly quantizationTable: number }[];
  readonly frameMarker: number;
  readonly progressive: boolean;
}

const JPEG_FRAME_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
]);

/**
 * Lee la cabecera de un JPEG hasta encontrar un marcador SOF.
 * No decodifica coeficientes ni reconstruye píxeles.
 */
export function parseJpegFrameInfo(data: Uint8Array): PdfJpegFrameInfo {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) {
    throw new Error("JPEG inválido: falta el marcador SOI");
  }

  let offset = 2;
  while (offset < data.length) {
    if (data[offset] !== 0xff) throw new Error("JPEG inválido: se esperaba un marcador");
    while (offset < data.length && data[offset] === 0xff) offset++;
    if (offset >= data.length) throw new Error("JPEG truncado al leer un marcador");

    const marker = data[offset++];
    if (marker === 0x00) throw new Error("JPEG inválido: byte de relleno fuera de datos de entropía");
    if (marker === 0xd9) throw new Error("JPEG inválido: EOI antes de un marcador SOF");
    if (marker === 0xd8) throw new Error("JPEG inválido: SOI duplicado");
    if (marker >= 0xd0 && marker <= 0xd7 || marker === 0x01) continue;
    if (offset + 2 > data.length) throw new Error("JPEG truncado al leer longitud de segmento");

    const segmentLength = data[offset] * 256 + data[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > data.length) {
      throw new Error("JPEG inválido: longitud de segmento fuera de rango");
    }

    if (JPEG_FRAME_MARKERS.has(marker)) {
      if (segmentLength < 8) throw new Error("JPEG inválido: segmento SOF demasiado corto");
      const precision = data[offset + 2];
      const height = data[offset + 3] * 256 + data[offset + 4];
      const width = data[offset + 5] * 256 + data[offset + 6];
      const components = data[offset + 7];
      if (precision !== 8 && precision !== 12) throw new Error("JPEG inválido: precisión de muestra no admitida");
      if (width < 1 || height < 1) throw new Error("JPEG inválido: dimensiones de fotograma nulas");
      if (components < 1 || components > 4 || segmentLength !== 8 + 3 * components) {
        throw new Error("JPEG inválido: número de componentes o longitud SOF incorrectos");
      }

      const componentIds: number[] = [];
      const samplingFactors: { horizontal: number; vertical: number; quantizationTable: number }[] = [];
      const seen = new Set<number>();
      for (let i = 0; i < components; i++) {
        const base = offset + 8 + i * 3;
        const id = data[base];
        const sampling = data[base + 1];
        const horizontal = sampling >> 4;
        const vertical = sampling & 0x0f;
        const quantizationTable = data[base + 2];
        if (seen.has(id) || horizontal < 1 || horizontal > 4 || vertical < 1 || vertical > 4 ||
          quantizationTable > 3) {
          throw new Error("JPEG inválido: descriptor de componente SOF incorrecto");
        }
        seen.add(id);
        componentIds.push(id);
        samplingFactors.push({ horizontal, vertical, quantizationTable });
      }
      return {
        width, height, precision, components, componentIds, samplingFactors,
        frameMarker: marker,
        progressive: marker === 0xc2 || marker === 0xc6 || marker === 0xca || marker === 0xce
      };
    }

    if (marker === 0xda) throw new Error("JPEG inválido: SOS antes de un marcador SOF");
    offset += segmentLength;
  }
  throw new Error("JPEG inválido: no se encontró un marcador SOF");
}


export interface PdfJpegHuffmanTableInfo {
  readonly tableClass: "dc" | "ac";
  readonly tableId: number;
  readonly codeCounts: readonly number[];
  readonly symbols: readonly number[];
}

export interface PdfJpegQuantizationTableInfo {
  readonly tableId: number;
  readonly precision: 8 | 16;
  readonly values: readonly number[];
}

export interface PdfJpegScanInfo {
  readonly frame: PdfJpegFrameInfo;
  readonly quantizationTables: readonly PdfJpegQuantizationTableInfo[];
  readonly huffmanTables: readonly PdfJpegHuffmanTableInfo[];
  readonly components: readonly {
    readonly componentId: number;
    readonly dcTable: number;
    readonly acTable: number;
  }[];
  readonly spectralStart: number;
  readonly spectralEnd: number;
  readonly successiveApproximationHigh: number;
  readonly successiveApproximationLow: number;
  /** Offset del primer byte del flujo de entropía tras SOS. */
  readonly entropyDataOffset: number;
  readonly restartInterval: number;
}

/**
 * Analiza las tablas DQT/DHT y la cabecera SOS de un JPEG.
 * Los datos de entropía posteriores a SOS se dejan intactos para la etapa
 * posterior de decodificación Huffman.
 */
function findNextJpegMarkerOffset(data: Uint8Array, startOffset: number): number {
  for (let offset = startOffset; offset < data.length; offset++) {
    if (data[offset] !== 0xff) continue;
    let markerOffset = offset + 1;
    while (markerOffset < data.length && data[markerOffset] === 0xff) markerOffset++;
    if (markerOffset >= data.length) throw new Error("JPEG truncado después de byte FF");
    const marker = data[markerOffset];
    if (marker === 0x00 || marker >= 0xd0 && marker <= 0xd7) {
      offset = markerOffset;
      continue;
    }
    return offset;
  }
  throw new Error("JPEG truncado: no se encontró marcador después de la exploración");
}

/** Analiza las tablas y la cabecera de una exploración SOS por índice (base cero). */
export function parseJpegScanInfo(data: Uint8Array, scanIndex = 0): PdfJpegScanInfo {
  if (!Number.isSafeInteger(scanIndex) || scanIndex < 0 || scanIndex > 255) {
    throw new RangeError("Índice de exploración JPEG fuera de rango");
  }
  const frame = parseJpegFrameInfo(data);
  const quantization = new Map<number, PdfJpegQuantizationTableInfo>();
  const huffman = new Map<string, PdfJpegHuffmanTableInfo>();
  const frameComponents = new Set(frame.componentIds);
  let restartInterval = 0;
  let scanNumber = 0;
  let offset = 2;

  while (offset < data.length) {
    if (data[offset] !== 0xff) throw new Error("JPEG inválido: marcador esperado antes de SOS");
    while (offset < data.length && data[offset] === 0xff) offset++;
    if (offset >= data.length) throw new Error("JPEG truncado al leer marcador");
    const marker = data[offset++];
    if (marker === 0xda) {
      if (offset + 2 > data.length) throw new Error("JPEG truncado en cabecera SOS");
      const length = data[offset] * 256 + data[offset + 1];
      if (length < 6 || offset + length > data.length) throw new Error("Longitud SOS inválida");
      const count = data[offset + 2];
      if (count < 1 || count > frame.components || length !== 6 + 2 * count) {
        throw new Error("Número de componentes o longitud SOS inválidos");
      }
      const components: { componentId: number; dcTable: number; acTable: number }[] = [];
      const seen = new Set<number>();
      for (let i = 0; i < count; i++) {
        const base = offset + 3 + i * 2;
        const componentId = data[base];
        const selector = data[base + 1];
        const dcTable = selector >> 4;
        const acTable = selector & 0x0f;
        if (!frameComponents.has(componentId) || seen.has(componentId) || dcTable > 3 || acTable > 3) {
          throw new Error("Selector de componente o tabla Huffman inválido en SOS");
        }
        seen.add(componentId);
        components.push({ componentId, dcTable, acTable });
      }
      const spectralStart = data[offset + 3 + count * 2];
      const spectralEnd = data[offset + 4 + count * 2];
      const approximation = data[offset + 5 + count * 2];
      const successiveApproximationHigh = approximation >> 4;
      const successiveApproximationLow = approximation & 0x0f;
      if (spectralStart > spectralEnd || spectralEnd > 63 ||
        successiveApproximationHigh > 13 || successiveApproximationLow > 13) {
        throw new Error("Parámetros espectrales SOS fuera de rango");
      }
      if (!frame.progressive && (spectralStart !== 0 || spectralEnd !== 63 ||
        successiveApproximationHigh !== 0 || successiveApproximationLow !== 0)) {
        throw new Error("Parámetros SOS incompatibles con JPEG secuencial");
      }
      if (scanNumber < scanIndex) {
        offset = findNextJpegMarkerOffset(data, offset + length);
        scanNumber++;
        continue;
      }
      return {
        frame,
        quantizationTables: [...quantization.values()],
        huffmanTables: [...huffman.values()],
        components,
        spectralStart,
        spectralEnd,
        successiveApproximationHigh,
        successiveApproximationLow,
        entropyDataOffset: offset + length,
        restartInterval
      };
    }

    if (marker === 0xd9) throw new Error("JPEG terminó antes de la cabecera SOS");
    if (marker === 0xd8 || marker === 0x00 || marker >= 0xd0 && marker <= 0xd7 || marker === 0x01) {
      continue;
    }
    if (offset + 2 > data.length) throw new Error("JPEG truncado al leer longitud de segmento");
    const length = data[offset] * 256 + data[offset + 1];
    if (length < 2 || offset + length > data.length) throw new Error("Longitud de segmento JPEG inválida");
    const end = offset + length;
    let cursor = offset + 2;

    if (marker === 0xdd) {
      if (length !== 4) throw new Error("Segmento DRI JPEG inválido");
      restartInterval = data[cursor] * 256 + data[cursor + 1];
    } else if (marker === 0xdb) {
      while (cursor < end) {
        const descriptor = data[cursor++];
        const precision = descriptor >> 4;
        const tableId = descriptor & 0x0f;
        if (precision > 1 || tableId > 3) throw new Error("Descriptor DQT inválido");
        const bytesPerValue = precision === 0 ? 1 : 2;
        if (cursor + 64 * bytesPerValue > end) throw new Error("Tabla DQT truncada");
        const values: number[] = [];
        for (let i = 0; i < 64; i++) {
          const value = bytesPerValue === 1 ? data[cursor++] :
            (data[cursor++] * 256 + data[cursor++]);
          if (value === 0) throw new Error("Valor cero no permitido en tabla DQT");
          values.push(value);
        }
        quantization.set(tableId, { tableId, precision: precision === 0 ? 8 : 16, values });
      }
    } else if (marker === 0xc4) {
      while (cursor < end) {
        const descriptor = data[cursor++];
        const tableClass = descriptor >> 4;
        const tableId = descriptor & 0x0f;
        if (tableClass > 1 || tableId > 3 || cursor + 16 > end) {
          throw new Error("Descriptor o cabecera DHT inválidos");
        }
        const counts: number[] = [];
        let total = 0;
        let available = 1;
        for (let i = 0; i < 16; i++) {
          const count = data[cursor++];
          counts.push(count);
          total += count;
          available = available * 2 - count;
          if (available < 0) throw new Error("Tabla Huffman DHT sobreasignada");
        }
        if (total < 1 || total > 256 || cursor + total > end) {
          throw new Error("Cantidad de símbolos DHT inválida o truncada");
        }
        const symbols: number[] = [];
        for (let i = 0; i < total; i++) symbols.push(data[cursor++]);
        const key = tableClass + ":" + tableId;
        huffman.set(key, {
          tableClass: tableClass === 0 ? "dc" : "ac",
          tableId,
          codeCounts: counts,
          symbols
        });
      }
    }
    offset = end;
  }
  throw new Error("JPEG inválido: no se encontró una cabecera SOS");
}


/** Analiza todas las cabeceras SOS de un JPEG, conservando el estado de tablas entre exploraciones. */
export function parseJpegScansInfo(data: Uint8Array): PdfJpegScanInfo[] {
  const scans: PdfJpegScanInfo[] = [];
  for (let index = 0; index <= 255; index++) {
    try {
      scans.push(parseJpegScanInfo(data, index));
    } catch (error) {
      if (error instanceof Error && error.message === "JPEG terminó antes de la cabecera SOS") {
        if (scans.length === 0) throw error;
        return scans;
      }
      throw error;
    }
  }
  throw new Error("JPEG excede el máximo de exploraciones SOS admitidas");
}


export interface PdfJpegCanonicalHuffmanTable {
  readonly tableClass: "dc" | "ac";
  readonly tableId: number;
  readonly minCode: readonly number[];
  readonly maxCode: readonly number[];
  readonly valueOffset: readonly number[];
  readonly symbols: readonly number[];
}

/** Construye los rangos de códigos canónicos para decodificación bit a bit. */
export function buildJpegHuffmanLookup(table: PdfJpegHuffmanTableInfo): PdfJpegCanonicalHuffmanTable {
  if (table.codeCounts.length !== 16 || table.symbols.length < 1 || table.symbols.length > 256) {
    throw new Error("Tabla Huffman JPEG con dimensiones inválidas");
  }
  const minCode = Array(17).fill(-1) as number[];
  const maxCode = Array(17).fill(-1) as number[];
  const valueOffset = Array(17).fill(0) as number[];
  let code = 0;
  let symbolIndex = 0;
  for (let length = 1; length <= 16; length++) {
    const count = table.codeCounts[length - 1];
    if (!Number.isSafeInteger(count) || count < 0 || count > 256 ||
      symbolIndex + count > table.symbols.length) {
      throw new Error("Conteo de códigos inválido en tabla Huffman JPEG");
    }
    if (count > 0) {
      const limit = 1 << length;
      if (code + count >= limit) {
        throw new Error("Tabla Huffman JPEG asigna un código reservado de todos unos");
      }
      minCode[length] = code;
      maxCode[length] = code + count - 1;
      valueOffset[length] = symbolIndex - code;
      symbolIndex += count;
    }
    code = (code + count) << 1;
  }
  if (symbolIndex !== table.symbols.length) {
    throw new Error("Los símbolos no coinciden con los conteos de la tabla Huffman JPEG");
  }
  return {
    tableClass: table.tableClass,
    tableId: table.tableId,
    minCode,
    maxCode,
    valueOffset,
    symbols: [...table.symbols]
  };
}

/** Decodifica un símbolo Huffman JPEG leyendo como máximo 16 bits. */
export function decodeJpegHuffmanSymbol(
  table: PdfJpegCanonicalHuffmanTable,
  readBit: () => number
): number {
  let code = 0;
  for (let length = 1; length <= 16; length++) {
    const bit = readBit();
    if (bit !== 0 && bit !== 1) throw new Error("El lector de bits JPEG debe devolver 0 o 1");
    code = (code << 1) | bit;
    const maximum = table.maxCode[length];
    if (maximum >= 0 && code >= table.minCode[length] && code <= maximum) {
      const index = table.valueOffset[length] + code;
      if (index < 0 || index >= table.symbols.length) {
        throw new Error("Índice fuera de rango al decodificar Huffman JPEG");
      }
      return table.symbols[index];
    }
  }
  throw new Error("Código Huffman JPEG no definido en 16 bits");
}


/**
 * Lector del flujo de entropía JPEG. El offset inicial debe apuntar al primer
 * byte posterior a la cabecera SOS; aplica byte-stuffing FF00 y controla RSTn.
 */
export class JpegEntropyBitReader {
  private offset: number;
  private currentByte = 0;
  private remainingBits = 0;

  constructor(private readonly data: Uint8Array, startOffset: number) {
    if (!Number.isSafeInteger(startOffset) || startOffset < 0 || startOffset > data.length) {
      throw new Error("Offset inicial del flujo JPEG fuera de rango");
    }
    this.offset = startOffset;
  }

  get byteOffset(): number {
    return this.offset;
  }

  readBit(): number {
    if (this.remainingBits === 0) {
      this.currentByte = this.readEntropyByte();
      this.remainingBits = 8;
    }
    this.remainingBits--;
    return (this.currentByte >> this.remainingBits) & 1;
  }

  readBits(count: number): number {
    if (!Number.isSafeInteger(count) || count < 0 || count > 16) {
      throw new Error("Cantidad de bits JPEG fuera de rango");
    }
    let value = 0;
    for (let i = 0; i < count; i++) value = value * 2 + this.readBit();
    return value;
  }

  /** Descarta el resto del byte y consume el marcador de reinicio esperado. */
  readRestartMarker(expectedIndex: number): void {
    if (!Number.isSafeInteger(expectedIndex) || expectedIndex < 0 || expectedIndex > 7) {
      throw new Error("Índice de marcador restart JPEG fuera de rango");
    }
    if (this.remainingBits > 0) {
      const paddingMask = (1 << this.remainingBits) - 1;
      if ((this.currentByte & paddingMask) !== paddingMask) {
        throw new Error("Bits de relleno JPEG antes de restart no son todos unos");
      }
    }
    this.remainingBits = 0;
    if (this.offset >= this.data.length || this.data[this.offset] !== 0xff) {
      throw new Error("Falta marcador restart JPEG");
    }
    while (this.offset < this.data.length && this.data[this.offset] === 0xff) this.offset++;
    if (this.offset >= this.data.length) throw new Error("Marcador restart JPEG truncado");
    const marker = this.data[this.offset++];
    if (marker !== 0xd0 + expectedIndex) {
      throw new Error("Marcador restart JPEG inesperado");
    }
  }

  /** Valida el relleno final de bits y devuelve el offset del siguiente marcador. */
  finishScan(): number {
    if (this.remainingBits > 0) {
      const paddingMask = (1 << this.remainingBits) - 1;
      if ((this.currentByte & paddingMask) !== paddingMask) {
        throw new Error("Bits de relleno final JPEG no son todos unos");
      }
      this.remainingBits = 0;
    }
    let markerOffset = this.offset;
    while (markerOffset < this.data.length && this.data[markerOffset] === 0xff) markerOffset++;
    if (markerOffset === this.offset || markerOffset >= this.data.length || this.data[markerOffset] === 0x00) {
      throw new Error("No se encontró el marcador posterior al escaneo JPEG");
    }
    return this.offset;
  }

  private readEntropyByte(): number {
    if (this.offset >= this.data.length) throw new Error("Flujo de entropía JPEG truncado");
    const value = this.data[this.offset++];
    if (value !== 0xff) return value;
    if (this.offset >= this.data.length) throw new Error("Byte FF truncado en flujo JPEG");
    const following = this.data[this.offset++];
    if (following === 0x00) return 0xff;
    throw new Error("Marcador JPEG inesperado dentro del flujo de entropía");
  }
}

/** Extiende un entero JPEG de magnitud a su valor con signo (regla RECEIVE). */
export function extendJpegMagnitude(value: number, size: number): number {
  if (!Number.isSafeInteger(size) || size < 0 || size > 16 ||
    !Number.isSafeInteger(value) || value < 0 || value >= 2 ** size) {
    throw new Error("Magnitud JPEG fuera de rango");
  }
  if (size === 0) return 0;
  const threshold = 2 ** (size - 1);
  return value < threshold ? value - (2 ** size - 1) : value;
}


export interface PdfJpegBaselineBlock {
  /** Coeficientes en orden zigzag: índice 0 es DC, 1..63 son AC. */
  readonly coefficientsInZigZagOrder: readonly number[];
  readonly dcPredictor: number;
}

/**
 * Decodifica un bloque secuencial baseline: diferencial DC y run/size AC.
 * Devuelve coeficientes cuantizados; aún no aplica DQT ni IDCT.
 */
export function decodeJpegBaselineBlock(
  reader: JpegEntropyBitReader,
  dcTable: PdfJpegCanonicalHuffmanTable,
  acTable: PdfJpegCanonicalHuffmanTable,
  previousDc: number,
  precision: 8 | 12 = 8
): PdfJpegBaselineBlock {
  if (dcTable.tableClass !== "dc" || acTable.tableClass !== "ac") {
    throw new Error("Se requieren una tabla DC y una tabla AC para el bloque JPEG");
  }
  if (!Number.isSafeInteger(previousDc)) throw new Error("Predictor DC JPEG inválido");
  const maxDcCategory = precision === 8 ? 11 : 15;
  const maxAcCategory = precision === 8 ? 10 : 14;
  const coefficients = Array(64).fill(0) as number[];

  const dcCategory = decodeJpegHuffmanSymbol(dcTable, () => reader.readBit());
  if (dcCategory > maxDcCategory) throw new Error("Categoría DC JPEG fuera de rango");
  const dcDifference = extendJpegMagnitude(reader.readBits(dcCategory), dcCategory);
  const dcPredictor = previousDc + dcDifference;
  if (!Number.isSafeInteger(dcPredictor)) throw new Error("Predictor DC JPEG desbordado");
  coefficients[0] = dcPredictor;

  let position = 1;
  while (position < 64) {
    const symbol = decodeJpegHuffmanSymbol(acTable, () => reader.readBit());
    const run = symbol >> 4;
    const size = symbol & 0x0f;
    if (size === 0) {
      if (run === 0) break; // EOB
      if (run !== 15) throw new Error("Símbolo AC JPEG inválido con tamaño cero");
      position += 16; // ZRL
      if (position > 64) throw new Error("ZRL excede el bloque JPEG");
      continue;
    }
    if (size > maxAcCategory) throw new Error("Categoría AC JPEG fuera de rango");
    position += run;
    if (position >= 64) throw new Error("Run AC JPEG excede el bloque");
    coefficients[position] = extendJpegMagnitude(reader.readBits(size), size);
    position++;
  }

  return { coefficientsInZigZagOrder: coefficients, dcPredictor };
}


/** Índices naturales (fila * 8 + columna) del orden zigzag JPEG. */
export const JPEG_ZIGZAG_TO_NATURAL: readonly number[] = [
  0, 1, 8, 16, 9, 2, 3, 10,
  17, 24, 32, 25, 18, 11, 4, 5,
  12, 19, 26, 33, 40, 48, 41, 34,
  27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36,
  29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46,
  53, 60, 61, 54, 47, 55, 62, 63
];

function validateJpegBlock(values: readonly number[], label: string): void {
  if (values.length !== 64 || values.some(value => !Number.isSafeInteger(value))) {
    throw new Error(label + " debe contener exactamente 64 enteros seguros");
  }
}

/** Multiplica coeficientes cuantizados y tabla DQT, ambos en orden zigzag. */
export function dequantizeJpegBlock(
  coefficientsInZigZagOrder: readonly number[],
  quantizationValuesInZigZagOrder: readonly number[]
): number[] {
  validateJpegBlock(coefficientsInZigZagOrder, "El bloque JPEG");
  validateJpegBlock(quantizationValuesInZigZagOrder, "La tabla DQT");
  const result = new Array<number>(64);
  for (let i = 0; i < 64; i++) {
    const quantizer = quantizationValuesInZigZagOrder[i];
    if (quantizer < 1 || quantizer > 65535) {
      throw new Error("Valor DQT JPEG fuera de rango");
    }
    const value = coefficientsInZigZagOrder[i] * quantizer;
    if (!Number.isSafeInteger(value)) throw new Error("Desbordamiento al descuantizar bloque JPEG");
    result[JPEG_ZIGZAG_TO_NATURAL[i]] = value;
  }
  return result;
}

const JPEG_IDCT_BASIS: readonly (readonly number[])[] = Array.from({ length: 8 }, (_, x) =>
  Array.from({ length: 8 }, (_, u) =>
    (u === 0 ? Math.SQRT1_2 : 1) * Math.cos(((2 * x + 1) * u * Math.PI) / 16)
  )
);

/**
 * IDCT 8x8 de referencia, separable en dos pasadas.
 * Recibe coeficientes en orden natural y devuelve muestras con level shift
 * y saturación al rango de la precisión indicada.
 */
export function inverseJpegDctBlock(
  coefficientsInNaturalOrder: readonly number[],
  precision: 8 | 12 = 8
): number[] {
  validateJpegBlock(coefficientsInNaturalOrder, "Los coeficientes IDCT");
  if (precision !== 8 && precision !== 12) throw new Error("Precisión IDCT JPEG no soportada");
  const maximum = 2 ** precision - 1;
  const levelShift = 2 ** (precision - 1);
  const intermediate = new Array<number>(64).fill(0);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let u = 0; u < 8; u++) {
        sum += JPEG_IDCT_BASIS[x][u] * coefficientsInNaturalOrder[y * 8 + u];
      }
      intermediate[y * 8 + x] = sum;
    }
  }
  const output = new Array<number>(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let v = 0; v < 8; v++) {
        sum += JPEG_IDCT_BASIS[y][v] * intermediate[v * 8 + x];
      }
      const sample = Math.round(sum / 4 + levelShift);
      output[y * 8 + x] = Math.max(0, Math.min(maximum, sample));
    }
  }
  return output;
}

/** Reconstruye las 64 muestras espaciales de un bloque JPEG baseline. */
export function reconstructJpegBaselineBlock(
  coefficientsInZigZagOrder: readonly number[],
  quantizationValuesInZigZagOrder: readonly number[],
  precision: 8 | 12 = 8
): number[] {
  return inverseJpegDctBlock(
    dequantizeJpegBlock(coefficientsInZigZagOrder, quantizationValuesInZigZagOrder),
    precision
  );
}


export interface PdfJpegBaselineComponentTables {
  readonly componentId: number;
  readonly quantizationValuesInZigZagOrder: readonly number[];
  readonly dcTable: PdfJpegCanonicalHuffmanTable;
  readonly acTable: PdfJpegCanonicalHuffmanTable;
}

/**
 * Resuelve y valida las tablas requeridas para decodificar un componente
 * JPEG baseline secuencial a partir de los metadatos de su exploración.
 */
export function prepareJpegBaselineComponent(
  scan: PdfJpegScanInfo,
  componentId: number
): PdfJpegBaselineComponentTables {
  if (scan.frame.frameMarker !== 0xc0 || scan.frame.precision !== 8 ||
    scan.spectralStart !== 0 || scan.spectralEnd !== 63 ||
    scan.successiveApproximationHigh !== 0 || scan.successiveApproximationLow !== 0) {
    throw new Error("La exploración no es JPEG baseline secuencial compatible");
  }
  const scanComponent = scan.components.find(component => component.componentId === componentId);
  const frameIndex = scan.frame.componentIds.indexOf(componentId);
  if (!scanComponent || frameIndex < 0) {
    throw new Error("El componente JPEG solicitado no pertenece a la exploración");
  }
  const quantizationId = scan.frame.samplingFactors[frameIndex].quantizationTable;
  const quantization = scan.quantizationTables.find(table => table.tableId === quantizationId);
  const dc = scan.huffmanTables.find(table =>
    table.tableClass === "dc" && table.tableId === scanComponent.dcTable
  );
  const ac = scan.huffmanTables.find(table =>
    table.tableClass === "ac" && table.tableId === scanComponent.acTable
  );
  if (!quantization || quantization.precision !== 8) {
    throw new Error("Falta una tabla DQT de 8 bits requerida por el componente JPEG");
  }
  if (!dc || !ac) throw new Error("Falta una tabla Huffman DC o AC requerida por el componente JPEG");
  // Las tablas Huffman pueden ser estructuralmente válidas y aun así contener
  // símbolos que el proceso secuencial baseline no permite.
  if (dc.symbols.some(category => !Number.isInteger(category) || category < 0 || category > 11)) {
    throw new Error("La tabla Huffman DC contiene categorías fuera de baseline JPEG");
  }
  if (ac.symbols.some(symbol => {
    if (!Number.isInteger(symbol) || symbol < 0 || symbol > 255) return true;
    const run = symbol >> 4;
    const size = symbol & 0x0f;
    return size > 10 || (size === 0 && run !== 0 && run !== 15);
  })) {
    throw new Error("La tabla Huffman AC contiene símbolos fuera de baseline JPEG");
  }
  return {
    componentId,
    quantizationValuesInZigZagOrder: [...quantization.values],
    dcTable: buildJpegHuffmanLookup(dc),
    acTable: buildJpegHuffmanLookup(ac)
  };
}


export interface PdfJpegDecodedBaselineBlock {
  readonly samples: readonly number[];
  readonly dcPredictor: number;
}

/** Decodifica, descuantiza y aplica IDCT a un bloque de un componente baseline. */
export function decodeAndReconstructJpegBaselineBlock(
  reader: JpegEntropyBitReader,
  tables: PdfJpegBaselineComponentTables,
  previousDc: number
): PdfJpegDecodedBaselineBlock {
  const decoded = decodeJpegBaselineBlock(reader, tables.dcTable, tables.acTable, previousDc, 8);
  return {
    samples: reconstructJpegBaselineBlock(
      decoded.coefficientsInZigZagOrder,
      tables.quantizationValuesInZigZagOrder,
      8
    ),
    dcPredictor: decoded.dcPredictor
  };
}


export interface PdfJpegRgbSample {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
}

/** Convierte una muestra YCbCr JPEG a RGB con saturación de precisión. */
export function convertJpegYCbCrToRgb(
  luminance: number,
  chromaBlue: number,
  chromaRed: number,
  precision: 8 | 12 = 8
): PdfJpegRgbSample {
  if (precision !== 8 && precision !== 12) throw new Error("Precisión de color JPEG no soportada");
  const maximum = 2 ** precision - 1;
  for (const sample of [luminance, chromaBlue, chromaRed]) {
    if (!Number.isFinite(sample) || sample < 0 || sample > maximum) {
      throw new Error("Muestra YCbCr JPEG fuera del rango de precisión");
    }
  }
  const center = 2 ** (precision - 1);
  const cb = chromaBlue - center;
  const cr = chromaRed - center;
  const clamp = (value: number): number => Math.max(0, Math.min(maximum, Math.round(value)));
  return {
    red: clamp(luminance + 1.402 * cr),
    green: clamp(luminance - 0.344136 * cb - 0.714136 * cr),
    blue: clamp(luminance + 1.772 * cb)
  };
}


export interface PdfJpegComponentPlaneLayout {
  readonly componentId: number;
  readonly horizontalSampling: number;
  readonly verticalSampling: number;
  readonly width: number;
  readonly height: number;
  readonly paddedWidth: number;
  readonly paddedHeight: number;
  readonly blocksPerMcuHorizontal: number;
  readonly blocksPerMcuVertical: number;
  readonly blockColumns: number;
  readonly blockRows: number;
}

export interface PdfJpegMcuLayout {
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly maximumHorizontalSampling: number;
  readonly maximumVerticalSampling: number;
  readonly mcuColumns: number;
  readonly mcuRows: number;
  readonly totalMcus: number;
  readonly components: readonly PdfJpegComponentPlaneLayout[];
}

/** Calcula geometría MCU y planos de componentes, sin decodificar el flujo de entropía. */
export function calculateJpegMcuLayout(frame: PdfJpegFrameInfo): PdfJpegMcuLayout {
  if (!Number.isSafeInteger(frame.width) || frame.width < 1 ||
    !Number.isSafeInteger(frame.height) || frame.height < 1 || frame.height > 65535 ||
    frame.width > 65535 || !Number.isSafeInteger(frame.components) ||
    frame.componentIds.length !== frame.components ||
    frame.samplingFactors.length !== frame.components ||
    frame.components < 1 || frame.components > 4) {
    throw new Error("Geometría JPEG inválida");
  }
  const maxH = Math.max(...frame.samplingFactors.map(value => value.horizontal));
  const maxV = Math.max(...frame.samplingFactors.map(value => value.vertical));
  if (maxH > 4 || maxV > 4 || new Set(frame.componentIds).size !== frame.components ||
    frame.samplingFactors.some(value =>
      !Number.isInteger(value.horizontal) || value.horizontal < 1 || value.horizontal > 4 ||
      !Number.isInteger(value.vertical) || value.vertical < 1 || value.vertical > 4
    )) throw new Error("Factores de muestreo JPEG incompatibles");
  const mcuColumns = Math.ceil(frame.width / (8 * maxH));
  const mcuRows = Math.ceil(frame.height / (8 * maxV));
  const totalMcus = mcuColumns * mcuRows;
  if (!Number.isSafeInteger(totalMcus)) throw new Error("Demasiadas unidades MCU JPEG");
  const components = frame.componentIds.map((componentId, index) => {
    const sampling = frame.samplingFactors[index];
    const width = Math.ceil(frame.width * sampling.horizontal / maxH);
    const height = Math.ceil(frame.height * sampling.vertical / maxV);
    const blocksPerMcuHorizontal = sampling.horizontal;
    const blocksPerMcuVertical = sampling.vertical;
    const blockColumns = mcuColumns * blocksPerMcuHorizontal;
    const blockRows = mcuRows * blocksPerMcuVertical;
    const paddedWidth = blockColumns * 8;
    const paddedHeight = blockRows * 8;
    if (![width, height, paddedWidth, paddedHeight].every(Number.isSafeInteger)) {
      throw new Error("Dimensiones de plano JPEG fuera de rango");
    }
    return {
      componentId,
      horizontalSampling: sampling.horizontal,
      verticalSampling: sampling.vertical,
      width, height, paddedWidth, paddedHeight,
      blocksPerMcuHorizontal, blocksPerMcuVertical,
      blockColumns, blockRows
    };
  });
  return {
    frameWidth: frame.width, frameHeight: frame.height,
    maximumHorizontalSampling: maxH, maximumVerticalSampling: maxV,
    mcuColumns, mcuRows, totalMcus, components
  };
}

export interface PdfJpegComponentPlane {
  readonly componentId: number;
  readonly width: number;
  readonly height: number;
  readonly paddedWidth: number;
  readonly paddedHeight: number;
  readonly data: Uint8Array;
}

/** Crea un plano de componente con dimensiones visibles, sin padding MCU. */
export function createJpegComponentPlane(
  layout: PdfJpegComponentPlaneLayout,
  maxPixels = 100_000_000
): PdfJpegComponentPlane {
  if (!Number.isSafeInteger(maxPixels) || maxPixels < 1 ||
    !Number.isSafeInteger(layout.width) || !Number.isSafeInteger(layout.height) ||
    !Number.isSafeInteger(layout.paddedWidth) || !Number.isSafeInteger(layout.paddedHeight) ||
    layout.width < 1 || layout.height < 1 || layout.paddedWidth < layout.width ||
    layout.paddedHeight < layout.height || layout.paddedWidth % 8 !== 0 || layout.paddedHeight % 8 !== 0 ||
    layout.width > Math.floor(maxPixels / layout.height)) {
    throw new Error("Dimensiones del plano JPEG exceden el presupuesto");
  }
  return {
    componentId: layout.componentId,
    width: layout.width,
    height: layout.height,
    paddedWidth: layout.paddedWidth,
    paddedHeight: layout.paddedHeight,
    data: new Uint8Array(layout.width * layout.height)
  };
}

/** Copia un bloque IDCT 8×8 en el plano, recortando el padding de los bordes. */
export function writeJpegBlockToPlane(
  plane: PdfJpegComponentPlane,
  blockX: number,
  blockY: number,
  samples: readonly number[]
): void {
  validateJpegBlock(samples, "El bloque de muestras JPEG");
  if (!Number.isSafeInteger(blockX) || !Number.isSafeInteger(blockY) ||
    blockX < 0 || blockY < 0 || blockX * 8 >= plane.paddedWidth || blockY * 8 >= plane.paddedHeight ||
    plane.data.length !== plane.width * plane.height) {
    throw new Error("Posición o dimensiones del plano JPEG inválidas");
  }
  const originX = blockX * 8;
  const originY = blockY * 8;
  for (let y = 0; y < 8 && originY + y < plane.height; y++) {
    for (let x = 0; x < 8 && originX + x < plane.width; x++) {
      const sample = samples[y * 8 + x];
      if (sample < 0 || sample > 255) throw new Error("Muestra de plano JPEG fuera de 8 bits");
      plane.data[(originY + y) * plane.width + originX + x] = sample;
    }
  }
}

/** Amplía un plano submuestreado mediante vecino más cercano al tamaño del fotograma. */
export function upsampleJpegComponentPlane(
  plane: PdfJpegComponentPlane,
  horizontalSampling: number,
  verticalSampling: number,
  maximumHorizontalSampling: number,
  maximumVerticalSampling: number,
  outputWidth: number,
  outputHeight: number,
  maxPixels = 100_000_000
): Uint8Array {
  if (![horizontalSampling, verticalSampling, maximumHorizontalSampling, maximumVerticalSampling,
    outputWidth, outputHeight, maxPixels].every(Number.isSafeInteger) ||
    horizontalSampling < 1 || verticalSampling < 1 ||
    maximumHorizontalSampling < horizontalSampling || maximumVerticalSampling < verticalSampling ||
    outputWidth < 1 || outputHeight < 1 || outputWidth > Math.floor(maxPixels / outputHeight) ||
    plane.data.length !== plane.width * plane.height ||
    plane.width !== Math.ceil(outputWidth * horizontalSampling / maximumHorizontalSampling) ||
    plane.height !== Math.ceil(outputHeight * verticalSampling / maximumVerticalSampling)) {
    throw new Error("Parámetros de sobremuestreo JPEG inválidos");
  }
  const output = new Uint8Array(outputWidth * outputHeight);
  for (let y = 0; y < outputHeight; y++) {
    const sourceY = Math.min(plane.height - 1,
      Math.floor(y * verticalSampling / maximumVerticalSampling));
    for (let x = 0; x < outputWidth; x++) {
      const sourceX = Math.min(plane.width - 1,
        Math.floor(x * horizontalSampling / maximumHorizontalSampling));
      output[y * outputWidth + x] = plane.data[sourceY * plane.width + sourceX];
    }
  }
  return output;
}


/** Compone planos ya reconstruidos en una imagen RGB intercalada de 8 bits. */
export function renderJpegRgbImage(
  frame: PdfJpegFrameInfo,
  planes: readonly PdfJpegComponentPlane[],
  colorModel: "gray" | "ycbcr",
  maxPixels = 100_000_000
): Uint8Array {
  if (frame.precision !== 8 || !Number.isSafeInteger(maxPixels) || maxPixels < 1 ||
    !Number.isSafeInteger(frame.width) || !Number.isSafeInteger(frame.height) ||
    frame.width < 1 || frame.height < 1 ||
    frame.width > Math.floor(maxPixels / frame.height)) {
    throw new Error("Dimensiones o precisión no admitidas para imagen RGB JPEG");
  }
  const expectedComponents = colorModel === "gray" ? 1 : colorModel === "ycbcr" ? 3 : 0;
  if (expectedComponents === 0 || frame.components !== expectedComponents ||
    planes.length !== expectedComponents) {
    throw new Error("Número de componentes incompatible con el modelo de color JPEG");
  }
  const layout = calculateJpegMcuLayout(frame);
  const byId = new Map(planes.map(plane => [plane.componentId, plane]));
  if (byId.size !== planes.length) throw new Error("Planos JPEG duplicados");
  const expanded = layout.components.map(component => {
    const plane = byId.get(component.componentId);
    if (!plane) throw new Error("Falta un plano de componente JPEG");
    return upsampleJpegComponentPlane(
      plane, component.horizontalSampling, component.verticalSampling,
      layout.maximumHorizontalSampling, layout.maximumVerticalSampling,
      frame.width, frame.height, maxPixels
    );
  });
  const pixels = frame.width * frame.height;
  if (pixels > Math.floor(Number.MAX_SAFE_INTEGER / 3)) {
    throw new Error("Imagen RGB JPEG demasiado grande");
  }
  const rgb = new Uint8Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    if (colorModel === "gray") {
      const value = expanded[0][i];
      rgb[i * 3] = value;
      rgb[i * 3 + 1] = value;
      rgb[i * 3 + 2] = value;
    } else {
      const color = convertJpegYCbCrToRgb(expanded[0][i], expanded[1][i], expanded[2][i]);
      rgb[i * 3] = color.red;
      rgb[i * 3 + 1] = color.green;
      rgb[i * 3 + 2] = color.blue;
    }
  }
  return rgb;
}


export interface PdfJpegDecodedBaselineScan {
  readonly planes: readonly PdfJpegComponentPlane[];
  readonly mcusDecoded: number;
  readonly blocksDecoded: number;
  readonly nextMarkerOffset: number;
}

/**
 * Decodifica una exploración JPEG baseline completa (intercalada o de un
 * componente), incluyendo intervalos restart, y devuelve planos espaciales.
 */
export function decodeJpegBaselineScan(
  data: Uint8Array,
  scan: PdfJpegScanInfo,
  maxPixels = 100_000_000
): PdfJpegDecodedBaselineScan {
  if (scan.frame.frameMarker !== 0xc0 || scan.frame.precision !== 8 ||
    scan.spectralStart !== 0 || scan.spectralEnd !== 63 ||
    scan.successiveApproximationHigh !== 0 || scan.successiveApproximationLow !== 0 ||
    scan.components.length < 1 || scan.components.length > scan.frame.components ||
    !Number.isSafeInteger(scan.restartInterval) || scan.restartInterval < 0) {
    throw new Error("Exploración JPEG no compatible con baseline secuencial");
  }
  const layout = calculateJpegMcuLayout(scan.frame);
  if (!Number.isSafeInteger(maxPixels) || maxPixels < 1 ||
    scan.frame.width > Math.floor(maxPixels / scan.frame.height)) {
    throw new Error("Imagen JPEG supera el presupuesto de píxeles");
  }
  const componentLayouts = new Map(layout.components.map(component => [component.componentId, component]));
  const tables = new Map<number, PdfJpegBaselineComponentTables>();
  const planes = new Map<number, PdfJpegComponentPlane>();
  for (const component of scan.components) {
    if (tables.has(component.componentId)) throw new Error("Componente duplicado en exploración JPEG");
    const componentLayout = componentLayouts.get(component.componentId);
    if (!componentLayout) throw new Error("Componente SOS ausente del fotograma JPEG");
    tables.set(component.componentId, prepareJpegBaselineComponent(scan, component.componentId));
    planes.set(component.componentId, createJpegComponentPlane(componentLayout, maxPixels));
  }

  const interleaved = scan.components.length > 1;
  const firstLayout = componentLayouts.get(scan.components[0].componentId)!;
  const mcuColumns = interleaved ? layout.mcuColumns : firstLayout.blockColumns;
  const mcuRows = interleaved ? layout.mcuRows : firstLayout.blockRows;
  const totalMcus = mcuColumns * mcuRows;
  if (!Number.isSafeInteger(totalMcus) || totalMcus < 1) throw new Error("Cantidad MCU JPEG inválida");
  const reader = new JpegEntropyBitReader(data, scan.entropyDataOffset);
  const predictors = new Map(scan.components.map(component => [component.componentId, 0]));
  let restartIndex = 0;
  let blocksDecoded = 0;

  for (let mcu = 0; mcu < totalMcus; mcu++) {
    if (scan.restartInterval > 0 && mcu > 0 && mcu % scan.restartInterval === 0) {
      reader.readRestartMarker(restartIndex);
      restartIndex = (restartIndex + 1) & 7;
      for (const component of scan.components) predictors.set(component.componentId, 0);
    }
    const mcuX = mcu % mcuColumns;
    const mcuY = Math.floor(mcu / mcuColumns);
    for (const scanComponent of scan.components) {
      const componentLayout = componentLayouts.get(scanComponent.componentId)!;
      const blocksHorizontal = interleaved ? componentLayout.blocksPerMcuHorizontal : 1;
      const blocksVertical = interleaved ? componentLayout.blocksPerMcuVertical : 1;
      const plane = planes.get(scanComponent.componentId)!;
      const componentTables = tables.get(scanComponent.componentId)!;
      let predictor = predictors.get(scanComponent.componentId)!;
      for (let blockY = 0; blockY < blocksVertical; blockY++) {
        for (let blockX = 0; blockX < blocksHorizontal; blockX++) {
          const decoded = decodeAndReconstructJpegBaselineBlock(reader, componentTables, predictor);
          predictor = decoded.dcPredictor;
          const targetBlockX = interleaved ? mcuX * blocksHorizontal + blockX : mcuX;
          const targetBlockY = interleaved ? mcuY * blocksVertical + blockY : mcuY;
          writeJpegBlockToPlane(plane, targetBlockX, targetBlockY, decoded.samples);
          blocksDecoded++;
        }
      }
      predictors.set(scanComponent.componentId, predictor);
    }
  }

  const nextMarkerOffset = reader.finishScan();
  return {
    planes: [...planes.values()],
    mcusDecoded: totalMcus,
    blocksDecoded,
    nextMarkerOffset
  };
}
