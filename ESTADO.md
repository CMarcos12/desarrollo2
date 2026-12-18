## Validación de cmap formato 14 (OpenType)
- Se amplió el lector estricto de fuentes incrustadas para reconocer y validar las subtablas `cmap` formato 14.
- Se comprueban selectores de variación Unicode válidos y ordenados, offsets de secuencias dentro de la subtabla, contadores de registros y valores Unicode escalares en secuencias predeterminadas y no predeterminadas.
- Se añadieron regresiones positivas y negativas para selectores incorrectos, offsets desbordados, valores sustitutos Unicode y recuentos truncados. La validación de esta tanda queda sujeta a CI.

# Estado actual de MIConversorPDF

## Extracción de fuentes compuestas Type0
- El lector valida que una fuente /Type0 declare /Encoding; si declara /DescendantFonts, exige exactamente una fuente descendiente /CIDFontType0 o /CIDFontType2. La extracción puede usar /ToUnicode sin resolver la fuente CID descendiente, porque no necesita reconstruir glifos.
- Cuando existe /ToUnicode, decodifica los códigos fuente directamente mediante el CMap explícito; se añade una regresión integral para /Identity-H y pruebas de descendientes ausentes o de subtipo incorrecto.
- No se interpreta un CID como Unicode ni se inventan glifos cuando falta /ToUnicode. Los CMaps predefinidos por nombre y los mapas de codificación CID a glifo no se declaran implementados por esta mejora.
- El primer CI detectó cinco regresiones: fixtures históricos Type0 sin /DescendantFonts y una fixture PDF malformada agregada por la tanda. Se corrigió el alcance de validación para mantener compatibilidad de extracción basada en /ToUnicode y se reemplazó la fixture defectuosa por el constructor PDF de pruebas ya establecido. CI del HEAD corregido pendiente.

## Decisión sobre verificadores comerciales
No se utiliza Callas pdfToolbox. Se retiró del código, de los scripts y de CI. No se requiere su licencia para compilar, ejecutar pruebas ni desarrollar el programa. No debe aparecer como requisito pendiente ni como paso obligatorio.

## Validación disponible
- PDF/X: preflight estructural propio para PDF/X-1a, PDF/X-3 y PDF/X-4.
- PDF/X: contraste adicional con Kura en los fixtures de CI.
- PDF/A: validación con veraPDF en el workflow cuando sus trabajos se ejecutan.
- Los controles propios y Kura son comprobaciones técnicas; no equivalen a una certificación independiente oficial ISO 15930.

## Estado técnico que debe comprobarse
- El proyecto conserva fuentes en `src/`, pruebas en `test/`, scripts de preflight y workflows de CI.
- La matriz CI ejecuta `npm test` en Node 18, 20, 22 y 24.
- El workflow de validación PDF/X genera fixtures y ejecuta el preflight estructural y el contraste Kura.
- La validación PDF/A usa veraPDF.

## Limitaciones conocidas
- No se incluye un perfil ICC CMYK: debe proporcionarse con `--icc-cmyk`.
- Las fuentes y perfiles ICC externos tienen sus propias condiciones de licencia; no son licencias del programa ni de un validador PDF/X.
- No anunciar PDF/A o PDF/X como certificado sin una validación normativa independiente apropiada.
- Mantener las pruebas con documentos reales de Microsoft Word y ampliar fixtures de conformidad.

## Estado de desarrollo
Versión intermedia. El Pull Request #5 permanece abierto y en borrador. No fusionar a `main` sin autorización.
## Endurecimiento del escritor PDF
- `PdfWriter.addStream()` valida los delimitadores del fragmento de diccionario antes de serializarlo: impide cerrar el diccionario contenedor, rechaza comentarios y saltos de línea, y comprueba cadenas literales, cadenas hexadecimales, arrays y diccionarios anidados.
- La longitud `/Length` la genera exclusivamente el escritor. Los streams comprimidos por el escritor tampoco pueden declarar un segundo `/Filter`; los streams precomprimidos o con filtros propios deben usar `compress: false`.
- Estas comprobaciones reducen el riesgo de inyección de sintaxis PDF mediante fragmentos de diccionario malformados. No sustituyen un parser PDF completo ni una validación normativa.
## Validación léxica de diccionarios de streams
- El escritor ahora usa una pila de delimitadores para impedir cierres cruzados entre arrays y diccionarios anidados.
- Se rechazan cadenas hexadecimales con caracteres ajenos a dígitos hexadecimales y espacios permitidos, además de los casos previos de cadenas o delimitadores incompletos.
- Los argumentos de `addStream` (Buffer de datos y bandera booleana de compresión) se validan antes de procesar el fragmento del diccionario.
- Esta validación protege el límite de serialización del escritor; no interpreta objetos PDF completos ni sustituye el análisis semántico del documento.
- La comparación de claves administradas decodifica los escapes `#XX` de los nombres PDF; así, variantes como `/#4Cength` no pueden eludir el control de `/Length` y `/Filter`. Los escapes hexadecimales malformados en nombres de nivel superior se rechazan.

## Lector PDF propio (fase inicial)
- Se añadió `PdfValueParser` para analizar valores PDF, nombres con escapes, cadenas, arrays, diccionarios, referencias y objetos indirectos. La API se exporta desde el paquete.
- El lector y las funciones xref que reciben el documento como `string` exigen una representación Latin-1 (un carácter por byte). Se rechazan caracteres Unicode fuera de U+00FF antes de calcular offsets, porque los offsets PDF son posiciones de bytes y una cadena UTF-8 interpretada como texto alteraría silenciosamente las posiciones de objetos y streams.
- Se añadió `pdf-xref.ts` para localizar el último `startxref` y analizar tablas xref clásicas y xref streams (`/Type /XRef`), con entradas libres, directas y comprimidas, diccionario `trailer`, campos `/W` e intervalos `/Index`.
- El lector verifica que los offsets de entradas activas apunten a la cabecera del objeto y que los identificadores estén dentro de los límites declarados por `/Size`.
- Pruebas nuevas cubren estructuras válidas, punteros incorrectos, entradas duplicadas, filas malformadas, `/Size` inválido y ausencia de `trailer`.
- El lector ya selecciona tablas xref clásicas o xref streams. Los xref streams admiten datos sin filtro y `/FlateDecode` con predictores PNG de 8 bits. Se extraen objetos comprimidos desde `/ObjStm`, validando `/N`, `/First`, el índice y los offsets; las referencias circulares se bloquean. El lector combina secciones xref de revisiones incrementales mediante `/Prev`, da prioridad a las entradas más recientes y evita ciclos o punteros fuera del archivo. También incorpora xref streams suplementarios de archivos híbridos mediante `/XRefStm`; las entradas del stream suplementario prevalecen sobre las de la tabla clásica cuando se solapan. No anunciarlo como lector PDF completo.

## Extracción de cadenas de operadores de texto
- `PdfClassicReader.getPageTextRuns(page, options)` recupera los bytes originales de cadenas utilizadas por `Tj`, `TJ`, `'` y `"`, manteniendo el orden, el stream de origen y la posición de cada fragmento.
- Los ajustes numéricos de espaciado dentro de `TJ` no se confunden con caracteres. Los operandos malformados se rechazan.
- La API no afirma convertir por sí sola a Unicode: la interpretación correcta depende de la codificación de la fuente y, cuando exista, de su mapa `/ToUnicode`.

## Parser de operadores de contenido PDF
- `parsePdfContentStream(Buffer)` tokeniza operandos PDF y los agrupa por operador, conservando valores tipados (números, nombres, cadenas, arrays y diccionarios). Admite límites configurables de operaciones y operandos.
- `PdfClassicReader.getPageContentOperations(page, options)` aplica el parser a cada stream `/Contents`, conserva el índice del stream y mantiene su orden en la página.
- Esta fase no ejecuta operadores gráficos ni resuelve codificaciones de fuentes; los bloques inline image (`BI/ID/EI`) se rechazan explícitamente en lugar de tratar sus bytes como sintaxis.

## Contenido de páginas PDF
- `PdfClassicReader.getPageContentStreams(page, maxDecodedBytes)` recupera los streams `/Contents` en el orden declarado, tanto una referencia a stream como arrays directos o indirectos de referencias.
- Decodifica cada stream con los filtros PDF que el lector admite y aplica un presupuesto acumulado de bytes para evitar que una página exceda el límite de memoria solicitado.
- Devuelve los streams por separado para conservar sus límites y orden; no interpreta todavía operadores gráficos, fuentes, rutas ni estados de gráficos.

## Árbol de páginas PDF
- `PdfClassicReader.getPages()` recorre el catálogo y el árbol `/Pages`, devuelve metadatos de cada página en orden de `/Kids` y aplica atributos heredados `/MediaBox`, `/CropBox`, `/Resources` y `/Rotate`.
- Verifica `/Type`, relaciones `/Parent`, referencias indirectas de `/Kids` y coherencia exacta de `/Count` con el total de páginas descendientes.
- Detecta ciclos y nodos repetidos, limita profundidad y cantidad de páginas, valida cajas de cuatro coordenadas finitas y rotaciones múltiplos de 90 grados.
- El `/CropBox` efectivo se calcula como intersección con `/MediaBox`; se rechazan cajas sin área visible. `/CropBox` usa `/MediaBox` como valor predeterminado.
- La API exporta el tipo `PdfPageInfo`. Esta etapa valida el árbol y los metadatos geométricos; no interpreta todavía el contenido gráfico de cada página ni declara conformidad PDF/A o PDF/X.

## Streams PDF: filtros y predictores
- `PdfValueParser.parseIndirectObject()` reconoce objetos stream y extrae los bytes usando el valor exacto de `/Length`; admite longitudes directas e indirectas.
- `PdfClassicReader.getStream()` admite streams sin filtro y los filtros `/ASCIIHexDecode`, `/ASCII85Decode`, `/RunLengthDecode`, `/FlateDecode` y `/LZWDecode`, incluidos sus alias abreviados.
- `PdfClassicReader.getRawStream()` entrega el diccionario y los bytes codificados originales sin transformar; permite conservar streams `/DCTDecode` (JPEG), `/JPXDecode` u otros filtros aún no decodificados para procesarlos en una etapa posterior.
- `PdfClassicReader.getImageStream()` identifica y valida XObjects `/Image`, dimensiones, profundidad de bits, máscara y espacio de color; exige máscara de 1 bit sin `/ColorSpace` y aplica por defecto un presupuesto de 100 millones de píxeles para evitar asignaciones desproporcionadas. Devuelve también el stream original, sin decodificar JPEG/JPX.
- `parseJpegFrameInfo()` analiza marcadores JPEG hasta SOF y extrae precisión, dimensiones, componentes, muestreo y tipo baseline/progressive. `PdfClassicReader.getJpegFrameInfo()` lo integra con XObjects `/DCTDecode` y contrasta las dimensiones JPEG con `/Width` y `/Height`.
- `parseJpegScanInfo()` amplía el análisis hasta SOS y extrae tablas de cuantización DQT, tablas Huffman DHT (longitudes canónicas y símbolos), selectores de componentes y parámetros espectrales de la exploración. Valida longitudes, selectores, valores de cuantización y árboles Huffman sobreasignados.
- `buildJpegHuffmanLookup()` genera rangos canónicos de códigos y `decodeJpegHuffmanSymbol()` decodifica símbolos con un lector de bits suministrado. Rechaza tablas inconsistentes, códigos reservados de todos unos y secuencias sin símbolo válido.
- `PdfClassicReader.getJpegScanInfo()` conecta el análisis DQT/DHT/SOS directamente con XObjects `/DCTDecode` y valida nuevamente que las dimensiones coincidan con el diccionario PDF. `PdfClassicReader.getJpegBaselineScan()` conecta el decodificador de una exploración baseline con el stream original del XObject y devuelve los planos de componentes reconstruidos. `getJpegBaselineRgbImage()` añade la composición final y devuelve dimensiones y bytes RGB, exigiendo que el llamador indique explícitamente `gray` o `ycbcr`. La salida RGB completa exige que todos los componentes estén en una sola exploración baseline que termine en EOI; los JPEG de varias exploraciones se rechazan para evitar devolver imágenes parciales.
- `JpegEntropyBitReader` lee bits MSB-first, deshace el byte-stuffing `FF00`, valida el relleno de bits y consume marcadores RSTn con alineación de byte. `parseJpegScanInfo()` también lee el intervalo DRI. `extendJpegMagnitude()` aplica la extensión con signo definida por JPEG. `decodeJpegBaselineBlock()` reconstruye coeficientes cuantizados de un bloque secuencial mediante predictor DC y símbolos AC run/size, incluyendo EOB y ZRL.
- `dequantizeJpegBlock()` multiplica coeficientes por DQT y los reordena de zigzag a matriz natural. `inverseJpegDctBlock()` aplica una IDCT 8×8 separable de referencia, con level shift y saturación para precisión de 8 o 12 bits. `reconstructJpegBaselineBlock()` conecta ambas etapas para producir las 64 muestras espaciales de un bloque. `parseJpegScanInfo()` también informa `entropyDataOffset`, el punto exacto posterior a SOS para iniciar el lector de bits. `parseJpegScansInfo()` recorre secuencias de cabeceras SOS y conserva el estado de tablas DQT/DHT/DRI entre exploraciones, saltando bytes escapados y marcadores RST dentro de la entropía. `prepareJpegBaselineComponent()` resuelve para cada componente su DQT de 8 bits y sus tablas Huffman DC/AC, y rechaza exploraciones progresivas o configuraciones fuera de baseline. También valida categorías DC (0–11) y símbolos AC admitidos en secuencial baseline, incluidos EOB y ZRL, antes de construir las tablas de decodificación. `decodeAndReconstructJpegBaselineBlock()` encadena la lectura Huffman, descuantización e IDCT para entregar 64 muestras espaciales junto con el nuevo predictor DC. `convertJpegYCbCrToRgb()` convierte muestras YCbCr a RGB con rango de 8 o 12 bits y saturación.
- Se pueden encadenar varios filtros y se aplican en el orden declarado por `/Filter`; los parámetros se alinean con `/DecodeParms`.
- `/LZWDecode` implementa lectura de códigos MSB-first, tabla dinámica de hasta 4096 entradas, códigos Clear/EOD, caso especial KwKwK y `/EarlyChange` 0/1. `/FlateDecode` y `/LZWDecode` admiten los predictores PNG (10–15) y TIFF (2, componentes de 1, 2, 4, 8 y 16 bits), incluidos componentes empaquetados y varios canales. Los predictores PNG contemplan Sub, Up, Average, Paeth y selector por fila.
- Los decodificadores comprueban longitudes, terminadores, dimensiones, aritmética segura frente a desbordamientos y límites configurables de salida; las referencias circulares de `/Length` se rechazan.
- Pruebas cubren streams binarios, longitudes indirectas, filtros simples y encadenados, predictores, entradas truncadas, filtros no soportados y límites de salida.
- La reconstrucción JPEG baseline ya dispone de análisis de tablas, decodificación Huffman de bloques, descuantización e IDCT. `calculateJpegMcuLayout()` calcula la geometría MCU y las dimensiones visibles/padded de los planos; `createJpegComponentPlane()` y `writeJpegBlockToPlane()` ensamblan bloques espaciales en planos, recortando bordes; `upsampleJpegComponentPlane()` amplía planos submuestreados por vecino más cercano. `convertJpegYCbCrToRgb()` convierte muestras individuales. `renderJpegRgbImage()` compone planos completos en RGB intercalado para escala de grises o YCbCr, con el modelo de color indicado explícitamente. `decodeJpegBaselineScan()` decodifica una exploración baseline SOS completa, intercalada o de un componente, recorre sus MCU, reinicia predictores y consume marcadores RST según DRI. `PdfClassicReader.getJpegBaselineRgbImage()` reconstruye ahora imágenes baseline con componentes distribuidos en varias exploraciones SOS, exige que todos los componentes estén presentes una sola vez y valida EOI antes de entregar RGB; `renderJpegRgbImage()` compone los planos reconstruidos; también JPX, CCITT y JBIG2. No anunciar el lector como compatible con todos los PDFs.


## Endurecimiento de object streams
- La extracción de objetos comprimidos valida que los números de objeto no se repitan y que los offsets relativos comiencen en cero, sean estrictamente crecientes y permanezcan dentro del área de datos.
- Cada objeto extraído debe consumir exactamente su segmento como un único valor PDF; se rechaza sintaxis residual en vez de aceptarla silenciosamente.
- Se añadieron regresiones para offsets malformados y bytes extra después del objeto comprimido.


## Orden cronológico de revisiones xref
- La cadena incremental `/Prev` debe avanzar estrictamente hacia offsets anteriores del archivo; se rechazan punteros a secciones futuras, además de ciclos y offsets externos.
- En archivos híbridos, `/XRefStm` debe identificar el stream suplementario situado antes de la tabla xref clásica de esa misma revisión; no se aceptan offsets iguales o posteriores.
- Se añadieron pruebas de regresión para ambos punteros fuera de orden. Esta comprobación refuerza la coherencia cronológica, sin afirmar que el lector cubra todas las variantes PDF.

- La cabecera de `/ObjStm` también rechaza identificadores de objeto repetidos; una prueba específica cubre este caso además de offsets no crecientes y sintaxis residual.


## Marcadores EOD obligatorios en filtros ASCII PDF
- Los decodificadores propios /ASCIIHexDecode y /ASCII85Decode ahora exigen sus marcadores de fin de datos ( y ~> respectivamente). Antes podían aceptar silenciosamente streams truncados que terminaban sin EOD.
- Se añadieron pruebas negativas para ambas formas truncadas; los streams válidos y las cadenas de filtros existentes conservan su comportamiento.


## Predictores PNG en xref streams
- Se corrigió la decodificación de xref streams con predictores PNG fijos 10–14: estos formatos no llevan un byte selector al inicio de cada fila; solo el predictor 15 usa selectores por fila.
- Se añadieron fixtures comprimidos para predictor fijo 10 y predictor adaptativo 15. La lectura de offsets y entradas xref se comprueba en ambos casos.


## Parser de mapas PDF /ToUnicode (fase inicial)
- Se añadió `parsePdfToUnicodeCMap`, parser propio y acotado para `begincodespacerange`, `beginbfchar` y `beginbfrange`, incluidas listas explícitas de destinos.
- Decodifica destinos UTF-16BE, incluidos pares sustitutos, y códigos fuente de uno a cuatro bytes. La decodificación respeta los intervalos codespace y elige la secuencia fuente más larga válida.
- Rechaza bloques truncados, hexadecimales malformados, rangos incoherentes, códigos duplicados, destinos UTF-16BE inválidos y excesos de límites de entrada/entradas.
- Es una pieza inicial reutilizable; todavía no conecta automáticamente cada recurso de fuente de una página con su CMap ni sustituye la resolución completa de codificaciones PDF.

- La validación adicional comprueba que cada código asignado pertenece a un intervalo codespace declarado; los comentarios PostScript no interfieren con la detección de bloques.
- Los códigos hexadecimales siguen la regla PDF de completar con cero a la derecha cuando el literal contiene un número impar de dígitos.

## Extracción Unicode automática de texto PDF
- `PdfClassicReader.getPageTextRuns(page)` sigue conservando los bytes originales de cada cadena de texto, y ahora sigue el recurso de fuente activo declarado por `Tf`.
- Cuando la fuente contiene `/ToUnicode`, el lector resuelve el stream indirecto, aplica los filtros PDF admitidos y decodifica cada cadena con el CMap propio. Los resultados incluyen `fontResourceName` y `unicode`; si la fuente no proporciona `/ToUnicode`, no se inventa una codificación Unicode.
- Los CMaps se cachean por número y generación de objeto. La lectura del stream CMap queda limitada a 16 MiB y el parser conserva el límite de un millón de asignaciones.
- Se corrige el carácter de sustitución para códigos dentro del codespace sin asignación: ahora devuelve U+FFFD real, no la secuencia literal de seis caracteres `\\uFFFD`.
- Pruebas nuevas cubren decodificación de dos bytes, caracteres no ASCII, arrays `TJ`, conservación de bytes originales y códigos sin asignación.
- Alcance: no sustituye todavía la interpretación de fuentes sin `/ToUnicode`, los CMaps externos `/UseCMap` ni la decodificación de codificaciones PDF estándar.

## Validación estricta de contadores CMap
- El parser de `/ToUnicode` ahora valida el entero declarado antes de cada bloque `begincodespacerange`, `beginbfchar` y `beginbfrange`.
- Se comprueba que el contador coincide con el número real de rangos, pares o entradas de rango; no se confunde la cantidad de códigos expandidos por un `bfrange` con el número de entradas declaradas.
- Se rechazan contadores ausentes, no representables y discrepancias entre el encabezado y el contenido del bloque.
- Las pruebas cubren discrepancias en los tres tipos de bloque y bloques múltiples con contadores correctos.

- En la revisión de complejidad, se añadió un límite explícito también para la cantidad de rangos codespace.
- La cobertura de códigos y la decodificación se indexan por longitud (1–4 bytes), con intervalos ordenados y búsqueda binaria; se mantiene la selección de la coincidencia más larga y se evita recorrer todos los rangos para cada byte/código.


### CMaps ToUnicode heredados (`/UseCMap`)
- El parser permite componer un CMap local sobre un CMap base, heredando codespaces y asignaciones; las asignaciones locales prevalecen sobre las heredadas.
- El lector resuelve `/UseCMap` cuando el diccionario del stream apunta a otro stream CMap indirecto. Detecta ciclos y limita la cadena a 32 niveles; cada stream conserva el límite de 16 MiB y el parser el límite de un millón de entradas.
- Los CMaps predefinidos referenciados por nombre (por ejemplo, `Identity-*`, `Uni*` y otros recursos CMap externos) todavía no se resuelven. Se rechazan explícitamente en lugar de producir una extracción Unicode parcial o engañosa.
- Se añadieron pruebas de herencia, override local, codespaces heredados y resolución indirecta desde una fuente PDF.


### Extracción de fuentes simples sin `/ToUnicode` (18-12-2026)
- `PdfClassicReader.getPageTextRuns` decodifica el subconjunto ASCII y los glifos extendidos implementados de `StandardEncoding` (también cuando es la codificación predeterminada) y fuentes simples Type1/TrueType/Type3 con `/Encoding /WinAnsiEncoding` o `/MacRomanEncoding` explícitos.
- Se admiten diccionarios `/Encoding` con `/BaseEncoding` WinAnsi/MacRoman y `/Differences`; los nombres de glifo reconocidos se aplican sobre el mapa base, incluidos alfabetos, dígitos, puntuación y un conjunto acotado de glifos frecuentes y nombres `uniXXXX`/`uXXXXX`.
- `/ToUnicode` conserva prioridad. Las fuentes Type0, bytes de StandardEncoding fuera de la tabla implementada, encodings Custom no implementados y nombres de glifo Unicode malformados o desconocidos no reciben una decodificación adivinada; el campo `unicode` queda ausente.
- Pruebas añadidas para WinAnsi, MacRoman, override `/Differences`, subconjunto StandardEncoding, rechazo de glifos desconocidos/malformados y exclusión de fuentes Type0.
- `/Differences` se aplica por valor de byte/código de carácter PDF, no por índice de posición en la cadena Unicode; las pruebas cubren códigos bajos, altos y glifos Unicode suplementarios en secuencias de varios bytes.


## Corrección del parser de cadenas literales (18-12-2026)
- Las cadenas literales PDF normalizan los saltos no escapados CR y CRLF a un único LF, como exige la sintaxis PDF.
- Las continuaciones escapadas CR, CRLF y LF siguen eliminándose sin insertar bytes.
- Pruebas añadidas para CR, CRLF y LF. Commits: `30f1db0`, `91a9807`, `aef44d1`.
- La documentación se registró en `CHANGELOG.md`; la ejecución CI del HEAD de esta tanda todavía no ha completado sus jobs.


## Integridad de cabeceras /ObjStm
- Después de leer los /N pares número/offset, el lector valida todo el espacio restante hasta /First: únicamente admite los seis bytes whitespace definidos por PDF y comentarios completos.
- Se rechaza cualquier token residual en la cabecera, evitando aceptar datos estructurales ambiguos antes del primer objeto comprimido.
- Prueba de regresión añadida para sintaxis inesperada antes del primer objeto.

- La comprobación de la cabecera admite comentarios PDF y los seis bytes whitespace permitidos, con prueba positiva para comentario terminado en CRLF.

## Endurecimiento léxico de objetos indirectos PDF (18-12-2026)

- La cabecera `n g obj` valida ahora whitespace PDF exacto (NUL, TAB, LF, FF, CR y espacio) y rechaza separadores Unicode o tabulador vertical.
- Los terminadores `endobj` y `endstream` requieren un límite de token PDF real; se evita aceptar prefijos de palabras clave seguidos de caracteres que no forman un delimitador válido.
- Se añadieron pruebas negativas para `objx`, `endobjx` y whitespace inválido.
- Commits: `cfe06d1`, `3f85d3d`, `e49736f`, `b92519a`, `c97bd04`, `cd545db`, `e180e9e`.
- La compilación y la matriz CI de esta tanda quedan pendientes de ejecución sobre el HEAD actualizado; no se declara todavía validada.

## Extracción de texto en Form XObjects (18-12-2026)

- La extracción de texto de página sigue `Do` cuando invoca un Form XObject; se interpreta su content stream con recursos locales o heredados.
- Se omiten XObjects de imagen, se preserva el estado de fuente del llamador y el formulario obtiene un estado local.
- Se incorporan límites de profundidad, operaciones y bytes decodificados agregados, además de detección de ciclos.
- Pruebas añadidas en `test/pdf-file-reader.test.js`; CI pendiente para el HEAD final de la tanda.
- Commits: `c7eecdc`, `5bec9e5`, `5da73f9`, `c131196`, `f366ef5`, `857e274`, `fe0c5f2`, `73d3c84`, `37c4ff7`.

## Validación de límites BT/ET en extracción de texto (18-12-2026)

- Se agregó estado de objeto de texto independiente por página/Form XObject.
- Se rechazan BT anidados, ET sin BT, BT sin ET y operadores Tf/Tj/TJ/comillas fuera de un objeto de texto.
- Pruebas de regresión agregadas en `test/pdf-file-reader.test.js`.
- CI de la punta final pendiente.

## Validación adicional de operadores gráficos (18-12-2026)

- `q`/`Q` se validan sin operandos y no se permiten dentro de objetos de texto.
- `Do` se rechaza dentro de `BT`/`ET`.
- Pruebas añadidas en `test/pdf-file-reader.test.js`; CI del HEAD de esta ampliación pendiente.

## Resultado CI de extracción BT/ET (commit f072983, 18-12-2026)

- GitHub Actions completó correctamente la matriz Node 18, 20, 22 y 24.
- Suite JavaScript: 534/534 pruebas aprobadas, 0 fallidas.
- Verificaciones PDF/A con veraPDF y preflight estructural PDF/X-1a/3/4: aprobadas.
- Esta validación corresponde al commit `f072983`; las validaciones adicionales de `q`/`Q`/`Do` introducidas después están pendientes de su propia ejecución CI.


## Validación de fuentes compuestas Type0
- La extracción de texto ahora exige que cada fuente `/Type0` declare `/DescendantFonts` con exactamente una fuente CID descendiente; el subtipo debe ser `/CIDFontType0` o `/CIDFontType2`.
- Se añadieron regresiones para la ausencia del array, arrays vacíos/múltiples y el caso válido de una fuente descendiente.
- La validación de estructura no implica todavía decodificación Unicode completa de CMaps predefinidos `/Identity-*` ni resolución de glifos CID.
- CI de esta corrección pendiente.

- La fuente CID descendiente también debe declarar `/Type /Font`; se rechazan diccionarios que solo imitan el subtipo CID sin el tipo de objeto requerido. Regresión negativa añadida.


## Validación de diccionarios de fuentes CID descendientes
- Las fuentes CID usadas por una fuente Type0 deben declarar `/BaseFont` como nombre PDF no vacío.
- Se exige `/CIDSystemInfo` y se valida su estructura: `/Registry` y `/Ordering` deben resolver a cadenas no vacías; `/Supplement` debe resolver a un entero no negativo.
- Se admiten valores indirectos en `/CIDSystemInfo` y sus campos, de acuerdo con la resolución de objetos del lector.
- Se añadieron regresiones negativas para campos ausentes, cadenas vacías y suplementos fraccionarios/negativos, además de un caso válido con referencias indirectas.
- La comprobación estructural no supone todavía interpretación completa de CMaps de codificación ni extracción de CID a Unicode sin `/ToUnicode`.


## CI de validación CIDSystemInfo (18-12-2026)
- La tanda de validación de `/BaseFont` y `/CIDSystemInfo` pasó la matriz de compilación y pruebas en Node.js 18, 20, 22 y 24.
- Node.js 24 reportó 541 pruebas aprobadas y 0 fallidas.
- La ejecución #2976 completó con éxito veraPDF para PDF/A-1b, PDF/A-2b y PDF/A-3b.
- El preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4 y el contraste Kura completaron correctamente. Kura es una prueba cruzada, no certificación.
- Commit de código y pruebas: `af434b7046575f420f98aa4e4ddde2d88cfd08ab`. El CI generó después la distribución ESM/CommonJS en `83055465a23cd9c2c7957e0981d998d707416aae`.


## Parser propio de CMaps de codificación CID
- Se incorporó `parsePdfCidCMap` para analizar `begincodespacerange`, `begincidchar` y `begincidrange` sin ejecutar PostScript ni depender de motores externos.
- Expande rangos CID con límites de entrada y asignaciones, valida códigos duplicados, longitudes, intervalos, valores CID 0..65535 y pertenencia a codespace.
- El decodificador devuelve CIDs por código fuente y usa CID 0 para códigos válidos sin asignación explícita.
- Se exporta desde la API pública. No resuelve todavía CMaps predefinidos ni `/UseCMap`; el lector Type0 aún no consume este parser automáticamente.

- La pertenencia de códigos a codespaces se indexa por longitud y búsqueda binaria con máximos de prefijo; evita el recorrido lineal de todos los rangos por cada asignación y reduce el riesgo de consumo cuadrático de CPU en CMaps hostiles.

- El tokenizer de CMaps CID reconoce operandos hexadecimales y enteros decimales por separado; se corrigió un fallo detectado por CI que impedía procesar los CID de `cidchar`/`cidrange`.

- Se corrigió la expresión regular del tokenizer CID para reconocer correctamente CR/LF en comentarios y operandos decimales. El commit `9fdf537` contiene la corrección posterior al fallo observado en la ejecución CI #2983; queda pendiente la nueva matriz completa sobre este HEAD.

## Integración de codificación CID en extracción Type0
- El lector ahora decodifica /Identity-H y /Identity-V en códigos CID de 16 bits y publica cidCodes en cada PdfTextRun, sin convertir CID en Unicode por inferencia.
- Las fuentes Type0 con /Encoding como stream CMap se analizan mediante parsePdfCidCMap, con caché por referencia indirecta y límites de 16 MiB / 1.000.000 de asignaciones.
- /ToUnicode continúa decodificando los códigos fuente originales directamente a Unicode; esta relación es distinta de la asignación código→CID.
- Se rechazan expresamente nombres CMap predefinidos no implementados y secuencias de longitud impar en Identity-H/V. No se afirma todavía soporte de orientación/posicionamiento vertical ni de CMaps predefinidos generales.
- Se añadieron regresiones de Identity-H, Identity-V, CMap de codificación en stream combinado con ToUnicode y rechazos explícitos.

## Validación de FontDescriptor para fuentes CID
- Se exige /FontDescriptor con /Type /FontDescriptor, /FontName, /Flags, /FontBBox, /ItalicAngle, /Ascent, /Descent y /StemV válidos.
- Se comprueba la geometría de /FontBBox, finitud de métricas y límites de flags/StemV.
- Se inspeccionan /FontFile, /FontFile2 y /FontFile3 como streams indirectos, se rechazan declaraciones conflictivas y se valida /Subtype en FontFile3.
- Esta validación estructural no equivale a validar completamente las tablas internas de cada formato de fuente ni a garantizar que la fuente incrustada pueda renderizarse.


## Herencia de CMaps de codificación CID mediante /UseCMap (18-12-2026)
- El lector resuelve ahora /UseCMap cuando el diccionario del stream CMap CID apunta a otro stream indirecto.
- La herencia incluye codespaces y asignaciones CID; las asignaciones locales pueden sobrescribir las heredadas, mientras que duplicados dentro del mismo CMap local siguen siendo inválidos.
- La resolución usa caché por referencia indirecta, detecta ciclos y limita la cadena a 32 niveles. Se mantienen los límites de 16 MiB por stream y 1.000.000 de asignaciones.
- Se añadieron pruebas de herencia de códigos, sobrescritura local y rechazo de cadenas circulares.
- Los CMaps predefinidos indicados por nombre siguen sin resolverse; no se inventan asignaciones CID ni Unicode.

- Se reconocen además los CMaps base predefinidos /Identity-H y /Identity-V cuando aparecen como /UseCMap del diccionario de un stream o como operador de contenido `/Identity-H usecmap` / `/Identity-V usecmap`.
- Esta herencia identity asigna cada código de 16 bits al CID del mismo valor. No implica soporte de las métricas ni del posicionamiento vertical de Identity-V.
- Se agregaron pruebas de integración para ambas formas de declarar el CMap base identity.


## Validación de /CIDToGIDMap en fuentes CID (18-12-2026)
- Para /CIDFontType2, se valida /CIDToGIDMap si está presente: admite /Identity directo o indirecto, o una referencia a stream.
- Los streams se decodifican con un límite de 16 MiB y deben contener una cantidad no vacía y par de bytes, conforme a entradas GID de 16 bits.
- Se rechazan nombres desconocidos y el uso de /CIDToGIDMap en /CIDFontType0.
- La comprobación es estructural: el lector aún no aplica este mapa para convertir CID a GID ni renderiza glifos.


## Validación de programas de fuente CID incrustados (18-12-2026)
- Los streams /FontFile2 se decodifican con un límite de 64 MiB y se valida su cabecera SFNT, directorio de tablas, tags únicos y límites de offsets/longitudes. Para SFNT TrueType se exige /head y /maxp con tamaños mínimos.
- Los streams /FontFile3 con /Subtype /OpenType reciben validación SFNT equivalente; se exige una tabla CFF/CFF2 y se valida también su cabecera interna.
- Los streams /FontFile3 /Type1C y /CIDFontType0C validan la cabecera CFF 1.x y solo se aceptan en /CIDFontType0.
- Se rechaza /FontFile en descriptores CID y /FontFile2 en /CIDFontType0.
- Estas comprobaciones detectan estructuras truncadas o incoherentes, pero no sustituyen un parser completo de glifos, charstrings, tablas OpenType ni una prueba de renderizado.


## Modo de validación estricta de fuentes CID
- En modo predeterminado se validan los elementos esenciales de Type0 (/Encoding, /DescendantFonts y tipo/subtipo CID), pero la resolución de /ToUnicode no exige descriptor completo. Esto conserva la extracción de PDFs con mapas Unicode útiles aunque omitan metadatos de fuente.
- La validación estructural completa descrita en esta sección se activa explícitamente con `new PdfClassicReader(pdf, { validateFontStructures: true })`.
- La validación adicional de /FontDescriptor, /CIDToGIDMap y programas incrustados se activa explícitamente con `new PdfClassicReader(pdf, { validateFontStructures: true })`. No debe confundirse con certificación o renderizado de la fuente.


## Endurecimiento del directorio SFNT (18-12-2026)
- `validateSfntFontProgram` exige alineación de 4 bytes para los offsets de tabla y rechaza solapamientos entre regiones de datos no vacías.
- Se mantienen las comprobaciones existentes de tags duplicados, límites de directorio y rangos, además de los requisitos mínimos TrueType y cabeceras CFF/CFF2.
- Se añadieron pruebas para una tabla con offset desalineado y para dos tablas que apuntan a regiones solapadas.
- Cambios publicados en `work/continue-pdf-library`. La ejecución de la matriz CI para este HEAD aún no está disponible: la ejecución anterior sobre `2a8dbf2` quedó en `action_required` sin jobs. No se declara la tanda validada hasta ejecutar las pruebas y la matriz.


## Validación interna CFF/CFF2 (18-12-2026)
- CFF 1.x valida la cadena Name INDEX, Top DICT INDEX, String INDEX y Global Subr INDEX, incluidos contadores, offSize, offsets iniciales, orden estricto y límites de objetos.
- CFF2 valida el Top DICT delimitado por `topDictLength` y Global Subr INDEX con contador de 32 bits.
- Se incorporan fixtures CFF/CFF2 mínimos con estructura INDEX y pruebas negativas para offsets corruptos, índices truncados, Top DICT vacío y longitudes fuera de límites.
- Alcance explícito: no se interpreta todavía todo el lenguaje DICT ni se validan completamente CharStrings, FDArray, FDSelect, subrutinas o renderizado de glifos. No equivale a una validación completa de fuentes OpenType.
- CI de esta tanda pendiente sobre el HEAD que contiene los nuevos tests.

- Se añadió una regresión específica para un Global Subr INDEX CFF2 truncado, y se corrigieron dos fixtures de prueba que inicialmente no representaban correctamente el formato CFF/CFF2.

- La cabecera SFNT también valida `searchRange`, `entrySelector` y `rangeShift` contra `numTables`, y rechaza cantidades de tablas que no caben en los campos normativos.

- Se amplió la inspección SFNT TrueType: orden lexicográfico de etiquetas de tabla, versión y magicNumber de `head`, límites de `unitsPerEm` e `indexToLocFormat`, y versión/longitud/cantidad de glifos de `maxp`. Se añadieron regresiones para tablas fuera de orden, magicNumber, métricas inválidas, versiones desconocidas, `maxp` 1.0 truncada y fuentes sin glifos.


### Verificación pendiente de la tanda SFNT TrueType
- La implementación y los artefactos ESM/CommonJS están publicados en la rama `work/continue-pdf-library`.
- Las ejecuciones PR más recientes fueron canceladas por GitHub sin crear jobs (`check-runs: 0` en el HEAD consultado); por tanto, no hay resultado de CI para los nuevos casos de `/head`, `/maxp` y orden de etiquetas.
- No se afirma que esta tanda esté aprobada. Es necesario que GitHub permita iniciar la verificación del PR para confirmar compilación TypeScript, tests completos y preflight PDF/X.

## Verificación de validación TrueType extendida — 18-12-2026

- La inspección estricta de fuentes TrueType ahora valida cmap formatos 4 y 12, offsets loca/glyf, endpoints y datos de glifos simples, además de referencias, flags, transformaciones y ciclos de glifos compuestos.
- Se añadieron regresiones para límites de grupos Unicode, truncamientos de coordenadas, flags repetidos, referencias cíclicas y combinaciones de flags compuestos no permitidas.
- CI completada correctamente en la revisión de código 4ce1a205316a: matriz Node 18/20/22/24 aprobada; PDF/A-1b, PDF/A-2b y PDF/A-3b con veraPDF aprobado; preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4 aprobado.
- La matriz ejecutó 579 pruebas por entorno en Node 18, Node 20 y Node 22; Node 24 también completó correctamente su job.
- Los artefactos ESM y CommonJS fueron regenerados y publicados posteriormente por el workflow en el commit 145eac1d9802.
- Alcance pendiente: validar más formatos cmap, semántica adicional de glifos y tablas OpenType, checksums SFNT y pruebas con una colección más amplia de fuentes reales. Esta mejora no representa una validación completa de fuentes OpenType.
- El PR #5 permanece abierto y sin fusionar; main no se ha modificado.

## Límites métricos TrueType `/maxp` — 18-12-2026

- Se amplió la validación de `/maxp` versión 1.0: `maxPoints`, `maxContours`, `maxCompositePoints`, `maxCompositeContours`, `maxZones`, `maxComponentElements` y `maxComponentDepth`.
- El lector agrega iterativamente los puntos y contornos de los componentes de glifos compuestos, limita los acumuladores al umbral declarado y detecta profundidades superiores a `maxComponentDepth` sin recursión.
- Se añadieron pruebas para límites agregados de puntos/contornos, número de componentes, zonas, profundidad de anidamiento, bits reservados y cajas delimitadoras invertidas.
- CI de la revisión de código `cf876c8d3761` aprobada: 584 pruebas por entorno en Node 18, 20 y 22; Node 24 también aprobó. Preflight PDF/X-1a, PDF/X-3 y PDF/X-4 y veraPDF para PDF/A-1b, PDF/A-2b y PDF/A-3b aprobados.
- Las distribuciones ESM y CommonJS se regeneraron en el commit `4e9c6efd1bb9`; verificado que ambas incluyen los límites compuestos de `/maxp`.
- El PR #5 sigue abierto, dirigido a `main` y sin fusionar; `main` permanece intacta.


## Endurecimiento de TrueType cmap formato 4 — 18-12-2026

- La inspección de tablas cmap formato 4 ahora exige segmentos estrictamente crecientes y no solapados; antes se toleraban segmentos con el mismo endCode o rangos parcialmente superpuestos.
- Se rechazan segmentos que incluyan unidades sustitutas UTF-16 (U+D800–U+DFFF), que no representan valores escalares Unicode.
- Se valida el segmento terminal obligatorio U+FFFF: startCode/endCode U+FFFF, idDelta 1 e idRangeOffset 0.
- Se añadieron pruebas positivas para múltiples segmentos válidos y regresiones negativas para solapamientos, rangos sustitutos y campos sentinel alterados.
- La modificación está publicada en la rama de desarrollo. La compilación, la suite completa y la matriz CI deben confirmar esta tanda antes de considerarla aprobada.


## Validación de CMaps Unicode y referencias a glifos — 18-12-2026

- La validación de CMap formatos 12 y 13 ahora rechaza rangos que atraviesan el bloque de sustitutos UTF-16 (U+D800–U+DFFF).
- Se comprueba que todos los GID referenciados existan según `maxp.numGlyphs`; para formato 12 se valida el extremo superior del rango secuencial y para formato 13 el GID constante.
- Se ampliaron las pruebas con rangos que cruzan sustitutos, GID fuera de rango y casos válidos de ambos formatos.
- Las pruebas de fixtures ajustan el número de glifos para que la asignación válida del cmap sea consistente.
- Pendiente ejecutar compilación y suite completa en entorno Node; el acceso de edición a GitHub no ejecuta pruebas locales por sí mismo.


## Validación de GID y estructura de CMaps heredados — 18-12-2026

- Se amplió la validación de CMaps TrueType formatos 0, 4, 6 y 10 para comprobar que los GID asignados existan según `maxp.numGlyphs`.
- Formato 4: se recorren los mapeos directos e indirectos, se valida el GID resultante y se impide que `idRangeOffset` apunte dentro de sus propios arrays.
- Formatos 6 y 10: se comprueban los límites Unicode, los rangos que intersectan sustitutos y cada GID del array.
- Se añadieron casos de regresión para GID inexistentes, rangos sustitutos y solapamiento de arrays.
- La ejecución de la suite y la compilación TypeScript continúan pendientes de un entorno Node/CI accesible; no se marcan como verificadas.


## Endurecimiento de CMaps y cabecera SFNT — 18-12-2026

- Se corrigieron dos regresiones detectadas por CI en fixtures de CMap formato 12 y formato 4; el formato 12 vuelve a declarar el número de glifos que hace significativo el caso negativo y el sentinel formato 4 se valida antes de interpretar su mapeo.
- La tabla TrueType `head` ahora valida coherencia de su bounding box, el rango de `fontDirectionHint` y que `glyphDataFormat` sea cero, además de las comprobaciones de versión, magicNumber, unitsPerEm e indexToLocFormat existentes.
- Se añadieron casos de regresión para bounding boxes invertidos y campos `head` inválidos.
- CI ya compila y ejecuta la suite completa; la última ejecución finalizó con dos tests fallidos (585/587), y se publicaron correcciones. La matriz de la revisión más reciente aún debe finalizar antes de declarar la suite verde.


## Ajustes de regresión tras CI — 18-12-2026

- El fixture positivo de CMap formato 12 cubre un rango Unicode amplio (U+0020–U+007E); por ello declara 128 glifos, mientras los casos negativos usan GID 128 para comprobar el límite real.
- El caso de `idRangeOffset` ahora usa un segmento no terminal malformado y conserva intacto el sentinel obligatorio del formato 4.
- Se separaron los diagnósticos de `head`: las métricas de unidades/loca mantienen su error específico, mientras bounding boxes, fontDirectionHint y glyphDataFormat reportan campos /head inválidos.
- La ejecución CI anterior detectó tres fallos de fixtures/expectativas (584/587); se corrigieron y la nueva matriz se encuentra pendiente de resultado.


## Checksums de tablas SFNT — 18-12-2026

- El directorio SFNT ahora conserva el checksum declarado por cada registro y compara el valor con el checksum calculado sobre el contenido real de la tabla, con padding a palabras de 32 bits.
- Para la tabla `head`, el cálculo pone a cero `checkSumAdjustment`, conforme a la regla específica del formato.
- Se añadieron regresiones para corrupción del contenido de tabla, checksum de directorio incorrecto y modificación aislada de `checkSumAdjustment`.
- Se actualizaron los fixtures TrueType, OpenType CFF y CFF2 para producir directorios con checksums válidos; los casos corruptos mantienen mutaciones deliberadas.
- La nueva matriz CI sobre el HEAD actual todavía está pendiente. No se considera aprobada hasta que terminen las cuatro versiones de Node.


## Métricas SFNT horizontales y verticales — 18-12-2026

- Se incorporó validación de los pares `hhea/hmtx` y `vhea/vmtx` cuando aparecen en una fuente TrueType.
- Se comprueba presencia conjunta, versión de cabecera, campos reservados, formato de métricas, cantidad de métricas largas, longitud mínima de la tabla de métricas y coherencia de `advanceWidthMax` con los avances declarados.
- Se añadieron pruebas positivas y negativas con fuentes sintéticas reconstruidas y checksums SFNT recalculados.
- Las métricas se validan solo cuando el par correspondiente está presente para mantener compatibilidad con fixtures mínimos históricos; una fuente que incluya solo una de las dos tablas del par se rechaza.
- CI de la tanda anterior confirmó compilación y tests en Node 18, 20, 22 y 24. Los preflights PDF/X y PDF/A seguían ejecutándose al registrar este estado. La nueva tanda de métricas está pendiente de su propia ejecución CI.

- La misma validación de métricas se aplica también a OpenType CFF/CFF2 cuando esas tablas están presentes; en ese caso se exige `maxp` para conocer el número de glifos y validar `hmtx/vmtx`.
- Se añadieron casos de regresión CFF2 con métricas válidas y con `numberOfHMetrics` fuera de rango.


## Validación de tabla OpenType name — 18-12-2026

- Se valida la tabla `name` en fuentes TrueType y OpenType CFF/CFF2 cuando está presente.
- Se comprueban formatos 0 y 1, límites del directorio de registros, posición de `stringOffset`, límites de cada cadena y codificación UTF-16BE de longitud par para plataformas Unicode y Windows.
- Para formato 1 se comprueban los registros de etiquetas de idioma, sus cadenas UTF-16BE y las referencias `0x8000+` de los registros de nombre.
- Se añadieron fixtures positivos de formato 0/1 y negativos para formatos no admitidos, directorios truncados, almacenamiento inválido, cadenas UTF-16BE impares y referencias de idioma inexistentes.
- CI de la tanda anterior: build y tests aprobados en Node 18/20/22/24. Los preflights PDF/X y PDF/A seguían ejecutándose; la nueva tanda de validación `name` queda pendiente de CI.


## Validación de tabla OpenType OS/2 — 18-12-2026

- Se incorpora validación de versiones 0 a 5 de la tabla `OS/2`, con tamaños mínimos específicos por versión.
- Se comprueban los rangos normativos de `usWeightClass` (1–1000) y `usWidthClass` (1–9), además de la coherencia entre `usFirstCharIndex` y `usLastCharIndex`.
- En versiones 2 y posteriores se rechazan valores negativos de `sxHeight` y `sCapHeight`; en versión 5 se comprueba que los límites ópticos inferior y superior no estén invertidos.
- La batería de pruebas cubre versiones admitidas, versión desconocida, truncamiento y métricas inválidas. La matriz de CI del cambio anterior aprobó Node 18/20/22/24; los preflights PDF/X y PDF/A seguían ejecutándose al comenzar esta tanda. La validación OS/2 queda pendiente de su propia CI.


## Verificación CI de fuentes OpenType — 18-12-2026

La ejecución completa de GitHub Actions sobre el código fuente del commit `879ede62657a378c5097c3ef80e7ff0492bdc52d` finalizó correctamente:

- Compilación TypeScript y 589 pruebas JavaScript: aprobadas en Node 18, 20, 22 y 24.
- Preflight estructural PDF/X-1a, PDF/X-3 y PDF/X-4: aprobado.
- Contraste adicional de los fixtures PDF/X con Kura: aprobado.
- Conformidad PDF/A-1b, PDF/A-2b y PDF/A-3b con veraPDF: aprobada.
- El job Node 24 regeneró y publicó las distribuciones ESM y CommonJS; HEAD de la rama quedó en `aecf0be9b86e9c9b3f272d6d1ddfc301c4e8fbf2`.

Esta verificación incluye las validaciones de las tablas OpenType `name` y `OS/2`. La ejecución se refiere al código del commit indicado; el commit posterior sólo actualizó la distribución generada.


## Validación de tabla OpenType /post
- Se valida la cabecera y las versiones admitidas de `post` (1.0, 2.0, 2.5, 3.0 y 4.0).
- En `post` 2.0 y 2.5, el campo `numGlyphs` se contrasta con `/maxp`; se comprueban límites de índices, nombres personalizados Pascal y offsets. En Apple `post` 4.0, los códigos Unicode se dimensionan con `/maxp`.
- Se añadieron regresiones positivas para las cinco versiones y negativas para versiones desconocidas, truncamientos, discrepancias con `/maxp`, nombres personalizados incompletos, índices inválidos y sustitutos Unicode.
- La ejecución de CI del cambio queda pendiente; no se atribuye todavía cobertura aprobada.


### Corrección de estructura OpenType /post 2.5 y 4.0
- (Interpretación posteriormente corregida; véase la sección «Corrección de especificación OpenType /post 2.5»): Apple `post` 4.0 no almacena contador y su array comienza en el byte 32. `post` 2.5 sí contiene `numGlyphs` en el byte 32 y su array comienza en el byte 34.
- Se corrigieron los fixtures para representar tablas conformes y se añadieron regresiones explícitas que evitan reintroducir un contador inexistente.
- La verificación CI de esta corrección está pendiente.


### Endurecimiento de nombres personalizados OpenType /post 2.0
- Los nombres Pascal personalizados se validan según la especificación OpenType: ASCII limitado a letras, dígitos, punto y guion bajo; longitud de 1 a 63 caracteres.
- Se agregaron regresiones para caracteres prohibidos, nombres vacíos y nombres de más de 63 caracteres.
- La matriz CI de esta ampliación está pendiente.


### Coherencia de GID en cmap formato 14
- La validación de mappings no predeterminados de selectores de variación comprueba ahora que el GID referenciado existe según `/maxp`.
- Se agregó una regresión que usa un GID igual a `numGlyphs` y debe ser rechazado. CI verificada en la revisión 1b78652: 596 pruebas aprobadas en Node 18, 20, 22 y 24; preflight PDF/X y veraPDF PDF/A aprobados.


### Corrección de especificación OpenType /post 2.5
- Corrección de la interpretación anterior: el formato 2.5 sí incluye `uint16 numGlyphs` en el offset 32, seguido por `int8 offset[numGlyphs]` desde el offset 34. Se compara el contador con `/maxp` y se valida el array completo.
- El formato Apple 4.0 no incluye contador embebido; sus códigos siguen comenzando en el offset 32 y se validan usando `/maxp`.
- Se actualizaron fixtures y pruebas para discrepancia de contador y array truncado. CI pendiente.


### Compatibilidad de Apple `post` formato 4
- Se eliminó la interpretación de los códigos de formato 4 como valores escalares Unicode. Apple define estas entradas como códigos de carácter de impresora para fuentes compuestas; se conservan los valores uint16 salvo `0xFFFF`, que indica ausencia de código. Se agregó una prueba de aceptación para `0xD800` como código opaco.


### Validación OpenType `gasp`
- Se valida la tabla TrueType `gasp`: versiones 0/1, número y longitud exactos de rangos, orden estricto de PPEM, flags permitidos por versión y sentinel final `0xFFFF`.
- Añadidas pruebas positivas para ambas versiones y negativas para truncamiento, rangos desordenados, sentinel ausente, flags reservados y versiones inválidas. CI pendiente.

- Afinado el diagnóstico de `gasp`: diferencia cabecera truncada, contador cero, array de rangos truncado y bytes sobrantes.


### Validación OpenType `kern` formato 0
- Se valida la cabecera de versión 0, límites y versiones de subtablas, coverage reservado, longitudes, campos de búsqueda binaria, orden estricto de pares y GID contra `/maxp`.
- Se tolera el sentinel final Apple `0xFFFF/0xFFFF/0` como excepción documentada; no se interpreta la variante Apple de cabecera versión 1 como OpenType versión 0.
- Añadidas pruebas positivas y negativas de pares, GID, búsqueda, longitudes y coverage. CI pendiente.


### Coherencia de `maxSizeOfInstructions`
- Se contrasta el tamaño del programa de instrucciones de cada glifo simple y compuesto con el límite declarado por `/maxp.maxSizeOfInstructions`.
- Añadidas regresiones positivas y negativas para ambas clases de glifo.


### Validación OpenType `hdmx`
- Se valida la tabla TrueType `hdmx`: versión, número de registros, tamaño alineado derivado de `/maxp.numGlyphs`, longitud total, PPEM ordenados, `maxWidth` y padding cero.
- Añadidas pruebas válidas y negativas para tamaños, truncamiento, PPEM, anchos máximos y padding. CI pendiente.


### Verificación integrada — 18-12-2026
- GitHub Actions run `50409672995`, commit de código `1b7865278a8d510339e624fead3aaf8e32ff0849`: resultado global `success`.
- Matriz Node 18/20/22/24: 596 pruebas aprobadas por entorno, cero fallos.
- PDF/X-1a, PDF/X-3 y PDF/X-4: preflight estructural aprobado; Kura aceptó los fixtures positivos y rechazó los negativos.
- PDF/A-1b, PDF/A-2b y PDF/A-3b: fixtures positivos aprobados por veraPDF; los fixtures negativos sin Output Intent fueron rechazados según lo esperado.
- La distribución ESM/CommonJS se regeneró desde la rama y quedó sincronizada en el commit `5a977d6429f0185c518f17cf3e1f08f2228c6468`.
- PR #5 continúa abierto y en borrador; no se ha fusionado ni se ha modificado `main`.
