# Estado actual (versión intermedia, NO final)

## Funciona (verificado en mis pruebas)
- Word (.docx) → PDF, PDF/A-1b/2b/3b, CMYK, PDF/X-1a/3/4, con texto, imágenes, cuadros de texto, gráficos y tablas.
- Objetos anclados (posición y ajuste de texto), tablas flotantes, grupos de formas, encabezados con imágenes.
- Fuentes por fragmento con sustitutas de medidas equivalentes, interlineado de Word, tabulaciones, bordes, columnas.
- PDF/A: el validador independiente da "pass" en los documentos probados (salvo lo de abajo).

## Fallos conocidos y SIN corregir
1. Convertir pruebas/idiomas.json sin indicar fuentes falla: -> idiomas.json ... ERROR    No hay fuente disponible: indica options.fonts.regular, options.fontCatalog o instala fuentes en el sistema  
   (Con --font y --fallback como en FUENTES.md sí funciona.)
2. Tres PDF/A fallan la regla "codes select the .notdef glyph" cuando un carácter no tiene glifo en la fuente elegida.
3. No se incluye perfil ICC CMYK: para CMYK/PDF/X hay que indicar uno con --icc-cmyk.
4. Las filas de tabla no se parten entre páginas; las columnas no se equilibran en secciones continuas.
5. PDF/A y PDF/X NO están certificados (no pude ejecutar veraPDF ni Preflight).
6. Probado solo con documentos que yo generé (python-docx y XML manual), no con archivos de Microsoft Word reales.
7. README.md está desactualizado respecto a las funciones nuevas (fuentes automáticas, anclajes, columnas, --verificar).


## Auditoría técnica inicial (12-12-2026)

### Cambios realizados en la rama de auditoría
- Se añadió un flujo de CI para compilar TypeScript y ejecutar conversiones de humo con entradas TXT, CSV, JSON y DOCX.
- Se endureció el lector ZIP usado por DOCX: límites de entradas y tamaño descomprimido (128 MiB por entrada y 512 MiB acumulados), rechazo de ZIP64, archivos cifrados, multidisco, métodos no admitidos, entradas duplicadas, tamaños incoherentes y cabeceras truncadas o inconsistentes.
- Se añadieron pruebas de regresión para ZIP almacenado/deflate, archivos truncados, tamaños falsificados, entradas excesivas, duplicados, cabeceras inconsistentes y métodos no admitidos.
- Se añadió el comando `npm test` (compilación ESM + CommonJS y pruebas con `node:test`).\n- Se añadieron compilaciones y exportaciones diferenciadas para ESM y CommonJS, con pruebas de ambos puntos de entrada.

### Verificación automatizada observada
- GitHub Actions: compilación TypeScript y declaraciones: correcta.
- Pruebas de regresión del lector ZIP: correctas.
- Conversiones de humo TXT, CSV, JSON y DOCX: correctas.
- Entorno comprobado: Node.js 22 en Ubuntu.

### Avances ICC verificados en CI\n- Se validan los límites declarados del perfil ICC y de la tabla de etiquetas antes de leerlas.\n- Las curvas TRC se leen dentro del tamaño declarado de su etiqueta; se rechazan curvas truncadas y perfiles con etiquetas duplicadas o matrices RGB singulares.\n- Se corrigió la conversión ICC de un canal: ahora admite transformaciones gris → RGB y RGB → gris, tanto por color como por buffers de píxeles.\n- Se añadió interpolación lineal y bilineal para CLUT ICC de 1 y 2 canales, manteniendo interpolación tetraédrica para 3 y 4 canales.\n- Se limitaron las lecturas de LUT mft1/mft2 y mAB/mBA al tamaño declarado de su etiqueta; se controlan canales, dimensiones, precisión y tamaño máximo de CLUT.\n- Se corrigió la interpretación de PCS XYZ en mft2 y el número de curvas/canales en transformaciones mBA. Los perfiles mft1 con PCS XYZ se rechazan explícitamente porque su codificación PCS de 8 bits es ambigua.\n- Pruebas automatizadas de perfiles grises válidos, perfiles ICC malformados, LUT mft2 XYZ, LUT mBA y CLUT 1D/2D superadas.\n\n- Se corrigió una falsa vía de aceptación PDF/X: `outputConditionIdentifier` ya no puede sustituir al perfil ICC CMYK de salida. El perfil indicado se analiza y se rechaza si no es CMYK.\n- Pruebas de regresión para PDF/X sin perfil ICC y para un perfil RGB usado indebidamente como CMYK superadas.\n\n### Pendiente de validar
- La ejecución de CI no equivale a una auditoría visual ni a una validación de estándares PDF/A o PDF/X.
- No se ha comprobado todavía el resultado contra veraPDF, Acrobat Preflight o callas pdfToolbox.
- Siguen pendientes los fallos y limitaciones enumerados arriba: glifos ausentes en algunos PDF/A, división de filas de tablas, documentos reales creados por Microsoft Word y otras limitaciones de maquetación.
- El lector ZIP no valida todavía CRC32 de cada entrada.
