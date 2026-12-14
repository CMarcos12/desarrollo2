/** Redondea números para el flujo de contenido PDF (sin notación científica). */
export declare function num(v: number): string;
/** Cadena de texto PDF: ASCII entre paréntesis, o UTF-16BE en hexadecimal. */
export declare function pdfText(s: string): string;
/** Escritor de bajo nivel: numera objetos, comprime flujos y genera la tabla xref. */
export declare class PdfWriter {
    version: string;
    private objs;
    alloc(): number;
    set(n: number, body: string | Buffer): void;
    add(body: string | Buffer): number;
    /** `entries` son pares clave/valor ya serializados, p. ej. "/Type /XObject". */
    addStream(entries: string, data: Buffer, compress?: boolean): number;
    build(root: number, info: number, id: Buffer): Buffer;
}
