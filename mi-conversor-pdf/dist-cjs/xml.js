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
    // UTF-8 XML may start with a BOM; it is not part of the document's character data.
    if (src.charCodeAt(0) === 0xfeff)
        src = src.slice(1);
    // XML 1.0 end-of-line normalization is performed before tokenization.
    src = src.replace(/\r\n?/g, "\n");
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
    let declarationSeen = false;
    let markupSeen = false;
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
            const body = src.slice(i + 4, end);
            if (body.includes("--") || body.endsWith("-"))
                fail("comentario contiene una secuencia de guiones no permitida");
            i = end + 3;
            markupSeen = true;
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
            markupSeen = true;
            continue;
        }
        if (src.startsWith("<?", i)) {
            const end = src.indexOf("?>", i + 2);
            if (end < 0)
                fail("instrucción de procesamiento sin cierre");
            const body = src.slice(i + 2, end);
            const pi = /^([A-Za-z_:][A-Za-z0-9_.:-]*)(?:\s+([\s\S]*))?$/.exec(body);
            if (!pi)
                throw new Error(`XML inválido: objetivo de instrucción de procesamiento no válido (posición ${i})`);
            const target = pi[1];
            if (target.toLowerCase() === "xml") {
                if (target !== "xml" || declarationSeen || markupSeen || i !== 0)
                    fail("declaración XML fuera de posición o duplicada");
                const declaration = /^xml\s+version=(['"])1\.0\1(?:\s+encoding=(['"])[A-Za-z][A-Za-z0-9._-]*\2)?(?:\s+standalone=(['"])(?:yes|no)\3)?\s*$/.test(body);
                if (!declaration)
                    fail("declaración XML no válida");
                declarationSeen = true;
            }
            else {
                if (target.toLowerCase() === "xml")
                    fail("objetivo de instrucción reservado");
                markupSeen = true;
            }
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
            if (/\s/.test(inner[1] ?? ""))
                fail("espacio no permitido antes del nombre de cierre");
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
        const trimmed = inner.trimEnd();
        const selfClose = trimmed.endsWith("/");
        if (selfClose && !inner.endsWith("/"))
            fail("espacio no permitido entre '/' y '>'");
        if (selfClose)
            inner = inner.slice(0, -1);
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
            attrs[key] = decode(rawValue.replace(/[\t\n\r]/g, " "));
            p = close + 1;
            if (p < rest.length && !/\s/.test(rest[p]))
                fail(`falta espacio antes del atributo siguiente a ${key}`);
        }
        nodeCount++;
        if (nodeCount > MAX_XML_NODES)
            fail(`el documento supera el límite de ${MAX_XML_NODES} elementos`);
        if (!selfClose && stack.length >= MAX_XML_DEPTH)
            fail(`profundidad XML superior a ${MAX_XML_DEPTH}`);
        markupSeen = true;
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
