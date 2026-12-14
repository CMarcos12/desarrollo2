# MiConversorPDF 2.1

Convierte **documentos Word (.docx)** —con imágenes, cuadros de texto, formas, gráficos y tablas—, texto, CSV, imágenes y descripciones JSON a **PDF, PDF/A (1b, 2b, 3b), PDF CMYK y PDF/X (1a, 3, 4)**,
con **gestión de color por perfil ICC** y soporte para **30 idiomas** (incluidos los de derecha a izquierda y las escrituras índicas).

Está escrito en **TypeScript puro y sin dependencias en tiempo de ejecución** (solo módulos incluidos en Node.js: `fs`, `zlib`, `crypto`, `path`).
Todo el código se escribió desde cero: lector de ZIP/XML/DOCX, escritor PDF, lector y recortador de fuentes TrueType/OpenType (glyf y CFF/.otf/.ttc),
motor tipográfico OpenType (GSUB/GPOS/GDEF), algoritmo bidireccional, motores de *shaping* árabe e índico, diseño de párrafos, decodificadores PNG y JPEG,
y el motor de color ICC.

## Instalación

```bash
npm install      # herramientas de desarrollo; prepare compila ESM y CommonJS
npm run build    # compila ESM a dist/ y CommonJS a dist-cjs/
npm pack         # prepack recompila y crea el .tgz distribuible
```
El repositorio incluye las salidas compiladas ESM, CommonJS y declaraciones TypeScript. Los scripts `prepare` y `prepack` las regeneran automáticamente.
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

**Enlaces y destinos en texto generado por código:** un fragmento `RichSpan` puede incluir `href` con una URI `http:`, `https:`, `mailto:` o una referencia interna `#marcador`. Para crear un destino, incluye `anchor: "marcador"` en el fragmento que comienza en ese punto. Los enlaces internos se resuelven después de diseñar todas las páginas, así que pueden apuntar a destinos que aparecen más adelante. Los destinos no seguros o inexistentes se omiten; PDF/X no emite estas anotaciones. Al combinar varios DOCX con `appendDocx`, los nombres de marcadores y sus enlaces internos se renombran por documento para evitar colisiones.

```js
doc.paragraph([
  { text: "Abrir documentación", href: "https://example.com/docs", color: "#0563C1", underline: true },
  { text: "Ir al capítulo", href: "#capitulo-1" },
  { text: "Capítulo 1", anchor: "capitulo-1" }
]);
```

**Marcadores jerárquicos PDF:** `convertDocx` convierte estilos Word `Heading 1`…`Heading 9` y niveles `w:outlineLvl` en el panel de navegación del lector PDF. Los niveles anidados se conservan; los destinos se asocian a la posición real del título después de la paginación. También puedes crear el índice desde código con `addOutlineItem(titulo, nivel, destino)`; el fragmento de destino debe llevar el `anchor` correspondiente. Se omiten entradas cuyo destino no existe. PDF/X no emite marcadores interactivos.

```js
doc.paragraph([{ text: "Capítulo 1", anchor: "capitulo-1" }]);
doc.addOutlineItem("Capítulo 1", 1, "capitulo-1");
doc.paragraph([{ text: "Sección 1.1", anchor: "seccion-1-1" }]);
doc.addOutlineItem("Sección 1.1", 2, "seccion-1-1");
```

**Módulos:** el paquete publica ESM (`import`) y CommonJS (`require`). Ejemplo CommonJS:

```js
const { PdfDocument, convertDocx } = require("mi-conversor-pdf");
```

**Entorno:** requiere Node.js 18 o superior y módulos integrados de Node (`fs`, `zlib`, `crypto`, `path`). No es una biblioteca ejecutable directamente en navegadores sin una capa de compatibilidad específica.

## Seguridad y límites de lectura DOCX

El lector DOCX procesa el paquete ZIP en memoria y no extrae sus rutas al sistema de archivos ni descarga relaciones externas. Para limitar entradas malformadas o excesivamente grandes, aplica estos topes:

- 10.000 entradas ZIP como máximo.
- 128 MiB por entrada y 512 MiB de contenido descomprimido total.
- 256 niveles de anidamiento y 500.000 elementos por documento XML.
- Rechazo de DTD y entidades externas, declaraciones XML mal formadas, atributos duplicados, caracteres prohibidos y relaciones internas con rutas ambiguas o fuera de la raíz del paquete.

Estos límites son deliberados; documentos que los superen se rechazan en lugar de intentar procesarlos sin límite.

## Imágenes, cuadros y tablas

**Imágenes** — JPG (baseline y progresivo, RGB / gris / CMYK), PNG (normal, entrelazado, con transparencia y paleta), GIF y BMP.
Las fotos con **perfil ICC incrustado** (Adobe RGB, Display P3, un CMYK de origen…) se convierten desde *su* perfil, no asumiendo sRGB.
Si no hay que cambiar de espacio de color, el JPEG se incrusta tal cual (sin recomprimir). La transparencia se conserva en PDF, PDF/A-2/3 y PDF/X-4,
y se aplana sobre blanco donde el estándar la prohíbe (PDF/A-1, PDF/X-1a, PDF/X-3).

**Cuadros** — cuadros de texto y formas de Word (rectángulo, rectángulo redondeado, elipse, línea) con relleno, borde y texto con formato (también en árabe/hebreo),
y **gráficos** de Word (columnas agrupadas y apiladas, líneas, áreas y circulares), más los gráficos y formas que dibujes por código (`barChart`, `groupedBarChart`,
`lineChart`, `pieChart`, `rect`, `ellipse`, `polygon`, `line`).

**Tablas** — anchos de columna, celdas combinadas horizontal y verticalmente, **tablas anidadas**, bordes por tabla y por celda (grosor, color y diagonales de celda), sombreado,
alineación vertical, altura de fila, márgenes por celda (también en estilos condicionales, con prioridad por lado para márgenes directos y resolución de `w:start`/`w:end` según `w:bidiVisual`), sangría de tabla,
primera/última fila y columna, bandas horizontales y verticales, y estilos condicionales de esquina (incluidos bordes, márgenes y alineación vertical);
fila de encabezado repetida en cada página, tablas de derecha a izquierda (incluidos los bordes lógicos `w:start`/`w:end` en tablas y celdas), y las que crees por código (`table`) o leas de un CSV.
En las tablas creadas mediante `PdfDocument.table()`, las filas altas se dividen por líneas entre páginas y la cabecera se repite en cada continuación (salvo que se indique `repeatHeader: false`). La API valida en tiempo de ejecución los pesos y anchos de columna, el tamaño de fuente, el padding, las filas y las alineaciones. La opción `valign` permite fijar la alineación vertical por columna (`top`, `center` o `bottom`); se aplica de nuevo en cada fragmento de una fila multipágina y se valida antes de dibujar. También se admiten descriptores de celda `{ text, fill, color, bold, fontSize, align, valign, colSpan }` en `rows`: permiten dar relleno, color de texto, negrita y alineaciones propias a cada celda, con prioridad sobre las opciones por columna; `colSpan` permite combinar columnas tanto en filas de datos como en encabezados. Las filas conservan la compatibilidad con cadenas y números; los encabezados admiten cadenas u objetos `TableCell`. Con `keepRows: true`, las filas que caben completas en el espacio imprimible disponible (descontando la cabecera repetida) se trasladan a la siguiente página si el espacio restante no alcanza; las filas más altas siguen fragmentándose.
En las tablas importadas desde DOCX, las filas de texto que superan la altura imprimible se fragmentan por líneas y continúan en páginas nuevas; las filas de encabezado se repiten en cada continuación. Se respeta `w:cantSplit`: cuando Word prohíbe dividir una fila, se conserva como unidad. Las imágenes, tablas anidadas y otros bloques indivisibles que por sí solos superen una página producen un error explícito en lugar de desbordarse silenciosamente.

Los párrafos DOCX con `w:keepNext` se agrupan con el siguiente párrafo consecutivo antes de paginar: si el conjunto cabe en una página pero no en el espacio restante, se traslada completo a la siguiente columna disponible o, si no queda ninguna, a una página nueva. Así se evita dejar títulos aislados sin desperdiciar una columna.

**Objetos flotantes DOCX** — se interpretan las posiciones horizontal y vertical relativas a página, márgenes, columna y párrafo, los desplazamientos EMU, las distancias de ajuste y `behindDoc`. Cuando `wp:anchor/@simplePos` está activo, sus coordenadas absolutas de página prevalecen sobre `positionH`/`positionV`. No se reubican automáticamente por los saltos de página del párrafo de anclaje. El posicionamiento horizontal relativo a `character` todavía no está implementado y se aproxima a `column`; `insideMargin`/`outsideMargin` se aproximan a márgenes físicos y no resuelven márgenes espejo por página. Las restricciones `allowOverlap=false` y `layoutInCell=false` no se aplican y generan advertencias. En `wrapSquare` se respeta `wp:wrapSquare/@wrapText` (`left`, `right`, `bothSides`, `largest`) al elegir el lado de flujo de texto. Si ese lado no tiene espacio suficiente, el texto continúa debajo del objeto en vez de cruzar al lado opuesto. Limitación actual: cada línea usa un único tramo horizontal continuo; `bothSides` y `largest` eligen el tramo disponible más ancho, no componen una misma línea a ambos lados del objeto. Los ajustes `wrapSquare` y `wrapTopAndBottom` reservan una exclusión rectangular; DOCX: `wp:wrapTight` y `wp:wrapThrough` ya leen `wp:wrapPolygon` (coordenadas normalizadas 0–21600), conservan el contorno en el objeto flotante y calculan las franjas horizontales que debe evitar cada línea de texto. Si el polígono falta o es inválido, se emite advertencia y se usa la exclusión rectangular. La banda por línea es conservadora (unión de intervalos del contorno a lo largo de su altura); no equivale a la composición completa de Word para transparencias ni a un motor de tipografía poligonal exacto. `wrapThrough` usa la misma exclusión poligonal conservadora y no garantiza todavía el flujo por huecos internos o zonas transparentes; el motor conserva una sola franja horizontal por línea. La banda por línea es la unión de las zonas ocupadas a lo largo de su altura y no reproduce exactamente la composición de Word. Las coordenadas `simplePos` inválidas también generan advertencia y recurren a las posiciones relativas.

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

## Auditoría de maquetación DOCX

Para comparar un PDF generado con otro exportado desde Word o LibreOffice, usa la herramienta auxiliar:

```bash
python3 herramientas/comparar_maquetacion.py generado.pdf referencia.pdf
python3 herramientas/comparar_maquetacion.py generado.pdf referencia.pdf --json
```

Requiere `pdfinfo` y `pdftotext` (Poppler). Informa número de páginas, coincidencia de líneas, coincidencia de palabras por página y en el documento completo, líneas/palabras no coincidentes y desplazamiento normalizado de las líneas. La puntuación global de palabras distingue pérdida de contenido de texto que simplemente pasó a otra página.

La comparación es textual y geométrica; **no es una comparación visual píxel por píxel ni certifica equivalencia con Microsoft Word**. En CI se generan referencias con LibreOffice para los siete DOCX incluidos y se guardan los PDF de ambos motores y los informes JSON como artefacto de GitHub Actions.

## Qué convierte de Word (resto)

Estilos con herencia, negrita/cursiva/subrayado/tachado/color/tamaño/superíndice/subíndice/mayúsculas, alineación y justificado, sangrías (incluida francesa),
interlineado (múltiple, exacto, mínimo), espaciado entre párrafos (y contextual), listas con viñetas y numeradas, tabulaciones, saltos de página, columna y sección
con **tamaño, orientación y configuración de columnas** (incluidos anchos desiguales declarados mediante `w:cols`/`w:col`), encabezados y pies por sección con variantes **primera página / páginas pares** y campos **PAGE / NUMPAGES**,
párrafos de derecha a izquierda (con la regla de Word por la que «izquierda» = «inicio»), idioma por fragmento y título/autor.
Para documentos generados por código, `PdfDocument.setColumnWidths([180, 240], [24])` permite definir anchos distintos y separaciones explícitas en puntos; el método valida el ancho imprimible y conserva la geometría al crear páginas nuevas. En DOCX se leen los anchos `w:col` cuando `w:equalWidth="false"`; las definiciones inválidas o incompletas generan advertencia y usan columnas uniformes.
Las imágenes, formas y tablas flotantes conservan su anclaje y posición; se aplican las modalidades básicas de ajuste cuadrado y superior/inferior cuando el documento las define.
Las columnas DOCX pueden tener anchos uniformes o desiguales; las medidas explícitas y sus separaciones se validan contra el ancho imprimible, y las definiciones incompletas o imposibles generan advertencia y fallback uniforme. La fidelidad de composición compleja debe comprobarse frente al documento original, ya que no se replica todo el motor de maquetación de Microsoft Word. Las cadenas `w:keepNext` pasan a la siguiente columna disponible cuando caben en su altura útil. En secciones continuas que comienzan por debajo del margen superior, el motor mide la capacidad real de la retícula: las cadenas keepNext y las filas de tabla que caben en una página completa, pero no en las columnas reducidas, pasan a una página nueva en vez de desbordarse o dividirse innecesariamente. El equilibrado automático final de columnas al cerrar una sección continua aún no está implementado; al cambiar la retícula, el flujo siguiente empieza después de la columna más alta para evitar superposiciones.

**No convierte (se avisa por consola cuando es posible):** SmartArt y objetos OLE incrustados, efectos avanzados de forma (sombras y degradados), imágenes EMF/WMF/SVG/TIFF/WebP,
notas al pie y control de cambios (se representa el texto vigente). Los marcadores DOCX se exportan como destinos PDF con nombre; los enlaces internos `w:hyperlink w:anchor` y campos `HYPERLINK \\l` se convierten en enlaces PDF clicables. Los hipervínculos externos DOCX (`w:hyperlink` y campos `HYPERLINK`) con destinos `http:`, `https:` o `mailto:` también se exportan como anotaciones PDF. Se rechazan esquemas activos, credenciales, URI con controles y nombres de marcador no válidos. En perfiles PDF/X se omiten las anotaciones de enlace. Solo se sustituyen los campos PAGE y NUMPAGES; otros campos no se calculan.
Los gráficos de barras horizontales se dibujan como columnas verticales; no se dibujan títulos de ejes ni etiquetas de datos.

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

El texto de los PDF se puede copiar y buscar en los 30 idiomas (se comprobó con `pdftotext`). Al ajustar palabras excepcionalmente largas, el motor corta en límites de grafema Unicode mediante `Intl.Segmenter`, para no separar marcas combinantes ni secuencias que forman un carácter visible. El proyecto requiere Node.js 18+ con ICU completo.

## Antes de comercializar

1. Cambia el nombre: `src/config.ts` (`PRODUCER`), `package.json` y `LICENSE.txt` (es una plantilla; tú decides las condiciones).
2. **Fuentes y perfiles ICC no incluidos**: cada uno tiene su licencia (ver `FUENTES.md`). El programa rechaza fuentes con `fsType` que prohíba incrustar.
3. **Conformidad normativa:** muestras PDF/A-1b, 2b y 3b, los siete DOCX de prueba y JSON multilingüe en PDF/A-2b pasaron veraPDF en CI. Esto no certifica cualquier documento generado. PDF/X todavía no tiene validación externa oficial en este proyecto; para tus propios archivos usa **veraPDF** (PDF/A) y **Acrobat Preflight o callas pdfToolbox** (PDF/X).

## Limitaciones conocidas

- **Fuentes probadas.** CI instala Noto Sans Core y Noto CJK para comprobar árabe, devanágari, bengalí, tamil, tailandés y CJK. Las fuentes no se distribuyen con el paquete: debes instalarlas o proporcionarlas con `--fallback`. Si no hay glifo disponible, la conversión informa el código Unicode y se detiene en lugar de generar `.notdef`. Las escrituras índicas requieren fuentes con etiquetas OpenType modernas (`dev2`, `bng2`, `tml2`); las fuentes antiguas (solo `deva`, `beng`, `taml`) no se soportan. Urdu en estilo **Nastaliq** y el posicionamiento cursivo árabe (GPOS tipo 3) no están implementados.
- **Gestión de color.** Conversión RGB↔CMYK con perfiles ICC (tablas LUT y matrices), interpolación tetraédrica y compensación de punto negro. Difiere de LittleCMS
  en ~1 nivel de media (sobre 255) y hasta ~30 en colores fuera de gamut (se verificó con sRGB y con un perfil tipo Adobe RGB de origen). **No limita la tinta total**: solo la informa.
  No hay *trapping* ni se conservan degradados vectoriales de Word.
- **Paginación DOCX.** Las filas de tabla pueden fragmentarse entre páginas y sus cabeceras repetibles se vuelven a dibujar. Los párrafos `w:keepLines` se mantienen indivisibles; `w:cantSplit` impide dividir la fila. Imágenes, tablas anidadas y otros bloques indivisibles no se subdividen internamente: si un bloque de celda supera por sí solo la altura imprimible, la conversión devuelve un error explícito en lugar de recortar o perder contenido. La paginación no pretende reproducir todos los algoritmos de Microsoft Word.\n- **Tamaño de archivo con CJK.** Las fuentes OpenType/CFF (Noto CJK) no se recortan de verdad: se vacían los glifos no usados, lo que comprime muy bien pero deja ~1 MB por fuente.
  Con fuentes TrueType (.ttf) el recorte es completo.
- Solo PDF/A nivel **B**. No hay justificado con kashida (árabe), guionización, texto vertical, ni emojis en color. El corte de línea sigue reglas básicas de Unicode
  (prohibición de empezar con signos de cierre / terminar con signos de apertura).
