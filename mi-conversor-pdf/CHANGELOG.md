# Changelog

All notable changes in the audit branch are documented here.

## Unreleased — ongoing technical audit
- ICC/CLUT: la interpolación de cuatro dimensiones dejó de sustituir temporalmente `this.grid`; ahora la cuadrícula reducida se pasa explícitamente al interpolador tetraédrico. Esto evita mutación de estado interno durante la evaluación y se cubre con una regresión que verifica resultados repetidos y conservación de la referencia/dimensiones originales.
- ICC/LUT: las curvas de entrada y salida de `mft1`/`mft2` se leen ahora mediante un validador común de tablas muestreadas, que comprueba límites y monotonía antes de interpolar. En `mAB`/`mBA`, los desplazamientos de secciones deben ser únicos, alineados y estar dentro de la etiqueta; las curvas, matrices y CLUT quedan limitadas por el inicio de la siguiente sección para impedir lecturas solapadas. Se añadieron regresiones para curvas LUT descendentes y offsets duplicados.
- ICC/TRC: las curvas `curv` muestreadas ahora rechazan tablas decrecientes y gamma cero; las etiquetas XYZ se validan por finitud y el punto blanco `wtpt` exige componentes positivos. Se agregaron pruebas de regresión para tabla no monótona y gamma cero.
- ICC/TRC: el lector de curvas paramétricas `para` valida gamma positivo, coeficiente `a` positivo cuando corresponde y umbrales `d` dentro de 0–1. Muestrea el dominio de transferencia para rechazar resultados no finitos o curvas decrecientes antes de incorporarlas al perfil. Se añadieron fixtures para los cinco tipos ICC (0–4), coeficientes inválidos, umbrales fuera de rango y desbordamiento numérico.
- ICC/CLUT: `Clut.fromFunction()` valida resolución y canales antes de reservar memoria, limita la tabla generada a 64 MiB (igual que el lector de CLUT ICC) y rechaza callbacks que no rellenen todos los canales con valores finitos. Evita asignaciones descontroladas y resultados contaminados por valores de iteraciones anteriores. Incluye regresiones de límites, dimensiones inválidas y muestras incompletas.
- ICC/CLUT: el constructor público rechaza tablas con muestras no finitas y `eval()` comprueba el número/validez de entradas y el tamaño/tipo del buffer de salida antes de interpolar. Se cubren entradas NaN/Infinity, dimensiones incorrectas y saturación de valores de entrada al rango de la tabla.
- ICC API: `IccProfile.toXyz()` y `fromXyz()` ahora validan la intención de renderizado y la forma/validez numérica de sus componentes antes de procesar perfiles. `toXyz()` normaliza componentes de dispositivo al intervalo documentado 0–1; `fromXyz()` conserva XYZ finitos fuera de ese intervalo para no recortar prematuramente colores fuera de gamut. Se añadieron pruebas de entradas truncadas, no finitas, intención desconocida y límites de dispositivo.

## Unreleased — ongoing technical audit
- DOCX/tablas: las celdas con `w:vMerge` aplican `w:vAlign` sobre la altura combinada total. El cálculo se optimizó a una pasada inversa lineal respecto del número de celdas y la regresión geométrica ahora incluye dos filas de continuación; pendiente de CI.
- DOCX/tablas: `w:vMerge` ahora valida estrictamente el enumerado OOXML. Acepta `restart`, `continue` y el valor omitido (continuación predeterminada); valores desconocidos generan advertencia y no crean ni prolongan combinaciones verticales.
- Regresión: se comprueban valores inválidos, continuación huérfana después de una combinación interrumpida y las formas válidas de continuación.
- GitHub Actions run `49185795203` (#933): **success en los cinco jobs**. `npm test` aprobó **166/166 pruebas** en Node.js 18, 20, 22 y 24, y 166/166 en la integración extendida.
- La integración volvió a validar 12 muestras PDF/A con veraPDF (`isCompliant=true`), conversión de los siete DOCX, qpdf y comparación de maquetación con LibreOffice. Los siete documentos conservaron la misma cantidad de páginas que sus referencias; la comparación sigue siendo diagnóstica, no una garantía de equivalencia visual con Word.
- Las distribuciones ESM y CommonJS se reconstruyeron y publicaron con la corrección de `w:vMerge`.
- DOCX/secciones continuas: se expone `PdfDocument.columnTop` para medir la altura real de la columna activa sin confundirla con el margen superior de página. Las cadenas `w:keepNext` y las filas de tabla se preevalúan con esa capacidad; si caben en una página completa pero no en la retícula continua reducida, pasan a una página nueva.
- Regresiones de paginación: cadena keepNext completa en página nueva, fila alta de tabla en sección continua, y reinicio de `columnTop` al crear página. GitHub Actions run `49120859960` (head `1dd3bf52`) aprobó cinco jobs: 163/163 pruebas en Node 18/20/22/24 e integración extendida.
- La integración extendida mantuvo las siete comparaciones DOCX; `columnas.docx` siguió en 2/2 páginas (line F1 89,6 %, page-word F1 89,1 %, document-word F1 100 %). Las doce muestras PDF/A pasaron veraPDF; qpdf y los checks de conversión/keepNext también aprobaron.
- DOCX/columnas OOXML: se admiten columnas desiguales con `w:equalWidth="false"`, anchos `w:col/@w:w` y espacios `w:col/@w:space`. Se validan contra el ancho imprimible; configuraciones incompletas o imposibles generan advertencia y fallback uniforme.
- API de composición: `PdfDocument.setColumnWidths(widths, gaps)` configura anchos explícitos y separaciones por pares, conserva el estado al cambiar de página y valida sin alterar el diseño si la configuración no cabe.
- Regresiones nuevas: geometría asimétrica, avance de columna, reinicio a columnas uniformes, valores OOXML booleanos y fallback de medidas fuera de rango. GitHub Actions run `49119023527` (head `d6e261c5`) aprobó cinco jobs: 160/160 pruebas en Node 18/20/22/24 e integración extendida. La nueva prueba también verifica que los anchos desiguales sobreviven a un salto de página.
- DOCX/multicolumna: las cadenas `w:keepNext` avanzan a la siguiente columna disponible en lugar de provocar un salto de página que deje la columna vacía. Se añadió una regresión con el fixture real `columnas.docx` y sus ocho titulares `Heading 2`.
- Fidelidad DOCX: `columnas.docx` pasó de 4 páginas a 2, igualando las 2 páginas de LibreOffice; line F1 89,6 %, page-word F1 89,1 % y document-word F1 100 %. La comparación sigue siendo diagnóstica y no impone umbrales generales.
- CI del head `652f19d4` (run `49117304172`): cinco jobs success; 156/156 pruebas en Node.js 18/20/22/24; integración extendida con qpdf, conversión DOCX y comparación LibreOffice aprobada. Las doce muestras PDF/A también pasaron veraPDF.
- Validación PDF/A: doce muestras concretas (PDF/A-1b/2b/3b, siete DOCX PDF/A-2b, un caso multilingüe y uno con enlaces URI) pasaron veraPDF en CI; esto no equivale a certificación universal. PDF/X sigue pendiente de preflight externo.
- CI: la matriz Node.js 18/20/22/24 ejecutó **155 pruebas, 155 aprobadas y 0 fallidas en cada runtime** (run `49112896488`); el job extendido Node.js 22 también aprobó la conversión DOCX, qpdf, comparación con LibreOffice y veraPDF.
- Tablas nativas: prueba de regresión que mide la posición de texto para verificar que `TableCell.valign` prevalece sobre la alineación vertical de columna. Se corrigió el patrón de captura de coordenada antes de aceptar el resultado.
- Tablas nativas: `TableCell.fontSize` permite variar el tamaño tipográfico por celda; el cálculo de líneas y altura de fila utiliza ese tamaño y valida valores finitos positivos. Se añade prueba de geometría y rechazo de tamaños inválidos. `headers` también acepta cadenas u objetos `TableCell`; admite encabezados con `colSpan` y formato por celda, manteniendo la validación de encabezados numéricos inválidos. Se añade prueba de geometría y prioridad de color de texto.
- API de tablas nativas: `valign` permite alinear verticalmente cada columna (`top`, `center`, `bottom`) y se valida en tiempo de ejecución; la posición se recalcula por fragmento de fila.
- API de tablas nativas: `keepRows: true` evita dividir filas que caben en una página completa cuando el espacio restante es insuficiente; las filas mayores que el área imprimible conservan la fragmentación. Se añadió una regresión que contrasta ambos comportamientos. GitHub Actions run `49107768569` ejecutó la suite completa: 148 pruebas aprobadas, 0 fallidas. La corrección posterior para reservar la altura de cabecera repetida está en el head siguiente y requiere su propia ejecución.
- DOCX/tablas: valida `w:vAlign` directo y condicional; admite `top`, `center` y `bottom`, y advierte valores desconocidos antes de aplicar el valor predeterminado superior. Nueva prueba de integración inspecciona las coordenadas del texto en el PDF, no solo el modelo XML.
- DOCX/tablas: cuando una fila multipágina contiene un párrafo indivisible `w:keepLines` que no cabe en el espacio restante, pero sí en una página nueva, el primer fragmento se difiere a la siguiente página en lugar de abortar la conversión. La premedición de `w:keepNext` usa por separado la capacidad de página nueva y el espacio tras el título.
- Prueba de regresión: fila multipágina con celdas de distinta altura, párrafo `keepLines` y título `keepNext`; GitHub Actions run `49106805590` validó la compilación y ejecutó `npm test` sobre la rama actual: 146 pruebas pasaron y 0 fallaron.
- DOCX: `wp:wrapTight` y `wp:wrapThrough` ya leen `wp:wrapPolygon` (coordenadas normalizadas 0–21600), conservan el contorno en el objeto flotante y calculan las franjas horizontales que debe evitar cada línea de texto. Si el polígono falta o es inválido, se emite advertencia y se usa la exclusión rectangular. La banda por línea es conservadora (unión de intervalos del contorno a lo largo de su altura); no equivale a la composición completa de Word para transparencias ni a un motor de tipografía poligonal exacto.
- DOCX/objetos flotantes: se conserva `wp:wrapSquare/@wrapText` (`left`, `right`, `bothSides`, `largest`) en las exclusiones de texto; el motor limita el tramo de línea al lado indicado o escoge el más ancho. Los valores desconocidos generan advertencia y usan `bothSides`. Si no existe espacio suficiente en el lado solicitado, el texto continúa debajo del objeto en vez de invadir el lado contrario. El motor conserva un único tramo continuo por línea; `bothSides`/`largest` seleccionan el tramo más ancho y no componen texto simultáneamente a ambos lados. Pruebas de parseo OOXML y regresión añadidas.
- DOCX/objetos flotantes: se validan los valores de `relativeFrom`; los valores desconocidos y `character` generan advertencia y usan un origen seguro. También se advierte que `allowOverlap=false`, `layoutInCell=false` y márgenes interiores/exteriores con páginas espejo no están implementados; se añade prueba de regresión.
- DOCX/objetos flotantes: `simplePos` conserva su coordenada absoluta incluso cuando `wrapTopAndBottom` rebasa el área imprimible; no se fuerza un salto de página que cambie su posición ni lo reancla al párrafo. Prueba de regresión añadida.
- DOCX/objetos flotantes: se implementa `wp:anchor/@simplePos="1"` con coordenadas absolutas de página desde `wp:simplePos`; estas prevalecen sobre `positionH`/`positionV`. Coordenadas ausentes o inválidas generan advertencia y se usa el posicionamiento relativo como alternativa. Se añaden pruebas de parseo y colocación.
- DOCX/objetos flotantes: los objetos `behindDoc` se dibujan detrás del texto y ya no crean exclusiones de ajuste; los objetos delante del texto siguen reservando su área cuando usan `wrapSquare` o `wrapTopAndBottom`. Se añadió una prueba de regresión sobre el motor de layout.
- DOCX/objetos flotantes: `wp:anchor/@behindDoc` acepta las representaciones booleanas OOXML `1`, `true` y `on` sin perder el posicionamiento ni el ajuste del objeto. Se añadió una prueba que verifica offsets horizontal/vertical, distancias y `wrapTopAndBottom`.
- DOCX/tablas: se restaura el inicio en página limpia para filas que superan una página cuando ya hay filas de datos anteriores en la misma tabla. La primera fila extensa de una tabla, sin datos previos, puede usar el espacio restante para mantener unido un título `keepNext`; los fragmentos de continuación usan capacidad completa.
- DOCX/tablas: las filas fragmentadas admiten una capacidad específica para el primer fragmento; si hay espacio suficiente, comienza junto al título `keepNext` y las cabeceras, y los fragmentos siguientes recuperan la altura completa de página.
- DOCX/objetos flotantes: `wrapTight` y `wrapThrough` usan `wrapPolygon` para calcular exclusiones poligonales conservadoras por banda de línea. `wrapThrough` no garantiza todavía el flujo por huecos internos o zonas transparentes; el motor conserva una sola franja horizontal por línea y no equivale al diseño exacto de Word. Si el polígono es inválido, se advierte y se usa una exclusión rectangular.
- DOCX/paginación: la premedición de `keepNext` reserva primero el espacio del título y de las cabeceras repetidas antes de calcular el primer fragmento de una fila desmesurada; evita que ese fragmento consuma todo el espacio y se separe del título.
- DOCX/tablas: los párrafos de celda con `w:keepLines` se tratan como unidades indivisibles durante la fragmentación de filas; si no caben en el fragmento actual, pasan completos al siguiente.
- DOCX/paginación: si la primera fila de datos de una tabla vinculada a un título supera una página, la premedición usa la altura de su primer fragmento y las cabeceras repetidas; evita dejar el título separado de la primera continuación.
- DOCX/paginación: un párrafo `w:keepNext` inmediatamente anterior a una tabla mantiene el título junto a la primera fila, sin forzar que toda la tabla permanezca en la misma página. Se añadió una prueba DOCX→PDF de esta relación.
- DOCX/paginación: una cadena `w:keepNext` termina antes de un párrafo siguiente con `w:pageBreakBefore`; se evita trasladar el título a través de un salto explícito. Se añadió una prueba de conversión DOCX→PDF que verifica ambas páginas.
- DOCX/paginación: los párrafos consecutivos enlazados mediante `w:keepNext` se miden como grupo y se trasladan juntos a la página siguiente cuando el espacio restante no alcanza, evitando títulos huérfanos al pie de página.
- DOCX/tablas: las filas cuyo texto supera la altura imprimible se dividen por líneas y continúan en páginas siguientes; se repiten las filas de encabezado y se respeta `w:cantSplit`.
- DOCX/tablas: las filas marcadas `w:cantSplit` que no caben en una página generan un error explícito en vez de dividirse; imágenes, tablas anidadas y bloques indivisibles que exceden la página también se rechazan.
- DOCX/tablas: se conserva la alineación vertical superior, centrada e inferior de las celdas cuando la fila se dibuja completa, incluida la compatibilidad con el nuevo motor de fragmentación.
- DOCX/tablas: se interpretan y dibujan los bordes diagonales de celda `w:tl2br` y `w:tr2bl`, incluidos los valores `nil`/`none` para desactivarlos.
- DOCX/tablas: los bordes lógicos `w:start`/`w:end` se conservan y se resuelven a izquierda/derecha según `w:bidiVisual`; los bordes físicos explícitos prevalecen. Los bordes lógicos de párrafo también se resuelven según `w:bidi`.
- DOCX/tablas: los márgenes lógicos `w:start` y `w:end` se conservan y se resuelven a izquierda/derecha según `w:bidiVisual`; los márgenes físicos explícitos prevalecen y se mantienen separados hasta conocer la dirección visual de la tabla.
- DOCX/tablas: si `w:tblGrid` declara menos columnas que las utilizadas por las filas, la cuadrícula se amplía con anchos uniformes para evitar celdas sin ancho y aplicar `lastColumn` solo a la columna final real.
- DOCX/tablas: se admiten márgenes `w:tcMar` en estilos condicionales (`firstRow`, columnas y esquinas); los márgenes directos de `w:tcPr` prevalecen lado por lado y los lados ausentes heredan el nivel inferior.
- DOCX/tablas: `w:gridBefore` y `w:gridAfter` se validan antes de posicionar celdas; valores negativos, no enteros, no numéricos o fuera de rango se ignoran con advertencia y no desplazan falsamente la cuadrícula.
- DOCX/tablas: las pruebas cubren también la cuadrícula inferida cuando falta `w:tblGrid`, incluida la aplicación correcta de `lastColumn` en filas de distinta longitud.
- DOCX/tablas: los rellenos de estilos condicionales ahora se superponen a las propiedades de la tabla sin borrar el sombreado base cuando una condición (por ejemplo `firstRow`) solo define bordes o alineación.
- DOCX/tablas: el estilo condicional `lastColumn` se calcula respecto a la cuadrícula completa (`w:tblGrid` o su inferencia), no respecto al número de celdas de una fila irregular.
- DOCX/tablas: los estilos condicionales de fila, columna y esquina también pueden aportar bordes de celda y alineación vertical; los valores definidos directamente en `w:tcPr` prevalecen sobre el estilo de tabla.
- DOCX/tablas: `w:tblLook` interpreta correctamente la máscara hexadecimal `w:val` (con desactivación segura de bandas si es inválida) y admite condiciones de estilo `lastRow`, `nwCell`, `neCell`, `swCell` y `seCell`, además de primera/última columna y bandas verticales.
- DOCX/tablas: se aplican las condiciones de estilo `firstColumn`, `lastColumn`, `band1Vert` y `band2Vert` según `w:tblLook`, incluidos sus indicadores explícitos y la máscara hexadecimal. El formato condicional de columna se aplica al texto y al relleno de cada celda; el formato directo de la celda conserva prioridad.


- DOCX/tablas: las filas marcadas `w:tblHeader` solo se consideran encabezado repetible si forman un bloque contiguo desde la primera fila; se respeta `w:val="0"` y se advierte si el marcador aparece después de comenzar el cuerpo de la tabla.

- DOCX/tablas: se conservan las columnas omitidas al inicio (`w:gridBefore`) y al final (`w:gridAfter`) de cada fila como celdas de cuadrícula vacías, evitando desplazar horizontalmente las celdas reales. Si falta `w:tblGrid`, se infiere el número de columnas a partir de las filas y se usan anchos uniformes con advertencia explícita.

- DOCX: se interpreta `w:pgNumType` por sección para reiniciar el campo `PAGE` desde `w:start` y aplicar formatos decimal, decimal con cero inicial, romano y alfabético. Los valores no soportados o fuera de rango se ignoran con advertencias; el inicio admite 0–32767; `NUMPAGES` sigue representando el total del documento.

- DOCX/PDF: los estilos `Heading 1`–`Heading 9` y `w:outlineLvl` se convierten en marcadores PDF jerárquicos con destinos vinculados a la posición maquetada; se incluyen títulos anidados en tablas, cuadros de texto y grupos. La API `PdfDocument.addOutlineItem(title, level, destination)` permite crear índices desde código, valida niveles/títulos y omite destinos inexistentes. PDF/X omite la navegación interactiva.
- DOCX: `appendDocx` reserva nombres de destino únicos por documento y reescribe los marcadores y enlaces internos del archivo añadido, evitando que dos documentos con marcadores homónimos apunten accidentalmente al primero.


- PDF/DOCX: los hipervínculos externos `http:`, `https:` y `mailto:` se convierten en anotaciones `/Link` con acción `/URI`; los marcadores Word se exportan como destinos PDF con nombre y los enlaces internos (`w:hyperlink w:anchor`, campos `HYPERLINK \\l`) como anotaciones `/Dest`. Los destinos se resuelven después de paginar todo el documento, por lo que también funcionan los enlaces adelantados a marcadores posteriores. `RichSpan.anchor` y `RichSpan.href` permiten crear destinos y enlaces internos/externos desde la API. Se rechazan esquemas activos, credenciales, URI con controles y nombres de destino no válidos; PDF/X omite los enlaces.
- DOCX: también se reconocen campos complejos `HYPERLINK` con URL externa segura (incluidas instrucciones divididas en runs); se conserva el texto de resultado y se enlaza. Se rechazan campos con esquemas activos o destinos no compatibles.
- DOCX: los hipervínculos conservan la apariencia habitual azul y subrayada, respetando el formato explícito de cada run; los destinos externos e internos seguros se convierten en enlaces PDF clicables.
- Added CI on GitHub Actions for TypeScript compilation and conversion smoke tests.
- Added dual ESM and CommonJS build outputs and conditional package exports.
- Added automated tests for the public ESM and CommonJS entry points, including real two-page PDF generation with vector shapes through both APIs and rejection of PDF/X without a CMYK output profile.
- Fixed section orientation inheritance: a section that changes only margins or columns now preserves the previous page orientation; explicit portrait/landscape changes remain supported, with regression coverage.
- Added validation for column count, spacing, and available text width; invalid multi-column layouts now fail before mutating document layout state, with regression coverage.
- Added pagination for oversized table rows across pages, repeating table headers on continuation pages, and regression coverage for blank rows at page boundaries.
- Added DOCX multicolumn section regression coverage: section column count/spacing and explicit column breaks are parsed and passed through PDF rendering.
- Added an export-time DOCX header/footer regression: first-page and even-page variants are selected and the callback draws on both pages during PDF serialization.
- Updated the DOCX conversion support matrix to document existing multicolumn sections, column breaks, first/even headers and footers, and anchored objects more accurately.
- Added DOCX first-page and even-page header/footer variants: parses `w:titlePg`, `w:evenAndOddHeaders`, and `headerReference`/`footerReference` types `first` and `even`; references inherit independently across sections, with a regression fixture covering all six variants.
- Added DOCX section start parity: `w:type="oddPage"` and `w:type="evenPage"` are mapped to page-parity-aware section starts, inserting a blank page when needed; synthetic conversion tests cover both cases.
- Fixed DOCX header/footer omissions: tables, charts and grouped drawings are retained and rendered; documents that define only `first`/`even` variants still activate header/footer processing. PAGE/NUMPAGES tokens are substituted recursively inside tables, text boxes and grouped blocks.
- Fixed DOCX package relationship resolution: relative `..` segments are normalized, percent-encoded URI path segments are decoded for ZIP lookup, and targets that escape the package root or contain invalid path forms are ignored with a warning. Added regression tests for encoded image names, parent-relative media paths, and root traversal.
- Hardened the DOCX ZIP reader with archive structure validation, duplicate-entry rejection, supported-method checks, decompressed-size limits, and CRC32 integrity verification.
- Tightened ZIP central-directory integrity checks: declared directory size must end exactly after the declared entries; local-header offsets must remain before the central directory and cannot be reused by multiple entries.
- ZIP reader now rejects unsupported general-purpose flags (strong encryption, patched data, enhanced compression, masked headers and reserved bits) while allowing the standard DEFLATE options and data-descriptor flag.
- ZIP entries using the data-descriptor flag now validate the optional-signature descriptor and its CRC32/compressed/uncompressed sizes against the central directory; regression tests cover valid and corrupted descriptors.
- Hardened ICC profile parsing with declared-size, tag-table, tag-offset, tag-size, and tone-curve bounds checks; duplicate ICC tags and singular RGB matrices are rejected.
- Added direct grayscale ICC conversion in both directions (gray ↔ RGB), including byte-buffer conversion.
- Added 1D and 2D CLUT interpolation, bounded LUT table reads, mft2 XYZ PCS decoding, and corrected mBA curve/CLUT channel handling.
- PDF/X creation now requires a parseable CMYK ICC output profile; a condition identifier alone is no longer accepted as a substitute. Regression tests exercise PDF/X-1a, PDF/X-3, and PDF/X-4 output intents.
- Font selection now rejects missing glyphs instead of silently selecting a font that would emit `.notdef`; combining marks and joiners inherit the preceding font, and Devanagari danda punctuation selects the appropriate fallback script.
- Added ZIP regression tests for stored/deflate entries, malformed archives, false size declarations, oversized entries, duplicates, inconsistent local headers, and unsupported compression methods.
- Documented that the library requires Node.js core modules and is not directly browser-compatible.
- Hardened PNG decoding with chunk/dimension validation, bounded IDAT and ICC decompression, filter validation, Adam7 checks, and tRNS transparency handling.
- Hardened BMP and GIF decoders with dimension, palette, block, LZW, and data-bound checks.
- Hardened JPEG segment parsing, ICC fragment sequencing, component/table checks, scan truncation detection, and memory limits.
- Added integration tests against the project's real PNG, BMP, GIF, baseline/progressive/grayscale/RGB/CMYK JPEG, and ICC fixtures.
- Added a PDF layout comparison tool with page-aligned line/word scores, document-wide word fidelity, unmatched text samples, and normalized position error; CI compares all seven DOCX fixtures against LibreOffice PDFs and retains source DOCX, generated/reference PDFs, and JSON reports.
- Corrected CI DOCX font setup to install Carlito/Caladea and allow the FontCatalog to resolve Calibri/Cambria substitutions instead of forcing DejaVu Sans for every DOCX.
- Fixed top/bottom-wrapped anchored objects that crossed the bottom content margin: they now move to the next column/page with their anchor paragraph. The `anclados.docx` regression now matches the reference page count (3/3) and all document words (100%).
- Updated CI audit records with the latest successful 70-test run. The current integration run also completed all bundled DOCX conversions and layout comparisons; veraPDF reported `isCompliant="true"` for the tested PDF/A-1b, PDF/A-2b, PDF/A-3b, multilingual PDF/A-2b, and seven DOCX-derived PDF/A-2b fixtures. These results apply only to the tested files and profiles.

This audit does not claim universal or official PDF/A or PDF/X conformance. The current veraPDF results apply only to the tested fixtures.

- ZIP: el lector calcula los límites de cada registro local y rechaza regiones comprimidas o descriptores que invaden la siguiente entrada o el directorio central; se añadió una regresión con dos registros solapados.
- DOCX/OPC: los identificadores duplicados en un archivo de relaciones ya no sustituyen silenciosamente el destino anterior; el ID ambiguo se invalida y genera una advertencia. Se añadió una regresión para relaciones de imágenes duplicadas.
- XML/OOXML: el analizador ahora valida cierres y anidamiento, exige un único elemento raíz, respeta comillas al localizar el final de etiquetas, detecta atributos duplicados y referencias a entidades/carácteres inválidos, rechaza DTD/declaraciones externas y comprueba los puntos de código literales en todo el documento, incluidos comentarios y etiquetas. También rechaza `<` sin escapar en atributos y `]]>` fuera de CDATA. Se añadieron pruebas para documentos truncados y estructuras malformadas.
- XML/OOXML: también se rechazan caracteres literales prohibidos por XML 1.0, el carácter `<` sin escapar en atributos y la secuencia `]]>` fuera de CDATA, con pruebas de regresión.
- ZIP: la detección de descriptores distingue la firma opcional de un CRC que casualmente tiene el mismo valor; se añadió un fixture válido de colisión para la variante sin firma.
- XML/OOXML: se limitaron la profundidad de anidamiento (256 niveles) y el número de elementos (500.000) para evitar agotamiento de pila y memoria al procesar paquetes no confiables; se añadieron pruebas de ambos límites.
- XML/OOXML: se endureció la gramática de declaraciones XML e instrucciones de procesamiento; se valida la posición y unicidad de la declaración, los separadores de atributos, los cierres y la sintaxis de etiquetas vacías, los comentarios con guiones prohibidos y la normalización de espacios en atributos. Se admite BOM UTF-8 inicial. Se añadieron pruebas de regresión.
- DOCX/OPC: se validan `TargetMode` y las referencias URI internas; se rechazan esquemas y autoridades externas disfrazadas de rutas internas, separadores codificados y caracteres de control en segmentos. Los IDs duplicados siguen invalidándose incluso si la relación repetida contiene otros campos inválidos. Se añadieron pruebas.
- XML/OOXML: se implementó la normalización de finales de línea XML 1.0 antes del análisis; los espacios literales de atributos se normalizan sin alterar tabulaciones introducidas mediante referencias numéricas. Se añadieron pruebas.
- CI: la integración completa del 13-12-2026 terminó correctamente en GitHub Actions run `49078038389`: 82 pruebas Node.js y 7 pruebas Python aprobadas, siete DOCX convertidos y comparados con LibreOffice, y once archivos PDF/A con resultado `isCompliant=true` en veraPDF. La auditoría detallada está en `CI_AUDIT.md`.

- DOCX/tablas: `w:trHeight` distingue `exact` (altura fija) de `atLeast` (altura mínima); reglas desconocidas se interpretan como `atLeast` con advertencia y valores no válidos se ignoran.

- DOCX/tablas: al quedarse sin espacio vertical, la tabla continúa en la siguiente columna disponible antes de pasar a otra página; se añadió una regresión con filas de altura fija en una sección de dos columnas.

- DOCX/tablas: al continuar una tabla en otra columna, cada fila vuelve a calcular su origen horizontal usando la columna activa; evita dibujar filas posteriores en la columna anterior.

- DOCX/tablas: se valida la continuidad de `w:vMerge`; una continuación debe seguir inmediatamente a una combinación activa con el mismo intervalo de columnas. Las continuaciones huérfanas o con `gridSpan` distinto se ignoran con advertencia.

- DOCX/tablas: se interpretan los márgenes individuales `w:tcMar` por celda (top/right/bottom/left y start/end); el cálculo de ancho, altura y alineación vertical del contenido usa esos márgenes. Valores negativos o no numéricos se ignoran con advertencia.
- DOCX/tablas: los márgenes `w:tcMar` aceptan unidades `dxa`; `w:type="nil"` equivale a cero. Unidades desconocidas, valores fraccionarios, negativos o excesivos se ignoran con advertencia.
- DOCX/tablas: `w:gridSpan` se valida como entero positivo de 1 a 256; valores fraccionarios, nulos, negativos, no numéricos o excesivos se sustituyen por una columna y generan advertencia.
- DOCX/tablas: se interpreta la sangría horizontal `w:tblInd` en twips (`dxa`), se descuenta del ancho disponible y se aplica al origen de dibujo; unidades y valores no compatibles se ignoran con advertencia. También se respeta el desplazamiento al medir tablas flotantes.

- DOCX/tablas: cuando `w:cantSplit` está desactivado, se emite una advertencia porque el motor todavía conserva las filas completas y no implementa división interna entre páginas.
- DOCX/tablas: `w:tblCellMar` aplica márgenes predeterminados independientes por lado (top/right/bottom/left y start/end); `w:tcMar` conserva prioridad como sobrescritura individual de celda. Se validan unidades `dxa` y `nil`, con advertencia y fallback por lado ante valores incompatibles.


- DOCX/tablas: `buildTable()` precalcula prefijos de anchos y continuaciones `w:vMerge` para evitar recorridos repetidos de columnas al procesar tablas anchas; se añade una regresión de 128 columnas.


- DOCX/tablas: la fragmentación de filas extensas consume líneas con cursores monotónicos en lugar de `Array.shift()`, evitando el coste cuadrático de desplazar elementos restantes. Se añade una regresión multipágina con 1.800 líneas.


- DOCX/tablas: se añade cobertura de una celda que combina `w:gridSpan` horizontal con `w:vMerge` vertical y comprueba las tres modalidades de `w:vAlign`.


- CI: GitHub Actions run `49198380850` terminó correctamente en los cinco jobs. Se aprobaron 170 pruebas en cada una de las versiones Node.js 18/20/22/24 y la integración extendida: paquete ESM/CommonJS, PDF/A con veraPDF, estructura PDF, fixtures DOCX y comparación de maquetación con LibreOffice. Las muestras verificadas no representan certificación universal.


- DOCX/tablas: las celdas w:vMerge que atraviesan páginas ya no desplazan el contenido de w:vAlign=center/bottom fuera de la página de origen; en ese caso se usa alineación superior y se conserva center/bottom cuando la combinación completa cabe en el espacio restante. Se añade prueba geométrica multipágina.


- DOCX/tablas: las tablas anidadas dentro de celdas pasan a exponer sus filas al fragmentador de la fila contenedora; las filas anidadas altas pueden delegar en su propio fragmentador para continuar entre páginas. Se añade regresión multipágina.

- DOCX/tablas: las tablas anidadas repiten el bloque contiguo de filas w:tblHeader en cada fragmento de continuación, incluso cuando una fila de datos se divide internamente; se añade una comprobación multipágina del relleno de cabecera.

- DOCX/tablas: se añade cobertura de w:vMerge dentro de tablas anidadas que atraviesan varias páginas con w:tblHeader repetido; se comprueba la continuidad del relleno de la celda combinada y la presencia de contenido en cada página. CI completa aprobada (173 pruebas en Node.js 18/20/22/24 y build-and-smoke).

- DOCX/tablas: se cubre w:gridSpan=2 combinado con w:vMerge multipágina en tabla anidada; el intervalo de cuadrícula se mantiene igual en restart y continuaciones, con tercera columna independiente y cabecera repetida. Se restaura el fixture de alineación vertical que había recibido accidentalmente una extensión desigual. CI: 173/173 pruebas en Node.js 18/20/22/24 y build-and-smoke aprobados.


## 2026-12-13 — Ampliación de regresión DOCX multicolumna de tabla

- Se añadió un caso de integración con una fila que contiene dos celdas extensas, longitudes de texto distintas, estilos de énfasis diferentes y una cabecera repetible.
- La prueba genera el PDF, comprueba la conservación de los marcadores de inicio y final de ambas celdas mediante pdftotext y exige que la cabecera aparezca una vez por página.
- La prueba queda **pendiente de CI**; no se considera aprobada hasta completar la matriz de Node.js y el job de integración.


## 2026-12-13 — Seguridad de hipervínculos DOCX

- Se añadió una suite de regresión para enlaces externos OOXML: permite HTTPS válido y comprueba el rechazo de esquemas activos, credenciales incrustadas, controles codificados, URI file y relaciones con identificadores duplicados.
- Se verifica que el texto visible se conserva aunque el destino no sea seguro y que se emiten advertencias.
- La prueba requiere compilación TypeScript y queda pendiente de ejecución en CI.


## Verificación de regresiones de hipervínculos y fragmentación (14-12-2026)
- La ejecución CI del commit `5f200422` reveló dos problemas en la suite: una expresión regular inválida en la nueva prueba de seguridad de hipervínculos y una regresión en la extracción de texto al fragmentar una fila DOCX con dos celdas largas.
- Se corrige la aserción sintácticamente inválida usando comparaciones de cadenas para los destinos URL y se amplía el diagnóstico de la prueba de fragmentación para que el próximo registro de CI muestre el texto final extraído cuando falte el marcador.
- Estos cambios de pruebas no se consideran una corrección del motor ni una validación aprobada; la pérdida de texto permanece abierta hasta aislar y corregir su causa.


## Ajuste de la prueba de fragmentación multipágina (14-12-2026)
- La inspección del registro de `pdftotext` mostró que Poppler introduce saltos de línea dentro de tokens que exceden el ancho de una celda; la comparación literal de marcadores largos podía reportar una pérdida falsa aunque sus caracteres estuvieran presentes.
- La prueba ahora normaliza espacios antes de comprobar los marcadores finales, los extremos de ambas celdas y la cantidad de cabeceras. Esto corrige el método de verificación, no modifica el motor DOCX ni constituye por sí solo una validación de la conversión.


## Diagnóstico reforzado de fragmentación DOCX (14-12-2026)

- La ejecución del head `413a28d` confirmó que, aun normalizando los saltos de línea de Poppler, no aparece el marcador final de la primera celda en una fila multipágina de dos celdas. La suite quedó en 175/176; no se considera un falso positivo resuelto.
- Se añadió una invariancia en el fragmentador para detectar si alguna celda termina con elementos de texto sin consumir. La prueba registra cuántas palabras de cada celda aparecen en el texto extraído y si se conserva el último marcador de la celda larga.
- Esta instrumentación todavía requiere CI. No se declara corregida la pérdida observada hasta identificar si ocurre al preparar, consumir o dibujar los bloques de celda.


## Diagnóstico cuantitativo de filas DOCX con dos celdas (14-12-2026)

La ejecución del head `95e99e2` confirmó que el PDF generado tiene 59 páginas y que `pdftotext` recupera 231/260 marcadores de la celda izquierda y 191/215 de la derecha. El último marcador numerado de la izquierda sí aparece, pero faltan marcadores intermedios y los marcadores finales de ambas celdas. La comprobación interna de cursores no detectó elementos de bloque sin consumir, por lo que todavía no identifica en qué etapa se pierde texto. Se reforzó el test para exigir los recuentos exactos y comparar la extracción normal de Poppler con `pdftotext -raw`. Esta última comparación y la matriz de CI del nuevo head siguen pendientes; no se afirma que la fragmentación esté corregida.


## Extracción normal y raw en la regresión de celdas DOCX (14-12-2026)
- La matriz del commit `da1697f` terminó fallida en Node.js 18/20/22/24 y en integración extendida: 175/176 pruebas. La regresión de dos celdas continúa reproduciendo 231/260 marcadores en extracción normal; la compilación y el empaquetado se completan antes de la suite.
- El test ya ejecutaba `pdftotext -raw`, pero la primera aserción fallaba mostrando únicamente el texto normal. Se amplió el mensaje de diagnóstico para incluir simultáneamente los recuentos y colas de ambas extracciones. El commit de instrumentación `5ee3060` necesita una nueva ejecución.
- No se ha cambiado el motor de dibujo ni se atribuye la discrepancia a Poppler: se decidirá el siguiente paso con la comparación raw medida.


## Aislamiento de pérdida de texto por formato de ejecución DOCX (14-12-2026)
- La ejecución del commit `5b118964` confirmó en Node.js 20 y 24 que la extracción normal y `pdftotext -raw` coinciden: 231/260 marcadores izquierdos y 191/215 derechos. Esto descarta que la diferencia observada se deba únicamente al orden de lectura que elige Poppler.
- El siguiente diagnóstico compara el mismo fixture sin negrita/cursiva con el fixture enriquecido, y enumera los índices ausentes de cada celda. Así se separa un defecto del flujo de fragmentación/dibujo de un posible problema de recursos de fuente/ToUnicode.
- Commit de diagnóstico `250e4fb`; su CI debe finalizar antes de atribuir la causa o modificar el motor.


## Límites seguros para descripciones ICC (14-12-2026)
- El lector de metadatos `desc` y `mluc` ahora limita las lecturas al tamaño declarado de su etiqueta; valida longitud, cantidad/tamaño de registros, alineación UTF-16 y desplazamiento del texto antes de decodificar.
- Se añadieron regresiones para descripciones ASCII truncadas, registros `mluc` fuera de rango y una descripción UTF-16 válida.
- La conformidad ICC/PDF-A no se deduce de estas pruebas; se limita el alcance a la seguridad del lector de metadatos.


## Instantánea inmutable de perfiles ICC (14-12-2026)
- `IccProfile` copia el tamaño declarado del perfil al construir la instancia. Las validaciones de cabecera, tabla de etiquetas, offsets y curvas se realizan sobre esa instantánea, evitando que cambios posteriores al buffer entregado alteren el perfil ya validado.
- Se añadió una regresión que modifica el buffer original después del parseo y verifica que la conversión conserva el resultado.
- Esta protección cubre mutaciones del buffer de entrada; no equivale a validar la conformidad completa de un perfil ICC.
