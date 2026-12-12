# Estado actual (versión intermedia, NO final)

## Funciones implementadas (pruebas internas; no equivalen a conformidad normativa)
- Conversión DOCX → PDF y generación PDF/A, CMYK y PDF/X mediante los perfiles disponibles en la API.
- Texto, imágenes, cuadros de texto, gráficos, tablas, encabezados, pies, fuentes por fragmento, sustitución de fuentes, anclajes y columnas.
- Compilación TypeScript y generación de módulos ESM/CommonJS verificadas en Node.js 22.
- Conversión de fixtures TXT, CSV, JSON y DOCX comprobada en integración continua.

## Fallos conocidos y pendientes
1. La cobertura multilingüe requiere fuentes instaladas o suministradas. Con Noto Sans Devanagari y Noto Sans CJK disponibles, `pruebas/idiomas.json` pasó la conversión y la validación PDF/A-2b. Si falta un glifo, ahora la conversión informa su código Unicode en vez de producir `.notdef`.
2. Corregido el caso de glifos inexistentes: la selección busca fuentes de respaldo por escritura; si ninguna contiene el carácter, la conversión falla con un mensaje explícito. La puntuación danda se asigna a la escritura devanagari para encontrar el respaldo correcto.
3. No se incluye un perfil ICC CMYK de imprenta. Para gestión de color CMYK/PDF/X hay que proporcionar uno con `iccCmyk`; PDF/X ahora lo exige.
4. Las filas de tabla que superan el espacio imprimible se dividen entre páginas y repiten la cabecera.
5. Las columnas no se equilibran en secciones continuas. Se corrigió la herencia de orientación y se validan el número de columnas, la separación y el ancho útil antes de cambiar el diseño.
6. Los encabezados y pies de página se resuelven por sección; si una sección omite la referencia, hereda la de la sección anterior. Se añadieron variantes `first` y `even`, activación por `w:titlePg` y `w:evenAndOddHeaders`, y herencia independiente de las referencias. La prueba automatizada comprueba la carga de las seis variantes; la selección visual por página aún requiere pruebas de renderizado y comparación con Word.
7. Las relaciones internas DOCX ahora resuelven rutas relativas `..` y nombres URI codificados; se rechazan rutas que intenten salir de la raíz del paquete. Las pruebas de regresión de rutas relativas, nombres codificados y rechazo de traversal ya pasaron en CI (44 pruebas totales, 0 fallidas).
7. PDF/A: once documentos de prueba pasaron veraPDF: texto en PDF/A-1b/2b/3b, los siete DOCX incluidos convertidos a PDF/A-2b y JSON multilingüe a PDF/A-2b. Esto no certifica todas las entradas posibles. PDF/X todavía no ha sido validado con Acrobat Preflight o callas pdfToolbox.
8. Probado solo con documentos generados mediante python-docx y XML manual; faltan documentos reales de Microsoft Word.

## Auditoría técnica inicial (12-12-2026)

### Última ejecución verificada
- GitHub Actions run `48980834801`: compilación y publicación de distribución correctas; 44 pruebas pasaron y 0 fallaron. Las conversiones DOCX incluidas pasaron qpdf y veraPDF informó código de salida 0 para los siete PDF/A-2b generados a partir de DOCX, además de los casos PDF/A-1b/2b/3b y multilingüe.
- La nueva prueba de variantes de encabezado/pie verifica lectura de relaciones y contenido para `default`, `first` y `even`; no equivale a verificar la composición visual final ni la paridad en todos los saltos de sección.

### Cambios realizados en la rama de auditoría
- Se añadió un flujo de CI para compilar TypeScript y ejecutar conversiones de humo con entradas TXT, CSV, JSON y DOCX.
- Se endureció el lector ZIP usado por DOCX: límites de entradas y tamaño descomprimido (128 MiB por entrada y 512 MiB acumulados), rechazo de ZIP64, archivos cifrados, multidisco, métodos no admitidos, entradas duplicadas, tamaños incoherentes y cabeceras truncadas o inconsistentes.
- Se añadieron pruebas de regresión para ZIP almacenado/deflate, archivos truncados, tamaños falsificados, entradas excesivas, duplicados, cabeceras inconsistentes y métodos no admitidos.
- Se añadió el comando `npm test` (compilación ESM + CommonJS y pruebas con `node:test`).
- Se añadieron compilaciones y exportaciones diferenciadas para ESM y CommonJS, con pruebas de ambos puntos de entrada.

### Verificación automatizada observada
- GitHub Actions: compilación TypeScript y declaraciones: correcta.
- Pruebas de regresión del lector ZIP: correctas.
- Conversiones de humo TXT, CSV, JSON y DOCX: correctas.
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
- Pruebas de regresión para PDF/X sin perfil ICC y para un perfil RGB usado indebidamente como CMYK superadas.

### Fuentes y glifos
- La selección de fuente no vuelve a usar una fuente que carezca del carácter solicitado. Si no existe respaldo, informa el código U+xxxx.
- Las pruebas CI instalan Noto Sans Core y CJK para cubrir escrituras devanagari y han. El programa no incluye estas fuentes: el usuario debe instalarlas o proporcionarlas, respetando sus licencias.

### Decodificadores de imagen verificados en CI
- PNG: límites de dimensiones y descompresión, validación de chunks/filtros, Adam7 y transparencia tRNS.
- BMP: validación de cabeceras, paletas, dimensiones y datos de píxeles.
- GIF: validación de subbloques, paletas, LZW y dimensiones.
- JPEG: límites de segmentos, dimensiones, secuencias de ICC, tablas y scans truncados.
- Se ejecutan pruebas con los fixtures reales incluidos: PNG entrelazado/alfa, BMP, GIF, JPEG Adobe/CMYK/gris/progresivo/sRGB y perfil ICC.

### Pendiente de validar
- Once documentos representativos de PDF/A pasaron veraPDF: texto en PDF/A-1b/2b/3b, los siete DOCX incluidos y JSON multilingüe en PDF/A-2b. Falta ampliar la matriz de entradas, perfiles, imágenes y casos límite antes de afirmar compatibilidad general.
- PDF/X todavía necesita validación externa con Acrobat Preflight o callas pdfToolbox.
- No se ha completado una auditoría visual sistemática contra Microsoft Word; el nuevo test de secciones comprueba selección y herencia de encabezados/pies, no su fidelidad visual completa.
- Las columnas no se equilibran en secciones continuas.
- Faltan pruebas con más documentos reales de Microsoft Word y comparaciones de maquetación.
- El lector ZIP verifica el CRC32 de cada entrada después de descomprimirla y rechaza contenido alterado.
- El lector ZIP también compara CRC32 y tamaños de la cabecera local con el directorio central cuando no se usa descriptor de datos; se añadieron regresiones para los tres campos.

### Paginación de tablas
- Las filas con contenido más alto que el espacio disponible se dividen en fragmentos en páginas sucesivas; cada celda conserva el orden de sus líneas y la cabecera se repite por defecto.
- Se añadieron pruebas de regresión para filas extensas, repetición de cabecera y filas vacías al final de página.
- La opción `repeatHeader: false` permite desactivar la repetición de cabecera.
