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


## Verificación independiente añadida (13-12-2026)

La rama `work/continue-pdf-library` contiene una extracción de trabajo del ZIP original, sin modificar el archivo de `main`. El workflow `MiConversorPDF verification` ejecutó en Node.js 22.23.5:

- Compilación TypeScript ESM mediante `tsc`.
- Seis pruebas JavaScript nativas con `node:test`: exportaciones de API, PDF mínimo, rechazo de perfil desconocido, requisito ICC PDF/X, firma ICC sRGB y ZIP malformado.
- Resultado: **6 aprobadas, 0 fallidas**; compilación y workflow completados correctamente.
- Instalación auditada: 0 vulnerabilidades reportadas por npm para las 4 dependencias resueltas.

Esta suite es una primera capa de humo y no reemplaza la batería de integración DOCX/ZIP/ICC ni la validación externa. Las limitaciones anteriores permanecen abiertas: fuentes de respaldo no configuradas, glifos ausentes, fragmentación de filas y equilibrio de columnas, documentos Word reales, y validación PDF/X externa. No se declara certificación PDF/A o PDF/X.
