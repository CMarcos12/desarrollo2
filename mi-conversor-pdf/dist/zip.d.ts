/** Límites defensivos de lectura para paquetes OOXML/DOCX. */
export interface ZipReaderOptions {
    /** Máximo de bytes descomprimidos por entrada (predeterminado: 256 MiB). */
    maxEntrySize?: number;
    /** Máximo acumulado declarado para todas las entradas (predeterminado: 512 MiB). */
    maxTotalUncompressedSize?: number;
    /** Máximo de entradas del directorio central (predeterminado: 100.000). */
    maxEntries?: number;
}
/** Lector ZIP acotado y validado para paquetes OOXML/DOCX (almacenado y deflate). */
export declare class ZipReader {
    private readonly buf;
    private entries;
    private centralOffset;
    constructor(buf: Buffer, options?: ZipReaderOptions);
    has(name: string): boolean;
    names(): string[];
    read(name: string): Buffer | null;
    text(name: string): string | null;
}
