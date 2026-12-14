import { TtfFont } from "./ttf.cjs";
import type { FontKey } from "./textlayout.cjs";
export declare class FontCatalog {
    private byFamily;
    private loaded;
    private cache;
    readonly files: number;
    /** `dirs`: carpetas adicionales; `system`: incluir las carpetas de fuentes del sistema (por defecto, sí). */
    constructor(o?: {
        dirs?: string[];
        system?: boolean;
    });
    get families(): string[];
    has(family: string): boolean;
    private resolveFamily;
    private pickEntry;
    private load;
    /** Fuente de la familia indicada (o su sustituta) en el estilo pedido; null si no hay ninguna. */
    font(family: string, key: FontKey): {
        ttf: TtfFont;
        fauxBold: boolean;
        fauxItalic: boolean;
    } | null;
    /** Candidatas para un carácter que la fuente principal no tiene: según su escritura e idioma. */
    fallbackFor(script: string, lang: string | undefined, key: FontKey): {
        ttf: TtfFont;
        fauxBold: boolean;
        fauxItalic: boolean;
    }[];
}
