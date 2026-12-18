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
export declare function buildIccTransformCacheKey(src: Buffer, dst: Buffer, intent: Intent, blackPointCompensation: boolean): string;
export type PdfA3AttachmentRelationship = "Source" | "Data" | "Alternative" | "Supplement" | "Unspecified";
/** Archivo asociado e incrustado en un documento PDF/A-3. */
export interface PdfA3Attachment {
    filename: string;
    data: Buffer;
    mimeType: string;
    relationship: PdfA3AttachmentRelationship;
    description?: string;
    /** Fecha de última modificación del archivo; si se omite se usa la fecha del documento. */
    modDate?: Date;
}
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
    /** Perfil ICC CMYK de destino (FOGRA39, SWOP…). Obligatorio y se incrusta en el OutputIntent PDF/X. */
    iccCmyk?: Buffer;
    outputConditionIdentifier?: string;
    outputCondition?: string;
    /**
     * Gestión de color con perfil ICC. Por defecto se activa en los perfiles CMYK/PDF/X cuando indicas `iccCmyk`.
     * `false` la desactiva. Un objeto permite elegir perfiles, intención y compensación de punto negro.
     */
    /**
     * Exige gestión ICC real al generar CMYK: requiere perfil de destino y rechaza
     * conversiones RGB aproximadas o imágenes CMYK sin perfil de origen.
     * Sin esta opción se conserva el modo de compatibilidad con advertencias.
     */
    requireIccColorManagement?: boolean;
    colorManagement?: boolean | {
        /** Perfil CMYK de destino (por defecto, `iccCmyk`). En PDF/A sirve para convertir imágenes/colores CMYK a RGB. */
        cmykProfile?: Buffer;
        /** Perfil RGB: origen al generar CMYK; destino/output intent al generar PDF/A (por defecto sRGB). */
        rgbProfile?: Buffer;
        intent?: Intent;
        blackPointCompensation?: boolean;
    };
    /** Sobreimpresión del texto negro 100 % K (práctica de imprenta). Por defecto activa en CMYK/PDF/X. */
    overprintBlackText?: boolean;
    compress?: boolean;
    date?: Date;
    /** Archivos asociados. Solo se permiten en PDF/A-3b; cada uno debe declarar MIME y relación. */
    attachments?: PdfA3Attachment[];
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
    lang?: string;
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
        spot: number;
    };
    /** Máxima cobertura de tinta de un único color vectorial/texto; no suma objetos superpuestos. */
    maxVectorTac: number | null;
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
export interface TableOptions {
    headers?: string[];
    rows: (string | number)[][];
    /** Pesos relativos de cada columna. */
    columnWidths?: number[];
    align?: Align[];
    fontSize?: number;
    headerFill?: Color;
    headerColor?: Color;
    zebra?: Color | false;
    borderColor?: Color;
    padding?: number;
    x?: number;
    width?: number;
    repeatHeader?: boolean;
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
    private readonly spotSpaces;
    private readonly deviceNSpaces;
    private readonly pages;
    private readonly deferredPageFields;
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
    private outputRgbProfile;
    private cmykBack;
    private cmOpts;
    /** Distinguish an explicit BPC choice from the intent-dependent default. */
    private cmBpcExplicit;
    /** Bound retained 3D/4D CLUTs when a document embeds many distinct ICC profiles. */
    private static readonly MAX_CACHED_COLOR_TRANSFORMS;
    private tcache;
    private pageOverprint;
    private cmx;
    private cmxBack;
    private unmanagedCmykFallback;
    private unmanagedCmykToRgbFallback;
    private unmanagedCmykImageSource;
    private unmanagedGrayToCmykFallback;
    /** Máximo TAC especificado por un único color vectorial/texto; no modela solapamientos geométricos. */
    private maxVectorTac;
    private readonly attachments;
    /** Defensive snapshot used both for ICC transforms and the embedded OutputIntent. */
    private readonly iccCmyk;
    /** Security/output switches are snapshotted; mutating the caller's options later must not weaken validation. */
    private readonly requireIccColorManagement;
    private readonly compress;
    private readonly overprintBlackText;
    private readonly outputConditionIdentifier;
    private readonly outputCondition;
    /** Document metadata is captured at construction so caller mutations cannot rewrite the PDF. */
    private readonly title;
    private readonly author;
    private readonly subject;
    private readonly keywords;
    private readonly creator;
    private readonly lang;
    private readonly profileName;
    private readonly fontCatalog;
    constructor(options?: DocumentOptions);
    private validateAttachments;
    private buildAssociatedFiles;
    private validateMargins;
    private setupColorManagement;
    private transform;
    private parseIcc;
    private grayBytesToCmyk;
    private convertPixels;
    private toOutputRgbBytes;
    private toOutputRgbComponents;
    private isOutputRgbLike;
    private hasCustomRgbOutput;
    private static maxTac;
    private recordVectorTac;
    private cmykOf;
    /** Convierte una tinta CMYK a componentes RGB continuos para funciones PDF. */
    private rgbUnitOfCmyk;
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
    /** Márgenes de la página completa (sin tener en cuenta las columnas). */
    get pageMargins(): {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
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
        };
    }): this;
    /** Función que dibuja encabezados y pies en cada página (se ejecuta al generar el PDF). */
    setHeaderFooter(fn: ((doc: PdfDocument, pageIndex: number, total: number) => void) | null): this;
    /** Inserta los campos PAGE/NUMPAGES del cuerpo cuando ya se conoce el total de páginas. */
    drawDeferredPageFields(pageIndex: number, totalPages: number): void;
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
    private iccCmykColorSpaceObject;
    /** Registra un espacio ICCBased CMYK para etiquetar los valores de dispositivo con el perfil de destino. */
    private registerOutputIccColorSpace;
    private registerSpotColor;
    private registerDeviceNColor;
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
        drawRange: (x: number, y: number, start: number, end: number) => void;
    };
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
    }): void;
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
        wrap?: "none" | "square" | "topbottom";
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
        percent?: boolean;
        orientation?: "horizontal" | "vertical";
    }): this;
    areaChart(o: {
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
        percent?: boolean;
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
     * Verificación previa: qué espacios de color, fuentes e imágenes (con su resolución real y tinta total)
     * contiene el documento. Llámalo antes de `toBuffer()`.
     */
    report(): PreflightReport;
    save(path: string): void;
}
