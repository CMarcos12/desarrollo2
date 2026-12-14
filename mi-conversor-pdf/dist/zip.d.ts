export declare class ZipReader {
    private readonly buf;
    private entries;
    private centralOffset;
    constructor(buf: Buffer);
    has(name: string): boolean;
    names(): string[];
    read(name: string): Buffer | null;
    text(name: string): string | null;
}
