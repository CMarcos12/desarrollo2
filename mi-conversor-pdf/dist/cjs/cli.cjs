#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("./index.cjs");
const docx_js_1 = require("./docx.cjs");
const AYUDA = `
Uso: conversor-pdf <archivos o carpetas...> [opciones]

Entradas: .docx  .txt  .csv  .json (descripción de documento)  .jpg  .png  .gif  .bmp

Opciones:
  -f, --formato <perfil>   pdf | cmyk | pdfa-1b | pdfa-2b | pdfa-3b | pdfx-1a | pdfx-3 | pdfx-4   (def. pdf)
  -o, --salida <ruta>      Carpeta de salida (o archivo .pdf si usas --unir)
      --unir               Unir todas las entradas en un solo PDF
      --font <ttf>         Fuente normal (.ttf/.otf; en .ttc usa archivo.ttc#2)   --font-bold  --font-italic
      --fuentes <carpeta>  Carpeta(s) con fuentes (separadas por coma). Se usan además de las del sistema
      --sin-sistema        No usar las fuentes instaladas en el sistema
      --fallback <lista>   Fuentes de respaldo separadas por coma (otros idiomas), p. ej. arab.ttf,cjk.ttc#2@zh,cjk.ttc#0@ja
      --icc-cmyk <icc>     Perfil ICC CMYK de imprenta (obligatorio en PDF/X, salvo --condicion)
      --condicion <id>     Condición de salida registrada, p. ej. FOGRA39
      --intencion <i>      Gestión de color: perceptual | relative | saturation (def. relative)
      --sin-bpc            Desactiva la compensación de punto negro
      --verificar          Muestra un informe previo (color, imágenes, resolución, tinta total, fuentes)
      --sin-gestion        Desactiva la gestión de color ICC (conversión simple)
      --pagina <A4|A3|A5|Letter|Legal>   (def. A4)      --horizontal
      --sangrado <mm>      Sangrado en milímetros (PDF/X)
      --titulo <texto>     --autor <texto>
  -h, --ayuda
`;
const MM = 72 / 25.4;
const FUENTES_COMUNES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "/Library/Fonts/Arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "C:\\Windows\\Fonts\\arial.ttf",
];
function fuente(spec) {
    const m = /^(.*?)(?:#(\d+))?(?:@([A-Za-z-]+))?$/.exec(spec);
    const src = m[2] ? { data: (0, node_fs_1.readFileSync)(m[1]), index: Number(m[2]) } : (0, node_fs_1.readFileSync)(m[1]);
    return src;
}
function idiomaDe(spec) { return /@([A-Za-z-]+)$/.exec(spec)?.[1]; }
function args(argv) {
    const files = [];
    const o = {};
    const alias = { "-f": "formato", "-o": "salida", "-h": "ayuda" };
    const flags = new Set(["unir", "horizontal", "ayuda", "sin-bpc", "sin-gestion", "verificar", "sin-sistema"]);
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith("-")) {
            const k = alias[a] ?? a.replace(/^--/, "");
            if (flags.has(k))
                o[k] = true;
            else
                o[k] = argv[++i];
        }
        else
            files.push(a);
    }
    return { files, o };
}
function parseCsv(text) {
    const first = text.split(/\r?\n/)[0] ?? "";
    const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
            if (c === '"' && text[i + 1] === '"') {
                cell += '"';
                i++;
            }
            else if (c === '"')
                q = false;
            else
                cell += c;
        }
        else if (c === '"')
            q = true;
        else if (c === delim) {
            row.push(cell);
            cell = "";
        }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && text[i + 1] === "\n")
                i++;
            row.push(cell);
            cell = "";
            if (row.some((x) => x !== ""))
                rows.push(row);
            row = [];
        }
        else
            cell += c;
    }
    row.push(cell);
    if (row.some((x) => x !== ""))
        rows.push(row);
    return rows;
}
function aplicarBloque(doc, b, base) {
    switch (b.type) {
        case "heading":
            doc.heading(b.text, b.level ?? 1, b);
            break;
        case "paragraph":
            doc.paragraph(b.text, b);
            break;
        case "table":
            doc.table(b);
            break;
        case "image":
            doc.image((0, node_path_1.resolve)(base, b.path), b);
            break;
        case "barChart":
            doc.barChart(b);
            break;
        case "lineChart":
            doc.lineChart(b);
            break;
        case "pieChart":
            doc.pieChart(b);
            break;
        case "rule":
            doc.rule();
            break;
        case "spacer":
            doc.spacer(b.height ?? 12);
            break;
        case "pagebreak":
            doc.pageBreak();
            break;
        default: throw new Error(`Bloque desconocido: ${String(b.type)}`);
    }
}
function agregar(doc, file) {
    const ext = (0, node_path_1.extname)(file).toLowerCase();
    const base = (0, node_path_1.dirname)(file);
    if (ext === ".txt") {
        for (const p of (0, node_fs_1.readFileSync)(file, "utf8").split(/\r?\n\s*\r?\n/))
            if (p.trim())
                doc.paragraph(p.trim());
    }
    else if (ext === ".csv") {
        const rows = parseCsv((0, node_fs_1.readFileSync)(file, "utf8"));
        if (rows.length)
            doc.table({ headers: rows[0], rows: rows.slice(1), zebra: "#F5F5F5" });
    }
    else if (ext === ".json") {
        const spec = JSON.parse((0, node_fs_1.readFileSync)(file, "utf8"));
        for (const b of spec.blocks)
            aplicarBloque(doc, b, base);
    }
    else if ([".jpg", ".jpeg", ".png", ".gif", ".bmp"].includes(ext)) {
        const buf = (0, node_fs_1.readFileSync)(file);
        doc.image(buf, { align: "center" });
    }
    else
        throw new Error(`Formato de entrada no soportado: ${ext}`);
}
function informe(doc, nombre) {
    const r = doc.report();
    console.log(`\n   Informe de ${nombre} [${r.profile}, espacio ${r.colorSpace.toUpperCase()}, ${r.pages} pág.]`);
    console.log(`   Operadores de color: RGB ${r.colorOperators.rgb} · CMYK ${r.colorOperators.cmyk} · gris ${r.colorOperators.gray}`);
    for (const im of r.images)
        console.log(`   Imagen ${im.name}: ${im.pixels} px, ${im.colorSpace}, perfil: ${im.profile}${im.converted ? " (convertida)" : ""}, ppp ${im.minPpi ?? "?"}${im.maxPpi !== im.minPpi ? "–" + im.maxPpi : ""}${im.tac !== null ? ", tinta máx " + im.tac + " %" : ""}`);
    for (const f of r.fonts)
        console.log(`   Fuente ${f.name}: incrustada, ${f.glyphs} glifos`);
    console.log(r.ok ? "   Resultado: sin avisos" : r.warnings.map((w) => "   AVISO: " + w).join("\n"));
}
function listar(entradas) {
    const out = [];
    for (const e of entradas) {
        if (!(0, node_fs_1.existsSync)(e)) {
            console.error(`[!] No existe: ${e}`);
            continue;
        }
        if ((0, node_fs_1.statSync)(e).isDirectory())
            for (const f of (0, node_fs_1.readdirSync)(e).sort())
                if ([".docx", ".txt", ".csv", ".json", ".jpg", ".jpeg", ".png", ".gif", ".bmp"].includes((0, node_path_1.extname)(f).toLowerCase()))
                    out.push((0, node_path_1.join)(e, f));
                else
                    continue;
        else
            out.push(e);
    }
    return out;
}
function main() {
    const { files, o } = args(process.argv.slice(2));
    if (o.ayuda || !files.length) {
        console.log(AYUDA);
        process.exit(files.length ? 0 : 1);
    }
    const perfil = o.formato ?? "pdf";
    const entradas = listar(files);
    if (!entradas.length) {
        console.error("No hay archivos para convertir.");
        process.exit(1);
    }
    // Fuentes: las del propio Word se buscan entre las instaladas (con sustitutas de medidas equivalentes)
    const catalog = new index_js_1.FontCatalog({ dirs: typeof o.fuentes === "string" ? o.fuentes.split(",").map((x) => x.trim()).filter(Boolean) : [], system: !o["sin-sistema"] });
    const fontPath = o.font;
    const fonts = {};
    if (fontPath)
        fonts.regular = fuente(fontPath);
    if (o["font-bold"])
        fonts.bold = fuente(o["font-bold"]);
    if (o["font-italic"])
        fonts.italic = fuente(o["font-italic"]);
    if (!fonts.regular && !catalog.files) {
        console.error("No encuentro fuentes: indica una con --font archivo.ttf o una carpeta con --fuentes");
        process.exit(1);
    }
    const fallbackFonts = typeof o.fallback === "string" ? o.fallback.split(",").filter(Boolean).map((f) => ({ regular: fuente(f.trim()), lang: idiomaDe(f.trim()) })) : [];
    const opts = {
        profile: perfil, fonts, fallbackFonts, fontCatalog: catalog,
        pageSize: o.pagina ?? "A4",
        landscape: !!o.horizontal,
        title: o.titulo,
        author: o.autor,
        bleed: o.sangrado ? Number(o.sangrado) * MM : 0,
        iccCmyk: o["icc-cmyk"] ? (0, node_fs_1.readFileSync)(o["icc-cmyk"]) : undefined,
        outputConditionIdentifier: o.condicion,
        colorManagement: o["sin-gestion"] ? false : { intent: (o.intencion ?? "relative"), blackPointCompensation: !o["sin-bpc"] },
    };
    let errores = 0, hechos = 0;
    const salida = o.salida ?? ".";
    const unir = !!o.unir;
    let docUnido = null;
    if (!unir)
        (0, node_fs_1.mkdirSync)(salida, { recursive: true });
    for (const f of entradas) {
        process.stdout.write(`-> ${(0, node_path_1.basename)(f)} ... `);
        try {
            const ext = (0, node_path_1.extname)(f).toLowerCase();
            let doc;
            if (ext === ".docx") {
                const buf = (0, node_fs_1.readFileSync)(f);
                if (unir && docUnido) {
                    for (const w of (0, docx_js_1.appendDocx)(docUnido, buf))
                        console.log(`\n   aviso: ${w}`);
                    doc = docUnido;
                }
                else {
                    const r = (0, docx_js_1.convertDocx)(buf, { ...opts, title: opts.title ?? undefined });
                    for (const w of r.warnings)
                        console.log(`\n   aviso: ${w}`);
                    doc = r.doc;
                    if (unir)
                        docUnido = doc;
                }
            }
            else {
                if (unir) {
                    if (!docUnido)
                        docUnido = new index_js_1.PdfDocument({ ...opts, title: opts.title ?? "Documento unido" });
                    else
                        docUnido.pageBreak();
                    doc = docUnido;
                }
                else
                    doc = new index_js_1.PdfDocument({ ...opts, title: opts.title ?? (0, node_path_1.basename)(f, (0, node_path_1.extname)(f)) });
                agregar(doc, f);
            }
            if (o.verificar && !unir)
                informe(doc, (0, node_path_1.basename)(f));
            if (!unir)
                doc.save((0, node_path_1.join)(salida, `${(0, node_path_1.basename)(f, ext)}_${perfil}.pdf`));
            hechos++;
            console.log("OK");
        }
        catch (e) {
            errores++;
            console.log(`ERROR\n   ${e.message}`);
        }
    }
    if (unir && docUnido) {
        const dest = salida.toLowerCase().endsWith(".pdf") ? salida : (0, node_path_1.join)(salida, "unido.pdf");
        (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.resolve)(dest)), { recursive: true });
        docUnido.save(dest);
        console.log(`Creado: ${dest}`);
    }
    console.log(`\nTerminado: ${hechos} correctos, ${errores} con error.`);
    process.exit(errores ? 1 : 0);
}
main();
