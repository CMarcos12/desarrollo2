# Automated CI checks

The GitHub Actions workflow `.github/workflows/mi-conversor-pdf-ci.yml` checks:

1. TypeScript builds for ESM and CommonJS.
2. `npm pack` includes ESM output, CommonJS output, declarations, and README; the generated `.tgz` is uploaded as the `mi-conversor-pdf-package` artifact.
3. ZIP reader regression tests for stored/deflate entries, malformed archives, size limits, duplicate entries, inconsistent headers, unsupported methods, and CRC32 integrity.
4. ICC profile tests for grayscale/RGB and CMYK transforms, malformed profiles, tone curves, mft2, mBA, and 1D/2D CLUTs.
5. PDF/X output-intent tests for PDF/X-1a, PDF/X-3 and PDF/X-4, including rejection of missing or non-CMYK output profiles; all three generated samples pass qpdf structural checks.
6. Real bundled PNG, BMP, GIF, baseline/progressive/grayscale/RGB/CMYK JPEG, and ICC image fixtures.
7. TXT, CSV, JSON, and every bundled DOCX conversion; generated PDFs are checked with qpdf.
8. PDF/A generation and veraPDF validation.
9. Multilingual text extraction with Poppler across eleven writing systems.
10. Table pagination regression: oversized rows split across pages, headers repeat, and blank rows move when they do not fit.
11. DOCX section header/footer regression: each section selects its own default header and footer, and omitted references inherit from the preceding section.
12. DOCX multicolumn layout: section column count/spacing and explicit column breaks are parsed and exercised through PDF generation.
13. DOCX first-page/even-page header and footer references: `w:titlePg`, `w:evenAndOddHeaders`, and all six default/first/even header/footer relationships are parsed and tested for loading.
14. DOCX package relationship paths: parent-relative media paths and percent-encoded names resolve to ZIP entries; attempts to traverse above the package root are rejected.
15. DOCX section start parity: `oddPage` inserts a blank page when needed and `evenPage` starts the next section on an even page.
16. DOCX header/footer content: tables are parsed and rendered; first/even-only variants activate header/footer rendering, and PAGE/NUMPAGES fields are substituted inside nested blocks.

Historical baseline: **52 tests passed, 0 failed** (GitHub Actions run `48989142717`, test commit `edf1015f07cb3d996c5643cb943ea34fd420bd20`). The newer 82-test integration result is recorded in the 13-12-2026 security/integration audit below. The public API smoke tests generate a two-page PDF through both ESM and CommonJS imports and verify rejection of PDF/X without a CMYK output profile. DOCX regression tests now exercise multicolumn section layout, explicit column breaks, and export-time drawing of first/even headers and footers. ESM/CommonJS builds, npm package contents, image fixtures, all bundled DOCX conversion smoke tests, and publication of rebuilt ESM/CommonJS distribution files succeeded.

veraPDF returned `isCompliant=true` for all eleven PDF/A fixtures: text in PDF/A-1b, 2b, and 3b; all seven bundled DOCX fixtures converted to PDF/A-2b; and the multilingual JSON fixture converted to PDF/A-2b. Reports are uploaded as the `verapdf-diagnostic-reports` workflow artifact.

Poppler successfully extracted test strings in Latin, Chinese, Japanese, Devanagari, Bengali, Thai, Tamil, Korean, Hebrew, and Greek. qpdf structural checks passed for generated PDF files.

These results establish conformance for the tested files only. They do not certify every possible input. PDF/X still requires an external preflight validator, and visual fidelity against Microsoft Word remains to be audited. DOCX header/footer tests verify relationship parsing, inheritance, table rendering and first-only activation; the section-parity test verifies page count for a small synthetic document, not all Word pagination cases. They do not establish pixel-level fidelity against Microsoft Word.


## Comparación de maquetación DOCX (12-12-2026)

GitHub Actions run `48991338902` completó compilación, empaquetado, 53 pruebas Node.js, 7 pruebas Python, conversión de los siete DOCX y comparación con referencias PDF de LibreOffice. Los artefactos incluyen fuentes DOCX, PDF generado, PDF de referencia e informes JSON.

Métricas posteriores a instalar sustitutas compatibles con Calibri/Cambria y corregir el desbordamiento de objetos top/bottom:

| Fixture | Páginas generadas/referencia | F1 de líneas | F1 de palabras por documento |
|---|---:|---:|---:|
| anclados.docx | 3/3 | 64,8 % | 100 % |
| columnas.docx | 2/2 | 97,4 % | 100 % |
| cuadros_tablas.docx | 2/2 | 89,9 % | 96,2 % |
| imagenes_omitidas.docx | 1/1 | 93,3 % | 96,0 % |
| prueba.docx | 4/4 | 88,9 % | 95,8 % |
| realista.docx | 5/5 | 94,3 % | 100 % |
| tabulaciones.docx | 1/1 | 77,8 % | 95,6 % |

La puntuación de líneas depende de los saltos de línea exactos; la puntuación de palabras del documento completo no penaliza texto que simplemente pasa a otra página. Estas métricas no evalúan la equivalencia visual de fuentes, imágenes, colores ni trazos, y LibreOffice no es Microsoft Word.


## Auditoría de seguridad XML/OPC e integración completa (13-12-2026)

GitHub Actions [run 49078038389](https://github.com/CMarcos12/desarrollo2/actions/runs/49078038389), sobre el commit `eeab3f67251afc96794b4fe509275e1b1ca53c25`, finalizó correctamente. Resultado: **82 pruebas Node.js aprobadas, 0 fallidas; 7 pruebas Python aprobadas**. Se recompilaron las distribuciones ESM/CommonJS y se publicó la actualización automática de `dist/` y `dist-cjs/` en el commit `59e5fac8242a0800cc752f155c72f75a182befe0`.

Cobertura añadida en esta tanda:
- XML: declaración e instrucciones de procesamiento, posición de la declaración, BOM UTF-8, comentarios, etiquetas vacías y de cierre, separadores de atributos, referencias a caracteres, normalización XML 1.0 de finales de línea y espacios de atributos, límites de profundidad y cantidad de elementos.
- DOCX/OPC: rechazo de `TargetMode` inválido, destinos internos con esquema o autoridad URI, separadores y controles codificados, IDs de relación duplicados y resolución de rutas internas absolutas y relativas.
- ZIP: se mantienen las regresiones de descriptores con/sin firma, colisiones CRC/firma y solapamiento de registros.

La integración generó y verificó documentos de texto, CSV, JSON y los siete DOCX incluidos. veraPDF devolvió `isCompliant="true"` en los once archivos PDF/A comprobados: perfiles PDF/A-1b, PDF/A-2b y PDF/A-3b, siete conversiones DOCX a PDF/A-2b y el caso JSON multilingüe a PDF/A-2b. También pasaron las comprobaciones estructurales y de extracción multilingüe con Poppler.

La comparación con referencias PDF de LibreOffice mantuvo las mismas cantidades de páginas en los siete DOCX. F1 de palabras por documento: 100 % en anclados, columnas y realista; 96,2 % en cuadros_tablas; 96,0 % en imagenes_omitidas; 95,8 % en prueba; 95,6 % en tabulaciones. F1 de líneas y de palabras por página varían por los saltos de línea y página; las métricas completas están en los artefactos de la ejecución.

Estos resultados validan únicamente las entradas, perfiles y entornos ejecutados. No constituyen garantía universal para cualquier DOCX ni equivalencia visual con Microsoft Word. PDF/X sigue necesitando preflight externo.

## Hipervínculos PDF y DOCX (13-12-2026)

GitHub Actions [run 49079042301](https://github.com/CMarcos12/desarrollo2/actions/runs/49079042301), sobre el commit `cb09751146f371036b030a3f2d3488c85c31f848`, finalizó correctamente y publicó las distribuciones ESM/CommonJS actualizadas en el commit `84651a78653c1e01e96c61b106edf7c3033d46b3`.

- **84 pruebas Node.js aprobadas, 0 fallidas**; **7 pruebas Python aprobadas**.
- Compilación TypeScript, declaraciones, empaquetado npm, pruebas ZIP/ICC, pruebas de entradas TXT/CSV/JSON/DOCX y smoke tests ESM/CommonJS aprobados.
- La prueba DOCX verifica que un hipervínculo externo permitido se transforma en una anotación PDF `/Link` con acción `/URI`; se comprueba también el rechazo de esquemas activos (`javascript:`, `data:`) y destinos con credenciales.
- El motor crea rectángulos de enlace desde las posiciones de los tokens tipográficos, por lo que los enlaces pueden abarcar varias palabras y líneas. `RichSpan.href` expone la misma capacidad en la API.
- Se recompilaron y publicaron `dist/`, `dist-cjs/` y declaraciones TypeScript.
- veraPDF devolvió `isCompliant="true"` en los once archivos PDF/A de la batería existente. La batería de esta ejecución no incluye todavía un PDF/A específico con anotaciones URI; esa combinación requiere una validación dedicada.
- Los siete DOCX conservaron las cantidades de páginas de las referencias LibreOffice. F1 de palabras por documento: 100 % en anclados, columnas y realista; 96,2 % en cuadros_tablas; 96,0 % en imagenes_omitidas; 95,8 % en prueba; 95,6 % en tabulaciones.

PDF/X omite las anotaciones URI y registra una advertencia de preflight. Los enlaces internos a marcadores de Word siguen fuera del alcance; se conserva el texto y se advierte cuando no hay un destino externo seguro. Se añadieron pruebas para campos complejos HYPERLINK seguros e inseguros, además de las relaciones `w:hyperlink`. La validación sigue limitada a las entradas, perfiles y entornos realmente ejecutados.
