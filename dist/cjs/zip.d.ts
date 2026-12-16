export interface ZipReaderOptions {
    maxEntrySize?: number;
    maxTotalUncompressedSize?: number;
    maxEntries?: number;
}
export declare class ZipReader {
    private entries;
    private centralOffset;
    private readonly buf;
    constructor(buf: Buffer, options?: ZipReaderOptions);
    has(name: string): boolean;
    names(): string[];
    read(name: string): Buffer | null;
    text(name: string): string | null;
}
