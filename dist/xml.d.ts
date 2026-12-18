/** Analizador XML mínimo (suficiente para OOXML): elementos, atributos, texto, CDATA y entidades. */
export interface XNode {
    name: string;
    attrs: Record<string, string>;
    children: (XNode | string)[];
}
export declare function parseXml(src: string): XNode;
export declare const elems: (n: XNode) => XNode[];
export declare const kid: (n: XNode | undefined, name: string) => XNode | undefined;
export declare const kids: (n: XNode | undefined, name: string) => XNode[];
export declare const attr: (n: XNode | undefined, name: string) => string | undefined;
export declare const textOf: (n: XNode) => string;
