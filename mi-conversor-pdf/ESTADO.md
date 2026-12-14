# Estado actual (versión intermedia, NO final)

## Estado comprobado en esta rama

- Código fuente TypeScript recuperado del ZIP original y publicado en `mi-conversor-pdf/`.
- La matriz con fragmentación de filas DOCX y la optimización de búsqueda de cortes seguros pasó `npm ci`, `npm run build`, `npm test`, validación veraPDF y sincronización de `dist/` en Node.js 18, 20, 22 y 24. Ejecución: `49134048833`.
- `npm test` cubre API pública, generación PDF/A-2b, seis fixtures DOCX convertidos por API con inspección de advertencias, validación ZIP de truncamiento/CRC/cabeceras, repetición de grupos de cabeceras DOCX contiguas a través de varias páginas, 30 idiomas con fuentes Noto explícitas, 12 entradas CLI, filas de tabla de la API directa y una regresión DOCX sintética con 1.400 marcadores de texto que debe conservarse al dividir una fila entre páginas.
- En la ejecución Node.js 18, los seis DOCX de regresión generaron de 1 a 5 páginas cada uno y reportaron cero advertencias del conversor: `prueba.docx` (4), `cuadros_tablas.docx` (2), `tabulaciones.docx` (1), `realista.docx` (5), `anclados.docx` (2) y `columnas.docx` (2).
- El lector ZIP valida límites del directorio central y datos locales, exige coincidencia de banderas y método de compresión entre cabeceras locales y centrales, rechaza ZIP multidisco/ZIP64/cifrado y métodos no admitidos, limita la descompresión al tamaño declarado y verifica tamaño y CRC-32 antes de entregar contenido OOXML. También aplica límites configurables por entrada (256 MiB por defecto), tamaño acumulado (512 MiB) y cantidad de entradas (100.000), con regresiones para límites y opciones inválidas. Los límites se pueden pasar desde las API públicas `readDocx`, `convertDocx` y `appendDocx`; el tipo `ZipReaderOptions` está exportado desde el punto de entrada del paquete.
- En tablas DOCX, solo se repite en páginas siguientes el bloque inicial y contiguo de filas `w:tblHeader`; una fila marcada más abajo no se duplica como cabecera. La regresión sintética comprueba dos filas iniciales repetidas en todas las páginas y una fila posterior que aparece una sola vez. Las filas altas compuestas por párrafos de texto se fragmentan ahora con avances independientes por celda: cada columna corta al final de sus propias líneas, sin exigir que las líneas de todas las celdas terminen en la misma coordenada. Esto permite tamaños de fuente e interlineados distintos sin perder texto; las filas con objetos indivisibles o alturas mínimas explícitas incompatibles se rechazan con un error claro en vez de recortarse.
- Las continuaciones `w:vMerge` se validan contra la celda de la fila anterior: deben coincidir columna inicial y extensión, y continuar una combinación activa. Una continuación huérfana o incompatible se normaliza como celda independiente y genera una advertencia en lugar de suprimir bordes o heredar formato incorrectamente. Se añadió una regresión que modifica un DOCX real para introducir una continuación huérfana; su CI está pendiente.
- Al paginar una tabla que contiene una continuación de combinación vertical, se fuerza el borde superior de esa celda en la nueva página. Esto evita que la regla de ocultar bordes interiores de `w:vMerge` deje la continuación visualmente abierta cuando el salto de página separa el bloque combinado. La ejecución CI `49130270216` pasó en Node.js 18, 20, 22 y 24; veraPDF también pasó en Node.js 24. Se confirmó extracción de texto, repetición de las dos filas iniciales en todas las páginas y no repetición de la fila marcada fuera del bloque inicial.
- El motor de párrafos expone dibujo por rangos de líneas; el renderizador DOCX lo usa para fragmentar filas de texto sin recomponer ni truncar las líneas. Cada celda de una fila mantiene su propio cursor de fragmentación y solo se corta al final de una línea; las alturas de fragmento se coordinan usando la mayor altura de contenido de las celdas. Se añadieron regresiones de varias celdas con 350/520 marcadores y con tamaños de fuente 7,3/12,7 pt. Se añadió además una regresión multicolumna basada en un DOCX real, con dos celdas que contienen 350 y 520 marcadores, para verificar que la celda más corta no pierde su contenido cuando la adyacente continúa fragmentándose. También se añadió una regresión de fragmentación de una celda `w:vMerge` continuada con 480 marcadores, que exige varias páginas, comprueba conservación íntegra del texto y verifica que la cabecera de la tabla se repite exactamente una vez en cada página. El nuevo conjunto está en ejecución CI; `dist/docx.js` se regenerará al completar build y pruebas.
- La suite comprueba cabecera PDF, cierre `%%EOF`, referencia `startxref`, metadatos PDF/A, estructura con `qpdf --check`, páginas con `pdfinfo` y extracción de texto Unicode con `pdftotext`. No equivale a validar integralmente la conformidad PDF/A.
- La selección de fuentes ahora recibe la escritura contextual del texto; así, signos comunes compartidos entre escrituras pueden usar la fuente de respaldo correcta.
- GitHub Actions ejecuta veraPDF con el perfil `2b` sobre un documento de prueba generado por la biblioteca. La ejecución `49127630279` terminó correctamente: 1 documento conforme, 0 no conformes y 0 trabajos fallidos. Esto acredita ese fixture, no todos los PDFs generados.
- Si ninguna fuente contiene un carácter, la conversión falla con el carácter y su código Unicode en vez de emitir silenciosamente el glifo `.notdef`.

## Funcionalidades implementadas en el código original

- Word (.docx) → PDF, PDF/A-1b/2b/3b, CMYK, PDF/X-1a/3/4, con texto, imágenes, cuadros de texto, gráficos y tablas.
- Objetos anclados (posición y ajuste de texto), tablas flotantes, grupos de formas y encabezados con imágenes.
- Fuentes por fragmento con sustitutas de medidas equivalentes, interlineado de Word, tabulaciones, bordes y columnas.
- Decodificadores JPEG, PNG, GIF y BMP; gestión de color ICC.

## Limitaciones y defectos pendientes

1. Los documentos multilingües requieren fuentes adecuadas. La suite confirma los 30 idiomas cuando se proporcionan `--font` y `--fallback` con fuentes Noto apropiadas; no se garantiza que cualquier sistema tenga cobertura completa automáticamente.
2. Se corrigió la salida silenciosa de glifos `.notdef`: si falta un carácter, ahora se informa con su código Unicode. Aún falta revisar los tres documentos PDF/A que habían presentado este caso y validar su resultado con veraPDF.
3. No se incluye un perfil ICC CMYK de imprenta: para CMYK/PDF/X hay que indicar uno con `--icc-cmyk` o una condición de salida admitida.
4. La API directa de tablas de `PdfDocument` divide filas de texto entre páginas y repite el encabezado. En DOCX, las filas altas compuestas por párrafos de texto ahora se dividen con límites de línea independientes por celda; las regresiones sintéticas exigen conservar 1.400 marcadores en una celda, 870 en dos celdas con longitudes distintas y 880 con tamaños de fuente distintos. No se fragmentan filas que contienen imágenes, gráficos, cuadros, tablas anidadas, líneas individuales demasiado altas o alturas mínimas explícitas incompatibles. Falta paginar objetos anidados y ampliar la validación con tablas DOCX complejas; las columnas aún no se equilibran en secciones continuas.
5. La validación veraPDF confirmó un fixture PDF/A-2b conforme. No se afirma conformidad universal de todos los documentos PDF/A. PDF/X sigue pendiente de Acrobat Preflight/callas pdfToolbox.
6. Los documentos de prueba existentes no demuestran todavía compatibilidad completa con archivos variados generados por Microsoft Word real.
7. Urdu Nastaliq, posicionamiento cursivo árabe GPOS tipo 3, guionización, texto vertical y emojis en color no están implementados.
8. El motor de color informa la tinta total, pero no la limita; no hay trapping.

## Siguiente trabajo recomendado

1. Ampliar pruebas con documentos DOCX generados por Microsoft Word y comparaciones visuales de paginación.
2. Reproducir los casos PDF/A previamente problemáticos y validarlos con veraPDF.
3. Ampliar la validación de tablas DOCX complejas y trabajar en el equilibrado de columnas en secciones continuas.
4. Validar perfiles PDF/X con Preflight y documentar claramente qué perfiles ICC externos se requieren.
