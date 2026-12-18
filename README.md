## Metadatos de idioma

El idioma del documento se escribe de forma coherente en la entrada `/Lang` del catálogo PDF y, para PDF/A y PDF/X, en `dc:language` de Dublin Core dentro de XMP. El valor predeterminado es `en-US`.

## Seguridad de serialización de streams PDF

El escritor de bajo nivel valida los fragmentos de diccionario de `addStream()` antes de codificarlos como Latin-1, y exige un `Buffer` de datos y una opción de compresión booleana. Los textos Unicode deben codificarse como cadenas PDF Unicode mediante las utilidades correspondientes, no incrustarse directamente en sintaxis de diccionario.

## CLUT ICC de cuatro dimensiones para CMYK

Las CLUT ICC de cuatro entradas se interpolan de forma multilineal sobre sus 16 vértices, preservando interacciones entre canales (por ejemplo C×M×Y×K). La suite incluye una regresión con rejilla anisotrópica 2×3×4×5 y términos cruzados en tres canales de salida; la regresión quedó aprobada en CI #50159849505 con 312/312 pruebas en Node.js 18/20/22/24; veraPDF PDF/A-1b/2b/3b y el preflight estructural/Kura PDF/X-1a/3/4 también terminaron PASS. Esto no sustituye la validación colorimétrica con perfiles de producción ni la certificación independiente callas.

## Escritura segura de cuerpos de objeto PDF

`PdfWriter.set()` y `PdfWriter.add()` reciben texto como sintaxis PDF codificada en Latin-1 o un `Buffer`. Ahora rechazan explícitamente cadenas con unidades UTF-16 fuera de U+00FF, que Node habría truncado silenciosamente al convertirlas a Latin-1. Para texto Unicode de cadenas PDF debe usarse `pdfText()`; para cuerpos binarios, un `Buffer`.



## PDF/A-3: validación de cadenas Unicode en archivos asociados

Los nombres y descripciones de los archivos adjuntos se validan como secuencias Unicode bien formadas antes de serializarlos como cadenas PDF UTF-16BE. Se rechazan sustitutos UTF-16 aislados (altos o bajos), pero se conservan caracteres suplementarios válidos, incluidos emoji. Esto evita generar cadenas PDF con pares sustitutos incompletos en /F, /UF o /Desc.


## Campos de paginación y referencias cruzadas DOCX

La conversión identifica los campos Word `PAGE` y `NUMPAGES` por nombre exacto y cubre los formatos simple (`w:fldSimple`) y complejo (`w:fldChar` / `w:instrText`). En encabezados y pies, ambos campos se resuelven con el número de página y el total del documento. En el cuerpo principal se conserva el resultado almacenado en el DOCX, porque el motor todavía no recalcula esos campos durante la composición final; esta limitación se informa en `warnings` y evita emitir caracteres internos sin resolver. `PAGEREF` y los campos no soportados también conservan su resultado almacenado.

## Validación estricta de segmentos JPEG SOS

El analizador de cabecera valida el contenido de `SOS` antes de permitir la incrustación directa del JPEG: cada componente debe estar declarado en `SOF`, no puede repetirse dentro del scan, los selectores de tablas Huffman deben estar entre 0 y 3 y los parámetros espectrales deben ser coherentes con JPEG secuencial o progresivo. Así, un JPEG malformado no se acepta solo porque el segmento tenga una longitud correcta.

## Validación de integridad del flujo JPEG

Antes de incrustar un JPEG sin recomprimir como `/DCTDecode`, el conversor comprueba que el primer `SOS` está completo y que el flujo de imagen termina en un marcador EOI real. El recorrido respeta bytes escapados `FF00`, marcadores de reinicio y segmentos de tablas/SOS entre scans progresivos; no busca `FF D9` a ciegas dentro de los payloads APP. Así se rechazan JPEG truncados antes de escribir el XObject, incluso cuando no hace falta convertir sus píxeles. La validación no sustituye un decodificador/preflight completo del contenido JPEG.

## Validación estricta de marcadores JPEG

El lector de cabecera rechaza un segundo marcador SOI, bytes de escape `FF00` y marcadores de reinicio `RST0`–`RST7` si aparecen antes del inicio del scan (`SOS`). Estos marcadores solo son válidos en sus posiciones definidas por el flujo JPEG; no se omiten silenciosamente para permitir la incrustación directa del DCT. La validación se ejecuta también cuando el JPEG se conserva sin recomprimir.

## Sobreimpresión CMYK

En documentos CMYK, el texto de negro puro (0/0/0/100) usa sobreimpresión por defecto para reducir halos de registro. Puede desactivarse con `overprintBlackText: false`. Las tintas planas `Separation` y `DeviceN` controlan la sobreimpresión individualmente mediante `overprint: true` en `spotColor()` o `deviceNColor()`; si no se activa, conservan el comportamiento knockout. La opción de texto no fuerza la sobreimpresión de los objetos vectoriales.

## Preflight TAC de JPEG CMYK conservado

Los JPEG CMYK que pueden incrustarse directamente como `/DCTDecode` también se decodifican para medir el TAC por píxel. El PDF conserva los bytes JPEG originales y no recomprime la imagen. Si el decodificador no puede analizar un JPEG, el preflight deja `images[].tac` en `null` y emite una advertencia explícita en lugar de presentar un valor inventado.

## Rendimiento de conversión ICC

La conversión de buffers de píxeles usa una caché directa acotada de 1024 colores para reutilizar conversiones incluso cuando los píxeles iguales no son contiguos. Las colisiones se verifican con la clave completa, por lo que no alteran el resultado; la salida mantiene la misma cuantización de 8 bits que la conversión escalar.

La normalización de `percentStacked` mantiene las categorías cuyo total sea cero en 0 %, sin producir divisiones por cero. Los ejes porcentuales se aplican únicamente a barras/áreas apiladas al 100 %; los gráficos de barras simples conservan su escala numérica normal.

## Gráficos apilados al 100 % en DOCX

Los gráficos de barras y áreas con `c:grouping val="percentStacked"` se normalizan por categoría: los valores positivos suman +100 % y los negativos −100 % por separado. Los ejes del PDF muestran la unidad `%`. No se aplica esta semántica a tipos de gráfico incompatibles.

Los gráficos de área 3D se omiten con una advertencia específica que indica que la profundidad/proyección no está implementada; no se convierten silenciosamente a 2D.

Los gráficos de área 3D (`c:area3DChart`) no se aplanan a gráficos 2D: se mantienen como no soportados con advertencia, ya que la proyección y profundidad no están implementadas.

## Gráficos de áreas en DOCX

Los gráficos `c:areaChart` se convierten a áreas rellenas en PDF, en modalidad estándar, apilada o apilada al 100 %. Se conservan escala común, categorías, leyendas y valores positivos/negativos. `c:area3DChart` se reconoce pero se omite con una advertencia explícita porque la proyección 3D no está implementada.

## Gráficos DOCX: evitar conversiones visualmente engañosas

Los gráficos de dispersión y radar no se convierten a un tipo distinto: se omiten con una advertencia explícita. Los gráficos de área 2D y barras/áreas apiladas al 100 % sí conservan su semántica; los gráficos de área 3D se omiten en lugar de aplanarse a 2D.

## Gráficos de barras horizontales en DOCX

Los gráficos de barras agrupadas o apiladas con `c:barDir val="bar"` conservan su orientación horizontal al convertirse a PDF. El motor dibuja las categorías en el eje vertical y los valores en el horizontal, incluidos valores negativos y series agrupadas/apiladas. Los gráficos de dispersión y radar continúan marcándose como no soportados en lugar de reinterpretarse como líneas.



## Gestión de color ICC: transformaciones identidad y CLUT 4D

Cuando origen y destino de una transformación son la misma instancia de perfil ICC, la conversión conserva exactamente los valores de dispositivo y evita generar una CLUT intermedia. Las transformaciones LUT 4D admiten rejillas asimétricas por canal y utilizan interpolación multilineal completa sobre los 16 vértices de cada celda. Las pruebas incluyen interacciones no lineales entre los cuatro ejes CMYK (por ejemplo, productos C×M×Y×K), no solo respuestas afines independientes.

## DOCX: tolerancia a cachés de gráficos incompletos

Las series OOXML con distinta cantidad de valores se alinean con las categorías disponibles, completando las muestras ausentes con cero. Si los cachés de categorías difieren entre series, se utiliza el más completo. La normalización de gráficos apilados al 100 % escala los valores antes de sumar para evitar desbordamientos con magnitudes finitas grandes.

## BMP V5: espacios de color explícitos

El decodificador acepta `LCS_sRGB`, `LCS_WINDOWS_COLOR_SPACE` (definido por Windows como sRGB) y perfiles ICC `PROFILE_EMBEDDED`. Solo consulta los offsets de perfil cuando el tipo declara un perfil incrustado o enlazado; para los espacios sRGB los ignora según la especificación. Rechaza perfiles enlazados y espacios desconocidos. `LCS_CALIBRATED_RGB` se convierte mediante un perfil ICC matricial/TRC construido desde los endpoints CIEXYZ 2.30 y las gammas 16.16; así evita interpretar silenciosamente esos píxeles como sRGB.

## JPEG: perfiles ICC

Los perfiles ICC fragmentados en segmentos APP2 se reconstruyen por número de secuencia. Si la secuencia está incompleta, duplicada o malformada, el JPEG se rechaza en lugar de convertirse silenciosamente bajo una suposición de perfil de origen.

## BMP V5 e ICC

Las imágenes BMP con `BITMAPV5HEADER` pueden incluir perfiles ICC incrustados. MIConversorPDF extrae esos perfiles y los utiliza como origen en las conversiones gestionadas; los perfiles vinculados a rutas externas se rechazan para mantener la conversión autocontenida y reproducible.

## PNG: perfiles ICC incrustados

Los chunks `iCCP` se validan antes de exponer sus datos: el nombre del perfil debe cumplir los límites del formato y la compresión debe ser zlib válida. Un perfil presente pero dañado se rechaza en lugar de ignorarse y convertir la imagen bajo una suposición de color incorrecta.

## JPEG: límite de memoria del decodificador

El decodificador raster JPEG limita a 180 MiB el pico combinado estimado de coeficientes DCT, planos de muestras IDCT y salida intercalada. El presupuesto se comprueba antes de reservar los arrays, teniendo en cuenta el padding introducido por los factores de muestreo y no solo las dimensiones visibles.


## PNG: presupuesto agregado de memoria del decodificador

El decodificador PNG limita a 128 MiB el pico estimado de memoria simultánea. Antes de concatenar IDAT e inflar el raster calcula los buffers de datos comprimidos, datos descomprimidos, imagen filtrada, pasada temporal Adam7 y salidas de color/alfa. El control se aplica además del límite de 12 millones de píxeles y evita que una imagen RGBA válida por dimensiones desencadene una reserva de memoria excesiva.

## GIF: límites del descriptor de imagen

El decodificador valida que cada cuadro esté contenido dentro del lienzo lógico declarado por el GIF. Los descriptores con desplazamientos o dimensiones que desbordan el lienzo se rechazan en lugar de recortarse silenciosamente.

## GIF: presupuesto de memoria y cuadros entrelazados

El decodificador limita a 96 MiB la memoria estimada de la imagen GIF (lienzo RGB/alfa, índices LZW, datos comprimidos y paleta). Los subbloques comprimidos de imagen tienen un límite previo de 24 MiB, antes de concatenarlos. El recorrido de las cuatro pasadas de entrelazado se realiza en streaming, sin crear un array de posiciones de fila proporcional a la altura del cuadro.

## Texto enriquecido y gestión ICC CMYK

El preflight `doc.report()` incluye `maxVectorTac`, la máxima suma de canales de un único color CMYK vectorial/texto o de tints Separation/DeviceN. En las tintas planas cuenta la cobertura de tinta emitida (tint o suma de tints), no los alternativos CMYK usados solo para previsualización. Avisa por encima de 330 %. Es un control por color individual: no rasteriza la página ni suma objetos geométricamente superpuestos. El TAC de imágenes se informa por separado en `images[].tac`; en imágenes con máscara alfa, las muestras totalmente transparentes (alfa 0) se excluyen porque no se imprimen. Las muestras parcialmente transparentes se contabilizan de forma conservadora y no simulan el aplanado sobre el fondo.

En el modo CMYK con gestión ICC estricta, los colores de fondo de fragmentos de texto, los rellenos de glifos, el falso negrita y las decoraciones de subrayado y tachado se serializan mediante los mismos operadores ICCBased que los vectores. La suite comprueba que los valores de los canales coinciden con la transformación del perfil de salida y que no quedan operadores RGB.

## GIF: extensiones sin copia de memoria

Los subbloques de extensiones GIF que no se necesitan para decodificar el primer cuadro (por ejemplo, comentarios) se recorren directamente sobre el buffer de entrada. Se evita concatenar en memoria payloads que se descartan, manteniendo la detección de bloques truncados y terminadores ausentes.


## PNG: validación de resolución física

El chunk `pHYs` se valida antes de interpretar la resolución: debe tener exactamente nueve bytes y declarar una unidad reconocida (sin unidad o metros). Los metadatos malformados se rechazan tanto en la lectura de información como en la decodificación, en vez de descartarse silenciosamente.

 
## PNG: gestión del espacio sRGB

El chunk `sRGB` se valida (longitud, intent de representación, unicidad y orden), transmite su intent a la transformación ICC (0 perceptual, 1 relative, 2 saturation, 3 absolute) y se convierte en un perfil ICC generado por el proyecto cuando no existe un `iCCP` de mayor prioridad. Si `cICP` o `iCCP` prevalece, el intent `sRGB` inferior no se aplica. Se usa un perfil RGB para imágenes RGB/indexadas y un perfil Gray con curva sRGB para escala de grises. Cuando hay `gAMA` y `cHRM`, se genera un perfil ICC matricial/TRC desde la gamma y las primarias declaradas, con adaptación Bradford al PCS D50; la pareja exacta de valores sRGB usa el perfil sRGB canónico. En escala de grises, `gAMA` genera un perfil Gray. Los metadatos incompletos se conservan como advertencia en el preflight de documentos normales; la conversión CMYK estricta y PDF/X los rechaza en vez de asumir sRGB. El chunk `cICP` tiene la prioridad más alta: se admite rango completo, matriz identidad y transferencias gamma 2.2, gamma 2.8, lineal, BT.709 o sRGB para primarias BT.709/sRGB, Display P3 y BT.2020. Cada transferencia genera su propia curva ICC; las primarias P3/BT.2020 conservan sus cromaticidades y se adaptan a PCS D50. Las combinaciones HDR/PQ, HLG, rango limitado o matrices distintas se rechazan explícitamente hasta implementar sus curvas y mapeo de tonos.


## BMP V5: RGB calibrado

Se admiten los tres modos de color autocontenidos definidos por BITMAPV5HEADER: `LCS_CALIBRATED_RGB` (perfil ICC generado a partir de extremos CIEXYZ 2.30 y gammas por canal 16.16), `LCS_sRGB` y `LCS_WINDOWS_COLOR_SPACE`, además de `PROFILE_EMBEDDED`. Los perfiles enlazados y los códigos de espacio desconocidos siguen rechazándose. En `LCS_CALIBRATED_RGB`, los campos `bV5ProfileData` y `bV5ProfileSize` se ignoran conforme a la especificación.


## BMP V5: intención de representación ICC

`BITMAPV5HEADER.bV5Intent` se interpreta como intención de renderizado ICC: `LCS_GM_BUSINESS` → perceptual, `LCS_GM_GRAPHICS` → saturation, `LCS_GM_IMAGES` → relative y `LCS_GM_ABS_COLORIMETRIC` → absolute. El valor cero deja la elección al documento; otros valores se rechazan. Cuando la imagen se convierte mediante ICC, la intención selecciona la LUT correspondiente. La compensación de punto negro sigue la intención relativa por defecto, salvo que el documento haya configurado explícitamente `blackPointCompensation`.


## GIF: validación estricta del control gráfico

La extensión Graphic Control Extension debe tener a cero sus bits reservados y utilizar uno de los cuatro métodos de disposición definidos (0–3). Se rechazan los valores reservados en lugar de interpretarlos como controles válidos; los cuatro métodos definidos siguen siendo aceptados.


## Límites defensivos del lector PNG

El lector valida CRC y orden de cada chunk y limita a 100.000 los chunks por archivo antes de crear sus entradas internas. Este límite protege tanto la lectura de metadatos (`pngInfo`) como la decodificación completa frente a archivos que multiplican estructuras pequeñas para agotar memoria; no altera los límites de dimensiones ni el presupuesto de memoria de rasterización.


## Intención ICC colorimétrica absoluta

La intención `absolute` usa las LUT relativas A2B1/B2A1 y aplica la conversión entre colorimetría relativa al medio y colorimetría ICC absoluta mediante `mediaWhitePointTag` (`wtpt`). Se escala el PCS XYZ por el punto blanco del perfil de origen y se normaliza por el punto blanco del perfil de destino; `toXyz()` devuelve nCIEXYZ y `fromXyz()` recibe nCIEXYZ cuando se solicita esta intención. La compensación de punto negro se rechaza junto con `absolute`.


## Perfiles ICC Gray: PCS relativo y blanco del medio

La curva `kTRC` convierte el canal Gray al componente acromático del PCS; para PCS XYZ se multiplica por el blanco D50. El tag `wtpt` no sustituye el blanco PCS en la transformación relativa: se utiliza para convertir entre PCS media-relativo e ICC-absoluto. Las rutas `toXyz`/`fromXyz` aplican el mismo ajuste que los perfiles RGB y CMYK.


Los perfiles Gray con PCS Lab usan el L* normalizado como canal acromático y convierten mediante el blanco D50 del PCS; los perfiles Gray con PCS XYZ usan el canal Y. En ambos casos `wtpt` se aplica únicamente al ajuste ICC-absoluto.


## Gráficos DOCX percentStacked

Los gráficos de barras y áreas con agrupación `percentStacked` normalizan los valores por categoría a porcentajes. Los positivos se normalizan respecto de la suma positiva y los negativos respecto de la suma de magnitudes negativas, conservando el signo. Las categorías cuya suma sea cero permanecen en cero. Los tipos de gráfico incompatibles no se convierten silenciosamente a otra semántica y generan una advertencia.


### Perfiles ICC con CLUT de alta resolución

El lector admite rejillas CLUT ICC de 2 a 255 puntos por dimensión, según el formato del perfil. Se conserva un límite agregado de 8 millones de muestras para controlar el uso de memoria y rechazar perfiles excesivos; el límite de 33 puntos sigue aplicándose a las CLUT generadas internamente para las transformaciones muestreadas.


La cobertura de integración incluye perfiles mft1 y mft2 con CLUT unidimensional de 64 puntos, para verificar la lectura de muestras ICC de 8 y 16 bits.


## PDF/A: perfil RGB de salida personalizado

Al generar PDF/A, `colorManagement.rgbProfile` permite seleccionar el perfil RGB de salida. MIConversorPDF transforma a ese espacio los colores vectoriales, las imágenes RGB con perfil ICC y las imágenes RGB sin perfil (asumidas sRGB), además de las conversiones CMYK→RGB gestionadas; el mismo perfil ICC se incrusta en el `OutputIntent` del documento. Si no se especifica, se utiliza sRGB. Para perfiles CMYK de origen se puede indicar además `colorManagement.cmykProfile`. Es recomendable proporcionarlo al convertir colores CMYK vectoriales o alternativos de tintas planas a RGB; si se omite, se conserva una conversión de compatibilidad y `report()` advierte que no es colorimétricamente gestionada. En la salida CMYK, `rgbProfile` conserva su función de perfil RGB de origen. Los colores planos `Separation` y `DeviceN` también convierten sus alternativos CMYK desde ese perfil de origen al RGB de salida; las pruebas inspeccionan los valores de las funciones de tinta serializadas.


## Preflight TAC de imágenes con transparencia

En salida CMYK, `images[].tac` excluye únicamente los píxeles con alfa exactamente 0 cuando el PDF conserva la transparencia mediante una máscara suave. Los píxeles parcialmente transparentes se cuentan conservadoramente con su cobertura CMYK completa: el resultado compuesto depende del fondo y del espacio de mezcla, y el informe no pretende simular un aplanado geométrico. En perfiles que no admiten transparencia, la imagen se aplana primero sobre blanco y el TAC se calcula sobre los píxeles resultantes.




### Validación de tablas LUT ICC mft1

Las tablas de entrada y salida de una LUT `mft1` se comprueban muestra por muestra al decodificar la transformación. La regresión construye una LUT RGB A2B mínima: verifica que una tabla identidad se pueda ejecutar y que una inversión local entre muestras consecutivas se rechace antes de convertir.

### Validación de estructura ICC matrix/TRC

Los perfiles RGB matrix/TRC y GRAY con curva `kTRC` deben incluir también el tag de punto blanco del medio (`wtpt`). El parser rechaza las variantes incompletas; los perfiles RGB basados exclusivamente en LUT no se ven afectados por esta comprobación.

La regresión incluye perfiles GRAY y RGB matrix/TRC mínimos: verifica el rechazo de `wtpt` ausente y la aceptación cuando está presente y es válido. También verifica que `wtpt` no tenga una firma incorrecta, bytes reservados no nulos ni componentes XYZ cero o negativos en ambas familias de perfiles.


### Cobertura de LUT ICC mft2 de 16 bits

La batería incluye una transformación RGB A2B `mft2` sintética con curvas de entrada/salida de 16 bits y CLUT. Comprueba ejecución válida, rechazo de muestras no monótonas, recuentos de muestras inferiores al mínimo y bytes reservados no nulos. La decodificación es diferida: estas condiciones se ejercitan al solicitar la conversión, no únicamente al analizar la cabecera.


### Cobertura de CLUT ICC mAB

Se añadió una fixture RGB A2B `mAB` con CLUT 3D. Las pruebas ejercitan una transformación válida y el rechazo de dimensiones de rejilla no utilizadas, bytes reservados y precisión de muestra fuera de los valores admitidos. La transformación se fuerza mediante `toXyz()` para cubrir la ruta diferida.


### Controles negativos PDF/A con veraPDF

La CI genera, para PDF/A-1b, PDF/A-2b y PDF/A-3b, un fixture positivo y otro negativo sintácticamente intacto. El negativo elimina la entrada `/OutputIntents` del Catalog sin modificar el contenido de página ni la identificación XMP; veraPDF debe rechazarlo con el código de salida de no conformidad (1). Así se comprueba que el job detecta al menos un incumplimiento deliberado y no se limita a aceptar los fixtures positivos.


### Compatibilidad explícita de cabeceras BMP

El decodificador acepta los tamaños de cabecera DIB Windows que implementa de forma explícita: 40 (BITMAPINFOHEADER), 52 (V2), 56 (V3), 108 (V4) y 124 bytes (V5). Rechaza tamaños intermedios o desconocidos en lugar de inferir posiciones de máscaras RGB/alpha que podrían apuntar a bytes de campos distintos o a datos de píxel. Esto evita aceptar silenciosamente imágenes con canales de color mal interpretados.


### Colorimetría BMP V4/V5

Tanto BITMAPV4HEADER (108 bytes) como BITMAPV5HEADER (124 bytes) declaran `LCS_CALIBRATED_RGB` mediante endpoints CIEXYZ 2.30 con signo y gammas 16.16 por canal; ambos se convierten a un perfil ICC RGB para que la gestión de color use la caracterización real de origen. V5 añade el mapeo de intención de renderizado y los offsets de perfil ICC incrustado. En V4 se rechazan los indicadores de perfil enlazado/incrustado porque no existen los campos de offsets de V5.


### Caché de conversiones ICC multicanal

La caché de `ColorTransform.convertBytes()` utiliza un hash únicamente para seleccionar la ranura y compara después la tupla completa de canales antes de reutilizar el resultado. No empaqueta los componentes en un número IEEE-754: esa técnica pierde precisión para colores de más de seis canales y puede confundir dos valores distintos. La prueba de regresión fuerza precisamente una colisión de ese tipo con entradas de siete canales.


### Precisión ICC en alternativos Separation y DeviceN (PDF/A)

En PDF/A, los colores alternativos CMYK de tintas planas (`/Separation`) y colorantes múltiples (`/DeviceN`) se convierten directamente desde el perfil ICC CMYK de origen al perfil RGB de salida. Las funciones de tintas conservan los componentes RGB continuos del transform (limitados al rango [0, 1]) y evitan una cuantización intermedia a 8 bits. Cuando no se configura un perfil CMYK de origen, se mantiene el fallback de compatibilidad y se informa en el preflight como conversión no gestionada.

Para `DeviceN`, la función calculadora PDF combina los colorantes sin sumar canales de forma lineal: los alternativos RGB se tratan como reflectancias multiplicativas y los CMYK como coberturas combinadas (`1 − producto(1 − tinta × alternativo)`). El extremo de tintas al 0 % conserva blanco en RGB y ausencia de tinta en CMYK; cada colorante al 100 % conserva su alternativo individual. Es un modelo determinista de mezcla de alternativos, no una simulación espectral de tintas reales: la fidelidad de impresión sigue dependiendo de los alternativos declarados y de los perfiles ICC usados.


### PNG cICP con rango limitado

Las imágenes PNG que declaran `cICP` con `full_range_flag=0` se interpretan ahora con expansión de niveles de vídeo (16–235 en la escala normalizada de 8 bits) integrada en una curva paramétrica TRC del perfil ICC generado, evitando el error de umbral de las tablas muestreadas. La expansión se aplica antes de la EOTF declarada, tanto para RGB como para escala de grises. El rango completo conserva el comportamiento anterior. Las transferencias HDR PQ/HLG y las matrices YCbCr no se anuncian como soportadas.

### PDF/A-3: límite agregado de archivos asociados

Los archivos incrustados de PDF/A-3 están limitados a 1.000 entradas y a un máximo agregado de 64 MiB de contenido. El tamaño total se comprueba antes de copiar los buffers proporcionados por el llamador, para evitar que varios adjuntos grandes agoten la memoria durante la construcción del documento. Los documentos que superan el límite se rechazan explícitamente; no se truncan ni se omiten archivos.

### DOCX: campos PAGE y NUMPAGES en el cuerpo

Los campos de paginación `PAGE` y `NUMPAGES` del cuerpo principal ya no conservan el valor almacenado en el archivo Word: se resuelven al generar el PDF, usando el índice real de la página y el total final del documento. Se admiten campos simples (`w:fldSimple`) y complejos (`w:fldChar`/`w:instrText`). El ancho del campo se reserva antes del ajuste de líneas y el valor final se dibuja cuando la paginación está completa, para no alterar los saltos de línea al conocer el total.


## Preflight CMYK: TAC conservador

Los valores de cobertura total de tinta (TAC) de imágenes y objetos vectoriales/texto se redondean hacia arriba al porcentaje entero informado. Es una cota conservadora para evitar que el redondeo oculte una superación fraccionaria del límite. El informe mide el máximo por píxel para imágenes y por objeto para vectores/texto; no calcula la acumulación geométrica de objetos superpuestos.


### Gestión de color ICC

El motor ICC admite transformaciones mAB/mBA con PCS Lab de 16 bits. La conversión de a*/b* usa la escala completa de 256 unidades del formato, verificada mediante pruebas numéricas en ambos sentidos (A2B y B2A).


La codificación PCS Lab distingue correctamente las escalas: 255 para Lab de 8 bits y 256 para los componentes a*/b* de Lab v4 de 16 bits, tanto al convertir desde PCS como hacia PCS. Las pruebas de integración mAB/mBA comprueban ambas direcciones.


### Verificación ICC PCS Lab (17/12/2026)

La corrección de PCS Lab v4 de 16 bits para LUT ICC mAB/mBA quedó cubierta por CI #2168: matriz Node.js 18/20/22/24, preflight estructural PDF/X-1a/3/4 y veraPDF PDF/A-1b/2b/3b completados correctamente. Lab 8-bit conserva escala 255; Lab v4 16-bit usa 256 para a*/b*. callas no estuvo disponible, por lo que este resultado no equivale a certificación normativa independiente PDF/X.


### Tintas planas RGB en PDF/A

Las funciones `/Separation` con alternativo RGB usan blanco (`C0=[1 1 1]`) para el tinte cero, porque representa ausencia de tinta; el tinte completo (`C1`) conserva el alternativo ICC. Los alternativos CMYK mantienen `C0=[0 0 0 0]`.


### Validación de tinta plana PDF/A (CI #2173)

La ausencia de tinta en una función `/Separation` con alternativo RGB se serializa como blanco (`C0=[1 1 1]`); el endpoint de cobertura completa sigue usando el alternativo transformado por ICC. La CI #2173 pasó 290/290 pruebas en Node 18/20/22/24, preflight estructural PDF/X-1a/3/4 y veraPDF PDF/A-1b/2b/3b. callas no estuvo disponible, por lo que no se afirma certificación ISO 15930 independiente.


## Serialización PDF: validación Latin-1 sin asignaciones intermedias

- `PdfWriter.set()` y `PdfWriter.addStream()` recorren los caracteres por índice al validar Latin-1, sin construir un array temporal mediante `split("")`.
- Esto evita amplificar el consumo de memoria al serializar fragmentos de diccionario u objetos PDF grandes; se mantiene el rechazo de caracteres fuera de Latin-1.
- Añadida una regresión con un fragmento Latin-1 válido de 512 KiB.
- Validación de CI pendiente.


## Validación del final de JPEG

Antes de incrustar una imagen JPEG como `DCTDecode`, el validador exige un marcador EOI real y que este cierre el flujo. Se rechazan bytes residuales o marcadores adicionales después del final, sin confundir secuencias `FF D9` que aparezcan dentro de segmentos APP. La regresión cubre además stuffing, restart markers y múltiples scans progresivos.


## Encuadre estricto de segmentos JPEG

Los lectores de cabecera JPEG rechazan bytes ajenos entre segmentos y después de SOI, en lugar de saltarlos silenciosamente hasta encontrar el siguiente marcador. Los bytes codificados por entropía dentro de los scans se siguen interpretando con las reglas de stuffing y marcadores JPEG.


### JPEG: datos de entropía y límites de segmentos

El validador distingue los bytes arbitrarios de los scans comprimidos de los marcadores JPEG: admite stuffing `FF00`, marcadores de reinicio y scans progresivos múltiples, pero rechaza bytes ajenos entre segmentos de cabecera y exige que EOI cierre exactamente el archivo.


## Validación estricta de cabeceras BMP

El lector BMP rechaza los dos campos reservados de `BITMAPFILEHEADER` cuando contienen valores distintos de cero, además de validar los campos reservados propios de `BITMAPV5HEADER`. Los controles se aplican antes de decodificar píxeles para evitar aceptar cabeceras que incumplen el formato.


### Integridad de paletas BMP indexadas

En BMP de 1, 4 y 8 bits, el lector comprueba que `biClrImportant` no exceda el número de entradas de color declarado o inferido para la paleta. Se rechazan cabeceras contradictorias antes de leer los índices de píxel; el valor cero conserva su semántica de importancia predeterminada.


## Comparación eficiente de perfiles ICC

Las rutas de conversión de imágenes comparan perfiles ICC mediante `IccProfile.isByteIdenticalTo()`. La comparación sigue siendo exacta byte a byte, pero evita crear copias completas a través del getter defensivo `buf` en cada comprobación. El acceso público `buf` conserva su semántica de copia defensiva.

## Nombres Unicode de tintas planas y DeviceN

Los nombres de colorantes Separation y DeviceN se serializan como nombres PDF mediante escapes #XX por byte UTF-8. Los espacios, delimitadores PDF y caracteres no ASCII no se insertan directamente en la sintaxis del nombre. La suite incluye una prueba de integración con nombres Unicode y caracteres reservados.


## Validación de entradas en transformaciones ICC

`IccProfile.toXyz()` y `IccProfile.fromXyz()` requieren arrays densos con el número exacto de componentes y valores numéricos finitos dentro del dominio correspondiente. Las coordenadas PCS XYZ dispersas, los componentes ausentes, los valores no finitos y los objetos `TypedArray` se rechazan antes de ejecutar las LUT. La suite incluye regresiones positivas y negativas para ambos sentidos de conversión.


Las descripciones ICC v2 (`descType`) se exponen únicamente cuando la cadena cumple ASCII de 7 bits y contiene su terminador NUL dentro del tag; los datos malformados producen una descripción vacía. Los perfiles v4 continúan usando `mluc`.


Las descripciones ICC `mluc` se validan como UTF-16 antes de exponerse: se rechazan pares surrogate aislados o mal emparejados, evitando sustituciones silenciosas durante la decodificación.


La lectura de descripciones ICC `mluc` valida la cabecera, todos los registros de idioma y todas las cadenas UTF-16 antes de exponer una traducción. Un registro válido `en-US` no oculta registros adyacentes malformados.


**Validación geométrica de imágenes:** las dimensiones inferidas, la caja envolvente de imágenes rotadas y la matriz de recorte se comprueban para evitar que valores de entrada finitos produzcan dimensiones o coordenadas infinitas en el PDF.
La validación también cubre el ajuste automático de tamaño y las coordenadas finales de la matriz de colocación, no solo los valores iniciales.


## Geometría finita de imágenes rotadas

Antes de registrar recursos o escribir operadores PDF, la colocación de imágenes rotadas valida también las cuatro esquinas después de aplicar la matriz de rotación. Esto detecta desbordamientos que pueden aparecer aunque las dimensiones, coordenadas originales y centro de rotación sean finitos; los casos rechazados no dejan recursos ni operadores parciales en la página.
