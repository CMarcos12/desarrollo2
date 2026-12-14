/** Analizador XML mínimo (suficiente para OOXML): elementos, atributos, texto, CDATA y entidades. */
export interface XNode { name: string; attrs: Record<string, string>; children: (XNode | string)[] }

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** XML 1.0 Char production (Fifth Edition). */
function isXmlChar(cp: number): boolean {
  return cp === 0x09 || cp === 0x0a || cp === 0x0d ||
    (cp >= 0x20 && cp <= 0xd7ff) ||
    (cp >= 0xe000 && cp <= 0xfffd) ||
    (cp >= 0x10000 && cp <= 0x10ffff);
}

/** Validate literal source characters, including those inside comments, PI and CDATA. */
function validateXmlSource(src: string): void {
  for (let i = 0; i < src.length;) {
    const cp = src.codePointAt(i)!;
    if (!isXmlChar(cp)) {
      throw new Error(`XML malformado: carácter no permitido U+${cp.toString(16).toUpperCase().padStart(4, "0")} (posición ${i})`);
    }
    i += cp > 0xffff ? 2 : 1;
  }
}

/** Decode the five predefined and numeric XML entities without silently losing data. */
function decode(s: string): string {
  let out = "";
  for (let i = 0; i < s.length;) {
    const cp = s.codePointAt(i)!;
    if (cp !== 0x26) {
      if (!isXmlChar(cp)) throw new Error(`XML malformado: carácter no permitido U+${cp.toString(16).toUpperCase().padStart(4, "0")}`);
      out += String.fromCodePoint(cp);
      i += cp > 0xffff ? 2 : 1;
      continue;
    }

    const end = s.indexOf(";", i + 1);
    if (end < 0) throw new Error("XML malformado: entidad sin punto y coma");
    const entity = s.slice(i + 1, end);
    let value: string | undefined = ENT[entity];
    if (value === undefined && /^#(?:[0-9]+|x[0-9a-fA-F]+)$/.test(entity)) {
      const hex = entity[1] === "x";
      const digits = entity.slice(hex ? 2 : 1);
      const codePoint = Number.parseInt(digits, hex ? 16 : 10);
      if (!Number.isSafeInteger(codePoint) || !isXmlChar(codePoint)) {
        throw new Error(`XML malformado: referencia de carácter inválida &${entity};`);
      }
      value = String.fromCodePoint(codePoint);
    }
    if (value === undefined) throw new Error(`XML malformado: entidad desconocida &${entity};`);
    out += value;
    i = end + 1;
  }
  return out;
}

export function parseXml(src: string): XNode {
  // XML 1.0 end-of-line handling happens before tokenization and entity expansion.
  src = src.replace(/\r\n?/g, "\n");
  validateXmlSource(src);
  const root: XNode = { name: "#root", attrs: {}, children: [] };
  const stack: XNode[] = [root];
  const n = src.length;
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;

  const fail = (message: string, at: number): never => {
    throw new Error(`XML malformado: ${message} (posición ${at})`);
  };
  const appendText = (value: string, at: number): void => {
    if (stack.length === 1 && value.trim()) fail("texto fuera del elemento raíz", at);
    if (value.includes("]]>")) fail("secuencia ']]>' no permitida fuera de CDATA", at + value.indexOf("]]>"));
    if (value) stack[stack.length - 1].children.push(decode(value));
  };
  // El carácter ">" puede aparecer dentro de un valor entrecomillado.
  const tagEnd = (start: number): number => {
    let quote = "";
    for (let p = start; p < n; p++) {
      const ch = src[p];
      if (quote) { if (ch === quote) quote = ""; }
      else if (ch === '"' || ch === "'") quote = ch;
      else if (ch === ">") return p;
    }
    return -1;
  };

  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) { appendText(src.slice(i), i); i = n; break; }
    if (lt > i) appendText(src.slice(i, lt), i);

    if (src.startsWith("<!--", lt)) {
      const end = src.indexOf("-->", lt + 4);
      if (end < 0) fail("comentario sin cierre", lt);
      if (src.slice(lt + 4, end).includes("--")) fail("secuencia '--' no permitida en comentario", lt);
      i = end + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", lt)) {
      if (stack.length === 1) fail("CDATA fuera del elemento raíz", lt);
      const end = src.indexOf("]]>", lt + 9);
      if (end < 0) fail("sección CDATA sin cierre", lt);
      stack[stack.length - 1].children.push(src.slice(lt + 9, end));
      i = end + 3;
      continue;
    }
    if (src.startsWith("<?", lt)) {
      const end = src.indexOf("?>", lt + 2);
      if (end < 0) fail("instrucción de procesamiento sin cierre", lt);
      i = end + 2;
      continue;
    }
    if (src.slice(lt, lt + 9).toUpperCase() === "<!DOCTYPE") {
      fail("DOCTYPE no está admitido en documentos OOXML", lt);
    }
    if (src.startsWith("<!", lt)) {
      const end = tagEnd(lt + 2);
      if (end < 0) fail("declaración sin cierre", lt);
      i = end + 1;
      continue;
    }

    const gt = tagEnd(lt + 1);
    if (gt < 0) fail("etiqueta sin cierre '>'", lt);
    if (src.startsWith("</", lt)) {
      const closing = src.slice(lt + 2, gt).trim();
      if (!/^[^\s/>=]+$/.test(closing)) fail("etiqueta de cierre inválida", lt);
      if (stack.length === 1) fail(`cierre inesperado </${closing}>`, lt);
      const current = stack[stack.length - 1];
      if (current.name !== closing) fail(`se esperaba </${current.name}> y se encontró </${closing}>`, lt);
      stack.pop();
      i = gt + 1;
      continue;
    }

    let inner = src.slice(lt + 1, gt).trimEnd();
    const selfClose = /\/\s*$/.test(inner);
    if (selfClose) inner = inner.replace(/\/\s*$/, "");
    const nameMatch = /^([^\s/>=]+)/.exec(inner);
    if (!nameMatch) throw new Error(`XML malformado: nombre de elemento ausente (posición ${lt})`);
    const name = nameMatch[1];
    const attrs: Record<string, string> = {};
    let p = name.length;
    while (p < inner.length) {
      while (/\s/.test(inner[p] ?? "")) p++;
      if (p >= inner.length) break;
      const attrMatch = /^([^\s=/>]+)/.exec(inner.slice(p));
      if (!attrMatch) throw new Error(`XML malformado: atributo inválido en <${name}> (posición ${lt + 1 + p})`);
      const attrName = attrMatch[1];
      p += attrName.length;
      while (/\s/.test(inner[p] ?? "")) p++;
      if (inner[p] !== "=") fail(`falta '=' en el atributo ${attrName}`, lt + 1 + p);
      p++;
      while (/\s/.test(inner[p] ?? "")) p++;
      const quote = inner[p];
      if (quote !== '"' && quote !== "'") fail(`valor sin comillas en el atributo ${attrName}`, lt + 1 + p);
      const valueStart = ++p;
      const valueEnd = inner.indexOf(quote, valueStart);
      if (valueEnd < 0) fail(`valor sin cerrar en el atributo ${attrName}`, lt + 1 + valueStart);
      const value = inner.slice(valueStart, valueEnd);
      if (value.includes("<")) fail(`carácter '<' no permitido en el atributo ${attrName}`, lt + 1 + valueStart);
      if (Object.prototype.hasOwnProperty.call(attrs, attrName)) fail(`atributo duplicado ${attrName}`, lt + 1 + p);
      // Normalize literal XML attribute whitespace before expanding references:
      // a referenced tab/CR remains the referenced character, as XML requires.
      attrs[attrName] = decode(value.replace(/[\t\n]/g, " "));
      p = valueEnd + 1;
    }

    if (stack.length === 1 && root.children.some((child) => typeof child !== "string")) {
      fail("más de un elemento raíz", lt);
    }
    const node: XNode = { name, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
    i = gt + 1;
  }

  if (stack.length !== 1) fail(`elemento <${stack[stack.length - 1].name}> sin cierre`, n);
  const elements = root.children.filter((child): child is XNode => typeof child !== "string");
  if (elements.length !== 1) fail("se requiere exactamente un elemento raíz", n);
  return elements[0];
}

export const elems = (n: XNode): XNode[] => n.children.filter((c): c is XNode => typeof c !== "string");
export const kid = (n: XNode | undefined, name: string): XNode | undefined => (n ? elems(n).find((c) => c.name === name) : undefined);
export const kids = (n: XNode | undefined, name: string): XNode[] => (n ? elems(n).filter((c) => c.name === name) : []);
export const attr = (n: XNode | undefined, name: string): string | undefined => n?.attrs[name];
export const textOf = (n: XNode): string => n.children.map((c) => (typeof c === "string" ? c : textOf(c))).join("");
