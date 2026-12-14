# MiConversorPDF 2.1

Convierte **documentos Word (.docx)** —con imágenes, cuadros de texto, formas, gráficos y tablas—, texto, CSV, imágenes y descripciones JSON a **PDF, PDF/A (1b, 2b, 3b), PDF CMYK y PDF/X (1a, 3, 4)**,
con **gestión de color por perfil ICC** y soporte para **30 idiomas** (incluidos los de derecha a izquierda y las escrituras índicas).

Está escrito en **TypeScript puro y sin dependencias en tiempo de ejecución** (solo módulos incluidos en Node.js: `fs`, `zlib`, `crypto`, `path`).
Todo el código se escribió desde cero: lector de ZIP/XML/DOCX, escritor PDF, lector y recortador de fuentes TrueType/OpenType (glyf y CFF/.otf/.ttc),
motor tipográfico OpenType (GSUB/GPOS/GDEF), algoritmo bidireccional, motores de *shaping* árabe e índico, diseño de párrafos, decodificadores PNG y JPEG,
y el motor de color ICC.

## Instalación

```bash
npm install      # solo herramientas de desarrollo (TypeScript y tipos de Node)
npm run build    # compila a dist/
npm test         # API, ZIP/CRC/cabeceras, DOCX multipágina, PDF/A-2b, Unicode y CLI
# CI comprobada en Node.js 18, 20, 22 y 24
```
Requiere Node.js 18 o superior con ICU completo (el de nodejs.org lo incluye). Para generar texto debe haber fuentes TrueType/OpenType compatibles instaladas o indicarse explícitamente mediante las opciones de fuentes.

## Uso rápido

```bash
# Word → PDF/A
node dist/cli.js informe.docx -f pdfa-2b --font NotoSans-Regular.ttf --font-bold NotoSans-Bold.ttf -o salida

# Varios idiomas: fuentes de respaldo (ver FUENTES.md)
node dist/cli.js informe.docx -f pdf --font NotoSans-Regular.ttf --fallback "NotoSansArabic-Regular.ttf,NotoSansCJK-Regular.ttc#2@zh"

# Imprenta con gestión de color ICC (FOGRA39), sangrado de 3 mm
node dist/cli.js folleto.docx -f pdfx-4 --icc-cmyk FOGRA39L_coated.icc --condicion FOGRA39 --sangrado 3 --font Fuente.ttf

# Unir varios archivos en un PDF
node dist/cli.js a.docx datos.csv foto.jpg --unir -o todo.pdf --font Fuente.ttf
```
Entradas: `.docx`, `.txt`, `.csv`, `.json` (ver `ejemplos/informe.json`), `.jpg`, `.png`, `.gif` y `.bmp`; también se aceptan carpetas.
Opciones de color: `--intencion perceptual|relative|saturation`, `--sin-bpc`, `--sin-gestion`.

**PDF/X requiere `--icc-cmyk` con un perfil ICC CMYK real de la imprenta.** `--condicion` solo identifica la condición de impresión en el OutputIntent; no sustituye ni genera el perfil ICC. La biblioteca rechaza la creación PDF/X si falta `iccCmyk` o si el archivo no es CMYK.
Opciones de fuentes: `--font`, `--font-bold`, `--font-italic`, `--fuentes`, `--fallback` y `--sin-sistema`. El catálogo del sistema busca fuentes compatibles y sustitutas de métricas conocidas; para escrituras no latinas conviene configurar fuentes de respaldo explícitas. La selección de respaldo considera la escritura contextual del texto. Si ningún archivo de fuente contiene un carácter, la conversión se detiene e informa el carácter y su código Unicode, en lugar de producir silenciosamente un glifo `.notdef`.

| Perfil | Qué produce |
|---|---|
| `pdf` | PDF 1.7 normal (RGB) |
| `cmyk` | PDF 1.6 con colores e imágenes en CMYK |
| `pdfa-1b` / `pdfa-2b` / `pdfa-3b` | PDF/A con fuentes incrustadas, XMP y Output Intent sRGB |
| `pdfx-1a` / `pdfx-3` / `pdfx-4` | PDF/X en CMYK con Output Intent, TrimBox/BleedBox y marcas GTS_PDFX |

Como librería: mira `ejemplos/usar-como-libreria.mjs` (`PdfDocument`, `convertDocx`).

La lectura DOCX permite ajustar los límites defensivos del paquete ZIP sin cambiar las opciones de diseño PDF:

```ts
import { readDocx, convertDocx, appendDocx } from "miconversorpdf";

// readDocx(data, zipOptions)
const model = readDocx(bytes, {
  maxEntrySize: 128 * 1024 * 1024,          // 128 MiB por entrada
  maxTotalUncompressedSize: 256 * 1024 * 1024, // 256 MiB acumulados
  maxEntries: 20_000,
});

// convertDocx(data, documentOptions, zipOptions)
const result = convertDocx(bytes, {}, { maxEntries: 20_000 });

// appendDocx(document, data, zipOptions)
appendDocx(existingPdfDocument, bytes, { maxEntries: 20_000 });
```

Los valores predeterminados son 256 MiB por entrada, 512 MiB acumulados y 100.000 entradas. Los límites deben ser enteros no negativos; ajústalos al tamaño y la confianza de los DOCX que procesa tu aplicación.

El analizador XML también aplica límites defensivos: 256 niveles de anidamiento, 1.000.000 de elementos y 64 Mi unidades UTF-16 de entrada por documento. Se pueden ajustar al llamar a `parseXml(xml, { maxDepth, maxNodes, maxInputLength })`; los tres valores deben ser enteros positivos. El parser rechaza DTD/DOCTYPE, declaraciones de marcado no admitidas y entidades externas.

## Imágenes, cuadros y tablas

**Imágenes** — JPG (baseline y progresivo, RGB / gris / CMYK), PNG (normal, entrelazado, con transparencia y paleta), GIF y BMP.
Las fotos con **perfil ICC incrustado** (Adobe RGB, Display P3, un CMYK de origen…) se convierten desde *su* perfil, no asumiendo sRGB.
Si no hay que cambiar de espacio de color, el JPEG se incrusta tal cual (sin recomprimir). La transparencia se conserva en PDF, PDF/A-2/3 y PDF/X-4,
y se aplana sobre blanco donde el estándar la prohíbe (PDF/A-1, PDF/X-1a, PDF/X-3).

**Cuadros** — cuadros de texto y formas de Word (rectángulo, rectángulo redondeado, elipse, línea) con relleno, borde y texto con formato (también en árabe/hebreo),
y **gráficos** de Word (columnas agrupadas y apiladas, líneas, áreas y circulares), más los gráficos y formas que dibujes por código (`barChart`, `groupedBarChart`,
`lineChart`, `pieChart`, `rect`, `ellipse`, `polygon`, `line`). Se admiten objetos flotantes/anclados y ajuste de texto en los casos implementados por el lector DOCX.

**Tablas** — anchos de columna, celdas combinadas horizontal y verticalmente, **tablas anidadas**, bordes por tabla y por celda (grosor y color), sombreado,
alineación vertical, altura de fila, **formato de primera fila y filas alternas de los estilos de tabla**, bloque inicial contiguo de filas de encabezado repetido en cada página,
tablas de derecha a izquierda, y las que crees por código (`table`) o leas de un CSV. Las filas de texto que superan el espacio disponible continúan en páginas siguientes y repiten el encabezado cuando está activado.

## «CMYK real»: qué significa aquí y cómo comprobarlo

En los perfiles `cmyk` y `pdfx-*`:
- Ningún color queda en RGB: texto, formas, bordes, gráficos e imágenes salen en CMYK (o gris, que es válido en PDF/X).
- Las imágenes y colores RGB pasan por el **perfil ICC de tu imprenta** (intención de renderizado y compensación de punto negro configurables).
  Los CMYK JPEG ya preparados se incrustan sin tocar; si traen otro perfil CMYK distinto del de salida, se convierten de uno a otro.
- Negros y grises neutros del texto y los vectores usan **solo tinta negra (K)**, y el texto negro 100 % K se imprime en **sobreimpresión** (evita desregistros).
- `--verificar` (CLI) o `doc.report()` (código) muestran: operadores de color RGB/CMYK/gris, cada imagen con su perfil, **resolución efectiva (ppp)**,
  **tinta total máxima** y las fuentes incrustadas, con avisos (resolución baja, RGB residual, tinta total > 330 %).

```bash
node dist/cli.js folleto.docx -f pdfx-4 --icc-cmyk FOGRA39L_coated.icc --condicion FOGRA39 --verificar --font Fuente.ttf
```
Esto se comprobó con una auditoría independiente (`qpdf` + `pdfimages`) sobre los 7 perfiles: 0 operadores RGB y 0 imágenes RGB en `cmyk` y `pdfx-*`.
La conformidad formal de PDF/A y PDF/X sigue requiriendo validación con herramientas especializadas; véase «Antes de comercializar».

## Qué convierte de Word (resto)

Estilos con herencia, negrita/cursiva/subrayado/tachado/color/tamaño/superíndice/subíndice/mayúsculas, alineación y justificado, sangrías (incluida francesa),
interlineado (múltiple, exacto, mínimo), espaciado entre párrafos (y contextual), listas con viñetas y numeradas, tabulaciones, saltos de página y de sección
con **tamaño y orientación propios**, encabezados y pies propios de cada sección (variantes predeterminada, primera página `first` y página par `even`, con herencia independiente de referencias omitidas y advertencias ante relaciones OOXML rotas o partes ausentes) y campos **PAGE / NUMPAGES**, párrafos de derecha a izquierda (con la regla de Word por la que «izquierda» = «inicio»),
idioma por fragmento y título/autor. El lector aplica `w:pgSz/@w:orient` y normaliza dimensiones incoherentes; se comprueban ambas orientaciones con un DOCX de regresión.

**No convierte (se avisa por consola):** SmartArt y objetos incrustados, efectos de forma (sombras, degradados), imágenes EMF/WMF/SVG/TIFF/WebP, notas al pie,
encabezados distintos para primera página o páginas pares solo cuando el DOCX activa `w:titlePg` o `w:evenAndOddHeaders`, respectivamente; las variantes explícitamente referenciadas se respetan incluso cuando el archivo está vacío (no se sustituye por el encabezado/pie predeterminado); enlaces pulsables, control de cambios (se muestra el texto vigente), campos distintos de PAGE/NUMPAGES.
Los gráficos de barras horizontales se dibujan con columnas; no se dibujan títulos de ejes ni etiquetas de datos. Las anchuras explícitas `w:col` de las columnas DOCX se interpretan proporcionalmente cuando `w:equalWidth=0` (o sus variantes `false/off`); si está activado o ausente, las columnas se reparten uniformemente conforme a OOXML. El indicador `w:sep` dibuja separadores verticales entre columnas. Las anchuras incompletas/no positivas y los espacios negativos o no numéricos se sustituyen por valores seguros y generan advertencias. Se validan los cinco tipos OOXML de salto de sección (`nextPage`, `nextColumn`, `continuous`, `evenPage`, `oddPage`); un valor desconocido genera advertencia y usa `nextPage`. Los saltos de sección DOCX `nextColumn` avanzan a la columna siguiente sin reiniciar el flujo cuando la distribución se mantiene; si no queda columna disponible, el flujo continúa en una página nueva. Si el salto `nextColumn` cambia geometría o configuración de columnas, se inicia una página nueva con advertencia, ya que no es seguro mezclar ambas distribuciones en columnas ya ocupadas. El equilibrado automático de columnas en secciones continuas aún tiene limitaciones. Si una sección declarada `continuous` cambia tamaño de página, márgenes o posición de encabezado/pie, se inicia una página nueva con la geometría correcta y se añade una advertencia; no se simula una página con geometría mezclada.

## Idiomas (30)

Inglés, chino, español, francés, alemán, ruso, japonés, portugués, italiano, árabe, coreano, neerlandés, hindi, bengalí, urdu, turco, polaco, sueco, persa,
indonesio, vietnamita, griego, hebreo, ucraniano, rumano, checo, tailandés, danés, noruego y tamil.

Lo que se verificó, comparando con HarfBuzz (el motor de referencia usado por navegadores y LibreOffice):

| Escritura | Resultado de la comparación |
|---|---|
| Latina (con *kerning* y ligaduras), griega, cirílica, vietnamita | Anchos idénticos en las 5 muestras |
| Árabe, persa, urdu (unión de letras, vocales, lam-alef) | Anchos idénticos en las 4 muestras (con DejaVu Sans) |
| Hebreo (con puntos vocálicos) | Idéntico |
| Devanágari (hindi) | 29 de 29 palabras idénticas |
| Tamil | 19 de 19 palabras idénticas |
| Bengalí | 18 de 22 (3 con 7 milésimas de em de diferencia y 1 secuencia con ZWJ distinta) |
| Tailandés, chino, japonés, coreano | Verificados **visualmente** (no contra HarfBuzz) |

Decodificadores de imagen: JPEG (baseline y progresivo), PNG, GIF y BMP coinciden con Pillow (diferencia máxima 0 en PNG/GIF/BMP; ≤ 3 sobre 255 en JPEG).

El texto de los PDF se puede copiar y buscar en los 30 idiomas (se comprueba mediante `pdftotext`). La suite de integración de CI cubre la API, PDF/A-2b, DOCX, 30 idiomas y las entradas de ejemplo; además, valida estructura con `qpdf --check`, número de páginas con `pdfinfo` y extracción Unicode con `pdftotext`. La prueba multilingüe usa fuentes Noto instaladas por el entorno de CI y configuradas como respaldos explícitos.

## Antes de comercializar

1. Cambia el nombre: `src/config.ts` (`PRODUCER`), `package.json` y `LICENSE.txt` (es una plantilla; tú decides las condiciones).
2. **Fuentes y perfiles ICC no incluidos**: cada uno tiene su licencia (ver `FUENTES.md`). El programa rechaza fuentes con `fsType` que prohíba incrustar.
3. **No está certificado.** La CI valida un fixture PDF/A-2b con veraPDF (1 documento conforme, 0 no conformes) y usa `qpdf`, Poppler, `pdf-lib`, LittleCMS y HarfBuzz para otras comprobaciones. Esto no demuestra conformidad de todos los documentos generados ni certifica la biblioteca. PDF/X sigue pendiente de preflight externo con **Acrobat Preflight o callas pdfToolbox**. veraPDF no ofrece perfiles de validación PDF/X; sus perfiles integrados cubren PDF/A y PDF/UA.

## Limitaciones conocidas

- **Alturas de filas DOCX.** `w:trHeight` ignora `w:val` cuando `w:hRule` es `auto` o se omite; `atLeast` conserva la altura mínima declarada. `exact` se interpreta como mínimo conservador, no como recorte fijo, para no perder texto cuando el contenido supera la altura indicada. `w:tblHeader` y `w:cantSplit` respetan los valores OOXML on/off (`0`, `false`, `off` y `none` desactivan la propiedad).
- **Paginación de tablas DOCX.** Las filas extensas compuestas por párrafos de texto se fragmentan entre páginas al final de las líneas de cada celda de forma independiente, incluso cuando las columnas usan tamaños de fuente o interlineados distintos; la altura de cada fragmento se adapta a la celda que más contenido conserva en ese tramo. También se comprueba una fila larga con dos celdas desiguales (350 y 520 marcadores) construida a partir de un DOCX real, además de una cadena `w:vMerge` que continúa en dos filas posteriores, con 480 marcadores en la primera continuación. Las tablas anidadas pueden aportar filas completas al flujo de fragmentación de la celda exterior y las filas anidadas largas compuestas por párrafos pueden subdividirse por líneas. Los cuadros de texto rectangulares sencillos con contenido de flujo también pueden fragmentarse dentro de tablas: se conservan el relleno, los laterales y los bordes superior/inferior de cada fragmento. Una regresión de integración comprueba 1.000 marcadores dentro de un cuadro anidado, la fila posterior y la celda vecina exterior sin pérdidas ni duplicaciones. Elipses, conectores, cuadros con relleno de imagen, imágenes y gráficos siguen siendo indivisibles; una línea individual que no cabe o una altura mínima explícita incompatible provoca un error en vez de recortar contenido. La matriz CI `49215759871` pasó en Node.js 18, 20, 22 y 24; veraPDF también pasó en Node.js 24.
- **Fuentes probadas.** Las pruebas se hicieron con DejaVu Sans, FreeSans, FreeSerif, Loma y Noto Sans CJK. Las fuentes Noto de árabe, devanágari, bengalí, tamil y
  tailandés **no estaban disponibles** en el entorno original: su cobertura debe probarse con archivos de fuente concretos. Las escrituras índicas requieren fuentes con etiquetas OpenType modernas
  (`dev2`, `bng2`, `tml2`); las fuentes antiguas (solo `deva`, `beng`, `taml`) no se soportan. Urdu en estilo **Nastaliq** y el posicionamiento cursivo árabe (GPOS tipo 3) no están implementados.
- **Gestión de color.** Conversión RGB↔CMYK con perfiles ICC (tablas LUT y matrices), interpolación tetraédrica y compensación de punto negro. Difiere de LittleCMS
  en ~1 nivel de media (sobre 255) y hasta ~30 en colores fuera de gamut (se verificó con sRGB y con un perfil tipo Adobe RGB de origen). **No limita la tinta total**: solo la informa.
  No hay *trapping* ni se conservan degradados vectoriales de Word.
- **Tamaño de archivo con CJK.** Las fuentes OpenType/CFF (Noto CJK) no se recortan de verdad: se vacían los glifos no usados, lo que comprime muy bien pero deja ~1 MB por fuente.
  Con fuentes TrueType (.ttf) el recorte es completo.
- Solo PDF/A nivel **B**. No hay justificado con kashida (árabe), guionización, texto vertical, ni emojis en color. El corte de línea sigue reglas básicas de Unicode
  (prohibición de empezar con signos de cierre / terminar con signos de apertura).


La API `PdfDocument.setColumns(n, gap, widths?)` valida la geometría completa antes de cambiar el estado del documento; las configuraciones con separaciones o sumas de proporciones fuera del rango numérico se rechazan sin alterar los márgenes.


El lector DOCX valida `w:cols/@w:num` como entero positivo seguro; valores fraccionarios, cero, negativos o fuera del rango entero seguro se descartan y generan una advertencia, evitando errores tardíos en el motor PDF.

El atributo `w:equalWidth` se valida contra los valores booleanos OOXML admitidos; ante un valor desconocido se conserva el reparto uniforme y se emite una advertencia.


El atributo `w:cols/@w:num` se valida además como entero decimal OOXML estricto: no se aceptan literales que JavaScript pueda convertir a número pero que no sean enteros decimales (`2.0`, `2e0`, `0x2`). Los valores inválidos se descartan con advertencia.


En la lectura de columnas DOCX, `w:cols/@w:num`, `w:cols/@w:space` y `w:col/@w:w` se validan con sintaxis de entero decimal OOXML antes de convertir twips a puntos. No se aceptan fracciones, notación exponencial ni literales hexadecimales; los valores inválidos generan advertencias y se aplica una distribución segura de columnas.


En los cambios de sección continua, el motor conserva la altura final de cada columna y comienza la sección siguiente debajo de la columna más profunda. Al iniciar una sección de página nueva, restaura los márgenes completos para evitar heredar el ancho reducido de la última columna.


## Compatibilidad ESM, CommonJS y TypeScript

El paquete publica entradas condicionales para ambos sistemas de módulos:

```js
// ESM
import { PdfDocument, convertDocx } from "mi-conversor-pdf";
```

```js
// CommonJS
const { PdfDocument, convertDocx } = require("mi-conversor-pdf");
```

La compilación genera ESM y declaraciones `.d.ts` en `dist/`, además de CommonJS y declaraciones `.d.cts` en `dist/cjs/`. El campo `exports` selecciona el formato y los tipos adecuados para `import` o `require`. Consulta [API-COMPATIBILIDAD.md](API-COMPATIBILIDAD.md).

`npm run build` compila ambos formatos. `npm test` incluye una prueba de interoperabilidad que importa el paquete mediante su propio nombre y comprueba los dos puntos de entrada. Validación CI completada correctamente en Node.js 18, 20, 22 y 24. La fixture PDF/A-2b también superó veraPDF 1.30.2. Esta validación acredita la fixture y los casos de regresión ejecutados; no implica que cualquier DOCX o PDF arbitrario sea automáticamente conforme.


### Secciones DOCX nextColumn y encabezados/pies

Los encabezados y pies se aplican por página física. Cuando una sección `nextColumn` comienza en otra columna de una página ya iniciada, la cabecera de esa página permanece asociada a la sección que la inició; la nueva sección pasa a controlar las páginas físicas posteriores. Si el salto de columna necesita crear una página, la nueva cabecera se aplica desde esa página.

La cobertura de `nextColumn` también comprueba el caso límite en que la sección empieza desde la última columna disponible: el salto crea una página y el encabezado de la nueva sección debe aparecer desde esa misma página, sin generar una página adicional.


La cobertura de secciones `continuous` comprueba además que la página física en la que comienza la sección conserva encabezado y pie de la sección que la inició, mientras que las páginas posteriores adoptan las variantes de la sección continua.


Las secciones `continuous` que comienzan inmediatamente después de un salto de página explícito aplican sus encabezados y pies desde esa misma página nueva. La detección distingue el inicio de una página física del inicio de una columna posterior.


### Secciones continuas y cambios de columnas

La integración también cubre una transición de tres columnas a una: las columnas intermedia y derecha tienen profundidades distintas y se comprueba mediante coordenadas bbox que la sección siguiente comienza debajo del contenido más profundo. Esta prueba complementa las transiciones de dos columnas a una y de una a dos.


Las secciones DOCX `continuous` pueden cambiar entre una y varias columnas en la misma página. Al cambiar la distribución, el motor cierra los separadores anteriores y comienza el nuevo flujo debajo de la columna más profunda de la sección previa para evitar solapamientos. La cobertura de integración comprueba transiciones de dos columnas a una y de una a dos con coordenadas extraídas del PDF; no implica equivalencia completa con la composición de Word para todas las combinaciones de saltos y objetos flotantes.


**Saltos de sección sobre páginas vacías:** cuando un salto de página explícito deja preparada una página vacía y a continuación comienza una sección con nueva geometría, el motor reutiliza esa página en lugar de insertar otra página en blanco. La regresión comprueba el recuento y las dimensiones físicas de la página resultante.


**Reutilización controlada de páginas vacías:** una sección puede reutilizar una página vacía pendiente mediante `reuseEmptyPage`. El conversor DOCX solo activa esta opción cuando el límite de sección sigue inmediatamente a un salto explícito `pageBreak`; los rellenos de paridad `oddPage/evenPage` se conservan y no se absorben accidentalmente.


La fixture de transición de tres columnas limita deliberadamente el texto de cada columna para que las tres permanezcan en la misma página; la profundidad desigual se conserva para comprobar la coordenada del flujo posterior, sin confundir la prueba de geometría con un desbordamiento legítimo de página. Los centinelas de la columna derecha usan el prefijo `R3` de forma consistente entre el texto generado, la verificación de extracción y la comparación bbox.


En columnas estrechas, las etiquetas de regresión usan tokens cortos para que el ancho de una palabra no exceda la columna; así se prueba el flujo de texto y no un caso artificial de palabra indivisible más ancha que su caja.


En tablas DOCX que se distribuyen dentro de secciones multicolumna, la paginación de filas y fragmentos avanza a la siguiente columna disponible antes de abrir una página nueva. Las cabeceras repetibles se vuelven a dibujar en la columna de continuación. La regresión comprueba una fila `w:cantSplit` que no cabe en el espacio restante de la primera columna y debe pasar completa a la segunda columna de la misma página. La fixture usa una página de 520 pt de ancho para que la tabla de 200 pt y sus centinelas quepan dentro del ancho real de una columna; la prueba no debe confundir desbordamiento horizontal con paginación. También verifica mediante coordenadas bbox que la fila realmente se dibuja en la segunda columna y que la cabecera repetible aparece en ambas.


### Validación XML de paquetes DOCX

El lector valida los caracteres literales de todo el XML OOXML, también dentro de comentarios, instrucciones de procesamiento y CDATA. Rechaza entidades desconocidas, referencias numéricas inválidas y la secuencia de cierre CDATA cuando aparece en texto normal; no elimina silenciosamente caracteres de control que podrían alterar el contenido del documento.


El analizador XML aplica la normalización de finales de línea de XML 1.0 (CRLF/CR a LF) y la normalización de espacios literales en atributos antes de expandir referencias de caracteres. Las referencias numéricas de tabulador o retorno de carro conservan su valor.
