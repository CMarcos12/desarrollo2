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

## Marcadores jerárquicos PDF y navegación DOCX (13-12-2026)

GitHub Actions [run 49082602011](https://github.com/CMarcos12/desarrollo2/actions/runs/49082602011), sobre el commit exacto `54fdfb3e710a9edf70d2a39d2ff98d3182965a02`, finalizó correctamente. El checkout del workflow está fijado a `${{ github.sha }}`, por lo que esta ejecución valida exactamente el commit que la disparó.

- **94 pruebas Node.js aprobadas, 0 fallidas**; **7 pruebas Python aprobadas**.
- Compilación TypeScript y declaraciones, empaquetado npm, ESM/CommonJS, ZIP/ICC, smoke tests de TXT/CSV/JSON/DOCX y comprobaciones estructurales aprobadas.
- Los estilos Word `Heading 1`–`Heading 9` y `w:outlineLvl` generan marcadores PDF jerárquicos. Se respeta `w:outlineLvl=9` como nivel sin entrada de esquema.
- Los destinos de los títulos se resuelven tras la paginación. Se incluyen encabezados dentro de tablas, cuadros de texto, objetos flotantes y grupos. El panel de navegación PDF se abre mediante `/PageMode /UseOutlines`. Una regresión fuerza un salto antes de un título y comprueba que su destino apunta a la segunda página.
- La API `PdfDocument.addOutlineItem(title, level, destination)` permite construir marcadores desde TypeScript/JavaScript; valida nivel, título y nombre de destino, y avisa si el destino no existe.
- `appendDocx` renombra destinos y referencias internas de cada DOCX añadido para evitar colisiones de marcadores entre archivos concatenados.
- La muestra PDF/A-2b que contiene enlaces URI, enlaces internos y marcadores jerárquicos pasó veraPDF. **Los 12 archivos PDF/A** de la batería devolvieron `isCompliant="true"`.
- Los siete DOCX de referencia se convirtieron y compararon con LibreOffice; las cantidades de páginas coincidieron en los siete. F1 de palabras del documento: anclados 100 %, columnas 100 %, cuadros_tablas 96,2 %, imagenes_omitidas 96,0 %, prueba 95,8 %, realista 100 % y tabulaciones 95,6 %.
- veraPDF informó `isCompliant="true"` en los **12 PDF/A** comprobados, incluidos los PDF/A-2b con enlaces URI, destinos internos y marcadores jerárquicos.

Los resultados se limitan a los fixtures, perfiles y entornos ejecutados. No constituyen garantía de equivalencia visual total con Microsoft Word ni certificación universal de PDF/A/PDF/X.

## Hipervínculos externos e internos PDF/DOCX (13-12-2026)

GitHub Actions [run 49080614042](https://github.com/CMarcos12/desarrollo2/actions/runs/49080614042), sobre el commit exacto `d49bf7b40cb244fc5810eac15b1afca2c3f7f306`, finalizó correctamente. El workflow ahora hace checkout de `${{ github.sha }}` para que cada ejecución valide el commit que la disparó, en lugar de leer una rama que puede avanzar mientras la ejecución está en curso. Las distribuciones ESM/CommonJS y declaraciones ya estaban actualizadas en el commit `06292c605aa1f7f9e70a1e8b1de11c79efeb68dc`.

- **90 pruebas Node.js aprobadas, 0 fallidas**; **7 pruebas Python aprobadas**.
- Compilación TypeScript, declaraciones, empaquetado npm, pruebas ZIP/ICC, entradas TXT/CSV/JSON/DOCX y smoke tests ESM/CommonJS aprobados.
- Los marcadores `w:bookmarkStart` se convierten en destinos PDF nombrados. Los enlaces internos `w:hyperlink w:anchor` y los campos complejos `HYPERLINK \\l` generan anotaciones `/Link` con `/Dest`. Los destinos se resuelven después de diseñar todas las páginas, por lo que funcionan los enlaces adelantados y los que cruzan saltos de página.
- La API `RichSpan.anchor` y `RichSpan.href` permite crear destinos nombrados y enlaces internos/externos. Los nombres de destino se validan, se ignoran los duplicados y los enlaces internos sin destino se omiten con advertencia de preflight. PDF/X omite la navegación interactiva.
- veraPDF devolvió `isCompliant="true"` en **12 archivos PDF/A**, incluida una muestra PDF/A-2b con enlaces externos URI e internos a destinos nombrados.
- Los siete DOCX conservaron las cantidades de páginas de las referencias LibreOffice. F1 de palabras por documento: 100 % en anclados, columnas y realista; 96,2 % en cuadros_tablas; 96,0 % en imagenes_omitidas; 95,8 % en prueba; 95,6 % en tabulaciones.

La validación cubre los perfiles, fixtures y entornos realmente ejecutados; no representa garantía de equivalencia visual total con Microsoft Word ni de conformidad PDF/X para cualquier documento.


## Caché de fuentes y regresión integral (13-12-2026)

GitHub Actions [run 49105295645](https://github.com/CMarcos12/desarrollo2/actions/runs/49105295645), ejecutado sobre la rama `work/pdf-library-next`, terminó con éxito.

- **146 pruebas Node.js aprobadas, 0 fallidas, 0 omitidas**. Se incluyen dos pruebas nuevas para metadatos de caché de fuentes manipulados y JSON con raíz `null`.
- Compilación TypeScript y declaraciones, ESM/CommonJS, empaquetado npm y pruebas ZIP/ICC completados.
- Conversión de entradas TXT, CSV, JSON y los siete DOCX completada; qpdf verificó la estructura de los PDF generados.
- Poppler extrajo correctamente las cadenas multilingües de los once sistemas de escritura de los fixtures.
- veraPDF devolvió `isCompliant="true"` en **12 archivos PDF/A**: PDF/A-1b, PDF/A-2b, PDF/A-3b, siete conversiones DOCX PDF/A-2b, JSON multilingüe PDF/A-2b y un documento PDF/A-2b con enlaces.
- Pasaron las pruebas de filas DOCX fragmentadas, alineación vertical, `keepNext`, `keepLines` y la comparación de maquetación de siete DOCX con referencias LibreOffice.
- Las distribuciones se regeneraron y publicaron en el commit [2a94b15](https://github.com/CMarcos12/desarrollo2/commit/2a94b15faef0d89d4d566e5c69ecd6870998ab1b).

La conformidad PDF/A observada se limita a los doce archivos validados. qpdf comprueba estructura, no conformidad PDF/X; PDF/X requiere preflight especializado. Las métricas LibreOffice no certifican fidelidad visual frente a Microsoft Word.


## Regresión de subset OpenType CFF (13-12-2026)

GitHub Actions [run 49106073376](https://github.com/CMarcos12/desarrollo2/actions/runs/49106073376) terminó correctamente:

- **147 pruebas Node.js aprobadas, 0 fallidas y 0 omitidas**.
- La nueva prueba localiza una fuente CFF CJK instalada, verifica el glifo Han de prueba, comprueba que el charstring usado se conserva byte por byte y que un charstring no usado se sustituye por `endchar`.
- Compilación TypeScript/ESM/CommonJS, empaquetado npm, fixtures DOCX, comprobaciones qpdf, extracción multilingüe y comparación con LibreOffice aprobados.
- veraPDF devolvió `isCompliant="true"` en los 12 PDF/A generados para esta ejecución.

El resultado valida el subset de la fuente CFF y el glifo usados en esta prueba concreta; no garantiza compatibilidad con todas las variantes CFF/CFF2 ni con todas las colecciones OpenType.
