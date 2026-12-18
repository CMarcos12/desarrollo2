/** Analizador XML mínimo (suficiente para OOXML): elementos, atributos, texto, CDATA y entidades. */
export interface XNode {
    name: string;
    attrs: Record<string, string>;
    children: (XNode | string)[];
}
/** Límites para evitar agotamiento de memoria o pila al analizar XML no confiable. */
export interface XmlParseOptions {
    /** Profundidad máxima de elementos anidados (predeterminado: 256). */
    maxDepth?: number;
    /** Cantidad máxima de elementos (predeterminado: 1.000.000). */
    maxNodes?: number;
    /** Longitud máxima del texto XML en unidades UTF-16 (predeterminado: 64 MiB). */
    maxInputLength?: number;
    /** Compatibilidad para fragmentos OOXML históricos sin declaraciones namespace. */
    allowUndeclaredNamespaces?: boolean;
}
export declare function parseXml(src: string, options?: XmlParseOptions): XNode;
export declare const elems: (n: XNode) => XNode[];
export declare const kid: (n: XNode | undefined, name: string) => XNode | undefined;
export declare const kids: (n: XNode | undefined, name: string) => XNode[];
export declare const attr: (n: XNode | undefined, name: string) => string | undefined;
export declare const textOf: (n: XNode) => string;
