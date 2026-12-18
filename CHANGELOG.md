- Extend strict TrueType/OpenType embedded-font validation to cmap format 14 variation-selector records, including Unicode scalar ranges, sorted selectors and bounded default/non-default UVS mappings; add malformed-font regressions.
## [Unreleased]

### Added
- Enforce TrueType `/maxp` version 1.0 limits for simple and composite glyph points, contours, zone count, component count and nesting depth; reject invalid glyph bounds and reserved simple-point flags.
- Extend strict TrueType embedded-font inspection with structural validation of cmap formats 4 and 12, loca/glyf offsets, simple-glyph endpoints/flags/coordinate bounds, composite-glyph references and cycle detection.
- Reject reserved or incompatible composite-glyph transform flags and instruction flags placed before the final component.

### Tests
- Cover `/maxp` aggregate composite point/contour limits, component depth/count, zone constraints, reserved flags and inverted glyph bounds.
- Add regressions for cmap format 12 group boundaries, simple-glyph flags and coordinate truncation, cyclic composite references, and invalid composite transforms.

- Validate Type0 composite fonts before Unicode extraction: require an encoding and exactly one descendant CIDFont with subtype CIDFontType0 or CIDFontType2.
- Decode Type0 source character codes through their explicit /ToUnicode CMap, including Identity-H fonts; preserve original bytes and do not infer Unicode from CID values.

### Tests
- Add an end-to-end Type0 Identity-H extraction fixture and malformed descendant-font regressions.

## Corrección del lector PDF — 18-12-2026

- El parser de cadenas literales normaliza los finales de línea no escapados CR y CRLF a LF, conforme a las reglas de cadenas PDF.
- Se conservan las continuaciones escapadas de línea y los bytes de las cadenas que no requieren normalización.
- Regresiones añadidas para CR, CRLF y LF en `test/pdf-reader.test.js`.
- La validación de compilación y pruebas queda pendiente de la ejecución CI asociada al commit de esta tanda.

## [Unreleased]

### Fixed
- Apply simple-font `/Encoding /Differences` overrides by the original PDF character-code byte, not by the character's position in the decoded string. This fixes ASCII overrides and sparse/high-byte overrides while preserving multi-code-point Unicode glyphs.

### Tests
- Cover low-byte, high-byte, and multi-byte text runs with `/Differences`, including supplementary Unicode glyphs.


### Fixed
- Correct the StandardEncoding code-to-glyph mapping for the feminine ordinal indicator and add focused regression tests for both ordinal indicators.

### Tests
- Verify the StandardEncoding ordinal glyph positions.


### Fixed
- Validate Unicode glyph names using `uniXXXX...` syntax as UTF-16 code units: accept valid surrogate pairs and reject isolated high/low surrogates rather than returning malformed Unicode strings.

### Tests
- Cover supplementary-plane glyph names (`uniD83DDE00`, `u1F600`) and malformed surrogate glyph names in simple-font `/Differences`.


### Fixed
- Validate the declared entry counts of `begincodespacerange`, `beginbfchar`, and `beginbfrange` blocks in PDF ToUnicode CMaps; reject missing or inconsistent counts.

### Performance and hardening
- Bound the number of PDF ToUnicode codespace ranges and index ranges by source-code length with binary search for validation and decoding.
- Preserve longest-code matching while avoiding a full scan of all ranges for every decoded byte.

### Tests
- Cover mismatched CMap counters for all three block types and valid multiple-block CMaps.

## [Unreleased]

### Verification
- GitHub Actions run [#50314481514](https://github.com/CMarcos12/desarrollo2/actions/runs/50314481514) passed on commit `858a430d0f8187f4a4cbf31d62f302cf23604608`: Node.js 18/20/22/24, structural PDF/X-1a/3/4 preflight, and veraPDF PDF/A-1b/2b/3b. Licensed callas preflight remains skipped because its CLI, profiles, and self-hosted runner are not configured.


### Security
- Frame ICC source/destination profile lengths in SHA-256 color-transform cache keys to prevent ambiguous profile-pair encodings; add focused regression coverage and synchronize ESM/CommonJS build artifacts.

## [Unreleased]

### Security
- Frame ICC source/destination profile lengths in SHA-256 color-transform cache keys to prevent ambiguous profile-pair encodings; add focused regression coverage.

## [Unreleased]

### Security
- Use SHA-256 for ICC color-transform cache keys so caller-controlled profiles cannot alias distinct cached transforms through practical MD5 collision attacks.

## [Unreleased]

### Fixed
- Emit the snapshotted document language as Dublin Core `dc:language` in XMP, matching the PDF catalog `/Lang` entry for PDF/A and PDF/X documents.
- Add cross-revision PDF/X XMP identification regression coverage for PDF/X-1a:2003, PDF/X-3:2003 and PDF/X-4, including namespace isolation and Info/XMP version consistency.
- Reject unpaired UTF-16 surrogates in XMP metadata according to the XML 1.0 character production while preserving valid supplementary Unicode characters.
- Use snapshotted author, subject, and keywords when writing PDF/A and PDF/X XMP metadata, preventing post-construction option mutations from changing embedded metadata.
- Validate PDF title, author, subject, keywords, creator, and language types during construction rather than deferring type errors until serialization.
- Snapshot PDF title, author, subject, keywords, creator, and language metadata at document construction.
- Snapshot validated PDF/X output-condition metadata so later caller mutations cannot bypass constructor validation.
- Honor the document's snapshotted compression setting when serializing page content streams.
- Bound legacy ICC `desc` ASCII parsing to its tag and validate the reserved bytes, declared string length, and required NUL terminator.

## Corrección de validación ICC — 18/12/2026

- La ejecución CI #2403 detectó que el nuevo requisito de continuidad entre bloques ICC era demasiado estricto: perfiles legítimos pueden colocar bloques en offsets independientes, con huecos, siempre que las reglas de límites y alineación se cumplan.
- Se retiró esa restricción no normativa. Se conserva el rechazo de solapamientos parciales y la aceptación de referencias exactamente compartidas; se añade regresión que confirma que offsets separados y alineados son válidos.
- La primera ejecución de la nueva comprobación falló en 17 pruebas; no se considera validada. Se espera una nueva matriz completa tras esta corrección.

---

## ICC: continuidad de bloques de etiquetas — 18/12/2026

- El parser ya rechazaba rangos ICC parcialmente solapados y permitía alias exactos. Se completó la regla de ICC.1:2022 7.3: las etiquetas distintas deben formar una secuencia contigua, con solo el relleno de alineación de 0–3 bytes; se rechazan huecos y bytes sobrantes al final del perfil.
- Se amplió el fixture para cubrir alias exacto permitido, solapamiento parcial rechazado y hueco entre etiquetas rechazado.
- La validación de esta revisión queda pendiente de CI; no se declara aprobada hasta que termine la matriz completa.

---

## PDF: aislamiento del catálogo de fuentes y perfil reportado — 18/12/2026

- La auditoría encontró dos lecturas diferidas de `DocumentOptions`: el catálogo de fuentes podía sustituirse después de crear el documento y el informe de preflight podía mostrar un perfil distinto del que realmente se había construido.
- `PdfDocument` captura la referencia del catálogo en el constructor y el nombre del perfil efectivo; la selección de fuentes y `report()` ya no vuelven a consultar esos campos mutables del objeto de opciones.
- Se añadió una regresión que muta el perfil y sustituye el catálogo después de crear el documento. Comprueba que el informe conserva el perfil real y que el catálogo sustituto no se consulta.
- Código: `58dc29015b47d1f22d8c13d85d79c79ac136994a`; prueba: `c8e06c6c760d8c6b492cd6be0f7b5420b2c616a6`.
- CI pendiente para esta revisión.

---

## PDF/ICC: instantánea de opciones de seguridad y salida — 18/12/2026

- `PdfDocument` conservaba una referencia mutable a `DocumentOptions`. Cambiar `requireIccColorManagement` después de construir el documento podía desactivar en tiempo de uso la exigencia de perfil ICC y permitir una conversión aproximada no solicitada; también podía cambiar la compresión de adjuntos y la sobreimpresión predeterminada.
- El documento ahora captura esas opciones al construirse. La mutación posterior del objeto del llamador no altera la política ICC estricta ni las decisiones de salida ya configuradas.
- Se añadió una regresión que intenta desactivar el modo ICC estricto después de crear el documento y confirma que una imagen gris sin perfil de origen sigue siendo rechazada.
- Código: `e96b17887d3975f9a36b1f1c7665bd7c12867ac6`; prueba: `dc766f30960c0d84c0edf6557243b031b1b8231f`.
- La CI para estos commits está pendiente; no se atribuyen resultados de ejecuciones anteriores a esta regresión.

---

## PDF: getters de márgenes con instantáneas defensivas — 18/12/2026

- Los getters públicos `margins` y `pageMargins` exponían los objetos internos del documento. Un consumidor podía mutar accidentalmente sus márgenes y alterar la geometría de contenido o columnas después de validar el diseño.
- Ambos getters devuelven ahora copias superficiales de sus cuatro valores numéricos; el estado interno permanece encapsulado incluso mientras se usan columnas.
- Se añade una regresión para los márgenes activos y los márgenes base de página con columnas habilitadas.
- Código: `e3926543b2e306347c88785d1b2e40f247dc42cf`; prueba: `77eee6a067b8d5966f24b00f3e30804bfbcf347a`.
- CI y preflights de esta revisión pendientes.

---

## PDF: instantánea de tamaños de página configurados — 18/12/2026

- `DocumentOptions.pageSize` acepta una tupla mutable. El constructor conservaba la referencia del llamador como tamaño predeterminado; modificarla después de crear el documento podía alterar silenciosamente las páginas añadidas mediante `addPage()` o `pageBreak()`.
- El tamaño predeterminado ahora se copia al construir el documento, de forma coherente con la copia que ya realiza `section()`.
- Se añade una regresión que modifica ambas dimensiones de la tupla original y verifica que la página siguiente conserva las dimensiones configuradas inicialmente.
- Código: `56a775c49a23268196dae995ece1d12d1931b042`; prueba: `86911202762e301eb22cef1749e326f2653adb1f`.
- CI y preflights para esta revisión pendientes; no se atribuye PASS antes de completarlos.

---

## ZIP: prioridad del nombre UTF-8 sobre Unicode Path — 18/12/2026

- `ZipReader` ignora el campo extra Info-ZIP Unicode Path (`0x7075`) cuando el bit 11 del encabezado ZIP declara que el nombre ya está codificado en UTF-8. En ese caso, el nombre UTF-8 original es autoritativo y un campo extra contradictorio no puede cambiar la ruta efectiva.
- Se añadió una regresión que construye un archivo con nombre UTF-8 válido, CRC coincidente y un Unicode Path alternativo; comprueba que el lector conserva el nombre UTF-8 tanto para el inventario como para la lectura de la entrada.
- Cambio de producción: `b848d88df3b1a495c7c5f35801bc4c8123f2bca4`; prueba: `80773fe180ea7e55019379c646e882624dea4cdd`.
- Validación de GitHub Actions pendiente para estos commits; no se atribuye PASS antes de ejecutar la matriz y los preflights.

---

## ZIP/XML: coherencia entre declaración y codificación real — 18/12/2026

- `ZipReader.text()` ahora compara la declaración `encoding` del prólogo XML con la codificación detectada en los bytes. Se aceptan UTF-8 y UTF-16 coherentes (incluyendo UTF-16LE/BE); se rechazan declaraciones contradictorias o codificaciones no soportadas en vez de interpretar el contenido incorrectamente.
- Se agregaron regresiones para ambas direcciones de incompatibilidad, una codificación heredada no soportada y declaraciones UTF-16LE/BE correctas.
- CI de esta revisión pendiente.

---

## DOCX/OPC: rechazar relaciones internas colgantes — 18/12/2026

- `Reader.loadRels()` ahora verifica que cada destino interno resuelto exista como parte real del ZIP/paquete OPC.
- Las relaciones con destino ausente se omiten con una advertencia explícita; encabezados, pies e imágenes ya no reciben rutas aparentemente válidas que no se pueden leer.
- Se agregó una regresión con una relación de encabezado a `word/missing-header.xml`; comprueba tanto la advertencia como la ausencia de bloques de encabezado.
- La CI de esta revisión queda pendiente; no se atribuyen resultados de ejecuciones anteriores a este cambio.

---

## DOCX/ZIP: soporte de XML UTF-16 — 18/12/2026

- `ZipReader.text()` ahora detecta y decodifica XML UTF-16LE/UTF-16BE a partir de BOM o de la firma inicial XML, además de conservar UTF-8 estricto.
- Las pruebas verifican las cuatro variantes mediante `readDocx()` y rechazan payloads UTF-16 truncados.
- CI #2367 completada sobre el commit de código `1e93d3fd7419a9cda1b5f03ea5396692ea79fc31`: Node.js 18/20/22/24 PASS; 327/327 pruebas PASS en Node.js 24; veraPDF PDF/A-1b/2b/3b PASS; qpdf, preflight estructural PDF/X-1a/3/4 y Kura 1.4.1 PASS. callas independiente SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. Distribuciones ESM/CommonJS sincronizadas en `5731674d4196003786045d363b11d58341532f0b`.

---

## ZIP/DOCX: exigir consumo completo del flujo DEFLATE — 18/12/2026

- El lector ZIP podía aceptar un flujo DEFLATE válido seguido de bytes adicionales dentro del tamaño comprimido declarado, porque zlib devolvía la salida sin informar al consumidor de esos bytes ignorados.
- `ZipReader.read()` ahora usa `inflateRawSync(..., { info: true })` y exige `engine.bytesWritten === compressed.length`. Se conserva el límite de salida, la validación de tamaño y CRC-32.
- Se agregan casos negativos para entradas con y sin descriptor de datos.
- CI #2364 completada sobre el checkout `55df03b2e5b29bf671ad9483a5d8a8e569084147`, que contiene el commit de código `4395c5b8a26570020d3cc425d568db80eda64590`: Node.js 18/20/22/24 PASS; 325/325 pruebas PASS en Node.js 24; veraPDF PDF/A-1b/2b/3b PASS; qpdf, preflight estructural PDF/X-1a/3/4 y Kura 1.4.1 PASS. callas independiente SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. La distribución ESM/CommonJS quedó sincronizada por el commit `032dcec42e9ffc3bd262abc5639d766f2b7697ed`. La ejecución posterior #2365 quedó `action_required` y no creó jobs; no se atribuye validación adicional a ese evento.

---

## PDF/X: validar OutputCondition al construir el documento — 18/12/2026

- El constructor valida `outputCondition` para PDF/X-1a, PDF/X-3 y PDF/X-4 cuando se proporciona: solo acepta texto no vacío/no compuesto por espacios. El campo continúa siendo opcional.
- Se añadieron regresiones positivas y negativas para los tres perfiles y se sincronizaron las distribuciones ESM/CommonJS.
- Commit de código: `551a1abf3ee56c213214141244976d4656ef039e`.
- GitHub Actions [#50267041513](https://github.com/CMarcos12/desarrollo2/actions/runs/50267041513) (#2361): Node.js 18/20/22/24 PASS; veraPDF PDF/A-1b/2b/3b PASS; qpdf, preflight estructural PDF/X-1a/3/4 y Kura 1.4.1 PASS.
- callas independiente SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. No se declara certificación ISO 15930.

---

## Sincronización de distribución y CI verificada — 17/12/2026

- HEAD inspeccionado: `91fc88793c39c590d0cff521be5d217e098a76b9`. El único commit posterior a `63989d883fcee61579a825de9321049c6523a7e1` modifica `dist/bmp.js` y `dist/cjs/bmp.js` para sincronizar la distribución compilada; no introduce cambios adicionales en `src/` ni en las pruebas.
- GitHub Actions run [#50182710323](https://github.com/CMarcos12/desarrollo2/actions/runs/50182710323) (#2341), sobre el commit padre, completó correctamente los cuatro jobs de build/test Node.js 18, 20, 22 y 24; también terminaron PASS el preflight PDF/X estructural, qpdf, Kura 1.4.1 y veraPDF PDF/A-1b/2b/3b.
- El job callas independiente quedó SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. No se declara certificación PDF/X ISO 15930.
- La ejecución posterior [#50182730153](https://github.com/CMarcos12/desarrollo2/actions/runs/50182730153) (#2342), disparada por la sincronización de `dist`, terminó con `action_required` y no creó jobs; no es un fallo de pruebas ni un PASS. Requiere aprobación de ejecución en GitHub Actions.
- Se conserva el PR #5 abierto y en borrador. No se modifica `main`, no se fusiona el PR y no se atribuye validación nueva al commit de distribución hasta que la ejecución pendiente pueda autorizarse.

---

## JPEG: rechazar bytes ajenos entre segmentos de cabecera — 17/12/2026

- La auditoría detectó que los lectores JPEG avanzaban byte a byte cuando encontraban datos que no comenzaban con el prefijo de marcador `FF` antes del primer scan. Esto permitía aceptar basura entre segmentos o inmediatamente después de SOI.
- `jpegInfo()` y `validateJpegEnd()` ahora rechazan esos bytes fuera de segmento; los bytes de entropía dentro de los scans siguen siendo válidos y se procesan con las reglas propias del scan.
- Se agregan regresiones para bytes insertados entre segmentos de cabecera y después de SOI, verificando ambos lectores.
- CI pendiente; no se declara validado hasta completar la matriz y los preflights.

---

## JPEG: exigir que EOI cierre el flujo — 17/12/2026

- La auditoría detectó que `validateJpegEnd()` devolvía éxito al encontrar el primer marcador EOI aunque el archivo contuviera bytes adicionales o un segundo EOI después del final lógico.
- El validador ahora exige que EOI sea el último marcador/byte del flujo; los bytes residuales se rechazan antes de incrustar el JPEG como `DCTDecode`.
- Se agregan regresiones para un byte residual y un segundo EOI, manteniendo los casos positivos de stuffing, restart markers, scans progresivos y bytes `FF D9` dentro de APP payloads.
- CI pendiente; no se declara validado hasta completar Node.js 18/20/22/24 y los preflights.

---

## PNG: validar el rango de tRNS en inspección de metadatos — 17/12/2026

- La auditoría detectó que `pngInfo()` ya comprobaba longitudes de `tRNS`, pero no verificaba que las claves transparentes de gris/RGB cupieran en la profundidad declarada por `IHDR`; esa comprobación solo existía al decodificar píxeles.
- La validación de cada muestra de 16 bits se traslada al lector compartido: para profundidades inferiores a 16 bits, el valor debe ser menor o igual al máximo representable. Así se evita que `pngInfo()` acepte metadatos imposibles que `decodePng()` rechaza.
- Se añaden regresiones metadata-only para gris y RGB de 8 bits con claves fuera de rango; se conserva la protección de decodificación y se elimina la comprobación duplicada.
- CI pendiente; no se declara validado hasta completar la matriz.

---

## PNG: alinear la regresión metadata-only con el diagnóstico PLTE — 17/12/2026

- La CI #2306 ejecutó 314 pruebas y encontró una única expectativa obsoleta en `pngInfo`: la prueba de PNG indexado sin paleta seguía esperando el texto anterior del error.
- El parser rechaza correctamente el archivo; se actualiza la aserción para exigir el diagnóstico vigente, que nombra la paleta y `PLTE`.
- La misma discrepancia apareció en Node.js 18, 20, 22 y 24. No se relaja la validación ni se altera el comportamiento de producción.
- La nueva ejecución CI queda pendiente; no se atribuye PASS a esta corrección.

---

## PNG: diagnóstico de paleta indexada ausente — 17/12/2026

- La CI #2305 detectó que la nueva validación común de PNG rechazaba correctamente imágenes indexadas sin PLTE, pero el diagnóstico no contenía la palabra «paleta» que esperaba una regresión existente.
- Se armoniza el mensaje para identificar la ausencia de la paleta y el chunk PLTE; se refuerza la aserción para comprobar ambos términos sin relajar el rechazo.
- La corrección funcional es solo diagnóstica: el parser sigue rechazando el PNG tanto en inspección metadata-only como en decodificación.
- La repetición de la matriz y los preflights queda pendiente; no se atribuye PASS antes de completar CI.

---

## Corrección de prueba Unicode — 17/12/2026

- Ajustada la aserción del BOM UTF-16BE para validar el prefijo hexadecimal correcto. La regresión de longitud y contenido se mantiene.

---

## Serialización Unicode PDF: reducir copias temporales — 17/12/2026

- `pdfText()` escribe el BOM y cada code unit directamente en un único `Buffer` UTF-16BE después de validar los pares sustitutos.
- Se elimina la cadena de buffers temporales UTF-16LE + swap + concat para textos largos, reduciendo la memoria pico durante la serialización de metadatos y cadenas PDF Unicode.
- Se amplía la regresión con una cadena larga que mezcla caracteres Latin-1, BMP y suplementarios.
- Validación CI Node.js 18/20/22/24 pendiente; no se marca como aprobada hasta completar la ejecución.

---

## Escritor PDF: validación del diccionario de streams — 17/12/2026

- `PdfWriter.addStream()` ahora rechaza fragmentos de diccionario con caracteres fuera de Latin-1 antes de codificarlos; evita truncamiento silencioso en la serialización PDF.
- Valida también que los datos sean un `Buffer` y que `compress` sea booleano, con errores deterministas antes de crear el objeto.
- Se añade regresión positiva (comprimido y sin comprimir) y negativa para Unicode no representable, tipo de datos incorrecto y opción de compresión inválida.
- Se actualizan las salidas ESM y CommonJS junto con el código fuente. Pendiente de la ejecución de CI para confirmar la tanda.

---

## CI completada — CLUT ICC 4D anisotrópica — 17/12/2026

- Run [#50159849505](https://github.com/CMarcos12/desarrollo2/actions/runs/50159849505), commit `4030d57640213b436e413c2eb8481aa65dee3fe5`: matriz Node.js 18/20/22/24 completada con 312/312 pruebas PASS en cada versión.
- El preflight PDF/X estructural terminó PASS para PDF/X-1a, PDF/X-3 y PDF/X-4; qpdf y Kura 1.4.1 también PASS.
- veraPDF terminó PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- callas independiente quedó SKIPPED porque siguen faltando CLI licenciado, perfiles KFPX y runner self-hosted. No se declara certificación ISO 15930.
- La nueva regresión cubre una CLUT 2×3×4×5 con tres canales de salida, interacciones cruzadas CMYK, puntos interiores, límites y clipping.

---

## Regresión CLUT CMYK 4D anisotrópica — 17/12/2026

- Se amplía `test/icc-clut.test.js` con una CLUT de rejilla 2×3×4×5 y tres salidas.
- La prueba verifica términos cruzados C×M×Y×K, C×M, Y×K y C×Y×K en puntos interiores, límites y entradas que requieren clipping.
- Esta cobertura complementa las pruebas previas de rejillas 4D uniformes y anisotrópicas afines; detecta errores de strides, orden de dimensiones o interpolación multilineal que una función afín no revelaría.
- Pendiente de CI sobre el nuevo commit. No se atribuye PASS hasta que finalice la matriz Node.js y los preflights.

---

## Resultado CI — alias de curvas ICC compartidas A/B/M — 17/12/2026

- Run [#50156427824](https://github.com/CMarcos12/desarrollo2/actions/runs/50156427824), checkout `09e78f8`: Node.js 18/20/22 ejecutaron 311/311 pruebas; Node.js 24 completó build y test job correctamente. La regresión de alias exactos entre A/B/M pasó en las cuatro versiones.
- PDF/A-1b/2b/3b: veraPDF PASS. PDF/X-1a/3/4: preflight estructural y contraste Kura 1.4.1 PASS (fixtures positivos aceptados con cero hallazgos y negativos rechazados).
- callas independiente SKIPPED por falta de CLI/licencia/perfiles KFPX/runner. No se declara certificación normativa PDF/X independiente.
- El commit posterior de documentación `15b2a4f` está en una ejecución separada; no modifica código.

## Resultado CI — caché de curvas ICC mAB/mBA — 17/12/2026

- Run [#50156215049](https://github.com/CMarcos12/desarrollo2/actions/runs/50156215049), sobre el commit de producción `433129f`: Node.js 18/20/22 ejecutaron 311/311 pruebas; Node.js 24 completó build y test job con éxito.
- PDF/A-1b/2b/3b: veraPDF PASS. PDF/X-1a/3/4: preflight estructural PASS.
- callas independiente: SKIPPED por falta de licencia/configuración. No se declara certificación PDF/X independiente.
- Esta ejecución valida la caché y la primera regresión de alias exactos A/B. La ampliación posterior que incorpora también el conjunto M y registros individuales compartidos está en la siguiente ejecución CI; sigue pendiente.

## [Unreleased] — reutilización de curvas ICC compartidas mAB/mBA

- `readMabba()` mantiene una caché local por offset para decodificar una sola vez cada curva compartida entre los conjuntos A, B y M.
- Se evita repetir la reserva de tablas `Float64Array` y la validación de monotonicidad cuando varios canales o conjuntos reutilizan exactamente los mismos bytes.
- Se amplían las regresiones para alias exactos de registros individuales entre A/B/M, tanto en `mAB` como en `mBA`, incluyendo curvas compartidas parcialmente por canal y una curva almacenada de forma independiente.
- La caché no relaja la validación estructural: los rangos continúan comprobándose individualmente y los solapamientos parciales o con matriz/CLUT siguen rechazados.
- Validación de código y regresión completada en CI #50156427824; resultados detallados al inicio de este changelog.

## [Unreleased] — validación de preflight ICC CLUT mAB/mBA

- CI ejecutada en el checkout actualizado de la rama (`24f125c`, que incluye el parser, las nuevas regresiones y la distribución ESM/CommonJS sincronizada).
- Node.js 18/20/22: 310 pruebas, 310 PASS, 0 FAIL. Node.js 24: build y suite PASS.
- PDF/A-1b/2b/3b: veraPDF PASS. PDF/X-1a/3/4: preflight estructural y contraste Kura PASS.
- callas independiente omitido por falta de licencia/configuración; Kura y el preflight estructural no se presentan como certificación normativa independiente.
- Ejecución: https://github.com/CMarcos12/desarrollo2/actions/runs/50154047878

## [Unreleased] — prevalidación de rangos CLUT ICC mAB/mBA

- Se separa el cálculo seguro del tamaño de muestras CLUT de la lectura de sus datos.
- El parser ahora calcula y valida el rango completo de la CLUT y comprueba los solapamientos con curvas/matriz antes de reservar el buffer Float32Array.
- Se agregan regresiones para dimensiones de rejilla no utilizadas y bytes reservados no nulos en A2B0 y B2A0.
- Se mantiene el límite de 8.000.000 de muestras y la validación de límites del tag.
- CI de este cambio pendiente.

## ICC — límite de memoria para CLUT mAB/mBA — 17/12/2026

- Añadida una regresión para perfiles A2B0 y B2A0 con CLUT 3D de dimensiones máximas (255×255×255) y precisión de 16 bits.
- El parser debe rechazar el total de muestras por encima del límite de seguridad antes de asignar el buffer Float32Array; se comprueba la ruta de conversión en ambas direcciones.
- Cobertura de protección existente; no se modifica el algoritmo de conversión.
- Validación CI pendiente para Node.js 18/20/22/24.

## [Unreleased] — validación de offsets ICC mAB/mBA

- Se corrige una fixture de prueba de solapamiento para que la matriz esté dentro de los límites del tag y se superponga realmente con los datos de curvas.
- Se agregan casos para los cinco offsets mAB/mBA que rechazan offsets no alineados a cuatro bytes y offsets que apuntan exactamente al final del tag.
- CI del commit de corrección de la fixture: Node 18/20/22/24 PASS; veraPDF PDF/A-1b/2b/3b PASS; PDF/X-1a/3/4 preflight estructural y Kura PASS. callas omitido por licencia. La nueva prueba de límites queda pendiente de CI.

## [Unreleased] — solapamiento de matriz y CLUT ICC

- Se amplía la cobertura negativa de LUT `mBA` para rechazar un bloque matricial que invade el rango de datos del CLUT.
- Esta comprobación complementa los casos de matriz/curvas `mAB` y `mBA`.
- CI pendiente para la revisión final de estas pruebas.

## [Unreleased] — rechazo de bloques ICC mAB/mBA solapados

- Se añaden regresiones negativas para matrices cuyos rangos se superponen con bloques de curvas en LUT `mAB` y `mBA`.
- Se verifica que el parser rechace explícitamente el solapamiento en vez de aceptar datos ambiguos.
- CI pendiente para el commit final de esta tanda.

## [Unreleased] — cobertura de las cinco etapas ICC mBA

- Se añade una prueba de extremo a extremo con curvas B, matriz, curvas M, CLUT y curvas A no identidad en una sola LUT `mBA`.
- La expectativa numérica verifica la contribución encadenada de todas las etapas, manteniendo los canales restantes como controles.
- CI pendiente para el commit de pruebas y esta actualización documental.

## [Unreleased] — orden de procesamiento ICC mBA

- Añadida una regresión numérica para el orden B-curves → matriz → M-curves → CLUT → A-curves en LUT `mBA`.
- La expectativa fuerza un caso donde invertir matriz y curva produce un resultado distinto debido al recorte normalizado.
- CI pendiente para el commit final de la tanda.

## [Unreleased] — regresión del orden de procesamiento ICC mft2 B2A

- Se añade una prueba con matriz PCS XYZ no identidad y curva 1D de entrada no identidad para comprobar que `lut16Type` procesa matriz → curvas de entrada → CLUT → curvas de salida.
- El vector fuerza el recorte del resultado matricial antes de la curva; la expectativa numérica diferencia el orden normativo de una aplicación invertida.
- CI pendiente; no se declara validación hasta obtener el resultado.

## [Unreleased] — inversión de TRC con meseta final ICC

- `src/icc-profile.ts` corrige el caso límite de la inversa de curvas muestreadas cuyo tramo final es una meseta: un PCS igual al último valor ahora devuelve el extremo derecho real (1.0), en vez de la penúltima muestra.
- `test/icc-inverse.test.js` amplía el perfil RGB sintético de 65.536 muestras y verifica explícitamente el extremo superior de la meseta, además de la transición estrecha y la meseta interior.
- ESM y CommonJS se regeneraron mediante TypeScript en CI; Node 18, 20 y 22 aprobaron 302/302 pruebas; Node 24 terminó correctamente. CI [#50147599562](https://github.com/CMarcos12/desarrollo2/actions/runs/50147599562) completada: Node 18/20/22/24 PASS (302 pruebas sin fallos en Node 18/20/22; Node 24 PASS), PDF/A-1b/2b/3b veraPDF PASS y PDF/X-1a/3/4 estructural + Kura PASS. callas SKIPPED por requerir licencia.

## [Unreleased] — inversión precisa de curvas TRC ICC de alta resolución

- Las TRC muestreadas se invierten con búsqueda binaria sobre todas sus muestras originales (O(log n)); las curvas paramétricas se resuelven por bisección sobre la función original. Se elimina la pérdida de detalle de la tabla inversa fija de 4096 muestras sin imponer ese coste a cada consulta de TRC muestreada.
- Se preserva la convención anterior del extremo derecho en mesetas para evitar cambios innecesarios en TRC no estrictamente crecientes.
- `test/icc-inverse.test.js` añade una curva `curv` de 16 bits y 65.536 muestras con una transición estrecha; comprueba precisión sub-5e-6 y el límite de una meseta.
- CI [#50145520248](https://github.com/CMarcos12/desarrollo2/actions/runs/50145520248): Node 18/20/22/24 PASS (300/300 en Node 18, 20 y 22; Node 24 PASS); PDF/A-1b/2b/3b veraPDF PASS; PDF/X-1a/3/4 estructural + Kura PASS. callas SKIPPED por falta de entorno licenciado.

## [Unreleased] — mezcla de colorantes DeviceN sin suma lineal

- `src/document.ts`: las funciones `/DeviceN` combinan tintas RGB como reflectancias multiplicativas y CMYK como coberturas combinadas. El extremo de todos los tintes a cero conserva blanco RGB o cero CMYK; cada colorante individual al 100 % conserva su alternativo.
- El programa `FunctionType 4` usa solo operadores de la calculadora PDF compatibles (`copy`, `exch`, `mul`, `sub`, `roll`, `pop`); no depende de arrays PostScript ni de operadores `get`/`astore`.
- `test/smoke.test.js` interpreta la función generada, cubre extremos y mezclas de dos colorantes, y valida ocho colorantes independientes y el extremo CMYK sin tinta.
- El modelo mezcla alternativos de forma determinista; no equivale a una simulación espectral ni a una certificación de comportamiento de tintas físicas.
## [Unreleased] — rechazo de cuerpos PDF con conversión Latin-1 con pérdida

- `PdfWriter.set()` ya no trunca silenciosamente caracteres fuera de Latin-1 al serializar cuerpos de objeto como texto.
- Los cuerpos Unicode deben codificarse explícitamente con `pdfText()`; los cuerpos binarios pueden entregarse como `Buffer`.
- Se añadieron pruebas para ASCII, Buffer binario, U+0100, euro, emoji y sustitutos UTF-16 aislados. CI de esta tanda pendiente.

## [Unreleased] — Unicode bien formado en adjuntos PDF/A-3

- Se rechazan nombres y descripciones con sustitutos UTF-16 aislados antes de serializar las cadenas PDF /F, /UF y /Desc.
- Se conservan nombres y descripciones con caracteres suplementarios válidos; se agregan pruebas negativas y positivas.

## [Unreleased] — rechazo de JPEG truncados antes de DCTDecode

- Se añadió validación del marcador EOI al pipeline de imágenes: un JPEG no se incrusta directamente si su flujo de imagen está truncado o carece de EOI.
- El escáner respeta stuffing FF00, marcadores RST y segmentos entre scans progresivos, y no confunde bytes FF D9 dentro de segmentos APP con el final real.
- Pruebas nuevas cubren JPEG sin EOI, JPEG progresivo con segmentos intermedios y rechazo desde `PdfDocument.image`; los artefactos ESM/CommonJS y sus declaraciones TypeScript se mantienen sincronizados.
- CI #2145: Node 18/20/22/24 PASS (288/288 por versión); preflight estructural PDF/X y Kura PASS; veraPDF PDF/A-1b/2b/3b PASS. callas sigue SKIPPED por falta de entorno licenciado.

## [Unreleased] — CI #2140: metadatos JPEG y regresión RGB ICC PDF/X

- La ejecución [#50108092546](https://github.com/CMarcos12/desarrollo2/actions/runs/50108092546), sobre `777d4320a463dd001bcb744e01fb6502f462b742`, completó Node.js 18/20/22/24; Node.js 22 registró 286/286 pruebas aprobadas.
- Preflight estructural PDF/X-1a/3/4 y veraPDF PDF/A-1b/2b/3b: PASS. Kura 1.4.1 aceptó los tres fixtures PDF/X positivos con cero hallazgos y rechazó los tres negativos.
- La regresión RGB JPEG con ICC APP2 vuelve a pasar en los tres perfiles PDF/X. Se conservan controles de metadatos JFIF APP0, incluidos identificadores truncados, longitudes de miniatura inconsistentes y miniaturas RGB válidas.
- callas pdfToolbox permanece SKIPPED por falta de CLI licenciado, perfiles KFPX y runner self-hosted; no se declara certificación ISO 15930.

## [Unreleased] — corrección de aserción OutputIntent en prueba PDF/X mft2

- La primera CI de la nueva prueba detectó que la expresión regular usada para comprobar `/S /GTS_PDFX` estaba mal escapada y provocaba un error de sintaxis JavaScript antes de ejecutar la suite completa.
- Sustituida por una comprobación literal `String.includes`, sin cambiar el comportamiento del generador ni las expectativas de color.
- Corrección publicada en `d1b5b7bac95ec77e66fe04f21d06ba9e836ec61e`; CI de este HEAD pendiente.

## [Unreleased] — integración PDF/X con LUT ICC B2A mft2

- Se añadió una prueba de extremo a extremo que sustituye B2A0 en un perfil ICC CMYK PDF/X válido por una LUT `mft2` de 16 bits con CLUT 3D no separable.
- La prueba compara los cuatro valores CMYK serializados en el operador vectorial PDF contra la conversión realizada por `ColorTransform` con el mismo perfil e intención relativa/BPC.
- Verifica también que el OutputIntent PDF/X sigue incrustado. No es una certificación ISO 15930 ni reemplaza Kura/callas.
- Commit de prueba: `0361712750eaaf55d9ca08e063b8bd62aa49f973`; CI pendiente.

## [Unreleased] — corrección de compatibilidad JavaScript en prueba ICC B2A

- La primera ejecución Node 24 detectó una aserción de tipo TypeScript (`as [...]`) escrita accidentalmente en un archivo `.js`.
- Se eliminó la sintaxis exclusiva de TypeScript; la prueba mantiene el mismo vector XYZ y las mismas expectativas CMYK.
- Corrección publicada en `61b17f4004cdc4368e8409af15256a3c02f82a35`; nueva CI pendiente.

## [Unreleased] — ICC: regresión de LUT B2A CMYK de cuatro canales

- Añadida una prueba de integración para un perfil ICC CMYK de salida con LUT `B2A0` `mft2` de 16 bits.
- La prueba verifica que la conversión PCS XYZ → dispositivo devuelve cuatro canales CMYK en el orden correcto, con valores finitos y normalizados, e inspecciona una CLUT no separable con interacciones entre canales.
- La prueba usa el parser y el transformador ICC reales; no sustituye ni simula una validación externa de perfiles.
- CI de este commit pendiente; no se declara PASS hasta ejecutar la matriz Node.js y los validadores correspondientes.

## [Unreleased] — CMYK: preflight TAC conservador

- La cobertura total de tinta de vectores/texto e imágenes ahora se redondea hacia arriba en el informe de preflight. El redondeo al entero más cercano podía ocultar excesos fraccionarios próximos al límite configurado.
- Añadida regresión para 330,2 % de TAC vectorial y ajustada la expectativa de imágenes JPEG conservadas al mismo criterio conservador.
- El TAC sigue siendo el máximo por píxel o por objeto vectorial/texto; no estima la suma geométrica de objetos solapados.
- CI de esta tanda pendiente; no se anticipa aprobación de validadores externos.

## [Unreleased] — DOCX: PAGE/NUMPAGES dinámicos; PDF/A-3: límite de adjuntos; ICC: interpolación multilineal completa de CLUT 4D

- Los campos simples y complejos `PAGE`/`NUMPAGES` del cuerpo principal se resuelven al final de la paginación, no con el valor almacenado en el DOCX.
- El ancho del campo se reserva antes del corte de línea; la sustitución final conserva la posición y el flujo de texto.
- CI #2088: 274 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b y preflight estructural/Kura PDF/X-1a/3/4 PASS. callas independiente SKIPPED por falta de entorno licenciado.


- PDF/A-3: se limita a 64 MiB el tamaño agregado de archivos asociados y se valida antes de copiar sus buffers, reduciendo el riesgo de agotamiento de memoria con adjuntos excesivos. CI #2081: 273 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b y preflight estructural/Kura PDF/X-1a/3/4 PASS. callas independiente SKIPPED por falta de entorno licenciado.

- Las CLUT ICC de cuatro dimensiones ahora interpolan multilinealmente los 16 vértices de cada celda, preservando interacciones no lineales entre C, M, Y y K.
- El espacio de trabajo de fracciones se reutiliza para evitar asignaciones por píxel.
- Añadida regresión con productos cruzados de cuatro canales y múltiples salidas.
- CI [#50087573353](https://github.com/CMarcos12/desarrollo2/actions/runs/50087573353): SUCCESS; 272 pruebas PASS en Node.js 18/20/22 y matriz 18/20/22/24 aprobada; veraPDF PDF/A y preflight estructural/Kura PDF/X PASS.
- callas pdfToolbox permanece SKIPPED por ausencia de CLI/licencia/configuración independiente.

## [Unreleased] — DOCX: advertir cuando PAGE/NUMPAGES conservan el valor almacenado

- Las conversiones DOCX ahora incluyen una advertencia deduplicada en `warnings` cuando los campos de página del cuerpo principal no se recalculan y se conserva su resultado almacenado.
- Los campos de encabezados y pies continúan resolviéndose dinámicamente y no generan esa advertencia.
- CI [#50084820527](https://github.com/CMarcos12/desarrollo2/actions/runs/50084820527): SUCCESS; matriz Node.js 18/20/22/24, 271 pruebas PASS en Node.js 18/20/22, veraPDF PDF/A PASS y preflight estructural/Kura PDF/X PASS.

## [Unreleased] — DOCX: preservar campos PAGE/NUMPAGES sin resolver en el cuerpo

- Corregida la conversión para no emitir los marcadores internos de `PAGE` y `NUMPAGES` en el cuerpo principal; se conserva el resultado almacenado del DOCX.
- Los encabezados y pies continúan resolviendo ambos campos dinámicamente con el número de página y el total final.
- Añadidas regresiones para campos simples/complejos, nombres parecidos y resultados almacenados de `PAGEREF`.
- CI [#50083687634](https://github.com/CMarcos12/desarrollo2/actions/runs/50083687634): SUCCESS; matriz Node.js 18/20/22/24, 271 pruebas PASS en Node.js 18/20/22, veraPDF PDF/A PASS y preflight estructural/Kura PDF/X PASS.
- La resolución dinámica de campos dentro del cuerpo principal permanece pendiente; no se declara implementada.

## DOCX — distinguir PAGE de PAGEREF — 17/12/2026

- Corregida la identificación de campos de paginación. Antes se usaba `startsWith("PAGE")`, lo que clasificaba incorrectamente `PAGEREF` como el número de página actual.
- Ahora se analiza el identificador exacto del campo, sin alterar los resultados almacenados de referencias cruzadas u otros campos.
- Regresiones para campos simples y complejos; se conservan los marcadores de `PAGE` y `NUMPAGES`.
- CI [#50081876059](https://github.com/CMarcos12/desarrollo2/actions/runs/50081876059): SUCCESS; Node.js 18/20/22/24, 269 pruebas aprobadas en Node 18/20/22, veraPDF PDF/A PASS, PDF/X estructural y Kura PASS. callas SKIPPED por falta de entorno licenciado.

## JPEG — validar componentes y parámetros SOS — 17/12/2026

- `jpegInfo()` valida que cada componente del scan esté declarado en `SOF`, rechaza componentes SOS duplicados o desconocidos, cuenta de componentes fuera de rango y selectores de tabla Huffman mayores que 3.
- Valida además los parámetros espectrales para JPEG secuencial y progresivo: rango espectral, scans DC/AC, scans AC de un componente y refinamiento sucesivo.
- Pruebas positivas y negativas para RGB secuencial, componentes duplicados/desconocidos, número de componentes, selectores inválidos y scans DC/AC progresivos.
- CI [#50080596954](https://github.com/CMarcos12/desarrollo2/actions/runs/50080596954): SUCCESS; matriz Node.js 18/20/22/24 aprobada, 268 pruebas, veraPDF PDF/A-1b/2b/3b PASS, preflight PDF/X estructural y Kura PASS. callas SKIPPED por ausencia de entorno licenciado.

## JPEG — rechazar marcadores de scan fuera de SOS — 17/12/2026

- `jpegInfo()` ya no ignora un SOI duplicado, un byte `FF00` fuera del flujo de entropía ni los marcadores de reinicio RST0–RST7 en la cabecera. Esto evita aceptar para incrustación directa JPEG con marcadores situados fuera de su contexto válido.
- Se añadieron pruebas positivas y negativas para SOI, FF00 y los ocho marcadores RST.
- CI [#50077492744](https://github.com/CMarcos12/desarrollo2/actions/runs/50077492744): SUCCESS; 267/267 pruebas en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b PASS, preflight PDF/X estructural y Kura PASS. callas SKIPPED por ausencia de entorno licenciado.

## Corrección de fixture mft2 — 17/12/2026

- La primera ejecución de CI detectó que la mutación negativa alteraba muestras de canales distintos y no generaba una curva descendente.
- Se corrigió la fixture para modificar las dos muestras consecutivas de la misma curva de entrada; el validador de producción no se relajó.
- La ejecución CI anterior falló por esta aserción de prueba; la corrección queda pendiente de una nueva ejecución completa.

## ICC — validación de CLUT en mAB — 17/12/2026

- Añadida fixture RGB A2B/mAB con CLUT 3D y transformación válida.
- Se verifican dimensiones no utilizadas, bytes reservados y precisión de CLUT inválida.
- Las pruebas ejecutan la LUT mediante `toXyz()` y no solo inspeccionan su cabecera.
- CI pendiente.

## ICC — pruebas de transformación LUT mft2 — 17/12/2026

- Añadida fixture RGB A2B0/mft2 de 16 bits con curvas de entrada y salida y CLUT.
- Se comprueba la conversión válida y se rechazan tablas de entrada no monótonas, tamaños de tabla inferiores al mínimo y bytes reservados incorrectos.
- Las pruebas invocan `toXyz()` para cubrir la decodificación diferida de la LUT.
- CI pendiente para este commit.

## ICC — regresión de monotonicidad LUT mft1 RGB A2B — 17/12/2026

- Se añadió un perfil ICC RGB sintético con transformación `mft1` A2B completa (tablas de entrada, CLUT y tablas de salida).
- Se comprueba la ejecución de una LUT válida y el rechazo de una tabla TRC con inversión local entre dos muestras codificadas consecutivas.
- La prueba invoca la transformación real (`toXyz`), de modo que cubre la decodificación diferida de LUT, no solo el parser del encabezado.
- CI pendiente para el commit que incorpora esta regresión.

## ICC — controles negativos del punto blanco GRAY matrix/TRC — 17/12/2026

- Se amplía la cobertura de perfiles GRAY con curva kTRC para comprobar el payload del tag wtpt, no solo su presencia.
- La suite rechaza firmas distintas de XYZ, bytes reservados no nulos y componentes XYZ cero o negativos. Se conserva la prueba positiva con D50 válido.
- Se alinea la cobertura de perfiles GRAY con la regresión RGB matrix/TRC añadida en la tanda anterior.
- CI de esta nueva tanda pendiente.

## ICC — controles negativos del punto blanco RGB matrix/TRC — 17/12/2026

- Se amplía la regresión del tag wtpt de perfiles RGB matrix/TRC: además de exigir su presencia, se rechaza contenido con firma distinta de XYZ, bytes reservados no nulos y componentes XYZ cero o negativos.
- Los casos positivos conservan el punto blanco D50 válido. La validación ocurre al analizar el perfil, antes de que una transformación de color pueda consumir una etiqueta malformada.
- La ejecución CI de esta tanda debe confirmar la matriz Node.js y los preflights externos; no se anticipa el resultado.

## CI #1966 — TAC JPEG CMYK y regresiones de sobreimpresión — 17/12/2026

- Commit funcional validado: `4c52bb19d75c626f6f23fd8714d9439972da3d12`.
- Node.js 18, 20, 22 y 24: 242/242 pruebas PASS en cada entorno.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- Preflight estructural PDF/X y Kura: PASS para PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4.
- callas pdfToolbox: SKIPPED por ausencia de CLI/licencia/configuración; no se declara certificación independiente integral PDF/X.

## Regresiones de sobreimpresión CMYK — 17/12/2026

- Se cubre la sobreimpresión automática de texto negro puro K, su desactivación explícita con `overprintBlackText: false`, y la activación independiente de `Separation` y `DeviceN` mediante `overprint: true`.
- Se comprueba que las tintas planas sin sobreimpresión conservan el comportamiento de knockout y no generan un estado gráfico de overprint.
- Pendiente de CI.

## Regresión de fallo de análisis TAC en JPEG CMYK — 17/12/2026

- Se añadió un JPEG CMYK con cabecera y flujo DCT conservables, pero con datos Huffman dañados, para cubrir el camino en el que el preflight no puede decodificar los píxeles.
- La regresión exige TAC `null`, advertencia explícita y conservación byte por byte del JPEG original. No se acepta un TAC estimado ni se altera el DCT.
- Pendiente de CI.

## Preflight TAC en JPEG CMYK conservado — 17/12/2026

- El preflight medía TAC en JPEG CMYK cuando había conversión raster, pero no cuando el flujo DCT podía conservarse directamente.
- Ahora se analiza el raster CMYK para calcular el máximo TAC por píxel, manteniendo intactos los bytes JPEG originales y el filtro PDF `/DCTDecode`; no hay recomprensión ni cambio de calidad.
- Si el análisis no es posible, `images[].tac` permanece `null` y se agrega una advertencia específica. Se añadió regresión con JPEG Adobe YCCK.
- Modificación publicada; pendiente de CI.

## CI #1957 — TAC vectorial/texto y reporte de preflight — 17/12/2026

- GitHub Actions [#50040458444](https://github.com/CMarcos12/desarrollo2/actions/runs/50040458444): SUCCESS sobre el commit funcional/de pruebas `25d2728b0207cc2d4e53a4f245aa71249c64b1ab`.
- Node.js 18/20/22/24: 238/238 pruebas PASS en cada entorno; TypeScript compila correctamente.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- PDF/X: preflight estructural, qpdf y Kura PASS para X-1a:2003, X-3:2003 y X-4.
- Distribución ESM/CommonJS ya sincronizada en el commit generado por Node 24 `22b510a013adab3517b4d3c2b885e8c44abe871a`; no hubo cambios adicionales de distribución en #1957.
- callas pdfToolbox: SKIPPED por falta de CLI/licencia/configuración independiente; no se declara certificación ISO 15930.

## Preflight TAC vectorial y de texto — ampliación de regresión — 17/12/2026

- Se añade una regresión que confirma que los rellenos de glifos también alimentan `maxVectorTac`, no solo las formas geométricas.
- README documenta el alcance exacto: máximo por color individual, tintas Separation/DeviceN, umbral de advertencia y ausencia de composición geométrica de objetos superpuestos. El TAC de imágenes sigue en `images[].tac`.
- CI #1957 aprobó esta ampliación: 238/238 pruebas en Node.js 18/20/22/24; veraPDF y preflight PDF/X también PASS.

## Preflight TAC para vectores y tintas planas — 17/12/2026

- El informe `PreflightReport` incorpora `maxVectorTac`: máxima cobertura de tinta declarada por un único color vectorial/texto, incluyendo conversión CMYK gestionada por ICC y colorantes Separation/DeviceN.
- Se emite advertencia por encima de 330 %. Para Separation/DeviceN se suman los tints reales de los colorantes, no el color CMYK alternativo de previsualización.
- El informe aclara expresamente que este indicador no compone geometría ni suma objetos superpuestos; no equivale a un análisis TAC rasterizado de página completa. El TAC por píxel de imágenes permanece separado.
- Pruebas nuevas cubren CMYK 340 %, CMYK 210 %, una tinta plana al 85 % y DeviceN al 60 % + 55 %. Pendiente de CI.

## CI #1952 — validación de overprintBlackText — 17/12/2026

- Commit funcional `4ad15d89d58161617e6e80b4870b53981bcf7449`: GitHub Actions [#50039316571](https://github.com/CMarcos12/desarrollo2/actions/runs/50039316571) SUCCESS.
- Node.js 18/20/22/24: 237/237 pruebas PASS en cada entorno; build y sincronización ESM/CommonJS correctos.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- PDF/X: preflight estructural, qpdf y Kura PASS para X-1a:2003, X-3:2003 y X-4.
- callas pdfToolbox: SKIPPED por falta de CLI/licencia/configuración independiente; no se declara certificación ISO 15930.
- El workflow generó el commit de distribución `7e2cc4adf0c20945df309cdcdd17ee43d624a6a6` para `dist/document.js` y `dist/cjs/document.js`.

## Validación runtime de sobreimpresión — 17/12/2026

- `PdfDocument` ahora valida explícitamente que `overprintBlackText` sea booleano. Antes, valores JavaScript como la cadena `"false"` eran truthy y podían activar sobreimpresión negra sin intención; `null` también pasaba silenciosamente como desactivado.
- Añadidas regresiones para rechazar cadena y null, y aceptar true/false. La política por defecto de CMYK/PDF/X no cambia.
- Pendiente de CI para esta modificación.

## CI #1950 — PDF/A con Separation y DeviceN validado externamente — 17/12/2026

- GitHub Actions [#50037980284](https://github.com/CMarcos12/desarrollo2/actions/runs/50037980284): SUCCESS.
- Node.js 18/20/22/24: 237/237 pruebas PASS en cada entorno.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b con fixtures que incluyen ahora tinta plana `Separation` y colorantes `DeviceN`, además de texto Unicode, fuentes incrustadas, gráficos y, en PDF/A-3b, archivo asociado.
- PDF/X: preflight estructural, qpdf y Kura PASS para X-1a:2003, X-3:2003 y X-4.
- callas pdfToolbox: SKIPPED; no hay CLI/licencia/configuración independiente disponible. Los resultados Kura/estructurales no equivalen a certificación ISO 15930.
- Distribución ESM/CommonJS sincronizada; no fue necesario un commit adicional de artefactos para este SHA.

## CI #1946 — alternativos PDF/A RGB — 17/12/2026

- Commit de código `e566742881896c2887bab5ea63ad613cd5801d38` más corrección de pruebas `feac7cf9fe73f2d6836c1a6f7d23091c96fddd80`: 237/237 pruebas PASS en Node.js 18/20/22/24.
- La regresión PDF/A de `Separation` y `DeviceN` pasa en los tres perfiles; veraPDF aprobó los fixtures estándar PDF/A-1b, PDF/A-2b y PDF/A-3b.
- Preflight PDF/X estructural y Kura aprobaron X-1a:2003, X-3:2003 y X-4.
- La ejecución veraPDF #1946 todavía no incluía tintas planas en sus fixtures externos. Esta tanda amplía los fixtures para que la próxima ejecución valide también `Separation` y `DeviceN`; no se atribuye todavía aprobación externa a esos casos.
- callas pdfToolbox sigue omitido por falta de CLI/licencia/configuración independiente.

## PDF/A — espacios alternativos RGB para tintas planas — 17/12/2026 (CI pendiente)

- `Separation` y `DeviceN` ahora serializan alternativos `/DeviceRGB` en PDF/A, coherentes con el OutputIntent sRGB de este generador; se evita dejar un alternativo `/DeviceCMYK` no caracterizado bajo esa condición de salida.
- `DeviceN` genera un FunctionType 4 de tres canales RGB para PDF/A (frente a cuatro canales CMYK en los perfiles de impresión), y sus colorantes `Separation` usan el mismo espacio alternativo RGB.
- Se añadieron regresiones para PDF/A-1b, PDF/A-2b y PDF/A-3b. La suite y veraPDF deben ejecutarse antes de considerar el cambio validado.

## CI #1942 — colisión real de caché ICC verificada — 17/12/2026

- Commit de prueba `a642688109a818ff31b7dc517149b4b6880df8af`: la regresión usa dos claves empaquetadas distintas (0 y 65536) que colisionan en la ranura 0 de la caché de 1024 entradas.
- GitHub Actions [#50036117075](https://github.com/CMarcos12/desarrollo2/actions/runs/50036117075) terminó SUCCESS.
- Node.js 18/20/22/24: compilación y suite de pruebas PASS en las cuatro versiones.
- veraPDF: PDF/A-1b, PDF/A-2b y PDF/A-3b PASS.
- PDF/X estructural X-1a:2003, X-3:2003 y X-4 PASS; qpdf y Kura 1.4.1 PASS en los controles automatizados.
- callas pdfToolbox independiente SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. No se declara certificación normativa PDF/X ni conformidad ISO 15930.

## 17/12/2026 — regresión ICC de colisión real en caché (CI pendiente)

- Se corrigió el fixture de colisiones de `convertBytes()`: dos colores distintos ahora comparten realmente el índice `key % 1024` (claves empaquetadas 0 y 65536).
- La prueba verifica la colisión de forma explícita y comprueba que la sustitución de la entrada no cambia la salida respecto a la conversión escalar.
- Validación pendiente en GitHub Actions; no se atribuye un PASS anticipado.

## 17/12/2026 — caché ICC de colores no contiguos (CI #1939 PASS)

- `ColorTransform.convertBytes()` incorpora una caché directa acotada de 1024 claves para reutilizar conversiones de colores repetidos no contiguos; las colisiones se verifican con la clave completa.
- La regresión compara la conversión por lotes con `convertColor()`, incluyendo colores repetidos, no contiguos y claves que colisionan.
- CI #1939 terminó SUCCESS: los cuatro jobs Node 18/20/22/24 pasaron; 236/236 pruebas visibles en Node 18/20/22.
- veraPDF PDF/A-1b/2b/3b PASS; PDF/X estructural X-1a/X-3/X-4 y Kura 1.4.1 PASS (positivos y negativos).
- callas independiente SKIPPED por falta de CLI/licencia/perfiles KFPX/runner; no equivale a certificación PDF/X.

## 17/12/2026 — Validación ICC mAB 4D e identidad

- CI #1926: 235/235 pruebas PASS en Node.js 18/20/22/24.
- veraPDF PDF/A-1b/2b/3b PASS; PDF/X estructural X-1a/X-3/X-4 y qpdf PASS; Kura 1.4.1 positivos/negativos PASS en los tres perfiles.
- Distribución ESM/CommonJS regenerada en `b6ad8553aedc757a4abfdc5c470d753d80fa56be`.
- callas independiente SKIPPED por falta de CLI/licencia/perfiles KFPX/runner; no se afirma certificación ISO 15930.

## [Unreleased] — ICC: CLUT 4D asimétrica e identidad de perfil

- Añadida cobertura de transformación ICC v4 mAB CMYK con CLUT 4D de rejilla asimétrica [3,4,5,6] y respuestas afines independientes.
- La transformación de un perfil hacia la misma instancia de perfil evita construir una CLUT muestreada y devuelve componentes idénticos en copias independientes, evitando coste e interpolación innecesarios.

## [Unreleased] — ICC mAB: cobertura 4D CMYK asimétrica

- Añadida prueba de transformación ICC v4 mAB con CLUT CMYK 4D y rejilla asimétrica [3,4,5,6], verificando respuestas afines independientes en los cuatro canales.
- La regresión comprueba la decodificación de PCS XYZ de 16 bits con tolerancia de cuantización.

## 17/12/2026 — Validación DOCX percentStacked y cachés OOXML

- CI #1917: 233/233 pruebas PASS en Node.js 18/20/22/24.
- veraPDF PDF/A-1b/2b/3b PASS; PDF/X estructural, qpdf y Kura 1.4.1 PASS para X-1a/X-3/X-4.
- callas independiente SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted; no se afirma certificación ISO 15930.

## [Unreleased] — DOCX: percentStacked con valores finitos grandes

- La normalización percentStacked evita el desbordamiento de sumas positivas/negativas escalando los valores por categoría antes de calcular los porcentajes.
- Añadida regresión con valores finitos de magnitud `1e308`.
- El cálculo de escalas usa recorridos iterativos en lugar de expandir todas las series como argumentos de función, evitando límites de argumentos con gráficos de muchas series.

## [Unreleased] — DOCX: caché de categorías más completo

- El parser de gráficos selecciona el caché de categorías más completo disponible entre las series, evitando sustituir categorías reales por índices cuando el primer caché está truncado.
- Añadida regresión con cachés de categorías de longitudes diferentes.

## [Unreleased] — DOCX: series de gráficos con cachés desiguales

- Las series OOXML con distinto número de valores se alinean ahora con las categorías del gráfico; las muestras ausentes se representan como cero para evitar fallos de renderizado.
- Añadida regresión de gráfico percentStacked con una serie incompleta y comprobación de que el renderizador acepta la estructura alineada.
- Validación CI pendiente.

## [Unreleased] — corrección de tipado del eje porcentual

- CI #1877 detectó que el formato porcentual se había aplicado por error al método de barras simples (`barChart`) y no al eje vertical del método agrupado. Se reubicó la etiqueta `%` exclusivamente en los renderizadores grouped/stacked y se mantuvo el `barChart` simple sin cambios.
- La prueba OOXML ahora incluye una categoría con total cero y verifica que permanezca en cero; también prueba unidades porcentuales en barras y áreas.
- Corrección: `fe4d9a6b0f096736d1e6ac0dcc08ec1a11f61fe0`; prueba de categoría cero: `6e3feede968fe7b3ba07d78c5bb4f12aaf4ab132`.
- La CI anterior falló por el error de TypeScript; la corrección está publicada y requiere una nueva ejecución completa.

## [Unreleased] — gráficos apilados al 100 %

- DOCX `percentStacked`: normalización por categoría y signo; positivos totalizan +100 % y negativos −100 %; categorías con total cero permanecen en cero.
- `ChartSpec.percent` propaga la unidad porcentual a los ejes de barras horizontales/verticales y áreas; los agrupamientos porcentuales en tipos no compatibles se omiten con advertencia.
- Pruebas OOXML para series `[30,-2]` y `[70,-6]`, que deben convertirse en `[30,-25]` y `[70,-75]`, además de verificar unidades `%` en barras y áreas.
- Commits: parser `8a6734068fd4ba089e5fc54cd19b0cb93cff574c`, renderizador `dbff78970c5b0a90014736515e4ac71c88265454`, pruebas `ba538033fdd4472f1fad680bc15e9c820d796e29`, guard `4d8887cd33f498942b08e63295752f8d6b9d8ec5`, eje `0c347bdf617508221ba5708c64689a49f68f34b8`, test área `5e36294eb06c52f0f735cc87839c58c00b837e80`.
- CI pendiente; no se declara build ni suite aprobados.

## [Unreleased] — diagnóstico de CI y aviso 3D

- La ejecución #1862 falló en tres fixtures; se corrigieron las fuentes ausentes y la expectativa obsoleta en `8ffa155ed6ff1acd4ee8de8bcb36eeae150cbe63`.
- Se evita aplanar `area3DChart` a 2D y ahora se emite una advertencia específica: commits `b921550a1573efed0b6c5a098c6967fbee16a638`, `4e02c8fd358ac2e9f73637d51d6407d09e8849f2`, `23a610f17d4446fb7077633f5645cce01a8e11f3` y `8d7a0494d20ffb312199cfcba2944a2c02f2f83d`.
- CI #1868 se canceló antes de crear jobs al actualizarse la rama. Nueva ejecución #1871 (`49952935852`) pendiente.

## [Unreleased] — precisión 2D/3D de gráficos DOCX

- El parser acepta únicamente `c:areaChart` para el renderizador 2D. `c:area3DChart` se omite con advertencia para no perder profundidad/proyección.
- La ejecución CI #1862 detectó tres fallos en fixtures de regresión (fuentes no configuradas y una expectativa de área ya obsoleta). Se corrigieron en `8ffa155ed6ff1acd4ee8de8bcb36eeae150cbe63` y se añadió la protección 3D en `b921550a1573efed0b6c5a098c6967fbee16a638` / `4e02c8fd358ac2e9f73637d51d6407d09e8849f2`.
- CI #1868 (run `49952814126`) está pendiente; no se declara build ni suite aprobados.

## [Unreleased] — gráficos de áreas DOCX

- Añadido `PdfDocument.areaChart`, que dibuja áreas rellenas respecto de cero y áreas apiladas mediante bandas acumuladas; admite series múltiples y valores negativos.
- El parser DOCX ahora reconoce `c:areaChart`/`c:area3DChart`, propaga el agrupamiento y usa el nuevo renderizador en vez de descartar todos los gráficos de área.
- Se añadieron pruebas OOXML para agrupamiento estándar y apilado, así como una comparación de geometrías para ambos modos.
- `percentStacked` continúa rechazado de forma explícita; no se debe confundir con apilado absoluto.
- Commits: renderizador `782d12083e726d4a9549791647d35b4c8bc45fd6`; parser `28d836373a9f90846388fd072ab04b473d611fb6`; pruebas `702ba39d65ce0658ef37735a4a8ae89e6f5998d7`.
- Build y CI de esta tanda pendientes de confirmación.

## [Unreleased] — precisión semántica de gráficos DOCX

- Se evita representar gráficos de área como gráficos de líneas: hasta disponer de un renderizador de áreas, se omiten con advertencia explícita.
- Se omiten los gráficos de barras `percentStacked` con advertencia específica; no se dibujan como apilados absolutos, lo que alteraría las proporciones del original.
- Se añadieron pruebas OOXML de regresión para ambos casos.
- Commits: parser `add861662aacb921f2a309d64f69a6237e51098f`; pruebas `6c38720af1553332ddf2330c12aae77f74b24fdd`.
- CI y build pendientes de ejecución verificable.

## [Unreleased] — fidelidad de gráficos DOCX

- El conversor DOCX conserva la orientación horizontal de `c:barDir val="bar"` y el motor PDF ahora renderiza barras horizontales agrupadas/apiladas, con categorías en el eje vertical y escala de valores horizontal.
- La prueba de regresión comprueba la orientación extraída desde OOXML y que el PDF horizontal tenga una geometría distinta del gráfico vertical, incluyendo valores negativos.
- Se ajustó el margen del eje de categorías para mantener límites de trazado positivos en páginas estrechas.
- Commits de implementación/pruebas: `57c45662`, `91a1b845`, `6e1336f7`, `aed2f009`, `5374c3ec`.
- La ejecución de CI para esta tanda aún no está disponible; no se declara la prueba ejecutada ni aprobada.

## [Unreleased] — representación fiel de gráficos DOCX

- Se dejó de clasificar los gráficos de dispersión (scatter) y radar como gráficos de líneas: sus ejes y geometrías no son equivalentes, por lo que convertirlos silenciosamente producía una representación engañosa. Ahora se informa que el tipo no está soportado en lugar de generar un gráfico incorrecto.
- Se añadió una regresión de integración para ambos tipos de gráfico, comprobando que no se emite un bloque de gráfico con semántica de líneas y que se conserva el aviso de tipo no soportado.

## [Unreleased] — alcance del control gráfico GIF

- El control gráfico pendiente se consume al encontrar una extensión de texto plano, que también es un bloque de representación gráfica según GIF; su transparencia ya no se filtra incorrectamente al siguiente cuadro de imagen.
- Se valida el tamaño fijo de 12 bytes de la cabecera de texto plano y se comprueban sus subbloques.
- Se añade una regresión que intercala GCE, texto plano y descriptor de imagen.

## [Unreleased] — validación de marcadores de reinicio JPEG

- Los scans JPEG ahora exigen que cada marcador RST aparezca exactamente en el límite del intervalo DRI; dejan de buscar y saltar bytes de entropía hasta encontrar uno.
- Se valida la secuencia RST0–RST7 (con reinicio por scan), que los bits de relleno previos al marcador sean unos y que no aparezcan marcadores RST fuera de un intervalo DRI.
- Se agregan regresiones para un scan válido, un marcador ausente, una secuencia incorrecta, bits de relleno corruptos y un marcador RST inesperado.

## [Unreleased] — validación de tablas cmap TrueType

- Se validan la cabecera, los registros de codificación y los límites de las subtablas Unicode cmap 4/12 antes de leer sus arrays.
- Se rechazan grupos desordenados, rangos Unicode inválidos, índices de glifo fuera de maxp y offsets idRangeOffset que salen de la subtabla.
- La consulta de glifos devuelve .notdef para valores que no son escalares Unicode enteros.
- Se añaden regresiones para offsets fuera de cmap, recuentos de grupos desbordados e índices de glifo imposibles.

## [Unreleased] — PNG: intención de representación del chunk sRGB

- Se propaga el intent del chunk `sRGB` hasta la conversión raster ICC: 0 perceptual, 1 relative, 2 saturation y 3 absolute.
- `pngInfo()` y `decodePng()` exponen la intención efectiva. Si `cICP` o `iCCP` tiene prioridad, no se aplica el intent del chunk `sRGB` de menor prioridad.
- Se agregan pruebas que comparan los bytes CMYK emitidos contra las LUT B2A de cada intención y verifican la precedencia `cICP` > `iCCP` > `sRGB`.
- CI [#49930533613](https://github.com/CMarcos12/desarrollo2/actions/runs/49930533613): 212/212 pruebas en Node.js 18/20/22/24; veraPDF PDF/A y preflight estructural/Kura PDF/X PASS. callas independiente omitido por falta de licencia/configuración.

## [Unreleased] — BMP V5: intención de representación ICC

- Se lee y valida `bV5Intent` de `BITMAPV5HEADER`: BUSINESS→perceptual, GRAPHICS→saturation, IMAGES→relative y ABS_COLORIMETRIC→absolute; cero conserva la intención del documento y los valores desconocidos se rechazan.
- La intención declarada por la imagen se propaga a las transformaciones ICC raster y forma parte de la clave de caché para no reutilizar LUTs de otra intención.
- La compensación de punto negro se activa por defecto solo para intención relative; una opción `blackPointCompensation` explícita del documento conserva prioridad.
- Se agregan regresiones que comparan las muestras CMYK emitidas con LUT B2A distintas para cada intención, además de valores inválidos y precedencia de BPC explícita.
- CI [#49929832667](https://github.com/CMarcos12/desarrollo2/actions/runs/49929832667): 211/211 pruebas en Node.js 18/20/22/24; veraPDF PDF/A y preflight estructural/Kura PDF/X PASS. callas independiente omitido por falta de licencia/configuración.

## [Unreleased] — CLUT ICC mAB/mBA para perfiles CMYK

- Se añaden fixtures ICC v4 de cuatro canales con A2B0/mAB (CMYK a PCS, CLUT 4 a 3) y B2A0/mBA (PCS a CMYK, CLUT 3 a 4).
- La regresión comprueba interpolación 4D, cuantización PCS XYZ de 16 bits y recorrido de ida/vuelta a través de las LUT, además de la validación de offsets de curva malformados.

## [Unreleased] — regresiones ICC mAB/mBA

- Se incorporan perfiles sintéticos ICC v4 con tags A2B0 `mAB` y B2A0 `mBA` para verificar curvas compartidas, matriz afín y transformación en ambos sentidos.
- Se añade un caso negativo que confirma el rechazo de bloques de curvas parcialmente solapados al decodificar de forma diferida las LUT.
 
## [Unreleased] — BMP V5 calibrated RGB

- Se implementa `LCS_CALIBRATED_RGB`: lectura de endpoints CIEXYZ 2.30, gammas independientes 16.16, generación de perfil ICC RGB matricial/TRC y adaptación Bradford a PCS D50.
- Se añaden regresiones de conversión CMYK estricta, gamma nula, endpoints inválidos y campos de perfil ignorados para este tipo de espacio.
- Se respeta el signo de CIEXYZ 2.30: se admiten componentes negativos representables (necesarios en algunos espacios RGB de gama amplia) y se rechazan valores fuera del intervalo con signo.

## [Unreleased] — PNG: metadatos de color sRGB

- Se valida la estructura, el orden y la unicidad de los chunks `sRGB`, `gAMA` y `cHRM`, incluidos sus dominios numéricos y los cuatro intents definidos por PNG.
- Un chunk `sRGB` sin `iCCP` produce un perfil ICC generado localmente; se usa un perfil RGB para imágenes RGB/indexadas y un perfil Gray con curva sRGB para escala de grises.
- Las parejas `gAMA`+`cHRM` generan perfiles ICC matriciales/TRC con adaptación Bradford a D50; la combinación sRGB exacta usa el perfil canónico. El gamma de escala de grises genera un perfil Gray.
- Los metadatos incompletos quedan señalados en el preflight de documentos normales y se rechazan en conversión CMYK estricta/PDF/X, evitando suponer sRGB sin evidencia.
- Se respeta la precedencia de color PNG: `cICP` > `iCCP` > `sRGB` > `gAMA`/`cHRM`. Se admiten transferencias cICP gamma 2.2 (4), gamma 2.8 (5), lineal (8), BT.709 (1) y sRGB (13), con rango completo y matriz identidad para primarias BT.709, Display P3 y BT.2020; cada transferencia genera su curva ICC. PQ/HLG y rango limitado siguen rechazados.
- Añadidas regresiones positivas y negativas para metadatos válidos, truncados, duplicados, fuera de orden y precedencia ICC.

## [Unreleased] — PNG: validación del chunk pHYs

- Se exige que `pHYs` tenga exactamente nueve bytes y que su indicador de unidad sea 0 (desconocida) o 1 (metro).
- Se rechazan chunks truncados o con unidades reservadas en `pngInfo` y `decodePng`; se mantienen los casos válidos con y sin resolución física expresada en metros.

## [Unreleased] — BMP V5: rechazo de espacios de color no interpretados

- El decodificador ya no trata como sRGB los BMP V5 con `LCS_CALIBRATED_RGB` o identificadores desconocidos.
- Se aceptan explícitamente `LCS_sRGB` y `LCS_WINDOWS_COLOR_SPACE` (espacio predeterminado de Windows, documentado como sRGB), e ignora los campos de perfil para esos tipos, tal como exige BITMAPV5HEADER; `PROFILE_EMBEDDED` conserva la extracción del perfil validada por límites y tamaño de archivo.
- Se añadieron pruebas positivas y negativas para espacios declarados y metadatos inconsistentes.

## [Unreleased] — Validación de PNG, BMP V5 y JPEG ICC

- La CI #1715 validó la gestión de perfiles ICC raster en Node.js 18/20/22/24: 203/203 pruebas por versión.
- veraPDF aprobó PDF/A-1b, PDF/A-2b y PDF/A-3b; qpdf, preflight estructural PDF/X-1a/X-3/X-4 y Kura 1.4.1 también aprobaron sus fixtures positivos y negativos.
- callas pdfToolbox continúa omitido por falta de CLI licenciado, perfiles KFPX y runner self-hosted; no se declara certificación ISO 15930 independiente.

## [Unreleased] — JPEG: rechazo de secuencias ICC APP2 incompletas

- Los segmentos ICC APP2 con identificador truncado, NUL ausente, secuencias duplicadas/inconsistentes o fragmentos faltantes ahora generan un error explícito.
- Se elimina el fallback silencioso que convertía un JPEG como si no tuviera perfil de origen cuando el archivo sí declaraba una secuencia ICC dañada.
- Se actualizaron las regresiones para exigir rechazo de secuencias ICC malformadas y mantener la reconstrucción correcta de fragmentos válidos fuera de orden.

## [Unreleased] — BMP V5: perfiles ICC de origen

- El decodificador BMP reconoce `PROFILE_EMBEDDED` en `BITMAPV5HEADER` y extrae el perfil ICC desde el offset relativo al encabezado DIB.
- Se validan los límites del perfil y que esté ubicado después de los datos de píxeles; el buffer del perfil se copia defensivamente.
- Los perfiles `PROFILE_LINKED` se rechazan explícitamente porque no son autocontenidos y no se resuelven rutas externas.
- Se añadieron fixtures BMP V5 positivos y negativos y una regresión que compara los valores CMYK rasterizados con la transformación ICC de origen/destino.

## [Unreleased] — PNG: validación estricta de perfiles iCCP

- El lector valida el nombre de perfil y el método de compresión de cada chunk iCCP.
- Los flujos zlib truncados o inválidos ahora producen un error explícito en `pngInfo()` y `decodePng()`; ya no se descartan silenciosamente como si la imagen no tuviera perfil ICC.
- Se añadieron regresiones para compresión dañada, método no soportado, nombre ausente/fuera de rango y espacios consecutivos en el nombre.

## [Unreleased] — validación GIF / texto enriquecido ICC

- La regresión de extensión de comentario GIF truncada quedó corregida y verificada; los subbloques de extensiones descartadas se recorren sin concatenar payloads.
- La cobertura de texto enriquecido CMYK confirma la gestión ICC de fondos, glifos, falso negrita, subrayado y tachado mediante operadores ICCBased.
- CI #49890121027 (run 1705): Node.js 18/20/22/24 PASS, 200/200 pruebas por versión; veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X estructural X-1a/X-3/X-4 PASS. callas pdfToolbox SKIPPED por falta de CLI/licencia/perfiles KFPX/runner; no se declara certificación independiente.

## [Unreleased] — presupuesto de memoria JPEG

- Se limita a 180 MiB el pico combinado de coeficientes DCT, planos IDCT y raster de salida, validándolo antes de reservar memoria. Esto bloquea cabeceras de aspecto extremo con muestreo válido que, aun respetando el límite de píxeles, podían provocar asignaciones internas desproporcionadas.
- Añadida regresión de imagen estrecha/alta con padding de muestreo extremo y conservada la prueba positiva del decodificador.

## [Unreleased] — BMP / máscara alpha BI_BITFIELDS

- Se evita interpretar como máscara alpha el cuarto DWORD externo a una cabecera BITMAPINFOHEADER de 40 bytes. El canal alpha se obtiene del campo explícito de las cabeceras DIB V3 o posteriores.
- Añadida regresión para DWORD reservado no cero y se conserva la cobertura de máscara alpha explícita.

## [Unreleased] — validación de precisión JPEG

- El lector de cabecera rechaza JPEG cuya precisión SOF no sea de 8 bits por componente. Esto evita incrustar un JPEG de 12 bits con /BitsPerComponent 8 en el XObject PDF y evita que el camino de conversión raster interprete muestras de precisión no implementada.
- Añadidas regresiones para precisión de 12 bits y precisión cero.

## [Unreleased] — caché de transformaciones ICC limitada

- Se limita a ocho las transformaciones ICC/CLUT retenidas por documento mediante una caché LRU; las reutilizadas se refrescan y las menos recientes se expulsan para evitar crecimiento de memoria sin límite al procesar muchas imágenes con perfiles distintos.
- Se añade regresión para límite, refresco LRU y expulsión.
- CI #49880779781 (run 1678): matriz Node.js 18/20/22/24 PASS, 198/198 pruebas; preflight PDF/X estructural + Kura 1.4.1 PASS; veraPDF PDF/A-1b/2b/3b PASS. callas omitido por falta de licencia/configuración.
## [Unreleased] — inspección de imágenes PDF JPEG/YCCK

- Las pruebas de integración identifican el XObject de imagen por su diccionario, resuelven su longitud de stream y descomprimen FlateDecode antes de comparar las muestras CMYK/RGB con la transformación ICC de referencia.
- CI #49878968103 (run 1673): matriz Node.js 18/20/22/24 PASS; 197/197 pruebas en Node.js 18; preflight PDF/X estructural y Kura 1.4.1 PASS; veraPDF PDF/A-1b/2b/3b PASS. callas SKIPPED por falta de licencia/CLI/perfiles KFPX/runner.

## [Unreleased] — JPEG / ICC APP2 fragmentado

- Añadidas pruebas de reconstrucción de perfiles ICC distribuidos entre segmentos APP2, incluido orden físico inverso, y de rechazo silencioso de conjuntos incompletos o inconsistentes (fragmentos faltantes/duplicados, contadores contradictorios y secuencias inválidas).
- CI de esta cobertura pendiente.

## [Unreleased] — Conversión CMYK ICC de JPEG Adobe YCCK

- Añadida cobertura que verifica la conversión real de canales CMYK recuperados de YCCK desde un perfil ICC de origen incrustado a un perfil CMYK de salida distinto, inspeccionando los bytes del stream ICCBased generado.

## [Unreleased] — Adobe YCCK con perfil ICC incrustado

- Añadida cobertura de extremo a extremo para un JPEG Adobe YCCK con perfil CMYK ICC repartido entre dos segmentos APP2 fuera de orden: se verifica la reconstitución del perfil y la conversión CMYK→sRGB contra los bytes reales del XObject PDF.

## [Unreleased] — Integración JPEG Adobe YCCK en PDF

- Añadida una prueba de extremo a extremo que pasa un JPEG Adobe YCCK por `PdfDocument.image()`, fuerza su conversión a RGB e inspecciona los bytes reales del stream de imagen PDF.
- La regresión verifica que la conversión CMYK→RGB se aplique a los canales YCCK ya decodificados, evitando que el PDF conserve valores RGB intermedios incorrectos.

## [Unreleased] — Adobe YCCK JPEG

- Corregida la inversión de canales CMY al decodificar JPEG Adobe YCCK (APP14 transform=2); se recuperan los componentes CMYK después de la transformación YCbCr.
- Añadida una regresión basada en un JPEG YCCK decodificable que comprueba los cuatro valores de salida.

## [Unreleased] — Contratos estrictos para DeviceN

- La validación de DeviceN rechaza strings e iterables arbitrarios en lugar de convertirlos implícitamente en arrays de colorantes.
- Prueba de regresión para un campo `names` de tipo string, que anteriormente podía convertirse en varios nombres válidos mediante `Array.from()`.

## [Unreleased] — Validación de colores estructurales

- La serialización PDF de tintas `Separation` y `DeviceN` vuelve a validar los objetos de color, incluso cuando se construyen como literales y no mediante las factorías públicas.
- Añadidas regresiones para tints inválidos y listas de colorantes incompletas.

## [Unreleased] — Validación de entradas ICC dispersas

- La validación de componentes ICC ya no depende de `Array.prototype.some()` para `toXyz()`, `fromXyz()` ni `ColorTransform.convertColor()`; los canales omitidos en arrays dispersos ahora se rechazan explícitamente.
- Añadidas regresiones para entradas RGB/XYZ incompletas y conversión ICC RGB→CMYK.

## [Unreleased] — Validación de colores RGB

- La validación de componentes recorre explícitamente todos los índices y rechaza arrays RGB dispersos; `Array.prototype.some()` omitía las posiciones vacías y podía permitir que un canal ausente llegara a la conversión.
- Añadidas regresiones para huecos, `undefined` y `NaN`; sincronizados los builds ESM y CommonJS.
- CI del nuevo HEAD pendiente.

## [Unreleased] — ICC mBA / PCS Lab

- Se fortaleció la regresión mBA + PCS Lab: ya no se limita a comprobar que el perfil se parsea, sino que configura una CLUT dependiente del eje L* y compara el resultado entre una matriz identidad y otra que duplica L*. Commit de prueba: `0bb3264e3a43e102682341895d976ed69ebf0633`. La ejecución CI de este SHA todavía no está disponible.

## [Unreleased] — ICC / integridad del perfil

- Se añadieron regresiones para el aislamiento de los bytes del perfil y para el directorio de tags: el almacenamiento exacto compartido sigue permitido, mientras que los solapamientos parciales se rechazan. CI #49844867234 aprobó la matriz Node.js 18/20/22/24, el preflight estructural PDF/X y veraPDF PDF/A; callas quedó omitido por falta de licencia/configuración. Se ampliaron las regresiones mAB/mBA para precisión CLUT no soportada y rejillas inválidas; la nueva prueba requiere CI propia. También se añadió una transformación RGB `mAB` A2B válida que verifica orden de etapas y cuantización PCS XYZ. Se cubrió además una matriz `mBA` no identidad con PCS Lab, sin imponer la restricción de identidad propia de las LUT mft1/mft2. La ejecución intermedia #49848510267 falló por una expresión regular inválida en una prueba experimental posteriormente retirada; la nueva regresión está pendiente de CI.

## [Unreleased] — JPEG / perfiles ICC

- El lector JPEG valida ahora el terminador NUL del identificador APP2 `ICC_PROFILE` y rechaza fragmentos ICC reconocibles con cabeceras truncadas. Se añadieron pruebas positivas y negativas; la suite de Node.js 18/20/22/24 quedó aprobada en CI #49844867234.

## [Unreleased] — ICC CLUT

- Se amplió la regresión de aislamiento para verificar que la rejilla `Clut.grid` queda congelada en tiempo de ejecución y que una mutación directa no altera la configuración de interpolación. La ejecución CI del nuevo test queda pendiente.

## [Unreleased] — ICC CLUT

- Añadida prueba de regresión que verifica que modificar el buffer devuelto por `Clut.data` no altera las muestras internas ni las conversiones posteriores.

## [Unreleased] — ICC CLUT

- Añadida regresión para rechazar buffers de muestras caller-owned sobredimensionados antes de copiarlos en el constructor CLUT. CI pendiente.

## ICC CLUT: validar longitud antes de copiar — 16/12/2026

- El constructor de `Clut` valida el tamaño esperado y la longitud del buffer antes de clonar los datos recibidos de consumidores. Evita una asignación grande e innecesaria al rechazar entradas sobredimensionadas.
- Se conserva la copia defensiva pública; el parser solo transfiere buffers de muestras que acaba de asignar internamente.
- Se añadió una regresión negativa para buffers CLUT mayores que la rejilla declarada.
- La tanda anterior (#1574) pasó Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b y preflight PDF/X-1a/3/4 con Kura. La validación de esta corrección queda pendiente de CI.

## ICC CLUT: evaluación 4D con menos asignaciones — 16/12/2026

- Se precalculan los strides de la rejilla al construir una CLUT y se reutilizan los buffers de interpolación 4D.
- Se eliminan los arrays temporales de trabajo de la ruta 4D y las closures creadas por canal en la interpolación tetraédrica.
- Se añadió una prueba 4D de dos canales que verifica la interpolación lineal en las cuatro entradas, con puntos interiores y extremos.
- CI #49834148326: 176/176 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 y Kura 1.4.1 PASS. callas SKIPPED por falta de CLI/licencia y runner dedicado.
- No se afirma un porcentaje de mejora sin benchmark reproducible.

## JPEG: rechazo de ejecuciones AC fuera del bloque — 16/12/2026

- El decodificador secuencial rechaza ahora códigos ZRL que exceden los 64 coeficientes de un bloque, en vez de terminar silenciosamente el scan.
- El primer scan AC progresivo comprueba los límites de la banda espectral `Ss..Se` para ZRL y ejecuciones AC con coeficientes nuevos.
- Se agregó un fixture negativo con una tabla Huffman válida que produce cuatro ZRL consecutivos y demuestra el desbordamiento del bloque.
- CI #49832228925 (run 1561), SHA probado `f5c3bbba2fbcf508f1fc4822dbd930d8de59fad9`: 175/175 pruebas PASS en Node.js 18/20/22/24; PDF/A-1b/2b/3b PASS con veraPDF; PDF/X-1a/3/4 PASS en qpdf, preflight estructural y Kura 1.4.1. callas fue omitido por falta de CLI/licencia, perfiles KFPX y runner.

## JPEG: validación semántica de símbolos Huffman — 16/12/2026

- Se validan las categorías DC (0–11) y los símbolos AC permitidos para JPEG de 8 bits; se rechazan tamaños fuera de rango y símbolos de tamaño cero que no sean EOB/ZRL.
- En scans progresivos de refinamiento AC se exige tamaño de símbolo 1 cuando se introduce un coeficiente nuevo.
- Se añadieron regresiones negativas para categorías DC, tamaño AC y combinaciones run/size inválidas.

## Verificación CI completa de PDF/A y PDF/X — 16/12/2026

- Run [#49830653299](https://github.com/CMarcos12/desarrollo2/actions/runs/49830653299): 173 pruebas PASS por cada Node.js 18/20/22/24.
- veraPDF aprobó PDF/A-1b, 2b y 3b. qpdf, preflight estructural y Kura 1.4.1 aprobaron PDF/X-1a:2003, X-3:2003 y X-4; Kura aceptó positivos y rechazó negativos.
- callas quedó SKIPPED por falta de CLI/licencia, perfiles y runner. No equivale a certificación independiente ISO 15930.

## BMP: distinguir byte reservado BI_RGB de alpha BI_BITFIELDS — 16/12/2026

- Los BMP de 32 bits con compresión BI_RGB ya no interpretan el cuarto byte reservado como transparencia implícita.
- El canal alpha solo se expone cuando existe una máscara alpha explícita bajo BI_BITFIELDS.
- Añadidas regresiones para el byte reservado BI_RGB y la máscara alpha BI_BITFIELDS.

## JPEG: rechazo de segmentos DQT/DHT vacíos — 16/12/2026

- Se rechazan explícitamente los marcadores DQT y DHT con longitud de carga útil cero; no se aceptan como tablas válidas sin entradas.
- Se añadieron regresiones negativas para ambos marcadores vacíos.

## CMYK estricto: priorizar la ausencia de perfil ICC de origen — 16/12/2026

- `PdfDocument.registerImage()` ahora rechaza una imagen CMYK sin perfil ICC de origen antes de decodificar sus datos cuando `requireIccColorManagement` está activado.
- La validación del requisito colorimétrico ya no queda enmascarada por errores secundarios de DQT/DHT de un JPEG no destinado a conversión.
- Se conserva la prueba de compatibilidad que permite conservar CMYK sin perfil bajo el modo no estricto y advertir la suposición sobre el perfil de salida.

## JPEG: corrección de sintaxis tras CI — 16/12/2026

- La ejecución CI #49829561873 detectó un bloque DQT con una llave de cierre duplicada (TS1128) en la fuente TypeScript; se corrigió en el commit `55fcf14d` antes de continuar.
- La ejecución de ese SHA anterior falló durante la compilación en Node 18/20/22/24; los preflight dependientes se omitieron. La corrección todavía necesita una nueva ejecución completa para demostrar el PASS.

## JPEG: rechazo de scans truncados y códigos Huffman inválidos — 16/12/2026

- El lector de bits ya no sintetiza ceros al alcanzar un marcador o el final del archivo: rechaza scans que no contienen todos los bits necesarios.
- El decodificador rechaza códigos canónicos que no existen en la tabla Huffman y verifica que cada componente tenga su tabla de cuantización antes de iniciar el scan.
- Añadida una muestra JPEG mínima decodificable para comprobar el camino positivo, además de casos de entropía truncada y códigos Huffman inexistentes.

## JPEG: validación de cuantización, DRI y SOS — 16/12/2026

- El decodificador valida precisión/índice y longitud de tablas DQT, rechaza valores de cuantización cero y evita lecturas UInt16 fuera del segmento.
- El segmento DRI exige su longitud fija; SOS valida cantidad de componentes, selectores de tablas, duplicados y parámetros espectrales/secuenciales antes de decodificar.
- Añadidas regresiones para precisión DQT inválida, DQT truncada, cuantización cero, DRI truncado y SOS con número de componentes incoherente.
- Sincronizados TypeScript, ESM y CommonJS.

## JPEG: reserva del código de relleno Huffman — 16/12/2026

- Se rechazan también las tablas completas que asignarían el código de bits todos a uno, reservado por JPEG para el relleno del flujo de bits.
- Se añadieron regresiones para tablas completas y ausencia de la tabla requerida.

## JPEG: preflight defensivo de tablas Huffman — 16/12/2026

- El decodificador valida la estructura de cada segmento DHT antes de leer símbolos: selector de clase/índice, 16 recuentos, número de símbolos y límites exactos del segmento.
- Se rechazan tablas canónicas sobreasignadas, símbolos truncados y tablas requeridas ausentes con errores explícitos, evitando excepciones TypeError y lecturas fuera del segmento.
- Se añadieron regresiones para tablas sobreasignadas, truncadas e identificadores inválidos.
- Sincronizados TypeScript, ESM y CommonJS en `src/jpeg.ts`, `dist/jpeg.js` y `dist/cjs/jpeg.js`. La CI de esta tanda queda pendiente hasta completar build, matriz Node.js 18/20/22/24 y preflight PDF/A/PDF/X.

## ICC: bloques de curvas A/B/M compartidos según ICC.1 — 16/12/2026

- El parser de mAB/mBA ahora registra cada elemento de curva por separado y permite que A, B y M reutilicen exactamente el mismo bloque codificado, incluso cuando solo comparten algunas curvas.
- Se mantiene el rechazo de solapamientos parciales, así como de alias entre curvas y matriz/CLUT. La regla sigue el permiso explícito de ICC.1 para compartir elementos de curva.
- Regresión positiva para conjuntos A/B/M con rango compartido y negativa para matriz superpuesta.
- Sincronizados `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`; pruebas en `test/smoke.test.js`.
- La validación CI de esta última revisión sigue pendiente; no se reutiliza el PASS de una revisión anterior como evidencia para este cambio.

---

## ICC: soporte para bloques de curvas mAB/mBA compartidos — 16/12/2026

- Corregido un falso rechazo del parser: ICC.1 permite que los bloques de curvas A, B y M compartan exactamente el mismo rango codificado. El parser ahora acepta ese caso sin relajar el rechazo de solapamientos parciales ni de solapamientos con matriz/CLUT.
- Añadida regresión positiva para B/M compartiendo bloque y negativa para rangos parcialmente solapados.
- Código sincronizado en `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`; prueba en `test/smoke.test.js`.
- CI para esta tanda: pendiente de ejecución/resultado. No se declara validación normativa a partir de esta corrección aislada.

---

## JPEG: validación estricta de Adobe APP14 — 16/12/2026

- `jpegInfo()` ahora rechaza segmentos Adobe APP14 con longitud distinta de 14 bytes y marcadores Adobe APP14 duplicados. Evita interpretar el espacio de color con metadatos incompletos o contradictorios.
- Se añadieron regresiones para APP14 truncado y duplicado, manteniendo la cobertura de compatibilidad por número de componentes y orden de marcadores.
- Código: `src/jpeg.ts`; pruebas: `test/smoke.test.js`.
- Validación CI de esta tanda: pendiente. La última ejecución previa, #49809202783, aprobó Node.js 18/20/22/24, veraPDF PDF/A y preflight estructural/Kura PDF/X; callas quedó omitido por falta de CLI/licencia y runner.
- Esta corrección no sustituye pruebas con corpus JPEG de producción ni certifica por sí sola todos los perfiles PDF.

---

## ICC: validación de bits reservados de cabecera — 16/12/2026

- El parser ICC v2/v4 valida el campo de indicadores de cabecera (offset 44): solo admite los bits definidos de perfil incrustado e independiente; rechaza los bits reservados 2–31 antes de procesar la tabla de etiquetas.
- Pruebas positivas para las cuatro combinaciones válidas (0–3) y negativas para bits reservados bajos, altos y todos activados.
- Sincronizados `src/icc-profile.ts`, `dist/icc-profile.js` y `dist/cjs/icc-profile.js`; pruebas en `test/icc-pdfx-class.test.js`.
- CI [#49809202783](https://github.com/CMarcos12/desarrollo2/actions/runs/49809202783): 165/165 pruebas PASS en Node.js 18, 20 y 22 (0 fallos); Node.js 24 PASS. veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X-1a/X-3/X-4 y Kura PASS. callas SKIPPED por falta de CLI/licencia y runner habilitado.
- La comprobación valida el campo de flags de cabecera; no certifica por sí sola la conformidad completa de un perfil ICC ni la calidad colorimétrica.

---

## Verificación de muestras CMYK reales y cierre CI de JPEG — 16/12/2026

- Nueva prueba inspecciona el stream de imagen del PDF, descomprime sus muestras y compara los cuatro canales CMYK emitidos con el resultado de `ColorTransform` RGB→ICC CMYK. Comprueba valores de objeto, no solo la etiqueta ICCBased.
- La prueba de raster CMYK y las regresiones de identificadores SOF duplicados y Adobe APP14 (incluido APP14 posterior a SOF) se ejecutaron en Node.js 18/20/22/24: 164 pruebas aprobadas y cero fallos por versión.
- CI [#49807712164](https://github.com/CMarcos12/desarrollo2/actions/runs/49807712164): matriz Node PASS; veraPDF PDF/A-1b/2b/3b PASS; qpdf, preflight PDF/X-1a/X-3/X-4 y Kura PASS. callas SKIPPED por falta de CLI/licencia y runner habilitado.
- La prueba demuestra la conversión efectiva para el fixture de imagen utilizado; no constituye por sí sola una validación colorimétrica universal ni certificación de todos los perfiles ICC.

---

## JPEG: validación Adobe APP14 independiente del orden de marcadores — 16/12/2026

- La compatibilidad de la transformación Adobe APP14 se comprueba después de recorrer todos los marcadores previos al primer SOS, por lo que también se valida si APP14 aparece después del SOF.
- Regresión añadida que reordena APP14 detrás de SOF y comprueba el rechazo del perfil YCCK/RGB incompatible.
- Fuente y distribuciones ESM/CommonJS sincronizadas en `src/jpeg.ts`, `dist/jpeg.js` y `dist/cjs/jpeg.js`; regresión en `test/smoke.test.js`.
- La validación previa del mismo bloque de código (incluida la validación de APP14, sin el caso de orden SOF→APP14) pasó Node.js 18/20/22/24 con 163 pruebas y cero fallos, además de veraPDF PDF/A-1b/2b/3b y preflight PDF/X: run [#49806754074](https://github.com/CMarcos12/desarrollo2/actions/runs/49806754074). callas SKIPPED por falta de licencia/CLI y runner habilitado.
- La regresión adicional de orden de marcadores y la inspección de muestras CMYK reales quedaron aprobadas en CI [#49807712164](https://github.com/CMarcos12/desarrollo2/actions/runs/49807712164): Node.js 18/20/22/24 (164 pruebas por versión), veraPDF PDF/A-1b/2b/3b y preflight PDF/X/Kura PASS. callas SKIPPED por falta de licencia/CLI y runner habilitado.

---

## JPEG: validación de identidad de componentes y Adobe APP14 — 16/12/2026

- `jpegInfo()` rechaza identificadores de componente SOF duplicados antes de que el decodificador asocie los componentes a los scans.
- Se valida el campo de transformación Adobe APP14: solo se admiten valores definidos y combinaciones compatibles con 1, 3 o 4 componentes (RGB/YCbCr y CMYK/YCCK).
- Regresiones negativas para IDs duplicados, APP14 con transformaciones incompatibles y códigos de transformación fuera de rango; se conservan casos positivos RGB/YCbCr y CMYK/YCCK.
- Fuente y distribuciones ESM/CommonJS sincronizadas en `src/jpeg.ts`, `dist/jpeg.js` y `dist/cjs/jpeg.js`; pruebas en `test/smoke.test.js`.
- La tanda anterior (HEAD `c185c91b80961a039c0653e19cb1c02f2503d474`) pasó Node.js 18/20/22/24 (162 pruebas por versión), veraPDF PDF/A-1b/2b/3b, preflight PDF/X y Kura: run [#49806539300](https://github.com/CMarcos12/desarrollo2/actions/runs/49806539300).
- La revisión actual que incluye Adobe APP14 quedó pendiente de aprobación de ejecución en GitHub Actions (`action_required`, run [#49806807674](https://github.com/CMarcos12/desarrollo2/actions/runs/49806807674)); no se declara validada por CI esta última modificación. callas continúa bloqueado por licencia/CLI y runner habilitado.

---

## JPEG: rechazo temprano de cabeceras con componentes/muestreo no admitidos — 16/12/2026

- `jpegInfo()` ahora rechaza recuentos de componentes distintos de 1, 3 o 4 antes de que `decodeJpeg()` reserve los planos de coeficientes.
- Se valida además el límite JPEG de 10 bloques de datos por MCU; las cabeceras con factores de muestreo abusivos se rechazan antes de las asignaciones grandes.
- Regresiones para 2, 5, 16 y 255 componentes, y para una MCU con 64 bloques solicitados.
- CI [#49805365445](https://github.com/CMarcos12/desarrollo2/actions/runs/49805365445): Node.js 18/20/22/24 PASS (162 pruebas, 0 fallos por versión); qpdf, preflight estructural PDF/X-1a/X-3/X-4, Kura 1.4.1 y veraPDF PDF/A-1b/2b/3b PASS. callas SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. No se afirma certificación ISO 15930.
- Distribución ESM/CommonJS actualizada en `fc2a6a80c288f2feeadc0054cc6a32eda2eb1d19`.

---

## CMYK: informar el fallback de grises RGB — 16/12/2026

- Corregido un caso en `PdfDocument.cmykOf()`: los colores RGB neutros que usaban la optimización directa a tinta K no activaban el indicador de conversión aproximada cuando la gestión ICC estaba desactivada o no disponible.
- El preflight ahora informa también ese camino sin gestión ICC; los valores K generados se mantienen sin cambios.
- Regresión añadida para un vector neutro `#808080` con perfil de destino presente y `colorManagement: false`, además del caso cromático existente.
- Validación CI: run [#49802456995](https://github.com/CMarcos12/desarrollo2/actions/runs/49802456995) completado con éxito: Node.js 18/20/22/24 PASS (161 pruebas, 0 fallos por versión); qpdf, preflight estructural PDF/X-1a/X-3/X-4 y Kura 1.4.1 PASS; veraPDF PDF/A-1b/2b/3b PASS. callas SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted. La distribución ESM/CommonJS se regeneró en `877c3ce924a577dc67df5ab943a8c5cf63197206`; no se afirma certificación ISO 15930.

---

## Identidad ICC y gestión de color RGB — 2026-12-16

- La identificación sRGB compara el perfil ICC completo con el perfil canónico, en lugar de confiar en su etiqueta descriptiva.
- Se añadió una prueba con perfil no sRGB que declara una descripción sRGB engañosa; la conversión ICC ya no se omite.
- CI #49795073698: 158 pruebas aprobadas en Node.js 18/20/22/24; preflight estructural PDF/X, qpdf, Kura 1.4.1 y veraPDF PASS. callas se omitió por falta de CLI/licencia/perfiles KFPX/runner; no se declara certificación ISO 15930.
- Distribución ESM/CommonJS actualizada en e8f72347b22413a7a106d4c556c400e2f2b91375.

## Integridad de color y atributos XML — 2026-12-16

- Los objetos spotColor() y deviceNColor() son profundamente inmutables y no conservan referencias a las estructuras suministradas por el llamador.
- toRgb() devuelve una tupla independiente; DeviceN rechaza arrays dispersos de nombres de colorante.
- parseXml() crea diccionarios de atributos sin prototipo para impedir colisiones con nombres especiales de JavaScript.
- CI #49794427810: 157 pruebas aprobadas en Node.js 18/20/22/24; preflight estructural PDF/X, qpdf, Kura 1.4.1 y veraPDF PASS. callas se omitió por falta de CLI/licencia/perfiles KFPX/runner; no se declara certificación ISO 15930.
- Distribución ESM/CommonJS actualizada en 73e75d909c6a9f649f338ef18d0d487d0b3392fa.

## Integridad de API de fuentes y perfiles ICC — 2026-12-16

- TtfFont.data, table() y tables ya no exponen el buffer, las tablas ni el directorio interno mutable: entregan copias defensivas.
- Las opciones colorManagement.cmykProfile y rgbProfile se copian antes del análisis ICC y la creación de transformaciones.
- Se agregaron pruebas para mutaciones del archivo fuente, de la API pública de fuentes y de perfiles ICC después de crear el documento.
- CI #49792695078: suite de 155 pruebas aprobada en Node.js 18/20/22/24; preflight estructural PDF/X, qpdf, Kura 1.4.1 y veraPDF PASS. callas se omitió por falta de CLI/licencia/perfiles KFPX/runner; no se declara certificación ISO 15930.
- Distribución ESM/CommonJS actualizada en 6417b0533213f9d3e1e4c085fbd0b24e0717a865.

## Integridad de datos de entrada y perfiles ICC — 2026-12-16

- PdfWriter.set() copia los buffers de objetos para evitar cambios externos posteriores a su registro.
- ZipReader crea una instantánea privada del archivo ZIP antes de validar y leer sus registros.
- TtfFont copia el archivo de fuente TrueType para que las lecturas diferidas y la incrustación no dependan del buffer mutable del llamador.
- PdfDocument conserva una copia del ICC CMYK y la reutiliza al generar el OutputIntent PDF/X, manteniendo el perfil incrustado idéntico al que se validó y utilizó para convertir los colores.
- CI #49791360339: 154/154 pruebas en Node.js 18/20/22/24; preflight estructural PDF/X, qpdf, Kura 1.4.1 y veraPDF PASS. callas se omitió por falta de CLI/licencia/perfiles KFPX/runner; no se declara certificación ISO 15930.

## Escritor PDF: validación de referencias del trailer — 2026-12-16

- PdfWriter.build() rechaza referencias /Root y /Info no enteras, fuera del rango reservado o que apunten a objetos sin definir.
- El identificador /ID exige un Buffer de 16 bytes; evita construir trailers con identificadores truncados o de tipo incorrecto.
- La regresión se corrigió en src/pdf.ts (commit 7e2e8b1e4781008a4abcad5c03015dab1d39b336) y la distribución ESM/CommonJS fue regenerada por el workflow (commit 361f6322874d27e061950950fc2a4b079a19821b).
- CI #49789644327: 151/151 pruebas en Node.js 18/20/22/24; preflight estructural PDF/X, qpdf, Kura 1.4.1 y veraPDF PASS. callas se omitió por falta de CLI/licencia/perfiles KFPX/runner. No se declara certificación ISO 15930.

## Verificación integral CI — 2026-12-16

- HEAD verificado: `81e0704f6957e0a5d9c2cdcc7d482a0078e9ffff`; ejecución GitHub Actions `49785771282`.
- Node.js 18, 20, 22 y 24: 148/148 pruebas aprobadas en cada entorno (592 ejecuciones aprobadas, cero fallos).
- PDF/A-1b, PDF/A-2b y PDF/A-3b: job de veraPDF completado correctamente.
- PDF/X-1a:2003, PDF/X-3:2003 y PDF/X-4: qpdf, preflight estructural y contraste Kura completados correctamente.
- callas pdfToolbox: omitido; faltan CLI, licencia, perfiles KFPX y runner configurado. No se declara certificación ISO 15930.
- Artefactos de CI: `pdfa-verapdf-fixtures` y `pdfx-structural-fixtures`.
- La corrección PNG tRNS y la normalización XMP UTC están incluidas en esta punta y pasaron la matriz automatizada.

## PNG: validación del rango de transparencia tRNS — 2026-12-16

- Se rechazan claves de transparencia grayscale/RGB cuyos valores de 16 bits exceden la profundidad declarada en IHDR. Para profundidades inferiores a 16 bits, esos valores son imposibles y no deben aceptarse como claves que nunca coincidirán con un píxel.
- Se añadieron regresiones para muestras fuera de rango en 1 y 8 bits, RGB de 8 bits y un caso válido de 8 bits.
- Código: `8b5cecde429d06d2bae4a2ca306a15e9f4a6397c`; pruebas: `b51f1d371e0f78375e6b26ce6f6611206c43c853` (incluye profundidades de 1, 2, 4 y 8 bits).
- Validación integral confirmada en CI #49785771282: matriz Node.js 18/20/22/24, veraPDF, qpdf, preflight PDF/X estructural y Kura aprobados. callas permanece omitido por falta de configuración licenciada.

## Corrección de serialización XMP UTC — 2026-12-16

- Se normaliza la fecha UTC de XMP a la representación ISO 8601 terminada en `Z`, eliminando únicamente los milisegundos, para mantener la salida canónica y satisfacer el contrato de metadatos probado.
- La CI #49783846367 detectó la regresión: 146/147 pruebas aprobadas en cada versión Node.js; el único fallo era la expectativa de `Z` frente al `+00:00` emitido.
- Implementación: `a1160bff11d53b0d0599aada31b3c3eca666d570`.
- La nueva matriz Node.js 18/20/22/24 y los preflight externos deben completarse antes de marcar la corrección como validada.

## Metadatos PDF: fecha de creación inmutable — 2026-12-16

- `PdfDocument` copia la fecha recibida en `DocumentOptions.date` en vez de conservar el objeto `Date` mutable del llamador.
- La serialización mantiene coherentes las fechas de XMP, Info y los archivos asociados aunque el código consumidor modifique posteriormente la fecha original.
- Se añadió una regresión PDF/A-2 que modifica el objeto `Date` después de construir el documento y comprueba que CreationDate y XMP conservan el instante inicial.
- Implementación: `6100bdfdba2aaf145925fcac3e60682ee87d6216`; prueba: `50fe332fbb414d73f6e94d6b4d8c2b42915d4630`.
- CI pendiente para el nuevo HEAD.

## ICC: aislamiento del perfil frente a mutaciones externas — 2026-12-16

- `IccProfile` conserva una copia privada de los bytes recibidos al analizar un perfil y expone `buf` mediante un getter que devuelve otra copia defensiva. Ni la mutación del `Buffer` original ni la del valor devuelto por el getter puede alterar las tablas LUT que se decodifican de forma diferida.
- Se añadió una regresión que modifica todo el buffer de entrada tras crear el objeto y confirma que el preflight del perfil de salida y la transformación siguen funcionando.
- Implementación inicial: `b979e06aa82d0d3a4f37bee110656997ed4d642b`; encapsulación y getter defensivo: `5596e205004976a321f31f4d64928e9853b4d64e`; prueba: `c0e1a804a5610ed7a2f5285e2d3ffb0238297ea0`.
- La CI debe verificarse sobre el nuevo HEAD antes de considerar aprobada esta corrección.

## ICC: continuidad monótona en curvas paramétricas — 2026-12-16

- Las curvas paramétricas ICC de tipo 3/4 ahora validan explícitamente el salto entre el tramo lineal inferior y el tramo de potencia en el umbral `d`.
- Se rechaza una discontinuidad descendente que puede quedar oculta entre puntos de la validación de muestreo uniforme, incluso cuando ambos tramos son individualmente crecientes.
- Se añadieron regresiones para ambos tipos de curva con un umbral no alineado con la rejilla de muestreo.
- La CI se debe verificar sobre el nuevo HEAD; esta mejora todavía no se declara aprobada.

## ICC: validación monótona de tablas LUT mft1/mft2 — 2026-12-16

- Las curvas de entrada y salida de LUT `mft1`/`mft2` se validan muestra por muestra antes de crear las funciones de interpolación.
- Se rechazan curvas decrecientes que podían aceptarse silenciosamente y producir conversiones ambiguas o no invertibles.
- Se añadieron regresiones para tablas de entrada y de salida malformadas dentro de un perfil ICC CMYK sintético.
- CI del HEAD resultante pendiente; no se marca como aprobado hasta comprobar la matriz y los preflight.

## ICC: interpolación CLUT reentrante y rejillas densas — 2026-12-16

- Se elimina la mutación temporal de la rejilla del objeto durante la interpolación tetraédrica de cuatro dimensiones; las dimensiones se pasan explícitamente al interpolador auxiliar.
- El constructor copia primero los datos antes de validarlos y rechaza arrays de rejilla dispersos, cuyos huecos podían pasar inadvertidos con métodos como `some` y `reduce`.
- Se añadieron regresiones para rejillas dispersas y para interpolación 4D repetida, comprobando que las dimensiones originales permanecen intactas.
- CI de este HEAD pendiente de ejecución y verificación; no se declara aún aprobado.

## ICC: aislamiento y validación de buffers CLUT — 2026-12-16

- La evaluación pública de CLUT también valida ahora la cantidad exacta de componentes de entrada, su finitud y la capacidad/tipo del buffer de salida antes de modificarlo; se añadieron regresiones que confirman que una entrada inválida no altera la salida.

- El constructor de `Clut` copia las dimensiones y las muestras después de validarlas; modificaciones posteriores de los arrays originales ya no pueden alterar silenciosamente una transformación ICC existente.
- Se añadió una regresión que muta ambos buffers originales y comprueba que la interpolación conserva el resultado validado.
- La CI de este cambio todavía debe ejecutarse; no se marca como aprobado hasta verificar el nuevo HEAD.

## PDF/X: validación de grupos anidados en XObjects y patrones — 2026-12-16

- Los recursos /Group de Form XObjects y patrones se validan como diccionarios PDF de transparencia; arrays, escalares, cadenas y diccionarios sin /S /Transparency se rechazan.
- Se mantiene la regla de perfil: los grupos de transparencia solo se aceptan en PDF/X-4; X-1a y X-3 los rechazan.
- Se agregaron negativos para grupos malformados en XObjects y patrones.
- Run [#49747646940](https://github.com/CMarcos12/desarrollo2/actions/runs/49747646940), commit efc6cf39b076b68e3ac72edff87814519cec3208: Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/X-3/X-4 PASS; Kura 1.4.1 PASS; veraPDF PASS. callas sigue omitido por falta de CLI/licencia/perfiles KFPX y runner self-hosted. No se declara certificación ISO 15930.

## PDF/X: validación de grupos de transparencia y apariencias de anotación — 2026-12-16

- /Group de página, cuando existe, debe resolver a un diccionario PDF con /S /Transparency; PDF/X-1a y PDF/X-3 rechazan el grupo y PDF/X-4 lo admite.
- Los diccionarios /Group de las apariencias de anotación también se validan y deben declarar /S /Transparency.
- /AP de anotación debe ser un diccionario PDF, no un array, escalar o cadena.
- Se añadieron controles negativos para /Group de página malformados y /AP no diccionario.
- Run [#49747203639](https://github.com/CMarcos12/desarrollo2/actions/runs/49747203639), commit 39d97adfba714aea8fbdfcc30d9bf5c2bbc5a835: Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/X-3/X-4 PASS; Kura 1.4.1 PASS; veraPDF PASS. callas continúa omitido por falta de CLI/licencia/perfiles KFPX y runner self-hosted. No se declara certificación ISO 15930.

## PDF/X: validación estricta de diccionarios raíz y recorridos de recursos — 2026-12-16

- El preflight exige que Catalog, Info cuando está presente/obligatorio, OutputIntent y el diccionario del perfil ICC sean diccionarios PDF reales, no arrays u otros valores.
- Los recorridos de recursos de color, Form XObjects, imágenes y transparencia ahora rechazan /Resources malformados en vez de terminar la inspección silenciosamente.
- Las apariencias de anotación también validan el tipo de su diccionario /Resources antes de recorrer transparencia.
- Se añadieron pruebas negativas por perfil para diccionarios raíz malformados y pruebas sintéticas para los cuatro recorridos de recursos.
- Se corrigió el control negativo de /Info para respetar que PDF/X-4 permite omitir el diccionario, pero no acepta uno presente e ilegible.
- Run [#49746699384](https://github.com/CMarcos12/desarrollo2/actions/runs/49746699384), commit 3f078b055194f6fa938172f3ac3dc934cd7284d9: matriz Node.js 18/20/22/24 PASS; preflight estructural PDF/X y Kura 1.4.1 PASS. veraPDF continúa ejecutándose al redactar esta nota. callas sigue omitido por falta de CLI licenciado, perfiles KFPX y runner propio. No se declara certificación ISO 15930.

## PDF/X: validación de recursos anidados y ExtGState — 2026-12-16

- Se exige que /Resources anidados en Form XObjects y patrones sean diccionarios PDF válidos; los valores escalares no pueden interrumpir el recorrido de color y transparencia.
- El recorrido ICC/color ahora valida también el diccionario /ExtGState y cada estado nombrado, además de sus parámetros.
- Se añaden casos negativos para Resources anidados y estados gráficos malformados.
- CI #49744648872: Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 positivos/negativos PASS; veraPDF PASS. callas continúa pendiente de configuración externa.

## PDF/X: validación estricta de diccionarios de recursos gráficos — 2026-12-16

- Los diccionarios de recursos /ColorSpace, /XObject y /Pattern deben ser diccionarios PDF válidos; sus entradas XObject/Pattern deben resolver a diccionarios o streams PDF.
- Se rechazan recursos raíz de tipo array/escalar y entradas gráficas que antes podían omitirse silenciosamente.
- Se aplican controles en recursos de página, formularios, patrones, apariencias y objetos de imagen; se añaden casos negativos para cada clase de recurso.
- CI #49744211509: Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 positivos y negativos PASS en los tres perfiles; veraPDF PASS. callas sigue pendiente de licencia/runner/perfiles.

## PDF/X: rechazo de recursos ExtGState malformados — 2026-12-16

- El preflight ya no omite silenciosamente /ExtGState cuando el recurso no es un diccionario PDF o cuando una entrada individual no resuelve a un diccionario.
- Se mantienen los controles de tipos booleanos /OP y /op y del entero /OPM (0 o 1); se añaden casos negativos para recursos raíz y entradas ExtGState malformados.
- CI #49743660773: Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 aceptó los tres positivos (cero hallazgos) y rechazó los tres negativos (un hallazgo cada uno); veraPDF PASS. callas continúa pendiente de configuración/licencia.

## PDF/X: preflight de transparencias en apariencias de anotación — 2026-12-16

- El recorrido de transparencias ahora inspecciona también los streams de apariencia /AP de anotaciones, incluidas apariencias normales, rollover y down.
- PDF/X-1a y PDF/X-3 rechazan grupos de transparencia, soft masks y alpha no opaco ocultos dentro de apariencias, que no forman parte de los recursos de página habituales.
- PDF/X-4 conserva la aceptación de transparencias en apariencias.
- Se añaden regresiones positivas y negativas para los tres perfiles. Es una comprobación estructural complementaria; no sustituye la validación normativa independiente.

## PDF/X: corregir identificación XMP e Info por edición — 2026-12-16

- PDF/X-1a:2003 y PDF/X-3:2003 usan el esquema XMP Adobe `pdfx`; PDF/X-4 conserva el esquema `pdfxid` de ISO 15930-7.
- Se elimina `GTS_PDFXConformance` de los perfiles soportados; se mantiene `/GTS_PDFXVersion` en Info para X-1a/X-3 y se permite que PDF/X-4 no tenga diccionario Info.
- El preflight añade regresiones para namespaces cruzados, `GTS_PDFXConformance` heredado y PDF/X-4 sin Info.

## PDF/X: aislar regresión de DeviceN /Process — 2026-12-16

- El caso negativo de `/Process /Components` usa ahora nombres ya declarados en DeviceN y una cantidad incompatible con `/Process /ColorSpace`, para comprobar específicamente la aridad.
- Se conserva un caso negativo separado para colorantes de proceso ausentes de la lista DeviceN; el fallo de la suite anterior provenía de que el caso de aridad activaba primero esa validación distinta.

## PDF/X: coherencia del nombre Separation en DeviceN — 2026-12-15

- Se verifica que la clave de cada entrada DeviceN `/Colorants` coincida con el nombre del espacio `/Separation` correspondiente.
- Se añade un fixture negativo para detectar alias de colorante inconsistentes.

## PDF/X: validación DeviceN MixingHints — 2026-12-15

- Se incorporan controles para `/MixingHints /PrintingOrder`, `/Solidities` y `/DotGain`.
- Se comprueban nombres de colorante declarados, unicidad, rangos de solidez y aridad de las funciones de ganancia de punto.
- Se agregan fixtures positivos y negativos para atributos MixingHints.

## PDF/X: consistencia de atributos DeviceN — 2026-12-15

- Se valida la correspondencia entre `/Colorants` y los nombres declarados por DeviceN.
- Se valida `/Process /Components` contra la lista DeviceN y la dimensión de `/Process /ColorSpace`.
- Se agregan casos positivos y negativos para diccionarios de atributos incompletos o inconsistentes.

## PDF/X: resolución de nombres /CS en grupos de transparencia — 2026-12-15

- Los nombres simbólicos de espacio de mezcla `/CS` ahora se resuelven contra el diccionario de recursos `/ColorSpace` antes de validar su compatibilidad.
- Se agregan controles negativos para aliases DeviceRGB en Form XObjects, patrones y soft masks, además de nombres de mezcla sin resolver.

## PDF/X-4: validar espacios de mezcla en grupos de transparencia — 2026-12-15

- Se inspecciona el `/CS` de grupos de transparencia asociados a Form XObjects, patrones y grupos de soft mask.
- Se agregan regresiones para rechazar DeviceRGB como espacio de mezcla cuando el OutputIntent de los perfiles generados es CMYK y aceptar DeviceCMYK.
- La comprobación se integra en el recorrido de recursos y reutiliza la validación ICCBased, sin confundirla con la mera presencia de un OutputIntent.

## PDF/X: resolución de aliases ICCBased /Alternate — 2026-12-15

- Los nombres no estándar de `/Alternate` se resuelven en el diccionario de recursos `/ColorSpace`, incluyendo recursos heredados de página o Form XObject.
- Se evita rechazar falsamente perfiles válidos con aliases de color definidos en recursos y se detectan referencias inexistentes.

## PDF/X: completar metadatos y rangos de ICCBased — 2026-12-15

- Si el perfil ICCBased declara `/Metadata`, se exige un stream indirecto con `/Type /Metadata` y `/Subtype /XML`.
- Se agregan regresiones negativas para rangos incompletos o invertidos, fecha ICC fuera de calendario e iluminante PCS distinto de D50.

## PDF/X: completar reglas ICCBased de PDF 32000-1 — 2026-12-15

- Se admiten perfiles ICCBased Lab de tres componentes y se validan las clases permitidas por la tabla 68: `scnr`, `mntr`, `prtr` y `spac`.
- Se validan fecha/hora de cabecera ICC, PCS D50 y el número de componentes del `/Alternate`.
- Se amplían las pruebas con perfiles Gray, RGB, CMYK y Lab, clase prohibida y alternativo incompatible.

## PDF/X-3 y PDF/X-4: integridad de perfiles ICCBased — 2026-12-15

- Los espacios ICCBased ahora requieren un stream indirecto real, con `/N` entero 1, 3 o 4 y firma ICC `GRAY`, `RGB ` o `CMYK` coincidente.
- Se comprueban cabecera `acsp`, versión ICC v2/v4, PCS XYZ/Lab, flags reservados, rendering intent, `/Range` y tabla de tags con offsets, alineación y solapamientos.
- Se agregan fixtures sintéticos positivos y negativos para los tres perfiles; PDF/X-1a conserva el rechazo completo de ICCBased.
- El análisis valida estructura ICC, no la calidad colorimétrica ni la conformidad PDF/X independiente.

## PDF/X: validación semántica de fechas del diccionario Info — 2026-12-15

- `/CreationDate` y `/ModDate` ya no se aceptan solo por ser cadenas no vacías: deben cumplir la sintaxis de fecha PDF `D:YYYY...`.
- Se validan meses, días según calendario gregoriano (incluidos años bisiestos), horas, minutos, segundos y offsets horarios.
- Se agregan regresiones positivas y negativas compartidas por PDF/X-1a, PDF/X-3 y PDF/X-4.

## PDF/X-3 y PDF/X-4: controles positivos ICCBased — 2026-12-15

- Se amplió la matriz de pruebas para confirmar que ICCBased Gray (`/N 1`) y CMYK (`/N 4`) válidos siguen admitidos en PDF/X-3 y PDF/X-4.
- Se mantienen los casos negativos para valores `/N` no enteros, fuera del conjunto permitido o expresados como cadenas.
- PDF/X-1a conserva el rechazo de cualquier ICCBased, por tratarse de un espacio de color independiente del dispositivo.

## PDF/X-3 y PDF/X-4: tipado estricto de ICCBased /N — 2026-12-15

- El número de componentes `/N` de un perfil ICCBased en recursos de página debe ser un entero PDF real (1, 3 o 4); ya no se aceptan cadenas numéricas ni valores fraccionarios/cero por coerción.
- Se añadieron controles negativos para `/N "3"`, `/N 3.5` y `/N 0` en PDF/X-3 y PDF/X-4.
- PDF/X-1a sigue rechazando el espacio ICCBased por completo, independientemente de `/N`.

## PDF/X-1a: cerrar espacios de color independientes del dispositivo — 2026-12-15

- El preflight de recursos de color rechaza ahora `CalGray`, `CalRGB`, `Lab` e `ICCBased` en PDF/X-1a, en lugar de limitar la regla ICCBased a perfiles RGB de tres componentes.
- Se añadieron controles negativos para ICCBased Gray (`/N 1`), RGB (`/N 3`) y CMYK (`/N 4`), además de CalGray.
- PDF/X-3 y PDF/X-4 conservan la admisión de espacios de color ICCBased con recuentos de componentes válidos.
- La regla se aplica a los recursos de página y a los recursos anidados inspeccionados por el preflight; la ejecución CI está pendiente.

## PDF/X: validar bits reservados de cabecera ICC — 2026-12-15

- El preflight del perfil ICC de salida ahora comprueba que los bits reservados de `profileFlags` sean cero; sólo se admiten los indicadores ICC definidos para perfil incrustado y uso independiente.
- Se añadieron controles negativos para bits reservados bajos y altos, aplicables al preflight compartido por PDF/X-1a, PDF/X-3 y PDF/X-4.
- Se simplificó la validación del rendering intent al intervalo entero permitido 0–3.
- Esta comprobación estructural complementa, pero no sustituye, la validación normativa independiente de PDF/X.

## PDF/X: verificación ejecutable de tint transforms DeviceN — 2026-12-15

- La CI detectó que una aserción antigua esperaba `12 4 roll`, aunque el generador emite cuatro rotaciones `n+1 1 roll` válidas para preservar los tintes originales entre los cuatro componentes CMYK.
- Se conserva el operador PostScript correcto: `n+1 1 roll` mueve cada resultado calculado al inicio del bloque, dejando los `n) tintes disponibles para el siguiente componente.
- La regresión ahora interpreta el programa FunctionType 4 realmente incrustado (copy, mul, exch, add, roll y pop), comprueba que deja exactamente cuatro salidas y compara numéricamente cada componente con la suma de tintes por alternativo CMYK, aplicando el recorte definido por `/Range [0 1 ...]`.
- La ejecución completa de CI sobre esta corrección está pendiente; no se declara certificación PDF/X.

## PDF/X: endurecer el análisis de versiones PDF — 2026-12-15

- Se conserva la comprobación de la cabecera binaria `%PDF-x.y` contra la versión exacta requerida por cada perfil.
- Se endurece el análisis de la posible sobrescritura `/Version` del Catalog: sintaxis de minor version de un dígito y comparación numérica por componentes, evitando aceptar notaciones ambiguas como `/1.04`.
- Se añade un control negativo específico para una minor version de varios dígitos. La ejecución de CI de este ajuste queda pendiente.

## PDF/X: extracción completa de caras TTC con no-subsetting — 2026-12-15

- Las fuentes TTC con `OS/2 fsType 0x0100` ya no se rechazan: se reconstruye una cara SFNT autónoma con todas sus tablas y glifos, recalculando checksums y `checkSumAdjustment`.
- Se omite únicamente `DSIG`, cuya firma deja de ser válida al reconstruir el contenedor. La fuente completa conserva GID originales y no genera `CIDSet` de subset.
- Se añade un fixture TTC sintético y una prueba que vuelve a parsear el SFNT extraído, verifica el checksum global y comprueba los bytes incrustados en FontFile2.

## PDF/X: fixtures negativos validados por Kura — 2026-12-15

- Se generan fixtures negativos sintácticamente válidos para PDF/X-1a, PDF/X-3 y PDF/X-4, eliminando la clave obligatoria `/OutputIntents` del Catalog mediante una sustitución de igual longitud que conserva los offsets de xref.
- qpdf comprueba la sintaxis de los seis fixtures; el preflight estructural propio se limita a los tres positivos y continúa ejecutando sus controles negativos internos.
- Kura 1.4.1 acepta los tres fixtures válidos con cero hallazgos y rechaza los tres negativos con un hallazgo cada uno. El runner conserva informes JSON y stderr por perfil/caso.
- CI #49619052234: Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura positivos y negativos PASS; veraPDF PDF/A-1b/2b/3b PASS. callas sigue omitido por falta de licencia/perfiles KFPX; no se declara certificación normativa PDF/X.

## PDF/X: configuración exacta del preflight callas — 2026-12-15

- Documentados el runner requerido (`self-hosted, linux, x64`), la activación de licencia y las cuatro variables de repositorio `PDFTOOLBOX_CLI`, `PDFX_1A_PROFILE`, `PDFX_3_PROFILE` y `PDFX_4_PROFILE`.
- El job usa análisis sin fixups; acepta códigos 0/1 y rechaza advertencias/errores (2/3). Si faltan variables, queda skipped y no se afirma validación normativa independiente.

## PDF/X: DeviceN /Colorants y preflight de FunctionType 4 — 2026-12-15

- La generación DeviceN incorpora un diccionario `/Colorants` con las definiciones `/Separation` individuales, referencias indirectas y alternativos CMYK correspondientes a cada tinta.
- El preflight resuelve y valida los espacios Separation referenciados desde `/Colorants`; se conserva la compatibilidad PDF 1.4 al no introducir el atributo `/Subtype` de PDF 1.6.
- Se corrige el análisis de FunctionType 4: se desenvuelve y analiza el cuerpo del procedimiento PDF delimitado por llaves, comprobando la profundidad de pila y la dimensión de salida.
- CI #49617525081: Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/3/4 PASS; Kura 1.4.1 PASS en X-1a/X-3/X-4 con cero hallazgos; veraPDF PDF/A-1b/2b/3b PASS. La validación normativa independiente PDF/X con callas sigue pendiente de licencia y perfiles KFPX.

## PDF/X: tintas multicanal DeviceN — 2026-12-15

- Se incorpora `deviceNColor()` para preservar dos a ocho colorantes independientes en un espacio PDF `/DeviceN`.
- Se genera una función de tinta Type 4 con alternativo CMYK aditivo, con clipping al rango [0,1], se conservan las coberturas individuales y se admite sobreimpresión.
- Fixtures de PDF/X-1a, PDF/X-3 y PDF/X-4 incluyen Separation y DeviceN; el preflight verifica los operadores y las funciones de tinta.

## PDF/X: tintas planas Separation — 2026-12-15

- Se incorpora `spotColor()` para emitir tintas planas PDF `/Separation` con función Type 2 y alternativo DeviceCMYK.
- Se registran los color spaces en recursos de página, se conservan tintes y se permite sobreimpresión por objeto.
- El preflight report cuenta operadores `scn/SCN`; fixtures PDF/X-1a, X-3 y X-4 incluyen un colorante PANTONE de prueba y verifican su estructura.

## PDF/X: licencias de incrustación de fuentes — 2026-12-15

- Se respeta `OS/2 fsType`: no se crean subconjuntos cuando está activo `0x0100`; se incrusta el programa TrueType completo y se preservan los GID en `CIDToGIDMap`.
- Se rechazan las fuentes con incrustación restringida (`0x0002`) y bitmap-only (`0x0200`) con errores accionables.
- `/CIDSet` solo se emite para fuentes realmente subsetted y cuando corresponde; se agregan pruebas que comparan byte a byte el programa completo incrustado.
- Las caras TTC con no-subsetting se rechazan explícitamente hasta implementar extracción completa de una cara a SFNT.

## PDF/X: clase de representación XMP — 2026-12-15

- Se añade `xmpMM:RenditionClass=default` a la metadata PDF/X y se valida su presencia única y valor no vacío.

## PDF/X: identidad XMP completa — 2026-12-15

- Se añaden `xmpMM:InstanceID` UUID y `xmpMM:VersionID` además de `xmpMM:DocumentID`; el ID del trailer usa el InstanceID.
- El preflight y los fixtures verifican los tres campos y controles negativos para ausencia y formato inválido.

## CI: aislamiento de repositorios APT opcionales — 2026-12-15

- Los jobs que instalan fuentes y qpdf eliminan del runner únicamente los archivos de origen APT que apunten a `packages.microsoft.com` antes de actualizar índices. Ese repositorio ajeno al build devolvió HTTP 403 y provocó fallos de infraestructura en la matriz Node 20; las dependencias necesarias se obtienen de Ubuntu.

## PDF/X: identificador XMP del documento — 2026-12-15

- Se incorpora `xmpMM:DocumentID` UUID en XMP PDF/X, generado una sola vez y compartido con el identificador de archivo del trailer.
- El preflight verifica presencia única y formato UUID; los fixtures incluyen controles negativos para valor ausente y formato inválido.

## PDF/X: sincronización de `pdf:Trapped` — 2026-12-15

- Se añade `pdf:Trapped` al paquete XMP PDF/X y se mantiene sincronizado con `/Trapped` del diccionario Info.
- El preflight valida presencia única, valor booleano permitido y coherencia XMP/Info; los fixtures prueban el valor esperado.
- Corrección del último hallazgo Kura en PDF/X-4; X1a y X3 ya habían pasado el contraste externo.

## PDF/X: fuentes CID y Kura — 2026-12-15

- Se deja de emitir `/CIDSet` opcional en los perfiles PDF/X: ISO 15930 exige fuentes incrustadas, pero no convierte `/CIDSet` en requisito PDF/X. Se conserva su emisión para PDF/A-1, donde sí es obligatorio.
- Los fixtures PDF/X ahora comprueban que no se declara ese mapa opcional; los flujos de fuente, CIDToGIDMap, anchos y ToUnicode siguen sujetos a preflight.
- El job de contraste Kura usa Node.js 22, que satisface su requisito `engines.node >=22`.

## PDF/X: contraste externo de fixtures con Kura — 2026-12-15

- La CI instala Kura 1.4.1 únicamente en el runner y ejecuta `--check` sobre PDF/X-1a, PDF/X-3 y PDF/X-4, conservando los informes JSON como artefactos.
- El job exige cero hallazgos y `compliant: true`; utiliza Node.js 22, compatible con el requisito de ejecución de Kura.
- Kura es un contraste de segunda implementación, no certificación independiente: su propia documentación indica que el modo check no sustituye un validador independiente. callas pdfToolbox continúa como validación normativa independiente pendiente de licencia, runner y perfiles KFPX.
- Kura no se agrega a las dependencias ni al paquete distribuido de MiConversorPDF; se instala de forma efímera en GitHub Actions.

## PDF/X: ajustar restricciones de soft-mask image a PDF 32000-1 — 2026-12-15

- Una imagen `/SMask` requiere `/DeviceGray`, `/BitsPerComponent` válido y no puede contener `ImageMask`, `Mask` ni otro `SMask`.
- Las dimensiones de la máscara pueden diferir de las de la imagen padre cuando no existe `/Matte`; con `/Matte`, deben coincidir.
- `/Matte` se valida como una matriz numérica finita con un componente por canal del color de la imagen padre.
- Se incorporan fixtures para máscaras de tamaño independiente y máscaras con Matte correcto/incorrecto.

## PDF/X: respetar excepciones normativas de JPXDecode e ImageMask — 2026-12-15

- Las imágenes JPX pueden omitir `/BitsPerComponent` y `/ColorSpace`, ya que esos datos pueden venir en el codestream JPEG 2000; se limita JPXDecode a PDF/X-4 por su versión PDF requerida.
- Para ImageMask, `/BitsPerComponent` es opcional y, si aparece, debe ser 1; `/Mask` y `/ColorSpace` quedan prohibidos y `/Decode` solo admite `[0 1]` o `[1 0]`.
- Se valida que `/SMaskInData` no cero use JPXDecode y no coexista con `/SMask`.
- Se incorporan fixtures positivos y negativos para JPX e ImageMask.

## PDF/X: validar parámetros opcionales de imagen — 2026-12-15

- Se comprueban los tipos booleanos de `/ImageMask` y `/Interpolate`.
- `/Decode` debe ser una matriz de pares numéricos finitos con dos valores por componente (o dos para ImageMask).
- `/Intent` debe ser uno de los cuatro nombres PDF de rendering intent.
- Se añaden fixtures válidos y negativos para estos parámetros.

## PDF/X: evitar falsos rechazos en análisis de FunctionType 4 — 2026-12-15

- Las condiciones booleanas literales ejecutan solo la rama seleccionada; las condiciones derivadas de entradas siguen requiriendo ramas con igual profundidad de pila.
- `index` y `roll` admiten operandos dependientes de datos sin inventar valores constantes.
- Cuando `copy` tiene profundidad dependiente de datos, el preflight conserva el análisis léxico pero omite la conclusión de aridad de pila que no puede demostrar estáticamente.
- Se añaden fixtures positivos para ramas no ejecutadas y operadores con operandos dinámicos.

## PDF/X: validar tipo entero de flags de anotación — 2026-12-15

- El diccionario de anotación ahora exige que `/F`, cuando aparece, sea un entero PDF no negativo; no se aceptan cadenas numéricas ni fracciones.
- La clasificación de anotaciones no imprimibles usa el mismo criterio estricto, evitando que una coerción habilite exenciones en la inspección de apariencias.
- Se añaden fixtures negativos para `/F` de tipo cadena y número fraccionario.

## PDF/X: validar fecha ICC y tipos de tags obligatorios — 2026-12-15

- La cabecera ICC ahora valida la fecha/hora de creación con calendario gregoriano, incluidos años bisiestos y límites de hora/minuto/segundo.
- Se comprueba que `desc`, `cprt` y `wtpt` usen tipos de datos ICC permitidos (`desc/mluc`, `text/mluc` y `XYZ `, respectivamente).
- Se añaden controles negativos para fechas imposibles y tipo de tag incorrecto, además de una prueba positiva para 29 de febrero de año bisiesto.

## PDF/X: tipos PDF estrictos en imágenes y transparencias — 2026-12-15

- El preflight ya no convierte cadenas numéricas a números al validar Width, Height, BitsPerComponent, máscaras color-key, máscaras stencil, SMask y SMaskInData.
- Los parámetros alfa de ExtGState deben ser objetos numéricos PDF finitos, no cadenas convertibles.
- Se incorporan fixtures negativos para dimensiones/BPC en texto y muestras de máscaras con tipos incorrectos.
- Esto evita que valores JSON mal tipados pasen por coerción de JavaScript; la inspección estructural sigue sin reemplazar la validación externa de PDF/X.

## PDF/X: análisis estático de pila en tint transforms FunctionType 4 — 2026-12-15

- El preflight analiza la pila de operandos de los programas calculadores: detecta underflow, exige que el número final de valores coincida con la aridad de `/Range` y comprueba que ambas ramas de `ifelse` dejen la misma profundidad.
- Se agregan regresiones para underflow, exceso de resultados y ramas condicionales equilibradas; se corrigen los programas de fixtures para que su salida coincida con Domain/Range.
- Es un análisis estático limitado de profundidad y aridad, no un intérprete PostScript ni una certificación normativa PDF/X.

## PDF/X: exigir codespace local o heredado en CMap Encoding — 2026-12-15

- El preflight ya no acepta un CMap de Encoding vacío y sin rangos de codespace: exige `begincodespacerange` o una herencia explícita mediante `usecmap`/`/UseCMap`.
- Se agregan regresiones negativas para CMaps sin codespace ni base y positivas para herencia mediante operador PostScript y diccionario PDF.
- La comprobación evita aceptar codificaciones Type0 sin definición del conjunto de códigos de entrada; no sustituye la interpretación semántica completa del CMap ni la validación normativa externa PDF/X.

## ICC/PDF/X: completar validación de etiquetas desc/text ICC v2 — 2026-12-15

- La etiqueta `desc` v2 ahora valida la sección ASCII, los campos de idioma/Unicode y el bloque scriptCode completo, con sus límites y contador.
- La etiqueta `cprt` v2 rechaza bytes no ASCII y exige terminación NUL.
- Los fixtures v2 incorporan la estructura completa de descripción, en vez de usar una etiqueta mínima que solo simulaba su cabecera.

## ICC/PDF/X: validar estructura y canales de las LUT obligatorias — 2026-12-15

- Además de exigir la presencia de las seis LUT de transformación y `gamt`, el lector ahora analiza sus estructuras antes de aceptar un perfil de salida.
- Comprueba que A2B mapee cuatro canales de dispositivo a tres de PCS, B2A tres de PCS a cuatro de dispositivo, y `gamt` tres canales PCS a un indicador de gamut.
- Las pruebas cubren perfiles v2/v4 incompletos y LUT con recuentos de canales incorrectos.

## ICC/PDF/X: aplicar requisitos LUT a todas las versiones ICC v4 — 2026-12-15

- La comprobación de tags obligatorios de perfiles de salida N-componentes se aplica a ICC v4.2, v4.3 y v4.4, no solo a v4.4.
- Se amplían los fixtures v2 y v4 con estructuras LUT; las regresiones eliminan `A2B0` en ambas versiones y alteran canales de las LUT de transformación y gamut para verificar el rechazo.
- El requisito se basa en ICC.1:2010 §8.5.2 e ICC.1:2022 §8.5.2; los perfiles monocromos tienen requisitos diferentes, pero no se admiten como OutputIntent CMYK de este generador.

## ICC/PDF/X: endurecer registros mluc y texto UTF-16 — 2026-12-15

- Se rechazan registros `mluc` con códigos de idioma/país inválidos, offsets desalineados o cadenas fuera de límites.
- Se valida la secuencia UTF-16 para impedir pares surrogate incompletos o aislados en los textos localizados.
- Se agregan regresiones para locale malformado, offset impar y UTF-16 truncado.

## ICC/PDF/X: validar codificación de etiquetas textuales según versión — 2026-12-15

- La validación del perfil de salida ahora exige `desc` y `cprt` con tipos de datos acordes a la versión ICC: `desc`/`text` para v2 y `mluc` para v4.
- Los registros `mluc` se comprueban también en sus códigos de idioma/país, alineación UTF-16, longitudes y offsets dentro de la etiqueta.
- Se incorporan fixtures positivos para perfiles ICC v2 y v4 y regresiones que intercambian deliberadamente las codificaciones para verificar su rechazo.

## PDF/X: validar tags ICC obligatorios en el generador — 2026-12-15

- El generador PDF/X ahora exige en el perfil ICC CMYK de OutputIntent los tags obligatorios `desc`, `cprt` y `wtpt`, no solo su cabecera y espacio de color.
- Se validan los tipos y límites de las etiquetas de descripción, copyright y punto blanco; se rechazan longitudes, terminaciones, registros `mluc`, valores XYZ y bytes reservados malformados.
- Para todos los perfiles ICC v4 se exige el conjunto de tags LUT requerido para perfiles de salida N-componentes: A2B0/A2B1/A2B2, B2A0/B2A1/B2A2 y gamt.
- La regla se aplica mediante un método específico de perfil de salida y no restringe perfiles ICC genéricos usados como origen o en pruebas de transformación.
- Se añaden regresiones positivas y negativas para tags ausentes, tipos incorrectos y contenido malformado.

## ICC/PDF/X: validar invariantes de cabecera durante la lectura del perfil — 2026-12-15

- El lector ICC de producción ahora valida la codificación BCD de la versión, los bytes reservados de versión, el iluminante PCS D50, el rendering intent y los bytes reservados de la cabecera.
- Se alinea el análisis usado por el generador con las comprobaciones que ya aplicaba el preflight estructural PDF/X, evitando aceptar y embeber perfiles que después serían rechazados.
- Se agregan regresiones para versiones BCD inválidas, alteraciones en cada componente D50, rendering intent fuera de rango y bytes reservados no nulos.
- Los perfiles ICC sintéticos de pruebas se actualizan para declarar correctamente el iluminante PCS D50.

## ICC/PDF/X: exigir tamaño exacto del perfil también durante la generación — 2026-12-15

- El lector ICC de producción ahora exige que el tamaño declarado en la cabecera coincida exactamente con la longitud del buffer; rechaza tanto bytes sobrantes como declaraciones truncadas o superiores.
- Se alinea la validación usada por el generador con el preflight estructural PDF/X, evitando incrustar perfiles que luego serían rechazados.
- Se añaden regresiones para los tres tipos de discrepancia y se conserva una prueba positiva con el perfil sRGB válido.

## ICC/PDF/X: exigir tabla contigua y relleno nulo en perfiles ICC v4.4 — 2026-12-15

- El preflight comprueba que los elementos de datos ICC v4.4 formen una secuencia contigua inmediatamente después de la tabla de tags.
- Se permiten hasta tres bytes de alineación por elemento, pero deben ser nulos; el último elemento, incluido su relleno, debe terminar exactamente al final del perfil.
- Se conservan las referencias compartidas al mismo bloque de datos y se limita esta regla de estructura de tabla a ICC v4.4.
- Se agregan regresiones para huecos, relleno no nulo, truncamiento del último tag y bytes sobrantes.

## ICC/PDF/X: completar requisitos de tags ICC sin romper perfiles anteriores — 2026-12-15

- Se exigen `desc`, `cprt` y `wtpt` como tags comunes en perfiles de salida.
- El conjunto LUT completo `A2B0/1/2`, `B2A0/1/2` y `gamt` se exige únicamente a perfiles ICC v4.4, conforme a ICC.1:2022 8.5.2; no se aplica retroactivamente a perfiles v2 ni a revisiones v4 anteriores.
- Se agregan pruebas negativas para cada tag requerido en v4.4 y una prueba de compatibilidad con un perfil de revisión anterior.
- La comprobación es de presencia estructural; no afirma validar semánticamente cada transformación LUT.

## ICC/PDF/X: exigir iluminante D50 en el PCS del perfil de salida — 2026-12-15

- La cabecera ICC del OutputIntent ahora valida los tres componentes XYZ del iluminante PCS en formato s15Fixed16 comprobando los valores redondeados a cuatro decimales: X=0.9642, Y=1.0000 y Z=0.8249.
- Se agregan regresiones independientes para alteraciones en cada componente del iluminante.
- La comprobación se aplica a los perfiles de salida CMYK de PDF/X-1a, PDF/X-3 y PDF/X-4, evitando aceptar perfiles con un PCS incoherente.

## ICC/PDF/X: validar versión BCD y bytes reservados de cabecera — 2026-12-15

- La cabecera ICC ahora valida que los nibbles de la versión menor y de corrección estén codificados como BCD.
- Se rechazan los bytes reservados 10 y 11 de la versión cuando no son cero.
- Se agregan regresiones para BCD inválido y para cada byte reservado alterado.
- La validación se aplica a los perfiles ICC v2/v4 usados por OutputIntent en PDF/X-1a, PDF/X-3 y PDF/X-4, conforme a ICC.1:2022, apartado 7.2.4.

## ICC/PDF/X: exigir tamaño exacto del perfil ICC incrustado — 2026-12-15

- El preflight ahora exige que el tamaño declarado en la cabecera ICC coincida exactamente con la longitud del stream incrustado.
- Se rechazan perfiles con bytes sobrantes o con un tamaño declarado menor que el contenido real.
- Se añaden controles negativos para ambas direcciones de discrepancia en la validación estructural compartida por PDF/X-1a, PDF/X-3 y PDF/X-4.
- La regla sigue ICC.1:2022, apartado 7.2.2: el campo Profile size debe ser el tamaño exacto del perfil, incluidos encabezado, tabla de tags y datos etiquetados.

## PDF/X: coordenadas estrictas en rectángulos de anotación — 2026-12-15

- Los rectángulos `/Rect` de anotaciones ahora requieren exactamente cuatro números PDF finitos.
- Se elimina la coerción de cadenas e infinitos mediante `Number()`, que podía ocultar diccionarios mal tipados.
- Se agregan regresiones para coordenadas textuales, infinitas y coordenadas reales fraccionarias válidas.
- Se conserva la comprobación de área y de intersección con el área imprimible para PDF/X-1a, PDF/X-3 y PDF/X-4.

## PDF/X: coordenadas de cajas con tipos PDF estrictos — 2026-12-15

- MediaBox, CropBox, TrimBox, BleedBox y ArtBox ahora requieren cuatro números PDF finitos.
- Se elimina la conversión implícita de cadenas mediante `Number()`, que podía aceptar coordenadas mal tipadas.
- Se agregan regresiones para coordenadas textuales, infinitas y valores válidos.
- La comprobación conserva los controles geométricos de área y contención existentes.

## PDF/X: tipos numéricos estrictos en /N de ICC — 2026-12-15

- El preflight deja de convertir cadenas numéricas o valores fraccionarios en el componente /N de perfiles ICC.
- Se exige un entero PDF exacto para /N tanto en el OutputIntent CMYK como en los espacios ICCBased usados como /Alternate.
- Se agregan casos negativos para /N textual y fraccionario en los tres perfiles.
- La corrección evita aceptar diccionarios PDF mal tipados por coerción de JavaScript; no amplía ni declara certificación normativa independiente.

## ICC: validar todos los puntos de las TRC muestreadas — 2026-12-15

- Las curvas ICC `curv` con tablas de más de 1024 entradas ahora se comprueban punto por punto para detectar cualquier retroceso local.
- La validación anterior evaluaba la curva en una cuadrícula fija y podía no detectar una inversión estrecha entre muestras de evaluación, aunque la interpolación lineal utilizara ese valor defectuoso.
- Se agrega una regresión con 2049 entradas y una anomalía deliberadamente situada entre los puntos de muestreo de la cuadrícula anterior.

## PDF/X: validar entradas de programas de fuentes incrustadas — 2026-12-15

- Cada `FontDescriptor` de fuente no Type3 debe declarar exactamente una entrada entre `/FontFile`, `/FontFile2` y `/FontFile3`; ya no basta con encontrar una entrada válida e ignorar otras conflictivas.
- Los streams `/FontFile3` deben identificar su formato mediante `/Subtype` (`/Type1C`, `/CIDFontType0C` u `/OpenType`); se rechazan subtipos desconocidos y `/Subtype` en los otros dos tipos de stream.
- Se agregan fixtures positivos y negativos para la unicidad, las referencias indirectas y los subtipos.

## PDF/X: comprobar el balance de bloques de programas CMap — 2026-12-15

- El análisis de CMaps Encoding Type0 ahora verifica apertura, cierre y anidamiento de `begincmap/endcmap`, `begincodespacerange/endcodespacerange`, `begincidchar/endcidchar` y `begincidrange/endcidrange`.
- Se añaden fixtures positivos para bloques balanceados y negativos para cierres ausentes, inesperados y fuera de orden.
- Los operadores dentro de cadenas y comentarios siguen excluidos del análisis léxico.

## PDF/X: validar el tipo de todos los diccionarios FontDescriptor — 2026-12-15

- La comprobación de `/Type /FontDescriptor` se aplica ahora a todos los descriptores de fuentes incrustadas, no solo a los descriptores CID.
- Se rechazan diccionarios ausentes, arrays, tipos equivocados y nombres de tipo representados como cadenas simples.
- Se mantiene una prueba positiva y se agregan controles negativos unitarios para los tipos de descriptor inválidos.

## PDF/X: exigir el tipo explícito del descriptor CIDFont — 2026-12-15

- La validación de fuentes CID ahora exige que el diccionario indirecto `/FontDescriptor` declare `/Type /FontDescriptor`, como requiere la tabla de descriptores de fuentes de la referencia PDF.
- Se añade un control negativo para un descriptor indirecto con tipo incorrecto; los descriptores válidos existentes siguen siendo aceptados.

## Color: validar rangos RGB/CMYK y buffers entrelazados — 2026-12-15

- Las entradas RGB deben contener exactamente tres componentes finitos dentro de [0,255]; las entradas CMYK deben contener cuatro porcentajes finitos dentro de [0,100].
- Las conversiones de buffers RGB y CMYK rechazan longitudes que no sean múltiplos de sus respectivos canales, en vez de truncar silenciosamente el último píxel.
- Se agregan regresiones positivas y negativas para valores fuera de rango, NaN, infinito, cantidad de componentes y buffers incompletos.

## ICC/PDF/X: rechazo explícito de versiones ICC no implementadas — 15-12-2026

### Correcciones de gestión ICC
- Se rechazan perfiles RGB matriz/TRC cuya matriz XYZ sea singular o esté tan cerca de la singularidad que su inversión resulte numéricamente inestable. La comprobación se realiza al cargar el perfil y también antes de cualquier inversión matricial.
- Se añadió una regresión negativa que convierte en colineales dos primarios XYZ de un perfil sRGB sintético y verifica que el perfil sea rechazado.

- El parser ICC ahora limita la aceptación a perfiles de versión mayor 2 y 4, que son las versiones que implementa.
- Rechaza explícitamente perfiles de una versión mayor desconocida en lugar de procesarlos parcialmente.
- Añadida prueba positiva del perfil sRGB generado y prueba negativa con versión mayor 5.
- Esta comprobación mejora la robustez de lectura del ICC de destino PDF/X; no constituye por sí sola una validación de conformidad PDF/X.

## ICC/PDF/X: integridad estructural de la tabla de etiquetas — 15-12-2026

- El parser ICC rechaza offsets de etiquetas que no estén alineados a cuatro bytes y firmas de etiqueta no imprimibles.
- Detecta rangos de datos parcialmente solapados, pero conserva el caso permitido de etiquetas que comparten exactamente el mismo bloque.
- Se incorporan pruebas positivas y negativas con perfiles sRGB generados en el proyecto. Esta validación refuerza la aceptación del perfil de salida ICC utilizado por los tres perfiles PDF/X; no sustituye el preflight normativo independiente.

## PDF/X: validación de cabecera PDF original — 15-12-2026

- El preflight comprueba ahora los primeros bytes del archivo PDF original antes de que qpdf lo normalice a QDF. Así no depende exclusivamente de la versión del documento reescrito por la herramienta.
- Se agregan controles positivos para PDF 1.4/1.6 y negativos para versiones incompatibles, cabeceras malformadas y archivos sin cabecera.
- La comprobación mantiene la distinción entre la versión física de cabecera y el posible override /Version del Catalog.

## PDF/X: diagnóstico estricto del preflight independiente callas — 15-12-2026

- El adaptador callas deja de usar `--nohits` y `--nosummary`, que ocultaban precisamente los hallazgos y el resumen que deben permitir corregir los PDFs rechazados.
- Se amplía el buffer de salida y los errores ahora conservan stdout/stderr con los hallazgos accionables. Se verifica que el ejecutable y cada perfil KFPX sean archivos reales, no directorios.
- Se permite aislar los fixtures mediante `PDFX_FIXTURE_DIRECTORY` sin cambiar el comportamiento de CI por defecto.
- Se agregan pruebas del adaptador con CLI simulado: códigos 0/1 aceptables, 2/3 (warning/error) y 100 (fallo) rechazados, argumentos de análisis sin fixups y preservación de diagnósticos.
- La documentación oficial de callas confirma que `--analyze` desactiva fixups y que `--nohits`/`--nosummary` suprimen información de resultados. La validación independiente real continúa pendiente de CLI licenciado, perfiles KFPX y runner.

## PDF/X: registro de CMaps predefinidos — 2026-12-15

- `/Encoding` y `/UseCMap`, cuando contienen nombres, se contrastan con los nombres de CMaps predefinidos de la tabla 118 de PDF 32000-1:2008; ya no se acepta cualquier nombre arbitrario.
- La lista incluye las colecciones CJK y `Identity-H`/`Identity-V`; se agregan regresiones para nombres japoneses/Unicode válidos y nombres desconocidos.
- Los streams CMap incrustados siguen el camino de validación de su diccionario; la interpretación de los mappings internos y de `usecmap` dentro del programa PostScript sigue pendiente.

## PDF/X: diccionario de CMap incrustado — 2026-12-15

- Para `/Encoding` basado en un stream CMap, el preflight exige `/Type /CMap`, `/CMapName` de tipo nombre y `/CIDSystemInfo` con `Registry`, `Ordering` y `Supplement` válidos.
- Al tratarse de una fuente Type0 con un único CIDFont descendiente, se exige que `Registry` y `Ordering` coincidan entre el CMap incrustado y el CIDFont. Los CMaps predefinidos por nombre, incluidos `Identity-H` y `Identity-V`, no se someten a esta comparación de diccionarios incrustados.
- Las pruebas incluyen CMap válido, nombre predefinido, tipo incorrecto, nombre ausente, información de colección incompatible y suplemento ausente. No se analiza todavía el programa CMap ni sus rangos/mappings.

## PDF/X: campos obligatorios de CIDFont — 2026-12-15

- El preflight exige `/Type /Font`, `/Subtype` CIDFontType0 o CIDFontType2 y `/BaseFont` de tipo nombre en cada descendiente Type0.
- Se valida `/CIDSystemInfo` con `/Registry`, `/Ordering` y `/Supplement` de tipos y valores básicos correctos; el `/FontDescriptor` debe estar presente como diccionario indirecto.
- Se añaden controles positivos y negativos para los campos obligatorios. No se afirma todavía compatibilidad semántica entre el CMap y la colección CIDSystemInfo.

## PDF/X: Encoding CMap indirecto en fuentes Type0 — 2026-12-15

- El preflight resuelve `/Encoding` antes de clasificarlo: acepta un nombre CMap directo, un nombre CMap contenido en un objeto indirecto o un stream CMap incrustado.
- Se añade una regresión positiva para la referencia indirecta a `/Identity-H`; las referencias a objetos indirectos que no sean nombres CMap ni streams siguen rechazándose.
- La comprobación valida la forma y resolución del objeto, no interpreta los códigos, rangos ni mappings internos del CMap.

## PDF/X: tipo entero estricto para `/Length` de fuentes — 2026-12-15

- La comprobación de streams de fuentes ahora exige que `/Length`, incluso cuando se resuelve indirectamente, sea un valor numérico PDF entero seguro y no negativo; ya no acepta cadenas numéricas ni valores fraccionarios por coerción de JavaScript.
- Se agregan fixtures negativas para `/Length` como cadena (`"128"`) y como número fraccionario (`128.5`).

## PDF/X: regresión para exponentes no numéricos en FunctionType 2 — 2026-12-15

- Se agrega una fixture negativa que entrega `/N` como cadena (`"1"`) y verifica que el preflight la rechace: el exponente debe ser un número PDF finito, no una cadena numérica coercible.
- Se conserva la cobertura positiva para exponentes enteros, fraccionarios, cero y negativos con dominios compatibles.

## PDF/X: corrección del validador de firmas de tipo ICC — 2026-12-15

- Se corrige la expresión regular que valida las firmas de tipo de los tags ICC: el escape de los rangos ASCII imprimibles estaba duplicado y rechazaba firmas válidas como `desc`.
- La ejecución CI #775 detectó el falso rechazo en la fixture ICC; se conserva la comprobación de los cuatro bytes reservados y se vuelve a ejecutar la batería completa sobre el nuevo commit.

## PDF/X: validación de cabecera de tipo en tags ICC — 2026-12-15

- El preflight comprueba que cada tag ICC tenga una firma de tipo imprimible y que sus cuatro bytes reservados sean cero, además de validar offsets, tamaños, alineación, duplicados y solapamientos.
- Se añade una regresión negativa para bytes reservados no nulos en la cabecera de un tag ICC.

## PDF/X: límites Type 3 inclusivos y exponente Type 2 cero — 2026-12-15

- FunctionType 3 acepta `/Bounds` iguales a los extremos inferior o superior de `/Domain`, siempre que estén ordenados de forma estrictamente creciente y dentro del dominio.
- Se exige un dominio no degenerado cuando hay más de una subfunción; el caso de una única subfunción conserva la posibilidad de dominio degenerado.
- FunctionType 2 acepta `/N = 0` (valor numérico finito); se elimina una expectativa de prueba que lo clasificaba incorrectamente como inválido.
- Se agregan regresiones positivas para ambos extremos de `/Bounds` y para `/N = 0`, y una negativa para varias subfunciones sobre dominio degenerado.

## PDF/X: cabecera ICC — rendering intent y bytes reservados — 2026-12-15

- Se valida que el rendering intent ICC de la cabecera esté dentro del conjunto definido (0–3).
- Se comprueba que los bytes reservados de la cabecera ICC estén a cero.
- Se añaden controles negativos independientes para ambos campos, manteniendo las comprobaciones existentes de versión, clase, espacio de color, PCS y tabla de tags.

## PDF/X: restricciones de dominio correctas para exponentes Type 2 — 2026-12-15

- Se deja de exigir que `/N` sea positivo en funciones exponenciales Type 2: ahora basta con que sea numérico y finito.
- Para exponentes no enteros, `/Domain` debe ser no negativo; para exponentes negativos, el dominio debe excluir el cero.
- Se agregan fixtures positivos para `/N` negativo con dominio positivo y `/N` fraccionario con dominio no negativo, y negativos para los dominios incompatibles.

## PDF/X: coherencia dimensional de /Range en FunctionType 2 — 2026-12-15

- Cuando una función exponencial Type 2 declara `/Range`, el preflight comprueba que la cantidad de componentes de salida coincida con la longitud común de `/C0` y `/C1`.
- Se añade un caso negativo en que `/C0` y `/C1` declaran una salida escalar pero `/Range` declara dos componentes.
- La regla es condicional: `/Range` continúa siendo opcional en FunctionType 2.

## PDF/X: resolver parámetros indirectos de FunctionType 0 — 2026-12-15

- Se corrige la validación de streams muestreados Type 0 para que el cálculo del tamaño esperado use `/Size`, `/Range` y `/BitsPerSample` ya desreferenciados.
- El fixture de regresión usa parámetros indirectos y bytes de muestra reales; evita interpretar el texto de una referencia PDF como si fuera un array de dimensiones.
- La ejecución CI anterior detectó el defecto en el fixture de Type 0. La corrección está publicada; falta confirmar el resultado de la nueva ejecución.

## PDF/X: respetar límites no estrictos y stitching de una subfunción — 2026-12-15

- Se corrige la validación común de `/Domain` y `/Range`: PDF Reference permite pares con límite inferior igual al superior, no solo pares estrictamente crecientes.
- Se admite la función Type 3 con una única subfunción y `/Bounds []`; en ese caso el dominio también puede ser degenerado según la especificación.
- Se agregan fixtures positivos para el caso de una subfunción y límites iguales, manteniendo los controles negativos para límites invertidos y para stitching de varias subfunciones con particiones inválidas.

## PDF/X: validar /Range opcional de tint transforms — 2026-12-15

- Se valida `/Range` siempre que esté presente en funciones PDF Type 2 y Type 3; debe ser un array de pares finitos con límites estrictamente crecientes.
- Se añaden controles negativos para rangos invertidos y rangos degenerados en ambas familias de función.
- Type 0 y Type 4 mantienen `/Range` como entrada obligatoria. La comprobación no ejecuta ni evalúa matemáticamente las funciones.

## PDF/X: referencias indirectas en funciones de tintas — 2026-12-15

- El preflight resuelve entradas de función que pueden ser objetos indirectos: `/Domain`, `/Range`, `/Size`, `/Encode`, `/Decode`, `/Bounds`, `/Functions`, `/C0`, `/C1`, `/FunctionType`, `/BitsPerSample`, `/Order` y `/N`.
- Se agregan pruebas positivas para funciones Type 0 y Type 2 cuyos parámetros de matriz se almacenan en referencias indirectas, sin limitarse a los arrays embebidos directamente en el diccionario.
- La validación sigue siendo estructural: no evalúa la interpolación de Type 0 ni ejecuta semánticamente programas Type 4.

## PDF/X: rechazo de literales no finitos en funciones calculadoras — 2026-12-15

- El análisis léxico de FunctionType 4 ahora rechaza literales numéricos que desbordan la representación finita (por ejemplo, `1e999`), en lugar de tratarlos como números válidos.
- Se añade un control negativo para evitar que un programa calculador con operandos no finitos pase el preflight estructural.
- Esta comprobación no sustituye la interpretación semántica completa ni la ejecución controlada de funciones calculadoras PDF.

## PDF/X: pruebas de OutputIntent aisladas por perfil — 2026-12-15

- La validación unitaria del Catalog, OutputIntent, ICC, diccionario Info, trailer ID y XMP ahora se ejecuta por separado para PDF/X-1a, PDF/X-3 y PDF/X-4.
- El fixture PDF/X-1a incluye la identificación `GTS_PDFXConformance` requerida tanto en Info como en XMP; PDF/X-3 y PDF/X-4 comprueban su ausencia.
- Se conserva la matriz positiva/negativa de ICC `/Alternate` en los tres perfiles para evitar que la cobertura dependa únicamente de PDF/X-4.
- CI debe confirmar esta tanda antes de considerar las regresiones aprobadas.

## PDF/X: OutputIntent ICC con /Alternate opcional — 2026-12-15

- Se corrige el preflight para no exigir `/Alternate` en el stream ICC de `/DestOutputProfile`: es una entrada opcional del diccionario de perfil.
- Si `/Alternate` está presente, se valida que sea un espacio de color válido de cuatro componentes; no se limita innecesariamente a `/DeviceCMYK`.
- Se añaden regresiones positivas para ICC sin `/Alternate` y con un alternativo `DeviceN` de cuatro componentes, y negativas para `/N 3` y fallback RGB de tres componentes.
- La corrección reduce falsos positivos sin relajar la comprobación del espacio de salida ni la integridad del perfil ICC.

## XMP: rechazar caracteres de control XML 1.0 en metadatos — 2026-12-15
- La generación valida los campos de texto que se escriben en XMP y lanza un error claro ante caracteres de control no permitidos por XML 1.0.
- Se mantienen los escapes de ampersand y delimitadores XML válidos.
- Pruebas para Title, Author, Subject, Keywords y Creator; también se verifica el escape correcto de texto normal.
- CI PR #49516640247: PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight PDF/X. callas omitido por falta de licencia/perfiles KFPX; no es certificación independiente ISO 15930.

## PDF/X: XMP real y versión efectiva del Catalog — 2026-12-15
- El preflight extrae y analiza el stream XMP referenciado desde el Catalog; comprueba XML/RDF, namespace de identificación, GTS_PDFXVersion exacto y reglas de GTS_PDFXConformance por perfil.
- Rechaza XML malformado y declaraciones DTD/ENTITY; las pruebas incluyen identificadores ausentes y documentos XML truncados.
- Valida /Catalog /Version cuando está presente para evitar que la versión efectiva exceda PDF 1.4 (PDF/X-1a y X-3) o PDF 1.6 (PDF/X-4).
- El preflight requiere Python 3 (biblioteca estándar ElementTree) y qpdf; no agrega dependencias de ejecución a la biblioteca.
- CI PR #49515864409: PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight PDF/X-1a/3/4. callas omitido por falta de CLI licenciado/perfiles KFPX; no es certificación independiente ISO 15930.

## PDF/X: sobreimpresión opcional y estados gráficos válidos — 2026-12-15
- El preflight deja de exigir un recurso `/GSov` ni su aplicación en cada página.
- Se mantienen las comprobaciones de que `/OP` y `/op` sean booleanos y `/OPM` sea 0 o 1 en todos los ExtGState encontrados, incluidos recursos anidados.
- Se agrega una regresión para aceptar documentos sin ExtGState de sobreimpresión; la opción de generación `overprintBlackText` sigue controlando el comportamiento del texto negro.
- CI PR #49513977090 pasó Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight PDF/X-1a/3/4. callas omitido por falta de licencia/perfiles KFPX; no es certificación independiente ISO 15930.

## PDF/X-4: alcance de apariencias de anotaciones no imprimibles — 2026-12-15
- Se identifica el flag Print de cada anotación antes de aplicar controles a su apariencia /AP.
- En PDF/X-4, las apariencias no imprimibles quedan fuera de las restricciones de color y fuentes propias de los elementos imprimibles; se mantienen validación estructural de imágenes y alpha PDF dentro de [0,1].
- Los fixtures /AP usan /F 0 para representar explícitamente anotaciones no imprimibles; los casos con /F 4 continúan dentro del ámbito imprimible.
- Se agregan pruebas de clasificación de flags y controles que confirman DeviceRGB y fuentes no incrustadas permitidos solo en apariencias no imprimibles PDF/X-4, sin relajar los perfiles PDF/X-1a/3.
- CI PR #49512922487: PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight PDF/X-1a/3/4. callas omitido por falta de runner licenciado y perfiles KFPX; no es certificación independiente ISO 15930.

## PDF/X: correcciones del lector ICC y fixtures incrementales — 2026-12-15
- El preflight ya resuelve el perfil de salida desde el Catalog/OutputIntent del PDF original; no reutiliza números de objeto de la copia QDF, que qpdf puede renumerar.
- Los bytes ICC se obtienen con `qpdf --show-object --filtered-stream-data`, con buffer ampliado para perfiles de mayor tamaño.
- Se corrige el escape de whitespace del matcher que localiza el objeto Page en los fixtures incrementales de apariencias; los controles negativos de fuentes, color y transparencia vuelven a ejecutarse sobre el objeto correcto.
- Se añaden/reafirman restricciones para PostScript XObjects y grupos de transparencia de página (estos últimos solo en PDF/X-4).
- CI PR #49511516775: PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X-1a/3/4. El job callas fue omitido por falta de licencia/perfiles externos; no se declara certificación independiente ISO 15930.

## PDF/X: lectura robusta del stream ICC de OutputIntent — 2026-12-15
- La ejecución #49509644258 pasó las pruebas de Node.js 18/20/22/24 y veraPDF para PDF/A-1b/2b/3b, pero reveló que la extracción del ICC CMYK dependía de una expresión regular sobre el formato binario QDF de qpdf.
- El preflight ahora resuelve el objeto ICC y su diccionario desde qpdf JSON, y obtiene los bytes decodificados mediante `qpdf --show-object=... --filtered-stream-data`.
- Se elimina la dependencia de límites de diccionario/stream y formato de objeto específicos de una versión de qpdf.
- La repetición de CI está pendiente. `qpdf --check` por sí solo sigue sin ser certificación PDF/X.

## PDF/X: resolución de referencias indirectas en colorantes Separation — 2026-12-15
- Se corrigen las expresiones que reconocen referencias indirectas dentro del control de consistencia global de colorantes spot; antes, el escape doble impedía resolver objetos `n g R` desde qpdf JSON.
- La comparación ahora sigue los diccionarios reales de espacios alternativos y tint transforms, incluidos objetos indirectos, en vez de comparar únicamente el texto de las referencias.
- Se alinea la aserción negativa del tint transform con el diagnóstico emitido por el preflight.
- La validación CI del commit está pendiente. Esta corrección amplía la cobertura estructural y no equivale a certificación independiente ISO 15930.

## Herencia de cajas del árbol de páginas PDF — 2026-12-15
- Se añade una prueba sintética de `collectPageResources` con un nodo `/Pages` que define `/MediaBox` y `/CropBox` heredables.
- Se verifica que una página herede ambas cajas, que un `/MediaBox` local tenga precedencia y que `/TrimBox` no se herede desde `/Pages`.
- CI #49500150392 (push) y #49500158488 (PR): PASS; Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X completos.

## Operadores RGB directos en apariencias de anotaciones — 2026-12-15
- La inspección de cada stream de apariencia `/AP` recupera su contenido filtrado con qpdf.
- PDF/X-1a rechaza operadores de pintura `rg` y `RG` en apariencias, incluso cuando el operador queda al final del stream sin salto de línea.
- PDF/X-3 y PDF/X-4 permiten RGB en apariencias conforme al OutputIntent.
- El fixture negativo detectó y permitió corregir dos errores del propio control: escape de regex y límite de stream sin whitespace final.
- CI #49498811072 (push) y #49498820680 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X.
- Prueba estructural automatizada; no constituye certificación independiente ISO 15930.

## Grupo de transparencia declarado en apariencias /AP — 2026-12-15
- Se amplió la inspección de anotaciones para comprobar `/Group` directamente en cada Form XObject de apariencia, además de los recursos asociados.
- Se añadió fixture incremental con `/Group << /S /Transparency /CS /DeviceCMYK >>` en la apariencia.
- PDF/X-1a y PDF/X-3 rechazan el grupo de transparencia; PDF/X-4 lo permite.
- CI #49497258750 (push) y #49497268654 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X.
- La validación sigue siendo estructural, no certificación normativa independiente ISO 15930.

## Apariencias de anotaciones: modos de fusión y límites alpha — 2026-12-15
- Los fixtures incrementales /AP ahora prueban `/BM /Multiply`: se rechaza en PDF/X-1a y PDF/X-3 y se acepta en PDF/X-4.
- Se añade alpha fuera del intervalo [0,1] (`/ca 1.5`), que debe rechazarse en los tres perfiles, incluido PDF/X-4.
- CI #49496254109 (push) y #49496262569 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X.
- La prueba cubre apariencias de anotaciones y no constituye certificación independiente ISO 15930.

## Apariencias de anotaciones: controles negativos de color y transparencia — 2026-12-15
- Se generalizó el generador de fixtures incrementales /AP para introducir recursos de fuente, ExtGState o ColorSpace manteniendo el trailer y el xref válidos.
- PDF/X-1a y PDF/X-3 rechazan alpha parcial (/ca y /CA = 0.5) en recursos ExtGState de apariencias; PDF/X-4 lo permite.
- PDF/X-1a rechaza DeviceRGB en recursos ColorSpace de apariencias; PDF/X-3 y PDF/X-4 lo permiten con OutputIntent.
- Se corrigió el índice del objeto adicional en la tabla xref incremental para que el mismo generador sirva los tres tipos de fixture.
- CI #49495498748 (push) y #49495509148 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X.
- Pruebas estructurales y fixtures automatizados; no certifican conformidad independiente ISO 15930.

## PDF/X: referencias ICC indirectas y apariencias de anotaciones — 2026-12-15
- La inspección de espacios de color ahora sigue referencias indirectas a nombres, arrays y perfiles ICC; para PDF/X-1a rechaza perfiles ICC RGB de tres componentes.
- Los valores alpha /ca y /CA se validan como números finitos dentro de [0,1]; en PDF/X-1a y PDF/X-3 deben ser 1.
- Las apariencias de anotaciones /AP ahora se recorren también para revisar espacios de color, alpha, soft masks, modos de fusión y grupos de transparencia, además de las fuentes incrustadas.
- CI #49494007758/#49494015287 y #49494334414/#49494342245: PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural.
- Cobertura de fixtures automatizados; no constituye certificación independiente ISO 15930.

## Preflight PDF/X: cajas heredadas, color y transparencia por página — 2026-12-15
- El árbol Catalog/Pages propaga únicamente MediaBox y CropBox, atributos heredables; TrimBox, BleedBox y ArtBox se validan en el nodo Page correspondiente.
- La geometría se valida por página con MediaBox/CropBox efectivos y relaciones de contención de TrimBox/ArtBox y BleedBox.
- Los espacios DeviceRGB, CalRGB, Lab e ICC RGB se inspeccionan desde los diccionarios ColorSpace y recursos anidados de páginas, XObjects, patrones y grupos de máscaras, en lugar de una búsqueda global en los bytes del PDF.
- La auditoría de transparencia recorre ExtGState, XObjects y patrones por página: alpha, soft masks, grupos de transparencia y modos de fusión. PDF/X-4 conserva el soft mask del fixture RGBA; PDF/X-1a y PDF/X-3 lo rechazan.
- CI #49493309366 (push) y #49493316635 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X.
- Estas comprobaciones cubren los fixtures automatizados; no constituyen certificación normativa independiente ISO 15930.

## Control negativo de fuentes en apariencias PDF/X — 2026-12-15
- Se añade un fixture incremental por perfil con una anotación Stamp cuya apariencia Form XObject utiliza Helvetica Type1 sin FontDescriptor ni programa incrustado.
- El generador resuelve los números de objeto desde el PDF QDF normalizado y conserva /Root, /Info, /ID y /Prev en el trailer incremental.
- Antes de ejecutar el preflight se comprueba que qpdf reconoce la anotación, /AP y los recursos de la apariencia; así se evita un falso positivo por un fixture mal formado o ignorado.
- Los controles negativos de fuente no incrustada en /AP pasan en PDF/X-1a, PDF/X-3 y PDF/X-4.
- CI #49491730613 (push) y #49491739182 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight PDF/X.
- La prueba valida la detección estructural de fuentes en apariencias; no certifica conformidad normativa ISO 15930.

## Fuentes en apariencias de anotaciones PDF/X — 2026-12-15
- El preflight conserva el nodo de página del árbol Catalog/Pages y recorre /Annots → /AP → streams de apariencia.
- Cuando una apariencia define recursos propios, se inspeccionan sus fuentes y los recursos anidados asociados.
- CI #49489943465 (push) y #49489951703 (PR): PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X-1a/3/4.
- Los fixtures actuales no incluyen anotaciones con fuentes en apariencias; falta un control negativo dedicado para demostrar esa ruta. No se declara cobertura de ese caso ni certificación ISO 15930.

## Preflight PDF/X: árbol de páginas y fuentes por página — 2026-12-15
- Corregida la lectura de referencias indirectas de qpdf JSON v2 y restaurada la expresión de extracción del stream ICC.
- El preflight recorre el árbol Catalog/Pages/Kids, detecta ciclos y resuelve recursos de página heredados.
- Se inspeccionan fuentes Type0 y sus descendientes, descriptores y programas incrustados; también se valida la estructura CharProcs de fuentes Type3.
- CI #49488888008: PASS en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural de PDF/X-1a/3/4.
- El resultado cubre los fixtures CI actuales y no constituye certificación independiente ISO 15930.

## Verificación CI del preflight PDF/X multipágina — 2026-12-15
- GitHub Actions #49486585696 completó correctamente los jobs de Node.js 18, 20, 22 y 24.
- veraPDF PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b; qpdf PASS para la sintaxis de los tres fixtures PDF/X; preflight estructural PDF/X PASS.
- El preflight comprueba contenido efectivo y aplicación del estado gráfico de sobreimpresión en cada página del fixture multipágina.
- Esta ejecución valida fixtures concretos; no constituye certificación normativa independiente ISO 15930.

## Preflight PDF/X estricto y normalización de controles negativos — 2026-12-15
- qpdf vuelve a ejecutarse en modo estricto durante la inspección normal de documentos y streams; los warnings ya no se silencian para los fixtures válidos.
- El control negativo de TrimBox normaliza primero el PDF deliberadamente modificado para reparar únicamente sus offsets xref y después ejecuta el mismo preflight estricto.
- Se evita que un warning de recuperación del fixture negativo debilite la validación de los documentos PDF/X de prueba.
- CI #49486585696: PASS; el preflight continúa siendo estructural y no una certificación ISO 15930.

## Preflight PDF/X multipágina y controles geométricos — 2026-12-15
- Los fixtures PDF/X-1a, PDF/X-3 y PDF/X-4 ahora contienen dos páginas con contenido real, para evitar que las comprobaciones dependan de un único objeto Page.
- El preflight compara el recuento de páginas del árbol PDF con el inventario de qpdf y exige streams de contenido resolubles en cada página.
- Se añade un control negativo por perfil que desplaza TrimBox fuera de MediaBox y exige que el preflight lo rechace.
- Se mantiene la comprobación geométrica de TrimBox/ArtBox y BleedBox frente a MediaBox en cada página.
- CI #49486585696: PASS; son controles estructurales, no certificación ISO 15930.

## Endurecimiento PDF/X: condición de salida, sobreimpresión y auditoría de color — 2026-12-15
- El constructor rechaza `OutputConditionIdentifier` vacío, compuesto solo por espacios o con tipo distinto de texto.
- Los fixtures PDF/X comprueban que la sobreimpresión de relleno y trazo del texto negro se active por defecto (/OP true /op true /OPM 1).
- Se comprueba que `overprintBlackText: false` no genere un estado gráfico de sobreimpresión innecesario.
- El preflight exige exactamente un OutputIntent PDF/X y que la versión de conformidad en Info coincida con el perfil esperado.
- La auditoría de operadores RGB de PDF/X-1a se limita a los streams de contenido de página, evitando falsos positivos al escanear streams ICC, XMP o de fuentes.
- La validación CI de esta tanda está en curso; las comprobaciones estructurales no sustituyen la certificación ISO 15930 independiente.

## Endurecimiento del generador PDF/X e ICC — 2026-12-15
- El constructor PDF/X valida cabecera, tamaño declarado, firma ICC `acsp`, clase Output `prtr`, espacio CMYK y PCS Lab/XYZ antes de crear el OutputIntent.
- Se rechazan perfiles ICC de monitor aunque declaren CMYK; no basta con que el parser reconozca cuatro canales.
- Los perfiles ICC incrustados en imágenes que estén corruptos o no coincidan con los componentes de la imagen producen un error en PDF/X.
- Los fallos de conversión ICC ya no se silencian mediante una conversión aproximada de respaldo en PDF/X.
- Añadida prueba de regresión para rechazar perfiles de monitor en PDF/X-1a, PDF/X-3 y PDF/X-4.
- La validación normativa independiente PDF/X sigue pendiente; estas restricciones son validación de entrada y preflight estructural.

## Ajuste de transparencia y OutputIntent — 2026-12-15
- El preflight admite `/SMask /None` (ausencia explícita de máscara) y sigue rechazando referencias a máscaras suaves en PDF/X-1a/3.
- La identificación de OutputIntent cuenta específicamente los de subtipo `GTS_PDFX`, sin confundirlos con otros tipos.
- El identificador de condición de salida admite tanto cadenas PDF literales como cadenas hexadecimales.
- CI de regresión pendiente.

## Controles negativos ICC por perfil — 2026-12-15
- Para PDF/X-1a, PDF/X-3 y PDF/X-4 se generan controles negativos con el componente ICC declarado como `/N 3` en lugar de `/N 4`.
- Cada preflight debe rechazar el fixture alterado antes de considerarlo válido.
- Ejecución CI pendiente.

## Reglas de cajas y metadatos PDF/X — 2026-12-15
- El preflight acepta BleedBox opcional, exige exactamente una de TrimBox o ArtBox por página y valida las relaciones geométricas con MediaBox.
- Se verifica que el ICC de OutputIntent sea de clase de salida `prtr`, además de CMYK/PCS y firma ICC.
- Se comprueban Title, Creator, Producer, CreationDate, ModDate, File ID y ausencia de cifrado.
- Validación CI de esta tanda pendiente.

## Preflight estructural PDF/X: validación del perfil ICC y restricciones por perfil — 2026-12-15
- El preflight resuelve la referencia `/DestOutputProfile` y analiza el stream ICC real: longitud declarada, firma `acsp`, espacio de color CMYK, PCS Lab/XYZ y consistencia de `/N 4` con `/Alternate /DeviceCMYK`.
- Se exige exactamente un OutputIntent y un identificador de condición de salida no vacío.
- PDF/X-1a comprueba además que no aparezcan espacios ni operadores RGB y exige `GTS_PDFXConformance` tanto en Info como en XMP.
- PDF/X-1a y PDF/X-3 endurecen la detección de máscaras, alpha, grupos y modos de fusión de transparencia.
- Estas comprobaciones son preflight estructural propio; no equivalen a validación normativa independiente ISO 15930. CI pendiente para este cambio.

## Validación de PNG y endurecimiento del lector de fuentes — 2026-12-14
- El lector PNG rechaza chunks de metadatos duplicados o fuera de orden, paletas incompatibles con el tipo/profundidad de color y el bit reservado inválido de los nombres de chunk.
- El lector TrueType/OpenType comprueba directorios TTC/SFNT, rangos y duplicados de tablas, tamaños mínimos, unidades por em, recuentos de glifos/métricas y offsets monotónicos de `loca` dentro de `glyf`.
- Se añaden regresiones para paletas y chunks PNG malformados y para fuentes con tablas truncadas, métricas imposibles y offsets de glifos fuera de rango.
- GitHub Actions #49400338282: compilación y 68/68 pruebas correctas en Node.js 18, 20, 22 y 24; veraPDF PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b; qpdf --check correcto para fixtures PDF/X-1a, PDF/X-3 y PDF/X-4. qpdf verifica sintaxis/estructura, no certifica conformidad normativa PDF/X.

## Corte seguro de palabras largas por grafemas — 2026-12-14
- El ajuste de línea de palabras que exceden el ancho disponible ahora utiliza límites de grafema Unicode, en lugar de separar únicamente por puntos de código.
- Evita dejar marcas combinantes, selectores de variación o secuencias emoji unidas por ZWJ en líneas distintas.
- Se incorpora una prueba de regresión que verifica los límites de línea con caracteres combinantes. Validación CI pendiente.

## Corrección del umbral de resolución efectiva de imágenes — 2026-12-14
- Los avisos de baja resolución comparan los PPP efectivos sin redondear; el informe mantiene los valores enteros para facilitar su lectura.
- Evita que imágenes apenas por debajo del umbral (por ejemplo, 99,6 ppp frente al mínimo de 100) queden sin advertencia por redondeo.
- Se añade una prueba de regresión para el límite.

## Validación CI y regresión de bordes DOCX — 2026-12-14
- La regresión de continuidad de bordes ahora agrupa segmentos horizontales contiguos y verifica cobertura completa de la tabla, sin exigir que cada borde entre celdas sea una única operación gráfica.
- GitHub Actions #49394510391: 60/60 pruebas y compilación correctas en Node.js 18, 20, 22 y 24.
- veraPDF: PASS para los fixtures PDF/A-1b, PDF/A-2b y PDF/A-3b generados en esa ejecución.
- qpdf --check: correcto para los fixtures PDF/X-1a, PDF/X-3 y PDF/X-4. Es una comprobación sintáctica/estructural y no certifica conformidad normativa PDF/X.

### Límites específicos de XML para paquetes DOCX
- La lectura de cada parte OOXML utiliza límites explícitos: profundidad 128, hasta 500.000 elementos y 64 MiB de XML por parte.
- Se aplica el mismo parser acotado a documento, estilos, tema, numeración, relaciones, configuración, metadatos y encabezados/pies.
- Se añade una regresión con anidamiento excesivo y una comprobación de que un DOCX mínimo válido sigue leyéndose. CI pendiente.

### Límites seguros para combinaciones de columnas DOCX (gridSpan)
- Los valores `w:gridSpan` ausentes conservan el valor predeterminado de una columna.
- Valores no enteros, menores que 1 o superiores a 1000 se normalizan a una columna y generan una advertencia; no llegan a la geometría del paginador.
- Se añaden regresiones para cero, negativos, decimales, enteros fuera del rango seguro y el límite válido de dos columnas. La validación CI de este cambio queda pendiente.

### Validación estructural de combinaciones verticales DOCX
- Se valida cada continuación `w:vMerge` contra la celda activa de la fila anterior, comprobando tanto la columna inicial como `w:gridSpan`.
- Se neutralizan continuaciones huérfanas y cambios de geometría que no pueden formar una combinación válida.
- Se añaden pruebas de regresión para continuaciones sin origen y extensiones incompatibles.

# Registro de cambios

## Trabajo en curso — 2026-12-14

### keepNext en el flujo principal del documento
- El renderizador mide las cadenas reales de párrafos consecutivos marcados con `w:keepNext` y evita separar el encabezado de su párrafo siguiente cuando el grupo cabe en una página.
- También se reserva la primera fila de una tabla inmediatamente posterior cuando el último párrafo de la cadena solicita `keepNext`.
- Pruebas de regresión para los casos encabezado-párrafo y encabezado-tabla. 39/39 pruebas pasan en Node.js 18, 20, 22 y 24 en GitHub Actions #49361425384.


### Reglas keepLines y keepNext en celdas DOCX
- Los párrafos de tabla conservan la restricción `w:keepLines` cuando caben completos en el área imprimible.
- Los grupos `w:keepNext` se empaquetan juntos si el conjunto cabe en una página; si excede el espacio disponible, se permite la ruptura necesaria.
- La división de párrafos largos reequilibra líneas para evitar viudas/huérfanas de una sola línea cuando es posible.
- Regresión de encabezado con párrafo siguiente y de distribución de líneas; 37/37 pruebas pasan en Node.js 18, 20, 22 y 24. veraPDF pendiente.


### Continuidad de bordes de celdas combinadas verticalmente
- Al producirse un salto de página entre filas enlazadas mediante `w:vMerge`, el renderizador cierra el borde horizontal de la celda combinada en la página anterior y lo vuelve a abrir en la siguiente.
- No se fragmentan las filas que contienen celdas combinadas verticales; se conserva su estructura y solo se corrige el límite visual entre páginas.
- Se añade una prueba sintética que fuerza el salto entre una fila `restart` y otra `continue` y verifica ambos bordes.
- GitHub Actions #49357520629: 36/36 pruebas correctas en Node.js 18, 20, 22 y 24; validación PDF/A con veraPDF correcta.


### División de párrafos largos en filas de tablas DOCX
- El motor de texto expone dibujo por rangos de líneas para permitir que un párrafo largo continúe entre páginas conservando su diseño de línea y sangría inicial.
- El paginador de filas aprovecha ese corte cuando un párrafo supera el espacio imprimible; los bloques no textuales permanecen atómicos.
- Se corrige además la captura de índices de línea en los fragmentos para que cada segmento pinte su rango original.
- Se añade una regresión con un único párrafo de 420 palabras dentro de una fila de tabla. La matriz Node.js 18, 20, 22 y 24 pasó con 36/36 pruebas y veraPDF pasó.


### Continuación de filas altas en tablas DOCX
- Las filas que exceden el área imprimible se fragmentan entre bloques completos de las celdas, permitiendo que párrafos distintos de una misma fila continúen en páginas sucesivas.
- Se conservan el relleno y los bordes laterales en cada fragmento; los bordes superior e inferior se dibujan en los extremos de la fila.
- Se mantienen atómicos los párrafos individuales, imágenes y objetos; las filas con combinaciones verticales se dejan indivisibles para no romper su continuidad.
- Se añade una regresión con una fila de 24 párrafos. Validación de la nueva matriz CI en curso.


### Endurecimiento del lector ZIP/OOXML
- Se valida el EOCD y se evita seleccionar firmas falsas incluidas en el comentario ZIP.
- Se verifica que el directorio central termine en el EOCD.
- Se contrastan nombre, método, flags, CRC y tamaños de cabeceras locales con el directorio central.
- Se aceptan cabeceras con descriptor de datos cuando sus campos están vacíos o coinciden con el directorio central.
- Se mantienen límites para ZIP64, multidisco, cifrado, nombres duplicados y entradas individuales excesivas.
- Se amplían las regresiones para comentarios EOCD, metadatos locales inconsistentes, DEFLATE con/sin descriptor y lectura DOCX mínima con Unicode.

### Verificación
- GitHub Actions #49338623944: compilación y 14 pruebas correctas en Node.js 18, 20, 22 y 24.
- 56 ejecuciones de prueba correctas en la matriz (14 por versión).
- No se afirma cobertura OOXML completa ni certificación PDF/A/PDF/X.

### Regresión de descriptor ZIP sin firma
- El lector ya no confunde un CRC cuyo valor coincide con la firma opcional del descriptor con la presencia obligatoria de esa firma.
- Se comprueban ambas representaciones (descriptor con firma y sin firma) contra CRC y tamaños del directorio central.
- Se añadió un fixture DEFLATE cuyo CRC es exactamente `0x08074b50`; la prueba nueva queda pendiente de la matriz CI de este commit.

### Distribución CommonJS y declaraciones duales
- Se incorpora una compilación CommonJS separada en `dist/cjs/`, aislada mediante `package.json` con `type: commonjs`.
- El campo `exports` selecciona ESM o CommonJS según el consumidor y proporciona declaraciones TypeScript específicas por condición.
- La compilación normal genera las dos distribuciones; CI sincroniza los artefactos compilados tras pasar la suite.
- El build y las pruebas de la ejecución #49340410673 pasaron en Node.js 18, 20, 22 y 24. La sincronización inicial falló en tres jobs por intentos concurrentes de push; el job Node 20 publicó los artefactos. Se limita la publicación automática al job Node 24.

- GitHub Actions #49340635389: build y suite correctos en Node.js 18, 20, 22 y 24; publicación de artefactos limitada al job Node 24 para evitar escrituras concurrentes.

### Contratos TypeScript ESM/CommonJS
- Se añaden consumidores de tipo `.mts` y `.cts` para verificar la resolución condicional de declaraciones.
- `npm test` incorpora una compilación de tipos sin emitir archivos.
- GitHub Actions #49340897969: compilación, resolución ESM/CommonJS, 16 pruebas de ejecución y contratos de tipos `.mts`/`.cts` correctos en Node.js 18, 20, 22 y 24.

### Validación de flags y métodos ZIP
- Se limita la máscara de flags a las opciones DEFLATE, descriptor de datos y UTF-8 que el lector implementa.
- Se rechazan flags reservados, opciones DEFLATE en entradas almacenadas y métodos de compresión no implementados antes de intentar leer el contenido.
- Se añaden regresiones para las tres clases de entrada inválida; CI pendiente.

### Endurecimiento de cabeceras ZIP
- Se rechazan flags reservados, opciones de compresión DEFLATE en entradas almacenadas y métodos no implementados.
- GitHub Actions #49341220179: build, contratos de tipos y 17 pruebas correctas en Node.js 18, 20, 22 y 24 (68 ejecuciones de prueba).

### Endurecimiento del parser XML/OOXML
- Se reemplaza el parser permisivo por uno que valida nombres XML, etiquetas anidadas, atributos duplicados, entidades, CDATA, comentarios e instrucciones de procesamiento.
- Se rechaza DOCTYPE y cualquier declaración de marcado no admitida; no se procesan DTD ni entidades externas.
- Se imponen límites configurables de profundidad, número de nodos y longitud de entrada.
- Se normalizan finales de línea XML y se validan caracteres XML 1.0.
- Se incorporan regresiones para XML truncado/malformado, Unicode, entidades y límites.
- GitHub Actions #49341597595: build, contratos de tipos y 18 pruebas correctas en Node.js 18, 20, 22 y 24 (72 ejecuciones).

### Límites ZIP y seguridad de relaciones OOXML
- Se rechazan nombres de entrada absolutos, con traversal, separadores ambiguos, caracteres de control o codificación UTF-8 inválida.
- Se añaden límites configurables para tamaño por entrada, tamaño descomprimido acumulado y número de entradas.
- Los destinos OPC de relaciones DOCX se decodifican y normalizan dentro de la raíz del paquete; se bloquean traversal literal/codificado, esquemas y destinos ambiguos.
- Se invalidan relaciones con Id duplicado y TargetMode fuera de la especificación.
- Regresiones de rutas y límites añadidas. GitHub Actions #49342663679: build, tipos y 20 pruebas correctas en Node.js 18, 20, 22 y 24 (80 ejecuciones).

### Corrección de expresiones de rutas
- La primera matriz de la validación de rutas detectó un escape excesivo en los literales de control y separadores; las entradas DOCX válidas con barras normales quedaban rechazadas.
- Se ajustaron los patrones y el fixture ahora comprueba una sola barra invertida. Nueva matriz pendiente.

### Validación integral de registros locales ZIP
- El constructor comprueba cada cabecera local, nombre, flags, método, CRC, tamaños y descriptor de datos antes de exponer el paquete.
- Se detectan registros truncados, descriptores incompatibles y solapamientos entre registros locales, incluso en entradas que la conversión no solicite.
- Se añade una regresión que daña una entrada no solicitada.
- GitHub Actions #49343052155: build, tipos y 21 pruebas correctas en Node.js 18, 20, 22 y 24 (84 ejecuciones).

### Validación de medidas numéricas OOXML
- Los atributos numéricos ahora aceptan enteros decimales seguros, no Infinity, exponentes, hexadecimales ni valores fuera del rango seguro.
- Las columnas y sus separaciones se validan; valores inválidos generan advertencias y usan valores predeterminados seguros.
- Se añade una regresión de geometría no finita y columnas malformadas.
- GitHub Actions #49343537485: build, tipos y 22 pruebas correctas en Node.js 18, 20, 22 y 24 (88 ejecuciones).

### Validación estructural de perfiles ICC
- Se valida el tamaño declarado, el espacio PCS, el número de etiquetas y los rangos de offset/tamaño de cada etiqueta.
- Se rechazan firmas de etiqueta duplicadas, tablas truncadas y perfiles con rangos fuera del archivo.
- Las curvas ICC verifican sus longitudes antes de reservar memoria o leer tablas; se evita que un recuento corrupto provoque asignaciones descontroladas.
- Se añaden regresiones de tamaño, tabla, offsets y duplicados.
- GitHub Actions #49344099064: build, tipos y 23 pruebas correctas en Node.js 18, 20, 22 y 24 (92 ejecuciones).

### Validación de opciones del motor PDF
- Se validan dimensiones de página, orientación, márgenes, sangrado y fecha antes de crear objetos PDF.
- Se rechazan páginas sin área imprimible y configuraciones de columnas con anchos/separaciones imposibles.
- Los perfiles ICC CMYK se analizan estructuralmente antes de incrustarlos; la gestión de color exige perfiles RGB/CMYK en el espacio correspondiente.
- Se añaden regresiones para entradas inválidas.
- GitHub Actions #49344527941: build, tipos y 24 pruebas correctas en Node.js 18, 20, 22 y 24 (96 ejecuciones).

### Pruebas estructurales PDF/A y PDF/X
- Se comprueban las revisiones PDF/A-1b, PDF/A-2b y PDF/A-3b: versión PDF, output intent sRGB, perfil ICC incrustado, XMP y parte/conformidad.
- Se comprueban PDF/X-1a, PDF/X-3 y PDF/X-4: versión, OutputIntent, condición FOGRA39 y los metadatos XMP específicos de PDF/X-4.
- Son comprobaciones estructurales del archivo generado; no sustituyen una validación normativa externa veraPDF.
- GitHub Actions #49344844261: build, tipos y 26 pruebas correctas en Node.js 18, 20, 22 y 24 (104 ejecuciones).

### Validación normativa PDF/A en CI
- Se añade un job independiente con veraPDF CLI para validar fixtures PDF/A-1b, PDF/A-2b y PDF/A-3b mediante perfiles explícitos.
- Se publican los PDF de prueba como artefactos de CI para poder inspeccionar fallos.
- GitHub Actions #49345207793: veraPDF devolvió PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b. Los tres fixtures se conservaron como artefactos de la ejecución.
- El job no certifica documentos arbitrarios ni PDF/X; la validación externa PDF/X permanece pendiente.

### Cobertura PDF/A con fuentes y texto Unicode
- Los fixtures veraPDF ahora contienen texto español y griego, con DejaVu Sans TrueType incrustada (regular/negrita), además de XMP y OutputIntent.
- CI instala la fuente reproducible en el runner antes de generar los documentos; la matriz veraPDF verifica así también las reglas de incrustación y mapeo de fuentes.
- GitHub Actions #49345778457: PASS en veraPDF para PDF/A-1b/2b/3b con texto español/griego y DejaVu Sans TrueType incrustada.

### Límites de memoria en LUT ICC
- Las curvas se leen dentro del rango del tag, no solo dentro del buffer completo.
- Se acotan canales, rejillas, tablas y cantidad total de valores CLUT antes de reservar memoria.
- Los LUT mft1/mft2 y mAB/mBA comprueban offsets y tamaños contra el tag contenedor y validan compatibilidad de canales.
- Se añade una regresión de curva truncada y recuento hostil.
- GitHub Actions #49346255493: 27 pruebas correctas en Node.js 18/20/22/24 (108 ejecuciones) y veraPDF PASS para PDF/A-1b/2b/3b con texto Unicode y fuentes incrustadas.

### Pruebas con perfil CMYK real y PDF/X
- Se incorpora FOGRA39L CMYK del paquete colord-data; se parsean sus LUT A2B/B2A y se ejecuta una conversión CMYK→XYZ→RGB.
- Se generan fixtures PDF/X-1a, PDF/X-3 y PDF/X-4 con FOGRA39 incrustado, fuentes TrueType y texto Unicode.
- qpdf --check pasó para los tres archivos. CI #49347004417 también validó los LUT A2B/B2A de FOGRA39 y la conversión CMYK→XYZ→RGB.
- La validación normativa PDF/X sigue pendiente; qpdf no certifica PDF/X.

### Integración DOCX con fixtures reales
- Se añade una regresión de extremo a extremo para los ocho documentos DOCX de `pruebas/` y `ejemplos/`: lectura OOXML, construcción del modelo, renderizado PDF y comprobación estructural básica. La fuente DejaVu Sans se instala explícitamente en la matriz de CI.

### DOCX: saltos de sección a columna siguiente
- Implementación de `nextColumn` conforme a OOXML: salto explícito de columna y actualización de columnas, sin crear una página adicional.
- Regresión automatizada con documento OOXML mínimo; CI pendiente.

### DOCX: secciones en páginas pares e impares
- Se respetan los tipos de sección OOXML `oddPage` y `evenPage`, insertando página de compensación solo cuando la paridad lo exige.
- Pruebas automatizadas de ambos escenarios; CI pendiente.


### DOCX: encabezados y pies por sección
- Se cargan las partes de encabezado y pie de cada sección usando sus relaciones OPC propias.
- Las secciones sin referencia heredan el encabezado/pie de la sección previa y el renderizador usa el contenido de la sección activa.
- Prueba OOXML de secciones independientes e herencia; CI pendiente.

- La asociación sección/página se conserva hasta la serialización PDF para evitar aplicar globalmente el encabezado/pie de la última sección.


### DOCX: encabezados y pies de primera página y páginas pares
- Se soportan referencias `first` y `even`, `w:titlePg` y `w:evenAndOddHeaders`, con herencia de variantes por sección.
- Selección de encabezados/pies según página inicial de sección y paridad física. Pruebas OOXML añadidas; CI pendiente.


### DOCX: paginación de tablas
- La repetición de encabezados respeta el grupo inicial contiguo `w:tblHeader`; no repite filas marcadas más adelante en el cuerpo.
- Se evita repetir encabezados cuando encabezado + fila no caben en una página nueva. La división interna de filas continúa pendiente.


## Endurecimiento del decodificador PNG
- Validación de firma, límites y CRC de chunks, orden básico y tipos críticos.
- Límites de dimensiones y memoria, expansión zlib acotada por el tamaño calculado, comprobación de filtros, pasadas Adam7, paletas e índices.
- Soporte correcto de transparencia tRNS en escala de grises y RGB.
- Regresiones de corrupción, truncamiento, límites, perfiles iCCP y transparencia.

## Endurecimiento del decodificador GIF
- Validación de GIF87a/GIF89a, dimensiones, tablas de color y subbloques.
- Validación LZW de códigos, cadenas, diccionario y longitud de salida; se exige EOI.
- Corrección de transparencia GCE y de alfa para cuadros desplazados/parciales.
- El alcance sigue siendo el primer cuadro; la composición de animaciones multicuadro no está implementada.


## Endurecimiento del decodificador BMP
- Validación de cabecera DIB, tamaño declarado, planos, dimensiones, offset, stride y bytes de píxeles.
- Límite de 12 millones de píxeles, validación de paletas e índices.
- Soporte de RGB555 de 16 bits y bitfields de 16/32 bits con máscaras contiguas y no superpuestas.
- Regresiones para imágenes RGB, truncamiento, dimensiones abusivas y profundidades inválidas.
- CI #49368457205: Node.js 18/20/22/24, veraPDF y qpdf aprobados.


## Endurecimiento del lector JPEG
- Validación de límites y longitudes de segmentos, estructuras SOF/SOS, dimensiones y factores de muestreo.
- Límite de 12 millones de píxeles para el decodificador.
- Validación de secuencias ICC APP2, orden, duplicados y tamaño máximo de perfil.
- Pruebas de regresión de cabeceras, segmentos truncados y dimensiones abusivas.
- CI #49369309447: Node.js 18/20/22/24, veraPDF y qpdf aprobados.


## Pruebas de límites XML DOCX
- Ampliada la regresión de profundidad XML para comprobar el documento principal y partes auxiliares: configuración, estilos, numeración, tema y metadatos.
- Se mantiene la comprobación de que un DOCX mínimo válido continúa convirtiéndose.


## Compatibilidad de combinaciones verticales DOCX
- El seguimiento de `w:vMerge` ahora respeta el desplazamiento de columnas omitidas indicado por `w:gridBefore`.
- Se validan los valores de `gridBefore` como enteros seguros no negativos, con advertencia y normalización a cero cuando son inválidos.
- Añadida una regresión que verifica una continuación vertical válida desplazada y el rechazo de un desplazamiento inválido.

### Renderizado de tablas DOCX con columnas omitidas
- La posición real de cuadrícula derivada de `w:gridBefore` ahora se utiliza también en la geometría PDF: desplazamiento horizontal, ancho de celda y bordes.
- La detección de continuidad vertical consulta la posición real, evitando que el análisis OOXML y el renderizado discrepen.
- Se amplía la regresión para comprobar las posiciones `gridStart`. CI pendiente.

### Validación de `w:gridAfter` en tablas DOCX
- Se valida el número de columnas omitidas al final de cada fila (entero entre 0 y 1000).
- Se advierte ante valores inválidos o filas cuya extensión total supera la cuadrícula `w:tblGrid` declarada.
- Se agregan pruebas para casos válidos, negativos, decimales, fuera de rango y desbordamientos combinados con `w:gridBefore`. CI pendiente.


- DOCX: respeta `w:cantSplit` al dividir filas de tablas entre páginas.


### Filas DOCX `w:cantSplit` más altas que una página
- Se conserva la indivisibilidad de una fila marcada cuando su contenido cabe en el área imprimible de una página nueva.
- Cuando la fila completa supera esa área, se permite el fraccionamiento seguro entre bloques de celda para evitar que el contenido desborde la página.
- Regresión con 24 párrafos en una fila: se conserva todo el contenido y la fila se distribuye entre páginas. GitHub Actions #49387318883 pasó 57/57 pruebas en Node.js 18, 20, 22 y 24.

### Bordes de tablas con `w:gridBefore` y `w:gridAfter`
- Se dibujan los bordes exteriores y los segmentos horizontales que atraviesan las columnas omitidas al inicio o al final de una fila.
- Se añade una prueba de regresión para filas con huecos a ambos lados de la celda. Verificada en CI #49389552668: 58/58 pruebas en Node.js 18/20/22/24; veraPDF PASS para PDF/A-1b/2b/3b y qpdf --check PASS para los fixtures PDF/X.


### Filas DOCX sin celdas explícitas
- Las filas sin elementos `w:tc` pero con cuadrícula omitida conservan el contorno de tabla: bordes superior, inferior, izquierdo y derecho.
- Se añade una prueba de regresión que inspecciona los segmentos geométricos emitidos por el renderizador y utiliza las coordenadas reales de la cuadrícula DOCX (100 pt para dos columnas de 1000 twips).


### Filas omitidas dentro de tablas DOCX
- Nueva regresión para una fila central sin celdas explícitas: verifica los dos segmentos horizontales interiores y la continuidad de los bordes laterales de la tabla.

- El fixture de fila vacía intermedia ahora declara fuentes DejaVu explícitas para ejecutarse igual en todos los runners.


## PDF/X: preflight estructural adicional

- Se incorpora `scripts/preflight-pdfx-structure.mjs` a la CI tras generar los fixtures FOGRA39.
- Comprueba por separado PDF/X-1a, PDF/X-3 y PDF/X-4: versión PDF, OutputIntent GTS_PDFX, ICC CMYK de cuatro componentes, identificadores XMP/Info, `/Trapped`, MediaBox/TrimBox/BleedBox y fuentes incrustadas.
- Rechaza máscaras y estados de transparencia en PDF/X-1a y PDF/X-3.
- Cada perfil incluye una variante negativa de fixture con `/Trapped` inválido que debe ser rechazada.
- Estas verificaciones son estructurales, no una validación normativa ISO 15930. Acrobat Preflight o callas pdfToolbox siguen pendientes; no se declara certificación PDF/X.


### PDF/X: acciones interactivas y formularios
- El preflight recorre los objetos PDF indirectos y rechaza diccionarios de acción interactiva (JavaScript, URI, Launch, formularios enviados/restablecidos y otras acciones) y cualquier /AcroForm en PDF/X-1a, PDF/X-3 y PDF/X-4.
- Se agregan controles negativos sintéticos para acciones JavaScript, URI, Launch y formularios.
- Se documenta que veraPDF valida PDF/A y PDF/UA, no PDF/X; su ejecución no se usa como certificación PDF/X. La validación normativa independiente de PDF/X sigue pendiente.


### Integración opcional de preflight callas PDF/X
- Se añade `scripts/preflight-pdfx-callas.mjs` y `npm run preflight:pdfx:callas` para ejecutar perfiles externos KFPX de verificación PDF/X-1a, PDF/X-3 y PDF/X-4 con callas pdfToolbox CLI.
- El runner usa `--analyze` para impedir fixups y trata advertencias o errores como fallo estricto; requiere ejecutable licenciado y perfiles KFPX configurados mediante variables de entorno.
- La integración está implementada, pero no ejecutada por falta de licencia/binario y perfiles externos disponibles en el entorno CI actual.


### PDF/X: verificación de objetos de catálogo reales
- Se evita que coincidencias de texto en streams u objetos ajenos puedan simular un OutputIntent válido: ahora se resuelve el `/Catalog` y se exige exactamente un `/OutputIntent` real con `/S /GTS_PDFX`, condición de salida y perfil ICC CMYK incrustado.
- Se validan desde el trailer y los objetos referenciados el diccionario `/Info`, identificadores `/ID` y stream XMP `/Metadata /XML`, además de las comprobaciones de contenido ya existentes.
- Se añade un fixture sintético que demuestra el rechazo de un Catalog sin OutputIntent, aunque el PDF contenga otros objetos.


### PDF/X: decodificación de strings del formato qpdf JSON
- La primera CI con comprobaciones de Catalog detectó que qpdf representa strings Unicode con el prefijo `u:` (y cadenas binarias con `b:`); el comparador de metadatos esperaba el texto ya decodificado.
- Se añade decodificación explícita antes de comparar OutputConditionIdentifier, Info y los identificadores de archivo, y se ajusta el fixture sintético para reproducir la representación real.
- La tanda anterior pasó Node.js 18/20/22/24, pero el preflight estructural falló en esta comprobación; la corrección queda pendiente de una nueva ejecución completa de CI.


### PDF/X: corrección de aserción del control RGB en apariencias
- La ejecución CI detectó que el preflight rechazaba correctamente el operador `rg` en una apariencia PDF/X-1a, pero el test negativo comparaba un texto de diagnóstico distinto (`operador RGB` frente a `operador de color RGB`) y propagaba el error esperado como fallo.
- Se alinea la aserción con el diagnóstico real. Se conserva la detección del operador RGB y se mantienen las pruebas de cadenas literales, comentarios, cadenas hexadecimales e imágenes inline para evitar falsos positivos.


### PDF/X: tintas, sobreimpresión y máscaras de imagen
- Se valida la estructura de espacios `/Separation` y `/DeviceN`, sus nombres de colorantes, tint transforms y atributos `/NChannel` (restringidos a PDF/X-4).
- Se comprueban los tipos de `/OP` y `/op`, el rango de `/OPM` y el diccionario real del recurso `/GSov` de cada página.
- Se incorporan comprobaciones de XObject de imagen: dimensiones, profundidad de bits, `/ImageMask`, `/Mask`, `/SMask` y `/SMaskInData`, con restricciones por perfil.
- Se agregan fixtures sintéticos positivos y negativos para colorantes, sobreimpresión y máscaras.


### CI PDF/X — verificación estructural ampliada
- El run de PR #49506288339 completó correctamente Node.js 18/20/22/24, generación de fixtures, veraPDF PDF/A-1b/2b/3b, qpdf y preflight estructural PDF/X-1a/3/4, incluidos controles negativos de color, tintas, overprint, imágenes y transparencia.
- El resultado no es certificación PDF/X independiente; callas permanece pendiente de instalación licenciada y perfiles KFPX.


### Integración callas: análisis de colorantes de imagen
- El runner callas añade `--uncompressimg` junto con `--analyze` para que las comprobaciones de colorantes puedan analizar los datos de imagen, sin aplicar fixups ni modificar los fixtures.
- La opción puede incrementar el tiempo de análisis; el CLI aplica un timeout de 180 segundos por fixture.


### Estado ampliado del preflight PDF/X — 15-12-2026

El preflight estructural comprueba ahora, además de Catalog/OutputIntent/ICC/XMP/Info/cajas/fuentes, acciones y formularios, espacios de color según el OutputIntent CMYK, ICCBased `/N` (1/3/4), tintas `/Separation` y `/DeviceN`, consistencia de alternativos y tint transforms de cada Separation repetida, sobreimpresión `/OP`/`/op`/`/OPM`/`/GSov`, máscaras `/ImageMask`/`/Mask`/`/SMask`, anotaciones fuera de TrimBox/ArtBox, archivos incrustados, streams externos, LZW, imágenes alternativas, curvas de transferencia, PostScript XObjects y restricciones de capas/transparencia por perfil. PDF/X-1a/3 rechazan grupos de transparencia; PDF/X-4 los admite. DeviceRGB directo se rechaza en los tres perfiles porque el OutputIntent de los fixtures generados es CMYK; los espacios gestionados Lab/CalRGB/ICCBased RGB se tratan según el perfil.

**Estado de CI:** en el run PR #49511186887, Node.js 18/20/22/24, generación de fixtures, veraPDF PDF/A-1b/2b/3b y `qpdf --check` finalizaron correctamente. El preflight estructural llegó a validar los tres fixtures base, pero el test de apariencias falló al localizar el objeto Page en el QDF. Se corrigió el escape del patrón de referencias QDF y se simplificó la extracción del ICC usando el objeto real resuelto desde el JSON de qpdf; la nueva ejecución debe confirmar ambas correcciones. La integración callas sigue pendiente de binario/licencia y perfiles KFPX externos; no se declara certificación PDF/X.


### CI verificada — PR run #49512061244

- Node.js 18, 20, 22 y 24: PASS (compilación y pruebas).
- Generación de fixtures PDF/A y PDF/X: PASS.
- veraPDF PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS.
- `qpdf --check` en los tres fixtures PDF/X: PASS.
- Preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4: PASS; también pasan los controles negativos independientes de metadatos, ICC, cajas, fuentes, transparencia, DeviceRGB, apariencias, anotaciones, archivos incrustados, LZW, transfer curves, capas, tintas planas, tint transforms, sobreimpresión y máscaras.
- El job de callas quedó omitido por falta del CLI licenciado y perfiles KFPX. Por ello, este PASS no equivale a certificación independiente ISO 15930; el estado de los tres perfiles sigue siendo «preflight estructural automatizado aprobado, preflight normativo externo pendiente».


### PDF/X: integridad estructural del perfil ICC — 15-12-2026

- Se valida la versión ICC (v2/v4), el tamaño declarado y la tabla completa de etiquetas del perfil de salida.
- Se rechazan tablas truncadas, firmas duplicadas/no imprimibles, offsets desalineados, bloques fuera de rango y solapamientos parciales; se permiten etiquetas que compartan exactamente el mismo bloque.
- Se agregan controles negativos sintéticos para las estructuras ICC inválidas. Esta comprobación no constituye certificación ISO 15930 ni evaluación colorimétrica.


### PDF/X: comprobación de streams de programas tipográficos — 15-12-2026

- Los programas `/FontFile`, `/FontFile2` y `/FontFile3` deben ser streams indirectos incrustados con `/Length` entero positivo.
- Los glifos Type3 deben resolver a streams CharProc con longitud entera no negativa; se permiten streams vacíos para glifos sin dibujo.
- Añadidas pruebas para referencias no-stream, longitudes ausentes y programas vacíos.


### PDF/X: validación de máscaras color-key — 15-12-2026

- Las máscaras /Mask por rangos deben declarar exactamente dos límites por componente de color.
- Los límites deben ser enteros dentro del rango permitido por /BitsPerComponent, con mínimo menor o igual al máximo.
- Se resuelven espacios DeviceGray/RGB/CMYK, alias de recursos, ICCBased, Indexed, Separation y DeviceN.
- Añadidas pruebas positivas y negativas para cantidad de valores, límites fuera de rango, rangos invertidos y fracciones.


- Las máscaras stencil indirectas `/Mask` se validan como imágenes `/ImageMask true` de un bit, sin `/ColorSpace` y con dimensiones coincidentes con la imagen principal.
- Añadidos controles negativos para dimensiones discordantes y declaración indebida de ColorSpace.


- `/OPM` debe ser un valor numérico entero (no una cadena numérica) y solo puede ser 0 o 1.
- Añadida prueba negativa para `/OPM` representado como texto.


### PDF/X: validación de tint transforms — 15-12-2026

- `/FunctionType` debe ser un entero PDF válido; no se aceptan cadenas numéricas.
- En funciones tipo 2 se valida `/Domain` finito y ordenado, `/N` positivo y `/C0`/`/C1` finitos con igual cantidad de componentes, incluidos sus defaults.
- Se agregan regresiones negativas para tipo textual, exponente cero, vectores incompatibles y dominio invertido.
- Los tipos 0, 3 y 4 todavía necesitan validación específica completa; no se declara conformidad PDF/X certificada.


### PDF/X: funciones de tint transform tipo 0, 3 y 4 — 15-12-2026

- FunctionType 0: valida stream, /Domain, /Range, /Size, /BitsPerSample y dimensiones de /Encode y /Decode.
- FunctionType 3: valida /Functions, /Bounds y /Encode, y recorre subfunciones recursivamente con límite de profundidad.
- FunctionType 4: exige /Range y stream calculador.
- FunctionType 2 y 3 requieren un único intervalo /Domain; se agregan casos negativos para streams y parámetros ausentes o incoherentes.
- El programa PostScript de FunctionType 4 todavía no se interpreta ni se evalúa semánticamente; no equivale a certificación normativa.


## PDF/X: coherencia de salida en funciones stitching — 2026-12-15
- FunctionType 3 comprueba el intervalo de entrada de cada subfunción, la igualdad de sus dimensiones de salida y la coherencia de /Range cuando se declara.
- Se agregan fixtures válidos e inválidos para detectar subfunciones que producen distinto número de componentes.


## PDF/X: validación sintáctica de tint transforms FunctionType 4 — 2026-12-15
- Se analiza el stream decodificado de las funciones calculadoras para detectar operadores desconocidos y procedimientos mal balanceados.
- Se imponen límites de tamaño, tokens y anidamiento, con fixtures positivos y negativos.
- La comprobación no ejecuta el programa ni sustituye la validación PDF/X normativa.

- FunctionType 0: se comprueba la longitud mínima real de los datos muestreados según dimensiones, componentes de salida y bits por muestra; se incorpora una regresión para streams truncados y un límite de 64 MiB.


## PDF/X: coherencia de dimensiones Separation/DeviceN — 2026-12-15
- Se validan las dimensiones de entrada y salida de los tint transforms frente a los colorantes y al espacio alternativo.
- Se admite derivar la aridad de FunctionType 3 desde sus subfunciones cuando `/Range` no está declarado.
- Se agregan regresiones de aridad inválida y se amplía la lista de operadores calculadores reconocidos con `bitshift`.


### PDF/X: cardinalidad exacta de DescendantFonts — 15-12-2026

- Las fuentes Type0 deben declarar exactamente un descendiente CIDFont en `/DescendantFonts`.
- Se rechazan arrays vacíos, arrays con más de un elemento y valores que no sean arrays.
- Se conservan las comprobaciones de tipo `/CIDFontType0` y `/CIDFontType2`, con fixtures positivos y negativos.


### PDF/X: Encoding CMap obligatorio para fuentes Type0 — 15-12-2026

- Se exige `/Encoding` en cada fuente Type0, con valor de nombre CMap o referencia a un stream CMap incrustado.
- Se añaden pruebas positivas para nombres predefinidos y streams, y negativas para valores ausentes, tipos incorrectos y referencias a objetos que no son streams.
- El control es estructural: todavía no interpreta los codespaces ni los mappings del CMap.


## PDF/X: integridad de transformaciones ICC RGB — 2026-12-15

- El lector ICC ya no intenta construir silenciosamente una transformación matricial RGB cuando falta alguna de sus seis etiquetas XYZ/TRC: rechaza el perfil con la lista de etiquetas ausentes.
- Las etiquetas XYZ de una transformación matricial deben declarar el tipo de dato `XYZ ` y tener el tamaño mínimo; los perfiles RGB basados exclusivamente en LUT siguen admitidos.
- Se añade una regresión negativa sobre un perfil sRGB con una etiqueta TRC ausente. Esta validación del parser no sustituye un preflight PDF/X independiente.


## PDF/X: validación numérica de curvas ICC — 2026-12-15

- Las curvas TRC ICC `curv` y `para` se comprueban en el dominio normalizado antes de usarse: deben ser finitas, no decrecientes y permanecer en el rango [0, 1].
- Se rechazan gammas nulos o negativos, que podían producir conversiones degeneradas o no invertibles.
- Se añade una regresión negativa sobre un perfil sRGB manipulado para incluir una curva inválida. No sustituye la validación PDF/X independiente.


## PDF/X: bytes reservados en curvas ICC — 2026-12-15

- El parser verifica que los cuatro bytes reservados de las etiquetas ICC `curv` y `para` sean cero antes de interpretar la curva.
- Se añade una prueba negativa que altera esos bytes en el TRC de un perfil sRGB.


## PDF/X: bytes reservados en etiquetas XYZ ICC — 2026-12-15

- Se comprueba que el campo reservado de las etiquetas de tipo `XYZ ` sea cero antes de leer sus componentes fijos.
- Se añade una regresión negativa sobre el tag `rXYZ` del perfil sRGB de prueba.


## PDF/X: validación de entradas en conversiones ICC — 2026-12-15

- Las conversiones ICC públicas rechazan vectores con cantidad de canales incorrecta, componentes no finitos o valores fuera de [0,1].
- La conversión de buffers de píxeles verifica que su longitud sea múltiplo del número de canales antes de reservar o procesar la salida.
- Se añaden pruebas de regresión positivas y negativas para vectores RGB y buffers entrelazados.


## ICC: soporte de perfiles de escala de grises — 2026-12-15

- Se corrige la comparación de la firma de espacio `GRAY` (cuatro bytes), que impedía activar el lector de `kTRC`.
- Se implementa la conversión de XYZ D50 a perfiles grises mediante luminancia Y e inversión de la curva TRC.
- Las transformaciones con entrada de un canal ejecutan la ruta directa y ya no intentan evaluar una CLUT RGB/CMYK inexistente.
- Se añaden pruebas de perfil gris mínimo, conversión bidireccional y buffers de 8 bits.


## ICC: respetar el blanco de medio en perfiles grises — 2026-12-15

- Las conversiones de perfiles ICC GRAY con matriz/TRC ahora utilizan el punto blanco de medio `wtpt` para mapear escala de grises a XYZ D50, en vez de asumir un D50 fijo.
- La conversión inversa normaliza la luminancia con el componente Y del mismo `wtpt`.
- Se valida la firma, longitud, campo reservado y valores XYZ del punto blanco cuando está presente; se conserva D50 como compatibilidad para perfiles grises heredados sin esa etiqueta.
- Se agregan pruebas de ida y vuelta con blanco no D50 y casos negativos de `wtpt` malformado.


## ICC: interpolación CLUT de uno y dos canales — 2026-12-15

- Se incorpora interpolación lineal para CLUT ICC de una dimensión y bilineal para CLUT de dos dimensiones; se mantiene la interpolación tetraédrica para tres dimensiones y la extensión de cuatro dimensiones.
- Esto habilita rutas LUT de perfiles ICC GRAY (A2B/B2A) que antes eran aceptadas por el parser pero fallaban al evaluar su CLUT.
- Se agrega un perfil gris sintético mft1 con A2B0/B2A0 para probar conversión de color y buffers de píxeles de extremo a extremo.


## ICC: matriz y codificación PCS de LUT mft1/mft2 — 2026-12-15

- El lector mft2 ahora interpreta PCS XYZ con codificación XYZ de 16 bits y aplica la matriz 3×3 en el flujo PCS→dispositivo antes de las curvas de entrada.
- Se rechazan LUT mft1 con PCS XYZ, cuya codificación PCS XYZ de 8 bits no está definida por ICC. También se validan los bytes reservados y que la matriz sea identidad cuando la entrada no es PCS XYZ.
- Se agregan pruebas de regresión con un perfil GRAY/XYZ mft2 que requiere una matriz no identidad para producir el valor esperado.


## ICC: corregir el pipeline mBA para perfiles de salida multicanal — 2026-12-15

- En transformaciones PCS→dispositivo, las curvas M del tag mBA corresponden a los tres canales PCS que entran en la CLUT, no al número de canales del dispositivo de salida.
- La matriz 3×4 de mBA ahora se acepta para salidas CMYK (tres canales PCS de entrada y cuatro canales de dispositivo), sin imponer erróneamente tres canales de salida.
- Se agrega una regresión sintética de perfil CMYK/XYZ mBA con curvas B/M/A y matriz, que verifica la salida de cuatro canales.


## ICC: endurecer encabezados mAB/mBA y CLUT — 2026-12-15

- Se validan los bytes reservados del encabezado de LUT mAB/mBA.
- Los offsets de bloques B, Matrix, M, CLUT y A deben estar alineados a cuatro bytes y dentro del tag.
- Se comprueban los bytes reservados del encabezado CLUT y que las dimensiones de rejilla no utilizadas estén a cero.
- Se agregan pruebas negativas para encabezado, CLUT, dimensiones sobrantes y offset desalineado, conservando el caso positivo CMYK mBA.


- La lectura de mAB/mBA ahora calcula los intervalos ocupados por las curvas B/M/A, la matriz y la CLUT y rechaza bloques internos solapados, con una prueba negativa específica.


- El pipeline mAB/mBA también rechaza omitir la CLUT cuando los números de canales de entrada y salida difieren; sin esa etapa no existe una transformación válida entre, por ejemplo, PCS RGB y dispositivo CMYK. Se añade una regresión para este caso.


## ICC: campo reservado de curvas paramétricas — 2026-12-15

- Se valida el campo reservado de 16 bits de las etiquetas `para` conforme a ICC.1:2022, además del campo reservado común de 32 bits.
- Se agrega un perfil sintético válido con curva paramétrica y una variante negativa que altera únicamente esos dos bytes.


## ICC: recorte de salida en curvas paramétricas — 2026-12-15

- Las curvas ICC paramétricas ahora recortan los resultados al intervalo normalizado [0,1], en lugar de rechazar perfiles cuyo resultado matemático sale de ese rango.
- Se añade una regresión sintética FunctionType 2 con salida superior a 1 para comprobar que el perfil se acepta y aplica el recorte definido por ICC. Se mantienen los controles de finitud y monotonía tras el recorte.


## ICC: rechazar dominios paramétricos indefinidos — 2026-12-15

- Las curvas paramétricas FunctionType 1–4 ahora rechazan el parámetro `a` no positivo, que puede hacer indefinida la rama de potencia.
- FunctionType 3/4 rechaza `d < -b/a`, condición que ICC.1:2022 identifica expresamente como capaz de producir valores complejos o indefinidos.
- Se agregan pruebas negativas para `a = 0`, `a < 0` y umbral inválido, más un caso positivo de referencia.


## PDF/X: rangos y contadores de CMaps incrustados — 2026-12-15

- El preflight de CMaps de fuentes Type0 conserva los strings hexadecimales como tokens y valida los contadores declarados en `begincodespacerange`, `begincidchar` y `begincidrange`.
- Se comprueban la longitud de los códigos, el orden de los rangos, la cantidad exacta de entradas, los CID dentro de rango y el destino máximo de los rangos CID.
- Se exige estructura `begincmap/endcmap` balanceada, sin bloques anidados, duplicados ni cierres fuera de orden.
- Cuando el programa contiene `usecmap`, el operando debe coincidir con el `/UseCMap` resuelto del diccionario, incluidas referencias indirectas.
- Se añadieron casos sintéticos positivos y negativos para contadores incorrectos, rangos de longitud desigual, CID fuera de rango y discrepancias `usecmap`.
- La comprobación es sintáctica/estructural; no demuestra equivalencia semántica de todos los mappings ni reemplaza un preflight PDF/X independiente.


## PDF/X: coherencia de mappings CID y codespaces — 2026-12-15

- Los mappings `begincidchar` y `begincidrange` deben quedar contenidos en un rango `begincodespacerange` de igual longitud de código.
- Se rechazan rangos de códigos fuente solapados y mappings CID sin codespace compatible.

- Los códigos CMap deben medir entre uno y cuatro bytes; también se rechazan rangos codespace solapados.
- Se amplían los casos negativos con códigos fuera de codespace y mappings solapados.
- El control sigue siendo estructural: no resuelve cada CID frente al contenido binario real de la fuente ni evalúa la semántica completa del CMap.

## PDF/X: corrección del fixture ICC de gamut — 2026-12-15

- La matriz Node.js detectó que el negativo de `gamt` cambiaba la cantidad de canales de salida sin ampliar el CLUT, por lo que el parser lo rechazaba antes de llegar a la regla de aridad de gamut.
- El fixture ahora construye una LUT mft1 completa y estructuralmente legible con tres canales de salida; así aísla la condición que pretende probar: `gamt` debe transformar PCS de tres canales en un indicador de un canal.
- La corrección requiere una nueva matriz CI antes de considerarse validada.

## PDF/X: validación de apariencias de anotaciones — 2026-12-16

- El preflight exige que `/AP` incluya `/N` y valida las entradas opcionales `/R` y `/D`.
- Cada apariencia debe resolver a un Form XObject indirecto con `/BBox` de cuatro coordenadas finitas y área positiva; si existe `/Matrix`, debe contener seis números finitos.
- Se validan también los diccionarios de estados de apariencia, con controles positivos y negativos para entradas ausentes, referencias no stream, tipos incorrectos y cajas inválidas.
- Esta inspección estructural complementa la validación de fuentes, espacios de color, imágenes y transparencia de apariencias. No equivale a certificación PDF/X independiente.

## PDF/X: área imprimible de anotaciones y BleedBox — 2026-12-16

- El preflight usa `BleedBox` como límite de exclusión para anotaciones ordinarias cuando está presente; en caso contrario utiliza `TrimBox` o `ArtBox`.
- Las anotaciones `/PrinterMark` deben estar fuera de `TrimBox`/`ArtBox`; `/TrapNet` está exenta de la restricción de ubicación.
- Se valida la geometría de `BleedBox` y se incorporan controles positivos/negativos para los tres escenarios.
- La comprobación es estructural y no sustituye un preflight normativo independiente.

## PDF/X: OutputIntents adicionales — 2026-12-16

- El Catalog puede incluir OutputIntents de otros estándares además del requerido `/GTS_PDFX`.
- Se valida la estructura de cada entrada y se exige exactamente un OutputIntent `/GTS_PDFX`.
- Se agregan pruebas de aceptación para un OutputIntent adicional `/GTS_PDFA1` y de rechazo para dos entradas `/GTS_PDFX`.
- El preflight sigue comprobando el ICC y la identificación XMP/Info del OutputIntent PDF/X, no la de los estándares coexistentes.
- Se añade un control negativo para entradas adicionales malformadas en `/OutputIntents`; las entradas coexistentes se aceptan solo si son diccionarios `/Type /OutputIntent` con `/S` de tipo nombre.

- Corrección adicional: `/TrapNet` queda exenta de la regla de ubicación, conforme a ISO 15930; se añadió un control positivo con `/TrapNet` dentro de `TrimBox`.
- Las pruebas de ubicación de anotaciones se ejecutan en los tres perfiles PDF/X (1a, 3 y 4), incluyendo la excepción TrapNet y los límites de BleedBox/TrimBox.
- Preflight PDF/X: cada elemento de `/Annots` debe resolver a un diccionario PDF; `/Rect` se desreferencia y se valida, admitiendo arrays indirectos válidos y rechazando referencias malformadas.


## PDF/X: flags de impresión de anotaciones — 2026-12-16

- El preflight exige que cada anotación tenga activado el flag PDF /Print y rechaza los flags /Invisible y /Hidden, que impedirían su representación de impresión.
- Se añadieron controles negativos para combinaciones sin /Print y para los bits de invisibilidad/ocultación.
- La ejecución CI de esta revisión queda pendiente; no se declara conformidad normativa independiente PDF/X.


### Corrección de alcance — flags de anotación PDF/X — 2026-12-16

La propuesta anterior de exigir universalmente el bit /Print y rechazar /Invisible y /Hidden se retiró. La evidencia disponible de ISO 15930 indica que un lector PDF/X puede ignorar el flag Print (con la excepción TrapNet); por tanto, imponer esa regla al preflight de PDF/X habría sido más restrictivo que el requisito demostrado. Se conserva la validación de tipo/rango de /F y las restricciones geométricas y de anotaciones ya implementadas. No se modifica el criterio de PDF/A, cuyos requisitos de flags son distintos.


## PDF/X: rango de flags de anotación — 2026-12-16

- `/F` se valida como entero PDF sin signo de 32 bits (0..4294967295), no solo como entero JavaScript no negativo.
- Se añadieron regresiones para valores negativos y superiores al máximo de 32 bits.
- La comprobación es estructural y no impone una interpretación más restrictiva de los flags Print/Hidden que la demostrada por ISO 15930.


## Serialización numérica PDF defensiva — 2026-12-16

- La última frontera de serialización PDF rechaza NaN, ±Infinity y magnitudes que exigirían notación exponencial no admitida por la gramática de números reales PDF.
- Se redondea a tres decimales sin multiplicar previamente por 1000, evitando overflow intermedio en valores grandes.
- Pruebas positivas y negativas para redondeo, cero negativo, no finitos y límites de notación.
- Pendiente CI de la revisión actual; la protección aplica transversalmente a PDF, PDF/A, CMYK y PDF/X.


## Validación de entradas ICC en tiempo de ejecución — 2026-12-16

- `ColorTransform` ahora valida las opciones en runtime: intención de renderizado limitada a perceptual/relative/saturation/absolute y compensación de punto negro estrictamente booleana.
- Las APIs públicas `IccProfile.toXyz()` y `fromXyz()` validan intención y dimensiones/valores finitos de los vectores antes de consultar LUT o curvas.
- Pruebas negativas para intención desconocida, opciones nulas, vector incompleto, NaN, infinito y componentes fuera de [0,1].
- Evita que consumidores JavaScript sin comprobación estática generen conversiones ICC silenciosamente incorrectas.


## Preflight CMYK: visibilidad de conversiones sin ICC — 2026-12-16
- El informe previo identifica cuando formas vectoriales o imágenes RGB se convierten a CMYK mediante la aproximación matemática de respaldo sin perfiles ICC, o cuando una conversión ICC falla y recurre a ese respaldo.
- Se evita presentar una salida CMYK aproximada como conversión colorimétrica de imprenta. PDF/X mantiene el comportamiento estricto y falla en lugar de usar el respaldo.
- Pruebas para formas e imágenes RGB sin ICC.

## PDF/A: fixtures multipágina y vectoriales — 2026-12-16
- Los fixtures de veraPDF para PDF/A-1b, PDF/A-2b y PDF/A-3b ahora incluyen dos páginas, formas vectoriales, líneas y texto Unicode, ampliando cobertura más allá del documento mínimo de una página.


## CSV: lectura estructurada y validación de campos — 2026-12-16
- El conversor estándar ahora usa un parser CSV compartido que reconoce delimitadores entrecomillados, comillas escapadas, campos multilínea, BOM UTF-8 y separadores coma/punto y coma/tabulación.
- Los campos con comillas mal formadas, comillas dentro de texto no entrecomillado y caracteres tras el cierre se rechazan con ubicación de línea y columna, evitando generar tablas silenciosamente corruptas.
- Se añadieron pruebas para casos válidos y entradas mal formadas.


## DOCX: reinicios y redefiniciones de numeración — 2026-12-16
- La lectura de `word/numbering.xml` ahora aplica `w:startOverride` para reiniciar listas desde el valor indicado.
- Se admiten redefiniciones `w:lvl` por instancia `w:num`, incluyendo formato, patrón, inicio y propiedades de párrafo/caracteres.
- Los niveles inválidos y los reinicios no positivos se ignoran con advertencias, evitando alterar silenciosamente la numeración.
- Se añadieron pruebas para reinicios consecutivos, formatos redefinidos y entradas inválidas.

- Ampliada la prueba de conversión vectorial CMYK con ICC para recorrer expresamente PDF/X-1a, PDF/X-3 y PDF/X-4, verificando que los tres usan el perfil OutputIntent y no activan la conversión aproximada.


## DOCX: reinicio de niveles de listas — 2026-12-16
- Se interpreta `w:lvlRestart` en niveles abstractos y redefinidos por instancia, respetando el reinicio predeterminado por el nivel anterior y el valor `0` (no reiniciar).
- Los valores fuera del rango permitido para el nivel se notifican y se ignoran de forma segura.
- Se agregaron regresiones para listas multinivel que reinician por defecto, listas que conservan el contador entre niveles superiores y valores inválidos.

- Se corrigió además la herencia de `w:lvlRestart`: una redefinición parcial `w:lvl` conserva la regla de reinicio del nivel abstracto cuando no declara una propia. Se añadió regresión para este caso.

- DOCX: se incorpora `w:isLgl` (legal numbering). Cuando está activo, los marcadores de todos los niveles referenciados se representan en decimal, incluso si los niveles abstractos usan números romanos o letras. Las redefiniciones por instancia pueden activarlo o desactivarlo y heredan el valor abstracto si no lo especifican. Prueba de regresión incluida.


## Refuerzo de compatibilidad DOCX e ICC — 2026-12-16
- DOCX: se amplían los formatos de numeración con hexadecimal (`hex`), sin marcador (`none`) y dígitos encerrados en círculo (`decimalEnclosedCircle`, rango Unicode precompuesto 1–20; fuera de ese rango se conserva el número decimal).
- ICC: las curvas paramétricas de tipo 3 y 4 rechazan explícitamente pendientes negativas en su tramo lineal inferior; esta condición se valida directamente en los parámetros, sin depender del muestreo de 1024 puntos.
- Se añadieron regresiones para las tres representaciones DOCX y para curvas ICC tipo 3/4 crecientes y decrecientes.

- Ajuste DOCX: `numFmt=none` ahora suprime el marcador completo (incluidos los literales de `lvlText`) en lugar de dejar puntuación residual.


## DOCX: integridad de definiciones de numeración — 2026-12-16
- Se detectan y omiten definiciones duplicadas de `w:abstractNumId`, niveles `w:ilvl`, instancias `w:numId` y redefiniciones `w:lvlOverride`, en vez de sobrescribir silenciosamente la definición anterior.
- Las instancias que apuntan a un `abstractNumId` inexistente se descartan con una advertencia explícita.
- Se conserva de forma determinista la primera definición válida y se agregan regresiones para cada colisión y para referencias huérfanas.


## ICC: regresiones de integridad de tags — 2026-12-16
- Se agregan pruebas para los rangos de datos compartidos por tags ICC: se acepta el alias exacto permitido por el formato, se rechazan los solapamientos parciales y se detectan firmas duplicadas.


## ICC: validación de firmas de etiquetas — 2026-12-16
- El directorio ICC ahora rechaza firmas de etiqueta que no sean exactamente cuatro caracteres ASCII imprimibles antes de registrar rangos o interpretar sus datos.
- Se agregan pruebas para bytes de control, bytes no ASCII y el límite válido del espacio ASCII.


## ICC: límites ASCII de firmas — 2026-12-16
- Se amplía la regresión de firmas ICC para cubrir ambos extremos del rango ASCII imprimible: espacio (0x20) y tilde (0x7E), además de rechazar DEL (0x7F), bytes de control y bytes no ASCII.
- El cambio es de cobertura de pruebas; no modifica el parser ni amplía el rango aceptado.
- CI de esta revisión pendiente.


## CMYK: modo de gestión ICC estricta — 2026-12-16
- Se incorpora `requireIccColorManagement` para exigir un perfil ICC CMYK de destino en la salida CMYK y evitar degradaciones silenciosas a conversiones aproximadas.
- En modo estricto, no se permite desactivar la gestión ICC, los fallos de transformación se propagan como errores y las imágenes CMYK sin perfil ICC de origen se rechazan.
- Los componentes CMYK indicados explícitamente por el usuario se mantienen como valores de dispositivo; el modo de compatibilidad anterior sigue disponible si no se activa la opción y continúa generando advertencias de conversión aproximada.
- Se añaden regresiones para perfil ausente, desactivación de ICC, valores de opción inválidos y operadores DeviceCMYK emitidos con un perfil ICC de destino.
- Validación CI de esta tanda pendiente.


## CMYK: etiquetado ICCBased de objetos — 2026-12-16
- Cuando hay un perfil CMYK de destino y no se está generando PDF/X, los operadores de vectores y texto pasan a usar un espacio ICCBased de cuatro componentes en lugar de dejar los valores CMYK sin caracterizar.
- Las imágenes CMYK convertidas y las que ya coinciden con el perfil de destino usan el mismo espacio ICCBased; las imágenes CMYK sin perfil de origen se rechazan en modo estricto.
- Los espacios Separation y DeviceN usan también el espacio ICCBased como alternativo, manteniendo los colorantes y sus tints separados de los cuatro canales de proceso.
- El preflight cuenta los operadores ICCBased como CMYK y distingue las imágenes CMYK ICCBased. El modo estricto valida perfil de clase Output (prtr), PCS Lab/XYZ y las tablas requeridas para el perfil de salida.
- CI de esta ampliación pendiente.


## CMYK: fixture de integración FOGRA39 — 2026-12-16
- El generador de fixtures de CI incorpora un PDF CMYK independiente de PDF/X, creado con el perfil FOGRA39 real y `requireIccColorManagement` activado.
- El fixture incluye texto y vectores RGB convertidos, imagen RGBA con máscara alfa, tintas Separation y DeviceN. Se comprueba que los objetos usen el espacio ICCBased CMYK de destino y que el preflight no detecte conversión aproximada.
- El job estructural ejecuta `qpdf --check` sobre todos los PDF generados, incluido el nuevo fixture CMYK. Validación CI pendiente.


## CMYK: integridad del ICC de origen en modo estricto — 2026-12-16
- El modo ICC estricto rechaza perfiles ICC incrustados inválidos o cuyo espacio de color no coincide con los componentes reales de la imagen, en lugar de descartarlos y asumir sRGB.
- Se añaden regresiones PNG con perfil ICC corrupto y con un perfil CMYK incrustado en una imagen RGB.
- CI completa de esta revisión pendiente.


## CMYK: gestión ICC de imágenes en escala de grises — 2026-12-16
- Las imágenes JPEG y PNG de un canal ahora pueden convertirse de GRAY a CMYK mediante su perfil ICC de origen y el perfil CMYK de destino.
- En modo estricto, las imágenes grises sin perfil ICC se rechazan en lugar de conservarse como DeviceGray dentro de una salida CMYK.
- En modo de compatibilidad, una imagen gris sin perfil se asigna a tinta K y el preflight emite una advertencia explícita de que no es una conversión colorimétrica ICC.
- Se agregan pruebas con perfil ICC GRAY, casos sin perfil y reporte de fallback K-only. CI de esta ampliación pendiente.


## PDF/A-3b: archivos asociados e incrustados — 2026-12-16
- Se añade la opción `attachments` para PDF/A-3b. Cada archivo exige nombre seguro, Buffer, MIME type y AFRelationship (Source, Data, Alternative, Supplement o Unspecified).
- Los archivos se incrustan como EmbeddedFile con Subtype MIME y Params (Size, MD5 CheckSum y ModDate); FileSpec incluye F, UF, Desc, EF y AFRelationship.
- El catálogo incluye AF y el árbol de nombres Names/EmbeddedFiles con claves ordenadas y límites. PDF/A-1b, PDF/A-2b y los demás perfiles rechazan adjuntos.
- Se agregan pruebas positivas/negativas y el fixture PDF/A-3b de veraPDF incorpora un JSON asociado. Validación CI pendiente.


## CMYK: comparación numérica contra FOGRA39 — 2026-12-16
- El fixture de integración calcula el resultado esperado RGB→CMYK mediante ColorTransform con sRGB y el perfil FOGRA39 real, y compara los cuatro valores emitidos en el operador ICCBased del PDF (tolerancia correspondiente al redondeo PDF a tres decimales).
- La comprobación evita que la presencia de un ICC o de operadores CMYK se confunda con una transformación real; el fixture sigue cubriendo vectores, imágenes, tintas planas y DeviceN.
- CI de la comparación numérica pendiente.

## PDF/X: diagnóstico de prueba de Rect indirecto — 16/12/2026
- La ejecución CI #1108 (run 49751024087) aprobó build y pruebas Node.js 18/20/22/24, y veraPDF PDF/A-1b/2b/3b; falló únicamente el autochequeo del preflight estructural por una expectativa de texto demasiado específica en el control negativo de /Rect indirecto malformado.
- El mensaje real del preflight fue correcto: la anotación no contenía un Rect de cuatro números PDF finitos. Se ajustó la expectativa de la regresión para comprobar ese diagnóstico real, sin cambiar la regla estructural ni relajar el validador.
- La corrección necesita una ejecución CI completa posterior antes de marcarla como validada. callas sigue bloqueado por ausencia de CLI/licencia, perfiles KFPX y runner self-hosted.
- Commit de robustez de la prueba: `2f6af4bc41e1fa1ae59e591aa2b4c1f55f039127`. La regresión compara el fragmento semántico del diagnóstico (`cuatro números PDF finitos`) y no la redacción completa; no cambia el comportamiento del preflight.
- No se encontró una ejecución de GitHub Actions asociada a ese commit al verificar la rama; la nueva prueba queda pendiente de CI y no se marca como PASS.

## Preflight PDF/X: geometría de cajas y anotaciones — 16/12/2026
- `assertAnnotationRules` ahora valida que `TrimBox` (o `ArtBox` cuando no hay `TrimBox`) tenga cuatro coordenadas numéricas finitas y dimensiones estrictamente positivas antes de calcular intersecciones de anotaciones. Esto evita que NaN, cadenas, cajas invertidas o de área cero hagan que la comprobación de área imprimible se omita.
- Se añadieron negativos para cajas invertidas, degeneradas, no finitas y con coordenadas no numéricas; además, se ampliaron los casos de Rect de anotación invertido y de área cero en los tres perfiles.
- Commits: `12b672e739defb821f2170d10d45c01a895f5e1a` (regresiones Rect) y `20a24371277e6d9b7e2c14488b3bfbde638c456b` (validación de TrimBox/ArtBox).
- La nueva punta necesita CI completa; no se marca como PASS hasta verificar Node.js 18/20/22/24, preflight estructural y Kura. callas sigue pendiente por licencia/CLI/perfiles KFPX/runner.


## CMYK/PDF/X: conversión ICC de neutros RGB — 16/12/2026
- Se corrigió `cmykOf`: los colores RGB neutros (R=G=B) ya no se fuerzan directamente a tinta K cuando existe una transformación ICC activa; ahora pasan por el mismo perfil RGB de origen y el perfil CMYK de destino que los demás colores.
- Esto afecta a vectores y texto que usan colores RGB neutros en CMYK gestionado y PDF/X-1a, PDF/X-3 y PDF/X-4. La asignación K-only queda reservada al fallback sin transformación ICC.
- Se añadió una regresión que compara numéricamente los cuatro canales PDF emitidos contra `ColorTransform` para gris RGB en CMYK estricto y los tres perfiles PDF/X.
- Commits: código `92b9ae18129dc3917093767d621b5f24a63cc082`; regresión `e05c385aac5699bdeb4a21667e479825fcd469b2`; correcciones del matcher de prueba `9ac655bc1f8e7048ea3cc85d5ff9a5097ceba3b1` y `3f609f77ffee2e07841d25feb525fef6afd70e03`.
- La ejecución CI asociada al HEAD posterior `b44f23027272aae96f78dffb45fe6bfa100e4f70` quedó en estado `action_required` (run #1277); no se marca la regresión como aprobada hasta que GitHub permita ejecutar los jobs.


## API ICC: validación de opciones en tiempo de ejecución — 16/12/2026
- `PdfDocument` ahora rechaza explícitamente `colorManagement` cuando recibe null, arrays o tipos que no sean booleano/objeto, en vez de fallar después al acceder a sus propiedades.
- Las propiedades `rgbProfile` y `cmykProfile`, cuando se declaran, deben ser Buffer antes de iniciar el parser ICC.
- Se añadieron regresiones para null, array, string y perfiles no Buffer. CI de esta revisión pendiente.


### Resultado de CI para conversión ICC de neutros RGB — 16/12/2026
- GitHub Actions run [#49772894878](https://github.com/CMarcos12/desarrollo2/actions/runs/49772894878), ejecución #1276 sobre el commit de prueba `3f609f77ffee2e07841d25feb525fef6afd70e03`: build/tests Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/X-3/X-4 PASS; Kura 1.4.1 PASS; veraPDF PDF/A-1b/2b/3b PASS.
- callas independiente fue omitido por falta de CLI/licencia/perfiles KFPX/runner. La corrección de conversión ICC de grises RGB sí queda validada por esta ejecución.
- La validación adicional de tipos runtime para `colorManagement` y Buffer ICC se añadió después (commits `68be81c93b7e626ad3aa7808385d766dceecfe97` y `0ee7fd3574e7a569f6177cd9915519e17d0c7879`). Sus ejecuciones #1280/#1281 fueron canceladas por sincronización de commits; queda pendiente CI para esa última ampliación.


## DOCX: validación estricta de w:vMerge — 16/12/2026
- El parser OOXML acepta explícitamente los valores definidos para `w:vMerge`: `restart` y `continue`; el atributo omitido conserva el comportamiento por defecto de continuación.
- Los valores desconocidos ya no se interpretan silenciosamente como continuación vertical. Se ignora la combinación inválida y se añade una advertencia al modelo DOCX.
- Se añadió una regresión para inicio, continuación explícita y valor malformado. La ejecución CI de este commit aún está pendiente.


## DOCX: límites de seguridad para niveles de numeración — 16/12/2026
- OOXML define nueve niveles de numeración (ilvl 0..8). El lector ahora descarta niveles abstractos fuera de ese rango y protege `numberPrefix` frente a niveles de párrafo no válidos.
- Esto evita que un DOCX manipulado use un `ilvl` gigantesco para crear arrays dispersos de contadores y provocar trabajo/memoria desproporcionados durante la conversión.
- Se añadió una regresión con `ilvl=1000000000` tanto en numbering.xml como en el párrafo, comprobando que el documento conserva la numeración normal y reporta el nivel abstracto inválido.
- Commits: implementación `143087a94cf17ad89e9b16355c3033b9eb76370d`; prueba `336fb4f8633f0f60c54d6d2710d46a7938c5397d`; corrección de escape de aserción `1f73660c023d33cd0ce7f46dfb0c0c9c6664780c`.
- La nueva ejecución CI #1296 aún está pendiente; no se declara esta tanda aprobada hasta completar Node.js, veraPDF y PDF/X.


## Motor PDF y DOCX — 16/12/2026
- `PdfDocument.section()` ahora valida tamaño de página, orientación, márgenes y geometría de columnas antes de mutar el documento. Una sección inválida no deja páginas ni dimensiones en estado parcial.
- Al comenzar una sección después de trabajar en columnas, se restauran los márgenes de página completos conservados en `baseM`, en vez de reutilizar los márgenes internos de la columna activa.
- El lector DOCX ahora distingue un `w:ilvl` omitido (nivel cero por defecto) de un valor presente malformado. Niveles negativos, fraccionarios o fuera de 0..8 no generan prefijos y producen advertencias.
- Regresiones nuevas cubren fallos atómicos de secciones, restauración de márgenes y niveles DOCX negativos/no enteros.
- Validación CI de esta tanda pendiente en la ejecución disparada por el último commit; no se declara todavía aprobada.


## Secciones PDF: orientación heredada y regresión de página vacía — 16/12/2026
- Si `section()` no especifica `landscape`, conserva la orientación activa de la sección/documento. Un valor explícito `true` o `false` la reemplaza.
- La prueba de sección confirma que el motor reutiliza la página inicial vacía; ahora inserta contenido antes de exigir que la nueva sección agregue una página, preservando la semántica existente.
- CI #1306 falló en los cuatro Node por una expectativa incorrecta del test (`pageCount` esperaba 2 en una página todavía vacía); no fue un fallo de compilación. La nueva revisión debe validar la corrección del test y la orientación heredada.


## Validación de tablas PDF — 16/12/2026
- `PdfDocument.table()` valida estructura de filas/cabeceras, tamaño de fuente, relleno, coordenada X, ancho total y pesos de columnas antes de iniciar el diseño.
- Rechaza pesos no finitos/no positivos, cantidad de pesos distinta del número de columnas, sumas desbordadas y columnas cuyo ancho no supera el doble del relleno.
- Pruebas negativas verifican que una tabla inválida no mueve el cursor ni agrega páginas; se conserva una prueba positiva de renderizado.


## Endurecimiento de tablas ICC/CLUT — 2026-12-16

- `Clut` valida ahora dimensiones de rejilla, canales de salida, tamaño máximo, longitud exacta del buffer y muestras finitas dentro del intervalo normalizado `[0,1]`.
- `Clut.fromFunction` valida sus parámetros antes de reservar memoria y limita el volumen máximo de muestras; las salidas del callback quedan verificadas por el constructor común.
- Se añadieron pruebas positivas de interpolación y negativas para dimensiones, buffers truncados, valores no finitos y muestras fuera de rango.
- Commits: `ec0303b463700d33d3043be2bb1471a1a7c3aae0` (implementación) y `defad13979355adbb64e4303872083fc737243ad` (pruebas).
- CI del nuevo HEAD aún pendiente; no se afirma que las pruebas estén aprobadas hasta disponer de una ejecución completa.


## Corrección de regresión CLUT ICC — 2026-12-16

- La CI #49777430814 identificó que una prueba antigua de interpolación bilineal usaba muestras `[0,1,2,3]`, fuera del rango normalizado ICC. Se actualizó el fixture a `[0,1/3,2/3,1]` y se conservaron las comprobaciones bilineales con tolerancia numérica.
- `Clut.fromFunction` inicializa ahora cada muestra con `NaN` antes de invocar el callback, de modo que una salida omitida no herede silenciosamente el valor de la muestra anterior.
- Se añadieron pruebas para callbacks que no escriben todos los canales.
- Commits: `b618cba39a3fd23e8d7ae2a264c88454f493b73e`, `0e95f7af825f60c986eee3cac84bb7ec9e565c5f` y `7ff1956e1c410c155e6abe3342088d5f57ddf782`.
- La CI de esta corrección aún debe completarse; la ejecución #49777430814 falló con 140/141 pruebas y no se considera aprobada.

## ICC: validar canales LUT antes de decodificar tablas — 16/12/2026
- La lectura de LUT A2B/B2A comprueba ahora los canales declarados en la cabecera antes de interpretar curvas y CLUT. Un perfil con canales incompatibles se rechaza con el diagnóstico correcto, sin que el desplazamiento de offsets produzca errores secundarios engañosos.
- Corrección motivada por la CI #1339: 143/144 pruebas pasaron; el caso restante modificaba el número de canales de una LUT y el parser intentaba leer las tablas antes de validar ese contrato.
- Nueva CI de esta corrección pendiente; no se declara aprobada hasta que termine la matriz y los preflight.


## Límites de metadatos en archivos asociados PDF/A-3 — 16/12/2026
- Los nombres de archivo se limitan ahora también a 255 bytes UTF-8 después de normalización NFC, no solo a 255 unidades UTF-16.
- Las descripciones se limitan a 4096 bytes UTF-8 y continúan rechazando caracteres de control.
- Se añadieron regresiones para nombres multibyte que exceden el límite codificado, descripciones demasiado largas y metadatos Unicode válidos. CI de esta tanda pendiente.


## DOCX: rechazo de texto ZIP con UTF-8 malformado — 16/12/2026
- `ZipReader.text()` valida la decodificación UTF-8 sin pérdida. Las secuencias inválidas se rechazan explícitamente en lugar de convertirse silenciosamente en U+FFFD.
- Se añadieron pruebas del lector ZIP y de `readDocx()` con una parte XML que contiene bytes UTF-8 inválidos.
- CI de esta ampliación pendiente.


## PDF/X: exigir clase ICC de dispositivo de salida — 16/12/2026
- `IccProfile.validatePdfxOutputProfile()` ahora exige que el perfil ICC del OutputIntent sea de clase `prtr` (output device). Un perfil CMYK de monitor, escáner, enlace o espacio abstracto no caracteriza por sí mismo una condición de impresión y ya no puede pasar esta validación por coincidir únicamente en el espacio de color.
- Se añadieron pruebas para rechazar clases ICC no válidas y comprobar que la clase `prtr` continúa hacia la validación de etiquetas obligatorias.
- Commits: implementación `30f5c58f417726a4c3d872eee2912037646bc338`; pruebas `6823b8a9b79607e9abe5e61f8e4b8d1e896d8a70`. La CI de esta revisión está pendiente.


## Ajuste de validación ICC: separar PDF/X de CMYK estricto — 16/12/2026
- La primera CI del endurecimiento de clase ICC detectó una regresión de alcance: la validación común también se ejecuta en CMYK estricto genérico y cambiaba el diagnóstico esperado para perfiles de destino que no son OutputIntent PDF/X.
- Se separó explícitamente la exigencia de clase `prtr`: permanece obligatoria para PDF/X, mientras que el modo CMYK estricto conserva su validación y diagnóstico propios.
- La ejecución #49786948951 detectó 1 fallo entre 150 pruebas (149 aprobadas). Corrección publicada en `b64a1f9fa7453a4bcf4f19e4df9f7cd1f55ece60` y `8fa7b43f20b6d01b2271fd34075edf4ff28c7eed`. CI de la corrección pendiente.


## Corrección de tipo en validación ICC PDF/X — 16/12/2026
- La CI #49787205268 y la ejecución de documentación #49787253896 detectaron un error TypeScript: `this.spec.pdfx` es un identificador de perfil (`"1a" | "3" | "4"`), no un booleano. La llamada a `validatePdfxOutputProfile` ahora recibe `Boolean(this.spec.pdfx)`, conservando la exigencia `prtr` solo para PDF/X.
- La compilación se detenía antes de ejecutar las pruebas en Node.js 18/20/22/24; los jobs de preflight fueron omitidos por dependencia. La corrección se publica para nueva CI; todavía no se considera aprobada.


## Validación CI tras corregir el tipo de la bandera PDF/X — 16/12/2026
- La ejecución [#49787806264](https://github.com/CMarcos12/desarrollo2/actions/runs/49787806264), sobre el commit `26184055c28ee17c11b5124990e491626ae72e84`, terminó con éxito: Node.js 18/20/22/24 PASS (150/150 pruebas en cada versión), preflight estructural PDF/X-1a/X-3/X-4 PASS, Kura 1.4.1 PASS (tres positivos con cero hallazgos y tres negativos rechazados) y veraPDF PDF/A PASS.
- callas pdfToolbox fue omitido por falta de CLI licenciado, perfiles KFPX y runner self-hosted. Kura es un contraste adicional, no sustituye el preflight normativo independiente; no se declara certificación ISO 15930.
- Después de esa ejecución se publicó `cf388fa7e93747e56bcb924a23c86ba0476e2c77`, que actualiza la distribución ESM/CommonJS generada. Esa revisión posterior requiere su propia ejecución de CI; el PASS citado corresponde al commit anterior y no se extrapola automáticamente al nuevo HEAD.


## Endurecimiento del escritor PDF — 2026-12-16

- `PdfWriter.set()` ahora rechaza números de objeto no enteros, fuera del rango reservado y cuerpos que no sean texto o Buffer; evita alterar silenciosamente una posición inexistente.
- `PdfWriter.build()` verifica que las referencias /Root y /Info apunten a objetos reservados y definidos, y exige un identificador PDF de 16 bytes antes de serializar el trailer.
- Se añadieron regresiones para referencias negativas/fuera de rango, objetos sin definir, identificadores truncados y construcción válida.
- Commits: implementación `9e7cf13fe2f3934dd14c092b56110515785d82f1`; pruebas y ajuste de aserciones `ce70ec933637b56c3969b07e7b84a15f9e395478`, `2cdb1003e1d59cc1d4fe0bd4818a2aa9be4aa39e`.
- La CI de esta tanda está pendiente; no se considera validada hasta que finalice.


## Escritor PDF: validación del token de versión — 2026-12-16

- `PdfWriter.build()` valida ahora el campo público `version` antes de serializar la cabecera. Solo acepta versiones PDF `1.0` a `1.7` y `2.0`; rechaza cadenas vacías, versiones no soportadas, tipos no string y valores con CR/LF que podrían inyectar bytes en el encabezado.
- Se añadieron pruebas positivas para las versiones admitidas y negativas para versiones inválidas y entradas de inyección de línea.
- Implementación: `088338930197cfaf21e69bdfbed94d88468ffc68`; regresiones: `10b0d1ca437ab93e6eeefa4d088d34946ac31df5` y corrección de escapes del fixture: `752e0a65e3943e90e2ae575287a4fffeb507b233`.
- **Validación CI pendiente** para el HEAD de esta tanda. No se extrapolan resultados de ejecuciones anteriores.


## ICC: proteger la inmutabilidad de CLUT — 2026-12-16

- `Clut` conserva ahora sus muestras en un buffer privado. El getter público `data` devuelve una copia defensiva, de modo que modificar el array recibido no altera interpolaciones posteriores.
- La rejilla se copia y congela al construir la CLUT; se evita que cambios en el array original o a través de `grid` cambien strides y resultados después de validar los datos.
- Se agregaron regresiones para mutación de entradas, mutación del snapshot expuesto y modificación de la rejilla.
- Commits: implementación `75ec72486a36c35ac641be361a46cb4d63a75ef0`; pruebas `17e9826df21f1357461cec967ec381ace2f5089b`.
- CI completa para este cambio pendiente; no se declara validado hasta compilar y ejecutar la matriz Node.js y los preflight aplicables.

- Ajuste de tipos de la interpolación tetraédrica: acepta la rejilla de solo lectura sin convertirla ni crear una copia mutable (`fcba220df2de971e6cc27220d02a73559771d0dc`).


## PDF estándar: validación de cadenas Unicode UTF-16 — 2026-12-16

- `pdfText()` valida ahora que las cadenas JavaScript no contengan sustitutos UTF-16 altos o bajos aislados antes de emitir cadenas Unicode PDF UTF-16BE. También rechaza valores que no sean cadenas en tiempo de ejecución.
- Se añadieron regresiones para texto ASCII escapado, caracteres BMP, pares sustitutos válidos (emoji), sustitutos altos/bajos aislados y tipo incorrecto.
- Commits: implementación `5568f01ae0adb0a67de8963807f575e7f4a4b5cf`; pruebas `5388484a7b7d90a28edd54d12324efe879a04e59`.
- CI completa pendiente; la validación debe incluir Node.js 18/20/22/24 y la suite completa.
- Ajuste de los fixtures negativos para que contengan sustitutos UTF-16 aislados reales (no las secuencias de caracteres literales `\\ud800`): commit de prueba `f5bf363a9cd4df12a686abc08621331f83ed88cf`. La ejecución CI sigue pendiente.
- Revisión del caso límite de un sustituto alto al final de la cadena: la comprobación exige ahora explícitamente un siguiente código UTF-16 dentro del rango bajo, evitando que `charCodeAt()` devuelva `NaN` y el caso pase por comparaciones falsas. Commit `508e473c57ea6180f6cc0966988f330df2176de5`.


## Corrección de serialización de texto PDF ASCII — 2026-12-16

- Se corrigió el clasificador de texto imprimible de `pdfText()`: ahora usa el rango ASCII `\\x20–\\x7e` correctamente, en lugar de una clase de caracteres alterada por escapes duplicados.
- El escapado de cadenas literales PDF ahora trata exactamente los delimitadores `(`, `)` y la barra inversa `\\`; los caracteres de control se serializan como Unicode UTF-16BE.
- Regresiones agregadas para paréntesis, una barra inversa, cadena vacía, tabulador, caracteres BMP, emoji y sustitutos aislados.
- Commits: implementación `71afb01226886dde4e881ac6281d6bcd96ca34cb`; pruebas `bd604a5597412e32f5f0bde61761b56094168f97` y corrección de fixtures `d02f90cf54b052880b85f122463e3e513a8cb208`.
- Validación CI de este HEAD aún pendiente; no se marca como probado hasta obtener el resultado de Actions.
- Se sincronizaron los puntos de entrada compilados `dist/pdf.js` y `dist/cjs/pdf.js` con la validación UTF-16 y el escapado corregido para que los consumidores ESM/CommonJS no sigan usando el serializador anterior. Commits de distribución: `85d4a06b59992ea952aa4d44bece2e359f41338f` y `137d83758d9c7457273c03c723eeb9e8cfc1f022`. La compilación automática sigue pendiente de CI.
- Corrección de sincronización: la primera edición manual de `dist` contenía escapes de regex distintos del TypeScript. Se reemplazó el bloque completo tomando la función fuente y adaptando solo la firma; ahora los bloques ESM y CommonJS coinciden exactamente con `src/pdf.ts` tras normalizar la firma. Commits finales de distribución: `70f8de8a0ec7d2f61357872b0ba061aeb250698d` y `084a988613cf6751b704233e7b5e8c6df71b2c37`. La sincronización exacta fue comprobada leyendo los tres archivos desde GitHub; esto no sustituye la compilación ni la ejecución de pruebas.


## Gestión ICC: opciones de transformación inmutables — 2026-12-16

- `ColorTransform` valida y captura `intent` y `blackPointCompensation` en una copia congelada. Mutar después el objeto de opciones del llamador ya no puede cambiar el comportamiento de una LUT construida ni producir una discrepancia entre la LUT y la compensación de punto negro.
- Regresión agregada: cambia ambas propiedades del objeto original después de crear la transformación y verifica que la conversión mantiene el mismo resultado.
- Commits: implementación `aa2995965638ac724589674d6feed464709d400a`; prueba `6aa255272b54fa6bbcce6c3369cd29fa48b8ff81`; ESM `2e199d3cfe9de1fec280a12874fbd4733c9792f6`; CommonJS `bc7bf8f84df5282ef94b02bb0fab6a12b6e9a64d`.
- Validación CI y matriz Node.js aún pendientes; esta corrección no certifica por sí misma la exactitud colorimétrica de perfiles externos.


## Correcciones tras CI Node.js 24 — 2026-12-16

- La ejecución #49798189768 detectó dos aserciones incorrectas: comparación exacta de muestras Float32 contra fracciones Float64 en CLUT, y comparación de ocho bytes de cabecera contra un token que incluía el salto de línea.
- Se ajustó la prueba CLUT a `Math.fround()` para comparar la representación Float32 real y la prueba de cabecera calcula el tamaño del token esperado, incluyendo el LF.
- Commit de corrección de pruebas: `c5223671b195a42940bdea77d331685feab60fc6`. La nueva ejecución CI debe confirmar que las correcciones no ocultan fallos funcionales.


## Resultado de validación CI — run #49798351660 (2026-12-16)

- Matriz Node.js 18, 20, 22 y 24: PASS; compilación TypeScript, type tests y suite JavaScript aprobadas en las cuatro versiones.
- La suite ejecutó 161 pruebas por ejecución en las plataformas observadas; la segunda ejecución corrigió las dos aserciones de precisión Float32 y longitud del token de cabecera detectadas en Node 24 en la ejecución anterior.
- qpdf --check: PASS para los seis fixtures PDF/X positivos/negativos.
- Preflight estructural propio PDF/X-1a, PDF/X-3 y PDF/X-4: PASS.
- Kura 1.4.1: PASS; tres fixtures válidos aceptados con cero hallazgos y tres negativos rechazados con un hallazgo cada uno.
- veraPDF: PASS para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- callas pdfToolbox: SKIPPED; siguen faltando CLI licenciado, perfiles KFPX y runner self-hosted. Kura no sustituye el preflight normativo independiente; no se afirma certificación ISO 15930.
- Corrección de pruebas publicada en `c5223671b195a42940bdea77d331685feab60fc6`; distribución compilada por Node 24 en `bafacd1dbd26964bf705e5ebfd2355199d7a1f9f`.
- Informes/fixtures conservados como artefactos de Actions: [PDF/X estructural y Kura](https://github.com/CMarcos12/desarrollo2/actions/runs/49798351660/artifacts/16997439999) y [fixtures PDF/A veraPDF](https://github.com/CMarcos12/desarrollo2/actions/runs/49798351660/artifacts/16999811617).


## Seguridad ICC: límite de memoria para curvas muestreadas — 2026-12-16

- El lector ICC ahora limita a 1.000.000 las muestras de una curva `curv` antes de reservar su `Float64Array`. El tamaño codificado del perfil ya no puede provocar una expansión de memoria desproporcionada durante la validación de TRC.
- Se añadió regresión con una tabla de 1.000.001 muestras completamente presente en el perfil, además del caso de longitud declarada hostil.
- Fuentes y distribuciones ESM/CommonJS sincronizadas: `src/icc-profile.ts`, `dist/icc-profile.js`, `dist/cjs/icc-profile.js`.
- Commits: fuente `5a07cee04c18e5a44e14b6443b615706a3e69dd3`; test `fba66e49398ab6ca21b22c7c46aa83d8ad92ede9`; ESM `453954c920089342bea880c427c09e4d91fe803c`; CommonJS `06d8376982f2f3efadb64f56b9d8e7ea2415afc9`.
- Pendiente: CI de esta tanda y evaluación de perfiles ICC de producción. Este límite es una defensa de recursos, no una certificación de exactitud colorimétrica.


## CI de límite de memoria ICC y regresiones integrales — run #49799689765 (2026-12-16)

- Node.js 18/20/22/24: PASS; TypeScript build, type tests y 161 pruebas JavaScript en cada versión.
- Seguridad ICC: la prueba de curva de 1.000.001 muestras completamente codificadas fue aprobada por la suite en las cuatro versiones.
- veraPDF: PASS PDF/A-1b, PDF/A-2b y PDF/A-3b.
- PDF/X-1a, PDF/X-3 y PDF/X-4: qpdf y preflight estructural PASS; Kura 1.4.1 aceptó los tres fixtures válidos con cero hallazgos y rechazó los tres negativos con un hallazgo cada uno.
- callas pdfToolbox: SKIPPED por falta de CLI licenciado/perfiles KFPX/runner; no declarar certificación ISO 15930.
- Artefactos: [PDF/X y Kura](https://github.com/CMarcos12/desarrollo2/actions/runs/49799689765/artifacts/16999941867); [PDF/A veraPDF](https://github.com/CMarcos12/desarrollo2/actions/runs/49799689765/artifacts/17000551374).

## ICC: dirección de etiquetas mAB/mBA — 2026-12-16

- Se rechazan LUT ICC `mBA ` declaradas como `A2B*` y LUT `mAB ` declaradas como `B2A*`. Antes, una LUT con igual número de canales de entrada/salida podía superar la validación de dimensiones y ejecutarse en la dirección equivocada.
- Fuente TypeScript, distribuciones ESM/CommonJS y pruebas de regresión sincronizadas. Validación CI pendiente.

## ICC: tipos LUT desconocidos no se ignoran — 2026-12-16

- Las etiquetas LUT presentes con tipos no soportados ya no se consideran ausentes ni activan el fallback a otra intención de renderizado. Se emite un error con la etiqueta y la firma del tipo.
- Añadidas regresiones para `A2B1` y `B2A1` desconocidas frente a sus LUT alternativas válidas; código fuente y distribuciones sincronizados. CI pendiente.

## Validación ICC y CI — 2026-12-16

- La CI confirmó el rechazo de tipos LUT desconocidos en ambas direcciones ICC sin fallback a otra intención: 167 pruebas en Node.js 18/20/22/24.
- veraPDF PDF/A-1b/2b/3b y preflight estructural PDF/X-1a/X-3/X-4 aprobaron; Kura 1.4.1 aceptó positivos y rechazó negativos para los tres perfiles. callas sigue omitido por falta de licencia/configuración, por lo que no se declara certificación PDF/X.

## CMYK ICC en texto — 2026-12-16

- Añadida regresión de texto enriquecido con dos colores RGB: los valores CMYK escritos en los operadores PDF deben coincidir canal por canal con la transformación ICC sRGB → perfil CMYK de salida.
- La prueba confirma que el texto usa espacio ICCBased y no conserva operadores RGB de relleno.
- Validación: run [#49814535126](https://github.com/CMarcos12/desarrollo2/actions/runs/49814535126), 170 pruebas aprobadas en Node.js 18/20/22/24; veraPDF aprobó PDF/A-1b/2b/3b; preflight estructural y Kura aprobaron los fixtures PDF/X-1a/3/4. callas pdfToolbox omitido por falta de licencia/configuración; no equivale a certificación ISO 15930.

## Revalidación CMYK texto y perfiles — 2026-12-16

- Run [#49816103855](https://github.com/CMarcos12/desarrollo2/actions/runs/49816103855): la prueba de texto CMYK ICC y las 170 pruebas de regresión aprobaron en Node.js 18/20/22/24.
- veraPDF aprobó PDF/A-1b/2b/3b; el preflight estructural PDF/X-1a/3/4 y Kura 1.4.1 aprobaron los positivos y rechazaron los negativos.
- callas pdfToolbox omitido por falta de configuración/licencia; no se declara certificación ISO 15930.

## ICC mBA: término de traslación afín con PCS Lab — 16/12/2026

- Se añadió una regresión que modifica el término de traslación `m[9]` de la matriz mBA y comprueba que la CLUT recibe el PCS transformado, con salida CMYK finita y normalizada.
- Prueba: `test/smoke.test.js`; commit `4915f1f883ae1adef9828eab05ecb3e76d34b5b4`.
- La ejecución CI asociada todavía no está disponible; el cambio permanece pendiente de build, suite Node.js 18/20/22/24 y preflight PDF/A/PDF/X. No se extrapolan resultados anteriores.

## PDF/X preflight: límite de ejecución externa — 16/12/2026

- Los runners de Kura y callas ahora aplican un timeout duro de proceso de 180 segundos por fixture (configurable mediante `PDFX_PREFLIGHT_TIMEOUT_MS`, entre 1 y 600000 ms). Esto evita que un CLI externo bloqueado deje la verificación indefinidamente pendiente; el timeout se informa como fallo de ejecución y no como hallazgo de conformidad.
- Se añadieron pruebas de integración con ejecutables de prueba que se quedan bloqueados, comprobando que ambos runners terminan el proceso y conservan el diagnóstico `ETIMEDOUT`.
- Archivos: `scripts/preflight-pdfx-kura.mjs`, `scripts/preflight-pdfx-callas.mjs`, `test/pdfx-kura.test.js`, `test/pdfx-callas.test.js`.
- También se amplió la regresión ICC mBA/PCS Lab para comprobar por separado las tres traslaciones de la matriz sobre los tres ejes de entrada a la CLUT: `test/smoke.test.js`.
- Commits de implementación y pruebas: `1f3aad68206ff9c8b5c1633bb34c363baa271119`, `61c051c9fdeb7eff7ddb7f0e28e2cf8cefc44c53`, `542c1a06e9c7350293d6c9a1a8e4ea00f9ed8433`, `01d6e0b7e7e2e14ec1cd33ccbd6110e6394fe25c`, `555cb130b4abcb896560a1106823bcea3a594ce8`.
- CI de este nuevo HEAD pendiente. No se marca el test como aprobado hasta que termine la ejecución completa.

## Verificación completa tras el endurecimiento de los runners PDF/X — 16/12/2026

- HEAD de código probado: `9788c50138f10da611c39e6fb4f6d06b09bd417e`.
- GitHub Actions run [#49867561730](https://github.com/CMarcos12/desarrollo2/actions/runs/49867561730): SUCCESS.
- Matriz Node.js 18/20/22/24: PASS. La suite incluye 190 pruebas en el runner Node 18, sin fallos.
- Preflight PDF/X estructural para X-1a, X-3 y X-4: PASS; qpdf: PASS; Kura 1.4.1: PASS en fixtures positivos y negativos.
- veraPDF PDF/A-1b, PDF/A-2b y PDF/A-3b: PASS.
- callas pdfToolbox independiente: SKIPPED por ausencia de CLI licenciado, perfiles KFPX y runner self-hosted; no se declara conformidad normativa independiente PDF/X ni certificación ISO 15930.
- Los runners Kura/callas limitan ahora cada ejecución externa a 180 segundos por defecto y aceptan `PDFX_PREFLIGHT_TIMEOUT_MS` entre 1 y 600000 ms. Pruebas de timeout, diagnóstico ETIMEDOUT y límites inválidos incluidas.
- La prueba ICC mBA con PCS Lab verifica las tres traslaciones independientes de la matriz antes de la CLUT.


## Prueba de timeout Kura determinista — 16/12/2026

- La CI #49868194615 encontró una carrera exclusiva del test de timeout con Node.js 20: 50 ms no garantizaban que el proceso hijo alcanzara a registrar su invocación antes de ser terminado.
- Se amplió el límite de la prueba a 1000 ms; el test sigue comprobando la terminación por timeout y `ETIMEDOUT`, sin alterar el timeout predeterminado del runner productivo (180 s).
- Commit: `3abba3a6d89c5c556a610256abc9befd43c9eac8`. La nueva ejecución CI queda pendiente.


## Validación de datos de gráficos PDF — 2026-12-16

- Los gráficos de barras, sectores, barras agrupadas y líneas validan datos y series antes de serializar: rechazan datos vacíos, valores no finitos y longitudes incompatibles.
- Se agregaron regresiones para entradas inválidas y se regeneraron los artefactos ESM/CommonJS.
- GitHub Actions #49869754565: matriz Node.js 18/20/22/24 aprobada, 191/191 pruebas por versión. Preflight PDF/A y PDF/X de esta ejecución aún en curso al registrar este cambio.


## Validación semántica de gráficos de sectores — 2026-12-16

- `pieChart` ahora rechaza valores negativos, conjuntos con todos los valores en cero y sumas que desbordan el rango finito.
- Se ampliaron las regresiones para estos tres casos; distribución ESM/CommonJS regenerada.
- Run #49870330261: matriz Node.js 18/20/22/24 aprobada (191 pruebas por versión); veraPDF y preflight PDF/X estructural/Kura aprobados. callas continúa omitido por falta de licencia/configuración.

## [Unreleased] — PNG: límite agregado de memoria

- Se limita a 128 MiB el pico combinado de memoria del decodificador PNG, contabilizando datos IDAT, raster inflado, imagen reconstruida, buffers temporales Adam7 y salidas RGB/gris/alfa antes de reservar memoria.
- Añadida regresión RGBA 4000 × 3000 que respeta el límite de píxeles pero excede el presupuesto de memoria y debe rechazarse antes de inflar los datos.

## [Unreleased] — GIF: descriptor fuera del lienzo

- El decodificador rechaza cuadros cuyo rectángulo excede las dimensiones del lienzo lógico, evitando aceptar estructuras inválidas mediante recorte silencioso.
- Añadida regresión para desplazamiento de cuadro fuera del lienzo.

## [Unreleased] — GIF: presupuesto de memoria

- Se limita a 24 MiB el flujo comprimido LZW de cada imagen antes de concatenarlo y a 96 MiB el pico estimado de memoria de decodificación.
- El recorrido de cuadros entrelazados ya no materializa un array de filas proporcional a la altura.
- Añadida cobertura negativa para subbloques comprimidos truncados y fuera del presupuesto.

## [Unreleased] — cobertura ICC de texto enriquecido

- Añadida regresión de CMYK ICC estricto para fondos de fragmentos de texto, rellenos de glifos, falso negrita, subrayado y tachado, verificando valores de canal y ausencia de operadores RGB.

## [Unreleased] — GIF: recorrido de extensiones sin copia

- Las extensiones GIF ignoradas se saltan recorriendo longitudes sobre el buffer fuente, evitando concatenar payloads no utilizados y reduciendo asignaciones temporales.
- Añadida regresión para extensión de comentario válida y preservados los rechazos de estructuras truncadas.

- Ampliada la cobertura de extensiones GIF ignoradas con un caso negativo de subbloque truncado.


## Compatibilidad DOCX/OPC — 2026-12-16

- El lector de relaciones OPC ya no depende del nombre léxico sin prefijo `Relationship`; también reconoce elementos con prefijo XML, como permite el formato OOXML.
- Se añadió una regresión integrada que construye un paquete DOCX mínimo con relaciones OPC prefijadas y comprueba que se carga el encabezado relacionado.


## Diseño bidireccional — resolución de corchetes (UAX #9 N0)

- La resolución bidi ahora empareja los delimitadores soportados por el mapa de espejo y aplica la dirección del contenido fuerte encerrado antes de resolver los neutros.
- Se limita la pila de emparejamiento a 63 aperturas y se añade una regresión anidada RTL/LTR para paréntesis y corchetes.


## [Unreleased] — GIF: bits reservados del control gráfico

- El decodificador valida los tres bits reservados de Graphic Control Extension y rechaza métodos de disposición 4–7, que están reservados por el formato GIF.
- Añadidas regresiones positivas para los cuatro métodos definidos y negativas para bits/métodos reservados.


## [Unreleased] — PNG: límite de cantidad de chunks

- Se limita a 100.000 la cantidad de chunks PNG procesados, incluido IHDR/IDAT y metadatos, antes de almacenar cada entrada interna.
- Se agregan regresiones para `pngInfo` y `decodePng` con archivos que exceden el límite.


## [Unreleased] — ICC: intención colorimétrica absoluta

- Implementada la conversión PCS media-relativa ↔ ICC-absoluta mediante `mediaWhitePointTag` (`wtpt`) para `toXyz`, `fromXyz` y `ColorTransform`.
- La intención absoluta valida el punto blanco de ambos perfiles y rechaza BPC explícita; las intenciones restantes conservan su ruta previa.
- Añadidas regresiones para el factor fuente/destino, conversión PCS directa, tag ausente, valores no positivos y conflicto con BPC.


## [Unreleased] — ICC Gray: blanco PCS D50 y colorimetría absoluta

- Corregido el modelo Gray: `kTRC` genera el componente acromático del PCS D50; `wtpt` se reserva para el ajuste de intención ICC absoluta.
- `fromXyz` invierte la curva usando el canal acromático PCS sin dividir por el Y del medio.
- Ampliadas las regresiones para comprobar transformaciones relativas D50 y absolutas mediante `wtpt`.


## [Unreleased] — ICC Gray con PCS Lab

- Soporte correcto del modelo `grayTRC` cuando el PCS del perfil es Lab: se convierte entre L* normalizado y XYZ D50.
- Añadida regresión relativa/absoluta para perfil Gray con PCS Lab y `wtpt` distinto de D50.


## 17/12/2026 — Corrección de referencia BPC CMYK

- La detección de punto negro para perfiles CMYK usa ahora negro K-only (0, 0, 0, 1) en lugar de 400% de cobertura total (1, 1, 1, 1).
- Añadida regresión para comprobar la entrada de dispositivo utilizada al calcular BPC.
- CI pendiente.


## 17/12/2026 — Validación BPC con FOGRA39L

- El generador de fixtures PDF/X ejecuta ahora una comprobación de BPC relativa con el perfil CMYK de impresión FOGRA39L instalado en CI, comparando la salida con BPC activada y desactivada para seis muestras de sombras a blanco.
- Las salidas CMYK deben ser finitas y estar dentro de [0,1]; la prueba requiere un efecto medible de BPC en las muestras oscuras. CI #49949695795 registró una diferencia máxima de 0.090212.
- La misma ejecución aprobó 222 pruebas en Node.js 18/20/22/24, veraPDF PDF/A-1b/2b/3b y preflight estructural/Kura para PDF/X-1a/3/4. callas independiente sigue sin ejecutarse.


## 17/12/2026 — Regresiones de gráficos y codificación PDF

- Corregida la prueba de orientación horizontal para generar cada documento PDF una sola vez.
- Las pruebas de gráficos percentStacked comparan ahora el PDF generado con la opción de porcentaje activada y desactivada; no buscan texto ASCII directamente en streams cuyos glifos están codificados mediante fuentes incrustadas.


## 17/12/2026 — CLUT ICC de mayor resolución

- Ampliado el rango admitido por el lector ICC para rejillas CLUT codificadas: de 2–33 a 2–255 puntos por dimensión, tanto en mft1/mft2 como en mAB/mBA.
- Se mantiene el límite agregado de 8 millones de muestras para controlar memoria y perfiles malformados.
- Añadida una prueba de perfil ICC mft1 de escala de grises con CLUT unidimensional de 64 puntos.


## 17/12/2026 — CLUT ICC mft2 de 16 bits

- Añadida una fixture de perfil ICC Gray/Lab con CLUT A2B unidimensional de 64 puntos en formato mft2 (muestras de 16 bits).
- La regresión verifica la salida PCS XYZ finita y la luminancia del punto medio, complementando la cobertura mft1 de 8 bits.
- La nueva prueba queda pendiente de ejecución en CI.


## [Unreleased] — ICC: interpolación 4D en rejillas asimétricas

- Añadida regresión de CLUT 4D con dimensiones [3, 4, 5, 6], tres canales afines independientes y muestras interiores/de borde. La prueba detecta errores de stride, orden de dimensiones o interpolación entre slices que podrían quedar ocultos con rejillas uniformes.
- Validación CI pendiente.


## [Unreleased] — Validación de adjuntos PDF/A-3

- Se rechazan arreglos dispersos en `attachments` con un error de validación explícito, en lugar de permitir que un hueco llegue al constructor del árbol de archivos asociados y produzca un fallo tardío.
- Añadidas regresiones para huecos al inicio y después de un adjunto válido.
- Validación CI pendiente.


## 17/12/2026 — Verificación integrada CI #1967

- La ejecución [#50044106995](https://github.com/CMarcos12/desarrollo2/actions/runs/50044106995) aprobó Node.js 18/20/22/24; Node.js 24 ejecutó 242 pruebas sin fallos.
- veraPDF aprobó PDF/A-1b/2b/3b; el preflight estructural PDF/X y el contraste Kura 1.4.1 aprobaron los positivos y rechazaron los negativos de PDF/X-1a/3/4.
- callas pdfToolbox sigue sin ejecutarse por falta de licencia, perfiles KFPX y runner self-hosted; no se declara certificación ISO 15930.


## 17/12/2026 — PDF/A: perfil RGB de salida ICC personalizado

- PDF/A ahora mantiene coherencia entre el perfil RGB personalizado usado para convertir imágenes y colores vectoriales y el ICC incrustado en el OutputIntent. Se corrige el caso en que el contenido se convertía a un RGB personalizado pero el OutputIntent seguía declarando sRGB.
- Prueba de regresión para PDF/A-1b, PDF/A-2b y PDF/A-3b: perfil con TRC rojo lineal, bytes exactos del OutputIntent y conversión de vectores.
- Run [#50049485061](https://github.com/CMarcos12/desarrollo2/actions/runs/50049485061): Node.js 18/20/22/24 PASS; veraPDF PDF/A-1b/2b/3b PASS; preflight estructural PDF/X-1a/3/4 PASS. callas pdfToolbox continúa SKIPPED por falta de licencia y runner configurado.


## 17/12/2026 — PDF/A: RGB sin perfil bajo OutputIntent personalizado

- Las imágenes RGB sin ICC incrustado se consideran sRGB y se convierten al perfil RGB de salida seleccionado en PDF/A. Se corrige la incoherencia de conservar bytes sRGB mientras el OutputIntent identifica un perfil diferente.
- Añadida prueba que inspecciona los valores raster del XObject PNG generado bajo un perfil con TRC rojo lineal.
- Run [#50050704610](https://github.com/CMarcos12/desarrollo2/actions/runs/50050704610): Node.js 18/20/22/24 PASS; veraPDF y preflight estructural/Kura PASS. callas sigue omitido por ausencia de licencia/configuración.


## 17/12/2026 — Validación de opciones ICC antes de iniciar conversión

- Se validan la intención de renderizado, BPC y el perfil RGB de origen incluso cuando falta un perfil CMYK de destino. Se evitan configuraciones inválidas que antes podían pasar inadvertidas por una salida temprana al modo de compatibilidad.
- Pruebas negativas para intención no válida, BPC no booleana, conflicto intención absoluta/BPC y perfil RGB con espacio incorrecto.
- Run [#50051624506](https://github.com/CMarcos12/desarrollo2/actions/runs/50051624506): matriz Node.js 18/20/22/24 PASS; veraPDF PDF/A y preflight PDF/X estructural/Kura PASS. callas continúa SKIPPED por falta de licencia/configuración.


## 17/12/2026 — Corrección de XObject JPEG en escala de grises

- Los JPEG de un canal sin ICC ya no se declaran erróneamente como DeviceRGB conservando datos DCT de un canal; se mantienen como DeviceGray. Los JPEG con transformación ICC Gray→RGB siguen generando DeviceRGB.
- Prueba de regresión inspecciona el diccionario del XObject y confirma que se conserva el flujo JPEG original.
- Run [#50053171853](https://github.com/CMarcos12/desarrollo2/actions/runs/50053171853): 245/245 pruebas; Node.js 18/20/22/24 PASS; veraPDF PDF/A y preflight PDF/X estructural/Kura PASS. callas pdfToolbox continúa SKIPPED por falta de licencia/configuración.


## 17/12/2026 — Prueba ICC para alternativos CMYK de tintas planas en PDF/A

- Añadida una regresión que comprueba que el alternativo CMYK de una tinta plana `Separation` se transforma mediante el perfil ICC CMYK de origen al perfil RGB personalizado de salida PDF/A.
- Se inspeccionan los tres valores reales del extremo `/C1` de la función de tinta y se comparan con la transformación ICC esperada, considerando la precisión decimal del escritor PDF.
- Run [#50055441030](https://github.com/CMarcos12/desarrollo2/actions/runs/50055441030): 247/247 pruebas PASS en Node.js 24; Node.js 18/20/22/24 PASS; veraPDF y preflight estructural PDF/X PASS. callas sigue SKIPPED por falta de licencia/configuración.


## 17/12/2026 — PDF/A: validación ICC de alternativos DeviceN

- Ampliada la cobertura de color DeviceN en PDF/A-2b con dos colorantes CMYK, perfil ICC CMYK de origen y perfil RGB personalizado de salida.
- Se verifican los valores numéricos RGB de cada tinta plana /Separation y los coeficientes reales del stream /FunctionType 4 del espacio /DeviceN; la expectativa se calcula mediante ColorTransform con intención relativa y compensación de punto negro.
- CI [#50056697509](https://github.com/CMarcos12/desarrollo2/actions/runs/50056697509): 248/248 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A y preflight estructural/Kura PDF/X PASS. callas independiente SKIPPED por falta de licencia/configuración.
- Commit final de prueba: a4bd303d290c3eb62adcbabb673823e97e256e2d.


## 17/12/2026 — Preflight: advertencia de CMYK sin ICC al convertir a RGB

- `report()` ahora advierte cuando colores vectoriales CMYK o alternativos de tintas planas se convierten a RGB sin perfil ICC CMYK de origen (incluidos PDF/A y PDF RGB).
- Se mantiene el fallback de compatibilidad, pero el informe ya no presenta ese resultado como una conversión colorimétrica gestionada. Configurar `colorManagement.cmykProfile` activa la transformación ICC y elimina esa advertencia.
- Pruebas de regresión para CMYK de proceso, `Separation` y `DeviceN`, con y sin perfil de origen.
- CI [#50057937998](https://github.com/CMarcos12/desarrollo2/actions/runs/50057937998): 249/249 pruebas en Node.js 18/20/22/24; veraPDF y preflight estructural/Kura PASS; callas SKIPPED por falta de licencia/configuración.


## 17/12/2026 — TAC: los alternativos de tintas planas no cuentan como tinta impresa

- El preflight CMYK ya no suma la cobertura del alternativo CMYK de previsualización de un `Separation`/`DeviceN` como si fuera la cobertura de la tinta real.
- Se mide el tint de la tinta plana o la suma de los tintes DeviceN. Los alternativos se convierten y serializan normalmente, pero no contaminan el TAC.
- Pruebas con alternativos CMYK al 400 % y coberturas emitidas del 25 % y 115 %.
- CI [#50058829126](https://github.com/CMarcos12/desarrollo2/actions/runs/50058829126): 250/250 pruebas PASS en Node.js 18/20/22/24; validaciones externas PDF/A y PDF/X pendientes. callas SKIPPED por licencia/configuración.


## 17/12/2026 — TAC de imágenes y transparencia

- `images[].tac` ya ignora muestras CMYK de píxeles con alfa 0, que no generan tinta visible. Las muestras parcialmente transparentes siguen contabilizándose de forma conservadora.
- Pruebas para imágenes con píxeles transparentes y completamente transparentes. CI pendiente.


## 17/12/2026 — Regresión TAC para alfa parcial

- Añadida una prueba de integración que compara un píxel negro con alfa 128 frente al mismo píxel opaco en salida CMYK.
- El preflight mantiene la cobertura completa de forma conservadora cuando el píxel tiene alfa parcial y conserva la máscara suave; no simula la composición sobre un fondo desconocido.
- README y ESTADO documentan la distinción entre alfa 0 (sin tinta visible), alfa parcial (medición conservadora) y aplanado en perfiles sin transparencia.
- CI pendiente.


## 17/12/2026 — Validación de punto blanco ICC

- Endurecido el análisis de perfiles ICC GRAY con `kTRC` y RGB matrix/TRC: ambos requieren `wtpt`.
- Añadida prueba positiva/negativa para perfiles GRAY; el camino RGB matrix/TRC también valida explícitamente la presencia del punto blanco.
- CI y veraPDF/Kura pendientes para el nuevo commit.

- Ampliada la prueba para cubrir tanto perfiles GRAY como RGB matrix/TRC, en casos positivos y negativos.


## [Unreleased] — ICC mBA/B2A: offsets truncados

- Añadidas regresiones negativas para offsets alineados de CLUT y curvas B que quedan fuera del tamaño declarado del tag mBA. La conversión inversa PCS → dispositivo debe rechazar ambas estructuras truncadas.


## [Unreleased] — ICC mBA/B2A: curva A en la salida

- Añadida una prueba de integración numérica que verifica la aplicación de una curva A gamma 2.0 al cuarto canal de dispositivo CMYK después de la CLUT B2A.


## ICC — regresión de interpolación CMYK en mBA/B2A — 17/12/2026

- Añadida una prueba numérica de la transformación inversa PCS XYZ → CMYK con una CLUT 3D no constante.
- Los cuatro canales de salida siguen funciones distintas de las tres coordenadas PCS; la regresión detecta errores de orden, stride o pérdida del canal K.
- CI pendiente para el commit que incorpora la prueba.


## Corrección de expectativa XYZ16 y cobertura PDF/X mBA/B2A — 17/12/2026

- Corregida la escala de referencia de la prueba mBA/B2A conforme a la codificación PCS XYZ16 de ICC.
- Añadida una prueba integral de generación PDF/X-4 que verifica que la salida CMYK vectorial usa el B2A mBA del perfil incrustado y coincide numéricamente en sus cuatro canales.


## CI #2025 — punto blanco ICC RGB — 17/12/2026

- La ejecución [#50067908060](https://github.com/CMarcos12/desarrollo2/actions/runs/50067908060) terminó SUCCESS sobre el HEAD `b8e97738ddf8f60fd322620dfa49ffd82d675f30`.
- Node.js 18/20/22/24: compilación y pruebas PASS.
- veraPDF: PASS para PDF/A-1b/2b/3b; preflight estructural PDF/X, qpdf y Kura: PASS para X-1a:2003/X-3:2003/X-4.
- callas pdfToolbox: SKIPPED por falta de CLI licenciado, perfiles KFPX y runner self-hosted. No se afirma certificación ISO 15930.
- La tanda añade controles negativos de contenido del punto blanco `wtpt` en perfiles ICC RGB matrix/TRC (firma, bytes reservados y componentes XYZ), sin relajar la aceptación de perfiles D50 válidos.


## Pruebas negativas PDF/A con veraPDF — 17/12/2026

- Añadidos fixtures PDF/A-1b/2b/3b negativos por ausencia efectiva de `/OutputIntents`, manteniendo la estructura PDF y la identificación XMP.
- La CI ahora exige código de salida 0 para los positivos y código 1 para los negativos; conserva informes por perfil como artefactos.
- Validación CI pendiente.


## BMP — validación de tamaños DIB — 17/12/2026

- El parser rechaza tamaños DIB no reconocidos en lugar de aplicar offsets de máscaras ambiguos.
- Añadida cobertura negativa para diez tamaños desconocidos y regresiones positivas para cabeceras Windows de 40 y 56 bytes.
- CI pendiente.


## BMP V4/V5 y validación integral — 17/12/2026

- Se corrigió la lectura de `LCS_CALIBRATED_RGB` para BITMAPV4HEADER, que antes podía ignorar endpoints XYZ y gamma y tratar la imagen como sRGB.
- Se añadió cobertura V4 para endpoints CIEXYZ con signo, gamma por canal, sRGB y rechazo de indicadores de perfil ICC que requieren offsets V5.
- Se restringieron los tamaños DIB a layouts Windows reconocidos para evitar interpretar bytes ajenos como máscaras RGB/alpha.
- CI [#2034](https://github.com/CMarcos12/desarrollo2/actions/runs/50072086258): Node.js 18/20/22/24 PASS; PDF/X estructural y Kura PASS; veraPDF PDF/A-1b/2b/3b PASS. callas SKIPPED por falta de configuración licenciada.


## ICC — caché exacta para espacios multicanal — 17/12/2026

- Corregida una posible colisión de colores en `convertBytes()` para espacios ICC de más de seis canales: el hash ahora solo indexa la caché y la coincidencia se verifica con todos los canales originales.
- Añadida regresión con dos colores de siete canales que colisionaban al empaquetarse en Float64.
- CI pendiente.


## PDF/A — precisión ICC en tintas planas y DeviceN — 17/12/2026

- Se evita cuantizar a 8 bits los alternativos RGB de Separation y DeviceN cuando se convierten desde CMYK mediante perfiles ICC; las funciones PDF reciben los valores continuos del transform y los serializan con la precisión numérica del writer.
- Añadida regresión de CLUT CMYK de cuatro dimensiones y actualizadas las expectativas previas que asumían el redondeo intermedio.
- CI #2043 SUCCESS: 266 pruebas; Node 18/20/22/24, veraPDF PDF/A y preflight estructural/Kura PDF/X aprobados. callas omitido por falta de licencia/runner/perfiles; no se afirma certificación independiente.


## PNG — expansión de rango limitado cICP — 17/12/2026

- Se admite `cICP.full_range_flag=0` para las combinaciones de primarias, transferencia y matriz identidad que ya estaban soportadas.
- La expansión de niveles nominales 16–235 se integra en la TRC ICC antes de la EOTF, para RGB y Gray; evita alterar píxeles en una etapa separada y mantiene el mismo camino de gestión ICC.
- Se evita reutilizar perfiles sRGB canónicos de rango completo cuando el PNG declara rango limitado.
- Añadidas regresiones de negro, blanco y nivel medio para RGB gamma 2.2, RGB sRGB y Gray.
- La primera CI detectó y corrigió una discontinuidad por cuantización 16.16 en el umbral de la TRC; la curva paramétrica ahora corrige la continuidad sin relajar la validación de monotonicidad.
- CI #2078 (run `50091447642`): SUCCESS. 272/272 pruebas PASS en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b PASS; preflight PDF/X estructural, qpdf y Kura PASS. callas SKIPPED por falta de CLI/licencia, perfiles KFPX y runner self-hosted.
- PQ, HLG, YCbCr y otros modelos cICP no se incorporan en esta tanda.


## ICC — regresión B2A0 para todas las intenciones — 17/12/2026

- Se amplía la prueba de la LUT CMYK mft2 B2A0 para verificar el fallback de las cuatro intenciones de renderizado (perceptual, relativa, saturación y absoluta) cuando no existen LUT específicas B2A1/B2A2.
- Se comprueban los cuatro canales CMYK, su rango y la respuesta de una CLUT 3D no separable.
- CI pendiente.


## Corrección del fixture de intención absoluta ICC — 17/12/2026

- Se añadió `wtpt` XYZ D50 al perfil ICC sintético B2A0. La CI había detectado correctamente que el fixture no podía ejecutar la intención absoluta sin ese tag obligatorio.
- Commit de corrección: `fe3fbcaf7f35746567529090ec07731db5950a0b`. Nueva CI pendiente.


## PDF/X — prueba ICC mft2 B2A0 para imágenes raster — 17/12/2026

- Se añadió una integración PDF/X-4 que convierte un PNG RGB con perfil sRGB al CMYK del OutputIntent mediante una LUT `mft2 B2A0`.
- La regresión inspecciona los bytes reales del stream CMYK y los compara con `ColorTransform`; no basta con comprobar la etiqueta del espacio de color.
- La matriz Node.js 18/20/22/24 de la corrección del fixture ICC B2A0 pasó en CI #2108. La nueva prueba raster requiere una ejecución CI propia.


## Ajuste de expectativa de serialización raster PDF/X — 17/12/2026

- Se corrigió la prueba de imagen `mft2 B2A`: PDF/X serializa los píxeles convertidos como `DeviceCMYK` bajo su OutputIntent, no como un espacio de imagen `ICCBased` independiente. El informe refleja `CMYK` y `converted=true`.
- La regresión sigue comparando los bytes CMYK reales del stream con la transformación ICC; nueva CI pendiente.


## PDF/X-4 — conversión ICC de PNG RGBA y transparencia — 17/12/2026

- Nueva regresión que comprueba los bytes CMYK de un PNG RGBA convertidos mediante mft2 B2A y la preservación independiente del canal alpha mediante /SMask.
- Se valida que el alpha no se mezcle con los canales de tinta y que el OutputIntent PDF/X-4 permanezca en el documento. CI pendiente.


## Transparencia PNG en PDF/X-1a, X-3 y X-4 — 17/12/2026

- La prueba RGBA ahora cubre los tres perfiles con la misma LUT mft2 B2A: PDF/X-4 mantiene un soft mask; PDF/X-1a/X-3 aplanan el alpha sobre blanco antes de la conversión ICC y no emiten /SMask.
- Se validan los bytes CMYK reales del stream para los casos con transparencia conservada y aplanada. CI pendiente.


## Conversión de PNG Gray a CMYK en PDF/X — 17/12/2026

- Nueva cobertura de imagen PNG de escala de grises con perfil ICC Gray: verifica los bytes CMYK emitidos frente a la transformación B2A del OutputIntent.
- Complementa las pruebas RGB/RGBA y el tratamiento de transparencia PDF/X-1a/X-3/X-4. CI pendiente.


## CI #2118 — integración de imágenes PDF/X — 17/12/2026

- Matriz Node.js 18/20/22/24 PASS; Node.js 22 registró 280/280 pruebas aprobadas.
- Preflight estructural PDF/X-1a/X-3/X-4 PASS y veraPDF PDF/A-1b/2b/3b PASS.
- callas SKIPPED por falta de licencia/configuración. El resultado cubre RGB/RGBA, mft2 B2A y el tratamiento de alpha por perfil. La prueba Gray añadida posteriormente sigue pendiente de CI.


## JPEG CMYK con ICC → OutputIntent mft2 B2A en PDF/X-4 — 17/12/2026

- Nueva prueba de integración para JPEG Adobe YCCK/CMYK con perfil ICC incrustado APP2. Verifica la conversión de los canales DCT decodificados al perfil CMYK de salida con LUT mft2 B2A y compara los bytes reales del XObject PDF contra ColorTransform.
- CI #2120 aprobó la matriz Node 18/20/22/24, 280/280 pruebas, preflight estructural PDF/X y veraPDF; esta nueva prueba se agregó después y requiere su propia ejecución.


## JPEG CMYK ICC en PDF/X-1a, X-3 y X-4 — 17/12/2026

- La integración de JPEG CMYK con perfil ICC APP2 de origen y conversión mft2 B2A ahora se ejecuta en los tres perfiles PDF/X soportados, verificando los bytes CMYK serializados y el OutputIntent en cada uno. CI pendiente.


## Corrección de firma ICC APP2 en fixture JPEG — 17/12/2026

- Se corrigió el fixture de integración: el identificador ICC_PROFILE debe terminar con un byte NUL real, no con una barra invertida y el carácter 0. El rechazo del parser era correcto; no se alteró el código de producción. CI pendiente.


## JPEG grayscale ICC a CMYK en los tres perfiles PDF/X — 17/12/2026

- Nueva regresión de extremo a extremo para JPEG grayscale con perfil ICC Gray APP2, transformado a CMYK con OutputIntent ICC mft2 B2A en PDF/X-1a, X-3 y X-4. Compara muestras CMYK reales contra ColorTransform. CI pendiente.


## [Unreleased] — JPEG: rechazo de firmas ICC APP2 truncadas

- El parser ya no ignora silenciosamente segmentos APP2 cuyo payload coincide con un prefijo incompleto de `ICC_PROFILE`; los rechaza como ICC malformados antes de permitir una incrustación JPEG sin perfil.
- Añadida una prueba negativa para todos los prefijos truncados anteriores al byte NUL. Se mantienen las regresiones de NUL ausente, fragmentos fuera de orden, duplicados e incompletos.
- CI [#50107051194](https://github.com/CMarcos12/desarrollo2/actions/runs/50107051194): matriz Node.js 18/20/22/24 PASS; 284/284 pruebas en Node 22; preflight PDF/X estructural/Kura PASS; veraPDF PDF/A-1b/2b/3b PASS. callas omitido por falta de licencia/configuración; no implica certificación ISO 15930.


## 17/12/2026 — Corrección de PCS Lab ICC de 16 bits en mAB/mBA

- Corregida la escala de codificación de los componentes a* y b* del PCS Lab de 16 bits: el rango normalizado usa 256 unidades, no 255.
- La corrección se aplica en ambos sentidos: decodificación A2B mAB (Lab → XYZ) y codificación B2A mBA (XYZ → Lab).
- Añadida una regresión numérica de extremo a extremo con CLUT mAB/mBA que comprueba Lab L*=50, a*=64, b*=-64 y el valor de dispositivo resultante.
- La nueva validación CI queda pendiente; no se atribuye conformidad adicional hasta que finalice.


## 17/12/2026 — Ajuste final de codificación PCS Lab ICC

- Se afinó la corrección anterior para mantener separadas las codificaciones: Lab de 8 bits conserva su escala 255; Lab v4 de 16 bits usa 256 para a*/b*.
- Se corrigió la rama de codificación B2A que todavía aplicaba 255 al PCS Lab de 16 bits; la decodificación A2B ya aplicaba 256.
- La regresión mAB/mBA conserva tolerancia numérica para el recorrido XYZ ↔ Lab y comprueba ambos sentidos.


## 17/12/2026 — Validación CI de PCS Lab ICC mAB/mBA

- CI [#50120083420](https://github.com/CMarcos12/desarrollo2/actions/runs/50120083420): Node.js 18/20/22/24 PASS; preflight estructural PDF/X-1a/3/4 PASS; veraPDF PDF/A-1b/2b/3b PASS.
- Confirmada por la suite la corrección de codificación Lab: escala 255 para PCS Lab de 8 bits y 256 para a*/b* Lab v4 de 16 bits en mAB/mBA.
- callas SKIPPED por falta de CLI/licencia/perfiles KFPX/runner; no se declara certificación ISO 15930.


## 17/12/2026 — Corrección de tinta plana RGB en PDF/A

- El extremo cero de una función `/Separation` PDF/A RGB pasa a `[1 1 1]` (papel blanco/ausencia de tinta), en lugar de `[0 0 0]` (negro).
- El extremo completo `C1` sigue siendo el alternativo RGB transformado por ICC. CMYK conserva el cero de proceso `[0 0 0 0]`.
- Añadida aserción de regresión sobre los extremos de la función de tinta plana.


## 17/12/2026 — Tinta plana RGB PDF/A — CI #2173

- Corregido `/Separation`: el tinte cero en un alternativo RGB representa papel blanco (`C0=[1 1 1]`), no negro. El endpoint `C1` mantiene el color CMYK→RGB ICC; CMYK conserva `C0=[0 0 0 0]`.
- CI [#50122227992](https://github.com/CMarcos12/desarrollo2/actions/runs/50122227992): 290/290 pruebas en Node.js 18/20/22/24; preflight estructural PDF/X-1a/3/4 PASS; veraPDF PDF/A-1b/2b/3b PASS.
- callas SKIPPED por falta de entorno licenciado; no se declara certificación ISO 15930.


## 17/12/2026 — Evitar doble conversión ICC en imágenes CMYK

- `src/document.ts`: si el perfil ICC CMYK incrustado en una imagen es byte a byte idéntico al perfil CMYK de salida, se conservan los canales CMYK decodificados en lugar de hacer un recorrido innecesario CMYK → PCS → CMYK.
- Esto evita cuantización y cambios de separación/negro en datos que ya están expresados en la condición de salida; perfiles distintos siguen usando la transformación ICC completa.
- `test/smoke.test.js`: regresión de integración con JPEG YCCK y el mismo perfil ICC como origen y OutputIntent PDF/X-4; compara los bytes CMYK serializados con los bytes decodificados.
- Validación de esta tanda pendiente en GitHub Actions; no se declara aún aprobada.


## 17/12/2026 — Corrección de fixture ICC APP2 CMYK

- La CI detectó que la nueva regresión de identidad ICC construía el identificador JPEG `ICC_PROFILE` con los dos caracteres literales `\\0` en vez del byte NUL requerido.
- Corregido el fixture para usar `ICC_PROFILE\0`; el parser JPEG se mantiene sin cambios porque el rechazo era correcto.
- Commit de corrección: `f480370266268b6a13113e27a0e3dfe3e92b3638`. La nueva ejecución CI debe confirmar el test y la matriz completa.


## 17/12/2026 — Regresión CMYK JPEG con OutputIntent idéntico

- La prueba verifica ahora el comportamiento real del pipeline: si el ICC APP2 CMYK coincide byte a byte con el OutputIntent PDF/X, el JPEG se conserva como flujo `/DCTDecode` original, sin decodificación/recompresión ni conversión PCS.
- Comprueba el ICC APP2 reconstruido, `converted=false`, los bytes JPEG originales dentro del PDF, `/DeviceCMYK` y el OutputIntent `/GTS_PDFX`.
- Se corrigió además el byte NUL del identificador `ICC_PROFILE` del fixture. Commits: `f480370266268b6a13113e27a0e3dfe3e92b3638` y `c97663abc39ac48e221f73470ef929825580e001`.
- CI de la regresión revisada pendiente; no se atribuye PASS hasta que finalice.


## 17/12/2026 — Cobertura de passthrough JPEG CMYK con ICC idéntico en PDF/X

- Se amplió la regresión de identidad ICC para ejecutar PDF/X-1a, PDF/X-3 y PDF/X-4, no solo PDF/X-4.
- Cada perfil comprueba `converted=false`, conservación byte a byte del JPEG DCT original, `/DCTDecode`, `/DeviceCMYK` y presencia del OutputIntent `/GTS_PDFX`.
- La lógica productiva no cambia en esta tanda: el objetivo es proteger el comportamiento común de los tres perfiles contra regresiones.
- Commit de pruebas: `4f4b1cebce87628434ff5692a3c56007f779ecb6`. CI de esta ampliación pendiente; no se declara aprobada hasta completar los jobs.


## 17/12/2026 — Identidad exacta entre perfiles ICC parseados por separado

- `ColorTransform` reconoce ahora la identidad del perfil por igualdad byte a byte, además de la referencia al mismo objeto. Dos cargas independientes del mismo ICC ya no generan una CLUT de ida y vuelta que pueda introducir error de interpolación.
- Se conserva la ruta rápida exacta para `convertColor` y `convertBytes`, también con compensación de punto negro activada.
- Se añadió una regresión con dos objetos `IccProfile` distintos que contienen el mismo sRGB: exige igualdad exacta de muestras continuas y de píxeles de 8 bits.
- Validación CI de este cambio pendiente; no se declara aprobado hasta completar la matriz.


## 17/12/2026 — Mantener el análisis BPC al optimizar perfiles ICC idénticos

- La CI de la comparación byte a byte detectó una regresión en la inicialización BPC: al salir antes para perfiles idénticos, se omitía el análisis de los puntos negros de origen y destino.
- Se corrigió el constructor de `ColorTransform`: calcula primero los extremos BPC (incluida la sonda CMYK de 100 % K) y aplica después el atajo de identidad exacta.
- La conversión de perfiles idénticos sigue preservando exactamente las muestras; no se sacrifica la validación del punto negro.
- Corrección publicada en `2518c6529d7edbc4d07c4cb2863cf487a843d305`. CI de la corrección pendiente.


## ICC — comparación de perfiles idénticos sin copias temporales — 17/12/2026

- `IccProfile.isByteIdenticalTo()` compara los snapshots privados de dos perfiles directamente, sin crear las dos copias defensivas expuestas por `buf`.
- `ColorTransform` usa esta comparación para reconocer perfiles byte a byte idénticos y mantener el camino de identidad exacta sin duplicar buffers ICC durante la construcción.
- La regresión comprueba perfiles iguales y distintos parseados por separado. La CI de este cambio está pendiente; no se declara validado hasta completar la matriz.


## ICC — cobertura de interpolación tetraédrica 3D — 17/12/2026

- Se añadió una regresión para CLUT 3D con rejilla anisotrópica de dimensiones 3×4×5, dos canales de salida y funciones afines independientes.
- La prueba ejercita las seis ordenaciones de fracciones que seleccionan los seis tetraedros de una celda, además de los límites y un punto interior de control.
- Alcance: amplía la cobertura matemática de la interpolación existente; no cambia el algoritmo ni implica una mejora de precisión ya medida.
- Commit de prueba: eb78a85129921a0727261824c393adb3b241f850. La nueva CI debe confirmar la regresión antes de marcarla como aprobada.

- Ampliación posterior: una segunda regresión usa datos no lineales y calcula la referencia a partir de los cuatro vértices y pesos baricéntricos de cada uno de los seis tetraedros; así detecta errores de selección de vértices que una función afín por sí sola no revelaría. Commit: 411df582f0a40b94334a8835425b4f275931645f. CI pendiente.


## ICC — normalización del fixture tetraédrico no lineal — 17/12/2026

- La CI #2218 detectó que el segundo canal del fixture sintético no lineal excedía el rango normalizado ICC `[0,1]`; el parser/constructor de CLUT rechazó correctamente esos datos.
- Ajustada la función de muestra del fixture para mantener sus dos canales dentro del rango permitido, sin cambiar el algoritmo ni debilitar la validación.
- Commit de corrección: `38971a450cc5693d2bf507913f0f7ab804f9d04c`. La nueva CI queda pendiente.


## ICC — conversión CMYK entre perfiles LUT independientes — 17/12/2026

- Se añadió una regresión de integración que convierte un color CMYK mediante el A2B0 mft2 4D de un perfil y el B2A0 mft2 3D de otro perfil distinto.
- La referencia esperada se calcula directamente a partir de las funciones de muestreo de ambos perfiles; se verifican los cuatro canales de salida y su orden, sin BPC para aislar la composición A2B→PCS→B2A.
- No se modificó el motor ICC. La prueba local no se ejecutó en este entorno; validación pendiente de CI en Node.js 18/20/22/24.
- Commits de prueba: `d8b6466987d9253da827558f81b2810663c0c618` y `af5daab7e4de9bfd742662b4eb0b3229e069fa3c`.


## ICC — conversión CMYK entre perfiles por buffer de píxeles — 17/12/2026

- Se amplió la integración A2B0 mft2 4D → PCS → B2A0 mft2 3D para cubrir también `ColorTransform.convertBytes()`.
- La regresión usa varios píxeles CMYK, repite una muestra para ejercitar la caché y compara cada canal cuantizado del buffer con la conversión individual `convertColor()`; comprueba conservación del orden y del número de canales.
- La prueba aísla BPC para medir la ruta LUT sin mezclar el comportamiento de compensación de punto negro. No cambia el motor ICC.
- Commit de prueba: `64ab65b0c0e87180349325e73b46f546e3323378`. Validación pendiente de CI; no se declara aprobada hasta completar la matriz.


## ICC — referencia independiente para conversión CMYK por bytes — 17/12/2026

- Fortalecida la prueba de `convertBytes()`: cada píxel se contrasta ahora con el resultado matemático independiente de las funciones sintéticas A2B0 y B2A0, no con `convertColor()` del mismo motor.
- Se añade además la comprobación de que el buffer de entrada permanece intacto. Esto evita que dos rutas compartan un mismo error y verifica la semántica de solo lectura de la API.
- Commit de prueba: `e4390fb66d375f04544c18c8ddccfc4814e8523d`. CI pendiente.


## ICC — tolerancia de cuantización del oráculo CMYK — 17/12/2026

- La comparación del buffer frente a las ecuaciones sintéticas independientes admite una diferencia máxima de una unidad de 8 bits. Esto contempla el redondeo de las muestras mft2 y la interpolación CLUT sin ocultar desviaciones de canal o de orden.
- Commit: `c4a937f10897d91b09f4dbe6ca2640d33e59463e`. CI pendiente.
\n\n## ICC — BPC CMYK entre perfiles LUT distintos — 17/12/2026\n\n- Se añadió una regresión de integración con dos perfiles CMYK independientes: origen A2B0 mft2 4D y destino con A2B0 4D más B2A0 3D.\n- El test activa BPC relativa y calcula una referencia separada: sondea el negro K-only de cada perfil, neutraliza sus puntos negros en Lab y aplica la correspondencia PCS antes de la LUT B2A destino.\n- Se comprueban los cuatro canales CMYK y el rango de salida. No se modificó el algoritmo de producción.\n- Commit de prueba: `f48ad8f416946dc135495bceb65f5c8369a7d855`. Validación CI pendiente; el test no se marca como aprobado hasta completar la matriz.\n\n\n## Corrección del fixture ICC BPC CMYK — 17/12/2026\n\n- La primera CI detectó que la tabla sintética de tags reservaba espacio solo para A2B0/B2A0 y omitía los 12 bytes del registro `wtpt`; el parser rechazó correctamente el tag fuera de límites.\n- Corregido el tamaño de la tabla para incluir los tres registros antes de ubicar los payloads. No se cambió producción ni se relajó la validación ICC.\n- Commit correctivo: `201ba29d0342db8e5134f4eea57d5e2baddad7a3`. CI de la corrección pendiente.\n

## Ajuste del oráculo BPC CMYK al formato PCS XYZ de ICC — 17/12/2026

- La CI de la primera versión de la regresión mostró una diferencia de aproximadamente 0,0021 en el primer canal. El fallo no se corrigió ampliando la tolerancia: se revisó la codificación de los valores PCS del tag `mft2`.
- El oráculo independiente ahora decodifica las muestras XYZ con la escala ICC 1.15 (`65535/32768`), calcula BPC en XYZ PCS real y vuelve a codificar el PCS antes de evaluar la LUT B2A. Se mantiene la tolerancia original de 0,002.
- No se modificó código de producción. Commit: `fbdea09ae302f1a37d0b406845001df34679fc6f`. CI pendiente.


## Conversión CMYK por buffer con BPC y oráculo PCS independiente — 17/12/2026

- Añadida una prueba `convertBytes()` con perfiles CMYK distintos, LUT A2B0 4D de origen y LUT B2A0 3D de destino, con compensación de punto negro relativa activada.
- La referencia por píxel calcula independientemente los extremos K-only de ambos perfiles, aplica BPC en XYZ PCS con la escala ICC 1.15 y evalúa las cuatro salidas CMYK esperadas.
- Incluye muestras de negro, sombra y color, repetición de píxel para cubrir la caché, preservación del buffer de entrada y orden de cuatro canales.
- Tolerancia de cuantización/interpolación: máximo 2 niveles de 8 bits; pendiente de CI.
- Commit: `5d69a18d25b0c2f2e2ce3caef8f27d46b8f4ea09`.


## Regresión de colisión de caché ICC por buffer — 17/12/2026

- Añadida una prueba CMYK `convertBytes()` con dos píxeles distintos que producen deliberadamente el mismo slot del hash FNV-1a de la caché directa de 1024 entradas.
- La prueba verifica que la comparación de la tupla completa evita reutilizar la salida de otro píxel y contrasta los cuatro canales contra una referencia A2B0→PCS→B2A0 independiente.
- No se modificó producción: el test protege el comportamiento anticolisión ya implementado.
- Commit: `a9751ef7063bb06bcd464ab19b64c0077dac3912`. Validación CI pendiente.


## Serialización PDF: validación Latin-1 sin asignaciones intermedias

- `PdfWriter.set()` y `PdfWriter.addStream()` recorren los caracteres por índice al validar Latin-1, sin construir un array temporal mediante `split("")`.
- Esto evita amplificar el consumo de memoria al serializar fragmentos de diccionario u objetos PDF grandes; se mantiene el rechazo de caracteres fuera de Latin-1.
- Añadida una regresión con un fragmento Latin-1 válido de 512 KiB.
- Validación de CI pendiente.


## PNG: rechazar tRNS indexado vacío — 17/12/2026

- El parser ahora rechaza un chunk `tRNS` presente con longitud cero para imágenes indexadas. El estándar requiere al menos una muestra de alfa y como máximo una por entrada de la paleta.
- Se añadió un fixture negativo de longitud cero junto a la cobertura de orden y límites de paleta. No cambia el tratamiento de transparencia válido.
- CI de esta corrección pendiente.


## PNG: validar tRNS también en pngInfo — 17/12/2026

- El parser común ahora valida longitudes de transparencia PNG al leer chunks: gris 2 bytes, RGB 6 bytes, indexado 1..entradas de paleta.
- Esto evita que la inspección de metadatos acepte imágenes malformadas que no pasan por `decodePng` en esa ruta.
- Añadida cobertura de regresión específica para `pngInfo`; CI pendiente.


## PNG: exigir PLTE durante la inspección de metadatos — 17/12/2026

- Las imágenes PNG indexadas ahora requieren una paleta `PLTE` desde el lector compartido, evitando que `pngInfo` acepte archivos estructuralmente incompletos.
- Añadida una prueba negativa sin paleta. CI pendiente.


## PNG: unificar diagnóstico de longitud tRNS — 17/12/2026

- Ajustado el mensaje del error común de longitud `tRNS` para identificar el chunk inválido y conservar una expectativa estable en las pruebas existentes y metadata-only.
- CI anterior encontró únicamente una discrepancia entre el mensaje antiguo esperado por un test y la nueva capa común de validación; se repite la matriz tras el ajuste.


## JPEG: separar segmentos y datos de entropía — 17/12/2026

- Corregido el validador de fin JPEG: los bytes de entropía ya no se confunden con bytes inválidos de cabecera. Se mantienen el stuffing, reinicios, marcadores autónomos y múltiples scans progresivos.
- La cabecera ahora rechaza bytes ajenos entre segmentos antes del primer SOS en `jpegInfo()`, además del validador de cierre.
- La CI #2312 había detectado 15 fallos por la interpretación incorrecta del scan; se publica la corrección con regresiones existentes intactas y se repite la matriz completa.


### Verificación de la corrección JPEG — CI #2313 (17/12/2026)

- Node.js 18/20/22/24: PASS.
- veraPDF: PDF/A-1b/2b/3b positivos PASS; controles negativos sin OutputIntent rechazados correctamente.
- PDF/X-1a/3/4: preflight estructural y sintaxis PASS; Kura 1.4.1 aceptó los tres fixtures positivos con cero hallazgos y rechazó los tres negativos con un hallazgo por perfil.
- callas pdfToolbox omitido por falta de CLI licenciado, perfiles KFPX y runner self-hosted; no se afirma certificación ISO 15930 independiente.
- Ejecución completa: https://github.com/CMarcos12/desarrollo2/actions/runs/50172817263 (success).


## CI — verificación del HEAD 83f3160 — 17/12/2026

- Confirmada la ejecución GitHub Actions [#50173261919](https://github.com/CMarcos12/desarrollo2/actions/runs/50173261919): Node.js 18/20/22/24 PASS, veraPDF para PDF/A-1b/2b/3b PASS y preflight estructural PDF/X-1a/3/4 con Kura 1.4.1 PASS.
- callas pdfToolbox quedó omitido por falta de CLI licenciado, perfiles KFPX y runner self-hosted. No se declara certificación independiente ISO 15930.
- Registro de estado en `ESTADO.md`; esta actualización documenta la ejecución existente y no presenta una nueva prueba de código.


## Correcciones de validación de imágenes — 17/12/2026

- BMP V5: validar que `bV5Reserved` sea cero; agregar regresión para cabecera inválida.
- GIF89a: rechazar los bits reservados del descriptor de imagen; agregar regresión para flags inválidos.
- Las pruebas están añadidas, pendientes de ejecución confirmatoria en CI para esta revisión.

## 17/12/2026 — Coherencia de color alternativo DeviceN

- La conversión CMYK→RGB auxiliar de colores DeviceN combina ahora las tintas mediante reflectancia multiplicativa, igual que el tint transform FunctionType 4 generado en el PDF.
- Se evita que la suma lineal anterior sobrestime las coberturas de proceso cuando se superponen varias tintas.
- Añadidas regresiones para mezclas parciales y los extremos de cobertura cero y completa; pendiente de CI.

- Corrección de integración de la regresión DeviceN: eliminada la importación duplicada de `toCmyk` en el archivo de pruebas; la ejecución CI anterior identificó este error de carga.


## 17/12/2026 — Validación de fecha ICC

- Endurecida la lectura de cabeceras ICC v2/v4: se valida el calendario completo del campo `dateTimeNumber`, incluyendo el día real de cada mes y los años bisiestos.
- Añadidas pruebas de fechas inválidas y del caso válido 29/02/2024.


## 17/12/2026 — Compatibilidad de fixtures ICC

- Actualizados los generadores ICC sintéticos distribuidos en los tests CLUT, inversión TRC y mft2 4D/B2A para incluir una fecha de creación válida, manteniendo estricta la validación del parser de producción.


## 17/12/2026 — Completar la normalización de fixtures ICC

- Todos los generadores ICC sintéticos de las suites CLUT, TRC, mft2 y PDF/X incluyen ahora una fecha de cabecera válida. Corregidos también los índices de la prueba de campos temporales.


## 17/12/2026 — Corrección de vectores de fecha ICC

- Reescrita la regresión de `dateTimeNumber` con vectores completos (año, mes, día, hora, minuto y segundo), incluyendo la regla de siglos 1900/2000.


## 17/12/2026 — Validación de clase ICC

- Endurecida la lectura de cabecera ICC para rechazar firmas de clase no definidas y aceptar las siete clases reconocidas por ICC.
- Añadidas pruebas de regresión para clases desconocidas.


## 17/12/2026 — Validación de campos reservados BMP

- `decodeBmp()` rechaza ahora `bfReserved1` y `bfReserved2` no nulos en `BITMAPFILEHEADER`, conforme al formato BMP.
- Se añadieron regresiones independientes para ambos campos utilizando un BMP V5 válido como fixture base.
- La validación ocurre antes de procesar dimensiones o datos de píxeles; no altera archivos BMP conformes.
- CI Node.js 18/20/22/24 pendiente para esta tanda.


## 17/12/2026 — Validación de paletas BMP indexadas

- `decodeBmp()` rechaza `biClrImportant` cuando supera el número efectivo de entradas de la paleta en imágenes indexadas de 1, 4 y 8 bits.
- Añadidas regresiones para valor superior, valor igual al tamaño de la paleta y valor cero.
- La validación se realiza antes de acceder a los píxeles y no altera el comportamiento de paletas conformes.


## 18/12/2026 — Previsualización de tintas planas según su cobertura

- `toRgb()` y `toCmyk()` aplican el nivel `tint` de `SpotColor` al CMYK alternativo, evitando mostrar una tinta parcial como sólida.
- Se valida de nuevo el objeto de tinta plana antes de convertirlo, incluidos objetos JavaScript construidos manualmente que evitan la fábrica pública.
- Añadidas regresiones para cobertura cero y parcial, conversión RGB/CMYK y estructuras malformadas.
- Verificación CI en curso sobre Node.js 18/20/22/24; no se declara aprobada hasta finalizar la ejecución.


## 18/12/2026 — Verificación completa de tintas planas

- La corrección de cobertura parcial de `SpotColor` pasó la matriz Node.js 18/20/22/24.
- Los fixtures PDF/A-1b/2b/3b pasaron veraPDF; los fixtures PDF/X-1a/3/4 pasaron qpdf, preflight estructural y Kura 1.4.1.
- Ejecución: [GitHub Actions #50190875089](https://github.com/CMarcos12/desarrollo2/actions/runs/50190875089), HEAD `bcb729ff4c89f8fffd0dcc2b058d3a36a4d9792f`.
- callas sigue omitido por falta de entorno licenciado; no se afirma certificación independiente ISO 15930.


## 18/12/2026 — Comparación ICC sin copias temporales

- Las comparaciones de igualdad de perfiles en el registro y conversión de imágenes usan `isByteIdenticalTo()` y evitan clonar los buffers ICC completos mediante el getter `buf`.
- Se conserva la comparación exacta byte a byte y el getter público mantiene su copia defensiva.
- Distribuciones ESM y CommonJS sincronizadas. CI del nuevo cambio pendiente.


## 18/12/2026 — Comparación ICC: robustez en límites de API

- IccProfile.isByteIdenticalTo() comprueba que ambos operandos conservan buffers ICC reales antes de comparar; objetos falsificados mediante el prototipo ya no provocan excepciones.
- La regresión también muta el buffer original y la copia devuelta por buf, y verifica que la comparación continúa usando snapshots privados.
- Se sincronizaron las distribuciones ESM y CommonJS. Validación CI de este commit pendiente.


## 18/12/2026 — Validación temprana de OutputCondition PDF/X

- El constructor valida ahora que `outputCondition`, cuando se proporciona en PDF/X-1a, PDF/X-3 o PDF/X-4, sea una cadena no vacía.
- Se conserva su carácter opcional; el identificador obligatorio `outputConditionIdentifier` mantiene su validación independiente.
- Se agregan pruebas runtime para null, números, booleanos, cadenas vacías y valores válidos en las tres variantes.


## 18/12/2026 — Validación estructural de campos extra ZIP

- El lector ZIP valida ahora el encuadre TLV de los campos extra tanto del directorio central como de cada cabecera local antes de ignorar sus contenidos.
- Rechaza encabezados de campo incompletos y longitudes que exceden el área declarada; mantiene la compatibilidad con campos extra opacos bien formados.
- Se añadieron regresiones para campo extra válido, encabezado truncado, payload fuera de límites y corrupción exclusiva de la cabecera local.
- La validación de esta revisión queda pendiente de GitHub Actions; no se atribuyen resultados de commits anteriores a este cambio.


## 18/12/2026 — Compatibilidad con nombres ZIP CP437

- El lector interpreta los nombres de entradas sin el bit UTF-8 mediante CP437, la codificación heredada definida por ZIP, en lugar de rechazarlos cuando contienen bytes no ASCII.
- Los nombres con el bit UTF-8 continúan sujetos a validación estricta y nunca recurren a CP437 como fallback.
- Se añadieron pruebas para un nombre CP437 con byte no ASCII y para bytes inválidos cuando el indicador UTF-8 está activado.
- La validación de este cambio queda pendiente de CI sobre el commit exacto.


## 18/12/2026 — Corrección de regresión de nombre CP437

- La primera CI del soporte CP437 ejecutó 331 pruebas y detectó una única expectativa incorrecta: el fixture cambia el primer byte del nombre `a.txt` a `0x82`, por lo que el resultado correcto es `é.txt` (no `étxt`).
- Se corrigió el nombre esperado y la consulta a `ZipReader.text()`; no se modificó el decodificador de producción.
- La nueva matriz Node.js 18/20/22/24 debe confirmar la corrección. El run anterior terminó con 330/331 PASS y no valida este commit.


## 18/12/2026 — Nombres Unicode ZIP (Info-ZIP 0x7075)

- El lector reconoce el campo Unicode Path versión 1 en el directorio central y la cabecera local.
- Solo aplica el nombre UTF-8 cuando el CRC-32 del nombre original coincide; versiones desconocidas y CRC no coincidentes se ignoran.
- UTF-8 inválido con CRC coincidente y campos Unicode Path duplicados se rechazan. El nombre resultante pasa por las reglas de seguridad de rutas existentes.
- Añadidas pruebas para nombre Unicode, CRC incorrecto, versión desconocida y UTF-8 malformado. CI pendiente.

## 18/12/2026 — Regresión de versión ICC en BCD

- Se añadieron pruebas explícitas para los dos dígitos BCD del byte de versión ICC: acepta nibbles decimales y rechaza nibbles fuera de BCD.
- Se comprueba además que los bytes reservados 10–11 de la cabecera de versión permanezcan en cero.
- No se modifica la lógica de producción: esta tanda cierra una brecha de cobertura sobre validaciones ya implementadas.
- Validación de esta regresión: pendiente de GitHub Actions sobre el commit de prueba y los commits documentales posteriores.

## 18/12/2026 — Cobertura negativa del directorio ICC

- Se añadieron regresiones para firmas duplicadas y no imprimibles, offsets dentro del directorio, offsets desalineados, payloads fuera del perfil, tamaños inferiores a la firma de tipo y directorios truncados/excesivos.
- Las pruebas usan perfiles sintéticos mínimos y verifican el rechazo específico de cada estructura malformada.
- La implementación de producción no se modificó en esta tanda; se amplía la cobertura de seguridad del parser existente.
- Validación de CI pendiente sobre el nuevo commit de pruebas.

## 18/12/2026 — Prueba integral de perfil ICC de salida PDF/X

- Se incorporó un perfil CMYK de salida sintético completo con los seis LUT A2B/B2A, tags mluc de descripción y copyright, punto blanco y LUT de gamut.
- La prueba confirma que la validación PDF/X recorre las tres intenciones (perceptual, relativa y saturación), no solo la presencia de las etiquetas.
- Se agregaron casos negativos para canales incompatibles en A2B2 y para un tag gamt que no devuelve exactamente un indicador.
- No se modificó producción: se amplía la verificación integral de la ruta de aceptación de perfiles de salida.
- La validación de esta tanda queda pendiente de CI sobre el commit de pruebas y sus commits documentales.

## 18/12/2026 — Corrección del fixture de gamut PDF/X

- CI #2410 detectó que el caso negativo del tag gamt alteraba el número de canales de un LUT mft2 sin ampliar su payload, por lo que el parser lo rechazaba antes por truncamiento.
- Se corrigió el fixture para construir desde el inicio una tabla mft2 estructuralmente completa de tres canales de entrada y dos de salida. Así, la prueba alcanza la validación semántica específica de gamt.
- No se debilitó ni cambió el parser de producción; el fallo era de la prueba, no de la lógica ICC.
- Nueva ejecución de CI pendiente sobre el commit corregido.

## 18/12/2026 — Registros mluc en perfiles de salida PDF/X

- Se añadieron casos negativos sobre alineación de offsets UTF-16 y pares surrogate incompletos en los registros mluc de descripción/copyright.
- Las pruebas pasan por la validación integral del perfil de salida PDF/X y verifican errores específicos, no solo el rechazo genérico del perfil.
- No se modificó el parser de producción: se protege con regresiones la validación existente de cadenas multilingües.
- La ejecución CI del fixture de gamut corregido y de estas nuevas pruebas sigue pendiente.

## 18/12/2026 — Serialización segura de nombres Separation/DeviceN

- Se añadió una regresión de integración con nombres de tintas que contienen espacios, delimitadores PDF (#, /, paréntesis) y caracteres UTF-8 no ASCII.
- La prueba comprueba la codificación por bytes #XX tanto en Separation como en los nombres de colorantes DeviceN, y que el nombre original no se inserta como sintaxis PDF sin escapar.
- No se modificó la implementación: el test fija el comportamiento correcto de la codificación ya existente.
- CI para este nuevo caso pendiente.

## 18/12/2026 — Selección de idioma en descripciones ICC mluc

- `IccProfile.description()` ahora prefiere el registro `en-US` cuando el tag `desc` contiene varios idiomas, en vez de devolver siempre el primer registro.
- Si no existe `en-US`, conserva el primer idioma declarado como alternativa estable.
- Se añadieron pruebas con registros `fr-FR`, `en-US`, `de-DE` y con un perfil sin `en-US`.

- Se ajustó la regresión de nombres de colorantes: el documento de prueba usa el perfil PDF convencional, por lo que el espacio alternativo Separation correcto es DeviceCMYK (DeviceRGB corresponde al caso PDF/A). La corrección alinea la expectativa con la configuración ejercitada, sin cambiar el serializador.

## 18/12/2026 — Fallback de idioma en descripciones ICC mluc

- La lectura de descripciones `mluc` prioriza `en-US`; si no está disponible, ahora selecciona el primer registro en inglés (por ejemplo, `en-GB`) antes de recurrir al primer idioma declarado.
- Se amplió la prueba de perfiles multilingües para cubrir `en-US`, fallback `en-GB` y fallback al primer registro cuando no hay inglés.
- La matriz CI de esta ampliación está pendiente.


## 18/12/2026 — Regresión de coordenadas ICC dispersas en ambas direcciones

- Se amplió la cobertura de `IccProfile.toXyz()` y `IccProfile.fromXyz()` con arrays dispersos, slots ausentes, `undefined`, valores no finitos, longitudes incorrectas y entradas `Float64Array`.
- Se mantienen casos positivos con coordenadas XYZ y valores de dispositivo válidos; los tests verifican el rechazo antes de ejecutar las transformaciones.
- No se modificó el algoritmo de color: la tanda protege los límites de entrada ya implementados contra huecos de arrays que `Array.prototype.some()` puede omitir.
- CI pendiente sobre el HEAD actualizado.


## 18/12/2026 — Validación ASCII de descripciones ICC v2

- `IccProfile.description()` ahora rechaza `descType` cuyo texto contiene bytes fuera del rango ASCII de 7 bits, además de exigir longitud válida y terminador NUL.
- Se añadieron regresiones para una descripción ASCII v2 válida y otra con un byte no ASCII; la descripción malformada devuelve cadena vacía en vez de exponer texto Latin-1 no conforme.
- No se altera la lectura `mluc` de perfiles v4 ni la validación de OutputIntent PDF/X.
- CI pendiente sobre el HEAD que contiene la corrección y su prueba.


## 18/12/2026 — UTF-16 estricto al exponer descripciones ICC mluc

- `IccProfile.description()` comprueba ahora los pares surrogate UTF-16 del registro `mluc` seleccionado antes de decodificarlo.
- Las secuencias altas/bajas aisladas o mal emparejadas devuelven descripción vacía; los pares válidos se conservan sin alteración.
- Se añadieron regresiones para descripción malformada en un perfil ICC genérico (fuera de la validación específica PDF/X) y para un carácter suplementario válido.
- La corrección evita que el decodificador UTF-16 sustituya silenciosamente datos ICC inválidos por U+FFFD. CI pendiente sobre el HEAD actualizado.


## 18/12/2026 — Validación integral de tablas ICC mluc

- `IccProfile.description()` valida ahora los bytes reservados del encabezado `mluc`, los códigos de idioma/país, los límites y la alineación de cada cadena, y las secuencias UTF-16 de todos los registros antes de devolver una descripción.
- Una traducción `en-US` correcta ya no puede ocultar registros multilingües adyacentes malformados; se conserva la prioridad `en-US`, después otro idioma inglés y finalmente el primer registro.
- Se añadieron regresiones para bytes reservados no nulos y un surrogate malformado en un registro no seleccionado.
- La distribución ESM/CommonJS se sincronizó mediante la compilación del repositorio; la validación CI de este HEAD está pendiente.


## [Unreleased] — 18/12/2026

- PDF: `PdfDocument.image()` rechaza desbordamientos en geometría derivada de imágenes (proporciones visibles, dimensiones inferidas, caja envolvente tras rotación y matriz de recorte), incluso cuando cada entrada numérica aislada es finita. Se añaden regresiones que verifican que el cursor no avance ante estos errores.
- La validación geométrica también cubre el ajuste automático de tamaño (incluido subdesbordamiento a cero) y los extremos/centros de la matriz de colocación.


## 18/12/2026 — Desbordamiento en esquinas de imágenes rotadas

- La validación geométrica de imágenes inspecciona ahora las cuatro esquinas tras aplicar la misma rotación usada por el escritor PDF, además de validar dimensiones, extremos y centro.
- El registro del XObject y de sus colocaciones se difiere hasta superar la validación completa; una entrada rechazada no deja recursos ni operadores parciales.
- Se añadió una regresión con coordenadas y dimensiones finitas cuyo giro de 45° desborda una esquina transformada.
- La validación CI del nuevo HEAD queda pendiente; no se atribuyen resultados de ejecuciones anteriores a este cambio.


## 18/12/2026 — Clave SHA-256 para la caché de imágenes

- La caché de XObjects de imagen deja de identificar contenido externo mediante SHA-1 y usa SHA-256. Esto evita que una colisión práctica de SHA-1 pueda hacer que dos archivos de imagen distintos compartan por error el mismo recurso PDF.
- Se añadió una regresión que verifica la reutilización de bytes idénticos, la separación de imágenes con contenido distinto, el contador de usos y el número de XObjects serializados.
- Se sincronizaron las salidas ESM y CommonJS con el código TypeScript.


### ToUnicode: herencia de CMaps
- Soporte para `/UseCMap` basado en referencias indirectas a streams: herencia de codespaces y asignaciones con override local, caché y detección de ciclos/profundidad.
- Los CMaps predefinidos por nombre siguen sin estar soportados y se rechazan explícitamente.


### Extracción de texto de fuentes simples
- Soporte inicial para el subconjunto ASCII y varios glifos extendidos de StandardEncoding (incluido como valor predeterminado), WinAnsiEncoding y MacRomanEncoding en fuentes simples sin `/ToUnicode`, incluyendo `/Differences` con glifos reconocidos. `/ToUnicode` mantiene prioridad; codificaciones no implementadas no se adivinan.


## 18/12/2026 — Validación del límite entre cabecera y datos en /ObjStm

- El lector comprueba ahora que, tras los pares número de objeto/offset declarados por /N, el resto de bytes hasta /First contiene únicamente whitespace PDF o comentarios.
- Se rechaza sintaxis residual en esa región, que antes podía quedar ignorada aunque el primer objeto empezara en el offset indicado.
- Se añadió una regresión con un token inesperado entre la cabecera y el primer objeto comprimido.

- La validación de cabecera conserva comentarios PDF y whitespace válido (incluidos CRLF); se añade una prueba positiva para evitar falsos rechazos.

## 2026-12-18 — Endurecimiento de límites léxicos de objetos indirectos PDF

- La cabecera de objetos indirectos ahora acepta exclusivamente los seis bytes de whitespace definidos por PDF; no utiliza la clase amplia `\\s` de JavaScript, que también admite separadores Unicode y tabuladores verticales ajenos a la sintaxis PDF.
- Se exige un límite PDF válido después de `obj`, `endobj` y `endstream`. Tokens con sufijos como `objx` o `endobjx` dejan de aceptarse por coincidencia parcial.
- Se añadieron pruebas negativas para palabras clave con sufijos y whitespace no permitido en la cabecera.

## Extracción recursiva de texto desde Form XObjects — 18-12-2026

- `PdfClassicReader.getPageTextRuns()` sigue operadores `Do` que invocan Form XObjects y extrae su texto con el diccionario de recursos del formulario o, si falta, con los recursos heredados del contexto invocador.
- Los XObjects de imagen se omiten; los formularios mantienen un estado de fuente local y no alteran el estado del llamador.
- Se detectan referencias circulares, se limita la profundidad configurable con `maxFormDepth` (32 por defecto) y se aplican límites agregados de bytes decodificados y operaciones a páginas y formularios.
- Se añadieron regresiones para texto de página y formulario, herencia de recursos, índices de stream independientes, ciclos, profundidad y presupuesto de bytes.
- La validación CI de estos cambios está pendiente; no se declara aprobada hasta que termine la ejecución asociada al HEAD final.

## Validación de objetos de texto PDF (18-12-2026)

- La extracción de texto ahora valida el estado de texto por content stream: rechaza `BT` anidados, `ET` sin apertura, objetos de texto que terminan sin `ET`, y operadores de fuente o muestra de texto fuera de `BT`/`ET`.
- La validación se aplica también dentro de Form XObjects; el estado de texto de cada formulario es local y no se filtra al llamador.
- Se añadieron regresiones para operadores de texto fuera de contexto, anidación, cierre sin apertura y objetos de texto sin cierre.
- CI de esta tanda pendiente; no se declara aprobada hasta completar la matriz del HEAD definitivo.

## Validación de operadores gráficos en objetos de texto (18-12-2026)

- La extracción rechaza los operadores gráficos de estado `q`/`Q` y la invocación `Do` dentro de un objeto `BT`/`ET`, donde no pertenecen.
- Se exige que `q` y `Q` no reciban operandos.
- Se añadieron regresiones para las tres operaciones dentro de objetos de texto y para operandos inválidos en `q`/`Q`.


## PDF reader
- Se endurece la validación de fuentes compuestas `/Type0`: `/DescendantFonts` es obligatorio y debe contener exactamente una fuente CID de subtipo `/CIDFontType0` o `/CIDFontType2`. Se agregan pruebas positivas y negativas.

- Se exige `/Type /Font` en el diccionario de la fuente CID descendiente. Los fixtures PDF/Type0 de las pruebas de `/ToUnicode` y `/UseCMap` se actualizaron para incluir una fuente CID estructuralmente válida; el caso deliberadamente incompleto ahora comprueba el rechazo explícito.


## Endurecimiento de fuentes CID
- Se valida `/BaseFont` y la estructura obligatoria de `/CIDSystemInfo` en las fuentes CID descendientes de recursos Type0.
- Se comprueban `/Registry`, `/Ordering` y `/Supplement`, incluyendo resolución de valores indirectos. Se agregan pruebas de estructuras incompletas y válidas.


## Validación CI de fuentes CID
- 541/541 pruebas aprobadas en Node.js 24; matriz Node 18/20/22/24 aprobada.
- veraPDF: fixtures PDF/A-1b, PDF/A-2b y PDF/A-3b aprobados.
- Preflight estructural PDF/X-1a/3/4 y contraste Kura aprobados (sin declarar certificación PDF/X).


## Parser de CMaps CID
- Añadido y exportado `parsePdfCidCMap` para CMaps de codificación CID con `cidchar` y `cidrange`, límites de recursos y validación estricta de codespace y asignaciones.
- La resolución de `/UseCMap` y nombres predefinidos queda explícitamente fuera de esta primera implementación.

- Optimizada la validación de pertenencia a codespace en CMaps CID mediante índices ordenados por longitud y búsqueda binaria; se añade regresión para rangos solapados.

- Corregido el reconocimiento de operandos decimales en bloques `cidchar` y `cidrange`; el caso fue detectado y reproducido en la matriz CI.

## Extracción Type0 con códigos CID
- Integrada la decodificación de /Identity-H y /Identity-V y de CMaps CID personalizados en el lector. PdfTextRun.cidCodes expone CIDs sin adivinar Unicode.
- /ToUnicode se aplica a los códigos fuente originales, manteniendo separadas las capas de codificación CID y texto Unicode.
- Los CMaps predefinidos distintos de Identity-H/V y la herencia /UseCMap de codificación siguen sin estar soportados y se rechazan explícitamente.

## Validación de fuentes CID
- Añadida validación estructural de /FontDescriptor, métricas y bbox para CID fonts, incluida la coherencia de los streams de fuente incrustada y el subtipo de FontFile3.


### PDF Type0 — herencia de CMaps CID
- Soporte de /UseCMap en streams de codificación CID con herencia de codespaces y asignaciones.
- Sobrescritura local segura de asignaciones heredadas; detección de ciclos y profundidad máxima de 32 niveles.
- Pruebas de parser y de integración del lector para herencia, sobrescritura y ciclos.
- Los CMaps predefinidos por nombre permanecen explícitamente fuera del alcance de esta implementación.

- Resolución acotada de /UseCMap contra los CMaps base predefinidos /Identity-H y /Identity-V, con pruebas de herencia desde diccionario y operador de contenido.


### Fuentes CID — validación de /CIDToGIDMap
- Validación del nombre /Identity (directo o indirecto) y streams de mapeo CID→GID con límite de 16 MiB y entradas de dos bytes.
- Rechazo de valores desconocidos, streams vacíos o de longitud impar y uso del campo en /CIDFontType0.
- La extracción de texto sigue exponiendo CID; no se afirma decodificación de glifos ni renderizado de fuentes.


### Validación de fuentes CID incrustadas
- Se añade validación estructural acotada de programas TrueType/SFNT en /FontFile2 y OpenType/CFF en /FontFile3, incluidas las cabeceras CFF/CFF2 internas.
- Se comprueban cabeceras, directorios, tags duplicados, límites de tablas y requisitos mínimos de /head y /maxp.
- Se valida la cabecera CFF 1.x de /Type1C y /CIDFontType0C y se rechazan combinaciones incompatibles de subtipo/stream.
- Los límites de expansión son 64 MiB; no se afirma soporte de renderizado ni validación semántica completa de los programas.


### Compatibilidad de extracción y validación CID
- Las comprobaciones esenciales de Type0 (/Encoding, /DescendantFonts y subtipo CID) permanecen activas. La validación ampliada de /FontDescriptor, /CIDToGIDMap y programas incrustados es opt-in mediante `PdfClassicReaderOptions.validateFontStructures`.
- El modo predeterminado mantiene la extracción de texto y los mapas /ToUnicode independientes, incluso en PDFs que omiten descriptores CID no necesarios para esa operación.


### Endurecimiento adicional del directorio SFNT
- La validación de fuentes TrueType/OpenType incrustadas ahora exige que cada tabla comience en un offset alineado a 4 bytes.
- Se rechazan intervalos de tablas no vacíos que se solapan, además de los tags duplicados y los offsets/longitudes fuera del stream.
- Se añaden regresiones negativas para offsets desalineados y tablas solapadas. La ejecución de CI sobre este cambio queda pendiente; no se considera validado hasta completar la matriz.


### Validación estructural de CFF/CFF2
- CFF 1.x ahora recorre Name, Top DICT, String y Global Subr INDEX; comprueba contadores, offSize, primer offset, orden de offsets y límites de cada bloque de objetos.
- CFF2 valida el tamaño y los límites de Top DICT y la estructura Global Subr INDEX de 32 bits.
- Se sustituyeron fixtures CFF que solo contenían una cabecera por estructuras INDEX mínimas coherentes, y se añadieron regresiones para offsets corruptos, índices truncados, Top DICT vacío y límites CFF2.
- La validación sigue siendo estructural: no interpreta completamente operadores DICT, charstrings, FDSelect/FDArray ni ejecuta glifos.

- Se añadió una regresión específica para un Global Subr INDEX CFF2 truncado, y se corrigieron dos fixtures de prueba que inicialmente no representaban correctamente el formato CFF/CFF2.

- La cabecera SFNT también valida `searchRange`, `entrySelector` y `rangeShift` contra `numTables`, y rechaza cantidades de tablas que no caben en los campos normativos.

- Se amplió la inspección SFNT TrueType: orden lexicográfico de etiquetas de tabla, versión y magicNumber de `head`, límites de `unitsPerEm` e `indexToLocFormat`, y versión/longitud/cantidad de glifos de `maxp`. Se añadieron regresiones para tablas fuera de orden, magicNumber, métricas inválidas, versiones desconocidas, `maxp` 1.0 truncada y fuentes sin glifos.


### Fixed
- Hardened TrueType cmap format 4 validation: reject overlapping or unordered segments, surrogate-code-point ranges, and malformed terminal sentinel segments. Added regression coverage.


### Fixed
- Validate Unicode scalar ranges and glyph-ID bounds against `maxp.numGlyphs` in TrueType cmap formats 12 and 13, with regression tests for surrogate intersections and missing glyphs.


### Fixed
- Validate glyph IDs and Unicode bounds in TrueType cmap formats 0, 4, 6 and 10; reject format 4 glyph-array overlap and format 6 surrogate ranges.


### Fixed
- Validate TrueType `head` bounding-box ordering, fontDirectionHint and glyphDataFormat; report malformed cmap format 4 sentinels before interpreting their glyph mappings.


### Fixed
- Keep cmap format 12 fixtures consistent with their mapped glyph range and test format 4 idRangeOffset bounds without corrupting the mandatory sentinel.
- Preserve distinct diagnostics for TrueType head metrics and invalid header fields.


### Fixed
- Verify SFNT table directory checksums against table contents, including the required zeroed `head.checkSumAdjustment` calculation.


### Added
- Validate consistency of horizontal and vertical metric table pairs (`hhea`/`hmtx`, `vhea`/`vmtx`) in TrueType and OpenType CFF/CFF2 fonts.


### Added
- Validate OpenType `name` table formats 0 and 1, including string storage bounds, UTF-16BE string lengths, language-tag records and format 1 language references.

- Validate OpenType `OS/2` versions 0–5, including weight/width classes, character ranges, vertical metrics and optical-size bounds.


### Validación de fuentes OpenType
- Añadir validación estructural de la tabla `post` para formatos 1.0, 2.0, 2.5, 3.0 y 4.0, incluyendo coherencia del número de glifos con `maxp`, límites de nombres personalizados e índices por glifo.
- Incorporar regresiones válidas y malformadas para cada variante soportada.


- (Entrada supersedida por corrección posterior): se había interpretado incorrectamente que `post` 2.5 no contenía contador. La estructura correcta de 2.5 incluye `numGlyphs` en el byte 32 y offsets desde el byte 34; solo Apple `post` 4.0 obtiene el tamaño de array desde `maxp` y comienza en el byte 32.


- Endurecer los nombres personalizados de `post` 2.0: validar el alfabeto ASCII permitido y longitudes entre 1 y 63 caracteres, con pruebas de regresión.

- Validar que los GID de las asignaciones no predeterminadas de `cmap` formato 14 estén dentro del rango definido por `maxp.numGlyphs`.

- Corregida la validación OpenType `post` 2.5: ahora lee y contrasta el campo `numGlyphs` con `/maxp`, y comienza el array de offsets en el byte 34. El formato Apple 4.0 mantiene su array desde el byte 32.

- Evitar falsos positivos en Apple `post` formato 4: tratar sus entradas como códigos de carácter de impresora uint16, no como escalares Unicode; `0xFFFF` sigue siendo el marcador de ausencia.

- Añadida validación estructural de la tabla TrueType `gasp`, incluidos rangos PPEM ordenados, flags por versión y sentinel `0xFFFF` obligatorio.

- Diferenciados los errores de cabecera, contador, rangos truncados y bytes sobrantes en la validación de `gasp`.

- Añadida validación de `kern` OpenType versión 0/formato 0: pares ordenados, GID existentes, campos de búsqueda y límites de subtablas.

- Validar el tamaño de instrucciones TrueType de glifos simples y compuestos contra `/maxp.maxSizeOfInstructions`.

- Añadida validación de la tabla TrueType `hdmx`, contrastando el tamaño de registros con `/maxp`, el orden PPEM, el ancho máximo y el padding.

- CI integrada: 596 pruebas en Node 18/20/22/24, preflight PDF/X-1a/3/4 y validación veraPDF PDF/A-1b/2b/3b aprobados para el código de esta tanda.
