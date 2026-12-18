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
```
Requiere Node.js 18 o superior con ICU completo (el de nodejs.org lo incluye).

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
Entradas: `.docx` `.txt` `.csv` `.json` (ver `ejemplos/informe.json`) `.jpg` `.png`, o carpetas.
Opciones de color: `--intencion perceptual|relative|saturation`, `--sin-bpc`, `--sin-gestion`.

| Perfil | Qué produce |
|---|---|
| `pdf` | PDF 1.7 normal (RGB) |
| `cmyk` | PDF 1.6 con colores e imágenes en CMYK |
| `pdfa-1b` / `pdfa-2b` / `pdfa-3b` | PDF/A con fuentes incrustadas, XMP y Output Intent sRGB |
| `pdfx-1a` / `pdfx-3` / `pdfx-4` | PDF/X en CMYK con Output Intent, TrimBox/BleedBox y marcas GTS_PDFX |

Como librería: mira `ejemplos/usar-como-libreria.mjs` (`PdfDocument`, `convertDocx`).

## Imágenes, cuadros y tablas

**Imágenes** — JPG (baseline y progresivo, RGB / gris / CMYK), PNG (normal, entrelazado, con transparencia y paleta), GIF y BMP.
Las fotos con **perfil ICC incrustado** (Adobe RGB, Display P3, un CMYK de origen…) se convierten desde *su* perfil, no asumiendo sRGB.
Si no hay que cambiar de espacio de color, el JPEG se incrusta tal cual (sin recomprimir). La transparencia se conserva en PDF, PDF/A-2/3 y PDF/X-4,
y se aplana sobre blanco donde el estándar la prohíbe (PDF/A-1, PDF/X-1a, PDF/X-3).

**Cuadros** — cuadros de texto y formas de Word (rectángulo, rectángulo redondeado, elipse, línea) con relleno, borde y texto con formato (también en árabe/hebreo),
y **gráficos** de Word (columnas agrupadas y apiladas, líneas, áreas y circulares), más los gráficos y formas que dibujes por código (`barChart`, `groupedBarChart`,
`lineChart`, `pieChart`, `rect`, `ellipse`, `polygon`, `line`).

**Tablas** — anchos de columna, celdas combinadas horizontal y verticalmente, **tablas anidadas**, bordes por tabla y por celda (grosor y color), sombreado,
alineación vertical, altura de fila, **formato de primera fila y filas alternas de los estilos de tabla**, fila de encabezado repetida en cada página,
tablas de derecha a izquierda, y las que crees por código (`table`) o leas de un CSV.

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

## Qué convierte de Word (resto)

Estilos con herencia, negrita/cursiva/subrayado/tachado/color/tamaño/superíndice/subíndice/mayúsculas, alineación y justificado, sangrías (incluida francesa),
interlineado (múltiple, exacto, mínimo), espaciado entre párrafos (y contextual), listas con viñetas y numeradas, tabulaciones, saltos de página y de sección
con **tamaño y orientación propios**, encabezados y pies con **PAGE / NUMPAGES**, párrafos de derecha a izquierda (con la regla de Word por la que «izquierda» = «inicio»),
idioma por fragmento y título/autor.

**No convierte (se avisa por consola):** SmartArt y objetos incrustados, efectos de forma (sombras, degradados), imágenes EMF/WMF/SVG/TIFF/WebP, notas al pie, columnas,
imágenes y cuadros flotantes con ajuste de texto (se colocan en línea), encabezados distintos para primera página o páginas pares, enlaces pulsables,
control de cambios (se muestra el texto vigente), campos distintos de PAGE/NUMPAGES. Los gráficos de barras horizontales se dibujan con columnas; no se dibujan
títulos de ejes ni etiquetas de datos.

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

El texto de los PDF se puede copiar y buscar en los 30 idiomas (se comprobó con `pdftotext`).

## Antes de comercializar

1. Cambia el nombre: `src/config.ts` (`PRODUCER`), `package.json` y `LICENSE.txt` (es una plantilla; tú decides las condiciones).
2. **Fuentes y perfiles ICC no incluidos**: cada uno tiene su licencia (ver `FUENTES.md`). El programa rechaza fuentes con `fsType` que prohíba incrustar.
3. **No está certificado.** Se verificó con `qpdf`, Poppler, `pdf-lib`, LittleCMS y HarfBuzz, **no** con un validador oficial. Antes de anunciarlo como
   "PDF/A" o "PDF/X" validado, pruébalo con **veraPDF** (PDF/A). Para PDF/X, usa el preflight estructural propio y el contraste Kura incluidos en este repositorio; son controles técnicos y no una certificación independiente oficial ISO 15930.

## Limitaciones conocidas

- **Fuentes probadas.** Las pruebas se hicieron con DejaVu Sans, FreeSans, FreeSerif, Loma y Noto Sans CJK. Las fuentes Noto de árabe, devanágari, bengalí, tamil y
  tailandés **no estaban disponibles** en mi entorno: deberían funcionar, pero pruébalas. Las escrituras índicas requieren fuentes con etiquetas OpenType modernas
  (`dev2`, `bng2`, `tml2`); las fuentes antiguas (solo `deva`, `beng`, `taml`) no se soportan. Urdu en estilo **Nastaliq** y el posicionamiento cursivo árabe (GPOS tipo 3) no están implementados.
- **Gestión de color.** Conversión RGB↔CMYK con perfiles ICC (tablas LUT y matrices), interpolación tetraédrica y compensación de punto negro. Difiere de LittleCMS
  en ~1 nivel de media (sobre 255) y hasta ~30 en colores fuera de gamut (se verificó con sRGB y con un perfil tipo Adobe RGB de origen). **No limita la tinta total**: solo la informa.
  No hay *trapping* ni se conservan degradados vectoriales de Word.
- **Tamaño de archivo con CJK.** Las fuentes OpenType/CFF (Noto CJK) no se recortan de verdad: se vacían los glifos no usados, lo que comprime muy bien pero deja ~1 MB por fuente.
  Con fuentes TrueType (.ttf) el recorte es completo.
- Solo PDF/A nivel **B**. No hay justificado con kashida (árabe), guionización, texto vertical, ni emojis en color. El corte de línea sigue reglas básicas de Unicode
  (prohibición de empezar con signos de cierre / terminar con signos de apertura).

## Lectura de mapas de fuentes PDF /ToUnicode

La API exporta `parsePdfToUnicodeCMap(input, options?)` desde el paquete. Analiza los bloques CMap `begincodespacerange`, `beginbfchar` y `beginbfrange` (incluidas listas de destinos) y devuelve un objeto con `mappings`, `codeSpaceRanges` y `decode(Buffer)`.

```js
import { parsePdfToUnicodeCMap } from "mi-conversor-pdf";

const cmap = parsePdfToUnicodeCMap(cmapStreamBytes);
const unicodeText = cmap.decode(Buffer.from([0x01, 0x02]));
```

El parser admite códigos fuente de uno a cuatro bytes, destinos UTF-16BE y pares sustitutos, y aplica límites configurables `maxInputBytes` (16 MiB por defecto) y `maxEntries` (1.000.000 por defecto). Los códigos sin asignación explícita dentro del codespace se representan con U+FFFD; códigos fuera de los intervalos declarados se rechazan.

**Alcance actual:** el lector resuelve `/ToUnicode` desde los recursos de fuente de cada página y compone cadenas `/UseCMap` basadas en referencias indirectas a streams, con límites y detección de ciclos. Los CMaps predefinidos referenciados por nombre todavía no se resuelven.

## Extracción de texto Unicode desde PDF

El lector PDF propio conserva los bytes originales de cada cadena de texto y devuelve su interpretación Unicode cuando puede decodificarla con `/ToUnicode` o con una codificación compatible de fuente simple:

```js
import { readFileSync } from "node:fs";
import { PdfClassicReader } from "mi-conversor-pdf";

const pdf = readFileSync("documento.pdf").toString("latin1");
const reader = new PdfClassicReader(pdf);
const pages = reader.getPages();
const runs = reader.getPageTextRuns(pages[0]);

for (const run of runs) {
  console.log(run.unicode ?? "(sin decodificación Unicode compatible)", run.bytes);
}
```

La API interpreta mapas `/ToUnicode` con codespace ranges, `bfchar` y `bfrange`, también cuando el stream usa filtros admitidos; admite herencia `/UseCMap` entre streams indirectos. Para fuentes compuestas `/Type0`, valida `/Encoding`; cuando `/DescendantFonts` está presente, exige una única fuente descendiente `/CIDFontType0` o `/CIDFontType2`, y decodifica los códigos fuente mediante `/ToUnicode` (incluido `/Identity-H`); no infiere Unicode a partir de CID o glifos cuando falta el mapa. Para fuentes simples sin `/ToUnicode`, decodifica StandardEncoding (subconjunto implementado), WinAnsiEncoding y MacRomanEncoding, además de `/Differences` con nombres de glifo reconocidos. Los resultados conservan `bytes` y añaden `fontResourceName` y `unicode` cuando hay una decodificación compatible. CMaps predefinidos por nombre, codificaciones Custom no implementadas y glifos desconocidos no se adivinan. En modo estricto (`new PdfClassicReader(pdf, { validateFontStructures: true })`), también se comprueban el descriptor CID, `/CIDToGIDMap` y estructuras de fuentes incrustadas: directorios SFNT, cabeceras CFF/CFF2 e índices CFF. Esta inspección es estructural; no valida por completo los operadores DICT, CharStrings, subrutinas ni el renderizado de glifos. La extracción también sigue invocaciones `Do` de Form XObjects de forma recursiva, usa los recursos del formulario o los heredados de la página y omite XObjects de imagen. La extracción valida además los límites de objetos de texto: `BT`/`ET` deben estar balanceados, no pueden anidarse y `Tf`/`Tj`/`TJ`/`'`/`\"` solo se aceptan dentro de un objeto de texto. También rechaza `q`, `Q` y `Do` dentro de un objeto de texto y exige que `q`/`Q` no reciban operandos. La recursión detecta ciclos y tiene un límite configurable (`maxFormDepth`, predeterminado 32); `maxDecodedBytes` y `maxOperations` limitan conjuntamente el contenido de página y los formularios.


En modo estricto, los programas TrueType incrustados también se inspeccionan estructuralmente: orden de etiquetas SFNT, versión y `magicNumber` de `/head`, rango de `unitsPerEm`, `indexToLocFormat` y versión/cantidad de glifos de `/maxp`. Para `/maxp` versión 1.0 se aplican además sus límites de `maxPoints`, `maxContours`, `maxCompositePoints`, `maxCompositeContours`, `maxZones`, `maxComponentElements` y `maxComponentDepth`. Cuando existen, se validan las subtablas `cmap` formatos 4, 12 y 14 (incluidos los selectores de variación Unicode y sus secuencias predeterminadas/no predeterminadas) y la coherencia de offsets `loca`/registros `glyf`. Para glifos simples se comprueban endpoints, instrucciones, flags, coordenadas y cajas delimitadoras; para glifos compuestos se validan referencias, límites agregados de puntos/contornos, argumentos, transformaciones, flags incompatibles, profundidad y ciclos entre componentes. No equivale a un parser completo de OpenType: no se reconstruyen curvas ni se valida toda la semántica de cada tabla, ni se cubren todavía todos los formatos `cmap`.
