"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.textOf = exports.attr = exports.kids = exports.kid = exports.elems = void 0;
exports.parseXml = parseXml;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decode(s) {
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e) => {
        if (e[0] === "#") {
            const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            try {
                return String.fromCodePoint(cp);
            }
            catch {
                return "";
            }
        }
        return ENT[e] ?? m;
    });
}
function parseXml(src) {
    const root = { name: "#root", attrs: {}, children: [] };
    const stack = [root];
    const n = src.length;
    let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
    const fail = (message, at) => {
        throw new Error(`XML malformado: ${message} (posición ${at})`);
    };
    const appendText = (value, at) => {
        if (stack.length === 1 && value.trim())
            fail("texto fuera del elemento raíz", at);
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
            if (src.slice(lt + 4, end).includes("--"))
                fail("secuencia '--' no permitida en comentario", lt);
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
            i = end + 2;
            continue;
        }
        if (src.slice(lt, lt + 9).toUpperCase() === "<!DOCTYPE") {
            fail("DOCTYPE no está admitido en documentos OOXML", lt);
        }
        if (src.startsWith("<!", lt)) {
            const end = tagEnd(lt + 2);
            if (end < 0)
                fail("declaración sin cierre", lt);
            i = end + 1;
            continue;
        }
        const gt = tagEnd(lt + 1);
        if (gt < 0)
            fail("etiqueta sin cierre '>'", lt);
        if (src.startsWith("</", lt)) {
            const closing = src.slice(lt + 2, gt).trim();
            if (!/^[^\s/>=]+$/.test(closing))
                fail("etiqueta de cierre inválida", lt);
            if (stack.length === 1)
                fail(`cierre inesperado </${closing}>`, lt);
            const current = stack[stack.length - 1];
            if (current.name !== closing)
                fail(`se esperaba </${current.name}> y se encontró </${closing}>`, lt);
            stack.pop();
            i = gt + 1;
            continue;
        }
        let inner = src.slice(lt + 1, gt).trimEnd();
        const selfClose = /\/\s*$/.test(inner);
        if (selfClose)
            inner = inner.replace(/\/\s*$/, "");
        const nameMatch = /^([^\s/>=]+)/.exec(inner);
        if (!nameMatch)
            throw new Error(`XML malformado: nombre de elemento ausente (posición ${lt})`);
        const name = nameMatch[1];
        const attrs = {};
        let p = name.length;
        while (p < inner.length) {
            while (/\s/.test(inner[p] ?? ""))
                p++;
            if (p >= inner.length)
                break;
            const attrMatch = /^([^\s=/>]+)/.exec(inner.slice(p));
            if (!attrMatch)
                throw new Error(`XML malformado: atributo inválido en <${name}> (posición ${lt + 1 + p})`);
            const attrName = attrMatch[1];
            p += attrName.length;
            while (/\s/.test(inner[p] ?? ""))
                p++;
            if (inner[p] !== "=")
                fail(`falta '=' en el atributo ${attrName}`, lt + 1 + p);
            p++;
            while (/\s/.test(inner[p] ?? ""))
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
            attrs[attrName] = decode(value);
            p = valueEnd + 1;
        }
        if (stack.length === 1 && root.children.some((child) => typeof child !== "string")) {
            fail("más de un elemento raíz", lt);
        }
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
