/** Lector ZIP acotado y validado para paquetes OOXML/DOCX (almacenado y deflate). */
export declare class ZipReader {
    private readonly buf;
    private entries;
    constructor(buf: Buffer);
    has(name: string): boolean;
    names(): string[];
    read(name: string): Buffer | null;
    text(name: string): string | null;
}
