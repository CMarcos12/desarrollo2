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

Latest verified suite: **52 tests passed, 0 failed** (GitHub Actions run `48989142717`, test commit `edf1015f07cb3d996c5643cb943ea34fd420bd20`). The public API smoke tests generate a two-page PDF through both ESM and CommonJS imports and verify rejection of PDF/X without a CMYK output profile. DOCX regression tests now exercise multicolumn section layout, explicit column breaks, and export-time drawing of first/even headers and footers. ESM/CommonJS builds, npm package contents, image fixtures, all bundled DOCX conversion smoke tests, and publication of rebuilt ESM/CommonJS distribution files succeeded.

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
