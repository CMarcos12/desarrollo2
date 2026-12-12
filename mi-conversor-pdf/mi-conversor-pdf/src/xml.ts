/** Analizador XML mínimo (suficiente para OOXML): elementos, atributos, texto, CDATA y entidades. */
export interface XNode { name: string; attrs: Record<string, string>; children: (XNode | string)[] }

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e: string) => {
    if (e[0] === "#") { const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(cp); } catch { return ""; } }
    return ENT[e] ?? m;
  });
}

export function parseXml(src: string): XNode {
  const root: XNode = { name: "#root", attrs: {}, children: [] };
  const stack: XNode[] = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) { if (i < n) stack[stack.length - 1].children.push(decode(src.slice(i))); break; }
    if (lt > i) stack[stack.length - 1].children.push(decode(src.slice(i, lt)));
    if (src.startsWith("<!--", lt)) { i = src.indexOf("-->", lt) + 3; continue; }
    if (src.startsWith("<![CDATA[", lt)) { const e = src.indexOf("]]>", lt); stack[stack.length - 1].children.push(src.slice(lt + 9, e)); i = e + 3; continue; }
    if (src.startsWith("<?", lt)) { i = src.indexOf("?>", lt) + 2; continue; }
    if (src.startsWith("<!", lt)) { i = src.indexOf(">", lt) + 1; continue; }
    const gt = src.indexOf(">", lt);
    if (src[lt + 1] === "/") { stack.pop(); i = gt + 1; continue; }
    let inner = src.slice(lt + 1, gt);
    const selfClose = inner.endsWith("/");
    if (selfClose) inner = inner.slice(0, -1);
    const sp = inner.search(/\s/);
    const name = sp < 0 ? inner : inner.slice(0, sp);
    const attrs: Record<string, string> = {};
    if (sp >= 0) {
      const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let m: RegExpExecArray | null;
      const at = inner.slice(sp);
      while ((m = re.exec(at))) attrs[m[1]] = decode(m[2] ?? m[3] ?? "");
    }
    const node: XNode = { name, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
    i = gt + 1;
  }
  return (root.children.find((c) => typeof c !== "string") as XNode) ?? root;
}

export const elems = (n: XNode): XNode[] => n.children.filter((c): c is XNode => typeof c !== "string");
export const kid = (n: XNode | undefined, name: string): XNode | undefined => (n ? elems(n).find((c) => c.name === name) : undefined);
export const kids = (n: XNode | undefined, name: string): XNode[] => (n ? elems(n).filter((c) => c.name === name) : []);
export const attr = (n: XNode | undefined, name: string): string | undefined => n?.attrs[name];
export const textOf = (n: XNode): string => n.children.map((c) => (typeof c === "string" ? c : textOf(c))).join("");
