"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseCsv = parseCsv;
function parseCsv(input, options = {}) {
    if (typeof input !== "string")
        throw new TypeError("CSV debe ser una cadena.");
    if (options === null || typeof options !== "object" || Array.isArray(options)) {
        throw new TypeError("Las opciones CSV deben ser un objeto.");
    }
    const limits = {
        maxInputLength: options.maxInputLength ?? 64 * 1024 * 1024,
        maxRows: options.maxRows ?? 1_000_000,
        maxColumns: options.maxColumns ?? 16_384,
        maxCellLength: options.maxCellLength ?? 16 * 1024 * 1024,
    };
    for (const [label, value] of Object.entries(limits)) {
        if (!Number.isSafeInteger(value) || value < 1) {
            throw new RangeError(`Límite CSV inválido: ${label} debe ser un entero positivo.`);
        }
    }
    if (input.length > limits.maxInputLength) {
        throw new RangeError(`CSV supera la longitud máxima permitida (${limits.maxInputLength}).`);
    }
    const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
    const firstRecordCounts = { ",": 0, ";": 0, "\t": 0 };
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"')
                i++;
            else if (c === '"')
                quoted = false;
        }
        else if (c === '"')
            quoted = true;
        else if (c === "\r" || c === "\n")
            break;
        else if (c in firstRecordCounts)
            firstRecordCounts[c]++;
    }
    const delim = [",", ";", "\t"].reduce((best, candidate) => firstRecordCounts[candidate] > firstRecordCounts[best] ? candidate : best, ",");
    const rows = [];
    let row = [], cell = "", inQuotes = false, afterQuote = false;
    let line = 1, column = 0, recordCount = 0;
    const fail = (message) => { throw new Error(`CSV inválido en línea ${line}, columna ${Math.max(1, column)}: ${message}`); };
    const append = (value) => {
        if (cell.length + value.length > limits.maxCellLength) {
            throw new RangeError(`Campo CSV supera la longitud máxima permitida (${limits.maxCellLength}) en línea ${line}, columna ${Math.max(1, column)}.`);
        }
        cell += value;
    };
    const pushRow = () => {
        if (row.length + 1 > limits.maxColumns) {
            throw new RangeError(`Registro CSV supera el máximo de columnas permitido (${limits.maxColumns}) en línea ${line}.`);
        }
        if (++recordCount > limits.maxRows) {
            throw new RangeError(`CSV supera el máximo de registros permitido (${limits.maxRows}).`);
        }
        row.push(cell);
        if (row.some((value) => value !== ""))
            rows.push(row);
        row = [];
        cell = "";
        afterQuote = false;
    };
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        column++;
        if (inQuotes) {
            if (c === '"') {
                if (text[i + 1] === '"') {
                    append('"');
                    i++;
                    column++;
                }
                else {
                    inQuotes = false;
                    afterQuote = true;
                }
            }
            else {
                append(c);
                if (c === "\n") {
                    line++;
                    column = 0;
                }
                else if (c === "\r" && text[i + 1] !== "\n") {
                    line++;
                    column = 0;
                }
            }
            continue;
        }
        if (afterQuote) {
            if (c === delim) {
                if (row.length + 2 > limits.maxColumns) {
                    throw new RangeError(`Registro CSV supera el máximo de columnas permitido (${limits.maxColumns}) en línea ${line}.`);
                }
                row.push(cell);
                cell = "";
                afterQuote = false;
            }
            else if (c === "\r" || c === "\n") {
                if (c === "\r" && text[i + 1] === "\n")
                    i++;
                pushRow();
                line++;
                column = 0;
            }
            else if (c !== " " && c !== "\t")
                fail("hay caracteres después de cerrar un campo entrecomillado");
            continue;
        }
        if (c === '"') {
            if (cell.length)
                fail("comilla dentro de un campo no entrecomillado");
            inQuotes = true;
        }
        else if (c === delim) {
            if (row.length + 2 > limits.maxColumns) {
                throw new RangeError(`Registro CSV supera el máximo de columnas permitido (${limits.maxColumns}) en línea ${line}.`);
            }
            row.push(cell);
            cell = "";
        }
        else if (c === "\r" || c === "\n") {
            if (c === "\r" && text[i + 1] === "\n")
                i++;
            pushRow();
            line++;
            column = 0;
        }
        else
            append(c);
    }
    if (inQuotes)
        fail("campo entrecomillado sin cierre");
    if (cell.length || row.length || afterQuote)
        pushRow();
    return rows;
}
