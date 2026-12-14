# Registro de cambios

## Trabajo en curso — 2026-12-14

### Endurecimiento del lector ZIP/OOXML
- Se valida el EOCD y se evita seleccionar firmas falsas incluidas en el comentario ZIP.
- Se verifica que el directorio central termine en el EOCD.
- Se contrastan nombre, método, flags, CRC y tamaños de cabeceras locales con el directorio central.
- Se aceptan cabeceras con descriptor de datos cuando sus campos están vacíos o coinciden con el directorio central.
- Se mantienen límites para ZIP64, multidisco, cifrado, nombres duplicados y entradas individuales excesivas.
- Se amplían las regresiones para comentarios EOCD, metadatos locales inconsistentes, DEFLATE con/sin descriptor y lectura DOCX mínima con Unicode.

### Verificación
- GitHub Actions #49338623944: compilación y 14 pruebas correctas en Node.js 18, 20, 22 y 24.
- 56 ejecuciones de prueba correctas en la matriz (14 por versión).
- No se afirma cobertura OOXML completa ni certificación PDF/A/PDF/X.
