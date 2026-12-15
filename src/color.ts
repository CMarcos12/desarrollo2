export interface SpotColor {
  readonly kind: "spot";
  /** Nombre exacto del colorante (p. ej. "PANTONE 185 C"). */
  readonly name: string;
  /** Color alternativo CMYK 0-100 para visualización y fallback. */
  readonly alternate: { c: number; m: number; y: number; k: number };
  /** Cobertura de tinta: 0 = sin tinta, 1 = sólido. */
  readonly tint: number;
  /** Si es true, el objeto activa sobreimpresión de relleno y trazo. */
  readonly overprint?: boolean;
}
export type Color =
  | string // "#rrggbb", "#rgb" o nombre básico
  | [number, number, number] // RGB 0-255
  | { c: number; m: number; y: number; k: number } // CMYK 0-100
  | SpotColor;

export function isSpotColor(value: Color): value is SpotColor {
  return value !== null && typeof value === "object" && !Array.isArray(value) && "kind" in value && value.kind === "spot";
}

export function spotColor(
  name: string,
  alternate: { c: number; m: number; y: number; k: number },
  tint = 1,
  options: { overprint?: boolean } = {},
): SpotColor {
  if (typeof name !== "string" || !name.trim() || name.length > 127 || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new Error("El nombre de tinta plana debe contener entre 1 y 127 caracteres imprimibles.");
  }
  if (!alternate || typeof alternate !== "object") throw new Error("El color alternativo de la tinta plana debe ser CMYK.");
  assertComponents([alternate.c, alternate.m, alternate.y, alternate.k], 0, 100, "CMYK alternativo");
  assertComponents([tint], 0, 1, "Tint de tinta plana");
  if (!options || typeof options !== "object") throw new Error("Las opciones de tinta plana deben ser un objeto.");
  if (options.overprint !== undefined && typeof options.overprint !== "boolean") {
    throw new Error("La opción overprint de tinta plana debe ser booleana.");
  }
  return { kind: "spot", name: name.trim(), alternate: { ...alternate }, tint, overprint: options.overprint ?? false };
}

const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff",
  gray: "#808080", grey: "#808080", yellow: "#ffff00", orange: "#ffa500",
};

function assertComponents(values: number[], min: number, max: number, label: string): void {
  if (values.some((value) => typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)) {
    throw new Error(`${label}: los componentes deben ser números finitos entre ${min} y ${max}`);
  }
}

export function toRgb(c: Color): [number, number, number] {
  if (isSpotColor(c)) return toRgb(c.alternate);
  if (Array.isArray(c)) {
    if (c.length !== 3) throw new Error("RGB requiere exactamente tres componentes");
    assertComponents(c, 0, 255, "RGB");
    return c as [number, number, number];
  }
  if (c !== null && typeof c === "object") {
    const values = [c.c, c.m, c.y, c.k];
    assertComponents(values, 0, 100, "CMYK");
    const k = 1 - c.k / 100;
    return [
      Math.round(255 * (1 - c.c / 100) * k),
      Math.round(255 * (1 - c.m / 100) * k),
      Math.round(255 * (1 - c.y / 100) * k),
    ];
  }
  if (typeof c !== "string") throw new Error("Color debe ser una cadena, un triplete RGB o un cuádruple CMYK");
  let h = NAMED[c.toLowerCase()] ?? c;
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) throw new Error(`Color no válido: ${c}`);
  h = h.slice(1);
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Devuelve CMYK en rango 0-1. */
export function toCmyk(c: Color): [number, number, number, number] {
  if (isSpotColor(c)) return toCmyk(c.alternate);
  if (c !== null && typeof c === "object" && !Array.isArray(c)) {
    const values = [c.c, c.m, c.y, c.k];
    assertComponents(values, 0, 100, "CMYK");
    return [c.c / 100, c.m / 100, c.y / 100, c.k / 100];
  }
  const [r, g, b] = toRgb(c);
  const k = 255 - Math.max(r, g, b);
  if (k === 255) return [0, 0, 0, 1];
  const d = 255 - k;
  return [(255 - r - k) / d, (255 - g - k) / d, (255 - b - k) / d, k / 255];
}

/** Conversión simple RGB→CMYK de un buffer de píxeles (3 bytes/píxel → 4 bytes/píxel). */
export function rgbBytesToCmyk(rgb: Uint8Array): Uint8Array {
  if (!(rgb instanceof Uint8Array) || rgb.length % 3 !== 0) {
    throw new Error("Buffer RGB: la longitud debe ser múltiplo de tres canales");
  }
  const n = rgb.length / 3;
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
    const k = 255 - Math.max(r, g, b);
    if (k === 255) { out[i * 4 + 3] = 255; continue; }
    const d = 255 - k;
    out[i * 4] = Math.round(((255 - r - k) * 255) / d);
    out[i * 4 + 1] = Math.round(((255 - g - k) * 255) / d);
    out[i * 4 + 2] = Math.round(((255 - b - k) * 255) / d);
    out[i * 4 + 3] = k;
  }
  return out;
}

/** Conversión simple CMYK→RGB (4 bytes/píxel → 3 bytes/píxel). */
export function cmykBytesToRgb(cmyk: Uint8Array): Uint8Array {
  if (!(cmyk instanceof Uint8Array) || cmyk.length % 4 !== 0) {
    throw new Error("Buffer CMYK: la longitud debe ser múltiplo de cuatro canales");
  }
  const n = cmyk.length / 4;
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const ik = 255 - cmyk[i * 4 + 3];
    out[i * 3] = Math.round(((255 - cmyk[i * 4]) * ik) / 255);
    out[i * 3 + 1] = Math.round(((255 - cmyk[i * 4 + 1]) * ik) / 255);
    out[i * 3 + 2] = Math.round(((255 - cmyk[i * 4 + 2]) * ik) / 255);
  }
  return out;
}
