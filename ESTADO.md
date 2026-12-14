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
