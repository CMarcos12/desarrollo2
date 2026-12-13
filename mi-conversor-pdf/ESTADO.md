# Estado actual (versión intermedia, NO final)

## Estado comprobado en esta rama

- Código fuente TypeScript recuperado del ZIP original y publicado en `mi-conversor-pdf/`.
- `npm ci` y `npm run build` completan correctamente en GitHub Actions con Node.js 24.
- `npm test` completa correctamente: API pública, generación PDF/A-2b, conversión DOCX por API, 30 idiomas con fuentes Noto explícitas y 12 entradas de CLI (DOCX, JSON, CSV, JPG, PNG, GIF y BMP).
- El test comprueba la cabecera PDF, el cierre `%%EOF` y la referencia `startxref`; también comprueba metadatos PDF/A. No equivale a validar integralmente la conformidad PDF/A.
- Las fuentes de prueba se instalan en CI. Para documentos multilingües, la suite proporciona fuentes de respaldo explícitas por escritura.

## Funcionalidades implementadas en el código original

- Word (.docx) → PDF, PDF/A-1b/2b/3b, CMYK, PDF/X-1a/3/4, con texto, imágenes, cuadros de texto, gráficos y tablas.
- Objetos anclados (posición y ajuste de texto), tablas flotantes, grupos de formas y encabezados con imágenes.
- Fuentes por fragmento con sustitutas de medidas equivalentes, interlineado de Word, tabulaciones, bordes y columnas.
- Decodificadores JPEG, PNG, GIF y BMP; gestión de color ICC.

## Limitaciones y defectos pendientes

1. La conversión de `pruebas/idiomas.json` sin fuentes adecuadas puede fallar con «No hay fuente disponible». La suite actual confirma que funciona al proporcionar `--font` y `--fallback` con archivos de fuente apropiados.
2. Tres documentos PDF/A fallaban en pruebas previas la regla «codes select the .notdef glyph» cuando un carácter no tiene glifo en la fuente elegida. Pendiente de reproducir y corregir.
3. No se incluye un perfil ICC CMYK de imprenta: para CMYK/PDF/X hay que indicar uno con `--icc-cmyk` o una condición de salida admitida.
4. Las filas de tabla no se parten entre páginas; las columnas no se equilibran en secciones continuas.
5. PDF/A y PDF/X NO están certificados. La suite actual no ejecuta veraPDF ni Acrobat Preflight/callas pdfToolbox.
6. Los documentos de prueba existentes no demuestran todavía compatibilidad completa con archivos variados generados por Microsoft Word real.
7. Urdu Nastaliq, posicionamiento cursivo árabe GPOS tipo 3, guionización, texto vertical y emojis en color no están implementados.
8. El motor de color informa la tinta total, pero no la limita; no hay trapping.

## Siguiente trabajo recomendado

1. Ampliar pruebas con documentos DOCX generados por Microsoft Word y comparaciones visuales de paginación.
2. Reproducir y corregir los casos PDF/A con glifos `.notdef`; validar con veraPDF.
3. Implementar división de filas largas de tablas y equilibrado de columnas en secciones continuas.
4. Mejorar el diagnóstico de fuentes ausentes: informar carácter, escritura, idioma y fuente intentada.
5. Validar perfiles PDF/X con Preflight y documentar claramente qué perfiles ICC externos se requieren.
