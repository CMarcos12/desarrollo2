import { Line, FontKey } from "./textlayout.js";
import { Color } from "./color.js";
import { Intent } from "./icc-profile.js";
import { FontCatalog } from "./fontcatalog.js";
export type ProfileName = "pdf" | "cmyk" | "pdfa-1b" | "pdfa-2b" | "pdfa-3b" | "pdfx-1a" | "pdfx-3" | "pdfx-4";
export type PageSize = "A3" | "A4" | "A5" | "Letter" | "Legal" | [number, number];
export type { FontKey } from "./textlayout.js";
export type Align = "left" | "center" | "right" | "start" | "end" | "justify";
/** Archivo de fuente: Buffer, o { data, index } para colecciones .ttc. */
export type FontSource = Buffer | {
    data: Buffer;
    index?: number;
};
export type FontFamilySources = Partial<Record<FontKey, FontSource>> & {
    /** Si se indica (p. ej. "ja", "zh", "ko"), esta fuente se prefiere para ese idioma. */
    lang?: string;
};
interface ProfileSpec {
    version: string;
    colorSpace: "rgb" | "cmyk";
    transparency: boolean;
    pdfa?: 1 | 2 | 3;
    pdfx?: "1a" | "3" | "4";
}
export declare const PALETTE: Color[];
export interface DocumentOptions {
    profile?: ProfileName;
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    creator?: string;
    lang?: string;
    pageSize?: PageSize;
    landscape?: boolean;
    /** Márgenes en puntos (1 cm ≈ 28.35 pt). */
    margin?: number | {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
    /** Sangrado en puntos: se añade alrededor de la página (útil en PDF/X). */
    bleed?: number;
    /** Fuentes TrueType (.ttf). `regular` es obligatoria si se usa texto. */
    fonts?: FontFamilySources;
    /** Fuentes de respaldo, en orden: se usa la primera que tenga el carácter (otros idiomas, CJK, emoji…). */
    fallbackFonts?: FontFamilySources[];
    /**
     * Catálogo de fuentes instaladas. Si se indica, cada fragmento de texto usa la fuente que pide
     * (p. ej. la de un documento Word, con sustitutas de medidas equivalentes) y los caracteres que le
     * falten se toman de fuentes adecuadas a su escritura.
     */
    fontCatalog?: FontCatalog;
    /** Perfil ICC CMYK de salida (FOGRA39, SWOP…). Obligatorio en PDF/X; el identificador de condición no lo sustituye. */
    iccCmyk?: Buffer;
    outputConditionIdentifier?: string;
    outputCondition?: string;
    /**
     * Gestión de color con perfil ICC. Por defecto se activa en los perfiles CMYK/PDF/X cuando indicas `iccCmyk`.
     * `false` la desactiva. Un objeto permite elegir perfiles, intención y compensación de punto negro.
     */
    colorManagement?: boolean | {
        /** Perfil CMYK de destino (por defecto, `iccCmyk`). En PDF/A sirve para convertir imágenes/colores CMYK a RGB. */
        cmykProfile?: Buffer;
        /** Perfil RGB de origen (por defecto sRGB). */
        rgbProfile?: Buffer;
        intent?: Intent;
        blackPointCompensation?: boolean;
    };
    /** Sobreimpresión del texto negro 100 % K (práctica de imprenta). Por defecto activa en CMYK/PDF/X. */
    overprintBlackText?: boolean;
    compress?: boolean;
    date?: Date;
}
export interface TextStyle {
    font?: FontKey;
    size?: number;
    color?: Color;
    align?: Align;
    /** Multiplicador de interlineado (por defecto 1.3). */
    lineHeight?: number;
    /** Ancho disponible (por defecto, el ancho útil de la página). */
    width?: number;
    spaceAfter?: number;
    spaceBefore?: number;
    /** Fuerza la dirección del párrafo (true = derecha a izquierda). Por defecto se detecta sola. */
    rtl?: boolean;
    /** Idioma BCP-47 ("ar", "ur", "hi", "ja"…): mejora formas locales y segmentación. */
    lang?: string;
    underline?: boolean;
    strike?: boolean;
    indentLeft?: number;
    indentRight?: number;
    /** Sangría de la primera línea (negativa = sangría francesa). */
    firstLine?: number;
    /** Interlineado exacto en puntos (sustituye al multiplicador). */
    lineExact?: number;
    /** Interlineado mínimo en puntos. */
    lineAtLeast?: number;
    /** Interlineado medido sobre la altura natural de la fuente (como Word). */
    lineNatural?: boolean;
    /** Evita líneas viudas/huérfanas (por defecto, sí, como Word). */
    widowControl?: boolean;
    /** Mantiene el párrafo en la misma página que el siguiente. */
    keepNext?: boolean;
    /** No parte el párrafo entre páginas. */
    keepLines?: boolean;
    /** Tabulaciones personalizadas (pos en pt desde el margen izquierdo). */
    tabs?: {
        pos: number;
        align: "left" | "center" | "right" | "decimal";
        leader?: string;
    }[];
    /** Separación de las tabulaciones por defecto (pt). */
    tabDefault?: number;
    /** Bordes del párrafo (grosor y separación en pt). */
    border?: {
        top?: PBorder | null;
        left?: PBorder | null;
        bottom?: PBorder | null;
        right?: PBorder | null;
    };
    /** Color de fondo del párrafo. */
    shade?: Color;
}
export interface PBorder {
    w: number;
    color: Color;
    space?: number;
}
/** Fragmento de texto con formato propio dentro de un párrafo. */
export interface RichSpan {
    family?: string;
    familyEa?: string;
    familyCs?: string;
    bg?: Color;
    text: string;
    font?: FontKey;
    size?: number;
    color?: Color;
    underline?: boolean;
    strike?: boolean;
    shift?: number;
    lang?: string; /** URI externa segura o referencia interna (#marcador). */
    href?: string; /** Destino nombrado registrado en la posición del fragmento. */
    anchor?: string;
}
/** Informe de verificación previa a imprenta («preflight»). */
export interface PreflightReport {
    profile: ProfileName;
    colorSpace: "rgb" | "cmyk";
    pages: number;
    fonts: {
        name: string;
        embedded: boolean;
        glyphs: number;
    }[];
    images: {
        name: string;
        pixels: string;
        colorSpace: string;
        profile: string;
        converted: boolean;
        hasAlpha: boolean;
        minPpi: number | null;
        maxPpi: number | null;
        tac: number | null;
        uses: number;
    }[];
    /** Operadores de color usados en el contenido de las páginas. */
    colorOperators: {
        rgb: number;
        cmyk: number;
        gray: number;
    };
    warnings: string[];
    /** true si no se detectaron problemas para el perfil elegido. */
    ok: boolean;
}
export interface ShapeStyle {
    fill?: Color;
    stroke?: Color;
    lineWidth?: number;
    dash?: number[];
}
/** Valor de una celda de tabla nativa. Las opciones visuales sobrescriben las de columna. */
export interface TableCell {
    text: string | number;
    fill?: Color;
    color?: Color;
    bold?: boolean;
    /** Tamaño de fuente propio de esta celda, en puntos. */
    fontSize?: number;
    align?: Align;
    valign?: "top" | "center" | "bottom";
    /** Número de columnas lógicas que ocupa esta celda (incluida la actual). */
    colSpan?: number;
}
export type TableCellValue = string | number | TableCell;
export interface TableOptions {
    headers?: (string | TableCell)[];
    rows: TableCellValue[][];
    /** Pesos relativos de cada columna. */
    columnWidths?: number[];
    align?: Align[];
    /** Alineación vertical por columna; centra o alinea al fondo usando el espacio libre de cada celda en cada fragmento paginado. */
    valign?: ("top" | "center" | "bottom")[];
    fontSize?: number;
    headerFill?: Color;
    headerColor?: Color;
    zebra?: Color | false;
    borderColor?: Color;
    padding?: number;
    x?: number;
    width?: number;
    repeatHeader?: boolean;
    /** Si es true, traslada a la página siguiente las filas que caben completas en una página pero no en el espacio restante. Las filas más altas que una página siguen fragmentándose. */
    keepRows?: boolean;
    /** Tabla de derecha a izquierda (árabe, hebreo, persa, urdu). */
    rtl?: boolean;
    lang?: string;
}
export declare class PdfDocument {
    readonly options: DocumentOptions;
    readonly spec: ProfileSpec;
    private readonly w;
    private readonly catalogObj;
    private readonly pagesObj;
    private readonly families;
    private readonly entries;
    private readonly pickCache;
    private readonly provider;
    private readonly images;
    private readonly pages;
    private readonly destinations;
    private readonly processedAnchors;
    private readonly outlineEntries;
    private generatedDestinationSequence;
    private readonly generatedDestinationNames;
    private page;
    private cursor;
    private finished;
    /** true si la página actual empezó por un salto automático (Word suprime ahí el espacio previo). */
    private naturalTop;
    /** Espacio posterior del último párrafo: se funde (máximo) con el espacio previo del siguiente, como en Word. */
    private pendingAfter;
    /** Columnas de texto: n columnas con separación `gap`; márgenes de página en `baseM`. */
    private cols;
    private baseM;
    private m;
    private defaultSize;
    private defaultLandscape;
    private headerFooter;
    private readonly bleed;
    private readonly date;
    private outCmyk;
    private rgbDefault;
    private srgbProfile;
    private cmykBack;
    private cmOpts;
    private tcache;
    private pageOverprint;
    private readonly linkWarnings;
    private cmx;
    private cmxBack;
    constructor(options?: DocumentOptions);
    private setupColorManagement;
    private transform;
    private parseIcc;
    private convertPixels;
    private isSrgbLike;
    private static maxTac;
    private cmykOf;
    private rgbOf;
    addPage(size?: PageSize, landscape?: boolean): this;
    pageBreak(): this;
    private get colWidth();
    private applyColumn;
    /** Salto automático: pasa a la columna siguiente o, si no hay, a una página nueva. */
    private breakPage;
    /** Salto de columna explícito. */
    columnBreak(): this;
    /** Reparte el texto en `n` columnas a partir de la posición actual (n = 1 vuelve a una sola columna). */
    setColumns(n: number, gap?: number): this;
    /** Configura columnas DOCX de anchos explícitos (puntos) y separaciones entre columnas. */
    setColumnWidths(widths: number[], gaps?: number[]): this;
    /** Márgenes de la página completa (sin tener en cuenta las columnas). */
    get pageMargins(): {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
    /** Coordenada vertical donde comienza el flujo de la columna activa. */
    get columnTop(): number;
    /** Inicia una sección nueva (en página nueva) con tamaño y márgenes propios. */
    section(o?: {
        pageSize?: PageSize;
        landscape?: boolean;
        margin?: number | {
            top: number;
            right: number;
            bottom: number;
            left: number;
        };
        columns?: {
            n: number;
            gap?: number;
            widths?: number[];
            gaps?: number[];
        };
        startOn?: "odd" | "even";
    }): this;
    /** Función que dibuja encabezados y pies en cada página (se ejecuta al generar el PDF). */
    setHeaderFooter(fn: ((doc: PdfDocument, pageIndex: number, total: number) => void) | null): this;
    /** Ejecuta `fn` con la página indicada como activa (para dibujar encabezados). */
    withPage(index: number, fn: () => void): void;
    get margins(): {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
    /** Reserva espacio: salta de página si no caben `h` puntos. */
    ensureRoom(h: number): void;
    get bottomLimit(): number;
    get pageCount(): number;
    get pageWidth(): number;
    get pageHeight(): number;
    get contentWidth(): number;
    get left(): number;
    get y(): number;
    set y(v: number);
    private top;
    private bottom;
    private ensureSpace;
    spacer(h: number): this;
    /** Aplica el espacio pendiente del párrafo anterior (antes de colocar un objeto en el flujo). */
    flushSpace(): void;
    private fillOp;
    private strokeOp;
    private resolveIn;
    private pickFont;
    private entryOf;
    private mkStyle;
    private spansOf;
    private layout;
    /** Solo las escrituras índicas reordenan glifos respecto al texto: ahí hace falta ActualText. En RTL los lectores ya reordenan bien con ToUnicode. */
    /**
     * Código que se escribe en el PDF para un glifo. Si el mismo glifo representa textos distintos
     * (p. ej. la «ي» árabe y la «ی» persa), se le da otro código y se mapea con CIDToGIDMap,
     * para que copiar y buscar texto devuelva el carácter correcto.
     */
    private codeFor;
    private static COMPLEX;
    private drawToken;
    /** Puntos (o guiones) de relleno entre el texto y una tabulación, alineados a la derecha del hueco. */
    private drawLeader;
    /** Dibuja una línea ya diseñada dentro de la caja [left, left+avail] con su borde superior en yTop. */
    private drawLayoutLine;
    private get overprint();
    private isPureK;
    private lineAlign;
    /** Texto en posición absoluta. Devuelve la altura usada. */
    text(content: string | RichSpan[], x: number, y: number, st?: TextStyle): number;
    /** Prepara un párrafo sin dibujarlo: devuelve su altura y una función para dibujarlo en (x, y). */
    prepareParagraph(content: string | RichSpan[], st: TextStyle, width: number): {
        height: number;
        lines: Line[];
        draw: (x: number, y: number) => void;
        drawLines: (start: number, end: number, x: number, y: number) => void;
    };
    /** Intersecciones horizontales de un contorno OOXML normalizado (regla par-impar). */
    private polygonIntervals;
    /** Devuelve las franjas horizontales que el polígono ocupa durante toda la altura de una línea. */
    private polygonBandIntervals;
    /** Zonas ocupadas por objetos flotantes: devuelve el hueco horizontal libre para una línea en (y, h). */
    private freeSpan;
    /** Registra un objeto flotante: el texto de los párrafos siguientes lo rodeará. */
    addExclusion(r: {
        x: number;
        y: number;
        w: number;
        h: number;
    }, mode: "square" | "topbottom", dist?: {
        t: number;
        b: number;
        l: number;
        r: number;
    }, side?: "both" | "left" | "right" | "largest", polygon?: {
        x: number;
        y: number;
    }[]): void;
    /** Dibuja `fn` detrás del texto de la página actual. */
    behind(fn: () => void): void;
    /**
     * Coloca un objeto anclado (imagen, cuadro, tabla…) en una posición exacta, como hace Word:
     * relativa a la página, al margen, a la columna o al párrafo de anclaje.
     */
    placeObject(o: {
        w: number;
        h: number;
        relH?: string;
        alignH?: string;
        offH?: number;
        relV?: string;
        alignV?: string;
        offV?: number;
        /** Coordenadas absolutas desde la esquina superior izquierda de página (wp:simplePos). */
        simplePos?: {
            x: number;
            y: number;
        };
        wrap?: "none" | "square" | "topbottom";
        polygon?: {
            x: number;
            y: number;
        }[];
        wrapSide?: "both" | "left" | "right" | "largest";
        behind?: boolean;
        dist?: {
            t: number;
            b: number;
            l: number;
            r: number;
        };
        draw: (x: number, y: number) => void;
    }, anchorY?: number): {
        x: number;
        y: number;
    };
    private onPage;
    /** Pinta fondo y bordes de un tramo de párrafo en su página (detrás del texto). */
    private paintParBox;
    /** Párrafo con salto de línea y de página automáticos; rodea los objetos flotantes y evita viudas y huérfanas. */
    paragraph(content: string | RichSpan[], st?: TextStyle): this;
    /** Reserva un nombre único para destinos creados por conversiones que se añaden al mismo PDF. */
    uniqueDestinationName(prefix?: string, reservedNames?: Iterable<string>): string;
    /** Añade una entrada al panel de marcadores PDF. El destino debe existir como RichSpan.anchor. */
    addOutlineItem(title: string, level: number, destination: string): this;
    heading(str: string | RichSpan[], level?: number, st?: TextStyle): this;
    /** Ancho (en puntos) de un texto de una línea. */
    measure(s: string, size?: number, font?: FontKey): number;
    rule(color?: Color): this;
    private paint;
    private emit;
    private py;
    rect(x: number, y: number, w: number, h: number, s?: ShapeStyle): this;
    line(x1: number, y1: number, x2: number, y2: number, s?: ShapeStyle): this;
    polygon(pts: [number, number][], s?: ShapeStyle, close?: boolean): this;
    ellipse(cx: number, cy: number, rx: number, ry: number, s?: ShapeStyle): this;
    circle(cx: number, cy: number, r: number, s?: ShapeStyle): this;
    private xobj;
    private registerImage;
    image(src: Buffer | string, o?: {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        align?: Align;
        crop?: {
            l: number;
            t: number;
            r: number;
            b: number;
        };
        rotate?: number;
    }): {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    table(o: TableOptions): this;
    private place;
    private label;
    private fit;
    barChart(o: {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        data: {
            label: string;
            value: number;
            color?: Color;
        }[];
        title?: string;
        color?: Color;
        showValues?: boolean;
    }): this;
    /** Barras con varias series (agrupadas o apiladas) y leyenda. */
    groupedBarChart(o: {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        labels: string[];
        series: {
            name: string;
            values: number[];
            color?: Color;
        }[];
        title?: string;
        stacked?: boolean;
    }): this;
    lineChart(o: {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        labels: string[];
        series: {
            name: string;
            values: number[];
            color?: Color;
        }[];
        title?: string;
    }): this;
    pieChart(o: {
        x?: number;
        y?: number;
        width?: number;
        height?: number;
        data: {
            label: string;
            value: number;
            color?: Color;
        }[];
        title?: string;
    }): this;
    private datePdf;
    private xmp;
    private buildFont;
    toBuffer(): Buffer;
    /**
     * Diagnóstico preliminar de colores, fuentes e imágenes. `ok` significa que no se detectaron
     * advertencias de esta revisión; NO certifica conformidad PDF/A ni PDF/X.
     */
    report(): PreflightReport;
    save(path: string): void;
}
