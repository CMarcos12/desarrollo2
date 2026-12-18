"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.textOf = exports.attr = exports.kids = exports.kid = exports.elems = void 0;
exports.parseXml = parseXml;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
// XML production S: espacio, tabulador y finales de línea; no usar \\s/trim().
const XML_S = /[ \t\n]/;
// XML 1.0 NameStartChar/NameChar, con la restricción QName de un único
// separador de prefijo. Los nombres se validan por puntos de código Unicode.
const XML_NAME_START = /^[:A-Z_a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}]$/u;
const XML_NAME_CHAR = /^[-.0-9:A-Z_a-z\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0300-\u036F\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u203F-\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}]$/u;
function isXmlName(name) {
    const parts = name.split(":");
    if (parts.length > 2 || parts.some((part) => part.length === 0))
        return false;
    return parts.every((part) => {
        const chars = Array.from(part);
        return XML_NAME_START.test(chars[0]) && chars.slice(1).every((ch) => XML_NAME_CHAR.test(ch));
    });
}
/** Valida la buena formación de nombres cualificados y espacios de nombres XML 1.0. */
function validateNamespaces(root, allowUndeclaredNamespaces = false) {
    // Preserve legacy namespace-less XML fragments used by DOCX fixtures.
    // When a document declares namespaces, validate every qualified name and
    // expanded attribute across the complete element tree.
    const scan = [root];
    let requiresNamespaceValidation = false;
    let hasNamespaceDeclarations = false;
    while (scan.length) {
        const current = scan.pop();
        const attributes = Object.keys(current.attrs);
        if (attributes.some(name => name === "xmlns" || name.startsWith("xmlns:"))) {
            hasNamespaceDeclarations = true;
        }
        if (current.name.includes(":") || attributes.some(name => name.includes(":"))) {
            requiresNamespaceValidation = true;
        }
        for (const child of current.children)
            if (typeof child !== "string")
                scan.push(child);
    }
    // Legacy OOXML fixtures may omit every namespace declaration. This exception
    // is opt-in for the DOCX importer only; normal XML parsing stays strict.
    if (!requiresNamespaceValidation || (allowUndeclaredNamespaces && !hasNamespaceDeclarations))
        return;
    const xmlNamespace = "http://www.w3.org/XML/1998/namespace";
    const xmlnsNamespace = "http://www.w3.org/2000/xmlns/";
    const initial = new Map([["xml", xmlNamespace]]);
    const pending = [{ node: root, inherited: initial }];
    while (pending.length) {
        const { node, inherited } = pending.pop();
        const namespaces = new Map(inherited);
        // Namespace declarations apply to the whole element, including its own
        // qualified name and attributes, regardless of their lexical order.
        for (const [name, uri] of Object.entries(node.attrs)) {
            if (name === "xmlns") {
                if (uri === xmlNamespace || uri === xmlnsNamespace) {
                    throw new Error("XML malformado: el namespace reservado no puede ser el namespace por defecto");
                }
                namespaces.set("", uri);
            }
            else if (name.startsWith("xmlns:")) {
                const prefix = name.slice(6);
                if (!prefix || prefix.includes(":") || prefix === "xmlns" || !uri) {
                    throw new Error("XML malformado: declaración de prefijo namespace no válida");
                }
                if (prefix === "xml" ? uri !== xmlNamespace : uri === xmlNamespace || uri === xmlnsNamespace) {
                    throw new Error("XML malformado: declaración de namespace reservado incompatible");
                }
                namespaces.set(prefix, uri);
            }
        }
        const resolveName = (name, isAttribute) => {
            const separator = name.indexOf(":");
            if (separator < 0)
                return isAttribute ? "\u0000" + name : (namespaces.get("") ?? "") + "\u0000" + name;
            if (separator === 0 || separator === name.length - 1 || name.indexOf(":", separator + 1) !== -1) {
                throw new Error('XML malformado: QName no válido "' + name + '"');
            }
            const prefix = name.slice(0, separator);
            const local = name.slice(separator + 1);
            if (prefix === "xmlns") {
                throw new Error("XML malformado: el prefijo xmlns está reservado para declaraciones de namespace");
            }
            const uri = namespaces.get(prefix);
            if (uri === undefined) {
                throw new Error('XML malformado: prefijo namespace no declarado "' + prefix + '" en "' + name + '"');
            }
            return uri + "\u0000" + local;
        };
        resolveName(node.name, false);
        const expandedAttributes = new Set();
        for (const name of Object.keys(node.attrs)) {
            if (name === "xmlns" || name.startsWith("xmlns:"))
                continue;
            const expanded = resolveName(name, true);
            if (expandedAttributes.has(expanded)) {
                throw new Error('XML malformado: atributos duplicados por namespace ("' + name + '")');
            }
            expandedAttributes.add(expanded);
        }
        for (let index = node.children.length - 1; index >= 0; index--) {
            const child = node.children[index];
            if (typeof child !== "string")
                pending.push({ node: child, inherited: namespaces });
        }
    }
}
/** XML 1.0 Char production (Fifth Edition). */
function isXmlChar(cp) {
    return cp === 0x09 || cp === 0x0a || cp === 0x0d ||
        (cp >= 0x20 && cp <= 0xd7ff) ||
        (cp >= 0xe000 && cp <= 0xfffd) ||
        (cp >= 0x10000 && cp <= 0x10ffff);
}
/** Validate literal source characters, including those inside comments, PI and CDATA. */
function validateXmlSource(src) {
    for (let i = 0; i < src.length;) {
        const cp = src.codePointAt(i);
        if (!isXmlChar(cp)) {
            throw new Error(`XML malformado: carácter no permitido U+${cp.toString(16).toUpperCase().padStart(4, "0")} (posición ${i})`);
        }
        i += cp > 0xffff ? 2 : 1;
    }
}
/** Decode the five predefined and numeric XML entities without silently losing data. */
function decode(s) {
    let out = "";
    for (let i = 0; i < s.length;) {
        const cp = s.codePointAt(i);
        if (cp !== 0x26) {
            if (!isXmlChar(cp))
                throw new Error(`XML malformado: carácter no permitido U+${cp.toString(16).toUpperCase().padStart(4, "0")}`);
            out += String.fromCodePoint(cp);
            i += cp > 0xffff ? 2 : 1;
            continue;
        }
        const end = s.indexOf(";", i + 1);
        if (end < 0)
            throw new Error("XML malformado: entidad sin punto y coma");
        const entity = s.slice(i + 1, end);
        let value = Object.prototype.hasOwnProperty.call(ENT, entity) ? ENT[entity] : undefined;
        if (value === undefined && /^#(?:[0-9]+|x[0-9a-fA-F]+)$/.test(entity)) {
            const hex = entity[1] === "x";
            const digits = entity.slice(hex ? 2 : 1);
            const codePoint = Number.parseInt(digits, hex ? 16 : 10);
            if (!Number.isSafeInteger(codePoint) || !isXmlChar(codePoint)) {
                throw new Error(`XML malformado: referencia de carácter inválida &${entity};`);
            }
            value = String.fromCodePoint(codePoint);
        }
        if (value === undefined)
            throw new Error(`XML malformado: entidad desconocida &${entity};`);
        out += value;
        i = end + 1;
    }
    return out;
}
function parseXml(src, options = {}) {
    const maxDepth = options.maxDepth ?? 256;
    const maxNodes = options.maxNodes ?? 1_000_000;
    const maxInputLength = options.maxInputLength ?? 64 * 1024 * 1024;
    for (const [label, value] of [["maxDepth", maxDepth], ["maxNodes", maxNodes], ["maxInputLength", maxInputLength]]) {
        if (!Number.isSafeInteger(value) || value < 1)
            throw new Error(`Límite XML inválido: ${label}`);
    }
    if (src.length > maxInputLength)
        throw new Error(`XML supera la longitud máxima permitida (${maxInputLength})`);
    // XML 1.0 end-of-line handling happens before tokenization and entity expansion.
    src = src.replace(/\r\n?/g, "\n");
    validateXmlSource(src);
    const root = { name: "#root", attrs: Object.create(null), children: [] };
    const stack = [root];
    const n = src.length;
    let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
    let nodeCount = 0;
    const fail = (message, at) => {
        throw new Error(`XML malformado: ${message} (posición ${at})`);
    };
    const appendText = (value, at) => {
        if (stack.length === 1 && value.replace(/[ \t\n]/g, "") !== "")
            fail("texto fuera del elemento raíz", at);
        if (value.includes("]]>"))
            fail("secuencia ']]>' no permitida fuera de CDATA", at + value.indexOf("]]>"));
        if (value)
            stack[stack.length - 1].children.push(decode(value));
    };
    // El carácter ">" puede aparecer dentro de un valor entrecomillado.
    const tagEnd = (start) => {
        let quote = "";
        for (let p = start; p < n; p++) {
            const ch = src[p];
            if (quote) {
                if (ch === quote)
                    quote = "";
            }
            else if (ch === '"' || ch === "'")
                quote = ch;
            else if (ch === ">")
                return p;
        }
        return -1;
    };
    while (i < n) {
        const lt = src.indexOf("<", i);
        if (lt < 0) {
            appendText(src.slice(i), i);
            i = n;
            break;
        }
        if (lt > i)
            appendText(src.slice(i, lt), i);
        if (src.startsWith("<!--", lt)) {
            const end = src.indexOf("-->", lt + 4);
            if (end < 0)
                fail("comentario sin cierre", lt);
            const comment = src.slice(lt + 4, end);
            if (comment.includes("--") || comment.endsWith("-")) {
                fail("secuencia '--' o guion final no permitidos en comentario", lt);
            }
            i = end + 3;
            continue;
        }
        if (src.startsWith("<![CDATA[", lt)) {
            if (stack.length === 1)
                fail("CDATA fuera del elemento raíz", lt);
            const end = src.indexOf("]]>", lt + 9);
            if (end < 0)
                fail("sección CDATA sin cierre", lt);
            stack[stack.length - 1].children.push(src.slice(lt + 9, end));
            i = end + 3;
            continue;
        }
        if (src.startsWith("<?", lt)) {
            const end = src.indexOf("?>", lt + 2);
            if (end < 0)
                fail("instrucción de procesamiento sin cierre", lt);
            const instruction = src.slice(lt + 2, end);
            const target = /^([^ \t\n?]+)/.exec(instruction)?.[1] ?? "";
            if (!target || !isXmlName(target)) {
                fail("destino de instrucción de procesamiento inválido", lt);
            }
            const data = instruction.slice(target.length);
            if (data && !XML_S.test(data[0])) {
                fail("falta separador XML entre el destino y los datos de la instrucción", lt);
            }
            if (target.toLowerCase() === "xml") {
                // XML 1.0 declaration: only at the beginning (after an optional BOM),
                // once, with version first and optional encoding/standalone in order.
                const declarationPattern = /^xml[ \t\n]+version[ \t\n]*=[ \t\n]*(["'])1\.0\1(?:[ \t\n]+encoding[ \t\n]*=[ \t\n]*("[A-Za-z][A-Za-z0-9._-]*"|'[A-Za-z][A-Za-z0-9._-]*'))?(?:[ \t\n]+standalone[ \t\n]*=[ \t\n]*("yes"|"no"|'yes'|'no'))?[ \t\n]*$/;
                if (lt !== (src.charCodeAt(0) === 0xfeff ? 1 : 0) || !declarationPattern.test(instruction)) {
                    fail("declaración XML inválida o fuera del inicio del documento", lt);
                }
            }
            i = end + 2;
            continue;
        }
        if (src.slice(lt, lt + 9).toUpperCase() === "<!DOCTYPE") {
            fail("DOCTYPE no está admitido en documentos OOXML", lt);
        }
        if (src.startsWith("<!", lt)) {
            // OOXML no necesita declaraciones DTD ni declaraciones de marcado
            // genéricas. No ignorarlas silenciosamente evita aceptar XML inválido
            // y mantiene cerrado el conjunto de construcciones admitidas.
            fail("declaración de marcado no admitida", lt);
        }
        const gt = tagEnd(lt + 1);
        if (gt < 0)
            fail("etiqueta sin cierre '>'", lt);
        if (src.startsWith("</", lt)) {
            const closingSource = src.slice(lt + 2, gt);
            if (XML_S.test(closingSource[0] ?? ""))
                fail("espacio no permitido antes del nombre de cierre", lt);
            const closing = closingSource.replace(/[ \t\n]+$/, "");
            if (!isXmlName(closing))
                fail("nombre de etiqueta de cierre inválido", lt);
            if (stack.length === 1)
                fail(`cierre inesperado </${closing}>`, lt);
            const current = stack[stack.length - 1];
            if (current.name !== closing)
                fail(`se esperaba </${current.name}> y se encontró </${closing}>`, lt);
            stack.pop();
            i = gt + 1;
            continue;
        }
        let inner = src.slice(lt + 1, gt).replace(/[ \t\n]+$/, "");
        const selfClose = /\/[ \t\n]*$/.test(inner);
        if (selfClose)
            inner = inner.replace(/\/[ \t\n]*$/, "");
        const nameMatch = /^([^ \t\n/>=]+)/.exec(inner);
        if (!nameMatch)
            throw new Error(`XML malformado: nombre de elemento ausente (posición ${lt})`);
        const name = nameMatch[1];
        if (!isXmlName(name))
            fail(`nombre de elemento inválido: ${name}`, lt);
        const attrs = Object.create(null);
        let p = name.length;
        while (p < inner.length) {
            const separatorStart = p;
            while (XML_S.test(inner[p] ?? ""))
                p++;
            if (p >= inner.length)
                break;
            if (p === separatorStart)
                fail("falta espacio XML entre el nombre y el atributo o entre atributos", lt + 1 + p);
            const attrMatch = /^([^ \t\n=/>]+)/.exec(inner.slice(p));
            if (!attrMatch)
                throw new Error(`XML malformado: atributo inválido en <${name}> (posición ${lt + 1 + p})`);
            const attrName = attrMatch[1];
            if (!isXmlName(attrName))
                fail(`nombre de atributo inválido: ${attrName}`, lt + 1 + p);
            p += attrName.length;
            while (XML_S.test(inner[p] ?? ""))
                p++;
            if (inner[p] !== "=")
                fail(`falta '=' en el atributo ${attrName}`, lt + 1 + p);
            p++;
            while (XML_S.test(inner[p] ?? ""))
                p++;
            const quote = inner[p];
            if (quote !== '"' && quote !== "'")
                fail(`valor sin comillas en el atributo ${attrName}`, lt + 1 + p);
            const valueStart = ++p;
            const valueEnd = inner.indexOf(quote, valueStart);
            if (valueEnd < 0)
                fail(`valor sin cerrar en el atributo ${attrName}`, lt + 1 + valueStart);
            const value = inner.slice(valueStart, valueEnd);
            if (value.includes("<"))
                fail(`carácter '<' no permitido en el atributo ${attrName}`, lt + 1 + valueStart);
            if (Object.prototype.hasOwnProperty.call(attrs, attrName))
                fail(`atributo duplicado ${attrName}`, lt + 1 + p);
            // Normalize literal XML attribute whitespace before expanding references:
            // a referenced tab/CR remains the referenced character, as XML requires.
            attrs[attrName] = decode(value.replace(/[\t\n]/g, " "));
            p = valueEnd + 1;
        }
        if (stack.length === 1 && root.children.some((child) => typeof child !== "string")) {
            fail("más de un elemento raíz", lt);
        }
        if (stack.length > maxDepth)
            fail(`se superó la profundidad máxima (${maxDepth})`, lt);
        if (nodeCount >= maxNodes)
            fail(`se superó el número máximo de elementos (${maxNodes})`, lt);
        nodeCount++;
        const node = { name, attrs, children: [] };
        stack[stack.length - 1].children.push(node);
        if (!selfClose)
            stack.push(node);
        i = gt + 1;
    }
    if (stack.length !== 1)
        fail(`elemento <${stack[stack.length - 1].name}> sin cierre`, n);
    const elements = root.children.filter((child) => typeof child !== "string");
    if (elements.length !== 1)
        fail("se requiere exactamente un elemento raíz", n);
    validateNamespaces(elements[0], options.allowUndeclaredNamespaces === true);
    return elements[0];
}
const elems = (n) => n.children.filter((c) => typeof c !== "string");
exports.elems = elems;
const kid = (n, name) => (n ? (0, exports.elems)(n).find((c) => c.name === name) : undefined);
exports.kid = kid;
const kids = (n, name) => (n ? (0, exports.elems)(n).filter((c) => c.name === name) : []);
exports.kids = kids;
const attr = (n, name) => n?.attrs[name];
exports.attr = attr;
const textOf = (n) => n.children.map((c) => (typeof c === "string" ? c : (0, exports.textOf)(c))).join("");
exports.textOf = textOf;
