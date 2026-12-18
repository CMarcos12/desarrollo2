import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const directory = ".tmp/pdfx";
const profiles = {
  "pdfx-1a": { version: "1.4", id: "PDF/X-1a:2003", transparency: false },
  "pdfx-3": { version: "1.4", id: "PDF/X-3:2003", transparency: false },
  "pdfx-4": { version: "1.6", id: "PDF/X-4", transparency: true },
};

function assert(condition, message) {
  if (!condition) throw new Error("PDF/X structural preflight: " + message);
}

function indirectEntry(value, objects, profile, label) {
  if (typeof value !== "string") return null;
  const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(value);
  if (!match) return null;
  const entry = objects["obj:" + match[1] + " " + match[2] + " R"];
  assert(entry, profile + ": referencia indirecta no resoluble en " + label + ": " + value);
  return entry;
}

function dereference(value, objects, profile, label) {
  const entry = indirectEntry(value, objects, profile, label);
  if (!entry) return value;
  return entry.value ?? entry.stream?.dict ?? null;
}

function resourceDictionary(resources, key, objects, profile, label) {
  assert(resources && typeof resources === "object" && !Array.isArray(resources),
    profile + ": Resources debe ser un diccionario PDF en " + label);
  if (!Object.prototype.hasOwnProperty.call(resources, key)) return null;
  const value = dereference(resources[key], objects, profile, label + " " + key);
  assert(value && typeof value === "object" && !Array.isArray(value),
    profile + ": recurso " + key + " debe ser un diccionario PDF en " + label);
  return value;
}

function collectPageResources(qpdfJson, profile) {
  assert(Array.isArray(qpdfJson.qpdf) && qpdfJson.qpdf.length === 2, profile + ": salida qpdf JSON v2 inválida");
  assert(qpdfJson.qpdf[0]?.jsonversion === 2, profile + ": se requiere qpdf JSON versión 2");
  const objects = qpdfJson.qpdf[1];
  const trailer = dereference(objects.trailer?.value, objects, profile, "trailer");
  const catalog = dereference(trailer?.["/Root"], objects, profile, "Catalog");
  const rootPages = catalog?.["/Pages"];
  assert(rootPages, profile + ": Catalog no referencia el árbol de páginas");
  const pages = [];
  const visited = new Set();

  function visit(reference, inheritedResources, inheritedMediaBox, inheritedCropBox) {
    const match = typeof reference === "string" && /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(reference);
    assert(match, profile + ": nodo del árbol de páginas no es una referencia indirecta");
    const identity = match[1] + " " + match[2];
    assert(!visited.has(identity), profile + ": ciclo detectado en el árbol de páginas");
    visited.add(identity);
    const entry = indirectEntry(reference, objects, profile, "árbol de páginas");
    const node = entry?.value;
    assert(node && typeof node === "object", profile + ": nodo del árbol de páginas no es un diccionario");
    const resources = Object.prototype.hasOwnProperty.call(node, "/Resources")
      ? dereference(node["/Resources"], objects, profile, "Resources")
      : inheritedResources;
    // PDF page-tree inheritance applies to MediaBox and CropBox, not TrimBox,
    // BleedBox or ArtBox. The latter three are read only from the leaf Page.
    const mediaBox = Object.prototype.hasOwnProperty.call(node, "/MediaBox")
      ? dereference(node["/MediaBox"], objects, profile, "MediaBox")
      : inheritedMediaBox;
    const cropBox = Object.prototype.hasOwnProperty.call(node, "/CropBox")
      ? dereference(node["/CropBox"], objects, profile, "CropBox")
      : inheritedCropBox;
    if (node["/Type"] === "/Page") {
      assert(resources && typeof resources === "object", profile + ": página sin Resources propios ni heredados");
      pages.push({
        resources, node, reference,
        boxes: {
          media: mediaBox,
          crop: cropBox,
          trim: Object.prototype.hasOwnProperty.call(node, "/TrimBox") ? dereference(node["/TrimBox"], objects, profile, "TrimBox") : null,
          bleed: Object.prototype.hasOwnProperty.call(node, "/BleedBox") ? dereference(node["/BleedBox"], objects, profile, "BleedBox") : null,
          art: Object.prototype.hasOwnProperty.call(node, "/ArtBox") ? dereference(node["/ArtBox"], objects, profile, "ArtBox") : null,
        },
      });
      return;
    }
    assert(node["/Type"] === "/Pages" && Array.isArray(node["/Kids"]), profile + ": nodo Pages sin Kids válidos");
    for (const child of node["/Kids"]) visit(child, resources, mediaBox, cropBox);
  }

  visit(rootPages, null, null, null);
  return pages;
}

// Exercise PDF page-tree inheritance independently of the generated fixtures.
// MediaBox and CropBox are inheritable; TrimBox, BleedBox and ArtBox are not.
function testPageTreeBoxInheritance() {
  const resources = {};
  const objects = {
    trailer: { value: { "/Root": "1 0 R" } },
    "obj:1 0 R": { value: { "/Pages": "2 0 R" } },
    "obj:2 0 R": { value: {
      "/Type": "/Pages", "/Kids": ["3 0 R", "4 0 R"],
      "/MediaBox": [0, 0, 612, 792], "/CropBox": [10, 10, 602, 782],
      "/Resources": resources,
    } },
    "obj:3 0 R": { value: { "/Type": "/Page", "/Contents": "5 0 R" } },
    "obj:4 0 R": { value: {
      "/Type": "/Page", "/MediaBox": [0, 0, 595, 842], "/Contents": "6 0 R",
      "/TrimBox": [20, 20, 575, 822],
    } },
  };
  const result = collectPageResources({ qpdf: [{ jsonversion: 2, pdfversion: "1.6" }, objects] }, "pdfx-4");
  assert(result.length === 2, "test de herencia: cantidad de páginas incorrecta");
  assert(JSON.stringify(result[0].boxes.media) === JSON.stringify([0, 0, 612, 792]),
    "test de herencia: MediaBox no heredado del nodo Pages");
  assert(JSON.stringify(result[0].boxes.crop) === JSON.stringify([10, 10, 602, 782]),
    "test de herencia: CropBox no heredado del nodo Pages");
  assert(JSON.stringify(result[1].boxes.media) === JSON.stringify([0, 0, 595, 842]),
    "test de herencia: MediaBox de Page no reemplaza el valor heredado");
  assert(result[0].boxes.trim === null,
    "test de herencia: TrimBox no debe heredarse del nodo Pages");
  assert(JSON.stringify(result[1].boxes.trim) === JSON.stringify([20, 20, 575, 822]),
    "test de herencia: TrimBox propio de Page no se conserva");
  process.stdout.write("PASS PDF/X: herencia MediaBox/CropBox y precedencia MediaBox de Page.\\n");
}
testPageTreeBoxInheritance();

function assertFontProgramStream(reference, objects, profile, label, allowEmpty = false) {
  const entry = indirectEntry(reference, objects, profile, "programa de fuente " + label);
  assert(entry?.stream && entry.stream.dict && typeof entry.stream.dict === "object",
    profile + ": programa de fuente no es un stream incrustado válido " + label);
  const rawLength = dereference(entry.stream.dict["/Length"], objects, profile, "Length de fuente " + label);
  assert(typeof rawLength === "number" && Number.isSafeInteger(rawLength) && rawLength >= 0 &&
    (allowEmpty || rawLength > 0),
  profile + ": longitud inválida o vacía del programa de fuente " + label);
  return entry;
}

function testFontProgramStreamValidation() {
  const objects = {
    "obj:1 0 R": { stream: { dict: { "/Length": 128 } } },
    "obj:2 0 R": { stream: { dict: { "/Length": 0 } } },
    "obj:3 0 R": { value: { "/Length": 128 } },
    "obj:4 0 R": { stream: { dict: {} } },
    "obj:5 0 R": { stream: { dict: { "/Length": "128" } } },
    "obj:6 0 R": { stream: { dict: { "/Length": 128.5 } } },
  };
  assertFontProgramStream("1 0 R", objects, "pdfx-4", "TrueType");
  assertFontProgramStream("2 0 R", objects, "pdfx-4", "Type3 empty glyph", true);
  for (const [reference, expected] of [
    ["2 0 R", "longitud inválida o vacía"],
    ["3 0 R", "no es un stream incrustado válido"],
    ["4 0 R", "longitud inválida o vacía"],
    ["5 0 R", "longitud inválida o vacía"],
    ["6 0 R", "longitud inválida o vacía"],
  ]) {
    let rejected = false;
    try { assertFontProgramStream(reference, objects, "pdfx-4", "negative fixture"); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó un programa de fuente defectuoso: " + expected);
  }
  process.stdout.write("PASS PDF/X: streams de programas de fuentes incrustados y longitudes válidas.\\n");
}
testFontProgramStreamValidation();

function assertCidFontDescendant(font, objects, profile, label) {
  assert(font && typeof font === "object" &&
    (font["/Subtype"] === "/CIDFontType0" || font["/Subtype"] === "/CIDFontType2"),
  profile + ": DescendantFonts debe contener CIDFontType0 o CIDFontType2 " + label);
  assert(font["/Type"] === "/Font",
    profile + ": CIDFont debe declarar /Type /Font " + label);
  assert(typeof font["/BaseFont"] === "string" && font["/BaseFont"].startsWith("/") &&
    font["/BaseFont"].length > 1 && !/\\s/.test(font["/BaseFont"]),
  profile + ": CIDFont debe declarar un /BaseFont de tipo nombre " + label);

  const cidSystemInfo = dereference(font["/CIDSystemInfo"], objects, profile, "CIDSystemInfo " + label);
  assert(cidSystemInfo && typeof cidSystemInfo === "object" &&
    typeof cidSystemInfo["/Registry"] === "string" && cidSystemInfo["/Registry"].length > 0 &&
    typeof cidSystemInfo["/Ordering"] === "string" && cidSystemInfo["/Ordering"].length > 0 &&
    Number.isSafeInteger(cidSystemInfo["/Supplement"]) && cidSystemInfo["/Supplement"] >= 0,
  profile + ": CIDFont requiere CIDSystemInfo con Registry, Ordering y Supplement válidos " + label);

  if (Object.prototype.hasOwnProperty.call(font, "/CIDToGIDMap")) {
    const mapReference = font["/CIDToGIDMap"];
    const mapEntry = indirectEntry(mapReference, objects, profile, "CIDToGIDMap " + label);
    const resolvedMap = dereference(mapReference, objects, profile, "CIDToGIDMap " + label);
    const isIdentityMap = resolvedMap === "/Identity";
    const isMappingStream = Boolean(mapEntry?.stream && mapEntry.stream.dict &&
      typeof mapEntry.stream.dict === "object");
    assert(font["/Subtype"] === "/CIDFontType2",
      profile + ": CIDToGIDMap solo está permitido en CIDFontType2 " + label);
    assert(isIdentityMap || isMappingStream,
      profile + ": CIDToGIDMap debe ser /Identity o un stream indirecto " + label);
  }

  const descriptorEntry = indirectEntry(font["/FontDescriptor"], objects, profile, "FontDescriptor CIDFont " + label);
  assert(descriptorEntry?.value && typeof descriptorEntry.value === "object",
    profile + ": FontDescriptor de CIDFont debe ser un diccionario indirecto " + label);
  assertFontDescriptorType(descriptorEntry.value, profile, "CIDFont " + label);
}

function assertFontDescriptorType(descriptor, profile, label) {
  assert(descriptor && typeof descriptor === "object" && !Array.isArray(descriptor) &&
    descriptor["/Type"] === "/FontDescriptor",
  profile + ": FontDescriptor debe declarar /Type /FontDescriptor " + label);
}

function assertFontProgramReference(descriptor, objects, profile, label) {
  const keys = ["/FontFile", "/FontFile2", "/FontFile3"];
  const present = keys.filter((key) => Object.prototype.hasOwnProperty.call(descriptor, key));
  assert(present.length === 1,
    profile + ": FontDescriptor debe contener exactamente una entrada FontFile, FontFile2 o FontFile3 " + label);
  const key = present[0];
  const entry = indirectEntry(descriptor[key], objects, profile, key + " " + label);
  assert(entry?.stream && entry.stream.dict && typeof entry.stream.dict === "object",
    profile + ": programa de fuente debe ser un stream indirecto " + key + " " + label);
  if (key === "/FontFile3") {
    const subtype = entry.stream.dict["/Subtype"];
    assert(subtype === "/Type1C" || subtype === "/CIDFontType0C" || subtype === "/OpenType",
      profile + ": FontFile3 requiere /Subtype /Type1C, /CIDFontType0C o /OpenType " + label);
  } else {
    assert(!Object.prototype.hasOwnProperty.call(entry.stream.dict, "/Subtype"),
      profile + ": /Subtype solo se admite en el stream FontFile3 " + label);
  }
  return key;
}

function assertType0DescendantArray(descendants, profile, label) {
  assert(Array.isArray(descendants) && descendants.length === 1,
    profile + ": DescendantFonts debe ser un array con exactamente un CIDFont " + label);
}

const PREDEFINED_CMAP_NAMES = new Set([
  "GB-EUC-H", "GB-EUC-V", "GBpc-EUC-H", "GBpc-EUC-V", "GBK-EUC-H", "GBK-EUC-V",
  "GBKp-EUC-H", "GBKp-EUC-V", "GBK2K-H", "GBK2K-V", "UniGB-UCS2-H", "UniGB-UCS2-V",
  "UniGB-UTF16-H", "UniGB-UTF16-V",
  "B5pc-H", "B5pc-V", "HKscs-B5-H", "HKscs-B5-V", "ETen-B5-H", "ETen-B5-V",
  "ETenms-B5-H", "ETenms-B5-V", "CNS-EUC-H", "CNS-EUC-V", "UniCNS-UCS2-H",
  "UniCNS-UCS2-V", "UniCNS-UTF16-H", "UniCNS-UTF16-V",
  "83pv-RKSJ-H", "90ms-RKSJ-H", "90ms-RKSJ-V", "90msp-RKSJ-H", "90msp-RKSJ-V",
  "90pv-RKSJ-H", "Add-RKSJ-H", "Add-RKSJ-V", "EUC-H", "EUC-V", "Ext-RKSJ-H",
  "Ext-RKSJ-V", "H", "V", "UniJIS-UCS2-H", "UniJIS-UCS2-V", "UniJIS-UCS2-HW-H",
  "UniJIS-UCS2-HW-V", "UniJIS-UTF16-H", "UniJIS-UTF16-V",
  "KSC-EUC-H", "KSC-EUC-V", "KSCms-UHC-H", "KSCms-UHC-V", "KSCms-UHC-HW-H",
  "KSCms-UHC-HW-V", "KSCpc-EUC-H", "UniKS-UCS2-H", "UniKS-UCS2-V",
  "UniKS-UTF16-H", "UniKS-UTF16-V", "Identity-H", "Identity-V",
]);

function isPredefinedCMapName(value) {
  return typeof value === "string" && value.startsWith("/") &&
    PREDEFINED_CMAP_NAMES.has(value.slice(1));
}

function assertType0Encoding(encoding, objects, profile, label) {
  // /Encoding may be a CMap name directly or an indirect object resolving to
  // a CMap name; an indirect stream is the embedded-CMap alternative.
  const resolved = dereference(encoding, objects, profile, "Encoding CMap " + label);
  const isName = isPredefinedCMapName(resolved);
  const entry = indirectEntry(encoding, objects, profile, "Encoding CMap " + label);
  const isEmbeddedCMap = Boolean(entry?.stream && entry.stream.dict &&
    typeof entry.stream.dict === "object");
  assert(isName || isEmbeddedCMap,
    profile + ": Encoding de fuente Type0 debe ser un nombre CMap (directo o indirecto) o un stream CMap " + label);
}

function assertEmbeddedCMapDictionary(encoding, cidFont, objects, profile, label, visited = new Set(), readStream = null) {
  const entry = indirectEntry(encoding, objects, profile, "CMap stream " + label);
  if (!entry?.stream) return;
  const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(encoding);
  const identity = match ? match[1] + " " + match[2] : null;
  assert(identity && !visited.has(identity),
    profile + ": ciclo detectado en la cadena UseCMap " + label);
  visited.add(identity);
  const dict = entry.stream.dict;
  assert(dict && typeof dict === "object" && dict["/Type"] === "/CMap",
    profile + ": stream Encoding debe declarar /Type /CMap " + label);
  assert(typeof dict["/CMapName"] === "string" && dict["/CMapName"].startsWith("/") &&
    dict["/CMapName"].length > 1 && !/\s/.test(dict["/CMapName"]),
  profile + ": stream Encoding debe declarar /CMapName de tipo nombre " + label);
  if (Object.prototype.hasOwnProperty.call(dict, "/WMode")) {
    assert(dict["/WMode"] === 0 || dict["/WMode"] === 1,
      profile + ": WMode de CMap debe ser el entero 0 (horizontal) o 1 (vertical) " + label);
  }
  let resolvedUseCMapValue = undefined;
  if (Object.prototype.hasOwnProperty.call(dict, "/UseCMap")) {
    const useCMap = dict["/UseCMap"];
    const useEntry = indirectEntry(useCMap, objects, profile, "UseCMap " + label);
    const resolvedUseCMap = dereference(useCMap, objects, profile, "UseCMap " + label);
    resolvedUseCMapValue = resolvedUseCMap;
    const isPredefinedName = isPredefinedCMapName(resolvedUseCMap);
    const isCMapStream = Boolean(useEntry?.stream && useEntry.stream.dict &&
      typeof useEntry.stream.dict === "object");
    assert(isPredefinedName || isCMapStream,
      profile + ": UseCMap debe ser un nombre CMap o una referencia a un stream CMap " + label);
    if (isCMapStream) {
      assertEmbeddedCMapDictionary(useCMap, cidFont, objects, profile,
        "UseCMap de " + label, visited, readStream);
    }
  }
  const cmapInfo = dereference(dict["/CIDSystemInfo"], objects, profile, "CIDSystemInfo CMap " + label);
  assert(cmapInfo && typeof cmapInfo === "object" && !Array.isArray(cmapInfo) &&
    typeof cmapInfo["/Registry"] === "string" && cmapInfo["/Registry"].length > 0 &&
    typeof cmapInfo["/Ordering"] === "string" && cmapInfo["/Ordering"].length > 0 &&
    Number.isSafeInteger(cmapInfo["/Supplement"]) && cmapInfo["/Supplement"] >= 0,
  profile + ": CMap stream requiere CIDSystemInfo válido para un único CIDFont " + label);
  const fontInfo = dereference(cidFont?.["/CIDSystemInfo"], objects, profile, "CIDSystemInfo CIDFont " + label);
  assert(fontInfo && typeof fontInfo === "object" &&
    (fontInfo["/Registry"] === cmapInfo["/Registry"] &&
      fontInfo["/Ordering"] === cmapInfo["/Ordering"]),
  profile + ": CIDSystemInfo del CMap y CIDFont deben compartir Registry y Ordering " + label);
  if (readStream) {
    validateEncodingCMapProgram(readStream(encoding, label),
      resolvedUseCMapValue === undefined ? dict : { ...dict, "/UseCMap": resolvedUseCMapValue }, profile, label);
  }
}

function validateEncodingCMapProgram(programBytes, dictionary, profile, label) {
  assert(Buffer.isBuffer(programBytes),
    profile + ": no se pudo leer el programa del CMap incrustado " + label);
  const source = programBytes.toString("latin1");
  // Tokenize CMap PostScript directly: the generic PDF content masker also
  // masks hex strings, but those are the actual operands of CMap ranges.
  const tokens = [];
  const delimiters = new Set(["(", ")", "<", ">", "[", "]", "{", "}", "/", "%"]);
  for (let cursor = 0; cursor < source.length;) {
    const char = source[cursor];
    if (/\s/.test(char)) { cursor++; continue; }
    if (char === "%") {
      while (cursor < source.length && source[cursor] !== "\n" && source[cursor] !== "\r") cursor++;
      continue;
    }
    if (char === "(") {
      let depth = 1;
      cursor++;
      while (cursor < source.length && depth > 0) {
        const current = source[cursor++];
        if (current === "\\") cursor++;
        else if (current === "(") depth++;
        else if (current === ")") depth--;
      }
      assert(depth === 0, profile + ": literal string sin cierre en CMap " + label);
      continue;
    }
    if (char === "<") {
      if (source[cursor + 1] === "<") { cursor += 2; continue; }
      const close = source.indexOf(">", cursor + 1);
      assert(close >= 0, profile + ": string hexadecimal sin cierre en CMap " + label);
      const token = source.slice(cursor, close + 1);
      assert(/^<[0-9A-Fa-f\s]*>$/.test(token),
        profile + ": string hexadecimal malformado en CMap " + label);
      tokens.push(token);
      cursor = close + 1;
      continue;
    }
    if (char === ">") { cursor++; continue; }
    if (char === "/") {
      let end = cursor + 1;
      while (end < source.length && !/\s/.test(source[end]) && !delimiters.has(source[end])) end++;
      tokens.push(source.slice(cursor, end));
      cursor = end;
      continue;
    }
    if (delimiters.has(char)) { tokens.push(char); cursor++; continue; }
    let end = cursor + 1;
    while (end < source.length && !/\s/.test(source[end]) && !delimiters.has(source[end])) end++;
    tokens.push(source.slice(cursor, end));
    cursor = end;
  }
  const forbidden = new Set([
    "beginrearrangedfont", "endrearrangedfont", "beginusematrix", "endusematrix",
    "beginbfchar", "endbfchar",
  ]);
  for (const token of tokens) {
    assert(!forbidden.has(token),
      profile + ": operador CMap no permitido en Encoding Type0 (" + token + ") " + label);
  }

  const blockSpecs = new Map([
    ["begincodespacerange", { end: "endcodespacerange", width: 2 }],
    ["begincidchar", { end: "endcidchar", width: 2 }],
    ["begincidrange", { end: "endcidrange", width: 3 }],
  ]);
  const blockEnds = new Set([...blockSpecs.values()].map((spec) => spec.end));
  const seenBlocks = new Set();
  const codeSpaces = [];
  const mappedRanges = [];
  const hexValue = (token) => {
    const match = /^<([0-9A-Fa-f\s]*)>$/.exec(token);
    if (!match) return null;
    const compact = match[1].replace(/\s/g, "");
    if (!compact.length || compact.length % 2 !== 0) return null;
    return { bytes: compact.length / 2, value: BigInt("0x" + compact) };
  };
  const integer = (token) => /^(?:0|[1-9]\d*)$/.test(token) ? Number(token) : null;

  let cmapDepth = 0;
  let cmapStarts = 0;
  let cmapEnds = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token === "begincmap") {
      cmapStarts++;
      assert(cmapDepth === 0, profile + ": CMap contiene begincmap anidado " + label);
      cmapDepth++;
      continue;
    }
    if (token === "endcmap") {
      cmapEnds++;
      assert(cmapDepth === 1, profile + ": endcmap sin begincmap correspondiente " + label);
      cmapDepth--;
      continue;
    }
    const spec = blockSpecs.get(token);
    if (spec) {
      assert(cmapDepth === 1, profile + ": bloque CMap fuera de begincmap/endcmap " + label);
      assert(!seenBlocks.has(token), profile + ": bloque CMap duplicado (" + token + ") " + label);
      seenBlocks.add(token);
      const count = integer(tokens[index - 1]);
      assert(count !== null && Number.isSafeInteger(count) && count >= 0 && count <= 65536,
        profile + ": " + token + " requiere un contador entero no negativo inmediatamente anterior " + label);
      const endIndex = tokens.indexOf(spec.end, index + 1);
      assert(endIndex >= 0, profile + ": bloque CMap sin cierre correspondiente (" + spec.end + ") " + label);
      const entries = tokens.slice(index + 1, endIndex);
      assert(entries.length === count * spec.width,
        profile + ": contador de " + token + " no coincide con sus entradas declaradas " + label);
      for (let entry = 0; entry < count; entry++) {
        const offset = entry * spec.width;
        const first = hexValue(entries[offset]);
        assert(first && first.bytes >= 1 && first.bytes <= 4,
          profile + ": código hexadecimal debe contener entre 1 y 4 bytes en " + token + " " + label);
        if (token === "begincodespacerange" || token === "begincidrange") {
          const last = hexValue(entries[offset + 1]);
          assert(last && last.bytes === first.bytes && first.value <= last.value,
            profile + ": rango hexadecimal inválido o de longitudes distintas en " + token + " " + label);
          if (token === "begincodespacerange") {
            codeSpaces.push({ bytes: first.bytes, start: first.value, end: last.value });
          } else {
            const cid = integer(entries[offset + 2]);
            assert(cid !== null && cid + Number(last.value - first.value) <= 65535,
              profile + ": destino CID fuera de rango en begincidrange " + label);
            mappedRanges.push({ bytes: first.bytes, start: first.value, end: last.value });
          }
        }
        if (token === "begincidchar") {
          const cid = integer(entries[offset + 1]);
          assert(cid !== null && cid <= 65535,
            profile + ": CID fuera de rango en begincidchar " + label);
          mappedRanges.push({ bytes: first.bytes, start: first.value, end: first.value });
        }
      }
      index = endIndex;
      continue;
    }
    assert(!blockEnds.has(token),
      profile + ": bloque CMap cerrado fuera de orden (" + token + ") " + label);
  }
  assert(cmapDepth === 0 && cmapStarts === 1 && cmapEnds === 1,
    profile + ": el programa debe contener exactamente un par begincmap/endcmap " + label);
  // Encoding CMaps must define their input code space locally or inherit it.
  const inheritsCodeSpace = tokens.includes("usecmap") ||
    Object.prototype.hasOwnProperty.call(dictionary, "/UseCMap");
  assert(codeSpaces.length > 0 || inheritsCodeSpace,
    profile + ": CMap Encoding sin codespace: declare begincodespacerange o herede un CMap base mediante usecmap//UseCMap " + label);
  const orderedCodeSpaces = codeSpaces.slice().sort((a, b) =>
    a.bytes - b.bytes || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  for (let index = 1; index < orderedCodeSpaces.length; index++) {
    const previous = orderedCodeSpaces[index - 1];
    const current = orderedCodeSpaces[index];
    assert(previous.bytes !== current.bytes || previous.end < current.start,
      profile + ": rangos codespace solapados " + label);
  }
  if (mappedRanges.length) {
    assert(codeSpaces.length > 0,
      profile + ": CMap con mappings CID debe declarar al menos un codespace " + label);
    for (const mapping of mappedRanges) {
      assert(codeSpaces.some((space) => space.bytes === mapping.bytes &&
        mapping.start >= space.start && mapping.end <= space.end),
      profile + ": mapping CID fuera de todos los rangos codespace declarados " + label);
    }
    const orderedMappings = mappedRanges.slice().sort((a, b) =>
      a.bytes - b.bytes || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    for (let index = 1; index < orderedMappings.length; index++) {
      const previous = orderedMappings[index - 1];
      const current = orderedMappings[index];
      assert(previous.bytes !== current.bytes || previous.end < current.start,
        profile + ": rangos de códigos CID solapados " + label);
    }
  }

  const useCMapIndex = tokens.indexOf("usecmap");
  if (useCMapIndex >= 0) {
    assert(Object.prototype.hasOwnProperty.call(dictionary, "/UseCMap"),
      profile + ": el programa CMap usa usecmap pero falta /UseCMap en su diccionario " + label);
    const operand = tokens[useCMapIndex - 1];
    assert(typeof operand === "string" && operand.startsWith("/") &&
      operand.slice(1) === String(dictionary["/UseCMap"]).replace(/^\//, ""),
      profile + ": el operando usecmap no coincide con /UseCMap " + label);
  }
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index] === "usefont") {
      assert(index > 0 && tokens[index - 1] === "0",
        profile + ": usefont debe especificar el número de fuente 0 " + label);
    }
  }
}
function testEncodingCMapProgramValidation() {
  const valid = Buffer.from("/CIDInit /ProcSet findresource begin\nbegincmap\n1 begincodespacerange <00> <ff> endcodespacerange\nendcmap\n0 usefont\nend", "latin1");
  validateEncodingCMapProgram(valid, {}, "pdfx-4", "programa válido");
  validateEncodingCMapProgram(Buffer.from(
    "begincmap 1 begincodespacerange <00> <ff> endcodespacerange 1 begincidchar <01> 1 endcidchar endcmap", "latin1"),
    {}, "pdfx-4", "bloques CMap balanceados");
  validateEncodingCMapProgram(Buffer.from("begincmap\n1 begincodespacerange <00> <ff> endcodespacerange\n% beginbfchar\n( beginbfchar ) pop\nendcmap", "latin1"),
    {}, "pdfx-4", "operadores dentro de comentario/cadena");
  const invalid = [
    [Buffer.from("beginbfchar\nendbfchar", "latin1"), "beginbfchar"],
    [Buffer.from("begincmap 1 begincodespacerange <00> <ff> endcodespacerange endcmap 1 usefont", "latin1"), "usefont debe especificar"],
    [Buffer.from("begincmap /Base-H usecmap endcmap", "latin1"), "usa usecmap pero falta /UseCMap"],
    [Buffer.from("beginusematrix", "latin1"), "beginusematrix"],
    [Buffer.from("begincmap 1 begincidchar <01> 1 endcmap endcidchar", "latin1"), "contador de begincidchar no coincide"],
    [Buffer.from("begincmap 1 begincodespacerange <00> <ff> endcmap", "latin1"), "sin cierre correspondiente"],
    [Buffer.from("begincmap endcidrange endcmap", "latin1"), "cerrado fuera de orden"],
    [Buffer.from("begincmap 2 begincodespacerange <00> <ff> endcodespacerange endcmap", "latin1"), "contador de begincodespacerange no coincide"],
    [Buffer.from("begincmap 1 begincodespacerange <0000> <ff> endcodespacerange endcmap", "latin1"), "rango hexadecimal inválido"],
    [Buffer.from("begincmap 2 begincodespacerange <00> <7f> <70> <ff> endcodespacerange endcmap", "latin1"), "rangos codespace solapados"],
    [Buffer.from("begincmap 1 begincodespacerange <0000000000> <00000000ff> endcodespacerange endcmap", "latin1"), "entre 1 y 4 bytes"],
    [Buffer.from("begincmap 1 begincidchar <01> 65536 endcidchar endcmap", "latin1"), "CID fuera de rango"],
    [Buffer.from("begincmap 1 begincodespacerange <00> <7f> endcodespacerange 1 begincidchar <80> 1 endcidchar endcmap", "latin1"), "mapping CID fuera de todos los rangos codespace"],
    [Buffer.from("begincmap 1 begincodespacerange <00> <ff> endcodespacerange 1 begincidchar <01> 1 endcidchar 1 begincidrange <01> <02> 3 endcidrange endcmap", "latin1"), "rangos de códigos CID solapados"],
    [Buffer.from("begincmap endcmap", "latin1"), "CMap Encoding sin codespace"],
    [Buffer.from("begincmap /Other-H usecmap endcmap", "latin1"), "operando usecmap no coincide", { "/UseCMap": "/Base-H" }],
  ];
  for (const [program, expected, dictionary = {}] of invalid) {
    let rejected = false;
    try { validateEncodingCMapProgram(program, dictionary, "pdfx-4", "programa inválido"); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw new Error("Fixture CMap esperaba " + JSON.stringify(expected) + " pero recibió: " + error.message);
    }
    assert(rejected, "PDF/X aceptó un programa CMap inválido: " + expected);
  }
  validateEncodingCMapProgram(Buffer.from("begincmap /Base-H usecmap endcmap", "latin1"),
    { "/UseCMap": "/Base-H" }, "pdfx-4", "usecmap declarado");
  validateEncodingCMapProgram(Buffer.from("begincmap endcmap", "latin1"),
    { "/UseCMap": "2 0 R" }, "pdfx-4", "codespace heredado por diccionario");
  process.stdout.write("PASS PDF/X: operadores prohibidos, usefont y correspondencia de usecmap en CMap Type0.\n");
}
testEncodingCMapProgramValidation();

function testEmbeddedCMapDictionaryValidation() {
  const cidSystemInfo = { "/Registry": "Adobe", "/Ordering": "Identity", "/Supplement": 0 };
  const cidFont = { "/CIDSystemInfo": cidSystemInfo };
  const objects = {
    "obj:1 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H", "/CIDSystemInfo": cidSystemInfo,
    } } },
    "obj:2 0 R": { stream: { dict: {
      "/Type": "/Wrong", "/CMapName": "/Example-H", "/CIDSystemInfo": cidSystemInfo,
    } } },
    "obj:3 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CIDSystemInfo": cidSystemInfo,
    } } },
    "obj:4 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H",
      "/CIDSystemInfo": { "/Registry": "Adobe", "/Ordering": "Japan1", "/Supplement": 7 },
    } } },
    "obj:5 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H",
      "/CIDSystemInfo": { "/Registry": "Adobe", "/Ordering": "Identity" },
    } } },
    "obj:6 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H", "/CIDSystemInfo": cidSystemInfo,
      "/WMode": 1, "/UseCMap": "/Identity-H",
    } } },
    "obj:7 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Base-H", "/CIDSystemInfo": cidSystemInfo,
    } } },
    "obj:8 0 R": { value: "/Identity-H" },
    "obj:9 0 R": { stream: { dict: { "/Type": "/Wrong" } } },
    "obj:10 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H", "/CIDSystemInfo": cidSystemInfo, "/WMode": 2,
    } } },
    "obj:11 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H", "/CIDSystemInfo": cidSystemInfo, "/UseCMap": 42,
    } } },
    "obj:12 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H", "/CIDSystemInfo": cidSystemInfo, "/UseCMap": "9 0 R",
    } } },
    "obj:13 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Example-H", "/CIDSystemInfo": cidSystemInfo, "/UseCMap": "/Not-A-Predefined-CMap",
    } } },
    "obj:14 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Cycle-H", "/CIDSystemInfo": cidSystemInfo, "/UseCMap": "14 0 R",
    } } },
    "obj:15 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Broken-Base", "/CIDSystemInfo": cidSystemInfo,
    } } },
    "obj:16 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CIDSystemInfo": cidSystemInfo,
    } } },
    "obj:17 0 R": { stream: { dict: {
      "/Type": "/CMap", "/CMapName": "/Top-H", "/CIDSystemInfo": cidSystemInfo, "/UseCMap": "16 0 R",
    } } },
  };
  assertEmbeddedCMapDictionary("1 0 R", cidFont, objects, "pdfx-4", "CMap válido");
  assertEmbeddedCMapDictionary("6 0 R", cidFont, objects, "pdfx-4", "WMode y UseCMap válidos");
  assertEmbeddedCMapDictionary("6 0 R", cidFont, objects, "pdfx-4", "WMode 1 y UseCMap predefinido");
  objects["obj:6 0 R"].stream.dict["/UseCMap"] = "7 0 R";
  assertEmbeddedCMapDictionary("6 0 R", cidFont, objects, "pdfx-4", "UseCMap stream indirecto");
  objects["obj:6 0 R"].stream.dict["/UseCMap"] = "15 0 R";
  assertEmbeddedCMapDictionary("6 0 R", cidFont, objects, "pdfx-4", "UseCMap stream base");
  objects["obj:6 0 R"].stream.dict["/UseCMap"] = "/Identity-H";
  objects["obj:6 0 R"].stream.dict["/UseCMap"] = "8 0 R";
  assertEmbeddedCMapDictionary("6 0 R", cidFont, objects, "pdfx-4", "UseCMap nombre indirecto");
  objects["obj:6 0 R"].stream.dict["/UseCMap"] = "/Identity-H";
  assertEmbeddedCMapDictionary("/Identity-H", cidFont, objects, "pdfx-4", "CMap predefinido");
  const invalid = [
    ["2 0 R", "stream Encoding debe declarar /Type /CMap"],
    ["3 0 R", "stream Encoding debe declarar /CMapName"],
    ["4 0 R", "deben compartir Registry y Ordering"],
    ["5 0 R", "CMap stream requiere CIDSystemInfo válido"],
    ["10 0 R", "WMode de CMap debe ser el entero 0"],
    ["11 0 R", "UseCMap debe ser un nombre CMap"],
    ["12 0 R", "stream Encoding debe declarar /Type /CMap"],
    ["13 0 R", "UseCMap debe ser un nombre CMap"],
    ["14 0 R", "ciclo detectado en la cadena UseCMap"],
    ["17 0 R", "stream Encoding debe declarar /CMapName de tipo nombre"],
  ];
  for (const [encoding, expected] of invalid) {
    let rejected = false;
    try { assertEmbeddedCMapDictionary(encoding, cidFont, objects, "pdfx-4", "fixture inválido"); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó un CMap incrustado defectuoso: " + encoding);
  }
  process.stdout.write("PASS PDF/X: diccionario CMap incrustado y compatibilidad CIDSystemInfo.\\n");
}
testEmbeddedCMapDictionaryValidation();

function testType0EncodingValidation() {
  const objects = {
    "obj:1 0 R": { stream: { dict: { "/Type": "/CMap" } } },
    "obj:2 0 R": { value: { "/Type": "/NotAStream" } },
    "obj:3 0 R": { value: "/Identity-H" },
  };
  assertType0Encoding("/Identity-H", objects, "pdfx-4", "CMap predefinido directo");
  assertType0Encoding("/90ms-RKSJ-H", objects, "pdfx-4", "CMap CJK predefinido");
  assertType0Encoding("/UniJIS-UTF16-V", objects, "pdfx-4", "CMap Unicode vertical");
  assertType0Encoding("3 0 R", objects, "pdfx-4", "CMap predefinido indirecto");
  assertType0Encoding("1 0 R", objects, "pdfx-4", "CMap incrustado");
  for (const encoding of [undefined, null, "Identity-H", "/Not-A-Predefined-CMap", "/Identity-H extra", [], {}, "2 0 R"]) {
    let rejected = false;
    try { assertType0Encoding(encoding, objects, "pdfx-4", "fixture inválido"); }
    catch (error) {
      rejected = String(error).includes("Encoding de fuente Type0 debe ser un nombre CMap (directo o indirecto) o un stream CMap");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó Encoding Type0 inválido: " + JSON.stringify(encoding));
  }
  process.stdout.write("PASS PDF/X: Encoding Type0 admite nombre CMap directo/indirecto o stream CMap.\\n");
}
testType0EncodingValidation();

function testFontProgramReferenceValidation() {
  const objects = {
    "obj:1 0 R": { stream: { dict: { "/Length": 64 } } },
    "obj:2 0 R": { stream: { dict: { "/Length": 64, "/Subtype": "/OpenType" } } },
    "obj:3 0 R": { stream: { dict: { "/Length": 64, "/Subtype": "/Wrong" } } },
    "obj:4 0 R": { value: {} },
    "obj:5 0 R": { stream: { dict: { "/Length": 64, "/Subtype": "/Type1C" } } },
  };
  assert(assertFontProgramReference({ "/FontFile": "1 0 R" }, objects, "pdfx-4", "FontFile válido") === "/FontFile",
    "FontFile válido no fue reconocido");
  assert(assertFontProgramReference({ "/FontFile2": "1 0 R" }, objects, "pdfx-4", "FontFile2 válido") === "/FontFile2",
    "FontFile2 válido no fue reconocido");
  assert(assertFontProgramReference({ "/FontFile3": "2 0 R" }, objects, "pdfx-4", "OpenType válido") === "/FontFile3",
    "FontFile3 OpenType válido no fue reconocido");
  assert(assertFontProgramReference({ "/FontFile3": "5 0 R" }, objects, "pdfx-4", "Type1C válido") === "/FontFile3",
    "FontFile3 Type1C válido no fue reconocido");
  const invalid = [
    [{}, "exactamente una entrada"],
    [{ "/FontFile": "1 0 R", "/FontFile2": "1 0 R" }, "exactamente una entrada"],
    [{ "/FontFile": "4 0 R" }, "stream indirecto"],
    [{ "/FontFile3": "3 0 R" }, "requiere /Subtype"],
    [{ "/FontFile": "5 0 R" }, "/Subtype solo se admite"],
  ];
  for (const [descriptor, expected] of invalid) {
    let rejected = false;
    try { assertFontProgramReference(descriptor, objects, "pdfx-4", "fixture inválido"); }
    catch (error) { rejected = String(error).includes(expected); if (!rejected) throw error; }
    assert(rejected, "PDF/X aceptó un FontDescriptor defectuoso: " + expected);
  }
  process.stdout.write("PASS PDF/X: unicidad y tipo de streams FontFile/FontFile2/FontFile3.\\n");
}
testFontProgramReferenceValidation();

function testFontDescriptorTypeValidation() {
  assertFontDescriptorType({ "/Type": "/FontDescriptor" }, "pdfx-4", "descriptor válido");
  for (const descriptor of [null, [], {}, { "/Type": "/Font" }, { "/Type": "FontDescriptor" }]) {
    let rejected = false;
    try { assertFontDescriptorType(descriptor, "pdfx-4", "descriptor inválido"); }
    catch (error) {
      rejected = String(error).includes("FontDescriptor debe declarar /Type /FontDescriptor");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó un FontDescriptor con tipo ausente o incorrecto: " + JSON.stringify(descriptor));
  }
  process.stdout.write("PASS PDF/X: tipo obligatorio del diccionario FontDescriptor para fuentes CID y no CID.\\n");
}
testFontDescriptorTypeValidation();

function testType0DescendantArrayValidation() {
  assertType0DescendantArray(["1 0 R"], "pdfx-4", "fixture válido");
  for (const descendants of [[], ["1 0 R", "2 0 R"], null, "1 0 R"]) {
    let rejected = false;
    try { assertType0DescendantArray(descendants, "pdfx-4", "fixture inválido"); }
    catch (error) {
      rejected = String(error).includes("DescendantFonts debe ser un array con exactamente un CIDFont");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó cardinalidad inválida de DescendantFonts: " + JSON.stringify(descendants));
  }
  process.stdout.write("PASS PDF/X: DescendantFonts contiene exactamente un CIDFont.\\n");
}
testType0DescendantArrayValidation();

function testCidFontDescendantValidation() {
  const objects = {
    "obj:1 0 R": { value: { "/Type": "/FontDescriptor" } },
    "obj:2 0 R": { stream: { dict: { "/Length": 4 } } },
    "obj:3 0 R": { value: { "/Not": "/AStream" } },
    "obj:4 0 R": { value: "/Identity" },
    "obj:5 0 R": { value: { "/Type": "/NotFontDescriptor" } },
  };
  const valid = {
    "/Type": "/Font", "/Subtype": "/CIDFontType2", "/BaseFont": "/DejaVuSans",
    "/CIDSystemInfo": { "/Registry": "Adobe", "/Ordering": "Identity", "/Supplement": 0 },
    "/FontDescriptor": "1 0 R",
  };
  assertCidFontDescendant(valid, objects, "pdfx-4", "fixture CIDFontType2");
  assertCidFontDescendant({ ...valid, "/Subtype": "/CIDFontType0" }, objects, "pdfx-4", "fixture CIDFontType0");
  assertCidFontDescendant({ ...valid, "/CIDToGIDMap": "/Identity" }, objects, "pdfx-4", "CIDToGIDMap Identity");
  assertCidFontDescendant({ ...valid, "/CIDToGIDMap": "2 0 R" }, objects, "pdfx-4", "CIDToGIDMap stream");
  assertCidFontDescendant({ ...valid, "/CIDToGIDMap": "4 0 R" }, objects, "pdfx-4", "CIDToGIDMap Identity indirect");
  const invalid = [
    [{ ...valid, "/Subtype": "/Type1" }, "DescendantFonts debe contener CIDFontType0 o CIDFontType2"],
    [{ ...valid, "/Type": "/XObject" }, "CIDFont debe declarar /Type /Font"],
    [Object.fromEntries(Object.entries(valid).filter(([key]) => key !== "/BaseFont")), "CIDFont debe declarar un /BaseFont"],
    [Object.fromEntries(Object.entries(valid).filter(([key]) => key !== "/CIDSystemInfo")), "CIDFont requiere CIDSystemInfo"],
    [{ ...valid, "/CIDSystemInfo": { "/Registry": "Adobe", "/Ordering": "Identity" } }, "CIDFont requiere CIDSystemInfo"],
    [{ ...valid, "/CIDSystemInfo": { "/Registry": "Adobe", "/Ordering": "Identity", "/Supplement": -1 } }, "CIDFont requiere CIDSystemInfo"],
    [{ ...valid, "/FontDescriptor": { "/Type": "/FontDescriptor" } }, "FontDescriptor de CIDFont debe ser un diccionario indirecto"],
    [{ ...valid, "/FontDescriptor": "5 0 R" }, "debe declarar /Type /FontDescriptor"],
    [{ ...valid, "/Subtype": "/CIDFontType0", "/CIDToGIDMap": "/Identity" }, "CIDToGIDMap solo está permitido en CIDFontType2"],
    [{ ...valid, "/CIDToGIDMap": "/NotIdentity" }, "CIDToGIDMap debe ser /Identity o un stream indirecto"],
    [{ ...valid, "/CIDToGIDMap": "3 0 R" }, "CIDToGIDMap debe ser /Identity o un stream indirecto"],
  ];
  for (const [font, expected] of invalid) {
    let rejected = false;
    try { assertCidFontDescendant(font, objects, "pdfx-4", "fixture inválido"); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó CIDFont defectuoso: " + expected);
  }
  process.stdout.write("PASS PDF/X: campos obligatorios y CIDSystemInfo de fuentes descendientes Type0.\\n");
}
testCidFontDescendantValidation();
function assertResourcesFontsEmbedded(resources, objects, profile, pageIndex, visited = new Set(), context = "página", readStream = null) {
  assert(resources && typeof resources === "object" && !Array.isArray(resources), profile + ": Resources debe ser un diccionario PDF en " + context + " " + (pageIndex + 1));
  if (visited.has(resources)) return;
  visited.add(resources);
  const fonts = dereference(resources["/Font"], objects, profile, "Font resources " + context + " " + (pageIndex + 1));
  if (fonts !== undefined && fonts !== null) {
    assert(typeof fonts === "object" && !Array.isArray(fonts), profile + ": diccionario Font inválido: debe ser un diccionario PDF en " + context + " " + (pageIndex + 1));
    for (const [resourceName, fontReference] of Object.entries(fonts)) {
      const font = dereference(fontReference, objects, profile, "fuente " + resourceName);
      assert(font && typeof font === "object", profile + ": recurso de fuente ilegible " + resourceName + " en " + context + " " + (pageIndex + 1));
      let fontPrograms = [font];
      if (font["/Subtype"] === "/Type0") {
        assertType0Encoding(font["/Encoding"], objects, profile,
          resourceName + " en " + context + " " + (pageIndex + 1));
        const descendants = dereference(font["/DescendantFonts"], objects, profile, "DescendantFonts " + resourceName);
        assertType0DescendantArray(descendants, profile,
          resourceName + " en " + context + " " + (pageIndex + 1));
        fontPrograms = descendants.map((item) => dereference(item, objects, profile, "fuente descendiente " + resourceName));
        for (const descendant of fontPrograms) {
          assertCidFontDescendant(descendant, objects, profile, resourceName + " en " + context + " " + (pageIndex + 1));
          assertEmbeddedCMapDictionary(font["/Encoding"], descendant, objects, profile,
            resourceName + " en " + context + " " + (pageIndex + 1), new Set(), readStream);
        }
      }
      for (const programFont of fontPrograms) {
        assert(programFont && typeof programFont === "object",
          profile + ": fuente descendiente ilegible " + resourceName + " en " + context + " " + (pageIndex + 1));
        if (programFont["/Subtype"] === "/Type3") {
          const charProcs = dereference(programFont["/CharProcs"], objects, profile, "CharProcs " + resourceName);
          assert(charProcs && typeof charProcs === "object" && Object.keys(charProcs).length > 0,
            profile + ": fuente Type3 sin CharProcs " + resourceName + " en " + context + " " + (pageIndex + 1));
          for (const [glyphName, glyphRef] of Object.entries(charProcs)) {
            assertFontProgramStream(glyphRef, objects, profile,
              "CharProc " + glyphName + " en " + context + " " + (pageIndex + 1), true);
          }
          continue;
        }
        const descriptor = dereference(programFont["/FontDescriptor"], objects, profile, "FontDescriptor " + resourceName);
        assert(descriptor && typeof descriptor === "object",
          profile + ": fuente no incrustada " + resourceName + " en " + context + " " + (pageIndex + 1));
        assertFontDescriptorType(descriptor, profile,
          resourceName + " en " + context + " " + (pageIndex + 1));
        const programKey = assertFontProgramReference(descriptor, objects, profile,
          resourceName + " en " + context + " " + (pageIndex + 1));
        assertFontProgramStream(descriptor[programKey], objects, profile,
          programKey + " " + resourceName + " en " + context + " " + (pageIndex + 1));
      }
    }
  }

  // Text can also be painted inside Form XObjects and tiling patterns. Their
  // resource dictionaries are independent from the page's resource dictionary.
  const xobjects = resourceDictionary(resources, "/XObject", objects, profile, context);
  if (xobjects && typeof xobjects === "object") {
    for (const [name, reference] of Object.entries(xobjects)) {
      const form = dereference(reference, objects, profile, "XObject " + name);
      if (form?.["/Subtype"] === "/Form" && form["/Resources"]) {
        const nested = dereference(form["/Resources"], objects, profile, "Form Resources " + name);
        assertResourcesFontsEmbedded(nested, objects, profile, pageIndex, visited, context + "/Form " + name, readStream);
      }
    }
  }
  const patterns = resourceDictionary(resources, "/Pattern", objects, profile, context);
  if (patterns && typeof patterns === "object") {
    for (const [name, reference] of Object.entries(patterns)) {
      const pattern = dereference(reference, objects, profile, "Pattern " + name);
      if (pattern?.["/PatternType"] === 1 && pattern["/Resources"]) {
        const nested = dereference(pattern["/Resources"], objects, profile, "Pattern Resources " + name);
        assertResourcesFontsEmbedded(nested, objects, profile, pageIndex, visited, context + "/Pattern " + name, readStream);
      }
    }
  }
  const states = dereference(resources["/ExtGState"], objects, profile, "ExtGState resources " + context);
  if (states && typeof states === "object") {
    for (const [name, reference] of Object.entries(states)) {
      const state = dereference(reference, objects, profile, "ExtGState " + name);
      const mask = dereference(state?.["/SMask"], objects, profile, "SMask " + name);
      const group = dereference(mask?.["/G"], objects, profile, "SMask group " + name);
      if (group?.["/Resources"]) {
        const nested = dereference(group["/Resources"], objects, profile, "SMask group Resources " + name);
        assertResourcesFontsEmbedded(nested, objects, profile, pageIndex, visited, context + "/SMask " + name, readStream);
      }
    }
  }
}

// PDF content streams can contain arbitrary text, comments, hexadecimal strings,
// and binary inline-image payloads. Those bytes are not operators: mask strings
// and comments before looking for executable color operators to avoid false hits.
function maskPdfStringsAndComments(content) {
  const output = [];
  for (let i = 0; i < content.length;) {
    const char = content[i];
    if (char === "%") {
      while (i < content.length && content[i] !== "\n" && content[i] !== "\r") {
        output.push(" ");
        i++;
      }
      continue;
    }
    if (char === "(") {
      let depth = 1;
      output.push(" ");
      i++;
      while (i < content.length && depth > 0) {
        const current = content[i++];
        output.push(" ");
        if (current === "\\") {
          if (i < content.length) { output.push(" "); i++; }
        } else if (current === "(") {
          depth++;
        } else if (current === ")") {
          depth--;
        }
      }
      continue;
    }
    if (char === "<" && content[i + 1] !== "<") {
      output.push(" ", " ");
      i++;
      while (i < content.length && content[i] !== ">") { output.push(" "); i++; }
      if (i < content.length) { output.push(" "); i++; }
      continue;
    }
    output.push(char);
    i++;
  }
  return output.join("");
}

function assertNoUnmanagedDeviceRgbPainting(content, profile, context) {
  const executable = maskPdfStringsAndComments(content);
  const inlineImageDictionaries = [];
  const withoutInlineImageData = executable.replace(/\bBI\b([\s\S]*?)\bID\b([\s\S]*?)\bEI\b/g,
    (_whole, dictionary) => {
      inlineImageDictionaries.push(dictionary);
      return " ";
    });
  // Some malformed streams omit EI; still inspect the available image dictionary.
  for (const match of withoutInlineImageData.matchAll(/\bBI\b([\s\S]*?)\bID\b/g)) {
    inlineImageDictionaries.push(match[1]);
  }
  const rgbOperator = /(?:^|\s)(?:rg|RG)(?=\s|$)/.exec(withoutInlineImageData);
  assert(!rgbOperator,
    profile + ": operador de color RGB no permitido en " + context +
    (rgbOperator ? " (token " + JSON.stringify(rgbOperator[0].trim()) +
      "; contexto " + JSON.stringify(withoutInlineImageData.slice(Math.max(0, rgbOperator.index - 100), rgbOperator.index + 100)) + ")" : ""));
  assert(!/\/DeviceRGB\s+(?:cs|CS)\b/.test(withoutInlineImageData),
    profile + ": DeviceRGB directo no permitido con OutputIntent CMYK en " + context);
  if (profile === "pdfx-1a") {
    assert(!/\/CalRGB\s+(?:cs|CS)\b/.test(withoutInlineImageData),
      profile + ": CalRGB no permitido en " + context);
  }
  for (const dictionary of inlineImageDictionaries) {
    assert(!/\/(?:CS|ColorSpace)\s+\/(?:RGB|DeviceRGB)\b/.test(dictionary),
      profile + ": DeviceRGB en imagen inline no permitido con OutputIntent CMYK en " + context);
    if (profile === "pdfx-1a") {
      assert(!/\/(?:CS|ColorSpace)\s+\/CalRGB\b/.test(dictionary),
        profile + ": CalRGB en imagen inline no permitido en " + context);
    }
  }
}

function testPdfxDeviceRgbPaintingDetection() {
  for (const profile of ["pdfx-1a", "pdfx-3", "pdfx-4"]) {
    assertNoUnmanagedDeviceRgbPainting("BT (literal text rg RG) Tj ET", profile, "string literal");
    assertNoUnmanagedDeviceRgbPainting("% comment with rg operator\n0 g", profile, "comment");
    assertNoUnmanagedDeviceRgbPainting("BT <726720> Tj ET", profile, "hex string");
    for (const [content, label] of [
      ["1 0 0 rg", "DeviceRGB fill"],
      ["1 0 0 RG", "DeviceRGB stroke"],
      ["/DeviceRGB cs 1 0 0 sc", "DeviceRGB nonstroking"],
      ["BI /W 1 /H 1 /CS /RGB /BPC 8 ID x EI", "inline DeviceRGB image"],
      ["BI /W 1 /H 1 /ColorSpace /DeviceRGB /BPC 8 ID x EI", "inline DeviceRGB image"],
    ]) {
      let rejected = false;
      try { assertNoUnmanagedDeviceRgbPainting(content, profile, "fixture " + label); }
      catch (error) {
        rejected = String(error).includes("no permitido");
        if (!rejected) throw error;
      }
      assert(rejected, profile + " aceptó " + label + " con OutputIntent CMYK");
    }
  }
  assertNoUnmanagedDeviceRgbPainting("/CalRGB CS 1 0 0 SC", "pdfx-3", "CalRGB permitido PDF/X-3");
  assertNoUnmanagedDeviceRgbPainting("/CalRGB CS 1 0 0 SC", "pdfx-4", "CalRGB permitido PDF/X-4");
  let calRgbRejected = false;
  try { assertNoUnmanagedDeviceRgbPainting("/CalRGB CS 1 0 0 SC", "pdfx-1a", "CalRGB prohibido PDF/X-1a"); }
  catch (error) { calRgbRejected = String(error).includes("CalRGB no permitido"); if (!calRgbRejected) throw error; }
  assert(calRgbRejected, "PDF/X-1a aceptó CalRGB");
  process.stdout.write("PASS PDF/X-1a/3/4: DeviceRGB directo rechazado con OutputIntent CMYK; CalRGB solo en X-3/X-4.\\n");
}
testPdfxDeviceRgbPaintingDetection();

function validateSampledFunctionStream(dictionary, programBytes, profile, label) {
  assert(Buffer.isBuffer(programBytes),
    profile + ": no se pudo leer el stream muestreado FunctionType 0 en " + label);
  const sizes = dictionary["/Size"];
  const range = dictionary["/Range"];
  const bits = dictionary["/BitsPerSample"];
  const outputComponents = Array.isArray(range) ? range.length / 2 : 0;
  let samples = outputComponents;
  for (const dimension of sizes) {
    samples *= dimension;
    assert(Number.isSafeInteger(samples) && samples <= 64 * 1024 * 1024 * 8 / bits,
      profile + ": FunctionType 0 excede el límite de 64 MiB de muestras en " + label);
  }
  const expectedBytes = Math.ceil(samples * bits / 8);
  assert(programBytes.length >= expectedBytes,
    profile + ": stream FunctionType 0 truncado en " + label +
    " (esperados al menos " + expectedBytes + " bytes, recibidos " + programBytes.length + ")");
}

function validateCalculatorFunctionProgram(program, profile, label, inputCount, outputCount) {
  assert(typeof program === "string" && Buffer.byteLength(program, "latin1") <= 1024 * 1024,
    profile + ": programa FunctionType 4 ausente o supera 1 MiB en " + label);
  const tokens = program.match(/%[^\r\n]*|[{}]|[^\s{}%]+/g) ?? [];
  assert(tokens.length <= 100000,
    profile + ": FunctionType 4 supera el límite de 100000 tokens en " + label);
  const operators = new Set([
    "abs", "add", "and", "atan", "bitshift", "ceiling", "copy", "cos", "cvi", "cvr", "div",
    "dup", "eq", "exch", "exp", "false", "floor", "ge", "gt", "idiv", "if",
    "ifelse", "index", "le", "ln", "log", "lt", "mod", "mul", "ne", "neg",
    "not", "or", "pop", "roll", "round", "sin", "sqrt", "sub", "true",
    "truncate", "xor"
  ]);
  let depth = 0;
  let maximumDepth = 0;
  for (const token of tokens) {
    if (token.startsWith("%")) continue;
    if (token === "{") {
      depth++;
      maximumDepth = Math.max(maximumDepth, depth);
      assert(maximumDepth <= 64,
        profile + ": anidamiento de procedimientos FunctionType 4 excede 64 niveles en " + label);
      continue;
    }
    if (token === "}") {
      depth--;
      assert(depth >= 0, profile + ": llave de cierre inesperada en FunctionType 4 " + label);
      continue;
    }
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)) {
      assert(Number.isFinite(Number(token)),
        profile + ": literal numérico no finito en FunctionType 4 (" + token + ") en " + label);
      continue;
    }
    if (token === "true" || token === "false") continue;
    assert(operators.has(token),
      profile + ": operador o token no permitido en FunctionType 4 (" + token + ") en " + label);
  }
  assert(depth === 0, profile + ": procedimiento sin cerrar en FunctionType 4 " + label);
  assert(Number.isInteger(inputCount) && inputCount > 0 &&
    Number.isInteger(outputCount) && outputCount > 0,
  profile + ": aridad Domain/Range inválida para FunctionType 4 en " + label);

  // Static stack-depth verification; this is not a PostScript execution engine.
  let cursor = 0;
  function parseProcedure(nested = false) {
    const result = [];
    while (cursor < tokens.length) {
      const token = tokens[cursor++];
      if (token.startsWith("%")) continue;
      if (token === "}") {
        assert(nested, profile + ": llave de cierre inesperada en FunctionType 4 " + label);
        return result;
      }
      if (token === "{") {
        result.push({ procedure: parseProcedure(true) });
      } else if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)) {
        result.push(Number(token));
      } else if (token === "true" || token === "false") {
        result.push(token === "true");
      } else {
        result.push(token);
      }
    }
    assert(!nested, profile + ": procedimiento sin cerrar en FunctionType 4 " + label);
    return result;
  }
  const parsed = parseProcedure();
  assert(parsed.length === 1 && parsed[0]?.procedure,
    profile + ": FunctionType 4 debe contener un único procedimiento delimitado por llaves en " + label);
  // PDF 32000-1 defines a calculator function as one PostScript procedure.
  // Execute its body; treating the outer procedure as a nested operand leaves
  // the original inputs plus one procedure object on the stack and miscounts
  // the output arity (notably for valid DeviceN transforms).
  const nodes = parsed[0].procedure;
  const unknown = Object.freeze({ unknown: true });
  const requireOperands = (stack, count, operator) => assert(stack.length >= count,
    profile + ": pila insuficiente en FunctionType 4 (" + operator + " requiere " +
    count + " operandos, disponibles " + stack.length + ") en " + label);
  const execute = (instructions, initial, recursion = 0) => {
    assert(recursion <= 64, profile + ": anidamiento de ejecución FunctionType 4 excede 64 en " + label);
    const stack = initial.slice();
    for (const instruction of instructions) {
      if (instruction && typeof instruction === "object" &&
          Object.prototype.hasOwnProperty.call(instruction, "procedure")) {
        stack.push(instruction);
        continue;
      }
      if (typeof instruction === "number" || typeof instruction === "boolean") {
        stack.push(instruction);
        continue;
      }
      const op = instruction;
      if (op === "dup") {
        requireOperands(stack, 1, op); stack.push(stack[stack.length - 1]); continue;
      }
      if (op === "exch") {
        requireOperands(stack, 2, op);
        [stack[stack.length - 1], stack[stack.length - 2]] =
          [stack[stack.length - 2], stack[stack.length - 1]];
        continue;
      }
      if (op === "pop") { requireOperands(stack, 1, op); stack.pop(); continue; }
      if (op === "copy" || op === "index") {
        requireOperands(stack, 1, op);
        const count = stack.pop();
        if (count === unknown && op === "copy") return null;
        if (count === unknown && op === "index") {
          requireOperands(stack, 1, op);
          stack.push(unknown);
          continue;
        }
        assert(Number.isInteger(count) && count >= 0,
          profile + ": " + op + " requiere un entero no negativo conocido en " + label);
        if (op === "copy") {
          requireOperands(stack, count, op);
          stack.push(...stack.slice(stack.length - count));
        } else {
          requireOperands(stack, count + 1, op);
          stack.push(stack[stack.length - count - 1]);
        }
        continue;
      }
      if (op === "roll") {
        requireOperands(stack, 2, op);
        const shift = stack.pop(), count = stack.pop();
        if (count === unknown || shift === unknown) {
          if (count !== unknown) {
            assert(Number.isInteger(count) && count >= 0,
              profile + ": roll requiere cantidad entera no negativa en " + label);
            requireOperands(stack, count, op);
          }
          continue;
        }
        assert(Number.isInteger(count) && count >= 0 && Number.isInteger(shift),
          profile + ": roll requiere enteros conocidos en " + label);
        requireOperands(stack, count, op);
        if (count > 0) {
          const segment = stack.splice(stack.length - count, count);
          const offset = ((shift % count) + count) % count;
          stack.push(...segment.slice(count - offset), ...segment.slice(0, count - offset));
        }
        continue;
      }
      if (op === "if" || op === "ifelse") {
        requireOperands(stack, op === "if" ? 2 : 3, op);
        const falseProc = op === "ifelse" ? stack.pop() : null;
        const trueProc = stack.pop();
        const condition = stack.pop();
        assert(trueProc?.procedure && (op === "if" || falseProc?.procedure),
          profile + ": " + op + " requiere procedimiento(s) entre llaves en " + label);
        assert(typeof condition === "boolean" || condition === unknown,
          profile + ": " + op + " requiere condición booleana en " + label);
        if (condition === true) {
          const selected = execute(trueProc.procedure, stack, recursion + 1);
          if (selected === null) return null;
          stack.splice(0, stack.length, ...selected);
        } else if (condition === false && op === "if") {
          // A false if leaves the operand stack unchanged.
        } else if (condition === false) {
          const selected = execute(falseProc.procedure, stack, recursion + 1);
          if (selected === null) return null;
          stack.splice(0, stack.length, ...selected);
        } else {
          const whenTrue = execute(trueProc.procedure, stack, recursion + 1);
          if (whenTrue === null) return null;
          const whenFalse = op === "if"
            ? stack.slice()
            : execute(falseProc.procedure, stack, recursion + 1);
          if (whenFalse === null) return null;
          assert(whenTrue.length === whenFalse.length,
            profile + ": ramas " + op + " dejan pilas de distinta profundidad en " + label);
          stack.splice(0, stack.length, ...whenTrue.map((value, index) =>
            value === whenFalse[index] ? value : unknown));
        }
        continue;
      }
      const unary = new Set(["abs", "ceiling", "cos", "cvi", "cvr", "floor", "ln", "log",
        "neg", "not", "round", "sin", "sqrt", "truncate"]);
      const binary = new Set(["add", "and", "atan", "bitshift", "div", "eq", "exp", "ge",
        "gt", "idiv", "le", "lt", "mod", "mul", "ne", "or", "sub", "xor"]);
      if (unary.has(op)) { requireOperands(stack, 1, op); stack.pop(); stack.push(unknown); continue; }
      if (binary.has(op)) { requireOperands(stack, 2, op); stack.pop(); stack.pop(); stack.push(unknown); continue; }
      assert(false, profile + ": operador FunctionType 4 sin regla de pila (" + op + ") en " + label);
    }
    return stack;
  };
  const result = execute(nodes, new Array(inputCount).fill(unknown));
  if (result !== null) {
    assert(result.length === outputCount,
      profile + ": FunctionType 4 deja " + result.length + " valores en la pila; /Range exige " +
      outputCount + " en " + label);
  }
}

function assertSpotColorSpaceSyntax(value, objects, profile, label, seen = new Set(), readStream = null) {
  if (!Array.isArray(value) || seen.has(value)) return;
  seen.add(value);
  const kind = value[0];
  if (kind !== "/Separation" && kind !== "/DeviceN") return;
  const functionValue = (dictionary, key, description) =>
    dictionary[key] === undefined ? undefined
      : dereference(dictionary[key], objects, profile, description + " " + key);
  const outputArity = (functionDictionary, functionEntry = null, depth = 0) => {
    if (!functionDictionary || typeof functionDictionary !== "object" || depth > 8) return null;
    const functionType = functionValue(functionDictionary, "/FunctionType", "FunctionType");
    if (functionType === 0 || functionType === 4) {
      const outputRange = functionValue(functionDictionary, "/Range", "FunctionType output arity");
      return Array.isArray(outputRange) && outputRange.length > 0 && outputRange.length % 2 === 0
        ? outputRange.length / 2 : null;
    }
    if (functionType === 2) {
      const first = functionValue(functionDictionary, "/C0", "FunctionType C0") ?? [0];
      const last = functionValue(functionDictionary, "/C1", "FunctionType C1") ?? [1];
      return Array.isArray(first) && Array.isArray(last) && first.length > 0 && first.length === last.length
        ? first.length : null;
    }
    if (functionType === 3) {
      const outputRange = functionValue(functionDictionary, "/Range", "FunctionType output arity");
      if (Array.isArray(outputRange) && outputRange.length > 0 && outputRange.length % 2 === 0) {
        return outputRange.length / 2;
      }
      const children = functionValue(functionDictionary, "/Functions", "FunctionType 3 output arity");
      if (!Array.isArray(children) || children.length === 0) return null;
      const child = children[0];
      const childEntry = typeof child === "string"
        ? indirectEntry(child, objects, profile, "FunctionType 3 output arity") : null;
      const childDictionary = childEntry?.stream?.dict ?? childEntry?.value ?? child;
      return childDictionary && typeof childDictionary === "object"
        ? outputArity(childDictionary, childEntry, depth + 1) : null;
    }
    return null;
  };
  const functionDictionary = (reference, description, depth = 0, expectedInputs = null) => {
    assert(depth <= 8, profile + ": tint transform anidado excede profundidad permitida en " + label);
    const entry = indirectEntry(reference, objects, profile, description);
    const dictionary = entry?.stream?.dict ?? entry?.value ?? reference;
    assert(dictionary && typeof dictionary === "object" && !Array.isArray(dictionary),
      profile + ": tint transform ausente o ilegible en " + label);
    const getFunctionValue = (key) => functionValue(dictionary, key, description);
    const type = getFunctionValue("/FunctionType");
    assert(Number.isInteger(type) && [0, 2, 3, 4].includes(type),
      profile + ": tint transform de " + label + " no declara FunctionType PDF entero válido (0, 2, 3 o 4)");
    const domain = getFunctionValue("/Domain");
    assert(Array.isArray(domain) && domain.length >= 2 && domain.length % 2 === 0 &&
      domain.every(Number.isFinite) &&
      domain.every((value, index) => index % 2 !== 1 || value >= domain[index - 1]),
    profile + ": /Domain inválido en tint transform " + label);
    if (expectedInputs !== null) {
      assert(domain.length / 2 === expectedInputs,
        profile + ": tint transform requiere " + expectedInputs + " entradas pero /Domain declara " +
        (domain.length / 2) + " en " + label);
    }
    const range = getFunctionValue("/Range");
    const assertRange = () => assert(Array.isArray(range) && range.length >= 2 &&
      range.length % 2 === 0 && range.every(Number.isFinite) &&
      range.every((value, index) => index % 2 !== 1 || value >= range[index - 1]),
    profile + ": /Range inválido o ausente en tint transform " + label);
    if (range !== undefined) assertRange();
    if (type === 0) {
      assertRange();
      assert(entry?.stream && typeof entry.stream === "object",
        profile + ": FunctionType 0 requiere un stream muestreado en " + label);
      const size = getFunctionValue("/Size");
      assert(Array.isArray(size) && size.length === domain.length / 2 &&
        size.every((value) => Number.isInteger(value) && value > 0),
      profile + ": FunctionType 0 requiere /Size positivo por dimensión en " + label);
      const bitsPerSample = getFunctionValue("/BitsPerSample");
      assert([1, 2, 4, 8, 12, 16, 24, 32].includes(bitsPerSample),
        profile + ": FunctionType 0 requiere /BitsPerSample admitido en " + label);
      const order = getFunctionValue("/Order");
      if (order !== undefined) {
        assert([1, 3].includes(order),
          profile + ": FunctionType 0 /Order debe ser 1 o 3 en " + label);
      }
      const encode = getFunctionValue("/Encode");
      if (encode !== undefined) {
        assert(Array.isArray(encode) && encode.length === size.length * 2 && encode.every(Number.isFinite),
          profile + ": FunctionType 0 /Encode debe contener dos valores por dimensión en " + label);
      }
      const decode = getFunctionValue("/Decode");
      if (decode !== undefined) {
        assert(Array.isArray(decode) && decode.length === range.length && decode.every(Number.isFinite),
          profile + ": FunctionType 0 /Decode debe corresponder a /Range en " + label);
      }
      assert(typeof readStream === "function",
        profile + ": no se pudo leer el stream muestreado FunctionType 0 en " + label);
      validateSampledFunctionStream({ "/Size": size, "/Range": range, "/BitsPerSample": bitsPerSample },
        readStream(reference, description), profile, label);
    } else if (type === 2) {
      assert(domain.length === 2,
        profile + ": FunctionType 2 requiere un único intervalo /Domain en " + label);
      const exponent = getFunctionValue("/N");
      assert(typeof exponent === "number" && Number.isFinite(exponent),
        profile + ": FunctionType 2 requiere /N numérico finito en " + label);
      if (!Number.isInteger(exponent)) {
        assert(domain[0] >= 0,
          profile + ": FunctionType 2 con /N no entero requiere /Domain no negativo en " + label);
      }
      if (exponent < 0) {
        assert(domain[0] > 0 || domain[1] < 0,
          profile + ": FunctionType 2 con /N negativo requiere /Domain que excluya cero en " + label);
      }
      const c0 = getFunctionValue("/C0") ?? [0];
      const c1 = getFunctionValue("/C1") ?? [1];
      assert(Array.isArray(c0) && Array.isArray(c1) && c0.length > 0 &&
        c0.length === c1.length && c0.every(Number.isFinite) && c1.every(Number.isFinite),
      profile + ": FunctionType 2 requiere /C0 y /C1 finitos y de igual dimensión en " + label);
      if (range !== undefined) {
        assert(range.length / 2 === c0.length,
          profile + ": /Range de FunctionType 2 no coincide con la dimensión de salida de /C0 y /C1 en " + label);
      }
    } else if (type === 3) {
      assert(domain.length === 2,
        profile + ": FunctionType 3 requiere un único intervalo /Domain en " + label);
      const functions = getFunctionValue("/Functions");
      const bounds = getFunctionValue("/Bounds");
      const encode = getFunctionValue("/Encode");
      assert(Array.isArray(functions) && functions.length > 0 &&
        (functions.length === 1 || domain[0] < domain[1]) &&
        Array.isArray(bounds) && bounds.length === functions.length - 1 &&
        bounds.every(Number.isFinite) &&
        bounds.every((value, index) =>
          value >= domain[0] && value <= domain[1] &&
          (index === 0 || value > bounds[index - 1])),
      profile + ": FunctionType 3 requiere /Functions y /Bounds coherentes en " + label);
      assert(Array.isArray(encode) && encode.length === functions.length * 2 &&
        encode.every(Number.isFinite),
      profile + ": FunctionType 3 requiere dos valores /Encode por función en " + label);
      const childFunctions = functions.map((child, index) =>
        functionDictionary(child, description + " subfunción " + index, depth + 1, 1));
      const childArities = childFunctions.map((childDictionary, index) => {
        const childDomain = functionValue(childDictionary, "/Domain", description + " subfunción " + index);
        assert(Array.isArray(childDomain) && childDomain.length === 2,
          profile + ": cada subfunción FunctionType 3 debe tener un único intervalo /Domain en " + label +
          " (subfunción " + index + ")");
        const arity = outputArity(childDictionary);
        assert(Number.isInteger(arity) && arity > 0,
          profile + ": no se puede determinar la dimensión de salida de la subfunción " + index + " en " + label);
        return arity;
      });
      assert(childArities.every((arity) => arity === childArities[0]),
        profile + ": las subfunciones FunctionType 3 deben producir la misma cantidad de componentes en " + label);
      if (range !== undefined) {
        assert(range.length / 2 === childArities[0],
          profile + ": /Range de FunctionType 3 no coincide con la dimensión de salida de sus subfunciones en " + label);
      }
    } else if (type === 4) {
      assertRange();
      assert(entry?.stream && typeof entry.stream === "object",
        profile + ": FunctionType 4 requiere un stream de función calculadora en " + label);
      assert(typeof readStream === "function",
        profile + ": no se pudo leer el programa FunctionType 4 para validarlo en " + label);
      const calculatorProgram = readStream(reference, description);
      validateCalculatorFunctionProgram(Buffer.isBuffer(calculatorProgram)
        ? calculatorProgram.toString("latin1") : calculatorProgram, profile, label,
        domain.length / 2, range.length / 2);
    }
    return dictionary;
  };
  const alternateColorComponentCount = (colorSpace, objectTable, currentProfile, currentLabel, depth = 0) => {
    assert(depth <= 8, currentProfile + ": espacio alternativo anidado excede profundidad permitida en " + currentLabel);
    colorSpace = dereference(colorSpace, objectTable, currentProfile, "espacio alternativo " + currentLabel);
    if (typeof colorSpace === "string") {
      return ({ "/DeviceGray": 1, "/DeviceRGB": 3, "/DeviceCMYK": 4,
        "/CalGray": 1, "/CalRGB": 3, "/Lab": 3 })[colorSpace] ?? null;
    }
    if (!Array.isArray(colorSpace)) return null;
    switch (colorSpace[0]) {
      case "/CalGray": return 1;
      case "/CalRGB": case "/Lab": return 3;
      case "/Separation": return 1;
      case "/DeviceN":
        return Array.isArray(colorSpace[1]) && colorSpace[1].length > 0 ? colorSpace[1].length : null;
      case "/ICCBased": {
        const profileStream = dereference(colorSpace[1], objectTable, currentProfile, "ICC alternativo " + currentLabel);
        const components = Number(profileStream?.["/N"]);
        return Number.isInteger(components) && components >= 1 && components <= 15 ? components : null;
      }
      default: return null;
    }
  };
  if (kind === "/Separation") {
    assert(value.length === 4,
      profile + ": espacio Separation " + label + " debe contener nombre, alternativo y tint transform");
    assert(typeof value[1] === "string" && value[1].startsWith("/"),
      profile + ": Separation " + label + " tiene nombre de colorante inválido");
    assert(value[2] !== undefined && value[2] !== "/Pattern",
      profile + ": Separation " + label + " carece de espacio alternativo válido");
    const transform = functionDictionary(value[3], "tint transform Separation " + label, 0, 1);
    const outputComponents = alternateColorComponentCount(value[2], objects, profile, label);
    assert(outputComponents !== null && outputArity(transform) === outputComponents,
      profile + ": la dimensión de salida del tint transform Separation no coincide con su espacio alternativo en " + label);
    return;
  }
  assert(value.length === 4 || value.length === 5,
    profile + ": DeviceN " + label + " debe contener colorantes, alternativo, tint transform y atributos opcionales");
  const colorants = value[1];
  assert(Array.isArray(colorants) && colorants.length > 0 &&
    colorants.every((name) => typeof name === "string" && name.startsWith("/")),
  profile + ": DeviceN " + label + " debe declarar una lista no vacía de nombres de colorante");
  assert(new Set(colorants).size === colorants.length,
    profile + ": DeviceN " + label + " contiene nombres de colorante duplicados");
  assert(value[2] !== undefined && value[2] !== "/Pattern",
    profile + ": DeviceN " + label + " carece de espacio alternativo válido");
  const transform = functionDictionary(value[3], "tint transform DeviceN " + label, 0, colorants.length);
  const outputComponents = alternateColorComponentCount(value[2], objects, profile, label);
  assert(outputComponents !== null && outputArity(transform) === outputComponents,
    profile + ": la dimensión de salida del tint transform DeviceN no coincide con su espacio alternativo en " + label);
  if (value[4] !== undefined) {
    const attributes = dereference(value[4], objects, profile, "atributos DeviceN " + label);
    assert(attributes && typeof attributes === "object" && !Array.isArray(attributes),
      profile + ": atributos DeviceN " + label + " no forman un diccionario");
    if (attributes["/Subtype"] === "/NChannel") {
      assert(profile === "pdfx-4",
        profile + ": atributos DeviceN /NChannel requieren PDF/X-4 (PDF 1.6)");
    }
    const colorantsDictionary = dereference(attributes["/Colorants"], objects, profile, "DeviceN Colorants " + label);
    if (colorantsDictionary !== undefined) {
      assert(colorantsDictionary && typeof colorantsDictionary === "object" && !Array.isArray(colorantsDictionary),
        profile + ": DeviceN /Colorants debe ser un diccionario en " + label);
      for (const [name, separationReference] of Object.entries(colorantsDictionary)) {
        assert(colorants.includes(name),
          profile + ": DeviceN /Colorants declara " + name + " que no aparece en la lista de colorantes en " + label);
        const separation = dereference(separationReference, objects, profile,
          "DeviceN Colorants " + label + "/" + name);
        assertSpotColorSpaceSyntax(separation, objects, profile, label + "/Colorants" + name, seen, readStream);
        assert(Array.isArray(separation) && separation[0] === "/Separation",
          profile + ": DeviceN Colorants " + name + " debe ser un espacio Separation");
        assert(separation[1] === name,
          profile + ": DeviceN Colorants " + name + " no coincide con el nombre del colorante del espacio Separation");
      }
    }
    const process = dereference(attributes["/Process"], objects, profile, "DeviceN Process " + label);
    if (process !== undefined) {
      assert(process && typeof process === "object" && !Array.isArray(process),
        profile + ": DeviceN /Process debe ser un diccionario en " + label);
      const processNames = dereference(process["/Components"], objects, profile,
        "DeviceN Process Components " + label);
      assert(Array.isArray(processNames) && processNames.length > 0 &&
        processNames.every((name) => typeof name === "string" && name.startsWith("/")) &&
        new Set(processNames).size === processNames.length,
      profile + ": DeviceN /Process /Components debe ser una lista no vacía de nombres únicos en " + label);
      assert(processNames.every((name) => colorants.includes(name)),
        profile + ": DeviceN /Process /Components contiene un colorante ausente de la lista DeviceN en " + label);
      const processSpace = dereference(process["/ColorSpace"], objects, profile,
        "DeviceN Process ColorSpace " + label);
      const processComponents = alternateColorComponentCount(processSpace, objects, profile, label + "/Process");
      assert(processComponents === processNames.length,
        profile + ": DeviceN /Process /ColorSpace no coincide con la cantidad de /Components en " + label);
    }
    const mixingHints = dereference(attributes["/MixingHints"], objects, profile,
      "DeviceN MixingHints " + label);
    if (mixingHints !== undefined) {
      assert(mixingHints && typeof mixingHints === "object" && !Array.isArray(mixingHints),
        profile + ": DeviceN /MixingHints debe ser un diccionario en " + label);
      const printingOrder = dereference(mixingHints["/PrintingOrder"], objects, profile,
        "DeviceN PrintingOrder " + label);
      if (printingOrder !== undefined) {
        assert(Array.isArray(printingOrder) &&
          printingOrder.every((name) => typeof name === "string" && name.startsWith("/")) &&
          new Set(printingOrder).size === printingOrder.length,
        profile + ": DeviceN /MixingHints /PrintingOrder debe ser una lista de nombres únicos en " + label);
        assert(printingOrder.every((name) => colorants.includes(name)),
          profile + ": DeviceN /MixingHints /PrintingOrder contiene un colorante no declarado en " + label);
      }
      const solidities = dereference(mixingHints["/Solidities"], objects, profile,
        "DeviceN Solidities " + label);
      if (solidities !== undefined) {
        assert(solidities && typeof solidities === "object" && !Array.isArray(solidities),
          profile + ": DeviceN /MixingHints /Solidities debe ser un diccionario en " + label);
        for (const [name, solidity] of Object.entries(solidities)) {
          assert(colorants.includes(name),
            profile + ": DeviceN /MixingHints /Solidities declara un colorante no declarado " + name + " en " + label);
          assert(typeof solidity === "number" && Number.isFinite(solidity) && solidity >= 0 && solidity <= 1,
            profile + ": DeviceN /MixingHints /Solidities " + name + " debe estar entre 0 y 1 en " + label);
        }
      }
      const dotGain = dereference(mixingHints["/DotGain"], objects, profile,
        "DeviceN DotGain " + label);
      if (dotGain !== undefined) {
        assert(dotGain && typeof dotGain === "object" && !Array.isArray(dotGain),
          profile + ": DeviceN /MixingHints /DotGain debe ser un diccionario en " + label);
        for (const [name, functionReference] of Object.entries(dotGain)) {
          assert(colorants.includes(name),
            profile + ": DeviceN /MixingHints /DotGain declara un colorante no declarado " + name + " en " + label);
          const dotGainFunction = functionDictionary(functionReference,
            "DeviceN DotGain " + label + "/" + name, 0, 1);
          assert(outputArity(dotGainFunction) === 1,
            profile + ": DeviceN /MixingHints /DotGain debe producir un componente en " + label + "/" + name);
        }
      }
    }
  }
}

function assertOverprintState(state, profile, label) {
  assert(state && typeof state === "object" && !Array.isArray(state),
    profile + ": recurso ExtGState debe ser un diccionario PDF en " + label);
  for (const key of ["/OP", "/op"]) {
    if (state[key] !== undefined) {
      assert(typeof state[key] === "boolean",
        profile + ": " + key + " debe ser booleano en ExtGState " + label);
    }
  }
  if (state["/OPM"] !== undefined) {
    assert(typeof state["/OPM"] === "number" && Number.isInteger(state["/OPM"]) &&
      [0, 1].includes(state["/OPM"]),
      profile + ": /OPM debe ser un número entero 0 o 1 en ExtGState " + label);
  }
}

function testSpotColorAndOverprintValidation() {
  const objects = {
    "obj:10 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/C0": [0, 0, 0, 0], "/C1": [1, 0, 0, 0], "/N": 1 } },
  };
  assertSpotColorSpaceSyntax(["/Separation", "/PANTONE_123", "/DeviceCMYK", "10 0 R"], objects, "pdfx-1a", "spot fixture");
  assertSpotColorSpaceSyntax(["/DeviceN", ["/Cyan", "/PANTONE_123"], "/DeviceCMYK", "29 0 R"],
    { ...objects, "obj:29 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1, 0, 1],
      "/Range": [0, 1, 0, 1, 0, 1, 0, 1] } } } }, "pdfx-3", "DeviceN fixture", new Set(), () => "{ pop pop 0 0 0 0 }");
  for (const [value, expected, stream] of [
    [["/DeviceN", ["/Cyan", "/Magenta"], "/DeviceCMYK", "30 0 R"],
      "requiere 2 entradas", "dup"],
    [["/Separation", "/Spot", "/DeviceCMYK", "31 0 R"],
      "dimensión de salida", null],
  ]) {
    const invalidArityObjects = {
      "obj:30 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1],
        "/Range": [0, 1, 0, 1, 0, 1, 0, 1] } } },
      "obj:31 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1,
        "/C0": [0, 0, 0], "/C1": [1, 1, 1] } },
    };
    let rejected = false;
    try {
      assertSpotColorSpaceSyntax(value, invalidArityObjects, "pdfx-4", "invalid tint transform arity",
        new Set(), stream === null ? null : () => stream);
    } catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó tint transform con aridad incompatible: " + expected);
  }
  const validFunctionFixtures = {
    "obj:21 0 R": { stream: { dict: { "/FunctionType": 0, "/Domain": [0, 1], "/Range": [0, 1], "/Size": [4], "/BitsPerSample": 8 } } },
    "obj:22 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 1], "/Functions": ["23 0 R", "24 0 R"], "/Bounds": [0.5], "/Encode": [0, 1, 0, 1] } },
    "obj:23 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
    "obj:24 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
    "obj:25 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1], "/Range": [0, 1] } } },
    "obj:26 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 1], "/Functions": ["27 0 R", "28 0 R"], "/Bounds": [0.5], "/Encode": [0, 1, 0, 1], "/Range": [0, 1] } },
    "obj:27 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
    "obj:28 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
    "obj:29 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1, 0, 1], "/Range": [0, 1, 0, 1, 0, 1, 0, 1] } } },
    "obj:63 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1, 0, 1], "/Range": [0, 1] } } },
    "obj:64 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1, 0, 1, 0, 1, 0, 1], "/Range": [0, 1] } } },
    "obj:52 0 R": { value: { "/FunctionType": 2, "/Domain": [1, 2], "/N": -1 } },
    "obj:53 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 0.5 } },
    "obj:56 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 0 } },
    "obj:57 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 1], "/Functions": ["23 0 R", "24 0 R"], "/Bounds": [0], "/Encode": [0, 1, 0, 1] } },
    "obj:58 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 1], "/Functions": ["23 0 R", "24 0 R"], "/Bounds": [1], "/Encode": [0, 1, 0, 1] } },
  };
  assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", "21 0 R"],
    validFunctionFixtures, "pdfx-4", "valid FunctionType 0", new Set(),
    () => Buffer.from([0, 85, 170, 255]));
  for (const reference of ["22 0 R", "26 0 R"]) {
    assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", reference],
      validFunctionFixtures, "pdfx-4", "valid FunctionType " + reference);
  }
  assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", "25 0 R"],
    validFunctionFixtures, "pdfx-4", "valid FunctionType 4", new Set(),
    () => "{ 0.5 mul }");
  for (const reference of ["52 0 R", "53 0 R", "56 0 R", "57 0 R", "58 0 R"]) {
    assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", reference],
      validFunctionFixtures, "pdfx-4", "valid Type 2 exponent " + reference);
  }
  // Function dictionaries may legally store their array-valued entries indirectly.
  const indirectFunctionFixtures = {
    "obj:36 0 R": { value: { "/FunctionType": 2, "/Domain": "37 0 R", "/C0": "38 0 R", "/C1": "39 0 R", "/N": 1 } },
    "obj:37 0 R": { value: [0, 1] },
    "obj:38 0 R": { value: [0] },
    "obj:39 0 R": { value: [1] },
    "obj:40 0 R": { stream: { dict: {
      "/FunctionType": 0, "/Domain": "41 0 R", "/Range": "42 0 R",
      "/Size": "43 0 R", "/BitsPerSample": "46 0 R", "/Order": "47 0 R", "/Encode": "44 0 R", "/Decode": "45 0 R"
    } } },
    "obj:41 0 R": { value: [0, 1] },
    "obj:42 0 R": { value: [0, 1] },
    "obj:43 0 R": { value: [4] },
    "obj:44 0 R": { value: [0, 3] },
    "obj:45 0 R": { value: [0, 1] },
    "obj:46 0 R": { value: 8 },
    "obj:47 0 R": { value: 1 },
  };
  assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", "36 0 R"],
    indirectFunctionFixtures, "pdfx-4", "FunctionType 2 with indirect arrays");
  assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", "40 0 R"],
    indirectFunctionFixtures, "pdfx-4", "FunctionType 0 with indirect arrays", new Set(),
    () => Buffer.from([0, 85, 170, 255]));
  const singleFunctionStitchingFixture = {
    "obj:50 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 0],
      "/Functions": ["23 0 R"], "/Bounds": [], "/Encode": [0, 1], "/Range": [0, 0] } },
    "obj:23 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
  };
  assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", "50 0 R"],
    singleFunctionStitchingFixture, "pdfx-4", "single-function Type 3 and equal Domain/Range bounds");
  const invalidFunctions = {
    "obj:11 0 R": { value: { "/FunctionType": "2", "/Domain": [0, 1], "/N": 1 } },
    "obj:60 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": "1" } },

    "obj:13 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1, "/C0": [0, 0], "/C1": [1] } },
    "obj:14 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1, 1, 0], "/N": 1 } },
  };
  Object.assign(invalidFunctions, {
    "obj:61 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1], "/Range": [0, 1] } } },
    "obj:62 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1], "/Range": [0, 1] } } },
    "obj:15 0 R": { value: { "/FunctionType": 0, "/Domain": [0, 1], "/Range": [0, 1], "/Size": [4], "/BitsPerSample": 8 } },
    "obj:16 0 R": { stream: { dict: { "/FunctionType": 0, "/Domain": [0, 1], "/Range": [0, 1], "/BitsPerSample": 8 } } },
    "obj:34 0 R": { stream: { dict: { "/FunctionType": 0, "/Domain": [0, 1], "/Range": [0, 1], "/Size": [4], "/BitsPerSample": 8 } } },
    "obj:17 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 1], "/Functions": ["18 0 R", "19 0 R"], "/Bounds": [1.2], "/Encode": [0, 1, 0, 1] } },
    "obj:59 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 0], "/Functions": ["18 0 R", "19 0 R"], "/Bounds": [0], "/Encode": [0, 1, 0, 1] } },
    "obj:18 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
    "obj:19 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
    "obj:20 0 R": { value: { "/FunctionType": 4, "/Domain": [0, 1], "/Range": [0, 1] } },
    "obj:32 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1], "/Range": [0, 1] } } },
    "obj:33 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1], "/Range": [0, 1] } } },
    "obj:35 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1], "/Range": [0, 1] } } },
    "obj:48 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1, "/Range": [1, 0] } },
    "obj:51 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1, "/C0": [0], "/C1": [1], "/Range": [0, 1, 0, 1] } },
    "obj:54 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": -1 } },
    "obj:55 0 R": { value: { "/FunctionType": 2, "/Domain": [-1, 1], "/N": 0.5 } },
    "obj:49 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 1], "/Functions": ["23 0 R", "24 0 R"], "/Bounds": [0.5], "/Encode": [0, 1, 0, 1], "/Range": [1, 0] } },

    "obj:29 0 R": { value: { "/FunctionType": 3, "/Domain": [0, 1], "/Functions": ["30 0 R", "31 0 R"], "/Bounds": [0.5], "/Encode": [0, 1, 0, 1], "/Range": [0, 1, 0, 1, 0, 1, 0, 1] } },
    "obj:30 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1 } },
    "obj:31 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1, "/C0": [0, 0], "/C1": [1, 1] } },
  });
  for (const [reference, expected] of [
    ["11 0 R", "FunctionType PDF entero"],
    ["60 0 R", "FunctionType 2 requiere /N numérico finito"],
    ["54 0 R", "requiere /Domain que excluya cero"],
    ["55 0 R", "requiere /Domain no negativo"],
    ["13 0 R", "/C0 y /C1"],
    ["14 0 R", "/Domain inválido"],
    ["15 0 R", "FunctionType 0 requiere un stream"],
    ["16 0 R", "FunctionType 0 requiere /Size"],
    ["17 0 R", "FunctionType 3 requiere /Functions y /Bounds coherentes"],
    ["59 0 R", "FunctionType 3 requiere /Functions y /Bounds coherentes"],
    ["20 0 R", "FunctionType 4 requiere un stream"],
    ["48 0 R", "/Range inválido o ausente"],
    ["51 0 R", "/Range de FunctionType 2 no coincide"],
    ["49 0 R", "/Range inválido o ausente"],
    ["29 0 R", "misma cantidad de componentes"],
  ]) {
    let rejected = false;
    try {
      assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceCMYK", reference],
        invalidFunctions, "pdfx-4", "invalid function fixture");
    } catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó tint transform defectuoso (" + reference + "): " + expected);
  }
  let sampledRejected = false;
  try {
    assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceCMYK", "34 0 R"],
      invalidFunctions, "pdfx-4", "truncated sampled function", new Set(), () => Buffer.from([1, 2]));
  } catch (error) {
    sampledRejected = String(error).includes("truncado");
    if (!sampledRejected) throw error;
  }
  assert(sampledRejected, "PDF/X aceptó un stream FunctionType 0 truncado");
  for (const [reference, program, expected] of [
    ["32 0 R", "{ dup { 1 add", "sin cerrar"],
    ["33 0 R", "{ dup system 1 add }", "no permitido"],
    ["35 0 R", "{ 1e999 dup }", "literal numérico no finito"]
  ]) {
    let rejected = false;
    try {
      assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceCMYK", reference],
        invalidFunctions, "pdfx-4", "invalid calculator fixture", new Set(), () => program);
    } catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó programa FunctionType 4 inválido: " + expected);
  }
  for (const [reference, program, expected] of [
    ["61 0 R", "{ pop pop }", "pila insuficiente"],
    ["62 0 R", "{ dup }", "deja 2 valores"]
  ]) {
    let rejected = false;
    try {
      assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", reference],
        invalidFunctions, "pdfx-4", "calculator stack fixture", new Set(), () => program);
    } catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó FunctionType 4 con pila incorrecta: " + expected);
  }
  // Literal conditions execute only the selected branch; the other procedure is not run.
  assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", "25 0 R"],
    validFunctionFixtures, "pdfx-4", "constant false calculator branch", new Set(),
    () => "{ false { pop pop } if }");
  assertSpotColorSpaceSyntax(["/Separation", "/Spot", "/DeviceGray", "25 0 R"],
    validFunctionFixtures, "pdfx-4", "constant true ifelse branch", new Set(),
    () => "{ true { 0.5 mul } { pop pop } ifelse }");
  assertSpotColorSpaceSyntax(["/DeviceN", ["/A", "/B"], "/DeviceGray", "63 0 R"],
    validFunctionFixtures, "pdfx-4", "dynamic index operand", new Set(), () => "{ index pop }");
  assertSpotColorSpaceSyntax(["/DeviceN", ["/A", "/B", "/C", "/D"], "/DeviceGray", "64 0 R"],
    validFunctionFixtures, "pdfx-4", "dynamic roll operands", new Set(), () => "{ roll pop }");
  // A data-dependent copy has a runtime-dependent stack depth; do not claim a static arity proof.
  assertSpotColorSpaceSyntax(["/DeviceN", ["/A", "/B"], "/DeviceGray", "63 0 R"],
    validFunctionFixtures, "pdfx-4", "dynamic copy stack depth", new Set(), () => "{ copy }");
  for (const [value, expected] of [
    [["/Separation", "/Spot", "/DeviceCMYK"], "tint transform"],
    [["/DeviceN", ["/Cyan", "/Cyan"], "/DeviceCMYK", "10 0 R"], "duplicados"],
    [["/DeviceN", ["/Cyan"], "/DeviceCMYK", "10 0 R", { "/Subtype": "/NChannel" }], "PDF/X-4"],
  ]) {
    let rejected = false;
    try { assertSpotColorSpaceSyntax(value, objects, expected === "PDF/X-4" ? "pdfx-1a" : "pdfx-3", "negative fixture"); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó espacio Separation/DeviceN inválido: " + expected);
  }
  assertOverprintState({ "/OP": true, "/op": true, "/OPM": 1 }, "pdfx-1a", "valid");
  for (const invalid of [
    { "/ExtGState": [] },
    { "/ExtGState": "/NotADictionary" },
    { "/ExtGState": { "/GSbad": "/DeviceCMYK" } },
    { "/ExtGState": { "/GSbad": 42 } },
  ]) {
    let rejected = false;
    try { inspectPageTransparency(invalid, {}, "pdfx-1a", 0); }
    catch (error) {
      rejected = String(error).includes("/ExtGState debe ser un diccionario") ||
        String(error).includes("recurso ExtGState debe ser un diccionario");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó un recurso ExtGState que no es un diccionario PDF");
  }

  assert(!inspectPageTransparency({}, {}, "pdfx-1a", 0).hasSoftMask,
    "PDF/X no debe exigir un ExtGState /GSov cuando el documento no declara sobreimpresión");
  for (const state of [{ "/OP": 1 }, { "/op": "true" }, { "/OPM": 2 }, { "/OPM": "1" }]) {
    let rejected = false;
    try { assertOverprintState(state, "pdfx-1a", "invalid"); }
    catch (error) {
      rejected = String(error).includes("/OP") || String(error).includes("/op");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó un ExtGState con overprint inválido");
  }
  const deviceNObjects = {
    ...objects,
    "obj:32 0 R": { stream: { dict: { "/FunctionType": 4, "/Domain": [0, 1, 0, 1],
      "/Range": [0, 1, 0, 1, 0, 1, 0, 1] } } },
    "obj:33 0 R": { value: { "/FunctionType": 2, "/Domain": [0, 1], "/N": 1,
      "/C0": [0], "/C1": [1] } },
  };
  const validDeviceNAttributes = ["/DeviceN", ["/Cyan", "/SpotOrange"], "/DeviceCMYK", "32 0 R", {
    "/Colorants": { "/SpotOrange": ["/Separation", "/SpotOrange", "/DeviceCMYK", "10 0 R"] },
    "/Process": { "/Components": ["/Cyan"], "/ColorSpace": "/DeviceGray" },
    "/MixingHints": { "/PrintingOrder": ["/Cyan", "/SpotOrange"],
      "/Solidities": { "/Cyan": 1, "/SpotOrange": 0.65 },
      "/DotGain": { "/Cyan": "33 0 R" } },
  }];
  assertSpotColorSpaceSyntax(validDeviceNAttributes, deviceNObjects, "pdfx-4",
    "DeviceN attributes valid", new Set(), () => "{ pop pop 0 0 0 0 }");
  for (const [mixingHints, expected] of [
    [{ "/PrintingOrder": ["/Cyan", "/Unknown"] }, "PrintingOrder contiene un colorante no declarado"],
    [{ "/PrintingOrder": ["/Cyan", "/Cyan"] }, "PrintingOrder debe ser una lista de nombres únicos"],
    [{ "/Solidities": { "/SpotOrange": 1.2 } }, "debe estar entre 0 y 1"],
    [{ "/Solidities": { "/Unknown": 0.5 } }, "declara un colorante no declarado"],
    [{ "/DotGain": { "/Unknown": "33 0 R" } }, "DotGain declara un colorante no declarado"],
    [{ "/DotGain": { "/Cyan": "10 0 R" } }, "DotGain debe producir un componente"],
    [[], "MixingHints debe ser un diccionario"],
  ]) {
    let rejected = false;
    try {
      assertSpotColorSpaceSyntax(["/DeviceN", ["/Cyan", "/SpotOrange"], "/DeviceCMYK", "32 0 R",
        { "/MixingHints": mixingHints }], deviceNObjects, "pdfx-4", "DeviceN mixing hints",
        new Set(), () => "{ pop pop 0 0 0 0 }");
    } catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó DeviceN /MixingHints inválido: " + expected);
  }
  for (const [attributes, expected] of [
    [{ "/Colorants": { "/UnlistedSpot": ["/Separation", "/UnlistedSpot", "/DeviceCMYK", "10 0 R"] } },
      "no aparece en la lista de colorantes"],
    [{ "/Colorants": { "/SpotOrange": ["/Separation", "/WrongName", "/DeviceCMYK", "10 0 R"] } },
      "no coincide con el nombre del colorante"],
    [{ "/Process": { "/Components": ["/Magenta"], "/ColorSpace": "/DeviceGray" } }, null],
    [{ "/Process": { "/Components": ["/Cyan", "/SpotOrange"], "/ColorSpace": "/DeviceGray" } },
      "no coincide con la cantidad de /Components"],
    [{ "/Colorants": [] }, "debe ser un diccionario"],
  ]) {
    let rejected = false;
    try {
      assertSpotColorSpaceSyntax(["/DeviceN", ["/Cyan", "/SpotOrange"], "/DeviceCMYK", "32 0 R", attributes],
        deviceNObjects, "pdfx-4", "DeviceN invalid attributes", new Set(), () => "{ pop pop 0 0 0 0 }");
    } catch (error) {
      rejected = expected === null || String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó atributos DeviceN inconsistentes: " + expected);
  }
  process.stdout.write("PASS PDF/X: estructura Separation/DeviceN y parámetros OP/op/OPM.\n");
}
testSpotColorAndOverprintValidation();

function assertSpotColorAlternatesConsistent(qpdfJson, profile) {
  const objects = qpdfJson.qpdf[1];
  const alternates = new Map();
  const visited = new Set();
  function canonical(value, depth = 0) {
    if (depth > 12) return "[depth-limit]";
    if (typeof value === "string") {
      const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(value);
      if (!match) return value;
      const identity = match[1] + " " + match[2];
      const entry = indirectEntry(value, objects, profile, "alternate color space " + identity);
      if (entry?.value !== undefined) return canonical(entry.value, depth + 1);
      // Preserve ICC stream identity: two distinct ICC references are not
      // assumed equivalent without comparing their actual profile bytes.
      if (entry?.stream?.dict) return "stream-ref:" + identity;
      return "ref:" + identity;
    }
    if (Array.isArray(value)) return "[" + value.map((item) => canonical(item, depth + 1)).join(",") + "]";
    if (value && typeof value === "object") {
      return "{" + Object.keys(value).sort().map((key) =>
        JSON.stringify(key) + ":" + canonical(value[key], depth + 1)).join(",") + "}";
    }
    return JSON.stringify(value);
  }
  function walk(value, label) {
    if (typeof value === "string") {
      const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(value);
      if (!match) return;
      const identity = match[1] + " " + match[2];
      if (visited.has(identity)) return;
      visited.add(identity);
      const entry = indirectEntry(value, objects, profile, label);
      if (entry?.value !== undefined) walk(entry.value, label + " (" + identity + ")");
      if (entry?.stream?.dict) walk(entry.stream.dict, label + " stream (" + identity + ")");
      return;
    }
    if (Array.isArray(value)) {
      if (value[0] === "/Separation" && typeof value[1] === "string" &&
          value[1] !== "/All" && value[1] !== "/None" && value[2] !== undefined) {
        const name = value[1];
        const alternate = canonical([value[2], value[3]]);
        if (alternates.has(name)) {
          assert(alternates.get(name) === alternate,
            profile + ": el colorante spot " + name + " usa alternativos/tint transforms distintos en el documento");
        } else {
          alternates.set(name, alternate);
        }
      }
      value.forEach((child, index) => walk(child, label + "[" + index + "]"));
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) walk(child, label + "/" + key);
  }
  for (const [key, entry] of Object.entries(objects)) {
    if (key === "trailer") continue;
    if (entry?.value !== undefined) walk(entry.value, key);
    if (entry?.stream?.dict) walk(entry.stream.dict, key + " stream");
  }
}

function testSpotColorAlternateConsistency() {
  const base = {
    qpdf: [{ jsonversion: 2 }, {
      trailer: { value: { "/Root": "1 0 R" } },
      "obj:1 0 R": { value: { "/Type": "/Catalog" } },
      "obj:2 0 R": { value: { "/ColorSpace": {
        "/SpotA": ["/Separation", "/PANTONE_123", "/DeviceCMYK", "3 0 R"],
        "/SpotB": ["/Separation", "/PANTONE_123", "/DeviceCMYK", "4 0 R"],
      } } },
      "obj:3 0 R": { value: { "/FunctionType": 2, "/N": 1 } },
      "obj:4 0 R": { value: { "/FunctionType": 2, "/N": 1 } },
    }],
  };
  assertSpotColorAlternatesConsistent(base, "pdfx-4");
  const invalidObjects = { ...base.qpdf[1],
    "obj:2 0 R": { value: { "/ColorSpace": {
      "/SpotA": ["/Separation", "/PANTONE_123", "/DeviceCMYK", "3 0 R"],
      "/SpotB": ["/Separation", "/PANTONE_123", "/DeviceGray", "4 0 R"],
    } } },
  };
  let rejected = false;
  try { assertSpotColorAlternatesConsistent({ qpdf: [base.qpdf[0], invalidObjects] }, "pdfx-4"); }
  catch (error) {
    rejected = String(error).includes("usa alternativos/tint transforms distintos");
    if (!rejected) throw error;
  }
  assert(rejected, "PDF/X aceptó el mismo spot color con alternativos distintos");
  const differentTintObjects = { ...base.qpdf[1],
    "obj:5 0 R": { value: { "/FunctionType": 2, "/N": 2 } },
    "obj:2 0 R": { value: { "/ColorSpace": {
      "/SpotA": ["/Separation", "/PANTONE_123", "/DeviceCMYK", "3 0 R"],
      "/SpotB": ["/Separation", "/PANTONE_123", "/DeviceCMYK", "5 0 R"],
    } } },
  };
  let tintRejected = false;
  try { assertSpotColorAlternatesConsistent({ qpdf: [base.qpdf[0], differentTintObjects] }, "pdfx-4"); }
  catch (error) {
    tintRejected = String(error).includes("usa alternativos/tint transforms distintos");
    if (!tintRejected) throw error;
  }
  assert(tintRejected, "PDF/X aceptó el mismo spot color con tint transforms distintos");
  process.stdout.write("PASS PDF/X: alternate color space y tint transform consistentes para cada Separation spot color.\\n");
}
testSpotColorAlternateConsistency();

function iccAlternateComponentCount(value, objects, profile, label, depth = 0, resources = null) {
  assert(depth <= 8, profile + ": ICCBased /Alternate anidado excede profundidad permitida en " + label);
  value = dereference(value, objects, profile, "ICCBased /Alternate " + label);
  if (typeof value === "string") {
    const standard = ({ "/DeviceGray": 1, "/DeviceRGB": 3, "/DeviceCMYK": 4 })[value];
    if (standard !== undefined) return standard;
    const colorSpaces = dereference(resources?.["/ColorSpace"], objects, profile,
      "ColorSpace resources ICCBased /Alternate " + label);
    const alias = colorSpaces?.[value];
    assert(alias !== undefined,
      profile + ": ICCBased /Alternate usa el nombre de color no resuelto " + value + " en " + label);
    return iccAlternateComponentCount(alias, objects, profile, label, depth + 1, resources);
  }
  if (!Array.isArray(value)) return null;
  switch (value[0]) {
    case "/CalGray": case "/Indexed": case "/I": case "/Separation": return 1;
    case "/CalRGB": case "/Lab": return 3;
    case "/DeviceN":
      return Array.isArray(value[1]) && value[1].length > 0 ? value[1].length : null;
    case "/ICCBased": {
      const entry = indirectEntry(value[1], objects, profile, "ICCBased /Alternate " + label);
      const count = entry?.stream?.dict?.["/N"];
      return typeof count === "number" && Number.isSafeInteger(count) && [1, 3, 4].includes(count)
        ? count : null;
    }
    default: return null;
  }
}

function assertIccBasedProfile(reference, objects, profile, label, readStream = null, resources = null) {
  const entry = indirectEntry(reference, objects, profile, "perfil ICCBased " + label);
  assert(entry?.stream && entry.stream.dict && typeof entry.stream.dict === "object",
    profile + ": ICCBased debe referenciar un stream ICC indirecto en " + label);
  const dictionary = entry.stream.dict;
  const components = dictionary["/N"];
  assert(typeof components === "number" && Number.isSafeInteger(components) &&
    [1, 3, 4].includes(components),
    profile + ": ICCBased /N debe ser un entero PDF 1, 3 o 4 en " + label);
  if (dictionary["/Range"] !== undefined) {
    const range = dictionary["/Range"];
    assert(Array.isArray(range) && range.length === components * 2 &&
      range.every((value) => typeof value === "number" && Number.isFinite(value)),
      profile + ": ICCBased /Range debe contener dos números PDF finitos por componente en " + label);
    for (let index = 0; index < range.length; index += 2) {
      assert(range[index] <= range[index + 1],
        profile + ": ICCBased /Range contiene límites invertidos en " + label);
    }
  }
  if (dictionary["/Metadata"] !== undefined) {
    const metadata = indirectEntry(dictionary["/Metadata"], objects, profile, "Metadata ICCBased " + label);
    assert(metadata?.stream && metadata.stream.dict?.["/Type"] === "/Metadata" &&
      metadata.stream.dict?.["/Subtype"] === "/XML",
      profile + ": ICCBased /Metadata debe referenciar un stream /Type /Metadata /Subtype /XML en " + label);
  }
  if (typeof readStream !== "function") return components;

  const raw = readStream(reference, "perfil ICCBased " + label);
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  assert(bytes.length >= 132,
    profile + ": stream ICCBased truncado antes de la tabla de tags en " + label);
  const declaredSize = bytes.readUInt32BE(0);
  assert(declaredSize === bytes.length,
    profile + ": tamaño ICCBased declarado no coincide con la longitud del stream en " + label);
  assert(bytes.toString("latin1", 36, 40) === "acsp",
    profile + ": firma ICC acsp ausente en ICCBased " + label);
  const versionMajor = bytes[8];
  const versionMinor = bytes[9];
  assert([2, 4].includes(versionMajor) &&
    (versionMinor >> 4) <= 9 && (versionMinor & 0x0f) <= 9 &&
    bytes[10] === 0 && bytes[11] === 0,
    profile + ": versión ICCBased no admitida o cabecera reservada inválida en " + label);
  const profileClass = bytes.toString("latin1", 12, 16);
  assert(["scnr", "mntr", "prtr", "spac"].includes(profileClass),
    profile + ": clase ICCBased debe ser input, display, output o color-space (scnr/mntr/prtr/spac) en " + label);
  const signature = bytes.toString("latin1", 16, 20);
  const expectedComponents = ({ "GRAY": 1, "RGB ": 3, "CMYK": 4, "Lab ": 3 })[signature];
  assert(expectedComponents === components,
    profile + ": la firma de espacio ICCBased " + JSON.stringify(signature) +
    " no coincide con /N " + components + " en " + label);
  assert(["XYZ ", "Lab "].includes(bytes.toString("latin1", 20, 24)),
    profile + ": PCS ICCBased debe ser XYZ o Lab en " + label);
  const [year, month, day, hour, minute, second] =
    [24, 26, 28, 30, 32, 34].map((offset) => bytes.readUInt16BE(offset));
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  assert(year >= 1 && month >= 1 && month <= 12 &&
    day >= 1 && day <= (daysInMonth[month - 1] ?? 0) &&
    hour <= 23 && minute <= 59 && second <= 59,
    profile + ": fecha/hora de cabecera ICCBased inválida en " + label);
  const pcsIlluminant = [68, 72, 76].map((offset) =>
    Math.round((bytes.readInt32BE(offset) / 65536) * 10000) / 10000);
  assert(pcsIlluminant[0] === 0.9642 && pcsIlluminant[1] === 1.0000 && pcsIlluminant[2] === 0.8249,
    profile + ": iluminante PCS ICCBased debe ser D50 en " + label);
  if (dictionary["/Alternate"] !== undefined) {
    const alternateComponents = iccAlternateComponentCount(dictionary["/Alternate"], objects, profile, label, 0, resources);
    assert(alternateComponents === components,
      profile + ": ICCBased /Alternate debe tener " + components + " componentes en " + label);
  }
  assert((bytes.readUInt32BE(44) & ~0x3) === 0,
    profile + ": ICCBased contiene bits reservados de profileFlags en " + label);
  assert(bytes.readUInt32BE(64) <= 3,
    profile + ": rendering intent ICCBased fuera del intervalo [0,3] en " + label);
  assert(bytes.subarray(100, 128).every((byte) => byte === 0),
    profile + ": bytes reservados de cabecera ICCBased deben ser cero en " + label);

  const tagCount = bytes.readUInt32BE(128);
  const tableEnd = 132 + tagCount * 12;
  assert(Number.isSafeInteger(tagCount) && tagCount > 0 && tableEnd <= declaredSize,
    profile + ": tabla de tags ICCBased truncada o vacía en " + label);
  const signatures = new Set();
  const spans = [];
  for (let index = 0; index < tagCount; index++) {
    const offset = 132 + index * 12;
    const tag = bytes.toString("latin1", offset, offset + 4);
    assert(/^[\x20-\x7e]{4}$/.test(tag) && !signatures.has(tag),
      profile + ": firma de tag ICCBased inválida o duplicada en " + label);
    signatures.add(tag);
    const dataOffset = bytes.readUInt32BE(offset + 4);
    const dataSize = bytes.readUInt32BE(offset + 8);
    assert(dataOffset >= tableEnd && dataOffset % 4 === 0 && dataSize >= 8 &&
      dataOffset + dataSize <= declaredSize,
      profile + ": tag ICCBased " + tag + " apunta fuera del stream o está mal alineado en " + label);
    const type = bytes.toString("latin1", dataOffset, dataOffset + 4);
    assert(/^[\x20-\x7e]{4}$/.test(type) &&
      bytes.subarray(dataOffset + 4, dataOffset + 8).every((byte) => byte === 0),
      profile + ": tipo de tag ICCBased o bytes reservados inválidos en " + label);
    spans.push({ start: dataOffset, end: dataOffset + dataSize });
  }
  spans.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let index = 1; index < spans.length; index++) {
    const previous = spans[index - 1];
    const current = spans[index];
    assert(current.start >= previous.end ||
      (current.start === previous.start && current.end === previous.end),
    profile + ": tags ICCBased se solapan parcialmente en " + label);
  }
  return components;
}

function assertResourcesColorSpaces(resources, objects, profile, pageIndex, visited = new Set(), context = "página", readStream = null) {
  assert(resources && typeof resources === "object" && !Array.isArray(resources),
    profile + ": Resources debe ser un diccionario PDF durante la inspección de color en " + context + " " + (pageIndex + 1));
  if (visited.has(resources)) return;
  visited.add(resources);
  function inspectColorSpace(value, label, seen = new Set()) {
    if (typeof value === "string") {
      if (value === "/DeviceRGB") {
        assert(false, profile + ": DeviceRGB directo no coincide con el OutputIntent CMYK en " + context + " " + (pageIndex + 1) + " (" + label + ")");
        return;
      }
      if (value === "/CalGray" || value === "/CalRGB" || value === "/Lab") {
        assert(profile !== "pdfx-1a", profile + ": espacio de color " + value + " no permitido en " + context + " " + (pageIndex + 1) + " (" + label + ")");
        return;
      }
      const reference = /^(?:obj:)?\d+\s+\d+\s+R$/.test(value);
      if (reference) {
        if (seen.has(value)) return;
        seen.add(value);
        const entry = indirectEntry(value, objects, profile, "ColorSpace " + label);
        if (entry) {
          const dictionary = entry.stream?.dict ?? entry.value;
          if (dictionary && typeof dictionary === "object" && dictionary["/N"] !== undefined) {
            const components = dictionary["/N"];
            assert(typeof components === "number" && Number.isSafeInteger(components) &&
              [1, 3, 4].includes(components),
              profile + ": ICCBased /N debe ser un entero PDF 1, 3 o 4 en " + context + " " + (pageIndex + 1) + " (" + label + ")");
            assert(profile !== "pdfx-1a" || components !== 3,
              profile + ": ICC RGB de tres componentes no permitido en " + context + " " + (pageIndex + 1) + " (" + label + ")");
          } else if (entry.value !== undefined) {
            inspectColorSpace(entry.value, label, seen);
          }
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      if (value[0] === "/ICCBased") {
        assert(profile !== "pdfx-1a",
          profile + ": espacio de color ICCBased no permitido en PDF/X-1a en " + context + " " + (pageIndex + 1) + " (" + label + ")");
        assert(value.length === 2,
          profile + ": ICCBased debe contener exactamente un stream de perfil en " + label);
        assertIccBasedProfile(value[1], objects, profile,
          context + " " + (pageIndex + 1) + " (" + label + ")", readStream, resources);
      }
      assertSpotColorSpaceSyntax(value, objects, profile, label, new Set(), readStream);
      if (seen.has(value)) return;
      seen.add(value);
      for (const child of value) inspectColorSpace(child, label, seen);
      return;
    }
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    for (const [key, child] of Object.entries(value)) inspectColorSpace(child, label + "/" + key, seen);
  }
  const colorSpaces = resourceDictionary(resources, "/ColorSpace", objects, profile, context);
  function inspectTransparencyGroupColorSpace(value, label) {
    if (typeof value === "string" &&
      !["/DeviceGray", "/DeviceRGB", "/DeviceCMYK", "/CalGray", "/CalRGB", "/Lab"].includes(value)) {
      assert(colorSpaces && Object.prototype.hasOwnProperty.call(colorSpaces, value),
        profile + ": nombre de espacio de mezcla /CS no resuelto " + value + " en " + label);
      inspectColorSpace(colorSpaces[value], label + " (alias " + value + ")");
      return;
    }
    inspectColorSpace(value, label);
  }
  if (colorSpaces && typeof colorSpaces === "object") {
    for (const [name, definition] of Object.entries(colorSpaces)) inspectColorSpace(definition, name);
  }
  const xobjects = resourceDictionary(resources, "/XObject", objects, profile, context);
  if (xobjects) {
    for (const [name, reference] of Object.entries(xobjects)) {
      const xobject = dereference(reference, objects, profile, "XObject " + name);
      assert(xobject && typeof xobject === "object" && !Array.isArray(xobject),
        profile + ": XObject " + name + " debe resolver a un diccionario PDF en " + context);
      if (xobject["/Resources"] !== undefined) {
        const nested = dereference(xobject["/Resources"], objects, profile, "XObject Resources " + name);
        assert(nested && typeof nested === "object" && !Array.isArray(nested),
          profile + ": Resources de XObject " + name + " debe ser un diccionario PDF");
        assertResourcesColorSpaces(nested, objects, profile, pageIndex, visited, context + "/XObject " + name, readStream);
      }
      if (xobject?.["/ColorSpace"] !== undefined) inspectColorSpace(xobject["/ColorSpace"], "XObject " + name);
      const group = dereference(xobject?.["/Group"], objects, profile, "Group XObject " + name);
      if (group?.["/S"] === "/Transparency" && group["/CS"] !== undefined) {
        inspectTransparencyGroupColorSpace(group["/CS"], "Transparency Group XObject " + name + " /CS");
      }
    }
  }
  const patterns = resourceDictionary(resources, "/Pattern", objects, profile, context);
  if (patterns) {
    for (const [name, reference] of Object.entries(patterns)) {
      const pattern = dereference(reference, objects, profile, "Pattern " + name);
      assert(pattern && typeof pattern === "object" && !Array.isArray(pattern),
        profile + ": Pattern " + name + " debe resolver a un diccionario PDF en " + context);
      if (pattern["/Resources"] !== undefined) {
        const nested = dereference(pattern["/Resources"], objects, profile, "Pattern Resources " + name);
        assert(nested && typeof nested === "object" && !Array.isArray(nested),
          profile + ": Resources de Pattern " + name + " debe ser un diccionario PDF");
        assertResourcesColorSpaces(nested, objects, profile, pageIndex, visited, context + "/Pattern " + name, readStream);
      }
      if (pattern?.["/ColorSpace"] !== undefined) inspectColorSpace(pattern["/ColorSpace"], "Pattern " + name);
      const group = dereference(pattern?.["/Group"], objects, profile, "Pattern Group " + name);
      if (group?.["/S"] === "/Transparency" && group["/CS"] !== undefined) {
        inspectTransparencyGroupColorSpace(group["/CS"], "Transparency Group Pattern " + name + " /CS");
      }
    }
  }
  const states = resourceDictionary(resources, "/ExtGState", objects, profile, context);
  if (states) {
    for (const [name, reference] of Object.entries(states)) {
      const state = dereference(reference, objects, profile, "ExtGState " + name);
      assert(state && typeof state === "object" && !Array.isArray(state),
        profile + ": ExtGState " + name + " debe resolver a un diccionario PDF en " + context);
      const mask = dereference(state?.["/SMask"], objects, profile, "SMask " + name);
      const group = dereference(mask?.["/G"], objects, profile, "SMask group " + name);
      if (group?.["/S"] === "/Transparency" && group["/CS"] !== undefined) {
        inspectTransparencyGroupColorSpace(group["/CS"], "Transparency Group SMask " + name + " /CS");
      }
      if (group?.["/Resources"]) {
        const nested = dereference(group["/Resources"], objects, profile, "SMask Resources " + name);
        assertResourcesColorSpaces(nested, objects, profile, pageIndex, visited,
          context + "/SMask " + name, readStream);
      }
    }
  }
}

function testTransparencyGroupColorSpaces() {
  const group = (colorSpace) => ({
    "/S": "/Transparency", "/I": true, "/CS": colorSpace, "/Resources": {},
  });
  const fixtures = [
    ["XObject", { "/XObject": { "/Form": { "/Subtype": "/Form", "/Group": group("/DeviceRGB") } } }],
    ["Pattern", { "/Pattern": { "/Pattern1": { "/PatternType": 1, "/Group": group("/DeviceRGB") } } }],
    ["soft mask", { "/ExtGState": { "/GS1": { "/SMask": { "/S": "/Luminosity", "/G": group("/DeviceRGB") } } } }],
  ];
  for (const [kind, resources] of fixtures) {
    let rejected = false;
    try { assertResourcesColorSpaces(resources, {}, "pdfx-4", 0); }
    catch (error) {
      rejected = String(error).includes("DeviceRGB directo no coincide");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X-4 aceptó DeviceRGB como blending color space en transparency group " + kind);
  }
  for (const [kind, resources] of [
    ["XObject", { "/XObject": { "/Form": { "/Subtype": "/Form", "/Group": group("/DeviceCMYK") } } }],
    ["Pattern", { "/Pattern": { "/Pattern1": { "/PatternType": 1, "/Group": group("/DeviceCMYK") } } }],
    ["soft mask", { "/ExtGState": { "/GS1": { "/SMask": { "/S": "/Luminosity", "/G": group("/DeviceCMYK") } } } }],
  ]) {
    assertResourcesColorSpaces(resources, {}, "pdfx-4", 0);
  }
  for (const [kind, resources] of [
    ["XObject", { "/ColorSpace": { "/CS1": "/DeviceRGB" },
      "/XObject": { "/Form": { "/Subtype": "/Form", "/Group": group("/CS1") } } }],
    ["Pattern", { "/ColorSpace": { "/CS1": "/DeviceRGB" },
      "/Pattern": { "/Pattern1": { "/PatternType": 1, "/Group": group("/CS1") } } }],
    ["soft mask", { "/ColorSpace": { "/CS1": "/DeviceRGB" },
      "/ExtGState": { "/GS1": { "/SMask": { "/S": "/Luminosity", "/G": group("/CS1") } } } }],
  ]) {
    let aliasRejected = false;
    try { assertResourcesColorSpaces(resources, {}, "pdfx-4", 0); }
    catch (error) {
      aliasRejected = String(error).includes("DeviceRGB directo no coincide");
      if (!aliasRejected) throw error;
    }
    assert(aliasRejected, "PDF/X-4 omitió el alias DeviceRGB del /CS de grupo " + kind);
  }
  let missingGroupAliasRejected = false;
  try {
    assertResourcesColorSpaces({
      "/XObject": { "/Form": { "/Subtype": "/Form", "/Group": group("/MissingBlendSpace") } },
    }, {}, "pdfx-4", 0);
  } catch (error) {
    missingGroupAliasRejected = String(error).includes("nombre de espacio de mezcla /CS no resuelto");
    if (!missingGroupAliasRejected) throw error;
  }
  assert(missingGroupAliasRejected, "PDF/X-4 aceptó un nombre /CS de grupo sin definición en recursos");
  const nestedGroup = {
    "/S": "/Transparency", "/CS": "/DeviceRGB",
    "/Resources": { "/ColorSpace": { "/NestedRGB": "/DeviceRGB" } },
  };
  let nestedRejected = false;
  try {
    assertResourcesColorSpaces({
      "/ExtGState": { "/GS1": { "/SMask": { "/S": "/Luminosity", "/G": nestedGroup } } },
    }, {}, "pdfx-4", 0);
  } catch (error) {
    nestedRejected = String(error).includes("DeviceRGB directo no coincide");
    if (!nestedRejected) throw error;
  }
  assert(nestedRejected, "PDF/X-4 omitió inspeccionar los recursos de un grupo de soft mask");
  process.stdout.write("PASS PDF/X-4: blending color spaces en Form XObjects, patrones y soft-mask transparency groups.\\n");
}
testTransparencyGroupColorSpaces();

function testColorSpaceProfileRules() {
  const objects = {
    "obj:90 0 R": { stream: { dict: { "/N": 3 } } },
    "obj:91 0 R": { stream: { dict: { "/N": 2 } } },
    "obj:92 0 R": { stream: { dict: { "/N": 1 } } },
    "obj:93 0 R": { stream: { dict: { "/N": 4 } } },
    "obj:94 0 R": { stream: { dict: { "/N": "3" } } },
    "obj:95 0 R": { stream: { dict: { "/N": 3.5 } } },
    "obj:96 0 R": { stream: { dict: { "/N": 0 } } },
  };
  const managedRgb = { "/ColorSpace": {
    "/ICC_RGB": ["/ICCBased", "90 0 R"],
    "/Calibrated": "/CalRGB",
    "/LabSpace": "/Lab",
  } };
  assertResourcesColorSpaces(managedRgb, objects, "pdfx-3", 0);
  assertResourcesColorSpaces(managedRgb, objects, "pdfx-4", 0);
  for (const profile of ["pdfx-3", "pdfx-4"]) {
    assertResourcesColorSpaces({ "/ColorSpace": { "/ICCBasedGray": ["/ICCBased", "92 0 R"] } }, objects, profile, 0);
    assertResourcesColorSpaces({ "/ColorSpace": { "/ICCBasedCMYK": ["/ICCBased", "93 0 R"] } }, objects, profile, 0);
  }
  for (const [definition, profiles, expected] of [
    ["/CalRGB", ["pdfx-1a"], "CalRGB"],
    ["/CalGray", ["pdfx-1a"], "CalGray"],
    ["/Lab", ["pdfx-1a"], "Lab"],
    [["/ICCBased", "90 0 R"], ["pdfx-1a"], "ICCBased"],
    [["/ICCBased", "92 0 R"], ["pdfx-1a"], "ICCBased"],
    [["/ICCBased", "93 0 R"], ["pdfx-1a"], "ICCBased"],
    [["/ICCBased", "91 0 R"], ["pdfx-3", "pdfx-4"], "ICCBased /N"],
    [["/ICCBased", "94 0 R"], ["pdfx-3", "pdfx-4"], "ICCBased /N"],
    [["/ICCBased", "95 0 R"], ["pdfx-3", "pdfx-4"], "ICCBased /N"],
    [["/ICCBased", "96 0 R"], ["pdfx-3", "pdfx-4"], "ICCBased /N"],
    ["/DeviceRGB", ["pdfx-1a", "pdfx-3", "pdfx-4"], "DeviceRGB"],
  ]) {
    for (const profile of profiles) {
      let rejected = false;
      try { assertResourcesColorSpaces({ "/ColorSpace": { "/Test": definition } }, objects, profile, 0); }
      catch (error) {
        rejected = String(error).includes(expected);
        if (!rejected) throw error;
      }
      assert(rejected, profile + " aceptó espacio de color no permitido: " + expected);
    }
  }
  function minimalIcc(signature, profileClass = "mntr") {
    const bytes = Buffer.alloc(152);
    bytes.writeUInt32BE(bytes.length, 0);
    bytes[8] = 2;
    bytes[9] = 0x10;
    bytes.write(profileClass, 12, "latin1");
    bytes.write(signature, 16, "latin1");
    bytes.write("XYZ ", 20, "latin1");
    [2026, 12, 15, 0, 0, 0].forEach((value, index) => bytes.writeUInt16BE(value, 24 + index * 2));
    bytes.write("acsp", 36, "latin1");
    bytes.writeInt32BE(63190, 68);
    bytes.writeInt32BE(65536, 72);
    bytes.writeInt32BE(54061, 76);
    bytes.writeUInt32BE(1, 128);
    bytes.write("desc", 132, "latin1");
    bytes.writeUInt32BE(144, 136);
    bytes.writeUInt32BE(8, 140);
    bytes.write("text", 144, "latin1");
    return bytes;
  }
  const validIcc = minimalIcc("RGB ");
  const iccObjects = { "obj:97 0 R": { stream: { dict: { "/N": 3 } } } };
  const iccResources = { "/ColorSpace": { "/ManagedRGB": ["/ICCBased", "97 0 R"] } };
  assertResourcesColorSpaces(iccResources, iccObjects, "pdfx-3", 0, new Set(), "página",
    () => validIcc);
  assertResourcesColorSpaces(iccResources, iccObjects, "pdfx-4", 0, new Set(), "página",
    () => validIcc);
  for (const [signature, count] of [["GRAY", 1], ["CMYK", 4]]) {
    const profileBytes = minimalIcc(signature);
    const profileObjects = { "obj:97 0 R": { stream: { dict: { "/N": count } } } };
    assertResourcesColorSpaces(iccResources, profileObjects, "pdfx-3", 0, new Set(), "página",
      () => profileBytes);
  }
  const labProfile = minimalIcc("Lab ", "spac");
  const labObjects = { "obj:97 0 R": { stream: { dict: { "/N": 3 } } } };
  assertResourcesColorSpaces(iccResources, labObjects, "pdfx-4", 0, new Set(), "página",
    () => labProfile);
  const alternateObjects = { "obj:97 0 R": { stream: { dict: { "/N": 3, "/Alternate": "/DeviceRGB" } } } };
  assertResourcesColorSpaces(iccResources, alternateObjects, "pdfx-3", 0, new Set(), "página",
    () => validIcc);
  let alternateRejected = false;
  try {
    assertResourcesColorSpaces(iccResources,
      { "obj:97 0 R": { stream: { dict: { "/N": 3, "/Alternate": "/DeviceCMYK" } } } },
      "pdfx-3", 0, new Set(), "página", () => validIcc);
  } catch (error) {
    alternateRejected = String(error).includes("ICCBased /Alternate debe tener 3 componentes");
    if (!alternateRejected) throw error;
  }
  assert(alternateRejected, "PDF/X-3 aceptó ICCBased /Alternate con cantidad de componentes incorrecta");
  const cmykIcc = minimalIcc("CMYK", "prtr");
  const aliasResources = { "/ColorSpace": {
    "/ManagedCMYK": ["/ICCBased", "97 0 R"],
    "/MyCMYK": "/DeviceCMYK",
  } };
  const aliasObjects = { "obj:97 0 R": {
    stream: { dict: { "/N": 4, "/Alternate": "/MyCMYK" } },
  } };
  assertResourcesColorSpaces(aliasResources, aliasObjects, "pdfx-3", 0, new Set(), "página",
    () => cmykIcc);
  let missingAliasRejected = false;
  try {
    assertResourcesColorSpaces(iccResources,
      { "obj:97 0 R": { stream: { dict: { "/N": 3, "/Alternate": "/MissingRGB" } } } },
      "pdfx-3", 0, new Set(), "página", () => validIcc);
  } catch (error) {
    missingAliasRejected = String(error).includes("nombre de color no resuelto /MissingRGB");
    if (!missingAliasRejected) throw error;
  }
  assert(missingAliasRejected, "PDF/X-3 aceptó un alias /Alternate no definido en /ColorSpace");
  for (const [range, expected] of [
    [[0, 1, 0], "debe contener dos números"],
    [[0.5, 0.4, 0, 1, 0, 1], "límites invertidos"],
  ]) {
    let rangeRejected = false;
    try {
      assertResourcesColorSpaces(iccResources,
        { "obj:97 0 R": { stream: { dict: { "/N": 3, "/Range": range } } } },
        "pdfx-4", 0, new Set(), "página", () => validIcc);
    } catch (error) {
      rangeRejected = String(error).includes(expected);
      if (!rangeRejected) throw error;
    }
    assert(rangeRejected, "PDF/X-4 aceptó ICCBased /Range inválido: " + expected);
  }
  const metadataObjects = {
    "obj:97 0 R": { stream: { dict: { "/N": 3, "/Metadata": "98 0 R" } } },
    "obj:98 0 R": { stream: { dict: { "/Type": "/Metadata", "/Subtype": "/XML" } } },
  };
  assertResourcesColorSpaces(iccResources, metadataObjects, "pdfx-3", 0, new Set(), "página",
    () => validIcc);
  let metadataRejected = false;
  try {
    assertResourcesColorSpaces(iccResources, {
      "obj:97 0 R": { stream: { dict: { "/N": 3, "/Metadata": "98 0 R" } } },
      "obj:98 0 R": { stream: { dict: { "/Type": "/Metadata", "/Subtype": "/Text" } } },
    }, "pdfx-3", 0, new Set(), "página", () => validIcc);
  } catch (error) {
    metadataRejected = String(error).includes("ICCBased /Metadata debe referenciar");
    if (!metadataRejected) throw error;
  }
  assert(metadataRejected, "PDF/X-3 aceptó un ICCBased /Metadata con subtipo incorrecto");
  for (const [mutate, expected] of [
    [(bytes) => bytes.writeUInt16BE(13, 26), "fecha/hora de cabecera ICCBased inválida"],
    [(bytes) => bytes.writeInt32BE(0, 68), "iluminante PCS ICCBased debe ser D50"],
  ]) {
    const invalidBytes = Buffer.from(validIcc);
    mutate(invalidBytes);
    let rejected = false;
    try {
      assertResourcesColorSpaces(iccResources, iccObjects, "pdfx-3", 0, new Set(), "página",
        () => invalidBytes);
    } catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X-3 aceptó un ICCBased con cabecera inválida: " + expected);
  }
  let classRejected = false;
  try {
    const invalidClass = minimalIcc("RGB ", "link");
    assertResourcesColorSpaces(iccResources, iccObjects, "pdfx-4", 0, new Set(), "página",
      () => invalidClass);
  } catch (error) {
    classRejected = String(error).includes("clase ICCBased debe ser input");
    if (!classRejected) throw error;
  }
  assert(classRejected, "PDF/X-4 aceptó una clase ICCBased no permitida");
  for (const [mutate, expected] of [
    [(bytes) => bytes.write("nope", 36, "latin1"), "acsp"],
    [(bytes) => bytes.writeUInt32BE(bytes.length + 1, 0), "tamaño ICCBased"],
    [(bytes) => bytes.writeUInt32BE(0xffffffff, 136), "tag ICCBased"],
  ]) {
    const invalidBytes = Buffer.from(validIcc);
    mutate(invalidBytes);
    let rejected = false;
    try {
      assertResourcesColorSpaces(iccResources, iccObjects, "pdfx-3", 0, new Set(), "página",
        () => invalidBytes);
    } catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X-3 aceptó un perfil ICCBased inválido: " + expected);
  }
  const mismatchedObjects = { "obj:97 0 R": { stream: { dict: { "/N": 1 } } } };
  let mismatchRejected = false;
  try {
    assertResourcesColorSpaces(iccResources, mismatchedObjects, "pdfx-4", 0, new Set(), "página",
      () => validIcc);
  } catch (error) {
    mismatchRejected = String(error).includes("no coincide con /N");
    if (!mismatchRejected) throw error;
  }
  assert(mismatchRejected, "PDF/X-4 aceptó ICCBased /N incompatible con la firma de espacio ICC");
  process.stdout.write("PASS PDF/X: ICCBased valida clase, fecha, D50, /N, /Alternate, /Metadata, PCS, rangos y tabla de tags.\\n");
  process.stdout.write("PASS PDF/X: ICCBased Gray/RGB/CMYK y espacios Lab/CalRGB según perfil y OutputIntent.\\n");
}
testColorSpaceProfileRules();

function assertNestedFormRgbPainting(resources, objects, profile, pageIndex, pdfPath,
  visited = new Set(), context = "página", readStream = null) {
  assert(resources && typeof resources === "object" && !Array.isArray(resources),
    profile + ": Resources debe ser un diccionario PDF durante la inspección de formularios en " + context + " " + (pageIndex + 1));
  if (visited.has(resources)) return;
  visited.add(resources);
  const streamContent = (reference, label) => {
    if (readStream) return readStream(reference, label);
    const match = typeof reference === "string" && /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(reference);
    assert(match, profile + ": referencia de stream inválida en " + label);
    const entry = indirectEntry(reference, objects, profile, label);
    assert(entry?.stream, profile + ": objeto de contenido no es un stream en " + label);
    return execFileSync("qpdf", ["--show-object=" + match[1] + "," + match[2], "--filtered-stream-data", pdfPath]).toString("latin1");
  };
  function inspectStream(reference, label, expectedKind) {
    const entry = indirectEntry(reference, objects, profile, label);
    if (!entry?.stream) return;
    const dictionary = entry.stream.dict ?? {};
    const isForm = dictionary["/Subtype"] === "/Form";
    const isTilingPattern = dictionary["/PatternType"] === 1;
    if ((expectedKind === "form" && !isForm) || (expectedKind === "pattern" && !isTilingPattern)) return;
    assertNoUnmanagedDeviceRgbPainting(streamContent(reference, label), profile, label);
    if (dictionary["/Resources"]) {
      const nested = dereference(dictionary["/Resources"], objects, profile, label + " Resources");
      assertNestedFormRgbPainting(nested, objects, profile, pageIndex, pdfPath, visited,
        context + "/" + label, readStream);
    }
  }

  const xobjects = resourceDictionary(resources, "/XObject", objects, profile, context);
  if (xobjects && typeof xobjects === "object") {
    for (const [name, reference] of Object.entries(xobjects)) {
      inspectStream(reference, "Form XObject " + name + " en " + context, "form");
    }
  }
  const patterns = resourceDictionary(resources, "/Pattern", objects, profile, context);
  if (patterns && typeof patterns === "object") {
    for (const [name, reference] of Object.entries(patterns)) {
      inspectStream(reference, "tiling Pattern " + name + " en " + context, "pattern");
    }
  }
  const states = dereference(resources["/ExtGState"], objects, profile, "ExtGState " + context);
  if (states && typeof states === "object") {
    for (const [name, reference] of Object.entries(states)) {
      const state = dereference(reference, objects, profile, "ExtGState " + name);
      const mask = dereference(state?.["/SMask"], objects, profile, "SMask " + name);
      if (mask?.["/G"]) inspectStream(mask["/G"], "soft-mask Form " + name + " en " + context, "form");
    }
  }
}

function testNestedFormRgbPaintingDetection() {
  const objects = {
    "obj:1 0 R": { stream: { dict: { "/Type": "/XObject", "/Subtype": "/Form", "/Resources": { "/XObject": { "/Nested": "3 0 R" } } } } },
    "obj:2 0 R": { stream: { dict: { "/PatternType": 1, "/Resources": {} } } },
    "obj:3 0 R": { stream: { dict: { "/Type": "/XObject", "/Subtype": "/Form", "/Resources": {} } } },
    "obj:4 0 R": { stream: { dict: { "/Type": "/XObject", "/Subtype": "/Form", "/Resources": {} } } },
    "obj:5 0 R": { value: { "/SMask": { "/G": "4 0 R" } } },
  };
  const expectRgbRejection = (resources, reader, label, profile = "pdfx-1a") => {
    let rejected = false;
    try {
      assertNestedFormRgbPainting(resources, objects, profile, 0, "fixture.pdf",
        new Set(), label, reader);
    } catch (error) {
      rejected = String(error).includes("operador de color RGB no permitido");
      if (!rejected) throw error;
    }
    assert(rejected, profile + " aceptó operadores RGB en " + label);
  };
  expectRgbRejection({ "/XObject": { "/Fm1": "1 0 R" } },
    (reference) => reference === "1 0 R" ? "0 g" : "1 0 0 rg", "Form XObject anidado");
  expectRgbRejection({ "/Pattern": { "/P1": "2 0 R" } },
    () => "1 0 0 rg", "patrón de mosaico");
  expectRgbRejection({ "/ExtGState": { "/GS1": "5 0 R" } },
    () => "1 0 0 rg", "grupo de soft mask");
  for (const profile of ["pdfx-3", "pdfx-4"]) {
    expectRgbRejection({ "/XObject": { "/Fm1": "1 0 R" } },
      () => "1 0 0 rg", "Form XObject", profile);
  }
  process.stdout.write("PASS PDF/X-1a/3/4: inspección de DeviceRGB en Form XObjects, patrones y soft masks.\n");
}
testNestedFormRgbPaintingDetection();

function imageColorComponentCount(colorSpace, resources, objects, profile, label, seen = new Set()) {
  colorSpace = dereference(colorSpace, objects, profile, "ColorSpace " + label);
  if (typeof colorSpace === "string") {
    if (seen.has(colorSpace)) return null;
    seen.add(colorSpace);
    const aliases = dereference(resources?.["/ColorSpace"], objects, profile, "ColorSpace resources " + label);
    if (aliases && Object.prototype.hasOwnProperty.call(aliases, colorSpace)) {
      return imageColorComponentCount(aliases[colorSpace], resources, objects, profile, label, seen);
    }
    return ({ "/DeviceGray": 1, "/DeviceRGB": 3, "/DeviceCMYK": 4 })[colorSpace] ?? null;
  }
  if (!Array.isArray(colorSpace)) return null;
  switch (colorSpace[0]) {
    case "/CalGray": case "/Indexed": case "/I": case "/Separation":
      return 1;
    case "/CalRGB": case "/Lab":
      return 3;
    case "/DeviceN":
      return Array.isArray(colorSpace[1]) && colorSpace[1].length > 0 ? colorSpace[1].length : null;
    case "/ICCBased": {
      const profileStream = dereference(colorSpace[1], objects, profile, "ICC image ColorSpace " + label);
      const count = Number(profileStream?.["/N"]);
      return Number.isInteger(count) && count >= 1 && count <= 15 ? count : null;
    }
    default:
      return null;
  }
}

function assertImageXObjects(resources, objects, profile, pageIndex, visited = new Set(), context = "página") {
  assert(resources && typeof resources === "object" && !Array.isArray(resources),
    profile + ": Resources debe ser un diccionario PDF durante la inspección de imágenes en " + context + " " + (pageIndex + 1));
  if (visited.has(resources)) return;
  visited.add(resources);
  const xobjects = resourceDictionary(resources, "/XObject", objects, profile, context);
  if (xobjects) {
    for (const [name, reference] of Object.entries(xobjects)) {
      const entry = indirectEntry(reference, objects, profile, "XObject " + name + " " + context);
      const xobject = entry?.value ?? entry?.stream?.dict ?? dereference(reference, objects, profile, "XObject " + name);
      assert(xobject && typeof xobject === "object" && !Array.isArray(xobject),
        profile + ": XObject " + name + " debe resolver a un diccionario PDF en " + context);
      if (xobject["/Subtype"] === "/Image") {
        const label = "imagen " + name + " en " + context + " página " + (pageIndex + 1);
        assert(typeof xobject["/Width"] === "number" && Number.isSafeInteger(xobject["/Width"]) && xobject["/Width"] > 0 &&
          typeof xobject["/Height"] === "number" && Number.isSafeInteger(xobject["/Height"]) && xobject["/Height"] > 0,
        profile + ": Width/Height deben ser enteros PDF positivos en " + label);
        const filterValue = xobject["/Filter"];
        const imageFilters = Array.isArray(filterValue) ? filterValue : [filterValue];
        const usesJpx = imageFilters.includes("/JPXDecode");
        assert(!usesJpx || profile === "pdfx-4",
          profile + ": JPXDecode requiere PDF/X-4 en " + label);
        const bits = xobject["/BitsPerComponent"];
        if (bits !== undefined) {
          assert(typeof bits === "number" && Number.isSafeInteger(bits),
            profile + ": BitsPerComponent debe ser un entero PDF en " + label);
        }
        if (xobject["/ImageMask"] !== undefined) {
          assert(typeof xobject["/ImageMask"] === "boolean",
            profile + ": ImageMask debe ser booleano PDF en " + label);
        }
        if (xobject["/Interpolate"] !== undefined) {
          assert(typeof xobject["/Interpolate"] === "boolean",
            profile + ": Interpolate debe ser booleano PDF en " + label);
        }
        if (xobject["/Intent"] !== undefined) {
          assert(["/Perceptual", "/RelativeColorimetric", "/Saturation", "/AbsoluteColorimetric"].includes(xobject["/Intent"]),
            profile + ": Intent de imagen no es un nombre de rendering intent válido en " + label);
        }
        const imageMask = xobject["/ImageMask"] === true;
        if (xobject["/Decode"] !== undefined) {
          const decode = xobject["/Decode"];
          if (imageMask) {
            assert(Array.isArray(decode) && decode.length === 2 &&
              ((decode[0] === 0 && decode[1] === 1) || (decode[0] === 1 && decode[1] === 0)),
            profile + ": Decode de ImageMask debe ser exactamente [0 1] o [1 0] en " + label);
          } else if (!usesJpx) {
            const components = imageColorComponentCount(xobject["/ColorSpace"], resources, objects, profile, label);
            assert(Array.isArray(decode) && components !== null && decode.length === components * 2 &&
              decode.every((value) => typeof value === "number" && Number.isFinite(value)),
            profile + ": Decode debe contener pares numéricos PDF finitos por componente en " + label);
          }
        }
        if (imageMask) {
          assert((bits === undefined || bits === 1) && xobject["/ColorSpace"] === undefined &&
            xobject["/Mask"] === undefined,
            profile + ": ImageMask debe usar un bit si declara BitsPerComponent y no declarar ColorSpace ni Mask en " + label);
        } else if (usesJpx) {
          assert(xobject["/ColorSpace"] === undefined ||
            imageColorComponentCount(xobject["/ColorSpace"], resources, objects, profile, label) !== null,
            profile + ": ColorSpace de imagen JPX no válido en " + label);
        } else {
          assert(typeof bits === "number" && Number.isInteger(bits) &&
            [1, 2, 4, 8, ...(profile === "pdfx-4" ? [16] : [])].includes(bits),
            profile + ": BitsPerComponent no válido para el perfil en " + label);
          assert(xobject["/ColorSpace"] !== undefined,
            profile + ": imagen sin ColorSpace y sin /ImageMask true en " + label);
        }
        if (xobject["/Mask"] !== undefined) {
          const mask = dereference(xobject["/Mask"], objects, profile, "Mask de " + label);
          if (Array.isArray(mask)) {
            const components = imageColorComponentCount(
              xobject["/ColorSpace"], resources, objects, profile, label);
            const maximum = Math.pow(2, bits) - 1;
            assert(components !== null && mask.length === components * 2 &&
              mask.every((v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= maximum),
            profile + ": máscara de color-key debe contener números enteros PDF dentro del rango de muestra por componente (" +
              (components === null ? "espacio de color no resuelto" : components + " componentes; 0.." + maximum) + ") en " + label);
            for (let component = 0; component < components; component++) {
              assert(mask[component * 2] <= mask[component * 2 + 1],
                profile + ": rango invertido en máscara de color-key, componente " + (component + 1) + " en " + label);
            }
          } else {
            assert(mask && typeof mask === "object" && mask["/Subtype"] === "/Image" && mask["/ImageMask"] === true,
              profile + ": /Mask indirecta debe referenciar una imagen stencil /ImageMask en " + label);
            assert(mask["/BitsPerComponent"] === 1 && mask["/ColorSpace"] === undefined,
              profile + ": máscara stencil /Mask debe usar un bit y no declarar ColorSpace en " + label);
            assert(typeof mask["/Width"] === "number" && Number.isSafeInteger(mask["/Width"]) &&
              typeof mask["/Height"] === "number" && Number.isSafeInteger(mask["/Height"]) &&
              mask["/Width"] === xobject["/Width"] && mask["/Height"] === xobject["/Height"],
            profile + ": dimensiones de máscara stencil /Mask no coinciden con la imagen en " + label);
          }
        }
        if (xobject["/SMask"] !== undefined && xobject["/SMask"] !== "/None") {
          assert(profile === "pdfx-4",
            profile + ": /SMask de imagen no permitido fuera de PDF/X-4 en " + label);
          const softMask = dereference(xobject["/SMask"], objects, profile, "SMask de " + label);
          assert(softMask && softMask["/Subtype"] === "/Image" &&
            (softMask["/ImageMask"] === undefined || softMask["/ImageMask"] === false) &&
            softMask["/Mask"] === undefined && softMask["/SMask"] === undefined,
            profile + ": /SMask debe referenciar una imagen de máscara válida sin ImageMask, Mask ni SMask en " + label);
          assert(typeof softMask["/BitsPerComponent"] === "number" &&
            Number.isInteger(softMask["/BitsPerComponent"]) &&
            [1, 2, 4, 8, ...(profile === "pdfx-4" ? [16] : [])].includes(softMask["/BitsPerComponent"]),
            profile + ": /SMask debe declarar BitsPerComponent válido en " + label);
          const softColor = dereference(softMask["/ColorSpace"], objects, profile, "ColorSpace SMask " + label);
          assert(softColor === "/DeviceGray",
            profile + ": /SMask debe usar exactamente /DeviceGray en " + label);
          if (softMask["/Matte"] !== undefined) {
            const matte = softMask["/Matte"];
            const parentComponents = imageColorComponentCount(
              xobject["/ColorSpace"], resources, objects, profile, label);
            assert(Array.isArray(matte) && parentComponents !== null &&
              matte.length === parentComponents &&
              matte.every((value) => typeof value === "number" && Number.isFinite(value)),
            profile + ": /Matte de /SMask debe contener un valor numérico finito por componente del color de la imagen en " + label);
            assert(softMask["/Width"] === xobject["/Width"] &&
              softMask["/Height"] === xobject["/Height"],
            profile + ": dimensiones de /SMask con /Matte deben coincidir con la imagen en " + label);
          }
        }
        if (xobject["/SMaskInData"] !== undefined) {
          const mode = xobject["/SMaskInData"];
          assert(typeof mode === "number" && Number.isInteger(mode) && [0, 1, 2].includes(mode),
            profile + ": /SMaskInData fuera del rango 0..2 en " + label);
          assert(profile === "pdfx-4" || mode === 0,
            profile + ": transparencia JPX /SMaskInData no permitida fuera de PDF/X-4 en " + label);
          if (mode !== 0) {
            assert(usesJpx, profile + ": /SMaskInData distinto de cero requiere JPXDecode en " + label);
            assert(xobject["/SMask"] === undefined,
              profile + ": /SMaskInData distinto de cero no puede coexistir con /SMask en " + label);
          }
        }
      } else if (xobject["/Subtype"] === "/Form" && xobject["/Resources"]) {
        const nested = dereference(xobject["/Resources"], objects, profile, "Form Resources " + name);
        assertImageXObjects(nested, objects, profile, pageIndex, visited, context + "/Form " + name);
      }
    }
  }
  const states = dereference(resources["/ExtGState"], objects, profile, "ExtGState " + context);
  if (states && typeof states === "object") {
    for (const [name, reference] of Object.entries(states)) {
      const state = dereference(reference, objects, profile, "ExtGState " + name);
      const mask = dereference(state?.["/SMask"], objects, profile, "SMask " + name);
      const group = dereference(mask?.["/G"], objects, profile, "SMask group " + name);
      if (group?.["/Resources"]) {
        const nested = dereference(group["/Resources"], objects, profile, "SMask Resources " + name);
        assertImageXObjects(nested, objects, profile, pageIndex, visited, context + "/SMask " + name);
      }
    }
  }
  const patterns = dereference(resources["/Pattern"], objects, profile, "Pattern " + context);
  if (patterns && typeof patterns === "object") {
    for (const [name, reference] of Object.entries(patterns)) {
      const pattern = dereference(reference, objects, profile, "Pattern " + name);
      if (pattern?.["/PatternType"] === 1 && pattern["/Resources"]) {
        const nested = dereference(pattern["/Resources"], objects, profile, "Pattern Resources " + name);
        assertImageXObjects(nested, objects, profile, pageIndex, visited, context + "/Pattern " + name);
      }
    }
  }
}

function testColorKeyMaskRanges() {
  const image = (colorSpace, mask, bits = 8) => ({
    "/XObject": { "/ColorKey": { "/Subtype": "/Image", "/Width": 1, "/Height": 1,
      "/BitsPerComponent": bits, "/ColorSpace": colorSpace, "/Mask": mask } },
  });
  assertImageXObjects(image("/DeviceGray", [0, 255]), {}, "pdfx-1a", 0);
  assertImageXObjects(image("/DeviceRGB", [0, 255, 10, 200, 20, 180]), {}, "pdfx-3", 0);
  assertImageXObjects(image("/DeviceGray", [0, 15], 4), {}, "pdfx-1a", 0);
  const invalid = [
    [image("/DeviceRGB", [0, 255]), "dos valores por componente"],
    [image("/DeviceGray", [0, 256]), "fuera del rango"],
    [image("/DeviceGray", [20, 10]), "rango invertido"],
    [image("/DeviceGray", [0.5, 10]), "enteros"],
    [image("/DeviceGray", ["0", 10]), "números enteros PDF"],
  ];
  for (const [resources, expected] of invalid) {
    let rejected = false;
    try { assertImageXObjects(resources, {}, "pdfx-1a", 0); }
    catch (error) {
      rejected = String(error).includes("máscara de color-key");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó máscara color-key inválida: " + expected);
  }
  process.stdout.write("PASS PDF/X: rangos color-key por componente y profundidad de bits.\\n");
}
testColorKeyMaskRanges();

function testImageMaskValidation() {
  const objects = {
    "obj:1 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray" } } },
    "obj:2 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 1, "/ImageMask": true } } },
    "obj:3 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/SMask": "1 0 R" } } },
    "obj:4 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 2, "/Height": 2, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Matte": [0.5] } } },
    "obj:12 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/SMask": "4 0 R" } } },
    "obj:8 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 2, "/Height": 2, "/BitsPerComponent": 4, "/ColorSpace": "/DeviceGray" } } },
    "obj:9 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 4, "/ColorSpace": "/DeviceGray" } } },
    "obj:10 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Matte": [0.1, 0.2] } } },
    "obj:11 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Matte": [0.1, "0.2", 0.3] } } },
    "obj:5 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/SMask": "/None" } } },
    "obj:6 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 2, "/Height": 1, "/BitsPerComponent": 1, "/ImageMask": true } } },
    "obj:7 0 R": { stream: { dict: { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 1, "/ImageMask": true, "/ColorSpace": "/DeviceGray" } } },
  };
  assertImageXObjects({ "/XObject": { "/Im1": "1 0 R" } }, objects, "pdfx-1a", 0);
  assertImageXObjects({ "/XObject": { "/Mask": "2 0 R" } }, objects, "pdfx-1a", 0);
  assertImageXObjects({ "/XObject": { "/ImAlpha": "3 0 R" } }, objects, "pdfx-4", 0);
  assertImageXObjects({ "/XObject": { "/NoSoftMask": "5 0 R" } }, objects, "pdfx-1a", 0);
  assertImageXObjects({ "/XObject": { "/IndependentSizeSMask": {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8,
    "/ColorSpace": "/DeviceRGB", "/SMask": "8 0 R"
  } } }, objects, "pdfx-4", 0);
  assertImageXObjects({ "/XObject": { "/MatteSMask": {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8,
    "/ColorSpace": "/DeviceRGB", "/SMask": "9 0 R"
  } } }, { ...objects, "obj:9 0 R": { stream: { dict: {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 4,
    "/ColorSpace": "/DeviceGray", "/Matte": [0.1, 0.2, 0.3]
  } } } }, "pdfx-4", 0);
  assertImageXObjects({ "/XObject": { "/JpxEmbeddedColor": {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/Filter": "/JPXDecode"
  } } }, {}, "pdfx-4", 0);
  assertImageXObjects({ "/XObject": { "/JpxOverride": {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/Filter": "/JPXDecode",
    "/BitsPerComponent": 8, "/ColorSpace": "/DeviceRGB", "/Decode": [0, 1]
  } } }, {}, "pdfx-4", 0);
  assertImageXObjects({ "/XObject": { "/ImageStencilDefaultBpc": {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/ImageMask": true
  } } }, {}, "pdfx-1a", 0);
  assertImageXObjects({ "/XObject": { "/ImageStencilDecode": {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/ImageMask": true, "/Decode": [1, 0]
  } } }, {}, "pdfx-1a", 0);
  assertImageXObjects({ "/XObject": { "/DecodeReverse": {
    "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8,
    "/ColorSpace": "/DeviceGray", "/Decode": [1, 0], "/Interpolate": true,
    "/Intent": "/RelativeColorimetric"
  } } }, {}, "pdfx-4", 0);
  for (const [resources, profile, expected] of [
    [{ "/XObject": { "/Bad": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8 } } }, "pdfx-1a", "sin ColorSpace"],
    [{ "/XObject": { "/BadWidth": { "/Subtype": "/Image", "/Width": "1", "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray" } } }, "pdfx-1a", "Width/Height deben ser enteros PDF"],
    [{ "/XObject": { "/BadBpc": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": "8", "/ColorSpace": "/DeviceGray" } } }, "pdfx-1a", "BitsPerComponent debe ser un entero PDF"],
    [{ "/XObject": { "/BadMaskFlag": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/ImageMask": "true" } } }, "pdfx-1a", "ImageMask debe ser booleano PDF"],
    [{ "/XObject": { "/BadInterpolate": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Interpolate": 1 } } }, "pdfx-1a", "Interpolate debe ser booleano PDF"],
    [{ "/XObject": { "/BadDecodeLength": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceRGB", "/Decode": [0, 1] } } }, "pdfx-1a", "Decode debe contener pares numéricos"],
    [{ "/XObject": { "/BadDecodeType": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Decode": ["0", 1] } } }, "pdfx-1a", "Decode debe contener pares numéricos"],
    [{ "/XObject": { "/BadIntent": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Intent": "/Fast" } } }, "pdfx-1a", "Intent de imagen no es un nombre"],
    [{ "/XObject": { "/BadJpxProfile": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/Filter": "/JPXDecode" } } }, "pdfx-3", "JPXDecode requiere PDF/X-4"],
    [{ "/XObject": { "/BadStencilDecode": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/ImageMask": true, "/Decode": [0.5, 0.5] } } }, "pdfx-1a", "Decode de ImageMask debe ser exactamente"],
    [{ "/XObject": { "/BadStencilMask": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/ImageMask": true, "/Mask": [0, 1] } } }, "pdfx-1a", "ImageMask debe usar un bit"],
    [{ "/XObject": { "/BadJpxSMask": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/Filter": "/JPXDecode", "/SMaskInData": 1, "/SMask": "1 0 R" } } }, "pdfx-4", "/SMaskInData distinto de cero no puede coexistir"],
    [{ "/XObject": { "/BadMask": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ImageMask": true, "/ColorSpace": "/DeviceGray" } } }, "pdfx-1a", "ImageMask"],
    [{ "/XObject": { "/BadSoft": "3 0 R" } }, "pdfx-1a", "/SMask de imagen no permitido"],
    [{ "/XObject": { "/BadDimensions": "12 0 R" } }, "pdfx-4", "dimensiones de /SMask con /Matte deben coincidir"],
    [{ "/XObject": { "/BadMatte": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceRGB", "/SMask": "10 0 R" } } }, "pdfx-4", "/Matte de /SMask debe contener un valor numérico"],
    [{ "/XObject": { "/BadSoftMaskType": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceRGB", "/SMask": "11 0 R" } } }, "pdfx-4", "/Matte de /SMask debe contener un valor numérico"],
    [{ "/XObject": { "/BadStencilSize": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Mask": "6 0 R" } } }, "pdfx-1a", "dimensiones de máscara stencil"],
    [{ "/XObject": { "/BadStencilColor": { "/Subtype": "/Image", "/Width": 1, "/Height": 1, "/BitsPerComponent": 8, "/ColorSpace": "/DeviceGray", "/Mask": "7 0 R" } } }, "pdfx-1a", "máscara stencil /Mask debe usar un bit"],
  ]) {
    let rejected = false;
    try { assertImageXObjects(resources, objects, profile, 0); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó una máscara o imagen inválida: " + expected);
  }
  process.stdout.write("PASS PDF/X: ImageMask, máscaras explícitas, SMask y dimensiones/BPC.\n");
}
testImageMaskValidation();

function inspectPageTransparency(resources, objects, profile, pageIndex, visited = new Set(), context = "página") {
  const result = { hasSoftMask: false };
  assert(resources && typeof resources === "object" && !Array.isArray(resources),
    profile + ": Resources debe ser un diccionario PDF durante la inspección de transparencia en " + context + " " + (pageIndex + 1));
  if (visited.has(resources)) return result;
  visited.add(resources);
  const invalid = (message) => assert(profile === "pdfx-4", profile + ": " + message + " en " + context + " " + (pageIndex + 1));
  const statesReference = resources["/ExtGState"];
  const states = dereference(statesReference, objects, profile, "ExtGState " + context);
  if (statesReference !== undefined) {
    assert(states && typeof states === "object" && !Array.isArray(states),
      profile + ": /ExtGState debe ser un diccionario PDF en " + context + " " + (pageIndex + 1));
  }
  if (states) {
    for (const [name, reference] of Object.entries(states)) {
      const state = dereference(reference, objects, profile, "ExtGState " + name);
      assertOverprintState(state, profile, name);
      for (const key of ["/ca", "/CA"]) {
        if (state[key] !== undefined) {
          const alpha = state[key];
          assert(typeof alpha === "number" && Number.isFinite(alpha) && alpha >= 0 && alpha <= 1,
            profile + ": alpha " + key + " fuera del intervalo [0,1] (" + name + ")");
          if (profile !== "pdfx-4" && alpha !== 1) invalid("alpha " + key + " distinto de 1 (" + name + ")");
        }
      }
      if (state["/BM"] !== undefined) {
        const modes = Array.isArray(state["/BM"]) ? state["/BM"] : [state["/BM"]];
        if (modes.some((mode) => mode !== "/Normal" && mode !== "/Compatible")) invalid("modo de fusión no permitido (" + name + ")");
      }
      if (state["/SMask"] !== undefined && state["/SMask"] !== "/None") {
        result.hasSoftMask = true;
        invalid("máscara suave no permitida (" + name + ")");
      }
    }
  }
  const xobjects = resourceDictionary(resources, "/XObject", objects, profile, context);
  if (xobjects) {
    for (const [name, reference] of Object.entries(xobjects)) {
      const xobject = dereference(reference, objects, profile, "XObject " + name);
      assert(xobject && typeof xobject === "object" && !Array.isArray(xobject),
        profile + ": XObject " + name + " debe resolver a un diccionario PDF en " + context);
      if (xobject["/SMask"] !== undefined && xobject["/SMask"] !== "/None") {
        result.hasSoftMask = true;
        invalid("máscara suave de XObject no permitida (" + name + ")");
      }
      const groupReference = xobject["/Group"];
      if (groupReference !== undefined && groupReference !== null) {
        const group = dereference(groupReference, objects, profile, "Group XObject " + name);
        assert(group && typeof group === "object" && !Array.isArray(group),
          profile + ": /Group de XObject " + name + " debe ser un diccionario PDF");
        assert(group["/S"] === "/Transparency",
          profile + ": /Group de XObject " + name + " debe declarar /S /Transparency");
        invalid("grupo de transparencia no permitido (" + name + ")");
      }
      if (xobject["/Resources"] !== undefined) {
        const nested = dereference(xobject["/Resources"], objects, profile, "XObject Resources " + name);
        assert(nested && typeof nested === "object" && !Array.isArray(nested),
          profile + ": Resources de XObject " + name + " debe ser un diccionario PDF");
        const nestedResult = inspectPageTransparency(nested, objects, profile, pageIndex, visited, context + "/XObject " + name);
        result.hasSoftMask ||= nestedResult.hasSoftMask;
      }
    }
  }
  const patterns = resourceDictionary(resources, "/Pattern", objects, profile, context);
  if (patterns) {
    for (const [name, reference] of Object.entries(patterns)) {
      const pattern = dereference(reference, objects, profile, "Pattern " + name);
      assert(pattern && typeof pattern === "object" && !Array.isArray(pattern),
        profile + ": Pattern " + name + " debe resolver a un diccionario PDF en " + context);
      if (pattern["/Resources"] !== undefined) {
        const nested = dereference(pattern["/Resources"], objects, profile, "Pattern Resources " + name);
        assert(nested && typeof nested === "object" && !Array.isArray(nested),
          profile + ": Resources de Pattern " + name + " debe ser un diccionario PDF");
        const nestedResult = inspectPageTransparency(nested, objects, profile, pageIndex, visited, context + "/Pattern " + name);
        result.hasSoftMask ||= nestedResult.hasSoftMask;
      }
      const groupReference = pattern["/Group"];
      if (groupReference !== undefined && groupReference !== null) {
        const group = dereference(groupReference, objects, profile, "Pattern Group " + name);
        assert(group && typeof group === "object" && !Array.isArray(group),
          profile + ": /Group de Pattern " + name + " debe ser un diccionario PDF");
        assert(group["/S"] === "/Transparency",
          profile + ": /Group de Pattern " + name + " debe declarar /S /Transparency");
        invalid("grupo de transparencia en patrón no permitido (" + name + ")");
      }
    }
  }
  return result;
}

function testMalformedNestedTransparencyGroups() {
  const malformed = [[], 8, "/NotADictionary", { "/CS": "/DeviceCMYK" }];
  for (const invalidGroup of malformed) {
    for (const [key, label] of [["/XObject", "XObject"], ["/Pattern", "Pattern"]]) {
      const resources = key === "/XObject"
        ? { "/XObject": { "/Fm1": { "/Subtype": "/Form", "/Group": invalidGroup } } }
        : { "/Pattern": { "/P1": { "/Type": "/Pattern", "/PatternType": 1, "/Group": invalidGroup } } };
      let rejected = false;
      try { inspectPageTransparency(resources, {}, "pdfx-4", 0); }
      catch (error) {
        rejected = String(error).includes("/Group de " + label);
        if (!rejected) throw error;
      }
      assert(rejected, "PDF/X-4 aceptó /Group malformado en " + label);
    }
  }
  process.stdout.write("PASS PDF/X: /Group en Form XObjects y patrones debe ser un diccionario de transparencia válido.\\n");
}
testMalformedNestedTransparencyGroups();

function testFontResourceDictionaryValidation() {
  for (const invalidFonts of [[], 7, "/Invalid"]) {
    let rejected = false;
    try {
      assertResourcesFontsEmbedded({ "/Font": invalidFonts }, {}, "pdfx-1a", 0);
    } catch (error) {
      rejected = String(error).includes("diccionario Font inválido");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó /Font que no es un diccionario PDF");
  }
  assertResourcesFontsEmbedded({ "/Font": {} }, {}, "pdfx-1a", 0);
  process.stdout.write("PASS PDF/X: /Font debe ser un diccionario PDF, incluso cuando está vacío.\n");
}
testFontResourceDictionaryValidation();

function testResourceWalkerRejectsMalformedDictionaries() {
  const malformed = [[], 9, "/Resources"];
  const checks = [
    (resources) => assertResourcesColorSpaces(resources, {}, "pdfx-4", 0),
    (resources) => assertNestedFormRgbPainting(resources, {}, "pdfx-4", 0, ""),
    (resources) => assertImageXObjects(resources, {}, "pdfx-4", 0),
    (resources) => inspectPageTransparency(resources, {}, "pdfx-4", 0),
  ];
  for (const invalid of malformed) {
    for (const check of checks) {
      let rejected = false;
      try { check(invalid); }
      catch (error) {
        rejected = String(error).includes("Resources debe ser un diccionario PDF");
        if (!rejected) throw error;
      }
      assert(rejected, "Un recorrido de recursos aceptó una estructura Resources malformada");
    }
  }
  process.stdout.write("PASS PDF/X: los recorridos de color, formularios, imágenes y transparencia rechazan Resources malformados.\\n");
}
testResourceWalkerRejectsMalformedDictionaries();

function testResourceDictionaryValidation() {
  const cases = [
    ["ColorSpace root array", () => assertResourcesColorSpaces({ "/ColorSpace": [] }, {}, "pdfx-1a", 0)],
    ["XObject root array in color spaces", () => assertResourcesColorSpaces({ "/XObject": [] }, {}, "pdfx-1a", 0)],
    ["Pattern root array in color spaces", () => assertResourcesColorSpaces({ "/Pattern": [] }, {}, "pdfx-1a", 0)],
    ["XObject root scalar in image inspection", () => assertImageXObjects({ "/XObject": 7 }, {}, "pdfx-1a", 0)],
    ["XObject root array in transparency inspection", () => inspectPageTransparency({ "/XObject": [] }, {}, "pdfx-1a", 0)],
    ["Pattern root scalar in transparency inspection", () => inspectPageTransparency({ "/Pattern": "/Invalid" }, {}, "pdfx-1a", 0)],
    ["XObject entry scalar", () => inspectPageTransparency({ "/XObject": { "/Bad": 7 } }, {}, "pdfx-1a", 0)],
    ["Pattern entry scalar", () => inspectPageTransparency({ "/Pattern": { "/Bad": 7 } }, {}, "pdfx-1a", 0)],
    ["Image XObject entry scalar", () => assertImageXObjects({ "/XObject": { "/Bad": 7 } }, {}, "pdfx-1a", 0)],
    ["Nested XObject Resources scalar", () => assertResourcesColorSpaces(
      { "/XObject": { "/Form": "1 0 R" } },
      { "obj:1 0 R": { value: { "/Subtype": "/Form", "/Resources": "/Invalid" } } }, "pdfx-1a", 0)],
    ["Nested Pattern Resources scalar", () => assertResourcesColorSpaces(
      { "/Pattern": { "/P1": "2 0 R" } },
      { "obj:2 0 R": { value: { "/PatternType": 1, "/Resources": "/Invalid" } } }, "pdfx-1a", 0)],
    ["ExtGState root scalar in color spaces", () => assertResourcesColorSpaces(
      { "/ExtGState": "/Invalid" }, {}, "pdfx-1a", 0)],
    ["ExtGState entry scalar in color spaces", () => assertResourcesColorSpaces(
      { "/ExtGState": { "/GS1": 7 } }, {}, "pdfx-1a", 0)],
  ];
  for (const [label, run] of cases) {
    let rejected = false;
    try { run(); }
    catch (error) {
      rejected = String(error).includes("diccionario PDF");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó recurso gráfico malformado: " + label);
  }
  process.stdout.write("PASS PDF/X: diccionarios /ColorSpace, /XObject y /Pattern y sus entradas deben ser válidos.\\n");
}
testResourceDictionaryValidation();

function assertPageFontsEmbedded(resources, objects, profile, pageIndex, readStream = null) {
  assertResourcesFontsEmbedded(resources, objects, profile, pageIndex, new Set(), "página", readStream);
}

// Annotation appearance streams (/AP) are separate Form XObjects. They may
// carry their own Resources dictionary, so page/Form/Pattern traversal alone
// does not prove that fonts used to paint an appearance are embedded.
function isNonPrintAnnotation(annotation) {
  const flags = annotation?.["/F"] ?? 0;
  return typeof flags === "number" && Number.isSafeInteger(flags) &&
    flags >= 0 && (flags & 4) === 0;
}

function testNonPrintAnnotationFlags() {
  assert(isNonPrintAnnotation({ "/F": 0 }), "anotación sin flag Print debe clasificarse como no imprimible");
  assert(isNonPrintAnnotation({}), "el valor predeterminado de /F debe ser no imprimible");
  assert(!isNonPrintAnnotation({ "/F": 4 }), "anotación con flag Print no debe clasificarse como no imprimible");
  assert(!isNonPrintAnnotation({ "/F": "invalid" }), "flags malformados no deben activar exenciones de elementos no imprimibles");
  assert(!isNonPrintAnnotation({ "/F": "0" }), "flags numéricos en cadena no deben activar exenciones");
  assert(!isNonPrintAnnotation({ "/F": 0.5 }), "flags fraccionarios no deben activar exenciones");
  process.stdout.write("PASS PDF/X-4: clasificación de anotaciones imprimibles/no imprimibles.\\n");
}
testNonPrintAnnotationFlags();

function assertAppearanceFontsEmbedded(page, objects, profile, pageIndex, pdfPath) {
  const annotations = dereference(page.node["/Annots"], objects, profile, "Annots página " + (pageIndex + 1));
  if (annotations === undefined || annotations === null) return;
  assert(Array.isArray(annotations), profile + ": Annots inválido en página " + (pageIndex + 1));
  const visited = new Set();

  function visit(value, label, nonPrint = false) {
    if (typeof value === "string") {
      const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(value);
      if (!match) return;
      const identity = match[1] + " " + match[2] + (nonPrint ? "|non-print" : "|print");
      if (visited.has(identity)) return;
      visited.add(identity);
      const entry = indirectEntry(value, objects, profile, label);
      if (entry?.stream?.dict) {
        const dictionary = entry.stream.dict;
        if (dictionary["/Subtype"] === "/Form" || dictionary["/PatternType"] === 1) {
          const streamContent = execFileSync("qpdf", ["--show-object=" + match[1] + "," + match[2], "--filtered-stream-data", pdfPath]).toString("latin1");
          if (!(profile === "pdfx-4" && nonPrint)) {
            assertNoUnmanagedDeviceRgbPainting(streamContent, profile, "stream de apariencia (" + label + ")");
          }
        }
        const appearanceGroup = dereference(dictionary["/Group"], objects, profile, label + " Group");
        if (appearanceGroup?.["/S"] === "/Transparency") {
          assert(profile === "pdfx-4", profile + ": grupo de transparencia en apariencia no permitido (" + label + ")");
        }
        if (dictionary["/Resources"]) {
          const resources = dereference(dictionary["/Resources"], objects, profile, label + " Resources");
          const context = "apariencia " + label;
          if (!(profile === "pdfx-4" && nonPrint)) {
            assertResourcesFontsEmbedded(resources, objects, profile, pageIndex, new Set(), context);
            assertResourcesColorSpaces(resources, objects, profile, pageIndex, new Set(), context);
          }
          assertImageXObjects(resources, objects, profile, pageIndex, new Set(), context);
          inspectPageTransparency(resources, objects, profile, pageIndex, new Set(), context);
        }
        visit(dictionary, label, nonPrint);
      } else if (entry?.value !== undefined) {
        visit(entry.value, label, nonPrint);
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, label + "[" + index + "]", nonPrint));
      return;
    }
    if (!value || typeof value !== "object") return;
    const appearanceGroup = dereference(value["/Group"], objects, profile, label + " Group");
    if (appearanceGroup?.["/S"] === "/Transparency") {
      assert(profile === "pdfx-4", profile + ": grupo de transparencia en apariencia no permitido (" + label + ")");
    }
    if (value["/Resources"]) {
      const resources = dereference(value["/Resources"], objects, profile, label + " Resources");
      const context = "apariencia " + label;
      if (!(profile === "pdfx-4" && nonPrint)) {
        assertResourcesFontsEmbedded(resources, objects, profile, pageIndex, new Set(), context);
        assertResourcesColorSpaces(resources, objects, profile, pageIndex, new Set(), context);
      }
      inspectPageTransparency(resources, objects, profile, pageIndex, new Set(), context);
    }
    for (const [key, child] of Object.entries(value)) visit(child, label + "/" + key, nonPrint);
  }

  annotations.forEach((annotationReference, index) => {
    const annotation = dereference(annotationReference, objects, profile, "anotación " + (index + 1));
    if (!annotation || typeof annotation !== "object") return;
    if (annotation["/AP"] !== undefined) {
      visit(annotation["/AP"], "anotación " + (index + 1) + " /AP", isNonPrintAnnotation(annotation));
    }
  });
}

function appendAppearanceFixture(sourcePath, outputPath, profile, kind = "unembedded-font") {
  const temp = mkdtempSync(join(tmpdir(), "miconversor-pdfx-appearance-"));
  try {
    const qdfPath = join(temp, "source.qdf.pdf");
    execFileSync("qpdf", ["--qdf", "--object-streams=disable", "--stream-data=uncompress", sourcePath, qdfPath], { stdio: "pipe" });
    const qdf = readFileSync(qdfPath);
    const qdfText = qdf.toString("latin1");
    // QDF may renumber objects; resolve page references from the QDF file itself,
    // not from the original source PDF, so the incremental update targets the right object.
    const json = JSON.parse(execFileSync("qpdf", ["--json", "--json-stream-data=none", qdfPath], { encoding: "utf8" }));
    const pages = collectPageResources(json, profile);
    assert(pages.length > 0, profile + ": no se encontró página para fixture /AP");
    const pageRef = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(pages[0].reference);
    assert(pageRef, profile + ": referencia de página inválida para fixture /AP");
    const pageObject = Number(pageRef[1]);
    const pageGeneration = Number(pageRef[2]);
    const pagePattern = new RegExp("(?:^|\\n)" + pageObject + "\\s+" + pageGeneration + "\\s+obj\\s*");
    const pageMatch = pagePattern.exec(qdfText);
    assert(pageMatch, profile + ": no se pudo localizar el objeto Page en QDF");
    const dictionaryStart = pageMatch.index + pageMatch[0].length;
    const open = qdfText.indexOf("<<", dictionaryStart);
    assert(open >= 0, profile + ": diccionario Page ausente en QDF");
    let depth = 0;
    let close = -1;
    for (let i = open; i < qdfText.length - 1; i++) {
      if (qdfText[i] === "<" && qdfText[i + 1] === "<") { depth++; i++; continue; }
      if (qdfText[i] === ">" && qdfText[i + 1] === ">") {
        depth--;
        if (depth === 0) { close = i; break; }
        i++;
      }
    }
    assert(close > open, profile + ": diccionario Page no balanceado en QDF");
    let pageDictionary = qdfText.slice(open, close + 2);
    assert(!/\/Annots\b/.test(pageDictionary), profile + ": fixture base ya contiene Annots");
    const previousXref = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(qdfText);
    assert(previousXref, profile + ": no se pudo localizar startxref del fixture base");
    const root = /\/Root\s+(\d+\s+\d+\s+R)/.exec(qdfText);
    const info = /\/Info\s+(\d+\s+\d+\s+R)/.exec(qdfText);
    const fileId = /\/ID\s*(\[[^\]]+\])/.exec(qdfText);
    assert(root, profile + ": trailer base no contiene Root");
    assert(info, profile + ": trailer base no contiene Info");
    assert(fileId, profile + ": trailer base no contiene ID");
    const maxObject = Math.max(...[...qdfText.matchAll(/(?:^|\n)(\d+)\s+\d+\s+obj\b/g)].map((m) => Number(m[1])));
    const annotationId = maxObject + 1;
    const appearanceId = maxObject + 2;
    const extraId = maxObject + 3;
    const annotationRef = annotationId + " 0 R";
    const appearanceRef = appearanceId + " 0 R";
    const extraRef = extraId + " 0 R";
    // The synthetic annotation must be outside the print area; otherwise the
    // PDF/X annotation rule would reject the fixture before its /AP test runs.
    const trimMatch = /\/TrimBox\s*\[([^\]]+)\]/.exec(pageDictionary);
    assert(trimMatch, profile + ": fixture base lacks a direct TrimBox");
    const trimValues = trimMatch[1].trim().split(/\s+/).map(Number);
    assert(trimValues.length === 4 && trimValues.every(Number.isFinite),
      profile + ": fixture TrimBox is malformed");
    const insetTrim = [trimValues[0] + 50, trimValues[1] + 50, trimValues[2] - 50, trimValues[3] - 50];
    assert(insetTrim[2] > insetTrim[0] && insetTrim[3] > insetTrim[1],
      profile + ": page is too small to place a test annotation outside the TrimBox");
    pageDictionary = pageDictionary.replace(trimMatch[0], "/TrimBox [" + insetTrim.join(" ") + "]");
    // Keep appearance-only fixtures outside the effective annotation exclusion
    // area too: when the source has a BleedBox, tighten it to the same valid
    // rectangle so these tests isolate /AP behavior rather than page placement.
    const bleedMatch = /\/BleedBox\s*\[[^\]]+\]/.exec(pageDictionary);
    if (bleedMatch && kind !== "annotation-in-bleed") {
      pageDictionary = pageDictionary.replace(bleedMatch[0], "/BleedBox [" + insetTrim.join(" ") + "]");
    }
    const updatedPage = pageDictionary.slice(0, -2) + " /Annots [" + annotationRef + "] >>";
    const appearanceContent = kind === "unembedded-font"
      ? "BT /F1 12 Tf 2 12 Td (X) Tj ET"
      : kind === "transparency" || kind === "blend-mode" || kind === "invalid-alpha"
        ? "/GS1 gs"
         : kind === "transparency-group" || kind === "annotation-in-bleed"
          ? "q Q"
          : kind === "rgb-operators"
            ? "1 0 0 rg"
            : "/CS1 cs 1 0 0 scn";
    const appearanceStream = Buffer.from(appearanceContent, "latin1");
    const appearanceResources = kind === "unembedded-font"
      ? "/Font << /F1 " + extraRef + " >>"
      : kind === "transparency" || kind === "blend-mode" || kind === "invalid-alpha"
        ? "/ExtGState << /GS1 " + extraRef + " >>"
        : kind === "transparency-group" || kind === "rgb-operators" || kind === "annotation-in-bleed"
          ? ""
          : "/ColorSpace << /CS1 /DeviceRGB >>";
    const newObjects = [
      { id: pageObject, generation: pageGeneration, body: updatedPage },
      { id: annotationId, generation: 0, body: "<< /Type /Annot /Subtype /Stamp /Rect [10 10 40 30] /F 0 /AP << /N " + appearanceRef + " >> >>" },
      { id: appearanceId, generation: 0, body: "<< /Type /XObject /Subtype /Form /FormType 1 /BBox [0 0 40 20] " + (kind === "transparency-group" ? "/Group << /S /Transparency /CS /DeviceCMYK >> " : "") + "/Resources << " + appearanceResources + " >> /Length " + appearanceStream.length + " >>\nstream\n" + appearanceContent + "\nendstream" },
      { id: extraId, generation: 0, body: kind === "unembedded-font"
        ? "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
        : kind === "transparency"
          ? "<< /Type /ExtGState /ca 0.5 /CA 0.5 >>"
          : kind === "blend-mode"
            ? "<< /Type /ExtGState /ca 1 /CA 1 /BM /Multiply >>"
            : kind === "invalid-alpha"
              ? "<< /Type /ExtGState /ca 1.5 /CA 0.5 >>"
              : "<< /Type /ColorSpace /Value /DeviceRGB >>" },
    ];
    const chunks = [];
    const offsets = new Map();
    let appended = "";
    for (const object of newObjects) {
      offsets.set(object.id, qdf.length + Buffer.byteLength(appended, "latin1"));
      appended += object.id + " " + object.generation + " obj\n" + object.body + "\nendobj\n";
    }
    const xrefOffset = qdf.length + Buffer.byteLength(appended, "latin1");
    const pageOffset = offsets.get(pageObject);
    const annotationOffset = offsets.get(annotationId);
    const xref = "xref\n" +
      pageObject + " 1\n" + String(pageOffset).padStart(10, "0") + " " + String(pageGeneration).padStart(5, "0") + " n \n" +
      annotationId + " 3\n" +
      [annotationOffset, offsets.get(appearanceId), offsets.get(extraId)].map((offset) => String(offset).padStart(10, "0") + " 00000 n \n").join("");
    const trailer = "trailer\n<< /Size " + (extraId + 1) + " /Root " + root[1] + " /Info " + info[1] + " /ID " + fileId[1] + " /Prev " + previousXref[1] + " >>\nstartxref\n" + xrefOffset + "\n%%EOF\n";
    writeFileSync(outputPath, Buffer.concat([qdf, Buffer.from(appended + xref + trailer, "latin1")]));
    const mutatedJson = JSON.parse(execFileSync("qpdf", ["--json", "--json-stream-data=none", outputPath], { encoding: "utf8" }));
    const mutatedPages = collectPageResources(mutatedJson, profile);
    const mutatedAnnots = dereference(mutatedPages[0].node["/Annots"], mutatedJson.qpdf[1], profile, "Annots fixture /AP");
    assert(Array.isArray(mutatedAnnots) && mutatedAnnots.length === 1,
      profile + ": qpdf no reconoce la anotación añadida al fixture incremental");
    const mutatedAnnotation = dereference(mutatedAnnots[0], mutatedJson.qpdf[1], profile, "anotación fixture /AP");
    const mutatedAppearance = dereference(mutatedAnnotation?.["/AP"], mutatedJson.qpdf[1], profile, "AP fixture");
    assert(mutatedAppearance && typeof mutatedAppearance === "object" && mutatedAppearance["/N"],
      profile + ": qpdf no reconoce el diccionario /AP del fixture incremental");
    const appearanceEntry = indirectEntry(mutatedAppearance["/N"], mutatedJson.qpdf[1], profile, "appearance fixture /N");
    const appearanceDictionary = appearanceEntry?.value ?? appearanceEntry?.stream?.dict;
    assert(appearanceEntry?.stream && appearanceDictionary?.["/Resources"],
      profile + ": qpdf no reconoce los recursos de la apariencia incremental");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}


const PDF_ACTION_TYPES = new Set([
  "/GoTo", "/GoToR", "/GoToE", "/Launch", "/Thread", "/URI", "/Sound",
  "/Movie", "/Hide", "/Named", "/SubmitForm", "/ResetForm", "/ImportData",
  "/JavaScript", "/SetOCGState", "/Rendition", "/Trans", "/GoTo3DView",
]);

function assertNoInteractiveActions(qpdfJson, profile) {
  assert(Array.isArray(qpdfJson.qpdf) && qpdfJson.qpdf.length === 2,
    profile + ": no se puede inspeccionar el catálogo para acciones interactivas");
  const objects = qpdfJson.qpdf[1];
  const trailer = dereference(objects.trailer?.value, objects, profile, "trailer interactivo");
  const catalog = dereference(trailer?.["/Root"], objects, profile, "Catalog interactivo");
  assert(catalog && typeof catalog === "object", profile + ": Catalog ilegible");
  assert(catalog["/AcroForm"] === undefined,
    profile + ": /AcroForm no permitido; los campos de formulario interactivos no son válidos en PDF/X");

  const visited = new Set();
  function inspectValue(value, label) {
    if (typeof value === "string") {
      const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(value);
      if (!match) return;
      const identity = match[1] + " " + match[2];
      if (visited.has(identity)) return;
      visited.add(identity);
      const entry = indirectEntry(value, objects, profile, label);
      if (entry?.value !== undefined) inspectValue(entry.value, label + " (" + identity + ")");
      if (entry?.stream?.dict) inspectValue(entry.stream.dict, label + " stream dictionary (" + identity + ")");
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((child, index) => inspectValue(child, label + "[" + index + "]"));
      return;
    }
    if (!value || typeof value !== "object") return;
    if (typeof value["/S"] === "string" && PDF_ACTION_TYPES.has(value["/S"])) {
      assert(false, profile + ": acción interactiva " + value["/S"] + " no permitida en " + label);
    }
    for (const [key, child] of Object.entries(value)) inspectValue(child, label + "/" + key);
  }

  // Inspect every indirect object, not just the page tree: actions can be
  // hidden in annotation dictionaries, name trees, additional actions and forms.
  for (const [key, entry] of Object.entries(objects)) {
    if (key === "trailer") continue;
    if (entry?.value !== undefined) inspectValue(entry.value, key);
    if (entry?.stream?.dict) inspectValue(entry.stream.dict, key + " stream");
  }
}

const PDFX_FORBIDDEN_ANNOTATION_TYPES = new Set([
  "/Widget", "/Movie", "/Sound", "/3D", "/RichMedia", "/Screen", "/FileAttachment",
]);

function assertAnnotationAppearanceTransparency(annotation, objects, profile, pageIndex) {
  const appearance = dereference(annotation?.["/AP"], objects, profile,
    "AP de anotación página " + (pageIndex + 1));
  if (appearance === undefined || appearance === null) return;
  assert(appearance && typeof appearance === "object" && !Array.isArray(appearance),
    profile + ": /AP de anotación debe ser un diccionario PDF en página " + (pageIndex + 1));

  const visited = new Set();
  function inspect(value, label) {
    if (typeof value === "string") {
      const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(value);
      if (!match) return;
      const identity = match[1] + " " + match[2];
      if (visited.has(identity)) return;
      visited.add(identity);
      const entry = indirectEntry(value, objects, profile, label);
      if (entry?.stream?.dict) inspectStream(entry.stream.dict, label + " (" + identity + ")");
      else if (entry?.value !== undefined) inspect(entry.value, label + " (" + identity + ")");
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((child, index) => inspect(child, label + "[" + index + "]"));
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) inspect(child, label + "/" + key);
  }

  function inspectStream(dictionary, label) {
    const groupReference = dictionary["/Group"];
    if (groupReference !== undefined && groupReference !== null) {
      const group = dereference(groupReference, objects, profile, label + " /Group");
      assert(group && typeof group === "object" && !Array.isArray(group),
        profile + ": /Group de apariencia debe ser un diccionario PDF en " + label);
      assert(group["/S"] === "/Transparency",
        profile + ": /Group de apariencia debe declarar /S /Transparency en " + label);
      assert(profile === "pdfx-4",
        profile + ": apariencia de anotación con grupo de transparencia no permitida en página " + (pageIndex + 1) + " (" + label + ")");
    }
    const resources = dereference(dictionary["/Resources"], objects, profile, label + " /Resources");
    if (dictionary["/Resources"] !== undefined && dictionary["/Resources"] !== null) {
      assert(resources && typeof resources === "object" && !Array.isArray(resources),
        profile + ": /Resources de apariencia debe ser un diccionario PDF en " + label);
      inspectPageTransparency(resources, objects, profile, pageIndex, new Set(), label + " apariencia");
    }
  }

  inspect(appearance, "AP anotación página " + (pageIndex + 1));
}

function assertAnnotationAppearanceDictionary(annotation, objects, profile, pageIndex) {
  const reference = annotation?.["/AP"];
  if (reference === undefined || reference === null) return;
  const label = "AP de anotación página " + (pageIndex + 1);
  const appearance = dereference(reference, objects, profile, label);
  assert(appearance && typeof appearance === "object" && !Array.isArray(appearance),
    profile + ": /AP de anotación debe ser un diccionario PDF en página " + (pageIndex + 1));
  const allowed = new Set(["/N", "/R", "/D"]);
  for (const key of Object.keys(appearance)) {
    assert(allowed.has(key), profile + ": entrada " + key + " no permitida en " + label);
  }
  assert(Object.prototype.hasOwnProperty.call(appearance, "/N"),
    profile + ": /AP de anotación debe contener la apariencia normal /N en página " + (pageIndex + 1));

  function validateStream(streamReference, entryLabel) {
    assert(typeof streamReference === "string" &&
      /^(?:obj:)?\d+\s+\d+\s+R$/.test(streamReference),
      profile + ": " + entryLabel + " debe referenciar un stream Form XObject indirecto");
    const entry = indirectEntry(streamReference, objects, profile, entryLabel);
    const dictionary = entry?.stream?.dict;
    assert(dictionary && typeof dictionary === "object" && !Array.isArray(dictionary),
      profile + ": " + entryLabel + " no referencia un stream PDF");
    assert(dictionary["/Subtype"] === "/Form",
      profile + ": " + entryLabel + " debe ser un Form XObject");
    const bbox = dereference(dictionary["/BBox"], objects, profile, entryLabel + " /BBox");
    assert(Array.isArray(bbox) && bbox.length === 4 &&
      bbox.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate)) &&
      bbox[2] > bbox[0] && bbox[3] > bbox[1],
      profile + ": " + entryLabel + " requiere /BBox de cuatro números finitos con área positiva");
    if (dictionary["/Matrix"] !== undefined) {
      const matrix = dereference(dictionary["/Matrix"], objects, profile, entryLabel + " /Matrix");
      assert(Array.isArray(matrix) && matrix.length === 6 &&
        matrix.every((value) => typeof value === "number" && Number.isFinite(value)),
        profile + ": " + entryLabel + " contiene /Matrix inválida");
    }
  }

  function validateAppearanceEntry(value, key) {
    const resolved = dereference(value, objects, profile, label + " " + key);
    if (typeof value === "string" && /^(?:obj:)?\d+\s+\d+\s+R$/.test(value)) {
      const entry = indirectEntry(value, objects, profile, label + " " + key);
      if (entry?.stream) {
        validateStream(value, label + " " + key);
        return;
      }
    }
    assert(resolved && typeof resolved === "object" && !Array.isArray(resolved),
      profile + ": " + label + " " + key + " debe ser un stream Form XObject o un diccionario de estados");
    const states = Object.entries(resolved);
    assert(states.length > 0,
      profile + ": " + label + " " + key + " contiene un diccionario de estados vacío");
    for (const [state, streamReference] of states) {
      assert(state.startsWith("/"),
        profile + ": nombre de estado de apariencia inválido en " + label + " " + key);
      validateStream(streamReference, label + " " + key + " " + state);
    }
  }

  for (const key of ["/N", "/R", "/D"]) {
    if (Object.prototype.hasOwnProperty.call(appearance, key)) validateAppearanceEntry(appearance[key], key);
  }
}

function testAnnotationAppearanceDictionaryValidation() {
  const objects = {
    "obj:1 0 R": { stream: { dict: {
      "/Type": "/XObject", "/Subtype": "/Form", "/BBox": [0, 0, 20, 20],
    } } },
    "obj:2 0 R": { stream: { dict: {
      "/Type": "/XObject", "/Subtype": "/Form", "/BBox": [0, 0, 20, 20], "/Matrix": [1, 0, 0, 1, 0, 0],
    } } },
    "obj:3 0 R": { stream: { dict: {
      "/Type": "/XObject", "/Subtype": "/Form", "/BBox": [0, 0, 0, 20],
    } } },
    "obj:4 0 R": { stream: { dict: {
      "/Type": "/XObject", "/Subtype": "/Image", "/BBox": [0, 0, 20, 20],
    } } },
    "obj:5 0 R": { value: [0, 0, 20, 20] },
    "obj:6 0 R": { value: [1, 0, 0, 1, 0, 0] },
    "obj:7 0 R": { stream: { dict: {
      "/Type": "/XObject", "/Subtype": "/Form", "/BBox": "5 0 R", "/Matrix": "6 0 R",
    } } },
  };
  assertAnnotationAppearanceDictionary({ "/AP": { "/N": "1 0 R", "/R": "2 0 R" } },
    objects, "pdfx-4", 0);
  assertAnnotationAppearanceDictionary({ "/AP": { "/N": "7 0 R" } },
    objects, "pdfx-4", 0);
  assertAnnotationAppearanceDictionary({ "/AP": { "/N": { "/Off": "1 0 R", "/On": "2 0 R" } } },
    objects, "pdfx-4", 0);
  const invalid = [
    [{ "/AP": {} }, "/N"],
    [{ "/AP": { "/R": "1 0 R" } }, "/N"],
    [{ "/AP": { "/N": 7 } }, "diccionario de estados"],
    [{ "/AP": { "/N": "4 0 R" } }, "Form XObject"],
    [{ "/AP": { "/N": "3 0 R" } }, "/BBox"],
    [{ "/AP": { "/N": {} } }, "diccionario de estados vacío"],
    [{ "/AP": { "/N": { "/On": 7 } } }, "stream Form XObject indirecto"],
    [{ "/AP": { "/N": "1 0 R", "/X": "2 0 R" } }, "no permitida"],
  ];
  for (const [annotation, expected] of invalid) {
    let rejected = false;
    try { assertAnnotationAppearanceDictionary(annotation, objects, "pdfx-4", 0); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó una estructura /AP inválida: " + expected);
  }
  process.stdout.write("PASS PDF/X: /AP requiere /N y apariencias Form XObject indirectas con /BBox válido.\\n");
}
testAnnotationAppearanceDictionaryValidation();

function assertAnnotationRules(page, objects, profile, pageIndex) {
  const annotations = dereference(page.node["/Annots"], objects, profile,
    "Annots página " + (pageIndex + 1));
  if (annotations === undefined || annotations === null) return;
  assert(Array.isArray(annotations), profile + ": Annots inválido en página " + (pageIndex + 1));
  const trim = page.boxes.trim ?? page.boxes.art;
  const bleed = page.boxes.bleed;
  assert(Array.isArray(trim) && trim.length === 4 &&
    trim.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate)) &&
    trim[2] > trim[0] && trim[3] > trim[1],
    profile + ": TrimBox/ArtBox inválido al comprobar anotaciones en página " + (pageIndex + 1));
  if (bleed !== undefined && bleed !== null) {
    assert(Array.isArray(bleed) && bleed.length === 4 &&
      bleed.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate)) &&
      bleed[2] > bleed[0] && bleed[3] > bleed[1],
      profile + ": BleedBox inválido al comprobar anotaciones en página " + (pageIndex + 1));
  }
  for (let i = 0; i < annotations.length; i++) {
    const annotation = dereference(annotations[i], objects, profile,
      "anotación " + (i + 1) + " página " + (pageIndex + 1));
    assert(annotation && typeof annotation === "object" && !Array.isArray(annotation),
      profile + ": cada entrada de Annots debe resolver a un diccionario PDF en página " + (pageIndex + 1) +
        " (anotación " + (i + 1) + ")");
    // Validate the annotation object before traversing /AP so malformed scalar
    // references cannot enter appearance/resource inspection.
    assertAnnotationAppearanceTransparency(annotation, objects, profile, pageIndex);
    assertAnnotationAppearanceDictionary(annotation, objects, profile, pageIndex);
    assert(!PDFX_FORBIDDEN_ANNOTATION_TYPES.has(annotation["/Subtype"]),
      profile + ": tipo de anotación " + annotation["/Subtype"] + " no permitido en PDF/X");
    if (annotation["/F"] !== undefined) {
      assert(typeof annotation["/F"] === "number" &&
        Number.isSafeInteger(annotation["/F"]) && annotation["/F"] >= 0 &&
        annotation["/F"] <= 0xFFFFFFFF,
      profile + ": /F de anotación debe ser un entero PDF sin signo de 32 bits");
    }
    const rect = dereference(annotation["/Rect"], objects, profile,
      "Rect de anotación " + (i + 1) + " página " + (pageIndex + 1));
    assert(Array.isArray(rect) && rect.length === 4 &&
      rect.every((value) => typeof value === "number" && Number.isFinite(value)),
      profile + ": anotación " + (i + 1) + " cuatro números PDF finitos");
    const [x0, y0, x1, y1] = rect;
    assert(x1 > x0 && y1 > y0,
      profile + ": Rect de anotación " + (i + 1) + " no tiene área");
    // Ordinary annotations must remain outside the BleedBox when one is
    // defined (otherwise outside TrimBox/ArtBox). PrinterMark and TrapNet
    // are production annotations and may occupy the bleed, but never the trim.
    const isPrinterMark = annotation["/Subtype"] === "/PrinterMark";
    const isTrapNet = annotation["/Subtype"] === "/TrapNet";
    // ISO 15930 exempts TrapNet annotations from the location rule entirely.
    // PrinterMark must be outside TrimBox/ArtBox; all other annotations must
    // be outside BleedBox (or TrimBox/ArtBox when BleedBox is absent).
    if (!isTrapNet) {
      const exclusionArea = isPrinterMark ? trim : (bleed ?? trim);
      const [ax0, ay0, ax1, ay1] = exclusionArea;
      const overlapsPrintArea = x0 < ax1 && x1 > ax0 && y0 < ay1 && y1 > ay0;
      assert(!overlapsPrintArea,
        profile + ": anotación " + (i + 1) + " intersecta el área imprimible (" +
          (isPrinterMark ? "TrimBox/ArtBox" : bleed ? "BleedBox" : "TrimBox/ArtBox") + ")");
    }
  }
}

function assertPageGroupTransparency(page, objects, profile, pageIndex) {
  const reference = page.node["/Group"];
  if (reference === undefined || reference === null) return;
  const group = dereference(reference, objects, profile,
    "Group de página " + (pageIndex + 1));
  assert(group && typeof group === "object" && !Array.isArray(group),
    profile + ": /Group de página debe ser un diccionario PDF en página " + (pageIndex + 1));
  assert(group["/S"] === "/Transparency",
    profile + ": /Group de página debe declarar /S /Transparency en página " + (pageIndex + 1));
  assert(profile === "pdfx-4",
    profile + ": grupo de transparencia de página no permitido fuera de PDF/X-4 en página " + (pageIndex + 1));
}

function testMalformedPageGroupAndAppearanceDictionaries() {
  for (const invalidGroup of [[], 7, "/NotADictionary", { "/CS": "/DeviceCMYK" }, { "/S": "/Unknown" }]) {
    let rejected = false;
    try {
      assertPageGroupTransparency({ node: { "/Group": invalidGroup } }, {}, "pdfx-4", 0);
    } catch (error) {
      rejected = String(error).includes("/Group de página");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X-4 aceptó un /Group de página malformado");
  }
  for (const invalidAppearance of [[], 7, "/NotADictionary"]) {
    let rejected = false;
    try {
      assertAnnotationAppearanceTransparency({ "/AP": invalidAppearance }, {}, "pdfx-4", 0);
    } catch (error) {
      rejected = String(error).includes("/AP de anotación debe ser un diccionario PDF");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó un /AP de anotación que no es diccionario");
  }
  process.stdout.write("PASS PDF/X: /Group de página y /AP de anotación deben ser diccionarios PDF válidos.\\n");
}
testMalformedPageGroupAndAppearanceDictionaries();

function testPageGroupTransparency() {
  const objects = { "obj:1 0 R": { value: { "/S": "/Transparency", "/CS": "/DeviceCMYK" } } };
  const page = { node: { "/Group": "1 0 R" } };
  for (const profile of ["pdfx-1a", "pdfx-3"]) {
    let rejected = false;
    try { assertPageGroupTransparency(page, objects, profile, 0); }
    catch (error) {
      rejected = String(error).includes("grupo de transparencia de página no permitido");
      if (!rejected) throw error;
    }
    assert(rejected, profile + " aceptó un grupo de transparencia de página");
  }
  assertPageGroupTransparency(page, objects, "pdfx-4", 0);
  process.stdout.write("PASS PDF/X: grupos de transparencia de página solo en PDF/X-4.\\n");
}
testPageGroupTransparency();

function testAnnotationRules() {
  for (const profile of Object.keys(profiles)) {
    for (const invalidBox of [
      [0, 0, 0, 100],
      [0, 100, 100, 0],
      [0, 0, Infinity, 100],
      [0, 0, "100", 100],
    ]) {
      let rejected = false;
      try {
        assertAnnotationRules(
          { node: { "/Annots": [] }, boxes: { trim: invalidBox, art: null } },
          {}, profile, 0,
        );
      } catch (error) {
        rejected = String(error).includes("TrimBox/ArtBox inválido");
        if (!rejected) throw error;
      }
      assert(rejected, profile + ": aceptó un TrimBox/ArtBox malformado para el preflight de anotaciones");
    }
  }
  for (const profile of Object.keys(profiles)) {
    for (const reference of ["16 0 R", "17 0 R"]) {
      let rejected = false;
      try {
        assertAnnotationRules(
          { node: { "/Annots": [reference] }, boxes: { trim: [50, 50, 550, 750], art: null } },
          {
            "obj:16 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [40, 30, 10, 10], "/F": 4 } },
            "obj:17 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 10, 30], "/F": 4 } },
          }, profile, 0,
        );
      } catch (error) {
        rejected = String(error).includes("no tiene área");
        if (!rejected) throw error;
      }
      assert(rejected, profile + ": aceptó un Rect de anotación invertido o de área cero");
    }
  }
  const objects = {
    "obj:1 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 40, 30], "/F": 4 } },
    "obj:2 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [100, 100, 120, 120], "/F": 4 } },
    "obj:3 0 R": { value: { "/Subtype": "/3D", "/Rect": [10, 10, 40, 30] } },
    "obj:4 0 R": { value: { "/Subtype": "/Stamp", "/Rect": ["10", 10, 40, 30], "/F": 4 } },
    "obj:5 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, Infinity, 30], "/F": 4 } },
    "obj:6 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 40.5, 30.25], "/F": 4 } },
    "obj:7 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 40, 30], "/F": "4" } },
    "obj:8 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 40, 30], "/F": 4.5 } },
    "obj:9 0 R": { value: 42 },
    "obj:10 0 R": { value: [10, 10, 40, 30] },
    "obj:11 0 R": { value: { "/Subtype": "/Stamp", "/Rect": "10 0 R", "/F": 4 } },
    "obj:12 0 R": { value: "not-an-array" },
    "obj:13 0 R": { value: { "/Subtype": "/Stamp", "/Rect": "12 0 R", "/F": 4 } },
    "obj:14 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 40, 30], "/F": 4294967296 } },
    "obj:15 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 40, 30], "/F": -1 } },
    "obj:16 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [40, 30, 10, 10], "/F": 4 } },
    "obj:17 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [10, 10, 10, 30], "/F": 4 } },
  };
  const page = { node: { "/Annots": ["1 0 R"] }, boxes: { trim: [50, 50, 550, 750], art: null } };
  assertAnnotationRules(page, objects, "pdfx-1a", 0);
  assertAnnotationRules({ ...page, node: { "/Annots": ["6 0 R"] } }, objects, "pdfx-1a", 0);
  assertAnnotationRules({ ...page, node: { "/Annots": ["11 0 R"] } }, objects, "pdfx-1a", 0);
  for (const [reference, expected] of [
    ["2 0 R", "área imprimible"],
    ["3 0 R", "no permitido"],
    ["4 0 R", "cuatro números PDF finitos"],
    ["5 0 R", "cuatro números PDF finitos"],
    ["7 0 R", "/F de anotación debe ser un entero PDF"],
    ["8 0 R", "/F de anotación debe ser un entero PDF"],
    ["9 0 R", "cada entrada de Annots debe resolver a un diccionario PDF"],
    ["13 0 R", "cuatro números PDF finitos"],
    ["14 0 R", "entero PDF sin signo de 32 bits"],
    ["15 0 R", "entero PDF sin signo de 32 bits"],
    ["16 0 R", "no tiene área"],
    ["17 0 R", "no tiene área"],
  ]) {
    let rejected = false;
    try { assertAnnotationRules({ ...page, node: { "/Annots": [reference] } }, objects, "pdfx-1a", 0); }
    catch (error) {
      rejected = String(error).includes(expected);
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó una anotación no permitida: " + expected);
  }
  for (const profile of Object.keys(profiles)) {
    assertAnnotationRules({ ...page, node: { "/Annots": ["11 0 R"] } }, objects, profile, 0);
    for (const reference of ["9 0 R", "13 0 R"]) {
      let malformedRejected = false;
      try {
        assertAnnotationRules({ ...page, node: { "/Annots": [reference] } }, objects, profile, 0);
      } catch (error) {
        malformedRejected = String(error).includes(reference === "9 0 R"
          ? "cada entrada de Annots debe resolver a un diccionario PDF"
          : "cuatro números PDF finitos");
        if (!malformedRejected) throw error;
      }
      assert(malformedRejected, profile + ": aceptó estructura de anotación malformada " + reference);
    }
  }
  const appearanceBase = {
    "obj:20 0 R": { stream: { dict: { "/Type": "/XObject", "/Subtype": "/Form", "/Resources": {} } } },
    "obj:21 0 R": { stream: { dict: { "/Type": "/XObject", "/Subtype": "/Form",
      "/Group": "22 0 R", "/Resources": {} } } },
    "obj:22 0 R": { value: { "/S": "/Transparency", "/CS": "/DeviceCMYK" } },
    "obj:23 0 R": { stream: { dict: { "/Type": "/XObject", "/Subtype": "/Form",
      "/Resources": { "/ExtGState": { "/GS1": "24 0 R" } } } } },
    "obj:24 0 R": { value: { "/ca": 0.5 } },
  };
  for (const profile of ["pdfx-1a", "pdfx-3", "pdfx-4"]) {
    assertAnnotationAppearanceTransparency({ "/AP": { "/N": "20 0 R" } },
      appearanceBase, profile, 0);
  }
  for (const profile of ["pdfx-1a", "pdfx-3"]) {
    for (const [reference, expected] of [
      ["21 0 R", "grupo de transparencia"],
      ["23 0 R", "alpha /ca"],
    ]) {
      let rejected = false;
      try {
        assertAnnotationAppearanceTransparency({ "/AP": { "/N": reference } },
          appearanceBase, profile, 0);
      } catch (error) {
        rejected = String(error).includes(expected);
        if (!rejected) throw error;
      }
      assert(rejected, profile + ": aceptó transparencia dentro de apariencia de anotación (" + expected + ")");
    }
  }
  assertAnnotationAppearanceTransparency({ "/AP": { "/N": "21 0 R" } },
    appearanceBase, "pdfx-4", 0);
  assertAnnotationAppearanceTransparency({ "/AP": { "/N": "23 0 R" } },
    appearanceBase, "pdfx-4", 0);
  const bleedPage = {
    node: { "/Annots": ["31 0 R"] },
    boxes: { trim: [50, 50, 550, 750], bleed: [40, 40, 560, 760], art: null },
  };
  const bleedObjects = {
    "obj:31 0 R": { value: { "/Subtype": "/Stamp", "/Rect": [42, 42, 48, 48], "/F": 4 } },
    "obj:32 0 R": { value: { "/Subtype": "/PrinterMark", "/Rect": [42, 42, 48, 48], "/F": 4 } },
    "obj:33 0 R": { value: { "/Subtype": "/TrapNet", "/Rect": [42, 42, 48, 48], "/F": 4 } },
    "obj:34 0 R": { value: { "/Subtype": "/PrinterMark", "/Rect": [52, 52, 58, 58], "/F": 4 } },
  };
  for (const profile of Object.keys(profiles)) {
  let bleedRejected = false;
  try {
    assertAnnotationRules(bleedPage, bleedObjects, profile, 0);
  } catch (error) {
    bleedRejected = String(error).includes("BleedBox");
    if (!bleedRejected) throw error;
  }
  assert(bleedRejected, "PDF/X aceptó una anotación ordinaria dentro de BleedBox y fuera de TrimBox");
  assertAnnotationRules({ ...bleedPage, node: { "/Annots": ["32 0 R"] } },
    bleedObjects, profile, 0);
  assertAnnotationRules({ ...bleedPage, node: { "/Annots": ["33 0 R"] } },
    bleedObjects, profile, 0);
  const trapNetInsideTrimObjects = {
    "obj:35 0 R": { value: { "/Subtype": "/TrapNet", "/Rect": [100, 100, 120, 120], "/F": 4 } },
  };
  assertAnnotationRules({ ...bleedPage, node: { "/Annots": ["35 0 R"] } },
    trapNetInsideTrimObjects, profile, 0);
  let printerMarkTrimRejected = false;
  try {
    assertAnnotationRules({ ...bleedPage, node: { "/Annots": ["34 0 R"] } },
      bleedObjects, profile, 0);
  } catch (error) {
    printerMarkTrimRejected = String(error).includes("TrimBox/ArtBox");
    if (!printerMarkTrimRejected) throw error;
  }
  assert(printerMarkTrimRejected, "PDF/X aceptó PrinterMark dentro de TrimBox");
  }
  process.stdout.write("PASS PDF/X: anotaciones ordinarias fuera de BleedBox; PrinterMark fuera de TrimBox; TrapNet exenta de ubicación, en los tres perfiles.\\n");
  process.stdout.write("PASS PDF/X: anotaciones fuera del área imprimible y tipos multimedia rechazados.\n");
}
testAnnotationRules();

function assertPdfxObjectRestrictions(qpdfJson, profile) {
  const objects = qpdfJson.qpdf[1];
  const trailer = dereference(objects.trailer?.value, objects, profile, "trailer de restricciones");
  const catalog = dereference(trailer?.["/Root"], objects, profile, "Catalog de restricciones");
  assert(catalog && typeof catalog === "object", profile + ": Catalog ilegible para restricciones PDF/X");
  const visited = new Set();
  function inspect(value, label, streamDictionary = false) {
    if (typeof value === "string") {
      const match = /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(value);
      if (!match) return;
      const identity = match[1] + " " + match[2];
      if (visited.has(identity)) return;
      visited.add(identity);
      const entry = indirectEntry(value, objects, profile, label);
      if (entry?.value !== undefined) inspect(entry.value, label + " (" + identity + ")");
      if (entry?.stream?.dict) inspect(entry.stream.dict, label + " stream", true);
      return;
    }
    if (Array.isArray(value)) {
      for (const child of value) inspect(child, label, streamDictionary);
      return;
    }
    if (!value || typeof value !== "object") return;
    if (value["/Type"] === "/Filespec" || value["/Type"] === "/EmbeddedFile" ||
        value["/EF"] !== undefined || value["/AF"] !== undefined || value["/EmbeddedFiles"] !== undefined) {
      assert(false, profile + ": archivos incrustados/Associated Files no permitidos en " + label);
    }
    if (value["/Alternates"] !== undefined) {
      assert(false, profile + ": imágenes alternativas /Alternates no permitidas en " + label);
    }
    if (value["/Subtype"] === "/PS") {
      assert(false, profile + ": PostScript XObject no permitido en " + label);
    }
    if (value["/TR"] !== undefined || value["/TR2"] !== undefined) {
      assert(false, profile + ": curvas de transferencia /TR o /TR2 no permitidas en " + label);
    }
    if (streamDictionary) {
      const filters = Array.isArray(value["/Filter"]) ? value["/Filter"] : [value["/Filter"]];
      assert(!filters.includes("/LZWDecode"),
        profile + ": compresión LZW no permitida en " + label);
      assert(value["/F"] === undefined && value["/FFilter"] === undefined &&
        value["/FDecodeParms"] === undefined,
      profile + ": referencia a stream externo no permitida en " + label);
    }
    if (profile !== "pdfx-4" &&
        (value["/Type"] === "/OCG" || value["/Type"] === "/OCMD" || value["/OCProperties"] !== undefined)) {
      assert(false, profile + ": capas/Optional Content Groups no permitidos fuera de PDF/X-4 en " + label);
    }
    for (const [key, child] of Object.entries(value)) inspect(child, label + "/" + key, false);
  }
  if (profile !== "pdfx-4") {
    assert(catalog["/OCProperties"] === undefined,
      profile + ": Catalog /OCProperties no permitido fuera de PDF/X-4");
  }
  for (const [key, entry] of Object.entries(objects)) {
    if (key === "trailer") continue;
    if (entry?.value !== undefined) inspect(entry.value, key);
    if (entry?.stream?.dict) inspect(entry.stream.dict, key + " stream", true);
  }
}

function testPdfxObjectRestrictions() {
  const baseObjects = {
    trailer: { value: { "/Root": "1 0 R" } },
    "obj:1 0 R": { value: { "/Type": "/Catalog", "/Pages": "2 0 R" } },
    "obj:2 0 R": { value: { "/Type": "/Pages", "/Kids": [], "/Count": 0 } },
  };
  const valid = { qpdf: [{ jsonversion: 2, pdfversion: "1.4" }, baseObjects] };
  assertPdfxObjectRestrictions(valid, "pdfx-1a");
  assertPdfxObjectRestrictions(valid, "pdfx-4");
  const invalidCases = [
    [{ value: { "/Type": "/Filespec", "/EF": { "/F": "4 0 R" } } }, "archivos incrustados"],
    [{ stream: { dict: { "/Type": "/XObject", "/Subtype": "/Image", "/Filter": "/LZWDecode" } } }, "LZW"],
    [{ value: { "/Alternates": [] } }, "Alternates"],
    [{ value: { "/Subtype": "/PS" } }, "PostScript"],
    [{ value: { "/TR": "/Identity" } }, "transferencia"],
    [{ value: { "/Type": "/OCG" } }, "Optional Content"],
  ];
  for (const [entry, expected] of invalidCases) {
    const objects = { ...baseObjects, "obj:3 0 R": entry };
    let rejected = false;
    try { assertPdfxObjectRestrictions({ qpdf: [valid.qpdf[0], objects] }, "pdfx-1a"); }
    catch (error) {
      rejected = String(error).toLowerCase().includes(expected.toLowerCase());
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X-1a aceptó una restricción prohibida: " + expected);
  }
  for (const catalogAddition of [
    { "/Names": { "/EmbeddedFiles": { "/Names": [] } } },
    { "/AF": ["3 0 R"] },
  ]) {
    const objects = { ...baseObjects,
      "obj:1 0 R": { value: { "/Type": "/Catalog", "/Pages": "2 0 R", ...catalogAddition } },
    };
    let rejected = false;
    try { assertPdfxObjectRestrictions({ qpdf: [valid.qpdf[0], objects] }, "pdfx-4"); }
    catch (error) {
      rejected = String(error).includes("archivos incrustados");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X-4 aceptó un árbol de archivos incrustados o Associated Files");
  }
  const layerObjects = { ...baseObjects, "obj:3 0 R": { value: { "/Type": "/OCG" } } };
  assertPdfxObjectRestrictions({ qpdf: [valid.qpdf[0], layerObjects] }, "pdfx-4");
  process.stdout.write("PASS PDF/X: archivos incrustados, LZW, alternates, transfer curves y capas por perfil.\n");
}
testPdfxObjectRestrictions();

function testInteractiveActionDetection() {
  const base = {
    qpdf: [{ jsonversion: 2 }, {
      trailer: { value: { "/Root": "1 0 R" } },
      "obj:1 0 R": { value: { "/Type": "/Catalog", "/Pages": "2 0 R" } },
      "obj:2 0 R": { value: { "/Type": "/Pages", "/Kids": [], "/Count": 0 } },
    }],
  };
  assertNoInteractiveActions(base, "pdfx-1a");
  for (const [profile, action] of [
    ["pdfx-1a", { "/S": "/JavaScript", "/JS": "app.alert('x')" }],
    ["pdfx-3", { "/S": "/URI", "/URI": "https://example.invalid/" }],
    ["pdfx-4", { "/S": "/Launch", "/F": "payload.exe" }],
  ]) {
    const objects = { ...base.qpdf[1],
      "obj:3 0 R": { value: action },
    };
    const invalid = { qpdf: [base.qpdf[0], objects] };
    let rejected = false;
    try { assertNoInteractiveActions(invalid, profile); }
    catch (error) {
      rejected = String(error).includes("acción interactiva");
      if (!rejected) throw error;
    }
    assert(rejected, profile + ": se aceptó una acción interactiva " + action["/S"]);
  }
  const formObjects = { ...base.qpdf[1],
    "obj:1 0 R": { value: { "/Type": "/Catalog", "/Pages": "2 0 R", "/AcroForm": { "/Fields": [] } } },
  };
  let formRejected = false;
  try { assertNoInteractiveActions({ qpdf: [base.qpdf[0], formObjects] }, "pdfx-4"); }
  catch (error) {
    formRejected = String(error).includes("/AcroForm no permitido");
    if (!formRejected) throw error;
  }
  assert(formRejected, "PDF/X-4 aceptó /AcroForm");
  process.stdout.write("PASS PDF/X: acciones interactivas y AcroForm rechazados en los tres perfiles.\n");
}
testInteractiveActionDetection();


function decodeQpdfString(value) {
  if (typeof value !== "string") return null;
  if (value.startsWith("u:")) return value.slice(2);
  if (value.startsWith("b:")) return Buffer.from(value.slice(2), "base64").toString("latin1");
  return value;
}


function xmpFixtureForProfile(profile) {
  const expected = profiles[profile];
  const isPdfx4 = profile === "pdfx-4";
  // Declare both namespaces in test XML so cross-namespace mutations remain
  // well-formed and the parser rejects them for the actual profile mismatch.
  const pdfxNamespace = ' xmlns:pdfx="http://ns.adobe.com/pdfx/1.3/"';
  const pdfxVersion = isPdfx4 ? "" :
    "<pdfx:GTS_PDFXVersion>" + expected.id + "</pdfx:GTS_PDFXVersion>";
  const pdfxidNamespace = ' xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/"';
  const pdfxidVersion = isPdfx4
    ? "<pdfxid:GTS_PDFXVersion>" + expected.id + "</pdfxid:GTS_PDFXVersion>"
    : "";
  return '<?xpacket begin="x"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"' + pdfxNamespace + pdfxidNamespace + '><pdf:Trapped>False</pdf:Trapped><xmpMM:DocumentID>uuid:12345678-1234-4234-8234-123456789abc</xmpMM:DocumentID><xmpMM:InstanceID>uuid:22345678-1234-4234-8234-123456789abc</xmpMM:InstanceID><xmpMM:VersionID>1</xmpMM:VersionID><xmpMM:RenditionClass>default</xmpMM:RenditionClass>' + pdfxVersion + pdfxidVersion + '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
}

function assertXmpMetadata(xml, profile, expected, expectedTrapped = null) {
  const parser = [
    "import sys, re, xml.etree.ElementTree as ET",
    "data = sys.stdin.buffer.read()",
    "upper = data.upper()",
    "if b'<!DOCTYPE' in upper or b'<!ENTITY' in upper: raise ValueError('DTD/entity declarations are not permitted in XMP')",
    "root = ET.fromstring(data)",
    "if root.tag != '{adobe:ns:meta/}xmpmeta': raise ValueError('root element is not x:xmpmeta')",
    "rdf = root.find('{http://www.w3.org/1999/02/22-rdf-syntax-ns#}RDF')",
    "if rdf is None: raise ValueError('missing rdf:RDF element')",
    "pdfx = '{http://ns.adobe.com/pdfx/1.3/}'",
    "pdfxid = '{http://www.npes.org/pdfx/ns/id/}'",
    "pdfns = '{http://ns.adobe.com/pdf/1.3/}'",
    "xmpmmns = '{http://ns.adobe.com/xap/1.0/mm/}'",
    "values = {}",
    "for node in rdf.iter(): values.setdefault(node.tag, []).append((node.text or '').strip())",
    "profile = sys.argv[1]",
    "expected = sys.argv[2]",
    "pdfx_tags = [tag for tag in values if tag.startswith(pdfx)]",
    "pdfxid_tags = [tag for tag in values if tag.startswith(pdfxid)]",
    "if profile == 'pdfx-4':",
    "    if values.get(pdfxid + 'GTS_PDFXVersion', []) != [expected]: raise ValueError('pdfxid:GTS_PDFXVersion missing, duplicated, or inconsistent')",
    "    if any(tag != pdfxid + 'GTS_PDFXVersion' for tag in pdfxid_tags): raise ValueError('pdfxid namespace may contain only GTS_PDFXVersion')",
    "    if pdfx_tags: raise ValueError('legacy pdfx namespace must not be used for PDF/X-4')",
    "else:",
    "    if values.get(pdfx + 'GTS_PDFXVersion', []) != [expected]: raise ValueError('pdfx:GTS_PDFXVersion missing, duplicated, or inconsistent')",
    "    if any(tag != pdfx + 'GTS_PDFXVersion' for tag in pdfx_tags): raise ValueError('legacy pdfx namespace may contain only GTS_PDFXVersion for 2003 profiles')",
    "    if pdfxid_tags: raise ValueError('pdfxid namespace is reserved for PDF/X-4 and later profiles')",
    "if any(tag.endswith('GTS_PDFXConformance') for tag in values): raise ValueError('GTS_PDFXConformance is not valid for the supported profiles')",
    "trapped = sys.argv[3]",
    "trapped_values = values.get(pdfns + 'Trapped', [])",
    "if trapped == 'any':",
    "    if len(trapped_values) != 1 or trapped_values[0] not in ('True', 'False'): raise ValueError('pdf:Trapped missing, duplicated, or invalid')",
    "elif trapped not in ('True', 'False') or trapped_values != [trapped]: raise ValueError('pdf:Trapped missing, duplicated, invalid, or inconsistent with Info')",
    "document_ids = values.get(xmpmmns + 'DocumentID', [])",
    "instance_ids = values.get(xmpmmns + 'InstanceID', [])",
    "version_ids = values.get(xmpmmns + 'VersionID', [])",
    "rendition_classes = values.get(xmpmmns + 'RenditionClass', [])",
    "uuid_pattern = r'uuid:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'",
    "if len(document_ids) != 1 or not re.fullmatch(uuid_pattern, document_ids[0]): raise ValueError('xmpMM:DocumentID missing, duplicated, or not a UUID URI')",
    "if len(instance_ids) != 1 or not re.fullmatch(uuid_pattern, instance_ids[0]): raise ValueError('xmpMM:InstanceID missing, duplicated, or not a UUID URI')",
    "if len(version_ids) != 1 or not version_ids[0]: raise ValueError('xmpMM:VersionID missing, duplicated, or empty')",
    "if len(rendition_classes) != 1 or not rendition_classes[0]: raise ValueError('xmpMM:RenditionClass missing, duplicated, or empty')",
  ].join("\n");
  try {
    execFileSync("python3", ["-c", parser, profile, expected.id, expectedTrapped ?? "any"], {
      input: Buffer.from(xml), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    const detail = String(error.stderr ?? error.message ?? error).trim().split("\n").slice(-1)[0];
    assert(false, profile + ": XMP no es XML/RDF válido o su identificación PDF/X es incorrecta: " + detail);
  }
}

function testXmpMetadataValidation() {
  for (const profile of Object.keys(profiles)) {
    const expected = profiles[profile];
    const valid = xmpFixtureForProfile(profile);
    assertXmpMetadata(valid, profile, expected);
    const versionTag = profile === "pdfx-4" ? "pdfxid:GTS_PDFXVersion" : "pdfx:GTS_PDFXVersion";
    const versionElement = "<" + versionTag + ">" + expected.id + "</" + versionTag + ">";
    const missingId = valid.replace(versionElement, "");
    const conformanceNamespace = profile === "pdfx-4" ? "pdfxid" : "pdfx";
    const extraConformance = valid.replace("</rdf:Description>",
      "<" + conformanceNamespace + ":GTS_PDFXConformance>" + expected.id + "</" +
      conformanceNamespace + ":GTS_PDFXConformance></rdf:Description>");
    const wrongNamespace = profile === "pdfx-4"
      ? valid.replace("pdfxid:GTS_PDFXVersion", "pdfx:GTS_PDFXVersion")
      : valid.replace("pdfx:GTS_PDFXVersion", "pdfxid:GTS_PDFXVersion");
    const invalidCases = [
      valid.replace("</rdf:RDF>", ""),
      missingId,
      extraConformance,
      wrongNamespace,
      valid.replace("<pdf:Trapped>False</pdf:Trapped>", ""),
      valid.replace("<pdf:Trapped>False</pdf:Trapped>", "<pdf:Trapped>Maybe</pdf:Trapped>"),
      valid.replace("<xmpMM:DocumentID>uuid:12345678-1234-4234-8234-123456789abc</xmpMM:DocumentID>", ""),
      valid.replace("uuid:12345678-1234-4234-8234-123456789abc", "not-a-uuid"),
      valid.replace("<xmpMM:InstanceID>uuid:22345678-1234-4234-8234-123456789abc</xmpMM:InstanceID>", ""),
      valid.replace("<xmpMM:VersionID>1</xmpMM:VersionID>", ""),
      valid.replace("</rdf:RDF>", "<!DOCTYPE x [<!ENTITY x \"boom\">]></rdf:RDF>"),
    ];
    for (const invalid of invalidCases) {
      let rejected = false;
      try { assertXmpMetadata(invalid, profile, expected); }
      catch (error) { rejected = String(error).includes("XMP no es XML/RDF válido"); if (!rejected) throw error; }
      assert(rejected, profile + ": XMP malformado o identificación PDF/X incompatible fue aceptado");
    }
  }
  process.stdout.write("PASS PDF/X: identificación XMP específica por perfil, XML/RDF válido y rechazo de DTD.\\n");
}

function assertPdfHeaderVersion(bytes, profile, expected) {
  assert(Buffer.isBuffer(bytes) && bytes.length >= 8,
    profile + ": PDF truncado antes de la cabecera de versión");
  const header = bytes.subarray(0, 8).toString("latin1");
  const match = /^%PDF-(\d)\.(\d)(?:\r?\n|$)/.exec(header);
  assert(match, profile + ": cabecera PDF ausente o malformada en el inicio del archivo");
  const actual = match[1] + "." + match[2];
  assert(actual === expected.version,
    profile + ": versión de cabecera PDF " + actual + " incompatible; se requiere " + expected.version);
}

function testPdfHeaderVersionValidation() {
  for (const [header, expectedVersion, valid] of [
    ["%PDF-1.4\n", "1.4", true],
    ["%PDF-1.6\r\n", "1.6", true],
    ["%PDF-1.5\n", "1.4", false],
    ["%PDF-1.7\n", "1.6", false],
    ["not-a-pdf", "1.4", false],
  ]) {
    let rejected = false;
    try {
      assertPdfHeaderVersion(Buffer.from(header, "latin1"), "pdfx-test", { version: expectedVersion });
    } catch (error) {
      rejected = String(error).includes("cabecera PDF");
      if (!rejected) throw error;
    }
    assert(valid ? !rejected : rejected,
      "La cabecera PDF " + JSON.stringify(header) + " no produjo el resultado esperado");
  }
  process.stdout.write("PASS PDF/X: versión real de cabecera verificada antes de normalización qpdf.\n");
}
testPdfHeaderVersionValidation();

function pdfVersionIsAtMost(actualVersion, maximumVersion) {
  const actual = /^(\d+)\.(\d)$/.exec(actualVersion);
  const maximum = /^(\d+)\.(\d)$/.exec(maximumVersion);
  if (!actual || !maximum) return false;
  const actualMajor = Number(actual[1]);
  const maximumMajor = Number(maximum[1]);
  if (!Number.isSafeInteger(actualMajor) || !Number.isSafeInteger(maximumMajor)) return false;
  const actualMinor = Number(actual[2]);
  const maximumMinor = Number(maximum[2]);
  return actualMajor < maximumMajor ||
    (actualMajor === maximumMajor && actualMinor <= maximumMinor);
}

function assertCatalogPdfVersion(catalog, profile, expected) {
  const override = catalog["/Version"];
  if (override === undefined) return;
  assert(typeof override === "string" && /^\/\d+\.\d$/.test(override),
    profile + ": Catalog /Version debe ser un nombre de versión PDF válido");
  const version = override.slice(1);
  assert(pdfVersionIsAtMost(version, expected.version),
    profile + ": Catalog /Version " + override + " excede el máximo PDF " + expected.version + " permitido por el perfil");
}

function testCatalogPdfVersionValidation() {
  assertCatalogPdfVersion({}, "pdfx-1a", profiles["pdfx-1a"]);
  assertCatalogPdfVersion({ "/Version": "/1.6" }, "pdfx-4", profiles["pdfx-4"]);
  for (const [catalog, profile, label] of [
    [{ "/Version": "/1.5" }, "pdfx-1a", "PDF/X-1a"],
    [{ "/Version": "/1.7" }, "pdfx-4", "PDF/X-4"],
    [{ "/Version": "/latest" }, "pdfx-4", "malformed"],
    [{ "/Version": "/1.04" }, "pdfx-4", "multi-digit minor"],
  ]) {
    let rejected = false;
    try { assertCatalogPdfVersion(catalog, profile, profiles[profile]); }
    catch (error) {
      rejected = String(error).includes("Catalog /Version");
      if (!rejected) throw error;
    }
    assert(rejected, label + " aceptó un Catalog /Version incompatible");
  }
  process.stdout.write("PASS PDF/X: versión efectiva del Catalog no excede el máximo del perfil.\n");
}
testCatalogPdfVersionValidation();

function outputIntentAlternateComponentCount(value, objects, profile, depth = 0) {
  assert(depth <= 8, profile + ": /Alternate ICC excede la profundidad permitida");
  value = dereference(value, objects, profile, "ICC /Alternate");
  if (typeof value === "string") {
    return ({ "/DeviceGray": 1, "/DeviceRGB": 3, "/DeviceCMYK": 4,
      "/CalGray": 1, "/CalRGB": 3, "/Lab": 3 })[value] ?? null;
  }
  if (!Array.isArray(value)) return null;
  switch (value[0]) {
    case "/CalGray": return 1;
    case "/CalRGB":
    case "/Lab": return 3;
    case "/Indexed":
    case "/I":
    case "/Separation": return 1;
    case "/DeviceN":
      return Array.isArray(value[1]) && value[1].length > 0 ? value[1].length : null;
    case "/ICCBased": {
      const entry = indirectEntry(value[1], objects, profile, "ICC /Alternate");
      const count = entry?.stream?.dict?.["/N"];
      return typeof count === "number" && Number.isInteger(count) && count >= 1 && count <= 15 ? count : null;
    }
    default: return null;
  }
}

function isValidPdfDate(value) {
  if (typeof value !== "string") return false;
  const match = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(Z|([+-])(\d{2})'(\d{2})')?$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = match[2] === undefined ? null : Number(match[2]);
  const day = match[3] === undefined ? null : Number(match[3]);
  const hour = match[4] === undefined ? null : Number(match[4]);
  const minute = match[5] === undefined ? null : Number(match[5]);
  const second = match[6] === undefined ? null : Number(match[6]);
  if (year < 1 || year > 9999) return false;
  if (month !== null && (month < 1 || month > 12)) return false;
  if (day !== null) {
    if (month === null || day < 1) return false;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (day > days[month - 1]) return false;
  }
  if (hour !== null && (hour < 0 || hour > 23)) return false;
  if (minute !== null && (minute < 0 || minute > 59)) return false;
  if (second !== null && (second < 0 || second > 59)) return false;
  if (match[8] !== undefined) {
    const offsetHours = Number(match[9]);
    const offsetMinutes = Number(match[10]);
    if (offsetHours > 23 || offsetMinutes > 59) return false;
  }
  return true;
}

function testPdfDateValidation() {
  for (const valid of [
    "D:2026",
    "D:202612",
    "D:20261215",
    "D:20261215000000Z",
    "D:20261215000000+03'00'",
    "D:20240229000000-03'30'",
  ]) {
    assert(isValidPdfDate(valid), "fecha PDF válida rechazada: " + valid);
  }
  for (const invalid of [
    "20261215",
    "D:00000000",
    "D:20261315",
    "D:20260230",
    "D:20260431",
    "D:20261215246000Z",
    "D:20261215006000Z",
    "D:20261215000060Z",
    "D:20261215000000+24'00'",
    "D:20261215000000+01'60'",
    "D:20261215000000+0100",
  ]) {
    assert(!isValidPdfDate(invalid), "fecha PDF inválida aceptada: " + invalid);
  }
  process.stdout.write("PASS PDF/X: CreationDate y ModDate usan fechas PDF válidas y rangos gregorianos.\\n");
}
testPdfDateValidation();

function assertCatalogOutputIntentAndInfo(qpdfJson, profile, expected, metadataXml) {
  const objects = qpdfJson.qpdf[1];
  const trailer = dereference(objects.trailer?.value, objects, profile, "trailer PDF/X");
  const catalog = dereference(trailer?.["/Root"], objects, profile, "Catalog PDF/X");
  assert(catalog && typeof catalog === "object" && !Array.isArray(catalog), profile + ": Catalog no resoluble como diccionario PDF");
  assertCatalogPdfVersion(catalog, profile, expected);
  const intents = dereference(catalog["/OutputIntents"], objects, profile, "Catalog /OutputIntents");
  assert(Array.isArray(intents) && intents.length > 0,
    profile + ": Catalog debe contener un array /OutputIntents no vacío");
  const resolvedIntents = intents.map((reference, index) => {
    const value = dereference(reference, objects, profile, "OutputIntent " + (index + 1) + " del Catalog");
    assert(value && typeof value === "object" && !Array.isArray(value) &&
      value["/Type"] === "/OutputIntent" && typeof value["/S"] === "string" && value["/S"].startsWith("/"),
      profile + ": cada entrada /OutputIntents debe ser un diccionario /Type /OutputIntent con /S de tipo nombre");
    return value;
  });
  const pdfxIntents = resolvedIntents.filter((value) => value["/S"] === "/GTS_PDFX");
  assert(pdfxIntents.length === 1,
    profile + ": Catalog debe contener exactamente un OutputIntent /GTS_PDFX (puede incluir otros OutputIntent para estándares distintos)");
  const intent = pdfxIntents[0];
  const condition = intent["/OutputConditionIdentifier"];
  assert(typeof decodeQpdfString(condition) === "string" && decodeQpdfString(condition).trim().length > 0,
    profile + ": OutputConditionIdentifier ausente o vacío en el OutputIntent real");
  const profileEntry = indirectEntry(intent["/DestOutputProfile"], objects, profile, "DestOutputProfile del Catalog");
  assert(profileEntry?.stream, profile + ": DestOutputProfile del Catalog no es un stream ICC incrustado");
  const profileDictionary = profileEntry.stream.dict;
  assert(profileDictionary && typeof profileDictionary === "object" && !Array.isArray(profileDictionary), profile + ": DestOutputProfile debe tener un diccionario PDF válido");
  assert(typeof profileDictionary?.["/N"] === "number" &&
    Number.isInteger(profileDictionary["/N"]) && profileDictionary["/N"] === 4,
    profile + ": DestOutputProfile real debe declarar /N 4 para CMYK (entero PDF, no cadena ni valor fraccionario)");
  if (profileDictionary?.["/Alternate"] !== undefined) {
    assert(outputIntentAlternateComponentCount(profileDictionary["/Alternate"], objects, profile) === 4,
      profile + ": DestOutputProfile /Alternate debe ser un espacio válido de cuatro componentes");
  }

  const infoReference = trailer?.["/Info"];
  const info = infoReference === undefined
    ? null
    : dereference(infoReference, objects, profile, "trailer /Info");
  if (profile !== "pdfx-4") {
    assert(info && typeof info === "object" && !Array.isArray(info), profile + ": falta diccionario /Info obligatorio en el trailer");
  } else if (infoReference !== undefined) {
    assert(info && typeof info === "object" && !Array.isArray(info), profile + ": diccionario /Info presente pero ilegible");
  }
  if (info) {
    const requiredInfoKeys = ["/Title", "/Creator", "/Producer", "/CreationDate", "/ModDate"];
    for (const key of requiredInfoKeys) {
      if (profile !== "pdfx-4" || Object.prototype.hasOwnProperty.call(info, key)) {
        const value = decodeQpdfString(info[key]);
        assert(typeof value === "string" && value.trim().length > 0,
          profile + ": " + key + " ausente o vacío en el diccionario /Info real");
        if (key === "/CreationDate" || key === "/ModDate") {
          assert(isValidPdfDate(value),
            profile + ": " + key + " debe usar la sintaxis de fecha PDF y valores de calendario válidos; recibido: " + value);
        }
      }
    }
    if (profile !== "pdfx-4" || Object.prototype.hasOwnProperty.call(info, "/Trapped")) {
      assert(info["/Trapped"] === "/True" || info["/Trapped"] === "/False",
        profile + ": /Trapped debe ser /True o /False en el diccionario /Info real");
    }
    if (profile !== "pdfx-4" || Object.prototype.hasOwnProperty.call(info, "/GTS_PDFXVersion")) {
      assert(decodeQpdfString(info["/GTS_PDFXVersion"]) === expected.id,
        profile + ": /GTS_PDFXVersion incorrecto o ausente en el diccionario /Info real");
    }
    assert(!Object.prototype.hasOwnProperty.call(info, "/GTS_PDFXConformance"),
      profile + ": /GTS_PDFXConformance no está permitido para estos perfiles");
  }
  const fileId = trailer?.["/ID"];
  assert(Array.isArray(fileId) && fileId.length === 2 &&
    fileId.every((item) => typeof decodeQpdfString(item) === "string" && decodeQpdfString(item).length > 0),
  profile + ": trailer /ID debe contener dos identificadores no vacíos");

  const metadataEntry = indirectEntry(catalog["/Metadata"], objects, profile, "Catalog /Metadata");
  assert(metadataEntry?.stream && metadataEntry.stream.dict?.["/Type"] === "/Metadata" &&
    metadataEntry.stream.dict?.["/Subtype"] === "/XML",
  profile + ": Catalog debe referenciar un stream /Metadata /XML real");
  assert(typeof metadataXml === "string" && metadataXml.length > 0,
    profile + ": no se pudo leer el stream XMP real del Catalog");
  const infoTrapped = info && (info["/Trapped"] === "/True" || info["/Trapped"] === "/False")
    ? (info["/Trapped"] === "/True" ? "True" : "False")
    : null;
  assertXmpMetadata(metadataXml, profile, expected, infoTrapped);
}

function testCatalogOutputIntentValidation() {
  for (const profile of Object.keys(profiles)) {
  const expected = profiles[profile];
  const objects = {
    trailer: { value: { "/Root": "1 0 R", "/Info": "2 0 R", "/ID": ["id-one", "id-two"] } },
    "obj:1 0 R": { value: { "/Type": "/Catalog", "/OutputIntents": ["3 0 R"], "/Metadata": "5 0 R" } },
    "obj:2 0 R": { value: {
      "/Title": "Fixture", "/Creator": "CI", "/Producer": "CI",
      "/CreationDate": "D:20261215000000Z", "/ModDate": "D:20261215000000Z",
      "/Trapped": "/False", "/GTS_PDFXVersion": expected.id,
    } },
    "obj:3 0 R": { value: {
      "/Type": "/OutputIntent", "/S": "/GTS_PDFX",
      "/OutputConditionIdentifier": "FOGRA39", "/DestOutputProfile": "4 0 R",
    } },
    "obj:4 0 R": { stream: { dict: { "/N": 4, "/Alternate": "/DeviceCMYK" } } },
    "obj:5 0 R": { stream: { dict: { "/Type": "/Metadata", "/Subtype": "/XML" } } },
  };
  objects["obj:2 0 R"].value["/GTS_PDFXVersion"] = "u:" + expected.id;
  objects["obj:2 0 R"].value["/Title"] = "u:Fixture";
  objects["obj:2 0 R"].value["/Creator"] = "u:CI";
  objects["obj:2 0 R"].value["/Producer"] = "u:CI";
  objects["obj:2 0 R"].value["/CreationDate"] = "u:D:20261215000000Z";
  objects["obj:2 0 R"].value["/ModDate"] = "u:D:20261215000000Z";
  objects["obj:3 0 R"].value["/OutputConditionIdentifier"] = "u:FOGRA39";
  const valid = { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, objects] };
  const xmpFixture = xmpFixtureForProfile(profile);
  assertCatalogOutputIntentAndInfo(valid, profile, expected, xmpFixture);
  const additionalOutputIntentObjects = {
    ...objects,
    "obj:1 0 R": { value: { ...objects["obj:1 0 R"].value, "/OutputIntents": ["3 0 R", "6 0 R"] } },
    "obj:6 0 R": { value: {
      "/Type": "/OutputIntent", "/S": "/GTS_PDFA1",
      "/OutputConditionIdentifier": "u:FOGRA39", "/DestOutputProfile": "4 0 R",
    } },
  };
  assertCatalogOutputIntentAndInfo(
    { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, additionalOutputIntentObjects] },
    profile, expected, xmpFixture);
  const duplicatePdfxIntentObjects = {
    ...additionalOutputIntentObjects,
    "obj:6 0 R": { value: {
      "/Type": "/OutputIntent", "/S": "/GTS_PDFX",
      "/OutputConditionIdentifier": "u:Duplicate",
      "/DestOutputProfile": "4 0 R",
    } },
  };
  let duplicatePdfxRejected = false;
  try {
    assertCatalogOutputIntentAndInfo(
      { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, duplicatePdfxIntentObjects] },
      profile, expected, xmpFixture);
  } catch (error) {
    duplicatePdfxRejected = String(error).includes("exactamente un OutputIntent /GTS_PDFX");
    if (!duplicatePdfxRejected) throw error;
  }
  assert(duplicatePdfxRejected, profile + ": el preflight aceptó dos OutputIntent /GTS_PDFX");
  const malformedAdditionalIntentObjects = {
    ...additionalOutputIntentObjects,
    "obj:6 0 R": { value: { "/Type": "/Catalog", "/S": "/GTS_PDFA1" } },
  };
  let malformedAdditionalIntentRejected = false;
  try {
    assertCatalogOutputIntentAndInfo(
      { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, malformedAdditionalIntentObjects] },
      profile, expected, xmpFixture);
  } catch (error) {
    malformedAdditionalIntentRejected = String(error).includes("cada entrada /OutputIntents debe ser un diccionario");
    if (!malformedAdditionalIntentRejected) throw error;
  }
  assert(malformedAdditionalIntentRejected,
    profile + ": el preflight aceptó una entrada adicional /OutputIntents que no es /Type /OutputIntent");

  const infoWithLegacyConformance = {
    ...objects,
    "obj:2 0 R": {
      value: { ...objects["obj:2 0 R"].value, "/GTS_PDFXConformance": "u:PDF/X-1a:2003" },
    },
  };
  let legacyConformanceRejected = false;
  try {
    assertCatalogOutputIntentAndInfo(
      { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, infoWithLegacyConformance] },
      profile, expected, xmpFixture);
  } catch (error) {
    legacyConformanceRejected = String(error).includes("GTS_PDFXConformance no está permitido");
    if (!legacyConformanceRejected) throw error;
  }
  assert(legacyConformanceRejected, profile + ": el preflight aceptó GTS_PDFXConformance de PDF/X-1a:2001 en un perfil soportado");

  if (profile === "pdfx-4") {
    const { "/Info": _ignoredInfo, ...trailerWithoutInfo } = objects.trailer.value;
    const noInfoObjects = { ...objects, trailer: { value: trailerWithoutInfo } };
    assertCatalogOutputIntentAndInfo(
      { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, noInfoObjects] },
      profile, expected, xmpFixture);
  }

  // /Alternate is optional for an ICC profile stream. A valid CMYK profile
  // without that fallback must not be rejected by a PDF/X preflight.
  const optionalAlternateObjects = {
    ...objects,
    "obj:4 0 R": { stream: { dict: { "/N": 4 } } },
  };
  assertCatalogOutputIntentAndInfo(
    { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, optionalAlternateObjects] }, profile, expected, xmpFixture);
  const fourComponentAlternateObjects = {
    ...objects,
    "obj:4 0 R": { stream: { dict: { "/N": 4,
      "/Alternate": ["/DeviceN", ["/Cyan", "/Magenta", "/Yellow", "/Black"],
        "/DeviceCMYK", "6 0 R"] } } },
  };
  assertCatalogOutputIntentAndInfo(
    { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, fourComponentAlternateObjects] }, profile, expected, xmpFixture);
  const indirectAlternateObjects = {
    ...objects,
    "obj:4 0 R": { stream: { dict: { "/N": 4, "/Alternate": "7 0 R" } } },
    "obj:7 0 R": { value: ["/DeviceN", ["/Cyan", "/Magenta", "/Yellow", "/Black"],
      "/DeviceCMYK", "6 0 R"] },
  };
  assertCatalogOutputIntentAndInfo(
    { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, indirectAlternateObjects] }, profile, expected, xmpFixture);

  for (const [dictionary, expectedMessage] of [
    [{ "/N": 3, "/Alternate": "/DeviceCMYK" }, "debe declarar /N 4"],
    [{ "/N": "4", "/Alternate": "/DeviceCMYK" }, "debe declarar /N 4"],
    [{ "/N": 4.5, "/Alternate": "/DeviceCMYK" }, "debe declarar /N 4"],
    [{ "/N": 4, "/Alternate": "/DeviceRGB" }, "/Alternate debe ser un espacio válido de cuatro componentes"],
  ]) {
    const invalidIccObjects = {
      ...objects,
      "obj:4 0 R": { stream: { dict: dictionary } },
    };
    let iccRejected = false;
    try {
      assertCatalogOutputIntentAndInfo(
        { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, invalidIccObjects] }, profile, expected, xmpFixture);
    } catch (error) {
      iccRejected = String(error).includes(expectedMessage);
      if (!iccRejected) throw error;
    }
    assert(iccRejected, "PDF/X aceptó diccionario ICC inválido: " + expectedMessage);
  }

  const invalidObjects = { ...objects,
    "obj:1 0 R": { value: { "/Type": "/Catalog", "/OutputIntents": [], "/Metadata": "5 0 R" } },
  };
  let rejected = false;
  try { assertCatalogOutputIntentAndInfo({ qpdf: [{ jsonversion: 2, pdfversion: expected.version }, invalidObjects] }, profile, expected, xmpFixture); }
  catch (error) {
    rejected = String(error).includes("array /OutputIntents no vacío");
    if (!rejected) throw error;
  }
  assert(rejected, "PDF/X aceptó un Catalog sin OutputIntent real aunque otro objeto pudiera contenerlo");
  process.stdout.write("PASS " + profile + ": OutputIntent, ICC, Info, ID y XMP comprobados desde Catalog/trailer reales.\\n");
  }
}
testCatalogOutputIntentValidation();

function testCatalogDictionaryShapeValidation() {
  for (const profile of Object.keys(profiles)) {
    const expected = profiles[profile];
    const base = {
      trailer: { value: { "/Root": "1 0 R", "/Info": "2 0 R", "/ID": ["id-one", "id-two"] } },
      "obj:1 0 R": { value: { "/Type": "/Catalog", "/OutputIntents": ["3 0 R"], "/Metadata": "5 0 R" } },
      "obj:2 0 R": { value: {
        "/Title": "u:Fixture", "/Creator": "u:CI", "/Producer": "u:CI",
        "/CreationDate": "u:D:20261215000000Z", "/ModDate": "u:D:20261215000000Z",
        "/Trapped": "/False", "/GTS_PDFXVersion": "u:" + expected.id,
      } },
      "obj:3 0 R": { value: {
        "/Type": "/OutputIntent", "/S": "/GTS_PDFX",
        "/OutputConditionIdentifier": "u:FOGRA39", "/DestOutputProfile": "4 0 R",
      } },
      "obj:4 0 R": { stream: { dict: { "/N": 4, "/Alternate": "/DeviceCMYK" } } },
      "obj:5 0 R": { stream: { dict: { "/Type": "/Metadata", "/Subtype": "/XML" } } },
    };
    const xmp = xmpFixtureForProfile(profile);
    const cases = [
      [{ ...base, "obj:1 0 R": { value: [] } }, "Catalog no resoluble como diccionario PDF"],
      [{ ...base, "obj:2 0 R": { value: [] } }, profile === "pdfx-4" ? "diccionario /Info presente pero ilegible" : "diccionario /Info obligatorio"],
      [{ ...base, "obj:3 0 R": { value: [] } }, "cada entrada /OutputIntents debe ser un diccionario"],
      [{ ...base, "obj:4 0 R": { stream: { dict: [] } } }, "DestOutputProfile debe tener un diccionario PDF válido"],
    ];
    for (const [objects, expectedMessage] of cases) {
      let rejected = false;
      try {
        assertCatalogOutputIntentAndInfo(
          { qpdf: [{ jsonversion: 2, pdfversion: expected.version }, objects] },
          profile, expected, xmp);
      } catch (error) {
        rejected = String(error).includes(expectedMessage);
        if (!rejected) throw error;
      }
      assert(rejected, profile + ": preflight aceptó un diccionario Catalog/Info/OutputIntent/ICC malformado");
    }
  }
  process.stdout.write("PASS PDF/X: Catalog, Info, OutputIntent e ICC deben ser diccionarios PDF reales.\n");
}
testCatalogDictionaryShapeValidation();

function assertIccProfileIntegrity(bytes, profile) {
  assert(Buffer.isBuffer(bytes) && bytes.length >= 132,
    profile + ": perfil ICC truncado antes de la tabla de tags");
  const declaredSize = bytes.readUInt32BE(0);
  assert(declaredSize >= 132 && declaredSize === bytes.length,
    profile + ": tamaño ICC declarado debe coincidir exactamente con la longitud del stream");
  assert(bytes.toString("latin1", 36, 40) === "acsp",
    profile + ": firma ICC acsp ausente");
  const [year, month, day, hour, minute, second] =
    [24, 26, 28, 30, 32, 34].map((offset) => bytes.readUInt16BE(offset));
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  assert(year >= 1 && month >= 1 && month <= 12 &&
    day >= 1 && day <= (daysInMonth[month - 1] ?? 0) &&
    hour <= 23 && minute <= 59 && second <= 59,
  profile + ": fecha/hora de creación ICC inválida (YYYY:MM:DD hh:mm:ss)");
  assert([2, 4].includes(bytes[8]) &&
    (bytes[9] >> 4) <= 9 && (bytes[9] & 0x0f) <= 9,
    profile + ": versión ICC no admitida o codificada fuera de BCD; se requiere ICC v2 o v4");
  assert(bytes[10] === 0 && bytes[11] === 0,
    profile + ": bytes reservados de versión ICC (10-11) deben ser cero");
  assert(bytes.toString("latin1", 12, 16) === "prtr",
    profile + ": el perfil ICC de OutputIntent no es de clase output (prtr)");
  assert(bytes.toString("latin1", 16, 20) === "CMYK",
    profile + ": el perfil ICC incrustado no es CMYK");
  assert(["Lab ", "XYZ "].includes(bytes.toString("latin1", 20, 24)),
    profile + ": PCS ICC no es Lab ni XYZ");
  // ICC PCS illuminant is D50, encoded as signed 15.16 fixed-point XYZ.
  const pcsIlluminant = [68, 72, 76].map((offset) =>
    Math.round((bytes.readInt32BE(offset) / 65536) * 10000) / 10000);
  assert(pcsIlluminant[0] === 0.9642 &&
    pcsIlluminant[1] === 1.0000 &&
    pcsIlluminant[2] === 0.8249,
  profile + ": iluminante PCS ICC debe redondear a D50 (0.9642, 1.0000, 0.8249)");
  const profileFlags = bytes.readUInt32BE(44);
  // ICC.1 reserves every profile-flag bit except EMBEDDED (bit 0) and
  // USEDINDEPENDENTLY (bit 1); reserved bits must be zero.
  assert((profileFlags & ~0x3) === 0,
    profile + ": bits reservados de ICC profile flags deben ser cero");
  const renderingIntent = bytes.readUInt32BE(64);
  assert(renderingIntent <= 3,
    profile + ": rendering intent ICC fuera del intervalo definido [0,3]");
  assert(bytes.subarray(100, 128).every((byte) => byte === 0),
    profile + ": bytes reservados de cabecera ICC deben ser cero");

  const tagCount = bytes.readUInt32BE(128);
  const tableEnd = 132 + tagCount * 12;
  assert(Number.isSafeInteger(tagCount) && tagCount > 0 && tableEnd <= declaredSize,
    profile + ": tabla de tags ICC truncada o cantidad de tags inválida");
  const signatures = new Set();
  const spans = [];
  for (let index = 0; index < tagCount; index++) {
    const offset = 132 + index * 12;
    const signature = bytes.toString("latin1", offset, offset + 4);
    assert(/^[\x20-\x7e]{4}$/.test(signature),
      profile + ": firma de tag ICC inválida en posición " + index);
    assert(!signatures.has(signature),
      profile + ": firma de tag ICC duplicada " + signature);
    signatures.add(signature);
    const dataOffset = bytes.readUInt32BE(offset + 4);
    const dataSize = bytes.readUInt32BE(offset + 8);
    assert(dataOffset >= tableEnd && dataOffset % 4 === 0 && dataSize >= 8 &&
      dataOffset + dataSize <= declaredSize,
    profile + ": tag ICC " + signature + " apunta fuera del perfil o está mal alineado");
    const typeSignature = bytes.toString("latin1", dataOffset, dataOffset + 4);
    assert(/^[\x20-\x7e]{4}$/.test(typeSignature),
      profile + ": firma de tipo de tag ICC inválida en " + signature);
    assert(bytes.subarray(dataOffset + 4, dataOffset + 8).every((byte) => byte === 0),
      profile + ": bytes reservados del tipo de tag ICC deben ser cero en " + signature);
    const expectedTagTypes = {
      desc: ["desc", "mluc"],
      cprt: ["text", "mluc"],
      wtpt: ["XYZ "],
    };
    if (expectedTagTypes[signature]) {
      assert(expectedTagTypes[signature].includes(typeSignature),
        profile + ": tipo de datos ICC incompatible para el tag " + signature +
        " (se recibió " + typeSignature + ")");
    }
    spans.push({ signature, start: dataOffset, end: dataOffset + dataSize });
  }
  // ICC.1:2022 8.2 and 8.5.2: common and N-component output-profile tags.
  const requiredTags = ["desc", "cprt", "wtpt"];
  // ICC.1:2022 8.5.2 applies the full N-component LUT tag set to v4.4.
  // Earlier v2/v4 revisions remain supported under their respective rules.
  if (bytes[8] === 4 && (bytes[9] >> 4) === 4) {
    requiredTags.push("A2B0", "A2B1", "A2B2", "B2A0", "B2A1", "B2A2", "gamt");
  }
  for (const signature of requiredTags) {
    assert(signatures.has(signature),
      profile + ": perfil ICC de salida CMYK carece del tag obligatorio " + signature);
  }
  spans.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let index = 1; index < spans.length; index++) {
    const previous = spans[index - 1];
    const current = spans[index];
    const shared = previous.start === current.start && previous.end === current.end;
    assert(shared || current.start >= previous.end,
      profile + ": datos de tags ICC se solapan parcialmente (" +
      previous.signature + "/" + current.signature + ")");
  }

  // ICC.1:2022 (v4.4), 7.1.2 and 7.3.1: unique tag data elements form
  // one contiguous sequence immediately after the tag table. Each element
  // may have up to three NULL pad bytes to reach the next 4-byte boundary.
  if (bytes[8] === 4 && (bytes[9] >> 4) === 4) {
    const uniqueSpans = spans.filter((span, index) =>
      index === 0 || span.start !== spans[index - 1].start ||
      span.end !== spans[index - 1].end);
    let expectedOffset = tableEnd;
    for (const span of uniqueSpans) {
      assert(span.start === expectedOffset,
        profile + ": tabla ICC v4.4 debe contener datos contiguos, sin huecos");
      const paddingLength = (4 - (span.end - span.start) % 4) % 4;
      const paddedEnd = span.end + paddingLength;
      assert(paddedEnd <= declaredSize,
        profile + ": relleno de alineación ICC v4.4 fuera del perfil");
      assert(bytes.subarray(span.end, paddedEnd).every((byte) => byte === 0),
        profile + ": bytes de relleno ICC v4.4 deben ser nulos");
      expectedOffset = paddedEnd;
    }
    assert(expectedOffset === declaredSize,
      profile + ": el último tag ICC v4.4 debe terminar al final del perfil");
  }
}

function testIccProfileIntegrity() {
  const tags = ["desc", "cprt", "wtpt", "A2B0", "A2B1", "A2B2",
    "B2A0", "B2A1", "B2A2", "gamt"];
  const tableEnd = 132 + tags.length * 12;
  const align4 = (size) => (size + 3) & ~3;
  const tagTypes = {
    desc: { type: "desc", size: 13 },
    cprt: { type: "text", size: 9 },
    wtpt: { type: "XYZ ", size: 20 },
    A2B0: { type: "mAB ", size: 28 },
    A2B1: { type: "mAB ", size: 28 },
    A2B2: { type: "mAB ", size: 28 },
    B2A0: { type: "mBA ", size: 28 },
    B2A1: { type: "mBA ", size: 28 },
    B2A2: { type: "mBA ", size: 28 },
    gamt: { type: "curv", size: 12 },
  };
  const offsets = new Map();
  let totalSize = tableEnd;
  for (const tag of tags) {
    offsets.set(tag, totalSize);
    totalSize += align4(tagTypes[tag].size);
  }
  const makeProfile = () => {
    const bytes = Buffer.alloc(totalSize);
    bytes.writeUInt32BE(bytes.length, 0);
    bytes[8] = 4;
    bytes[9] = 0x40;
    bytes.write("prtr", 12, "latin1");
    bytes.write("CMYK", 16, "latin1");
    bytes.write("XYZ ", 20, "latin1");
    bytes.write("acsp", 36, "latin1");
    [2026, 12, 15, 12, 30, 0].forEach((value, index) => bytes.writeUInt16BE(value, 24 + index * 2));
    bytes.writeUInt32BE(0x0000f6d6, 68);
    bytes.writeUInt32BE(0x00010000, 72);
    bytes.writeUInt32BE(0x0000d32d, 76);
    bytes.writeUInt32BE(tags.length, 128);
    tags.forEach((tag, index) => {
      const entry = 132 + index * 12;
      const data = offsets.get(tag);
      const spec = tagTypes[tag];
      bytes.write(tag, entry, "latin1");
      bytes.writeUInt32BE(data, entry + 4);
      bytes.writeUInt32BE(spec.size, entry + 8);
      bytes.write(spec.type, data, "latin1");
      if (tag === "desc") {
        bytes.writeUInt32BE(1, data + 8);
        bytes[data + 12] = 0;
      } else if (tag === "wtpt") {
        bytes.writeUInt32BE(0x0000f6d6, data + 8);
        bytes.writeUInt32BE(0x00010000, data + 12);
        bytes.writeUInt32BE(0x0000d32d, data + 16);
      } else if (tag === "gamt") {
        bytes.writeUInt32BE(0, data + 8);
      } else if (tag.startsWith("A2B") || tag.startsWith("B2A")) {
        bytes[data + 8] = 4;
        bytes[data + 9] = 3;
        bytes[data + 10] = 2;
      }
    });
    return bytes;
  };
  assertIccProfileIntegrity(makeProfile(), "pdfx-4");
  const leapDayProfile = makeProfile();
  [2024, 2, 29].forEach((value, index) => leapDayProfile.writeUInt16BE(value, 24 + index * 2));
  assertIccProfileIntegrity(leapDayProfile, "pdfx-4-leap-day");
  // Older profiles retain the common required tags without imposing v4.4 LUT requirements.
  const legacy = makeProfile();
  legacy[8] = 2;
  legacy[9] = 0;
  for (let index = 3; index < 10; index++) legacy.write("x" + index + "!!", 132 + index * 12, "latin1");
  assertIccProfileIntegrity(legacy, "pdfx-4-legacy");
  const invalidCases = [
    [bytes => bytes.writeUInt32BE(0xffffffff, 128), "tabla de tags ICC truncada"],
    [bytes => bytes.writeUInt32BE(bytes.length - 4, 0), "tamaño ICC declarado debe coincidir exactamente"],
    [bytes => bytes.writeUInt32BE(bytes.length + 4, 0), "tamaño ICC declarado debe coincidir exactamente"],
    [bytes => bytes.write("desc", 144, "latin1"), "firma de tag ICC duplicada"],
    [bytes => bytes.writeUInt32BE(179, 136), "mal alineado"],
    [bytes => bytes.writeUInt32BE(1, 8), "versión ICC no admitida"],
    [bytes => { bytes[9] = 0xfa; }, "codificada fuera de BCD"],
    [bytes => { bytes[10] = 1; }, "bytes reservados de versión ICC"],
    [bytes => { bytes[11] = 1; }, "bytes reservados de versión ICC"],
    [bytes => bytes.writeUInt32BE(4, 64), "rendering intent ICC fuera"],
    [bytes => bytes.writeUInt32BE(0x00000004, 44), "bits reservados de ICC profile flags"],
    [bytes => bytes.writeUInt32BE(0x80000000, 44), "bits reservados de ICC profile flags"],
    [bytes => bytes.writeUInt32BE(0x0000f600, 68), "iluminante PCS ICC debe redondear a D50"],
    [bytes => bytes.writeUInt32BE(0x00010100, 72), "iluminante PCS ICC debe redondear a D50"],
    [bytes => bytes.writeUInt32BE(0x0000d000, 76), "iluminante PCS ICC debe redondear a D50"],
    [bytes => { bytes[100] = 1; }, "bytes reservados de cabecera ICC"],
    [bytes => bytes.writeUInt16BE(0, 24), "fecha/hora de creación ICC inválida"],
    [bytes => bytes.writeUInt16BE(13, 26), "fecha/hora de creación ICC inválida"],
    [bytes => { bytes.writeUInt16BE(2025, 24); bytes.writeUInt16BE(2, 26); bytes.writeUInt16BE(29, 28); }, "fecha/hora de creación ICC inválida"],
    [bytes => bytes.writeUInt16BE(24, 30), "fecha/hora de creación ICC inválida"],
    [bytes => bytes.writeUInt16BE(60, 32), "fecha/hora de creación ICC inválida"],
    [bytes => bytes.writeUInt16BE(60, 34), "fecha/hora de creación ICC inválida"],
    [bytes => bytes.write("desc", offsets.get("wtpt"), "latin1"), "tipo de datos ICC incompatible para el tag wtpt"],
    [bytes => bytes.write("bad!", offsets.get("desc") + 4, "latin1"), "bytes reservados del tipo de tag ICC"],
    [bytes => bytes.writeUInt32BE(1, 136), "fuera del perfil"],
    [bytes => bytes.writeUInt32BE(24, 132 + 3 * 12 + 8), "datos contiguos, sin huecos"],
    [bytes => { bytes[offsets.get("desc") + 13] = 1; }, "bytes de relleno ICC v4.4 deben ser nulos"],
    [bytes => bytes.writeUInt32BE(8, 132 + 9 * 12 + 8), "último tag ICC v4.4 debe terminar al final"],
    ...["desc", "cprt", "wtpt", "A2B0", "A2B1", "A2B2",
      "B2A0", "B2A1", "B2A2", "gamt"].map((tag, index) => [
      bytes => bytes.write("miss", 132 + index * 12, "latin1"),
      "carece del tag obligatorio " + tag
    ]),
  ];
  for (const [mutate, expected] of invalidCases) {
    const bytes = makeProfile();
    mutate(bytes);
    let rejected = false;
    try { assertIccProfileIntegrity(bytes, "pdfx-4"); }
    catch (error) { rejected = String(error).includes(expected); if (!rejected) throw error; }
    assert(rejected, "PDF/X aceptó un perfil ICC inválido: " + expected);
  }
  const withTrailingBytes = Buffer.concat([makeProfile(), Buffer.alloc(4)]);
  withTrailingBytes.writeUInt32BE(withTrailingBytes.length, 0);
  let trailingBytesRejected = false;
  try { assertIccProfileIntegrity(withTrailingBytes, "pdfx-4"); }
  catch (error) {
    trailingBytesRejected = String(error).includes("último tag ICC v4.4 debe terminar al final");
    if (!trailingBytesRejected) throw error;
  }
  assert(trailingBytesRejected, "PDF/X aceptó bytes sobrantes después del último tag ICC v4.4");
  process.stdout.write("PASS PDF/X: cabecera ICC, tags obligatorios, offsets, alineación y solapamientos.\\n");
}
testIccProfileIntegrity();

function parsePageBox(value, label, profile, pageIndex) {
  if (value === undefined || value === null) return null;
  assert(Array.isArray(value) && value.length === 4,
    profile + ": " + label + " inválido en página " + (pageIndex + 1));
  const values = value.slice();
  assert(values.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate)),
    profile + ": " + label + " contiene coordenadas que no son números PDF finitos en página " + (pageIndex + 1));
  assert(values[2] > values[0] && values[3] > values[1],
    profile + ": " + label + " sin área en página " + (pageIndex + 1));
  return values;
}

function testPageBoxNumericTypes() {
  assert(JSON.stringify(parsePageBox([0, 0, 612, 792], "MediaBox", "pdfx-test", 0)) ===
    JSON.stringify([0, 0, 612, 792]), "MediaBox numérico válido rechazado");
  assert(JSON.stringify(parsePageBox([0, 0, 612.5, 792], "MediaBox", "pdfx-test", 0)) ===
    JSON.stringify([0, 0, 612.5, 792]), "coordenadas PDF reales válidas rechazadas");
  for (const invalid of [
    ["0", 0, 612, 792],
    [0, 0, "612", 792],
    [0, 0, Infinity, 792],
    [0, 0, NaN, 792],
  ]) {
    let rejected = false;
    try { parsePageBox(invalid, "MediaBox", "pdfx-test", 0); }
    catch (error) {
      rejected = String(error).includes("coordenadas que no son números PDF finitos");
      if (!rejected) throw error;
    }
    assert(rejected, "PDF/X aceptó coordenadas de caja que no son números PDF finitos");
  }
  process.stdout.write("PASS PDF/X: coordenadas de cajas deben ser números PDF finitos, sin coerción.\\n");
}
testPageBoxNumericTypes();

function inspect(path, profile) {
  const expected = profiles[profile];
  assert(expected, "perfil desconocido: " + profile);
  assertPdfHeaderVersion(readFileSync(path), profile, expected);
  const qpdfJson = JSON.parse(execFileSync("qpdf", ["--json", "--json-stream-data=none", path], { encoding: "utf8" }));
  const temp = mkdtempSync(join(tmpdir(), "miconversor-pdfx-"));
  try {
    const qdf = join(temp, "document.qdf.pdf");
    execFileSync("qpdf", ["--qdf", "--object-streams=disable", "--stream-data=uncompress", path, qdf], { stdio: "pipe" });
    const qdfBytes = readFileSync(qdf);
    const pdf = qdfBytes.toString("latin1");
    assert(pdf.startsWith("%PDF-" + expected.version), profile + ": versión PDF incorrecta; se esperaba " + expected.version);
    assert(/\/Type\s*\/Catalog\b/.test(pdf), profile + ": falta Catalog");
    assert(/\/Type\s*\/OutputIntent\b/.test(pdf), profile + ": falta OutputIntent");
    assert(/\/S\s*\/GTS_PDFX\b/.test(pdf), profile + ": OutputIntent no usa GTS_PDFX");
    assert(/\/DestOutputProfile\s+\d+\s+\d+\s+R/.test(pdf), profile + ": falta referencia al ICC de salida");
    assert(/\/N\s+4\b/.test(pdf), profile + ": falta perfil ICC CMYK de cuatro componentes");
    const outputIntents = [...pdf.matchAll(/\/Type\s*\/OutputIntent\b/g)];
    const pdfxIntents = [...pdf.matchAll(/\/S\s*\/GTS_PDFX\b/g)];
    assert(outputIntents.length >= 1 && pdfxIntents.length === 1,
      profile + ": debe existir exactamente un OutputIntent GTS_PDFX (se permiten otros OutputIntent de estándares distintos)");
    // Resolve the ICC through the original qpdf JSON object graph. QDF may renumber
    // objects, so references parsed from the normalized copy must not be reused
    // against the original input file.
    const qpdfObjects = qpdfJson.qpdf?.[1];
    assert(qpdfObjects && qpdfJson.qpdf?.[0]?.jsonversion === 2, profile + ": qpdf JSON v2 no disponible para resolver el OutputIntent");
    const trailerJson = dereference(qpdfObjects.trailer?.value, qpdfObjects, profile, "trailer ICC");
    const catalogJson = dereference(trailerJson?.["/Root"], qpdfObjects, profile, "Catalog ICC");
    const intentsJson = dereference(catalogJson?.["/OutputIntents"], qpdfObjects, profile, "OutputIntents ICC");
    assert(Array.isArray(intentsJson) && intentsJson.length > 0, profile + ": OutputIntent ICC no resoluble desde Catalog");
    const pdfxIntentReferences = intentsJson.filter((reference, index) =>
      dereference(reference, qpdfObjects, profile, "OutputIntent ICC " + (index + 1))?.["/S"] === "/GTS_PDFX");
    assert(pdfxIntentReferences.length === 1,
      profile + ": Catalog debe contener exactamente un OutputIntent /GTS_PDFX");
    const intentJson = dereference(pdfxIntentReferences[0], qpdfObjects, profile, "OutputIntent ICC");
    const iccReference = intentJson?.["/DestOutputProfile"];
    const iccEntry = indirectEntry(iccReference, qpdfObjects, profile, "DestOutputProfile ICC");
    assert(iccEntry?.stream && iccEntry.stream.dict, profile + ": DestOutputProfile no referencia un stream ICC resoluble");
    const iccDictionary = iccEntry.stream.dict;
    assert(typeof iccDictionary["/N"] === "number" && Number.isInteger(iccDictionary["/N"]) &&
      iccDictionary["/N"] === 4,
      profile + ": diccionario ICC no declara cuatro componentes CMYK como entero PDF");
    if (iccDictionary["/Alternate"] !== undefined) {
      assert(outputIntentAlternateComponentCount(iccDictionary["/Alternate"], qpdfObjects, profile) === 4,
        profile + ": ICC /Alternate debe ser un espacio válido de cuatro componentes");
    }
    const iccObjectNumber = String(iccReference).replace(/^obj:/, "").trim().split(" ")[0];
    assert(Number.isSafeInteger(Number(iccObjectNumber)) && Number(iccObjectNumber) > 0,
      profile + ": referencia ICC de OutputIntent no tiene número de objeto válido");
    const iccBytes = execFileSync("qpdf", ["--show-object=" + iccObjectNumber, "--filtered-stream-data", path], { maxBuffer: 64 * 1024 * 1024 });
    assertIccProfileIntegrity(iccBytes, profile);
    assert(/\/OutputConditionIdentifier\s*(?:\(\s*[^)]|<\s*[0-9A-Fa-f])/.test(pdf), profile + ": OutputConditionIdentifier vacío");

    if (profile !== "pdfx-4") {
      assert(pdf.includes("/GTS_PDFXVersion (" + expected.id + ")"), profile + ": identificación PDF/X incorrecta o ausente en Info");
    }
    if (profile !== "pdfx-4") {
      assert(/\/Trapped\s*\/(?:True|False)\b/.test(pdf), profile + ": falta /Trapped en Info");
      assert(/\/Title\s*(?:\(|<)/.test(pdf), profile + ": falta Title en Info");
      assert(/\/Creator\s*(?:\(|<)/.test(pdf), profile + ": falta Creator en Info");
      assert(/\/Producer\s*(?:\(|<)/.test(pdf), profile + ": falta Producer en Info");
      assert(/\/CreationDate\s*\(/.test(pdf) && /\/ModDate\s*\(/.test(pdf), profile + ": faltan CreationDate o ModDate en Info");
    }
    assert(/\/ID\s*\[\s*<[0-9A-Fa-f]+>\s*<[0-9A-Fa-f]+>\s*\]/.test(pdf), profile + ": falta identificador de archivo en trailer");
    assert(!/\/Encrypt\b/.test(pdf), profile + ": el cifrado no está permitido en PDF/X");

    if (profile === "pdfx-4") {
      assert(pdf.includes("<pdfxid:GTS_PDFXVersion>" + expected.id + "</pdfxid:GTS_PDFXVersion>"), profile + ": identificación XMP incorrecta o ausente");
    } else {
      assert(pdf.includes("<pdfx:GTS_PDFXVersion>" + expected.id + "</pdfx:GTS_PDFXVersion>"), profile + ": identificación XMP del esquema pdfx incorrecta o ausente");
      assert(!pdf.includes("<pdfxid:"), profile + ": pdfxid no debe utilizarse para los perfiles PDF/X 2003");
    }
    assert(!pdf.includes("/GTS_PDFXConformance"), profile + ": GTS_PDFXConformance no debe aparecer en los perfiles soportados");
    assert(/\/Type\s*\/Metadata\b/.test(pdf), profile + ": falta stream XMP");

    // Inspect only page content streams for painting operators; searching the entire
    // PDF also scans ICC/XMP/font streams and can produce unrelated matches.
    assertNoInteractiveActions(qpdfJson, profile);
    assertPdfxObjectRestrictions(qpdfJson, profile);
    assertSpotColorAlternatesConsistent(qpdfJson, profile);
    const metadataRef = catalogJson["/Metadata"];
    const metadataMatch = typeof metadataRef === "string" && /^(?:obj:)?(\d+)\s+\d+\s+R$/.exec(metadataRef);
    assert(metadataMatch, profile + ": referencia Catalog/Metadata inválida");
    const metadataXml = execFileSync("qpdf", ["--show-object=" + metadataMatch[1], "--filtered-stream-data", path],
      { maxBuffer: 8 * 1024 * 1024 }).toString("utf8");
    assertCatalogOutputIntentAndInfo(qpdfJson, profile, expected, metadataXml);
    const inheritedPageResources = collectPageResources(qpdfJson, profile);
    const pageListing = execFileSync("qpdf", ["--show-pages", path], { encoding: "utf8" });
    const pageContentRefs = [];
    let currentPage = null;
    let inContent = false;
    for (const line of pageListing.split(/\r?\n/)) {
      if (/^\s*page\s+\d+:/i.test(line)) {
        currentPage = [];
        pageContentRefs.push(currentPage);
        inContent = false;
        continue;
      }
      if (/^\s*content:\s*$/i.test(line)) { inContent = true; continue; }
      if (inContent && currentPage) {
        const ref = /^\s*(\d+)\s+\d+\s+R\s*$/.exec(line);
        if (ref) currentPage.push(ref[1]);
      }
    }
    const pageCount = [...pdf.matchAll(/\/Type\s*\/Page\b/g)].length;
    assert(pageCount > 0 && pageContentRefs.length === pageCount, profile + ": qpdf y el árbol de páginas discrepan en el número de páginas");
    assert(inheritedPageResources.length === pageCount, profile + ": qpdf JSON y el árbol de páginas discrepan en el número de páginas");
    const pageTransparency = inheritedPageResources.map((page, pageIndex) => {
      assertPageFontsEmbedded(page.resources, qpdfJson.qpdf[1], profile, pageIndex,
        (reference, description) => {
          const match = typeof reference === "string" && /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(reference);
          assert(match, profile + ": referencia CMap inválida en " + description);
          return execFileSync("qpdf", ["--show-object=" + match[1] + "," + match[2], "--filtered-stream-data", path],
            { maxBuffer: 64 * 1024 * 1024 });
        });
      assertAppearanceFontsEmbedded(page, qpdfJson.qpdf[1], profile, pageIndex, path);
      assertResourcesColorSpaces(page.resources, qpdfJson.qpdf[1], profile, pageIndex, new Set(), "página",
        (reference, description) => {
          const match = typeof reference === "string" && /^(?:obj:)?(\d+)\s+(\d+)\s+R$/.exec(reference);
          assert(match, profile + ": referencia FunctionType 4 inválida en " + description);
          return execFileSync("qpdf", ["--show-object=" + match[1] + "," + match[2], "--filtered-stream-data", path],
            { maxBuffer: 64 * 1024 * 1024 });
        });
      assertNestedFormRgbPainting(page.resources, qpdfJson.qpdf[1], profile, pageIndex, path);
      assertImageXObjects(page.resources, qpdfJson.qpdf[1], profile, pageIndex);
      const pageGroup = dereference(page.node["/Group"], qpdfJson.qpdf[1], profile, "Group página " + (pageIndex + 1));
      if (pageGroup?.["/S"] === "/Transparency") {
        assert(profile === "pdfx-4", profile + ": grupo de transparencia de página no permitido en página " + (pageIndex + 1));
      }
      return inspectPageTransparency(page.resources, qpdfJson.qpdf[1], profile, pageIndex);
    });
    assert(pageContentRefs.every((refs) => refs.length > 0), profile + ": una o más páginas carecen de streams de contenido resolubles");
    const pageContents = pageContentRefs.map((refs, pageIndex) => {
      const streams = refs.map((ref) =>
        execFileSync("qpdf", ["--show-object=" + ref, "--filtered-stream-data", path]).toString("latin1")
      );
      assert(streams.some((stream) => stream.trim().length > 0), profile + ": página " + (pageIndex + 1) + " sin contenido efectivo");
      return streams.join("\\n");
    });
    const pageContent = pageContents.join("\\n");
    assertNoUnmanagedDeviceRgbPainting(pageContent, profile, "contenido de página");
    assert(/\/CS\d+ cs 0\.85 scn/.test(pageContent), profile + ": el stream de página debe usar el espacio Separation con el tint 0.85");
    assert(/\/CS\d+ cs 0\.55 0\.7 0\.3 0\.6 0\.2 0\.8 0\.4 0\.9 scn/.test(pageContent), profile + ": el stream de página debe usar los ocho tintes DeviceN");


    const pages = pageCount;
    assert(pages === 2, profile + ": el fixture multipágina debe contener exactamente dos páginas");
    const pageBoxes = inheritedPageResources.map((page, pageIndex) => {
      assertAnnotationRules(page, qpdfJson.qpdf[1], profile, pageIndex);
      assertPageGroupTransparency(page, qpdfJson.qpdf[1], profile, pageIndex);
      return {
        media: parsePageBox(page.boxes.media, "MediaBox", profile, pageIndex),
        crop: parsePageBox(page.boxes.crop, "CropBox", profile, pageIndex),
        trim: parsePageBox(page.boxes.trim, "TrimBox", profile, pageIndex),
        bleed: parsePageBox(page.boxes.bleed, "BleedBox", profile, pageIndex),
        art: parsePageBox(page.boxes.art, "ArtBox", profile, pageIndex),
      };
    });
    const contains = (outer, inner) => inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];
    for (let i = 0; i < pages; i++) {
      const { media: m, crop: cropBox, trim: t, bleed: b, art: a } = pageBoxes[i];
      assert(m, profile + ": MediaBox ausente incluso tras resolver herencia en página " + (i + 1));
      if (cropBox) assert(contains(m, cropBox), profile + ": CropBox fuera de MediaBox en página " + (i + 1));
      assert(Boolean(t) !== Boolean(a), profile + ": cada página debe tener TrimBox o ArtBox, pero no ambos (página " + (i + 1) + ")");
      const productionBox = t ?? a;
      assert(contains(m, productionBox), profile + ": TrimBox/ArtBox fuera de MediaBox en página " + (i + 1));
      if (cropBox) assert(contains(cropBox, productionBox), profile + ": TrimBox/ArtBox fuera de CropBox en página " + (i + 1));
      if (b) {
        assert(contains(m, b), profile + ": BleedBox fuera de MediaBox en página " + (i + 1));
        if (cropBox) assert(contains(cropBox, b), profile + ": BleedBox fuera de CropBox en página " + (i + 1));
        assert(contains(b, productionBox), profile + ": BleedBox no contiene TrimBox/ArtBox en página " + (i + 1));
      }
    }
    assert(inheritedPageResources.length > 0, profile + ": no se validaron recursos de fuentes por página");
    const hasSoftMask = pageTransparency.some((item) => item.hasSoftMask);
    if (expected.transparency) {
      assert(hasSoftMask, profile + ": el fixture RGBA debe conservar su máscara suave en PDF/X-4");
    } else {
      assert(!hasSoftMask, profile + ": máscara de transparencia no permitida");
    }
    process.stdout.write("PASS " + profile + ": estructura PDF/X, OutputIntent/ICC, XMP/Info, cajas y fuentes (" + pages + " página(s)).\n");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const files = readdirSync(directory).filter((name) => /^pdfx-(?:1a|3|4)\.pdf$/.test(name)).sort();
assert(files.length === 3, "se esperaban exactamente tres fixtures PDF/X");
for (const profile of Object.keys(profiles)) {
  const path = join(directory, profile + ".pdf");
  assert(files.includes(profile + ".pdf"), "falta fixture " + profile);
  inspect(path, profile);
}
process.stdout.write("NOTA: estas comprobaciones son estructurales y NO constituyen certificación normativa ISO 15930.\n");


// Negative controls: reject malformed Info dictionaries while preserving valid PDF syntax.
const negativeDirectory = mkdtempSync(join(tmpdir(), "miconversor-pdfx-negative-"));
try {
  for (const profile of Object.keys(profiles)) {
    const original = readFileSync(join(directory, profile + ".pdf")).toString("latin1");
    const trapped = /\/Trapped\s*\/(?:True|False)\b/;
    assert(trapped.test(original), profile + ": fixture no contiene /Trapped válido para crear el control negativo");
    const invalid = original.replace(trapped, "/Trapped /Maybe");
    const negativePath = join(negativeDirectory, profile + "-invalid-trapped.pdf");
    writeFileSync(negativePath, Buffer.from(invalid, "latin1"));
    let rejected = false;
    try {
      inspect(negativePath, profile);
    } catch (error) {
      rejected = String(error).includes("falta /Trapped en Info") ||
        String(error).includes("/Trapped debe ser /True o /False");
      if (!rejected) throw error;
    }
    assert(rejected, profile + ": el preflight aceptó /Trapped inválido");
    process.stdout.write("PASS " + profile + ": control negativo /Trapped inválido rechazado.\n");
    const invalidIcc = original.replace(/\/N\s+4\b/, "/N 3");
    assert(invalidIcc !== original, profile + ": no se pudo crear el control negativo ICC");
    const invalidIccPath = join(negativeDirectory, profile + "-invalid-icc-components.pdf");
    writeFileSync(invalidIccPath, Buffer.from(invalidIcc, "latin1"));
    let iccRejected = false;
    try {
      inspect(invalidIccPath, profile);
    } catch (error) {
      iccRejected = String(error).includes("falta perfil ICC CMYK de cuatro componentes");
      if (!iccRejected) throw error;
    }
    assert(iccRejected, profile + ": el preflight aceptó un ICC con /N 3");
    process.stdout.write("PASS " + profile + ": control negativo ICC /N 3 rechazado.\n");
    const trimMatch = /\/TrimBox\s*\[([^\]]+)\]/.exec(original);
    assert(trimMatch, profile + ": no se pudo crear el control negativo de TrimBox");
    const trimValues = trimMatch[1].trim().split(/\s+/);
    const invalidTrim = original.replace(trimMatch[0], "/TrimBox [-1 " + trimValues.slice(1).join(" ") + "]");
    const invalidTrimPath = join(negativeDirectory, profile + "-invalid-trimbox.pdf");
    const normalizedTrimPath = join(negativeDirectory, profile + "-invalid-trimbox-normalized.pdf");
    writeFileSync(invalidTrimPath, Buffer.from(invalidTrim, "latin1"));
    // Repair xref offsets only for this deliberately mutated negative fixture.
    execFileSync("qpdf", ["--warning-exit-0", "--qdf", "--object-streams=disable", invalidTrimPath, normalizedTrimPath], { stdio: "pipe" });
    let trimRejected = false;
    try {
      inspect(normalizedTrimPath, profile);
    } catch (error) {
      trimRejected = String(error).includes("TrimBox/ArtBox fuera de MediaBox");
      if (!trimRejected) throw error;
    }
    assert(trimRejected, profile + ": el preflight aceptó un TrimBox fuera de MediaBox");
    process.stdout.write("PASS " + profile + ": control negativo TrimBox fuera de MediaBox rechazado.\n");
    const appearancePath = join(negativeDirectory, profile + "-unembedded-appearance-font.pdf");
    appendAppearanceFixture(join(directory, profile + ".pdf"), appearancePath, profile, "unembedded-font");
    let appearanceRejected = false;
    try {
      inspect(appearancePath, profile);
    } catch (error) {
      appearanceRejected = String(error).includes("fuente no incrustada");
      if (!appearanceRejected) throw error;
    }
    if (profile === "pdfx-4") {
      assert(!appearanceRejected, profile + ": una fuente exclusiva de una anotación no imprimible no debe activar las restricciones de fuentes de elementos imprimibles");
      process.stdout.write("PASS " + profile + ": fuente no incrustada exclusiva de apariencia no imprimible permitida.\\n");
    } else {
      assert(appearanceRejected, profile + ": el preflight aceptó una fuente no incrustada en una apariencia /AP");
      process.stdout.write("PASS " + profile + ": control negativo fuente no incrustada en apariencia /AP rechazado.\\n");
    }

    if (profile === "pdfx-4") {
      const annotationBleedPath = join(negativeDirectory, profile + "-annotation-inside-bleed.pdf");
      appendAppearanceFixture(join(directory, profile + ".pdf"), annotationBleedPath, profile, "annotation-in-bleed");
      let annotationBleedRejected = false;
      try {
        inspect(annotationBleedPath, profile);
      } catch (error) {
        annotationBleedRejected = String(error).includes("intersecta el área imprimible (BleedBox)");
        if (!annotationBleedRejected) throw error;
      }
      assert(annotationBleedRejected,
        profile + ": el preflight aceptó una anotación ordinaria dentro de BleedBox y fuera de TrimBox");
      process.stdout.write("PASS pdfx-4: anotación ordinaria dentro de BleedBox rechazada.\\n");
    }

    const transparencyAppearancePath = join(negativeDirectory, profile + "-transparency-appearance.pdf");
    appendAppearanceFixture(join(directory, profile + ".pdf"), transparencyAppearancePath, profile, "transparency");
    let transparencyAppearanceRejected = false;
    try {
      inspect(transparencyAppearancePath, profile);
    } catch (error) {
      transparencyAppearanceRejected = String(error).includes("alpha /ca distinto de 1");
      if (!transparencyAppearanceRejected) throw error;
    }
    if (profile === "pdfx-4") {
      assert(!transparencyAppearanceRejected, profile + ": PDF/X-4 debe conservar transparencia alpha en apariencias");
      process.stdout.write("PASS " + profile + ": transparencia alpha en apariencia /AP permitida.\n");
    } else {
      assert(transparencyAppearanceRejected, profile + ": el preflight aceptó alpha parcial en apariencia /AP");
      process.stdout.write("PASS " + profile + ": control negativo alpha parcial en apariencia /AP rechazado.\n");
    }

    const transparencyGroupPath = join(negativeDirectory, profile + "-transparency-group-appearance.pdf");
    appendAppearanceFixture(join(directory, profile + ".pdf"), transparencyGroupPath, profile, "transparency-group");
    let transparencyGroupRejected = false;
    try {
      inspect(transparencyGroupPath, profile);
    } catch (error) {
      transparencyGroupRejected = String(error).includes("grupo de transparencia en apariencia no permitido");
      if (!transparencyGroupRejected) throw error;
    }
    if (profile === "pdfx-4") {
      assert(!transparencyGroupRejected, profile + ": PDF/X-4 debe permitir grupos de transparencia en apariencias");
      process.stdout.write("PASS " + profile + ": grupo de transparencia en apariencia /AP permitido.\n");
    } else {
      assert(transparencyGroupRejected, profile + ": el preflight aceptó un grupo de transparencia en apariencia /AP");
      process.stdout.write("PASS " + profile + ": grupo de transparencia en apariencia /AP rechazado.\n");
    }

    const blendAppearancePath = join(negativeDirectory, profile + "-blend-mode-appearance.pdf");
    appendAppearanceFixture(join(directory, profile + ".pdf"), blendAppearancePath, profile, "blend-mode");
    let blendAppearanceRejected = false;
    try {
      inspect(blendAppearancePath, profile);
    } catch (error) {
      blendAppearanceRejected = String(error).includes("modo de fusión no permitido");
      if (!blendAppearanceRejected) throw error;
    }
    if (profile === "pdfx-4") {
      assert(!blendAppearanceRejected, profile + ": PDF/X-4 debe permitir modos de fusión");
      process.stdout.write("PASS " + profile + ": modo de fusión Multiply en apariencia /AP permitido.\n");
    } else {
      assert(blendAppearanceRejected, profile + ": el preflight aceptó Multiply en apariencia /AP");
      process.stdout.write("PASS " + profile + ": modo de fusión Multiply en apariencia /AP rechazado.\n");
    }

    const invalidAlphaPath = join(negativeDirectory, profile + "-invalid-alpha-appearance.pdf");
    appendAppearanceFixture(join(directory, profile + ".pdf"), invalidAlphaPath, profile, "invalid-alpha");
    let invalidAlphaRejected = false;
    try {
      inspect(invalidAlphaPath, profile);
    } catch (error) {
      invalidAlphaRejected = String(error).includes("alpha /ca fuera del intervalo [0,1]");
      if (!invalidAlphaRejected) throw error;
    }
    assert(invalidAlphaRejected, profile + ": el preflight aceptó alpha fuera de [0,1] en /AP");
    process.stdout.write("PASS " + profile + ": alpha fuera de [0,1] en apariencia /AP rechazado.\n");

    const rgbOperatorAppearancePath = join(negativeDirectory, profile + "-rgb-operator-appearance.pdf");
    appendAppearanceFixture(join(directory, profile + ".pdf"), rgbOperatorAppearancePath, profile, "rgb-operators");
    let rgbOperatorRejected = false;
    try {
      inspect(rgbOperatorAppearancePath, profile);
    } catch (error) {
      rgbOperatorRejected = String(error).includes("operador de color RGB no permitido en stream de apariencia");
      if (!rgbOperatorRejected) throw error;
    }
    if (profile === "pdfx-4") {
      assert(!rgbOperatorRejected, profile + ": DeviceRGB en apariencia de anotación no imprimible debe quedar fuera de las restricciones de color de elementos imprimibles");
      process.stdout.write("PASS " + profile + ": DeviceRGB en apariencia no imprimible permitido.\\n");
    } else {
      assert(rgbOperatorRejected, profile + ": el preflight aceptó DeviceRGB directo en apariencia /AP con OutputIntent CMYK");
      process.stdout.write("PASS " + profile + ": DeviceRGB directo en apariencia /AP rechazado con OutputIntent CMYK.\\n");
    }

    const colorAppearancePath = join(negativeDirectory, profile + "-rgb-appearance.pdf");
    appendAppearanceFixture(join(directory, profile + ".pdf"), colorAppearancePath, profile, "device-rgb");
    let rgbAppearanceRejected = false;
    try {
      inspect(colorAppearancePath, profile);
    } catch (error) {
      rgbAppearanceRejected = String(error).includes("DeviceRGB directo no coincide con el OutputIntent CMYK");
      if (!rgbAppearanceRejected) throw error;
    }
    if (profile === "pdfx-4") {
      assert(!rgbAppearanceRejected, profile + ": DeviceRGB en apariencia de anotación no imprimible debe quedar fuera de las restricciones de color de elementos imprimibles");
      process.stdout.write("PASS " + profile + ": ColorSpace DeviceRGB en apariencia no imprimible permitido.\\n");
    } else {
      assert(rgbAppearanceRejected, profile + ": el preflight aceptó DeviceRGB en apariencia /AP con OutputIntent CMYK");
      process.stdout.write("PASS " + profile + ": DeviceRGB en apariencia /AP rechazado con OutputIntent CMYK.\\n");
    }


  }
} finally {
  rmSync(negativeDirectory, { recursive: true, force: true });
}
