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
    let i = 0;
    const n = src.length;
    while (i < n) {
        const lt = src.indexOf("<", i);
        if (lt < 0) {
            if (i < n)
                stack[stack.length - 1].children.push(decode(src.slice(i)));
            break;
        }
        if (lt > i)
            stack[stack.length - 1].children.push(decode(src.slice(i, lt)));
        if (src.startsWith("<!--", lt)) {
            i = src.indexOf("-->", lt) + 3;
            continue;
        }
        if (src.startsWith("<![CDATA[", lt)) {
            const e = src.indexOf("]]>", lt);
            stack[stack.length - 1].children.push(src.slice(lt + 9, e));
            i = e + 3;
            continue;
        }
        if (src.startsWith("<?", lt)) {
            i = src.indexOf("?>", lt) + 2;
            continue;
        }
        if (src.startsWith("<!", lt)) {
            i = src.indexOf(">", lt) + 1;
            continue;
        }
        const gt = src.indexOf(">", lt);
        if (src[lt + 1] === "/") {
            stack.pop();
            i = gt + 1;
            continue;
        }
        let inner = src.slice(lt + 1, gt);
        const selfClose = inner.endsWith("/");
        if (selfClose)
            inner = inner.slice(0, -1);
        const sp = inner.search(/\s/);
        const name = sp < 0 ? inner : inner.slice(0, sp);
        const attrs = {};
        if (sp >= 0) {
            const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
            let m;
            const at = inner.slice(sp);
            while ((m = re.exec(at)))
                attrs[m[1]] = decode(m[2] ?? m[3] ?? "");
        }
        const node = { name, attrs, children: [] };
        stack[stack.length - 1].children.push(node);
        if (!selfClose)
            stack.push(node);
        i = gt + 1;
    }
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
