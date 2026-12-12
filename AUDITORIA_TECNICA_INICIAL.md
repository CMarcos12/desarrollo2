# Auditoría técnica inicial — MiConversorPDF

**Base examinada:** `main`, archivo `mi-conversor-pdf.zip`  
**SHA-256 del blob Git (identificador GitHub):** `e3b5445f0e998ad4a2eae95d94ca4c52275902c5`  
**Rama de trabajo:** `work/mi-conversor-pdf-audit`

## Alcance y objetivo

MiConversorPDF debe mantenerse como biblioteca/motor PDF reutilizable desde programas TypeScript y JavaScript. No se requiere una aplicación Windows, GUI ni instalador. Se debe conservar la implementación existente y corregirla de forma incremental.

## Estructura confirmada del paquete

El ZIP contiene 106 entradas. Incluye `src/` TypeScript, `dist/` JavaScript y declaraciones `.d.ts`, `package.json`, `README.md`, ejemplos, documentos DOCX/JSON/CSV e imágenes de prueba. Entre los módulos fuente figuran `document.ts`, `docx.ts`, `pdf.ts`, `textlayout.ts`, `ttf.ts`, `shape.ts`, `otl.ts`, decodificadores de imágenes, gestión ICC y CLI.

## Incidencias registradas en el estado entregado

Estas incidencias se consideran pendientes de reproducir en un entorno de ejecución antes de modificarlas:

1. La prueba de idiomas falla cuando no se proporcionan fuentes; con `--font` y `--fallback` funciona.
2. Tres validaciones PDF/A fallan cuando falta un glifo, por la regla de selección del glifo `.notdef`.
3. No se incluye un perfil ICC CMYK predeterminado; se requiere `--icc-cmyk`.
4. Las filas de tablas no se dividen entre páginas y las columnas de secciones continuas no se equilibran.
5. PDF/A y PDF/X no deben anunciarse como conformes/certificados sin validación externa real.
6. La cobertura de documentos de Word reales es insuficiente; las pruebas descritas usan documentos generados por python-docx y XML manual.
7. El README requiere sincronización con las funciones y limitaciones actuales.

## Orden de trabajo propuesto

### P0 — Integridad de la biblioteca
- Verificar `package.json`, puntos de entrada, `exports`, formatos ESM/CJS y compatibilidad de Node declarada.
- Compilar TypeScript desde cero y comprobar que `dist/` y `.d.ts` corresponden a `src/`.
- Verificar que importar la biblioteca no ejecute la CLI ni requiera recursos opcionales.
- Añadir pruebas de importación desde JavaScript ESM, CommonJS y TypeScript.

### P1 — Corrección y robustez PDF
- Reproducir y corregir el tratamiento de glifos ausentes y `.notdef`.
- Asegurar que la selección de fuentes y fallback sea determinista y documentada.
- Verificar perfiles ICC y conversiones de color; no incrustar perfiles inventados ni declarar CMYK correcto sin validar.
- Mejorar paginación de tablas y equilibrio de columnas sin perder filas ni contenido.

### P2 — Compatibilidad de documentos
- Crear corpus de DOCX representativos de Word y LibreOffice: tablas largas, saltos, encabezados/pies, imágenes, listas, columnas, idiomas y fuentes ausentes.
- Comparar extracción y renderizado con resultados de referencia.
- Documentar claramente los elementos DOCX que no se soportan.

### P3 — API de integración
- Revisar API pública para creación de documentos, página, texto, imágenes, tablas, gráficos, fuentes, estilos y exportación.
- Proporcionar tipos públicos completos y ejemplos JS/TS.
- Mantener dependencias runtime opcionales o inexistentes cuando sea viable.

### P4 — Conformidad y distribución
- Integrar veraPDF/Preflight en pruebas opcionales reproducibles para PDF/A y PDF/X.
- Publicar resultados por perfil y versión; nunca usar la palabra «certificado» sin evidencia.
- Actualizar README, guía de API, matriz de formatos y limitaciones.

## Criterios de aceptación

- Instalación limpia y compilación reproducible.
- Pruebas automáticas pasando en los entornos Node.js que el paquete declare soportados.
- Ejemplos ESM, CommonJS y TypeScript ejecutables.
- PDFs de salida abiertos y validados con herramientas independientes cuando aplique.
- Ninguna función marcada como compatible sin una prueba verificable.
- Cambios desarrollados en esta rama; no modificar `main` directamente.

## Estado de esta auditoría

Este documento registra el inventario y el plan de verificación. No afirma que se hayan corregido ni ejecutado las incidencias enumeradas. Antes de cerrar cada tarea se deben adjuntar pruebas reproducibles y resultados reales.
