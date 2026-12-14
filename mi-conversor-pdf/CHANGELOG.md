# Changelog

All notable changes to MiConversorPDF are documented here.

## Unreleased

### XML parser hardening
- Normalize a missing processing-instruction target to an empty string before validation, satisfying strict TypeScript narrowing without relaxing XML rules.
- Validate processing-instruction targets and require XML whitespace before PI data.
- Accept an XML 1.0 declaration only once at the document start, with version first and optional encoding/standalone attributes in specification order.
- Add regression coverage for malformed, misplaced, duplicate, and valid declarations.

### API and distribution
- Added conditional package exports for native ESM and CommonJS consumers.
- Added a separate CommonJS compilation target with .cjs runtime files and .d.cts declarations, avoiding Node.js interpretation ambiguity in packages whose default type is ESM.
- Added an interoperability smoke test that loads the package through its own conditional exports and checks representative PDF, DOCX, and ICC exports in both module systems.
- The ESM build remains the canonical TypeScript output in dist/; the CommonJS build is emitted under dist/cjs/.

### API validation
- Added compile-time NodeNext fixtures for ESM (.mts) and CommonJS (.cts), verifying the conditional declaration paths.
- Added an npm pack dry-run check for both runtime formats, both declaration formats, and the public documentation files.

### Verification
- Confirmed the dual ESM/CommonJS build and package interoperability across Node.js 18, 20, 22, and 24.
- Confirmed the PDF/A-2b validation fixture passes veraPDF 1.30.2.

### PDF/X and ICC regression coverage
- Added structural generation checks for PDF/X-1a, PDF/X-3, and PDF/X-4, including OutputIntent dictionaries and version metadata.
- Added ICC parser round-trip coverage for the generated sRGB profile and CMYK profile rejection checks.
- Added CI coverage for embedded FOGRA39 CMYK OutputIntents and color-operator conversion across PDF/X-1a, PDF/X-3, and PDF/X-4.
- PDF/X generation now requires an actual embedded CMYK ICC output profile. `outputConditionIdentifier` remains descriptive metadata and can no longer be used as a substitute for the profile.
- Documented that veraPDF validates PDF/A/PDF/UA, not PDF/X; certified print preflight remains an external step using Acrobat Preflight or callas pdfToolbox.


## Validación estricta de entidades XML

- El decodificador XML ahora acepta únicamente las cinco entidades predefinidas de XML y referencias numéricas decimales/hexadecimales válidas.
- Se rechazan entidades desconocidas o sin terminador, referencias a NUL, controles prohibidos, sustitutos Unicode y puntos fuera del rango XML 1.0. Los caracteres inválidos ya no desaparecen silenciosamente del contenido DOCX.
- Se añadió `pruebas/xml-entities.mjs` a `npm test`, con regresiones positivas para entidades predefinidas, Unicode suplementario y texto multilingüe, y negativas para las referencias malformadas.
- La ejecución GitHub Actions 49303256632 para el cambio está pendiente; todavía no se declara aprobada la compilación ni la suite de pruebas.


## Validación de caracteres en todas las regiones XML

- Se valida la producción de caracteres XML 1.0 sobre el documento completo antes de analizarlo, incluidos comentarios, instrucciones de procesamiento y secciones CDATA. Antes, los caracteres de control dentro de esas regiones podían eludir la validación aplicada al texto y a los atributos.
- Se rechaza la secuencia `]]>` cuando aparece en texto normal, fuera de CDATA.
- Se añadieron regresiones para controles prohibidos en CDATA/comentarios/PI, cierre CDATA fuera de sección y conservación literal de entidades dentro de CDATA.
- La regla implementada sigue XML 1.0 Fifth Edition: no rechaza indiscriminadamente los puntos de código suplementarios que la especificación permite.
- La matriz CI de esta tanda debe completar build, suite completa y sincronización de `dist/`; no se declara validada antes de ver el resultado.


## Normalización XML 1.0 de finales de línea y atributos

- Se normalizan CRLF y CR literales a LF antes del análisis, también en CDATA y regiones de marcado.
- Los tabuladores y saltos de línea literales dentro de atributos se convierten en espacios antes de expandir referencias; las referencias numéricas como `&#x9;` y `&#xD;` conservan el carácter referenciado.
- Se añadió una regresión que comprueba simultáneamente finales de línea CRLF/CR, CDATA y espacios de atributos con referencias de caracteres.
- Build y suite completa de esta punta aún pendientes en CI.


## Ajuste del fixture DOCX vMerge en columnas

La prueba de continuación vertical entre columnas usaba una página de 300 pt de alto y terminaba necesitando una tercera columna física (página 2) para el contenido generado. Se aumentó el alto del fixture a 500 pt para que el caso mida la transición entre las dos columnas de una misma página, sin cambiar la lógica de paginación del motor. La matriz que contiene el ajuste debe confirmar que se conserva el texto y que los marcadores finales aparecen en la segunda columna.


## Corrección de geometría de fixtures DOCX multicolumna

- La regresión de `w:vMerge` estaba declarando 300 pt tanto en el documento como en la sección; se ajustaron ambos a 500 pt para que el flujo de 40 marcadores necesite dos columnas de una misma página y no una página adicional.
- La prueba `w:cantSplit` tenía el caso inverso: el objeto PDF medía 500 pt mientras la sección declaraba 300 pt. Se igualó la geometría a 300 pt para que la fila indivisible de 60 pt realmente deba pasar a la segunda columna.
- No se modificó la lógica del motor de paginación en esta corrección: se alinearon los fixtures con la geometría que pretenden verificar.
- `npm test` ejecuta ahora `npm run test:xml` antes del smoke de integración para que los fallos de XML se detecten de forma aislada y temprana.
- La matriz CI del commit actualizado debe confirmar estas correcciones; las ejecuciones previas fallaron en aserciones de los fixtures DOCX, antes de llegar a las nuevas pruebas XML.


### Image decoding hardening
- Added a shared 20-megapixel allocation ceiling to BMP, GIF, JPEG decoding and PNG decoding.
- BMP now validates DIB headers, supported bit depths, palette bounds, row stride and pixel-data ranges before allocation.
- GIF now validates logical-screen/frame dimensions, palette and sub-block boundaries, LZW input completeness and invalid codes before allocation.
- JPEG now validates segment bounds and SOF structure; decoded pixel dimensions are checked before coefficient and output-plane allocation.
- Added regression coverage using real BMP/GIF/JPEG fixtures with mutated oversized dimensions.

- JPEG: se validan los factores de muestreo de cada componente (1..4) y el índice de tabla de cuantización (0..3) antes de reservar los coeficientes.

- CI: se amplió la validación veraPDF a PDF/A-1b, PDF/A-2b y PDF/A-3b mediante fixtures generadas por separado.

- CI: se normaliza el mirror regional de Ubuntu y se agregan reintentos/timeouts de APT para evitar bloqueos de instalación ajenos al proyecto.

- ICC: límite de 16 millones de muestras para CLUT, rechazo de matrices XYZ singulares y validación de entradas de dispositivo/PCS antes de convertir.


### ICC transformation API hardening
- Validate public color vectors and interleaved byte-buffer lengths before transforming.
- Use the exact conversion path for profiles without an RGB/CMYK CLUT accelerator, including grayscale profiles.
- Add identity-transform and malformed-input regression coverage.


- ICC: se ajusta la firma interna del cálculo directo para admitir buffers tipados usados por la API pública; detectado por TypeScript en Node 20/22.


- DOCX: valida atributos numéricos OOXML como decimales finitos; evita Infinity, exponentes fuera de rango y literales hexadecimales en la geometría y los estilos.


### XML parser resource limits
- Added configurable maximum element depth (default 256) and node count (default 1,000,000) to the XML parser.
- Reject invalid limit configuration and oversized XML trees with controlled parser errors.
- Added regressions for depth, node-count and invalid-option limits.


### XML input-size and ZIP method/flag consistency
- Added a configurable XML source-length ceiling (default 64 Mi UTF-16 code units) before tokenization.
- Reject deflate-specific general-purpose flags when the ZIP entry uses the stored method.
- Added regression tests for both boundaries.


### Strict XML markup declarations
- Reject unsupported generic markup declarations instead of silently skipping them; DTD/DOCTYPE remains forbidden.
- Added regressions for ENTITY/unknown declarations and a valid XML prolog/comment control case.


### ZIP entry-name validation
- Validate ZIP names in central and local headers, reject traversal/absolute/backslash/control/empty path segments.
- Reject malformed UTF-8 when the UTF-8 flag is set and unsupported non-ASCII legacy encodings instead of silently replacing bytes.
- Added regression coverage for unsafe paths and malformed UTF-8.

- Also reject colon, query and fragment characters in ZIP entry paths to avoid drive/URI-style ambiguity.
