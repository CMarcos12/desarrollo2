import { PdfDocument, DocumentOptions, RichSpan, TextStyle, Align } from "./document.js";
type Edge = {
    w: number;
    color: string;
    space?: number;
} | null;
interface Borders {
    top?: Edge;
    left?: Edge;
    bottom?: Edge;
    right?: Edge;
    start?: Edge;
    end?: Edge;
    insideH?: Edge;
    insideV?: Edge;
    tl2br?: Edge;
    tr2bl?: Edge;
}
export interface ChartSpec {
    kind: "bar" | "line" | "pie";
    title?: string;
    labels: string[];
    series: {
        name: string;
        values: number[];
        color?: string;
    }[];
    stacked?: boolean;
}
type Block = {
    t: "p";
    spans: RichSpan[];
    st: TextStyle;
    pageBreakBefore: boolean;
    styleKey?: string;
    ctx?: boolean;
    outline?: {
        title: string;
        level: number;
        destination: string;
    };
} | {
    t: "img";
    buf: Buffer;
    w: number;
    h: number;
    align: Align;
    crop?: {
        l: number;
        t: number;
        r: number;
        b: number;
    };
    rot?: number;
} | {
    t: "tbl";
    tbl: Tbl;
} | {
    t: "box";
    w: number;
    h: number;
    kind: string;
    fill?: string;
    stroke?: string;
    strokeW: number;
    pad: [number, number, number, number];
    blocks: Block[];
    align: Align;
    anchor?: string;
    fillImg?: Buffer;
} | {
    t: "chart";
    w: number;
    h: number;
    spec: ChartSpec;
    align: Align;
} | {
    t: "float";
    spec: FloatSpec;
    inner: Block;
} | {
    t: "group";
    w: number;
    h: number;
    align: Align;
    children: {
        b: Block;
        dx: number;
        dy: number;
        w: number;
        h: number;
    }[];
} | {
    t: "pb";
} | {
    t: "cb";
} | {
    t: "section";
    index: number;
};
/** Anclaje de un objeto flotante (wp:anchor / w:tblpPr). */
interface FloatSpec {
    relH: string;
    alignH?: string;
    offH: number;
    relV: string;
    alignV?: string;
    offV: number;
    simplePos?: {
        x: number;
        y: number;
    };
    wrap: "none" | "square" | "topbottom";
    polygon?: {
        x: number;
        y: number;
    }[];
    wrapSide: "both" | "left" | "right" | "largest";
    behind: boolean;
    dist: {
        t: number;
        b: number;
        l: number;
        r: number;
    };
}
interface Cell {
    span: number;
    vmerge: "restart" | "cont" | null;
    fill?: string;
    blocks: Block[];
    borders?: Borders;
    valign?: string;
    mergeHeight?: number;
    margins?: {
        top?: number;
        right?: number;
        bottom?: number;
        left?: number;
        start?: number;
        end?: number;
    };
}
interface Tbl {
    float?: FloatSpec;
    indent?: number;
    cols: number[];
    rows: {
        header: boolean;
        minH?: number;
        exactH?: number;
        cantSplit?: boolean;
        cells: Cell[];
    }[];
    borders: Borders;
    jc?: string;
    cellMargins: {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
    bidiVisual?: boolean;
}
interface Sect {
    cols?: {
        n: number;
        gap: number;
        widths?: number[];
        gaps?: number[];
    };
    w: number;
    h: number;
    top: number;
    right: number;
    bottom: number;
    left: number;
    header: number;
    footer: number;
    headerRef?: string;
    footerRef?: string;
    headerFirstRef?: string;
    footerFirstRef?: string;
    headerEvenRef?: string;
    footerEvenRef?: string;
    titlePg?: boolean;
    headerBlocks?: Block[];
    footerBlocks?: Block[];
    headerFirstBlocks?: Block[];
    footerFirstBlocks?: Block[];
    headerEvenBlocks?: Block[];
    footerEvenBlocks?: Block[];
    pageNumStart?: number;
    pageNumFmt?: string;
    type?: string;
}
export interface DocxModel {
    blocks: Block[];
    sections: Sect[];
    title?: string;
    author?: string;
    header: Block[];
    footer: Block[];
    warnings: string[];
    evenAndOddHeaders?: boolean;
}
export declare function readDocx(data: Buffer): DocxModel;
export declare function renderDocx(doc: PdfDocument, model: DocxModel, opts?: {
    continueDoc?: boolean;
}): void;
export interface DocxResult {
    doc: PdfDocument;
    warnings: string[];
}
/** Convierte un .docx a un PdfDocument (usa tamaño de página y márgenes del documento). */
export declare function convertDocx(data: Buffer, options?: DocumentOptions): DocxResult;
/** Añade un .docx a un documento existente (para unir varios archivos). */
export declare function appendDocx(doc: PdfDocument, data: Buffer): string[];
export {};
