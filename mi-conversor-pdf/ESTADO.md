# Estado actual (versión intermedia, NO final)

## Estado comprobado en esta rama

- Código fuente TypeScript recuperado del ZIP original y publicado en `mi-conversor-pdf/`.
- Se endureció `src/xml.ts`: el analizador ahora detecta comentarios/CDATA/instrucciones sin cierre, etiquetas mal cerradas o cruzadas, atributos inválidos/duplicados, múltiples raíces y `DOCTYPE` no admitido. El cierre de etiquetas se valida por nombre y el fin de etiqueta respeta comillas, evitando retrocesos del cursor o bucles infinitos ante XML truncado. `pruebas/smoke.mjs` incorpora casos válidos y ocho regresiones de XML malformado. La matriz CI `49224503602` pasó en Node.js 18, 20, 22 y 24; en Node.js 24 también pasó veraPDF sobre el fixture PDF/A-2b. Esto valida las regresiones y ese fixture, no la conformidad universal de cualquier documento.
- La ejecución `49134048833` pasó históricamente build, pruebas, veraPDF y sincronización de `dist/` en Node.js 18, 20, 22 y 24. La optimización de búsqueda de cortes seguros probada en esa tanda se retiró después porque una regresión perdió texto; el código actual conserva la búsqueda exhaustiva. La nueva matriz CI `49212254377` pasó en Node.js 18, 20, 22 y 24; veraPDF también pasó en Node.js 24. La optimización sigue retirada y no forma parte del código actual.
- `npm test` cubre API pública, generación PDF/A-2b, seis fixtures DOCX convertidos por API con inspección de advertencias, validación ZIP de truncamiento/CRC/cabeceras, repetición de grupos de cabeceras DOCX contiguas a través de varias páginas, 30 idiomas con fuentes Noto explícitas, 12 entradas CLI, filas de tabla de la API directa y una regresión DOCX sintética con 1.400 marcadores de texto que debe conservarse al dividir una fila entre páginas.
- En la ejecución Node.js 18, los seis DOCX de regresión generaron de 1 a 5 páginas cada uno y reportaron cero advertencias del conversor: `prueba.docx` (4), `cuadros_tablas.docx` (2), `tabulaciones.docx` (1), `realista.docx` (5), `anclados.docx` (2) y `columnas.docx` (2).
- El lector ZIP valida límites del directorio central y datos locales, exige coincidencia de banderas y método de compresión entre cabeceras locales y centrales, rechaza ZIP multidisco/ZIP64/cifrado y métodos no admitidos, limita la descompresión al tamaño declarado y verifica tamaño y CRC-32 antes de entregar contenido OOXML. También aplica límites configurables por entrada (256 MiB por defecto), tamaño acumulado (512 MiB) y cantidad de entradas (100.000), con regresiones para límites y opciones inválidas. Los límites se pueden pasar desde las API públicas `readDocx`, `convertDocx` y `appendDocx`; el tipo `ZipReaderOptions` está exportado desde el punto de entrada del paquete.
- En tablas DOCX, solo se repite en páginas siguientes el bloque inicial y contiguo de filas `w:tblHeader`; una fila marcada más abajo no se duplica como cabecera. La regresión sintética comprueba dos filas iniciales repetidas en todas las páginas y una fila posterior que aparece una sola vez. Las filas altas compuestas por párrafos de texto se fragmentan ahora con avances independientes por celda: cada columna corta al final de sus propias líneas, sin exigir que las líneas de todas las celdas terminen en la misma coordenada. Esto permite tamaños de fuente e interlineados distintos sin perder texto; las filas con objetos indivisibles o alturas mínimas explícitas incompatibles se rechazan con un error claro en vez de recortarse.
- Las continuaciones `w:vMerge` se validan contra la celda de la fila anterior: deben coincidir columna inicial y extensión, y continuar una combinación activa. Una continuación huérfana o incompatible se normaliza como celda independiente y genera una advertencia en lugar de suprimir bordes o heredar formato incorrectamente. Se añadió una regresión que modifica un DOCX real para introducir una continuación huérfana; también pasó en la matriz CI `49212254377` de Node.js 18, 20, 22 y 24.
- Al paginar una tabla que contiene una continuación de combinación vertical, se fuerza el borde superior de esa celda en la nueva página. Esto evita que la regla de ocultar bordes interiores de `w:vMerge` deje la continuación visualmente abierta cuando el salto de página separa el bloque combinado. La ejecución CI `49130270216` pasó en Node.js 18, 20, 22 y 24; veraPDF también pasó en Node.js 24. Se confirmó extracción de texto, repetición de las dos filas iniciales en todas las páginas y no repetición de la fila marcada fuera del bloque inicial.
- Las tablas anidadas ahora pueden participar en la fragmentación de su celda exterior: cada fila interior se conserva como unidad cuando cabe y las filas largas de texto se subdividen por líneas. Los cuadros de texto rectangulares sencillos con contenido de flujo también se fragmentan por líneas dentro de esas filas; cada fragmento conserva el relleno, los bordes laterales y solo dibuja los bordes superior/inferior en los extremos correspondientes. La regresión integrada comprueba los 1.200 marcadores de una fila interior, 1.000 marcadores dentro de un cuadro, la fila posterior y la celda vecina exterior sin pérdidas ni duplicaciones. Elipses, conectores, cuadros con relleno de imagen y anclajes verticales especiales siguen siendo indivisibles; una prueba confirma que un cuadro demasiado alto se rechaza en vez de recortarse. La matriz CI `49215759871` pasó en Node.js 18, 20, 22 y 24; veraPDF pasó en Node.js 24 y `dist/` quedó sincronizado. Una prueba separada comprueba que las elipses demasiado altas siguen siendo indivisibles y se rechazan en vez de convertirse en fragmentos rectangulares.
- Se corrigió el workflow para que todos los trabajos de una matriz hagan checkout del mismo `${{ github.sha }}`. Antes cada job podía leer el HEAD cambiante de la rama y probar commits diferentes; la ejecución `49213526624` reflejó ese problema y no se usa como validación completa. La matriz determinista `49213726443` es la referencia aprobada.
- El motor de párrafos expone dibujo por rangos de líneas; el renderizador DOCX lo usa para fragmentar filas de texto sin recomponer ni truncar las líneas. Cada celda de una fila mantiene su propio cursor de fragmentación y solo se corta al final de una línea; las alturas de fragmento se coordinan usando la mayor altura de contenido de las celdas. Se añadieron regresiones de varias celdas con 350/520 marcadores y con tamaños de fuente 7,3/12,7 pt. La regresión multicolumna parte del fixture DOCX real `cuadros_tablas.docx` y ahora selecciona una fila que tenga al menos dos celdas con nodos de texto, ya que la primera fila visual contiene celdas no editables para esta prueba. Se comprueba la conservación exacta de los 350/520 marcadores. La regresión `w:vMerge` usa una celda de continuación con 480 marcadores y una fila de continuación adicional, verificando el cierre correcto de la cadena, conservación de texto y repetición de cabecera. La primera ejecución de la prueba real falló porque se eligió una celda sin `<w:t>`; la selección se corrigió y se amplió el caso de `w:vMerge`. La matriz CI `49212254377` pasó en Node.js 18, 20, 22 y 24; en Node.js 24 veraPDF confirmó el fixture PDF/A-2b. El paso de sincronización comprobó que `dist/` ya coincidía con la salida compilada. Esto valida el fixture y estas regresiones, no todos los documentos DOCX ni la conformidad PDF/A universal.
- Se añadió una regresión de seguridad para tablas anidadas: una fila exterior demasiado alta cuya celda contiene una tabla anidada no fragmentable debe lanzar un error explícito en vez de recortarse. La matriz CI `49212961368` pasó en Node.js 18, 20, 22 y 24; veraPDF volvió a pasar en Node.js 24.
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
4. La API directa de tablas de `PdfDocument` divide filas de texto entre páginas y repite el encabezado. En DOCX, las filas altas compuestas por párrafos de texto se dividen con límites de línea independientes por celda; las tablas anidadas exponen sus filas al flujo exterior y los cuadros de texto rectangulares sencillos con párrafos pueden fragmentarse por líneas, preservando el contorno de cada fragmento. La regresión integrada comprueba 1.200 marcadores de tabla anidada, 1.000 marcadores dentro de un cuadro y la fila/celda vecina posteriores sin duplicaciones. Elipses, conectores, rellenos de imagen, imágenes, gráficos y anclajes verticales especiales siguen siendo indivisibles; las líneas individuales demasiado altas y alturas mínimas incompatibles se rechazan. Falta ampliar la validación con documentos DOCX complejos y combinaciones de formas; las columnas aún no se equilibran en secciones continuas.
5. La validación veraPDF confirmó un fixture PDF/A-2b conforme. No se afirma conformidad universal de todos los documentos PDF/A. PDF/X sigue pendiente de Acrobat Preflight/callas pdfToolbox.
6. Los documentos de prueba existentes no demuestran todavía compatibilidad completa con archivos variados generados por Microsoft Word real.
7. Urdu Nastaliq, posicionamiento cursivo árabe GPOS tipo 3, guionización, texto vertical y emojis en color no están implementados.
8. El motor de color informa la tinta total, pero no la limita; no hay trapping.

## Siguiente trabajo recomendado

1. Ampliar pruebas con documentos DOCX generados por Microsoft Word y comparaciones visuales de paginación.
2. Reproducir los casos PDF/A previamente problemáticos y validarlos con veraPDF.
3. Ampliar la validación de tablas DOCX complejas y trabajar en el equilibrado de columnas en secciones continuas.
4. Validar perfiles PDF/X con Preflight y documentar claramente qué perfiles ICC externos se requieren.


## Nueva tanda: columnas DOCX de anchura desigual

- `PdfDocument.setColumns(n, gap, widths?)` admite proporciones positivas para calcular anchuras distintas; el espacio disponible se reparte proporcionalmente y el hueco entre columnas se descuenta antes del cálculo.
- Se valida el número de columnas, el espacio entre ellas y que quede anchura útil para cada columna. Si se omiten proporciones o no coinciden con el número de columnas, se usa el reparto uniforme.
- El lector DOCX interpreta `w:cols/@w:num`, `w:cols/@w:space` y `w:col/@w:w`. Solo aplica anchuras individuales cuando `w:equalWidth` está explícitamente desactivado; con el atributo activo o ausente, reparte las columnas uniformemente según OOXML.
- Se añadieron pruebas de proporciones 1:2, salto a la segunda columna, restauración a una columna, rechazo de separación negativa y regresión OOXML que comprueba tanto `w:equalWidth=0` como `w:equalWidth=1`.
- La matriz CI `49226278281` pasó en Node.js 18, 20, 22 y 24; veraPDF pasó en Node.js 24 para el fixture PDF/A-2b. El workflow también completó la sincronización de `dist/`. Esto valida las regresiones incorporadas y el fixture PDF/A-2b, no la conformidad universal de documentos arbitrarios.


## Seguimiento de CI de columnas desiguales

- La primera prueba de integración falló porque el fixture conservaba el valor predeterminado `w:num=1`; se corrigió para declarar dos columnas y anchuras explícitas. La prueba también se reforzó para sustituir todas las definiciones de columnas de las propiedades de sección del DOCX.
- La ejecución `49226138945` pasó en Node.js 18, 20, 22 y 24; veraPDF pasó en Node.js 24 para el fixture PDF/A-2b. Esa ejecución validó la versión previa de la regresión de fixture.
- La ejecución `49226278281` validó el último ajuste del fixture (`91d6642`) y terminó con éxito en Node.js 18, 20, 22 y 24. En Node.js 24 también pasó veraPDF para el fixture PDF/A-2b.
- El workflow completó la sincronización de `dist/`; la validación de esta ejecución no equivale a certificar todos los documentos PDF/A.


## Nueva tanda: semántica OOXML de columnas iguales y desiguales

- Se corrigió la lectura de `w:cols/@w:equalWidth`: el valor por defecto OOXML es columnas uniformes, incluso si el XML conserva elementos `w:col`; las anchuras explícitas solo se aplican cuando el atributo declara falso (`0`, `false` u `off`).
- La prueba DOCX sintética ahora declara `w:equalWidth="0"` para validar las anchuras 90/180 pt, y añade una variante `w:equalWidth="1"` con los mismos nodos `w:col` para comprobar que se ignoran y se usa reparto uniforme.
- Se retiró el registro temporal de diagnóstico de secciones del smoke test.
- La ejecución CI `49226278281` terminó correctamente en Node.js 18, 20, 22 y 24; veraPDF pasó en Node.js 24 para el fixture PDF/A-2b. La sincronización de `dist/` también finalizó correctamente. Esto valida la matriz y el fixture PDF/A indicado, no la conformidad universal de documentos arbitrarios.
- La ejecución intermedia `49227305221` falló en Node.js 18 porque probó el parser nuevo con el smoke test anterior, que esperaba anchuras `w:col` explícitas sin declarar `w:equalWidth="0"`. El parser aplicó correctamente el reparto uniforme por defecto de OOXML; el fallo era una expectativa obsoleta del fixture. La prueba se actualizó en el commit posterior para declarar el modo desigual y probar `w:equalWidth="1"` por separado.
- La ejecución `49227310393`, que contiene el parser y las pruebas actualizadas, sigue pendiente de inicio por la cola/concurrencia de GitHub Actions. No se declara validada la nueva semántica hasta que termine esa matriz.
- Sigue pendiente el equilibrado automático de contenido entre columnas en secciones continuas; esta tanda no lo declara implementado.


## Nueva tanda: validación defensiva de columnas DOCX

- Se amplió la regresión de `w:equalWidth`: los valores `1`, `true`, `on` y el atributo ausente deben conservar columnas uniformes; `0`, `false` y `off` habilitan anchuras explícitas.
- Se añadió comprobación de `w:space`: 720 twips equivalen a 36 pt.
- El lector ahora valida que una definición desigual tenga exactamente una anchura positiva y finita por columna. Si la lista está incompleta, tiene valores inválidos o es no positiva, usa reparto uniforme y emite una advertencia en lugar de degradar silenciosamente.
- Las separaciones negativas o no numéricas también se sustituyen por el valor predeterminado de 720 twips y generan advertencia.
- La matriz CI `49227310393` terminó correctamente en Node.js 18, 20, 22 y 24; en Node.js 24 pasó veraPDF para el fixture PDF/A-2b. La matriz `49227938193` también terminó correctamente en Node.js 18, 20, 22 y 24 y valida las variantes léxicas de `w:equalWidth` (`1/true/on`, `0/false/off` y atributo ausente).
- Las ejecuciones `49228077317` y `49228280500` fueron canceladas al llegar commits posteriores, antes de completar su validación.
- La matriz actual `49228518080` terminó correctamente en Node.js 18, 20, 22 y 24; en Node.js 24 pasó veraPDF para el fixture PDF/A-2b. La compilación, las pruebas de integración y la sincronización de `dist/` terminaron correctamente. Esta ejecución valida el código y las pruebas hasta el commit `42e40f5a`.
- No se ha implementado todavía el equilibrado automático de contenido entre columnas en secciones continuas.


## Nueva tanda: validación atómica del motor de columnas

- `PdfDocument.setColumns` ahora calcula y valida el espacio útil y la suma de proporciones antes de modificar márgenes, cursor o estado de columnas.
- Se rechazan separaciones que dejan un ancho no finito/insuficiente y sumas de proporciones que desbordan el rango numérico; el documento permanece en su configuración previa.
- Se añadieron regresiones para ambos casos y para comprobar que los márgenes no cambian después de un error.
- La matriz CI `49227310393` terminó correctamente en Node.js 18, 20, 22 y 24; veraPDF pasó en Node.js 24 para el fixture PDF/A-2b. Esa ejecución valida la corrección `equalWidth` anterior.
- La validación defensiva del parser DOCX y la atomicidad del motor están en la matriz actual `49228280500` (SHA `185fcaef`). La ejecución está pendiente; no se declara validada esta tanda hasta que finalice.
- La sincronización de `dist/` se ejecuta automáticamente en el workflow cuando la matriz termina con éxito.

- Se añadió también un caso de regresión para `w:space` no numérico; debe usar 720 twips y emitir advertencia. Esta prueba queda incluida en la próxima ejecución CI que valida el último commit de pruebas.

- La distribución compilada está publicada en la rama; el archivo `dist/docx.js` fue verificado después de la ejecución CI.


## Nueva tanda: separadores verticales de columnas DOCX (`w:sep`)

- El parser DOCX ahora conserva el indicador `w:sep` dentro de `w:cols`.
- `PdfDocument.setColumns(n, gap, widths, separator)` dibuja una línea vertical entre cada par de columnas. La línea se repite en páginas nuevas y se cierra en el punto correcto cuando cambia una sección continua o se vuelve a una columna.
- La API `section({ columns })` también acepta `separator`, para que la opción se mantenga al crear secciones.
- Se añadió una regresión DOCX que verifica que `w:sep` llega al modelo y una prueba PDF que inspecciona el contenido QDF para comprobar que hay una línea separadora en cada una de dos páginas.
- La corrección de los operadores PDF del separador quedó en el commit `8f6608a`; la prueba de paginación está en `709a0b80`.
- CI `49229468865` terminó correctamente en Node.js 18, 20, 22 y 24. En Node.js 24 también pasó veraPDF para el fixture PDF/A-2b. La regresión QDF confirmó el separador en dos páginas; la sincronización de `dist/` finalizó correctamente.

- La implementación inicial del separador también compiló y pasó integración en la matriz `49229239082` (Node.js 18/20/22/24); la matriz `49229468865` valida además el cierre de separadores y la regresión PDF/QDF en dos páginas.


## Nueva tanda: validación de la cantidad de columnas DOCX

- `Reader.parseSect` valida `w:cols/@w:num` antes de crear el modelo: acepta únicamente enteros positivos dentro del rango seguro de JavaScript.
- Los valores ausentes conservan el valor OOXML predeterminado de una columna; valores fraccionarios, cero, negativos y mayores que `Number.MAX_SAFE_INTEGER` producen una advertencia y la sección vuelve a una columna.
- Se añadieron regresiones para `0`, `2.5`, `-2` y `9007199254740992` para impedir que configuraciones inválidas lleguen a `PdfDocument.setColumns` y fallen durante el renderizado.
- Cambios de código y pruebas publicados en commits `01e9126` y `5a1fd40`.
- La última matriz completa confirmada antes de esta tanda es CI `49229468865` (Node.js 18/20/22/24 y veraPDF para el fixture PDF/A-2b). Esta nueva validación todavía necesita su propia ejecución CI; no se declara probada hasta que finalice.


## Tanda adicional: valores booleanos OOXML inválidos en columnas

- `w:equalWidth` acepta únicamente los valores OOXML `0/1`, `false/true` y `off/on` (además del atributo ausente, que conserva el valor predeterminado de columnas iguales).
- Un valor desconocido no habilita anchuras individuales: se mantiene el comportamiento seguro de columnas uniformes y se añade una advertencia diagnóstica.
- Se añadió una prueba de regresión con `w:equalWidth="sometimes"` que comprueba tanto el reparto uniforme como la advertencia.
- Código y prueba publicados en `50dc05d` y `2f2ea59`. Las ejecuciones de CI para commits previos fueron canceladas por la llegada de commits posteriores; falta validar la punta actual de la rama.


## Corrección de regresión en la prueba de w:cols/@w:num

- La ejecución 49230591094 detectó un error en la propia aserción de la prueba: el fixture contiene más de una sección y una de ellas conserva legítimamente columnas; por eso exigir que el modelo entero no tuviera ninguna sección con columnas era demasiado amplio.
- Se ajustó la aserción para comprobar que el recuento inválido concreto (0, 2.5, -2 o 9007199254740992) no se conserva en el modelo, y que el parser emite la advertencia esperada.
- No se cambió la regla de producción: el parser sigue descartando la definición de columnas inválida de la sección afectada.
- Corrección de prueba publicada en 15cd48b. La nueva matriz CI debe completarse antes de considerar validado este conjunto.


## Tanda: validación léxica estricta de w:cols/@w:num

- El atributo `w:num` usa el formato entero decimal OOXML (ST_DecimalNumber); ya no se acepta cualquier formato que `Number()` entienda.
- Se rechazan `2.0`, `2e0` y `0x2`, además de cero, negativos, fracciones y valores fuera del rango seguro. La sección afectada vuelve al modo de una columna y produce una advertencia.
- La prueba de regresión se amplió y ahora verifica que la definición de anchuras desiguales asociada al recuento inválido no llega al modelo.
- Commits: `973e7d4` (parser inicial), `b4ca7df` (pruebas) y `aa682c5` (matcher decimal estricto corregido).
- CI de la punta actual pendiente; no se declara validada esta tanda hasta que termine la matriz y la validación PDF/A.


## Validación léxica de medidas de columnas DOCX

- `w:cols/@w:space` y `w:col/@w:w` se validan como enteros decimales OOXML antes de convertir twips a puntos; se rechazan fracciones, exponentes, hexadecimales y valores fuera del rango seguro.
- Las anchuras individuales inválidas activan distribución uniforme con advertencia; las separaciones inválidas usan el valor predeterminado de 720 twips (36 pt).
- Se ampliaron regresiones con `1.5`, `7e2`, `0x2d`, `1800.5`, `1.8e3` y `0x708`.
- La primera ejecución del parser léxico detectó dos problemas de prueba/implementación: la aserción de `w:num` debía identificar la sección modificada (el fixture contiene varias secciones) y la conversión de `w:space` debía conservar twips hasta el paso final. Ambos ajustes están publicados en `d9375d4` y `71519c3`.
- CI `49231291996` pasó Node.js 18/20/22/24 para la corrección anterior de la aserción. CI `49231587871` expuso la aserción demasiado amplia en Node 18; la corrección específica está en `71519c3`. CI `49231987455` está pendiente para validar la punta actual.


## Transiciones de secciones continuas y columnas

- El motor registra la altura alcanzada por cada columna antes de cambiar a la siguiente y reinicia ese registro al crear una página.
- En una transición continua, la sección nueva comienza a partir de la mayor altura registrada, evitando que una sección de una columna se dibuje sobre texto de la primera columna anterior.
- Los cambios entre dos y tres columnas también conservan el punto vertical más profundo.
- Al comenzar una sección de página nueva, se cierran los separadores y se restauran los márgenes de página antes de descartar el estado multicolumna.
- Se añadieron regresiones del motor para ambas columnas, cambios multicolumna, reinicio tras salto de página y restauración de márgenes; también una prueba de renderizado DOCX con transición continua de dos a una columna.
- La CI que debe validar estos cambios es la ejecución más reciente de la rama; los resultados anteriores corresponden a commits previos y no se consideran validación de esta tanda.


## Orientación de página en secciones DOCX

- `Reader.parseSect` conserva `w:pgSz/@w:orient` y corrige dimensiones incoherentes: `landscape` fuerza ancho mayor que alto y `portrait` fuerza alto mayor que ancho.
- `sectOpts` transmite la orientación al motor tanto al crear el primer PDF como al iniciar secciones posteriores de página.
- Se añadieron regresiones sobre un DOCX real modificado: orientación apaisada con dimensiones invertidas y orientación vertical con dimensiones apaisadas. Se comprueban el modelo de sección y las dimensiones de la página PDF.
- CI `49233629300` pasó compilación y pruebas de integración en Node.js 18, 20, 22 y 24; veraPDF aprobó PDF/A-2b en Node.js 24 y la sincronización de `dist/` terminó correctamente.
- La misma ejecución detectó una prueba de integración que no proporcionaba fuentes al renderizador; se corrigió añadiendo `FontCatalog` antes de repetir la matriz.
- Pendiente de otra tanda: paridad de saltos `evenPage`/`oddPage` y selección de encabezados/pies específicos por sección. No se declara implementado en este cambio.


## Saltos pares/impares y encabezados/pies por sección

- `evenPage` y `oddPage` insertan una página vacía cuando la siguiente página física no tiene la paridad solicitada; la sección comienza en la página correcta.
- Los encabezados y pies predeterminados se resuelven por sección. Si una sección posterior omite su referencia, hereda la definición anterior.
- La selección de encabezado/pie se basa en el índice de página de inicio de cada sección, no en la última sección procesada al serializar el PDF.
- El dibujo usa los márgenes de la sección correspondiente a cada página, evitando heredar la geometría de la última sección.
- Regresiones añadidas: lectura de relaciones header/footer e herencia, encabezados/pies distintos en dos secciones, saltos `oddPage` y `evenPage`; inspección con qpdf, pdfinfo y pdftotext.
- En el momento de aquella tanda las variantes `first` y `even` seguían pendientes; su implementación y pruebas se registran en el apartado posterior «Variantes de encabezados y pies DOCX: primera página y páginas pares».


## Variantes de encabezados y pies DOCX: primera página y páginas pares

- `w:headerReference` y `w:footerReference` ahora se leen por tipo: `default`, `first` y `even`. Cada referencia se resuelve a su propio bloque y las referencias omitidas heredan la variante anterior de forma independiente.
- `w:titlePg` activa el encabezado/pie `first` únicamente en la primera página física de cada sección.
- `w:evenAndOddHeaders` de `word/settings.xml` activa las variantes `even` en páginas físicas pares. Si la configuración no está activa, se utiliza la variante predeterminada.
- La variante `first` tiene prioridad en la primera página de una sección cuando esa página también es par. Si falta una variante o está vacía, se utiliza la predeterminada.
- Las variantes se eligen al dibujar cada página mediante el inicio físico de sección; no dependen de la última sección procesada al serializar el PDF.
- Pruebas añadidas: lectura de relaciones para las seis referencias, activación de `titlePg` y `evenAndOddHeaders`, selección en tres páginas (primera/par/resto) y fallback cuando ambas opciones están desactivadas.
- Commits de implementación y regresiones: `6d944d3` y `93b9f3b`. La documentación del usuario se actualizó en `ffd43cf`.
- La nueva matriz CI debe completar compilación, pruebas y validación veraPDF antes de declarar esta tanda validada. Las variantes first/even de encabezados/pies no deben confundirse con los saltos de sección `evenPage`/`oddPage`, que ya tienen su propia implementación.


## Geometría en secciones DOCX continuas

- El renderizador compara tamaño de página, márgenes y distancias de encabezado/pie entre secciones consecutivas marcadas `continuous`.
- Si la geometría coincide, conserva el flujo continuo y aplica el cambio de columnas sin introducir una página.
- Si cambia la geometría, fuerza una nueva página con tamaño/orientación/márgenes de la sección nueva y añade una advertencia a `DocxModel.warnings`. Así evita ignorar silenciosamente `w:pgSz`/`w:pgMar` o representar una página PDF con dimensiones incompatibles.
- Se añadió una prueba de integración que cambia de 400×500 pt a 500×400 pt, comprueba márgenes, recuento de páginas, advertencia y texto del PDF.
- Commits de esta tanda: `3aec69e` (fallback de geometría), `b479c63` (regresión) y `cca7f0a` (README).
- La CI de la punta actual todavía debe confirmar compilación, pruebas Node.js y validación veraPDF; no se declara validada hasta conocer ese resultado.

- Se amplió el fixture OOXML para incluir una segunda sección sin referencias y comprobar que `default`, `first` y `even` se heredan de forma independiente. Prueba publicada en `3154c9a`.
- El conector de GitHub no devolvió ejecuciones ni estados de CI asociados a la punta `3154c9a`; la validación automatizada de esta tanda permanece pendiente y no se afirma que la compilación o las pruebas hayan pasado.


## Saltos de sección DOCX `nextColumn`

- El parser ya conservaba el tipo OOXML de la sección; el renderizador ahora lo trata de forma explícita en lugar de confundirlo con `nextPage`.
- Cuando la sección entrante mantiene geometría y distribución de columnas, `nextColumn` avanza a la siguiente columna física sin reiniciar `setColumns` ni comenzar debajo de la columna más profunda.
- Si no queda una columna disponible (o el documento usa una sola), el motor crea una página nueva mediante el comportamiento normal de `columnBreak`.
- Si `nextColumn` cambia tamaño, márgenes, distancias de encabezado/pie o configuración de columnas, se fuerza una página nueva y se agrega una advertencia. No se altera el contenido de columnas ya ocupadas para simular un diseño incompatible.
- Regresiones añadidas: conservación de una página con dos columnas, coordenada X del segundo bloque en la columna derecha y fallback a página nueva cuando no hay columna siguiente.
- Commits: `eab416d` (primera implementación), `3218306` (conservar la columna activa y fallback seguro), `9f489f6` (pruebas), `f73cbc3` (regex de inspección bbox) y `ce5bb0a` (README).
- La punta de la rama debe pasar compilación y suite en CI antes de considerar validada esta funcionalidad; no se afirma ejecución local ni CI verde todavía.

- El parser valida ahora los cinco valores OOXML de `w:type` (`nextPage`, `nextColumn`, `continuous`, `evenPage`, `oddPage`). Los valores desconocidos generan advertencia y se normalizan a `nextPage`, evitando que un valor arbitrario se interprete como salto válido. Pruebas de parser añadidas en `0321741`; documentación en `c94ae18`.

- Se añadió además una regresión para `nextColumn` con cambio de dos a tres columnas: el renderizador promueve el salto a página nueva, aplica la nueva distribución y emite la advertencia prevista. La prueba quedó en `2ce653b`.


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


## Validación de instrucciones de procesamiento XML

- Se valida el destino de cada instrucción de procesamiento como nombre XML y se exige el separador XML cuando contiene datos.
- La declaración XML se admite únicamente al comienzo del documento (después de un BOM opcional), una sola vez, con versión 1.0 y el orden permitido de atributos opcionales.
- Se añadieron regresiones positivas y negativas para destinos inválidos, declaraciones duplicadas, fuera de lugar y atributos de declaración malformados.
- La validación de este commit queda sujeta a la matriz CI de Node.js 18, 20, 22 y 24; no se considera aprobada hasta que termine.


## Corrección de tipado de instrucciones de procesamiento

- La primera matriz CI del endurecimiento XML detectó TS18047: TypeScript no estrechaba de forma suficiente el resultado indexado de la expresión regular dentro de la condición compuesta.
- Se cambió la extracción a encadenamiento opcional y se valida la cadena antes de usarla; no se relaja la validación XML.
- Se repite la matriz Node.js 18/20/22/24 y la validación de integración. No se considera aprobada hasta que finalice.


## Ajuste definitivo de estrechamiento TypeScript en PI XML

- La matriz CI `49328348269` detectó que TypeScript 5.4 no estrechaba el tipo opcional de `target` después de la llamada a la función local `fail`, aunque esta retorna `never`.
- La extracción ahora convierte explícitamente el resultado ausente en cadena vacía antes de validar el nombre XML. La validación sigue rechazando destinos vacíos o inválidos y evita cualquier uso de un valor opcional.
- La matriz Node.js 18/20/22/24 debe repetirse sobre este commit; los resultados fallidos del commit anterior no se consideran superados hasta completar la nueva ejecución.


## Validación CI confirmada — 14/12/2026

- La ejecución GitHub Actions **49330076171** probó el commit de código `829017c124203841178c2597e7910bfcc8ae1d11` y terminó correctamente en Node.js 18, 20, 22 y 24: instalación limpia, compilación TypeScript y suite completa (`npm test`).
- En Node.js 24, veraPDF validó tres fixtures generados por el proyecto: PDF/A-1b (129 reglas y 2.068 comprobaciones aprobadas), PDF/A-2b (144 reglas y 2.206 comprobaciones) y PDF/A-3b (146 reglas y 2.206 comprobaciones); cada perfil informó 1 documento conforme, 0 no conformes y 0 trabajos fallidos. Esto demuestra conformidad de esos tres fixtures concretos, no de todos los documentos que pueda generar la biblioteca.
- El job `Synchronize compiled distribution` recompiló el proyecto con Node.js 24 y publicó `dist/` en el commit `3b5bce8d79e11adbb2882948450f0c44b2405cb1`. La comparación Git confirma que ese commit posterior solo modifica `dist/xml.js` y `dist/cjs/xml.cjs`; el código fuente probado permanece idéntico.
- El PR #3 continúa abierto y en borrador, sin fusionar. La siguiente matriz debe validar cualquier cambio posterior a `829017c`; no se extrapolan estos resultados a futuras modificaciones.


## Endurecimiento adicional del lector ZIP — 14/12/2026

- El método ZIP almacenado (método 0) exige que el tamaño comprimido y el tamaño descomprimido coincidan. Antes, una entrada malformada podía provocar la copia de los bytes declarados antes de que el lector detectara el tamaño final incorrecto.
- `src/zip.ts` ahora rechaza esa inconsistencia al procesar el directorio central, antes de acceder o copiar el contenido de la entrada.
- `pruebas/smoke.mjs` incorpora una regresión que modifica de forma coherente los métodos de las cabeceras local y central y declara tamaños distintos; la expectativa es que `ZipReader` rechace el paquete al construirlo.
- La validación de este cambio y de su regresión queda pendiente de la nueva ejecución CI sobre la punta actual de la rama. No se atribuyen a este cambio los resultados de ejecuciones anteriores.
