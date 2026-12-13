# Registro de cambios

## Trabajo en curso — 2026-12-13

- Se conserva el ZIP original y se extrae el código fuente en una rama de trabajo separada.
- Se añade una suite mínima de pruebas JavaScript nativo con `node:test`, sin dependencias de ejecución adicionales.
- Se incorpora el comando `npm test`, que compila TypeScript y ejecuta las pruebas de humo de la API pública.
- Se corrige el metadato PDF `Producer`: ahora refleja la versión `2.1.0` declarada en `package.json`.
- Se añade automatización de extracción y se verifica que el ZIP puede validarse y extraerse en GitHub Actions.

### Pruebas añadidas

- Exportaciones de la API JavaScript.
- Generación de un PDF mínimo y comprobaciones de cabecera, xref, trailer y EOF.
- Rechazo de perfiles desconocidos.
- Requisito ICC para PDF/X.
- Firma ICC del perfil sRGB generado.
- Rechazo de contenedores ZIP/DOCX malformados.

### Limitaciones pendientes

- Estas pruebas son humo/regresión inicial; no sustituyen pruebas con DOCX reales de Microsoft Word, validadores PDF independientes ni pruebas de estrés.
- No se declara certificación PDF/A ni PDF/X.
- La compatibilidad CommonJS aún debe resolverse y probarse por separado; el paquete actual publica ESM.
- Siguen pendientes los defectos documentados en `ESTADO.md`, especialmente cobertura de fuentes sin configuración, glifos ausentes, división de filas y equilibrio de columnas.
