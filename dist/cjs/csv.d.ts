/** CSV parser with quoted delimiters, escaped quotes and multiline fields. */
export interface CsvParseOptions {
    /** Maximum input length in UTF-16 code units (default: 64 MiB). */
    maxInputLength?: number;
    /** Maximum physical records, including blank records (default: 1,000,000). */
    maxRows?: number;
    /** Maximum columns in any record (default: 16,384). */
    maxColumns?: number;
    /** Maximum field length in UTF-16 code units (default: 16 MiB). */
    maxCellLength?: number;
}
export declare function parseCsv(input: string, options?: CsvParseOptions): string[][];
