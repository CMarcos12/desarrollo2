# Estado actual (versión intermedia, NO final)

- ICC/CLUT: la interpolación 4D ya no muta temporalmente `this.grid`; el interpolador tetraédrico recibe explícitamente las dimensiones 3D. Prueba añadida para interpolaciones repetidas y conservación del estado; pendiente de CI.

- ICC/LUT: `mft1`/`mft2` validan las tablas de transferencia de entrada/salida (límites y monotonía). Las secciones `mAB`/`mBA` comprueban offsets únicos, alineados y acotados por la siguiente sección, evitando que una curva/matriz/CLUT lea bytes de otra sección. Pruebas añadidas para curvas descendentes en `mft2` y offsets duplicados; pendiente de CI.

- ICC/TRC: también se validan curvas `curv` muestreadas (monotonía y gamma positivo) y el punto blanco `wtpt` (XYZ positivos); las etiquetas de primarias XYZ sólo requieren valores finitos para permitir componentes nulos válidos. Pruebas añadidas; pendiente de CI.

- ICC/TRC: `readCurve()` valida parámetros de las curvas paramétricas `para` (gamma, coeficiente `a` y umbral `d`) y comprueba finitud/monotonía en el dominio 0–1. Hay pruebas para los cinco tipos y datos defectuosos; pendiente de CI.

- ICC/CLUT: `Clut.fromFunction()` valida resolución/canales antes de asignar memoria, limita la tabla generada a 64 MiB y rechaza callbacks que no produzcan todos los canales con valores finitos. Regresiones añadidas para límites y muestras incompletas; pendiente de CI en la matriz Node.js 18/20/22/24.

- DOCX/tablas: `w:vAlign` de una celda con `w:vMerge` se calcula sobre la altura acumulada de todas las filas contiguas de la combinación. El cálculo se optimizó a una pasada inversa O(número de celdas), evitando recorridos repetidos de filas futuras. La regresión geométrica cubre dos filas de continuación y compara `top`, `center` y `bottom`; pendiente de matriz CI.

## Tablas creadas mediante la API nativa
- `TableOptions.valign` admite alineación vertical por columna (`top`, `center`, `bottom`), validada en ejecución y aplicada dentro de cada fragmento de fila.
- `TableOptions.keepRows: true` traslada a una página nueva una fila que cabe en el espacio imprimible disponible bajo la cabecera, pero no en el espacio restante de la página actual. Las filas que superan la altura útil de página siguen dividiéndose por líneas. La reserva de altura para la cabecera repetida está validada en GitHub Actions run `49107885093` (success).
- Las filas de `PdfDocument.table()` admiten descriptores `TableCell` con `text`, `fill`, `color`, `bold`, `fontSize`, `align`, `valign` y `colSpan` (combinación horizontal de columnas), también admitidos en `headers` (que acepta cadenas u objetos `TableCell`); las filas mantienen compatibilidad con cadenas y números. Los tipos `TableCell` y `TableCellValue` se exportan desde la entrada pública.
- Hay pruebas de generación PDF que verifican rellenos, color de texto y tamaño tipográfico por celda (incluida la adaptación de altura), más pruebas de rechazo de opciones inválidas. La API de combinación horizontal incluye una prueba de geometría de celdas y validación de spans. La última matriz completa (run #922) aprobó 165/165 pruebas en Node.js 18, 20, 22 y 24.


## Funciones implementadas (pruebas internas; no equivalen a conformidad normativa)
- DOCX: `wp:wrapTight` y `wp:wrapThrough` ya leen `wp:wrapPolygon` (coordenadas normalizadas 0–21600), conservan el contorno en el objeto flotante y calculan las franjas horizontales que debe evitar cada línea de texto. Si el polígono falta o es inválido, se emite advertencia y se usa la exclusión rectangular. La banda por línea es conservadora (unión de intervalos del contorno a lo largo de su altura); no equivale a la composición completa de Word para transparencias ni a un motor de tipografía poligonal exacto.
- DOCX/objetos flotantes: se conserva `wp:wrapSquare/@wrapText` (`left`, `right`, `bothSides`, `largest`) en las exclusiones de texto; el motor limita el tramo de línea al lado indicado o escoge el más ancho. Los valores desconocidos generan advertencia y usan `bothSides`. Si no existe espacio suficiente en el lado solicitado, el texto continúa debajo del objeto en vez de invadir el lado contrario. El motor conserva un único tramo continuo por línea; `bothSides`/`largest` seleccionan el tramo más ancho y no componen texto simultáneamente a ambos lados. Pruebas de parseo OOXML y regresión añadidas.
- DOCX/objetos flotantes: las reglas de anclaje no implementadas se hacen explícitas: `relativeFrom=character` se aproxima a columna, `insideMargin`/`outsideMargin` no resuelven márgenes espejo, y `allowOverlap=false`/`layoutInCell=false` generan advertencias en vez de aparentar que se cumplen. Prueba de regresión añadida.
- DOCX/objetos flotantes: los objetos `simplePos` mantienen su coordenada absoluta sin reanclaje automático al párrafo si el ajuste `topbottom` rebasa el área imprimible; el flujo de texto no altera su posición de página. Prueba de regresión añadida.
- DOCX/objetos flotantes: `wp:anchor/@simplePos` admite coordenadas absolutas de página y prevalece sobre `positionH`/`positionV`; si las coordenadas no son válidas se emite advertencia y se conserva el posicionamiento relativo. Incluye pruebas de conversión de EMU a puntos y coordenadas finales.
- Layout/objetos flotantes: `behindDoc` no genera exclusiones de texto, por lo que el contenido puede superponerse al objeto situado detrás. Los objetos delante del texto conservan el ajuste rectangular/top-bottom. Hay prueba directa de ambos comportamientos.
- DOCX/objetos flotantes: el indicador `behindDoc` interpreta correctamente `1`, `true` y `on`; la prueba automatizada comprueba posición relativa a página/párrafo, offsets EMU, distancias y ajuste superior/inferior.
- DOCX/tablas: las filas que exceden una página comienzan en página/columna limpia si ya se dibujaron filas de datos de la misma tabla. La primera fila extensa conserva el espacio restante cuando es necesario unirla a un título `keepNext`; cada continuación recupera la capacidad completa. La regresión de CI detectó y motivó esta separación de casos.
- DOCX/tablas: la fragmentación de filas puede limitar solo el primer fragmento al espacio restante después del título y la cabecera repetida; las continuaciones usan de nuevo la altura completa, evitando saltos prematuros en filas muy largas.
- DOCX/paginación: `w:keepNext` antes de una tabla reserva el espacio del título y de las cabeceras repetidas al calcular el primer fragmento de una fila más alta que una página; la prueba de integración verifica que el título, la cabecera y el inicio de la fila queden juntos.
- DOCX/tablas: soporte de bordes diagonales de celda `w:tl2br` y `w:tr2bl`, con color, grosor y desactivación explícita `nil`/`none`.
- DOCX/tablas: `w:vAlign` directo y condicional admite `top`, `center` y `bottom`; valores desconocidos generan advertencia y vuelven de forma determinista a `top`. La prueba comprueba la posición real del texto en el stream PDF.
- DOCX/tablas: bordes `w:start`/`w:end` resueltos según dirección visual RTL/LTR, tanto para bordes de tabla como de celda; los lados físicos explícitos tienen prioridad. Los bordes de párrafo mantienen la resolución según `w:bidi`.
- DOCX/tablas RTL: `w:start`/`w:end` se asignan a los lados visuales correctos según `w:bidiVisual`, tanto para márgenes de tabla como de celda y estilos condicionales.
- DOCX/tablas: una `w:tblGrid` explícita pero incompleta se reconcilia con la extensión de las filas; las columnas faltantes reciben ancho uniforme y advertencia.
- DOCX/tablas: los estilos condicionales de tabla pueden definir márgenes por lado; la prioridad es fila, columna, esquina y finalmente `w:tcMar` directo, que prevalece en cada lado definido.
- DOCX/tablas: `w:gridBefore` y `w:gridAfter` normalizan valores malformados o fuera de rango a cero antes de ubicar celdas, con advertencias.
- DOCX/tablas: la evaluación de `lastColumn` funciona tanto con `w:tblGrid` explícito como con la cuadrícula inferida cuando falta.
- DOCX/tablas: las propiedades condicionales parciales de fila/columna/esquina conservan las propiedades base de la tabla que no sobrescriben, incluido el sombreado.
- DOCX/tablas: los estilos de última columna se evalúan contra la cuadrícula completa; las filas con menos celdas ya no reciben incorrectamente el formato `lastColumn`.
- DOCX/tablas: los estilos condicionales (`firstColumn`, `lastRow` y esquinas, entre otros) aplican bordes y alineación vertical; los bordes y alineación directos de celda conservan prioridad.
- DOCX/tablas: se admiten los estilos condicionales de última fila y las cuatro esquinas; la máscara hexadecimal de `w:tblLook` se interpreta en base 16; una máscara inválida desactiva formatos implícitos y los indicadores explícitos mantienen prioridad.
- DOCX/tablas: `w:tblLook` activa estilos condicionales de primera/última columna y bandas verticales; se respetan los indicadores explícitos y la máscara de bits, y se conserva la prioridad del formato directo de celda.
- DOCX/tablas: `w:gridSpan` se valida como entero positivo de 1 a 256; valores inválidos se normalizan a una columna y se notifican mediante advertencia.
- DOCX/tablas: `w:tblInd` en unidades `dxa` desplaza la tabla y reduce el ancho disponible; unidades o valores no admitidos generan advertencia.
- DOCX/tablas: `w:tcMar` valida unidades `dxa` y admite `w:type="nil"` como margen cero; los valores o unidades incompatibles generan advertencias.
- DOCX/tablas: se limita la repetición de encabezados a las filas iniciales contiguas marcadas con `w:tblHeader`; los marcadores fuera de lugar generan advertencia y `w:val="0"` desactiva el encabezado.
- DOCX/tablas: `w:gridBefore` y `w:gridAfter` conservan la alineación de celdas en la cuadrícula; si falta `w:tblGrid`, se infiere la cantidad de columnas y se advierte que sus anchos son aproximados.
- DOCX: reinicio y formato de numeración de página por sección mediante `w:pgNumType`; los campos PAGE respetan `w:start` (0–32767) y los formatos decimal, romano y alfabético admitidos.
- Conversión DOCX → PDF y generación PDF/A, CMYK y PDF/X mediante los perfiles disponibles en la API.
- Texto, imágenes, cuadros de texto, gráficos, tablas, encabezados, pies, fuentes por fragmento, sustitución de fuentes, anclajes y columnas. El motor acepta geometría explícita para columnas desiguales OOXML y advierte/recurre a columnas uniformes si las medidas no caben.
- Compilación TypeScript, módulos ESM/CommonJS y suite automatizada verificadas en Node.js 18, 20, 22 y 24 mediante matriz de CI.
- Conversión de fixtures TXT, CSV, JSON y DOCX comprobada en integración continua.
- Auditoría automatizada de maquetación DOCX: siete fixtures se comparan con PDF exportados por LibreOffice mediante métricas de páginas, líneas, palabras y posición; los PDF y reportes se conservan como artefactos.
- Los objetos DOCX con ajuste «arriba y abajo» anclados a párrafo pasan a la siguiente columna/página si no caben antes del margen inferior, junto con su párrafo de anclaje.
- Saltos de sección DOCX `oddPage` y `evenPage`: se inserta una página en blanco cuando es necesaria para respetar la paridad solicitada.
- Encabezados y pies DOCX: se cargan y dibujan tablas, gráficos y formas; las variantes `first`/`even` activan el callback incluso si no existe una variante `default`. Los campos PAGE/NUMPAGES se sustituyen también dentro de bloques anidados.

- La verificación de `w:keepNext` antes de tablas extensas incluye una fila inicial multipágina. La regresión de `keepLines` que no cabe tras el título pero sí en una página nueva pasó en CI; se documenta la limitación inevitable cuando el grupo completo supera una página.

## Paginación DOCX en secciones multicolumna (13-12-2026)
- `PdfDocument` registra la posición final de cada columna y, al cambiar la retícula de una sección continua, inicia el flujo posterior después de la columna más alta para evitar superposiciones.
- Se corrigió la premedición de cadenas DOCX `w:keepNext`: cuando el grupo no cabe en el espacio restante, `renderDocx` usa la siguiente columna disponible en lugar de forzar una página nueva. En documentos de una columna, el método conserva el salto de página equivalente.
- Nueva regresión sobre el fixture real `pruebas/columnas.docx`: verifica los ocho titulares `Heading 2`, la continuidad de los grupos titular-cuerpo y los dos orígenes horizontales de columna.
- GitHub Actions run `49117304172` (head `652f19d4`) terminó **success** en los cinco jobs. La matriz Node.js 18/20/22/24 aprobó **156/156 pruebas en cada runtime**; la integración extendida Node.js 22 también aprobó conversión DOCX, qpdf, comparación con LibreOffice y veraPDF.
- `columnas.docx` pasó de 4 a **2 páginas**, igual que LibreOffice. La comparación mejoró a line F1 **89,6 %**, page-word F1 **89,1 %** y document-word F1 **100 %**.
- Las doce muestras PDF/A de la integración volvieron a pasar veraPDF. Esto valida esos casos concretos, no certifica cualquier entrada. PDF/X sigue pendiente de preflight externo.

## Capacidad de columna en secciones continuas (13-12-2026)
- `PdfDocument.columnTop` expone el inicio vertical real de la columna activa, separado de `pageMargins.top`. La altura disponible de una retícula continua se calcula desde ese origen hasta el límite inferior de página.
- DOCX preevalúa cadenas `w:keepNext` y el primer fragmento de una tabla usando la capacidad de la columna actual. Si la cadena o fila cabe en una página completa, pero no en la retícula continua reducida, se inicia una página nueva en vez de probar otra columna con la misma altura insuficiente.
- Las filas fragmentables siguen dividiéndose con la capacidad real de la columna; una fila que cabe en página completa pero no en la retícula continua se traslada completa a la página nueva.
- Regresiones nuevas: API `columnTop` al cambiar de retícula y crear página, cadena `keepNext` que debe permanecer junta en una página nueva, y fila de tabla indivisible/alta en sección continua.
- GitHub Actions run `49120859960` (head `1dd3bf52`) terminó **success en los cinco jobs**: 163/163 pruebas en Node.js 18, 20, 22 y 24, además de la integración extendida Node.js 22. Las doce muestras PDF/A pasaron veraPDF; qpdf, conversión DOCX, verificaciones keepNext y comparación con LibreOffice también aprobaron.

## Columnas OOXML de ancho desigual (13-12-2026)
- `PdfDocument.setColumnWidths(widths, gaps)` permite definir geometría explícita en puntos: anchos positivos por columna y separación no negativa entre cada par. Valida el ancho imprimible antes de modificar el estado y conserva la geometría al avanzar a otra página.
- El lector DOCX interpreta `w:cols w:equalWidth="false"` (también `0`, `off` y `no`) junto con cada `w:col/@w:w` y `w:col/@w:space`. Si la lista está incompleta, los anchos son inválidos o exceden el ancho útil, emite una advertencia y usa columnas uniformes en lugar de romper la conversión.
- Se añadieron pruebas para medidas asimétricas, separación, paso de columna, reinicio a columnas uniformes y rechazo de configuraciones que exceden el ancho imprimible.
- GitHub Actions run `49119023527` (head `d6e261c5`) terminó **success** en los cinco jobs: 160/160 pruebas en Node.js 18/20/22/24 e integración extendida Node.js 22. La prueba usa `w:equalWidth="false"` y verifica las medidas efectivas tras un salto de página.
- En esa integración, las siete comparaciones DOCX mantuvieron sus resultados previos; `columnas.docx` siguió en 2/2 páginas (line F1 89,6 %, page-word F1 89,1 %, document-word F1 100 %). Las doce muestras PDF/A pasaron veraPDF.

## Continuidad de secciones multicolumna
- La regresión de transición entre dos columnas con alturas distintas y una sección posterior de ancho completo sigue cubriendo que el cursor no retroceda y que no haya superposición. Fue validada anteriormente en Node.js 18/20/22/24 (run `49112896488`).
- El equilibrado automático de columnas al cerrar una sección continua todavía no está implementado; no debe confundirse con el flujo secuencial ni con el traslado de cadenas `w:keepNext` a la siguiente columna.
 
## Validación de tabla nativa y runtimes (13-12-2026)\n- La suite completa ejecutó **154 pruebas y aprobó las 154, con 0 fallidas**, en Node.js 18, 20, 22 y 24 (GitHub Actions run `49111824922`, head `bd8c162a`).\n- Se añadió una regresión que mide la coordenada de texto en el PDF y verifica que `TableCell.valign` prevalece sobre `TableOptions.valign` por columna.\n- El workflow mantiene una integración extendida Node.js 22 con qpdf, veraPDF, conversión de los DOCX de prueba y comparación con referencias PDF de LibreOffice; su resultado para el head más reciente debe revisarse por separado.\n- La matriz PDF/A anterior aprobó las muestras concretas PDF/A-1b, PDF/A-2b, PDF/A-3b, siete DOCX, un caso multilingüe y enlaces URI con veraPDF. PDF/X sigue pendiente de validación externa con Acrobat Preflight o callas pdfToolbox.\n\n## Fallos conocidos y pendientes
- DOCX/objetos flotantes: `wrapTight` y `wrapThrough` conservan `wrapPolygon` y calculan una exclusión poligonal conservadora por banda de línea. La banda une los intervalos ocupados a lo largo de la altura completa de cada línea; `wrapThrough` no garantiza todavía el flujo por huecos internos o zonas transparentes; el motor conserva una sola franja horizontal por línea. No reproduce exactamente la composición de Word. Si el polígono falta o es inválido, se advierte y se usa exclusión rectangular.
1. La cobertura multilingüe requiere fuentes instaladas o suministradas. Con Noto Sans Devanagari y Noto Sans CJK disponibles, `pruebas/idiomas.json` pasó la conversión y la validación PDF/A-2b. Si falta un glifo, ahora la conversión informa su código Unicode en vez de producir `.notdef`.
2. Corregido el caso de glifos inexistentes: la selección busca fuentes de respaldo por escritura; si ninguna contiene el carácter, la conversión falla con un mensaje explícito. La puntuación danda se asigna a la escritura devanagari para encontrar el respaldo correcto.
3. No se incluye un perfil ICC CMYK de imprenta. Para gestión de color CMYK/PDF/X hay que proporcionar uno con `iccCmyk`; PDF/X ahora lo exige.
4. La API directa `PdfDocument.table()` y las tablas DOCX fragmentan las filas de texto largas por líneas y repiten sus encabezados al continuar en otra página. DOCX respeta `w:cantSplit`; los objetos indivisibles (imágenes, tablas anidadas y bloques similares) que excedan una página se rechazan con un error explícito.
5. El equilibrado automático final de columnas al cerrar una sección continua aún no está implementado. El flujo secuencial sí avanza a la siguiente columna cuando corresponde; las cadenas `w:keepNext` ya no fuerzan una página nueva si queda otra columna disponible. La transición a una retícula distinta comienza después de la columna más alta para evitar superposiciones.
6. Los encabezados y pies de página se resuelven por sección; si una sección omite la referencia, hereda la de la sección anterior. Se añadieron variantes `first` y `even`, activación por `w:titlePg` y `w:evenAndOddHeaders`, y herencia independiente de las referencias. Las pruebas verifican carga y selección de metadatos; la fidelidad visual aún requiere comparación con Word.
7. Las relaciones internas DOCX resuelven rutas relativas `..` y nombres URI codificados; se rechazan rutas que intenten salir de la raíz del paquete.
8. PDF/A: los doce casos de la matriz actual pasaron veraPDF: texto en PDF/A-1b/2b/3b, los siete DOCX incluidos convertidos a PDF/A-2b y JSON multilingüe a PDF/A-2b. Esto no certifica todas las entradas posibles. PDF/X todavía no ha sido validado con Acrobat Preflight o callas pdfToolbox.
9. La comparación automática con LibreOffice cubre los siete DOCX incluidos, pero todavía es diagnóstica y no aplica umbrales de aceptación. Tras corregir el flujo `keepNext`, `columnas.docx` produce 2 páginas frente a 2 en LibreOffice (line F1 89,6 %, page-word F1 89,1 %, document-word F1 100 %). Sigue pendiente una comparación visual sistemática contra Microsoft Word y más documentos reales.

## Validación de la tanda DOCX (13-12-2026)
- GitHub Actions push run `49106805590` finalizó correctamente. La compilación ESM/CommonJS, el empaquetado npm, las conversiones de humo, las pruebas de seguridad ZIP/ICC, los fixtures DOCX, qpdf, veraPDF y la comparación de maquetación con LibreOffice terminaron correctamente.
- Durante la etapa de publicación, el workflow volvió a obtener la rama actual y ejecutó `npm test`: **146 pruebas pasaron, 0 fallaron**. El registro incluye la regresión `DOCX aplaza una fila fragmentada cuando keepLines no cabe tras un título keepNext` y la nueva prueba de alineación vertical DOCX (prueba 79), ambas aprobadas.
- Los archivos `dist/` y `dist-cjs/` ya estaban actualizados al finalizar esa ejecución. Esto valida la compilación y las pruebas automatizadas de la rama; no certifica conformidad universal PDF/A ni PDF/X.

## Auditoría técnica inicial (12-12-2026)

### Última ejecución verificada
- GitHub Actions run `48991338902`, commit de pruebas `ea1b89c4e9f0c8e3bc4d511567defd5c7be23ba1` (distribuciones publicadas en `5aa0b1708b5e8f480ba1cac5e7e6405eee9e7ee9`): compilación ESM/CommonJS, empaquetado npm, publicación de las distribuciones y todas las pruebas finalizaron correctamente.
- La suite ejecutó **53 pruebas Node.js: 53 pasaron, 0 fallaron**, y **7 pruebas Python** de la herramienta de comparación. Se añadieron pruebas de creación de PDF multipágina desde las APIs ESM y CommonJS, rechazo de PDF/X sin ICC CMYK, secciones DOCX multicolumna, saltos de columna y dibujo de encabezados/pies first/even durante la exportación.
- Los siete DOCX incluidos se convirtieron y pasaron comprobaciones qpdf y veraPDF como PDF/A-2b (`isCompliant=true`). También pasaron los casos PDF/A-1b, PDF/A-2b, PDF/A-3b y JSON multilingüe PDF/A-2b.
- Las pruebas de saltos de sección verifican que `oddPage` deja una página en blanco cuando hace falta y que `evenPage` comienza en la página par prevista.
- La validación se limita a los archivos de prueba de esta ejecución; no representa certificación universal ni validación PDF/X. Las regresiones verifican tablas de encabezado/pie, dibujo de variantes first/even, configuración multicolumna, y el salto a la siguiente página de objetos top/bottom anclados que invadirían el margen inferior. La comparación automatizada contra LibreOffice detectó y permitió corregir el último caso; no equivale a una comparación visual exhaustiva con Word.

### Cambios realizados en la rama de auditoría
- Se añadió un flujo de CI para compilar TypeScript y ejecutar conversiones de humo con entradas TXT, CSV, JSON y DOCX.
- Se endureció el lector ZIP usado por DOCX: límites de entradas y tamaño descomprimido (128 MiB por entrada y 512 MiB acumulados), rechazo de ZIP64, archivos cifrados, multidisco, métodos no admitidos, entradas duplicadas, tamaños incoherentes y cabeceras truncadas o inconsistentes.
- Se añadieron pruebas de regresión para ZIP almacenado/deflate, archivos truncados, tamaños falsificados, entradas excesivas, duplicados, cabeceras inconsistentes y métodos no admitidos.
- Se añadió el comando `npm test` (compilación ESM + CommonJS y pruebas con `node:test`).
- Se añadieron compilaciones y exportaciones diferenciadas para ESM y CommonJS, con pruebas de ambos puntos de entrada.
- Se implementaron los saltos de sección DOCX `oddPage` y `evenPage`, con prueba de paginación real y fuente de prueba explícita.

### Verificación automatizada observada
- GitHub Actions: compilación TypeScript y declaraciones: correcta.
- Pruebas: 53 correctas, 0 fallidas; 7 pruebas Python de comparación correctas.
- Conversiones de humo TXT, CSV, JSON y todos los DOCX incluidos: correctas.
- Publicación de las distribuciones ESM y CommonJS en la rama de trabajo: correcta.
- Entorno comprobado: Node.js 22 en Ubuntu.

### Avances ICC verificados en CI
- Se validan los límites declarados del perfil ICC y de la tabla de etiquetas antes de leerlas.
- Las curvas TRC se leen dentro del tamaño declarado de su etiqueta; se rechazan curvas truncadas y perfiles con etiquetas duplicadas o matrices RGB singulares.
- Se corrigió la conversión ICC de un canal: ahora admite transformaciones gris → RGB y RGB → gris, tanto por color como por buffers de píxeles.
- Se añadió interpolación lineal y bilineal para CLUT ICC de 1 y 2 canales, manteniendo interpolación tetraédrica para 3 y 4 canales.
- Se limitaron las lecturas de LUT mft1/mft2 y mAB/mBA al tamaño declarado de su etiqueta; se controlan canales, dimensiones, precisión y tamaño máximo de CLUT.
- Se corrigió la interpretación de PCS XYZ en mft2 y el número de curvas/canales en transformaciones mBA. Los perfiles mft1 con PCS XYZ se rechazan explícitamente porque su codificación PCS de 8 bits es ambigua.
- Pruebas automatizadas de perfiles grises válidos, perfiles ICC malformados, LUT mft2 XYZ, LUT mBA y CLUT 1D/2D superadas.
- Se corrigió una falsa vía de aceptación PDF/X: `outputConditionIdentifier` ya no puede sustituir al perfil ICC CMYK de salida. El perfil indicado se analiza y se rechaza si no es CMYK.

### Fuentes y glifos
- La selección de fuente no vuelve a usar una fuente que carezca del carácter solicitado. Si no existe respaldo, informa el código U+xxxx.
- Las pruebas CI instalan Noto Sans Core y CJK para cubrir escrituras devanagari y han. El programa no incluye estas fuentes: el usuario debe instalarlas o proporcionarlas, respetando sus licencias.

### Decodificadores de imagen verificados en CI
- PNG: límites de dimensiones y descompresión, validación de chunks/filtros, Adam7 y transparencia tRNS.
- BMP: validación de cabeceras, paletas, dimensiones y datos de píxeles.
- GIF: validación de subbloques, paletas, LZW y dimensiones.
- JPEG: límites de segmentos, dimensiones, secuencias de ICC, tablas y scans truncados.
- Se ejecutan pruebas con los fixtures reales incluidos: PNG entrelazado/alfa, BMP, GIF, JPEG Adobe/CMYK/gris/progresivo/sRGB y perfil ICC.

### Integridad del lector ZIP verificada en CI
- El lector comprueba el CRC32 del contenido descomprimido y, cuando no hay descriptor de datos, compara CRC32 y tamaños de la cabecera local con el directorio central. También valida descriptores con firma opcional y rechaza descriptores truncados o inconsistentes.
- `tests/zip.test.mjs` incluye regresiones para contenido alterado, cabeceras locales incoherentes y descriptores de datos. Estas pruebas forman parte de `node --test tests/*.test.mjs`.

### Pendiente de validar
- Ampliar la matriz PDF/A con más documentos, perfiles, imágenes y casos límite antes de afirmar compatibilidad general.
- PDF/X todavía necesita validación externa con Acrobat Preflight o callas pdfToolbox.
- La auditoría de maquetación actual usa LibreOffice como referencia y compara texto/posición; no mide píxeles ni sustituye Microsoft Word. Se conservan artefactos para revisión visual.
- No se implementa todavía el equilibrado automático final de columnas al cerrar una sección continua.
- Faltan más documentos reales de Microsoft Word y una comparación visual automatizada por píxeles.


### Paginación de tablas
- En `PdfDocument.table()` y en tablas DOCX, las filas de texto largas se fragmentan por líneas y continúan en páginas nuevas; se repiten los encabezados. DOCX respeta `w:cantSplit` y falla explícitamente si un bloque indivisible supera el área imprimible.
- La opción `repeatHeader: false` permite desactivar la repetición de cabecera.

- DOCX/tablas: `w:cantSplit` se respeta; cuando permite división, el texto de filas más altas que la página se fragmenta por líneas y se repiten las cabeceras en las páginas de continuación.

- DOCX/tablas: los márgenes predeterminados `w:tblCellMar` se aplican de forma independiente a los cuatro lados y aceptan `start`/`end`; los márgenes explícitos `w:tcMar` prevalecen por lado. Valores inválidos usan el margen predeterminado correspondiente y generan advertencia.

## Paginación de párrafos vinculados (13-12-2026)

- Se implementó la premedición de cadenas consecutivas de párrafos DOCX enlazados con `w:keepNext`. Cuando el grupo cabe en una página completa pero no en el espacio restante, el motor inicia el grupo en la siguiente columna disponible o, si no queda ninguna, en una página nueva.
- La prueba de integración genera un DOCX real con contenido previo, un título y su párrafo siguiente; comprueba en el PDF que el título no quede aislado y que ambos aparezcan juntos en la página siguiente.
- GitHub Actions run `49097255824` terminó correctamente: la prueba `Test DOCX keep-with-next pagination` pasó, al igual que la fragmentación de filas, la alineación vertical, la comparación con LibreOffice y veraPDF.
- La suite Node.js terminó con **132 pruebas aprobadas y 0 fallidas**. La compilación y publicación de ESM/CommonJS también finalizaron correctamente. Las salidas reconstruidas quedaron publicadas en el commit `8573ca060f61d17b477f6fd5cd8f2842c58e4141`.

## Validación de paginación DOCX (13-12-2026)

- GitHub Actions run `49096648625`, commit probado `88d1183fe5fde88d1d9f5faf054a1aaf635d7802`: compilación TypeScript, empaquetado npm y publicación ESM/CommonJS completados correctamente.
- Suite Node.js: **132 pruebas aprobadas, 0 fallidas**. Las pruebas de utilidad Python y comparación de maquetación también finalizaron correctamente.
- Una fila DOCX de dos columnas, precedida por una fila normal, se dividió en **10 páginas**. La prueba confirma que la fila larga comienza en la página siguiente, que conserva todo el texto y que el encabezado se repite en cada página.
- Una fila marcada con `w:cantSplit` y demasiado alta produce el error esperado y no deja un PDF de salida incompleto.
- La alineación vertical centrada de una celda corta se comprobó mediante las coordenadas de texto extraídas del PDF frente a una celda vecina más alta.
- La matriz PDF/A de la ejecución volvió a pasar veraPDF. Los siete DOCX de prueba se convirtieron y compararon con las referencias PDF de LibreOffice.
- Las distribuciones ESM y CommonJS recompiladas se publicaron en el commit `6eb91ee573a1d4c7bbf3fddd7250736b1d5f9818`. La rama de trabajo sigue separada de `main`.

## Ajuste de `keepNext` y saltos explícitos (13-12-2026)

- Se corrigió la premedición de cadenas `w:keepNext`: ya no agrupa a través de un párrafo siguiente marcado con `w:pageBreakBefore`. El salto explícito de Word prevalece y el título anterior permanece en el flujo previo.
- Se añadió a GitHub Actions una conversión DOCX→PDF independiente que comprueba que el título queda en la primera página y el párrafo con salto explícito comienza en la segunda. La validación completa de esta revisión queda pendiente del resultado del workflow.

## Títulos vinculados a tablas DOCX (13-12-2026)

- Se amplió `w:keepNext` para incluir la primera fila de una tabla inmediatamente posterior al título. La premedición usa solo esa primera fila: no impide que el resto de la tabla continúe en páginas siguientes.
- GitHub Actions incorpora una conversión DOCX→PDF que verifica que el título y el primer marcador de fila quedan en la misma página. La validación está pendiente del workflow de esta revisión.

## Corrección del workflow de regresión DOCX (13-12-2026)

- En la ejecución `49098317552`, las tres pruebas DOCX nuevas (cadena `keepNext`, salto explícito y título seguido de tabla) generaron PDFs válidos y pasaron sus aserciones. El job terminó con error únicamente por un terminador `PY` duplicado en el script YAML, después de las pruebas.
- Se eliminó el terminador duplicado en el workflow. La revisión corregida está en la rama y requiere una nueva ejecución completa antes de considerarse validada.

## Título vinculado a fila DOCX fragmentada (13-12-2026)

- Se amplió la premedición `w:keepNext` para tablas con cabecera repetible y primera fila de datos más alta que una página. La medición ahora usa las filas de cabecera iniciales y el primer fragmento real de la fila larga, siguiendo la misma capacidad de fragmentación que usa el renderizador.
- Se añadió una prueba de integración DOCX→PDF con una fila extensa, cabecera `w:tblHeader` y texto distribuido en varias páginas; comprueba que título, cabecera y comienzo de la primera fila aparezcan juntos y que el texto final no se pierda.
- La ejecución completa queda pendiente de GitHub Actions para esta revisión.

## `w:keepLines` en celdas de tablas DOCX (13-12-2026)

- `prepBlocks()` ya no divide en líneas los párrafos de celda marcados `w:keepLines`; los representa como un único bloque medido. La fragmentación de la fila puede trasladar el párrafo completo al fragmento siguiente, y falla explícitamente si el propio párrafo indivisible supera la altura imprimible.
- GitHub Actions añade una prueba DOCX→PDF con una fila que ocupa varias páginas y un párrafo `keep_together` cercano al límite de página; verifica que sus marcadores inicial y final estén en la misma página.
- Pendiente: ejecutar y revisar la validación completa del último commit.


## Fragmentación segura de filas con párrafos keepLines (13-12-2026)

- Se corrigió un caso límite en la fragmentación de filas DOCX: cuando una celda contiene un párrafo `w:keepLines` que cabe en una página completa pero no en el espacio restante de la página actual, el motor ahora aplaza el primer fragmento a una página nueva en vez de abortar la conversión.
- La premedición de títulos `w:keepNext` seguidos de tablas utiliza la capacidad completa disponible en una página nueva para medir el primer fragmento, sin confundirla con el espacio restante tras el título. Si el conjunto no cabe en una página, el título no se fuerza a permanecer con una fila indivisible más alta que el espacio disponible.
- Se añadió una regresión DOCX→PDF con dos celdas de alturas distintas, un párrafo `keepLines`, un título `keepNext` y una fila que continúa en varias páginas.
- Cambios en `src/docx.ts` y `tests/docx-sections.test.mjs`. La ejecución de `npm test` y GitHub Actions para estos cambios todavía debe confirmarse; no se considera validado hasta que el workflow termine correctamente.

## Validación de `w:vMerge` y CI completa (13-12-2026)
- El lector DOCX valida `w:vMerge` según OOXML: `restart`, `continue` y `w:vMerge` sin `w:val` (continuación predeterminada). Los valores desconocidos generan advertencia y se ignoran; no se interpretan como `continue`.
- La prueba `tests/docx-row-fragmentation.test.mjs` cubre un valor desconocido entre una celda de origen y una continuación posterior, además de las variantes válidas. Se verifica que una combinación interrumpida no se reactive accidentalmente.
- GitHub Actions run `49185795203` (#933) terminó **success en los cinco jobs**. Suite completa: **166/166 pruebas en Node.js 18, 20, 22 y 24**, y **166/166** en integración extendida Node.js 22.
- ESM y CommonJS se recompilaron y publicaron. veraPDF validó 12 muestras concretas; las siete comparaciones DOCX con LibreOffice mantuvieron el mismo número de páginas. No es certificación universal PDF/A, equivalencia visual con Word ni validación PDF/X.


## Optimización de construcción de tablas DOCX anchas (14-12-2026)

- `buildTable()` ahora precalcula los desplazamientos acumulados de columnas y los intervalos de `w:vMerge` de la fila siguiente. El cálculo de ancho/posición de cada celda deja de crear y recorrer subarreglos repetidamente.
- La comprobación de continuidad vertical usa claves `columna:span` preconstruidas, manteniendo la validación exacta del intervalo combinado.
- Se añadió una regresión de conversión real con 128 columnas y una combinación vertical de tres filas. Validada en la suite de 170 pruebas del workflow `49198380850`.


## Fragmentación DOCX lineal para filas extensas (14-12-2026)

- Se eliminó el uso repetido de `Array.shift()` al repartir líneas y bloques de celda entre fragmentos. Los elementos se consumen mediante cursores monotónicos sobre las listas originales, evitando desplazar el resto del arreglo en cada línea.
- La política de fragmentación se mantiene: `keepLines` sigue siendo indivisible, los bloques mayores que la altura imprimible producen un error explícito y cada fragmento conserva su geometría y cabeceras.
- Se añadió una conversión multipágina de regresión con 1.800 líneas en una sola fila. Validada en Node.js 18, 20, 22 y 24; la prueba pasó en las cuatro versiones.


## Cobertura de combinaciones DOCX horizontales y verticales simultáneas (14-12-2026)

- Se añadió una regresión que combina `w:gridSpan` de dos columnas con `w:vMerge` a través de tres filas.
- La prueba genera PDF y compara las coordenadas de `w:vAlign` superior, centrada e inferior, verificando que el cálculo de altura combinada también funciona con celdas de extensión horizontal.
- Validada en GitHub Actions run `49198380850`, con la suite completa aprobada en las cuatro versiones de Node.js.


## Validación de la tanda DOCX del 14-12-2026

- GitHub Actions run `49198380850` terminó **success** en los cinco jobs: Node.js 18, 20, 22 y 24, más `build-and-smoke`.
- Suite completa: **170/170 pruebas aprobadas en cada versión de Node.js**. Incluye la fila DOCX de 1.800 líneas, tablas de 128 columnas y combinación simultánea `w:gridSpan` + `w:vMerge`.
- La integración también terminó correctamente: compilación TypeScript y declaraciones, empaquetado npm ESM/CommonJS, pruebas ZIP/ICC, conversión de los DOCX de muestra, paginación `keepNext`/`keepLines`, comprobación PDF con qpdf, muestras PDF/A verificadas por veraPDF y comparaciones de maquetación con LibreOffice.
- Commit de distribución generado por CI: `d29dbbe567de5685e05c575a7bbe0a57a34856ad`. El PR #1 sigue abierto; no se ha integrado en `main`.
- Las verificaciones de muestras no constituyen certificación universal PDF/A/PDF/X ni equivalencia visual total con Microsoft Word.


## Alineación vertical de celdas combinadas que cruzan páginas (14-12-2026)

- Se evita aplicar w:vAlign=center/bottom usando la altura total de una combinación vertical cuando esta rebasa el espacio disponible desde la fila inicial hasta el margen inferior. Como el contenido de la celda de origen se dibuja una sola vez, desplazarlo según la altura completa podía colocarlo fuera del área de página y hacerlo desaparecer.
- En combinaciones que cruzan páginas se conserva alineación superior en la celda de origen; la alineación vertical completa se mantiene cuando la combinación cabe en el espacio restante de la página.
- Se añade una regresión DOCX→PDF con una combinación vertical de diez filas y una comprobación geométrica de la coordenada del texto dentro de la primera página. Validación CI completada: 173/173 pruebas en Node.js 18, 20, 22 y 24; integración extendida aprobada.


## Fragmentación de tablas anidadas en celdas DOCX (14-12-2026)

- Las filas de una tabla anidada dejan de empaquetarse como un único bloque indivisible: se incorporan al flujo de elementos de la celda contenedora, conservando el desplazamiento horizontal y el dibujo de cada fila.
- Cuando una fila anidada individual excede la altura del fragmento disponible, el algoritmo delega en el fragmentador de esa fila y consume sus fragmentos mediante cursores locales. Las listas se copian por invocación para que las mediciones previas de keepNext no muten el modelo ni afecten al render posterior.
- Se añade una prueba DOCX→PDF con una tabla anidada de ocho filas y contenido multilínea que debe continuar en al menos tres páginas. Validación CI completada en la ejecución 49201822589 (Node.js 18/20/22/24 y build-and-smoke).


## Cabeceras repetidas en tablas DOCX anidadas (14-12-2026)

- La tabla anidada se mantiene como un elemento lógico fragmentable dentro de la celda padre. Su bloque inicial de filas w:tblHeader se reserva en cada fragmento de continuación, antes de las filas de datos.
- Las filas de datos que exceden el espacio restante pueden fragmentarse usando el fragmentador propio de la fila; cada fragmento de esa fila vuelve a incluir las cabeceras. Se evita emitir fragmentos vacíos que solo contengan encabezados.
- La regresión multipágina marca una cabecera anidada con relleno magenta y comprueba que el relleno aparece en todas las páginas, además de verificar que todas contienen texto. Validación CI completada en la ejecución 49201822589 (Node.js 18/20/22/24 y build-and-smoke).


## Combinaciones verticales en tablas anidadas multipágina (14-12-2026)

- Se incorpora una regresión con una celda w:vMerge restart y diez filas de continuación dentro de una tabla anidada, contenida a su vez en una celda de tabla exterior.
- La tabla usa una cabecera w:tblHeader repetida, una alineación vertical inferior y un relleno verde heredado por las continuaciones. La prueba exige al menos tres páginas, texto en cada página, repetición del relleno de cabecera y continuidad del relleno de la celda combinada en todas las páginas.
- La comprobación inicial de texto literal en las operaciones PDF se descartó porque los glifos se codifican como CID; la regresión valida ahora las operaciones de dibujo efectivas y no confunde la codificación tipográfica con pérdida de texto.
- Validación CI completada: 173/173 pruebas en Node.js 18, 20, 22 y 24. También pasaron compilación, paquete ESM/CommonJS, veraPDF, estructura y extracción de texto PDF, fixtures DOCX y comparación de maquetación con LibreOffice.


## Validación de gridSpan + vMerge en tabla anidada (14-12-2026)

- La prueba multipágina verifica una celda de inicio con w:gridSpan=2, diez continuaciones w:vMerge con el mismo intervalo de dos columnas, una tercera columna independiente y una cabecera repetida que también abarca dos columnas.
- Se corrigió el fixture de una prueba preexistente de w:vAlign: una modificación demasiado amplia había añadido w:gridSpan solo a una fila de continuación, haciendo que el intervalo ya no coincidiera con la celda restart. La prueba original vuelve a usar intervalos idénticos; el caso gridSpan ampliado permanece aislado en su nueva regresión.
- Validación confirmada en el commit 6076e692e043839bd7599abc6e264724f0e25911: 173/173 pruebas en Node.js 18, 20, 22 y 24. build-and-smoke aprobado, incluyendo ZIP/ICC, paquete npm, conversión DOCX, paginación, veraPDF y comparación con LibreOffice.


## Regresión añadida — 2026-12-13

- Nueva prueba en tests/docx-row-fragmentation.test.mjs: una misma fila contiene dos celdas extensas de distinta longitud, párrafos con negrita/cursiva y una cabecera repetible.
- La prueba extrae el PDF con Poppler/pdftotext y verifica los marcadores finales de ambas celdas, los extremos de sus rangos de texto y la presencia exacta de la cabecera en cada página.
- Estado: **pendiente de CI**. La prueba no se declara aprobada hasta revisar matriz Node.js 18/20/22/24 e integración extendida.


## Seguridad de hipervínculos DOCX — 2026-12-13

- Añadida suite `tests/docx-hyperlinks-security.test.mjs` con casos de HTTPS permitido, `javascript:`, credenciales, controles codificados, `file:` y `rId` duplicados.
- La suite comprueba también que el texto visible del enlace se mantiene cuando el destino se descarta y que la conversión emite advertencias.
- Commit de la tanda: `ad0b727b37fa6decb7872d84b2faa6f5af258e45`.
- Estado: pendiente de CI; no se declara aprobada todavía.


## Incidencia CI — fragmentación DOCX multicolumna (14-12-2026)
- La ejecución `49202813201` compiló ESM/CommonJS correctamente, pero la suite falló en Node.js 18/20/22/24 y en integración extendida: la prueba de seguridad de hipervínculos tenía una expresión regular con sintaxis inválida; además, la prueba nueva de dos celdas extensas no encontró `MARCADOR_FINAL_IZQUIERDA` en el texto extraído por `pdftotext`.
- Se prepara la corrección de sintaxis y diagnóstico ampliado. La pérdida de texto es un defecto/regresión sin resolver; no se declara aprobada la tanda ni se atribuye a un problema del entorno.


## Revisión del diagnóstico de fragmentación (14-12-2026)
- La salida detallada de Poppler contiene los fragmentos de texto de las celdas, pero divide tokens largos mediante saltos de línea; la aserción literal de marcadores no era robusta ante ese comportamiento.
- Se actualiza la prueba para comparar el texto extraído sin espacios, manteniendo la comprobación de marcadores de cierre, rangos de ambas columnas y repetición de cabeceras por página. Pendiente confirmar en CI que no exista pérdida real tras normalizar.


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


## Validación de límites en descripciones ICC (14-12-2026)
- `IccProfile.description()` valida ahora el contenido de `desc` y `mluc` contra el límite real de su etiqueta, evitando que una longitud/desplazamiento malformado lea datos de etiquetas adyacentes.
- Se incorporaron pruebas negativas de truncamiento/rango y una prueba positiva de texto UTF-16.
- La matriz CI del nuevo commit queda pendiente; no se declara todavía como validada.


## Aislamiento del buffer de entrada ICC (14-12-2026)
- El constructor de `IccProfile` conserva una copia del rango declarado del perfil en vez de mantener una referencia al buffer del llamador.
- Una prueba de regresión comprueba que la conversión no cambia si el buffer original se sobrescribe después de parsearlo.
- El nuevo cambio necesita su propia ejecución completa de CI.
