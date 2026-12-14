# Estado actual (versión intermedia, NO final)

## Verificación previa
- La rama contiene biblioteca TypeScript/JavaScript ESM, CLI, fuentes compiladas en dist/, ejemplos y fixtures DOCX.
- La matriz de GitHub Actions de la rama de recuperación registró build e integración correctos en Node.js 18, 20, 22 y 24; veraPDF se ejecutó correctamente en Node.js 24 para el fixture PDF/A-2b. Esto valida el fixture concreto, no cualquier archivo generado.
- La rama work/continue-pdf-library dispone de una suite de humo de API y generación PDF.

## Nueva tanda: lector ZIP defensivo
- Se añadieron comprobaciones de integridad y límites para EOCD y directorio central.
- Se comprueban cabeceras locales, método, nombre, tamaños y CRC-32.
- Se rechazan ZIP64, multidisco, cifrado, nombres duplicados y entradas superiores a 512 MiB.
- Se añadieron pruebas deterministas para ZIP almacenado válido, CRC incorrecto, truncamiento y offsets fuera de límites.

## Pendiente
1. Ejecutar la nueva matriz CI tras publicar estos cambios; no se declara aprobada antes de su resultado.
2. Ejecutar veraPDF en más fixtures y validar PDF/X mediante Preflight externo.
3. Ampliar cobertura con documentos DOCX reales de distintas versiones de Word, tablas/objetos complejos y casos tipográficos.
4. Resolver compatibilidad CommonJS y publicar declaraciones TypeScript específicas para ESM/CommonJS.
5. Mejorar disponibilidad de fuentes y glifos, y documentar las limitaciones restantes.
