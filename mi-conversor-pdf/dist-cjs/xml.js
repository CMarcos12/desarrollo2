"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.textOf = exports.attr = exports.kids = exports.kid = exports.elems = void 0;
exports.parseXml = parseXml;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const MAX_XML_DEPTH = 256;
const MAX_XML_NODES = 500_000;
const validXmlCodePoint = (cp) => cp === 0x9 || cp === 0xa || cp === 0xd ||
    (cp >= 0x20 && cp <= 0xd7ff) ||
    (cp >= 0xe000 && cp <= 0xfffd) ||
    (cp >= 0x10000 && cp <= 0x10ffff);
function decode(s) {
    for (const ch of s) {
        const cp = ch.codePointAt(0);
        if (!validXmlCodePoint(cp))
            throw new Error("XML inválido: carácter literal no permitido");
    }
    if (/&(?!#x[0-9a-fA-F]+;|#\d+;|[A-Za-z][A-Za-z0-9]*;)/.test(s))
        throw new Error("XML inválido: referencia a entidad incompleta");
    return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g, (m, e) => {
        if (e[0] !== "#") {
            if (!(e in ENT))
                throw new Error(`XML inválido: entidad desconocida &${e};`);
            return ENT[e];
        }
        const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!Number.isInteger(cp) || !validXmlCodePoint(cp))
            throw new Error("XML inválido: referencia a carácter no permitido");
        return String.fromCodePoint(cp);
    });
}
function tagEnd(src, start) {
    let quote = "";
    for (let i = start; i < src.length; i++) {
        const c = src[i];
        if (quote) {
            if (c === quote)
                quote = "";
        }
        else if (c === '"' || c === "'")
            quote = c;
        else if (c === ">")
            return i;
    }
    throw new Error("XML inválido: etiqueta sin cierre");
}
function parseXml(src) {
    for (const ch of src) {
        if (!validXmlCodePoint(ch.codePointAt(0)))
            throw new Error("XML inválido: carácter literal no permitido");
    }
    const root = { name: "#root", attrs: {}, children: [] };
    const stack = [root];
    let i = 0;
    let rootSeen = false;
    let rootClosed = false;
    let nodeCount = 0;
    const fail = (message) => { throw new Error(`XML inválido: ${message} (posición ${i})`); };
    const appendText = (value) => {
        if (value.includes("]]>"))
            fail("la secuencia ']]>' no está permitida fuera de CDATA");
        const decoded = decode(value);
        if (stack.length === 1) {
            if (decoded.trim())
                fail("texto fuera del elemento raíz");
        }
        else if (decoded)
            stack[stack.length - 1].children.push(decoded);
    };
    while (i < src.length) {
        const lt = src.indexOf("<", i);
        if (lt < 0) {
            appendText(src.slice(i));
            i = src.length;
            break;
        }
        if (lt > i)
            appendText(src.slice(i, lt));
        i = lt;
        if (src.startsWith("<!--", i)) {
            const end = src.indexOf("-->", i + 4);
            if (end < 0)
                fail("comentario sin cierre");
            if (src.slice(i + 4, end).includes("--"))
                fail("comentario contiene '--'");
            i = end + 3;
            continue;
        }
        if (src.startsWith("<![CDATA[", i)) {
            if (stack.length === 1)
                fail("CDATA fuera del elemento raíz");
            const end = src.indexOf("]]>", i + 9);
            if (end < 0)
                fail("sección CDATA sin cierre");
            const value = src.slice(i + 9, end);
            for (const ch of value)
                if (!validXmlCodePoint(ch.codePointAt(0)))
                    fail("carácter no permitido en CDATA");
            stack[stack.length - 1].children.push(value);
            i = end + 3;
            continue;
        }
        if (src.startsWith("<?", i)) {
            const end = src.indexOf("?>", i + 2);
            if (end < 0)
                fail("instrucción de procesamiento sin cierre");
            i = end + 2;
            continue;
        }
        if (src.startsWith("<!", i))
            fail("declaración no permitida; DTD y entidades externas no están soportados");
        const end = tagEnd(src, i + 1);
        let inner = src.slice(i + 1, end);
        if (!inner.trim())
            fail("etiqueta vacía");
        if (inner[0] === "/") {
            const name = inner.slice(1).trim();
            if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(name))
                fail("nombre de cierre no válido");
            if (stack.length === 1)
                fail("etiqueta de cierre inesperada");
            if (stack[stack.length - 1].name !== name)
                fail(`cierre inesperado </${name}>`);
            stack.pop();
            if (stack.length === 1)
                rootClosed = true;
            i = end + 1;
            continue;
        }
        const selfClose = /\/$/.test(inner.trimEnd());
        if (selfClose)
            inner = inner.trimEnd().slice(0, -1);
        const nameMatch = /^([A-Za-z_:][A-Za-z0-9_.:-]*)(?=\s|$)/.exec(inner);
        if (!nameMatch)
            throw new Error(`XML inválido: nombre de elemento no válido (posición ${i})`);
        const name = nameMatch[1];
        if (stack.length === 1) {
            if (rootSeen)
                fail("más de un elemento raíz");
            rootSeen = true;
            if (rootClosed)
                fail("elemento raíz después del cierre");
        }
        const attrs = {};
        const rest = inner.slice(name.length);
        let p = 0;
        while (p < rest.length) {
            while (/\s/.test(rest[p] ?? ""))
                p++;
            if (p >= rest.length)
                break;
            const m = /^([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*/.exec(rest.slice(p));
            if (!m)
                throw new Error(`XML inválido: atributo mal formado (posición ${i})`);
            const key = m[1];
            p += m[0].length;
            const q = rest[p];
            if (q !== '"' && q !== "'")
                fail(`atributo ${key} sin comillas`);
            const close = rest.indexOf(q, p + 1);
            if (close < 0)
                fail(`atributo ${key} sin cierre`);
            if (key in attrs)
                fail(`atributo duplicado: ${key}`);
            const rawValue = rest.slice(p + 1, close);
            if (rawValue.includes("<"))
                fail(`el atributo ${key} contiene '<' sin escapar`);
            attrs[key] = decode(rawValue);
            p = close + 1;
        }
        nodeCount++;
        if (nodeCount > MAX_XML_NODES)
            fail(`el documento supera el límite de ${MAX_XML_NODES} elementos`);
        if (!selfClose && stack.length >= MAX_XML_DEPTH)
            fail(`profundidad XML superior a ${MAX_XML_DEPTH}`);
        const node = { name, attrs, children: [] };
        stack[stack.length - 1].children.push(node);
        if (selfClose) {
            if (stack.length === 1)
                rootClosed = true;
        }
        else
            stack.push(node);
        i = end + 1;
    }
    if (stack.length !== 1)
        fail(`elemento <${stack[stack.length - 1].name}> sin cierre`);
    if (!rootSeen)
        fail("falta el elemento raíz");
    if (!rootClosed)
        fail("elemento raíz sin cierre");
    return root.children.find((c) => typeof c !== "string") ?? root;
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
