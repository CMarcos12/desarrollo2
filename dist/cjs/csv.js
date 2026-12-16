"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseCsv = parseCsv;
/** CSV parser with quoted delimiters, escaped quotes and multiline fields. */
function parseCsv(input) {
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
    let line = 1, column = 0;
    const fail = (message) => { throw new Error(`CSV inválido en línea ${line}, columna ${Math.max(1, column)}: ${message}`); };
    const pushRow = () => {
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
                    cell += '"';
                    i++;
                    column++;
                }
                else {
                    inQuotes = false;
                    afterQuote = true;
                }
            }
            else {
                cell += c;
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
            cell += c;
    }
    if (inQuotes)
        fail("campo entrecomillado sin cierre");
    if (cell.length || row.length || afterQuote)
        pushRow();
    return rows;
}
